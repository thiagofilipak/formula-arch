-- Arquiztetura: quiz ao vivo por equipes + ranking do semestre.
-- Rode este arquivo inteiro no SQL Editor do Supabase (ou via `supabase db push`).

create extension if not exists unaccent;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

-- E-mails de quem pode administrar (professor).
create table admins (
  email text primary key check (email = lower(email))
);

create table semesters (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);
-- Só um semestre ativo por vez.
create unique index semesters_one_active on semesters (is_active) where is_active;

create table teams (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references semesters on delete cascade,
  name text not null,
  tag text not null check (char_length(tag) between 1 and 3),
  color text not null default '#ef4444',
  logo text,                                -- caminho em /logos ou URL
  bonus_points integer not null default 0,  -- ajustes manuais / importação da planilha
  created_at timestamptz not null default now()
);

create table team_members (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references semesters on delete cascade,
  team_id uuid not null references teams on delete cascade,
  email text not null check (email = lower(email)),
  unique (semester_id, email)               -- um aluno, uma equipe por semestre
);

create table quizzes (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references semesters on delete cascade,
  title text not null,
  created_at timestamptz not null default now()
);

create table questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quizzes on delete cascade,
  position integer not null,
  kind text not null check (kind in ('choice', 'text')),
  prompt text not null,
  options jsonb not null default '[]',      -- ["A", "B", ...] para 'choice'
  correct_option integer,                   -- índice em options (0-based)
  accepted_answers text[] not null default '{}', -- respostas aceitas para 'text'
  time_limit_seconds integer not null default 20 check (time_limit_seconds > 0),
  max_points integer not null default 1000 check (max_points >= 0),
  unique (quiz_id, position)
);

create table live_sessions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quizzes on delete cascade,
  status text not null default 'lobby'
    check (status in ('lobby', 'question', 'reveal', 'finished')),
  current_position integer,
  question_started_at timestamptz,
  created_at timestamptz not null default now()
);

create table answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references live_sessions on delete cascade,
  question_id uuid not null references questions on delete cascade,
  team_id uuid not null references teams on delete cascade,
  answered_by text not null,
  choice integer,
  text_answer text,
  elapsed_ms integer not null,
  is_correct boolean not null,
  points integer not null,
  created_at timestamptz not null default now(),
  unique (session_id, question_id, team_id) -- a primeira resposta da equipe vale
);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function current_email() returns text
language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where email = current_email())
$$;

create or replace function active_semester_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from semesters where is_active limit 1
$$;

create or replace function my_team_id() returns uuid
language sql stable security definer set search_path = public as $$
  select team_id from team_members
  where semester_id = active_semester_id() and email = current_email()
$$;

create or replace function normalize_answer(t text) returns text
language sql immutable as $$
  -- "Notre-Dame", "notre dame" e "NOTRE DAME." contam como a mesma resposta.
  select trim(regexp_replace(lower(public.unaccent(coalesce(t, ''))), '[^a-z0-9]+', ' ', 'g'))
$$;

-- Pontuação estilo Kahoot: acerto instantâneo = max_points, no limite = metade.
create or replace function score_for(max_points integer, elapsed_ms integer, limit_s integer)
returns integer language sql immutable as $$
  select round(max_points * (1 - 0.5 * least(greatest(elapsed_ms, 0), limit_s * 1000)::numeric
                                     / (limit_s * 1000)))::integer
$$;

-- ---------------------------------------------------------------------------
-- RLS: alunos nunca leem questions/answers diretamente (o gabarito fica no banco).
-- ---------------------------------------------------------------------------

alter table admins enable row level security;
alter table semesters enable row level security;
alter table teams enable row level security;
alter table team_members enable row level security;
alter table quizzes enable row level security;
alter table questions enable row level security;
alter table live_sessions enable row level security;
alter table answers enable row level security;

create policy admin_all on admins for all using (is_admin()) with check (is_admin());
create policy admin_all on semesters for all using (is_admin()) with check (is_admin());
create policy admin_all on teams for all using (is_admin()) with check (is_admin());
create policy admin_all on team_members for all using (is_admin()) with check (is_admin());
create policy admin_all on quizzes for all using (is_admin()) with check (is_admin());
create policy admin_all on questions for all using (is_admin()) with check (is_admin());
create policy admin_all on live_sessions for all using (is_admin()) with check (is_admin());
create policy admin_all on answers for all using (is_admin()) with check (is_admin());

-- O estado da partida não tem segredo nenhum; os celulares escutam essa tabela via Realtime.
create policy players_read on live_sessions for select to authenticated using (true);

alter publication supabase_realtime add table live_sessions, answers;

-- ---------------------------------------------------------------------------
-- RPCs públicas / dos alunos
-- ---------------------------------------------------------------------------

-- Ranking do semestre ativo (público, como no site antigo).
create or replace function get_standings()
returns table (team_id uuid, name text, tag text, color text, logo text, points bigint)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.tag, t.color, t.logo,
         t.bonus_points + coalesce(sum(a.points), 0)
  from teams t
  left join answers a on a.team_id = t.id
  where t.semester_id = active_semester_id()
  group by t.id
  order by 6 desc, t.name
$$;
grant execute on function get_standings() to anon, authenticated;

create or replace function my_team()
returns table (id uuid, name text, tag text, color text, logo text)
language sql stable security definer set search_path = public as $$
  select id, name, tag, color, logo from teams where id = my_team_id()
$$;

-- Pergunta atual sem gabarito (o gabarito só aparece no 'reveal').
create or replace function get_current_question(p_session uuid)
returns table (
  question_id uuid, number integer, total integer, kind text, prompt text,
  options jsonb, time_limit_seconds integer, started_at timestamptz, server_now timestamptz,
  correct_option integer, accepted_answers text[]
)
language sql stable security definer set search_path = public as $$
  select q.id,
         (select count(*)::integer from questions where quiz_id = s.quiz_id and position <= q.position),
         (select count(*)::integer from questions where quiz_id = s.quiz_id),
         q.kind, q.prompt, q.options, q.time_limit_seconds, s.question_started_at, now(),
         case when s.status = 'reveal' then q.correct_option end,
         case when s.status = 'reveal' then q.accepted_answers end
  from live_sessions s
  join questions q on q.quiz_id = s.quiz_id and q.position = s.current_position
  where s.id = p_session and s.status in ('question', 'reveal')
    and (my_team_id() is not null or is_admin())
$$;

-- Resposta da equipe na pergunta atual; acerto/pontos só depois do 'reveal'.
create or replace function my_answer(p_session uuid)
returns table (answered_by text, choice integer, text_answer text,
               is_correct boolean, points integer)
language sql stable security definer set search_path = public as $$
  select a.answered_by, a.choice, a.text_answer,
         case when s.status = 'reveal' then a.is_correct end,
         case when s.status = 'reveal' then a.points end
  from live_sessions s
  join questions q on q.quiz_id = s.quiz_id and q.position = s.current_position
  join answers a on a.session_id = s.id and a.question_id = q.id
  where s.id = p_session and a.team_id = my_team_id()
$$;

create or replace function submit_answer(p_session uuid, p_choice integer, p_text text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_team uuid := my_team_id();
  v_session live_sessions;
  v_q questions;
  v_elapsed integer;
  v_correct boolean;
begin
  if v_team is null then return 'not_in_team'; end if;

  select * into v_session from live_sessions where id = p_session;
  if v_session.status is distinct from 'question' then return 'closed'; end if;

  select * into v_q from questions
  where quiz_id = v_session.quiz_id and position = v_session.current_position;

  v_elapsed := (extract(epoch from now() - v_session.question_started_at) * 1000)::integer;
  -- 1,5s de tolerância para latência da rede.
  if v_elapsed > v_q.time_limit_seconds * 1000 + 1500 then return 'too_late'; end if;

  if v_q.kind = 'choice' then
    if p_choice is null then return 'invalid'; end if;
    v_correct := p_choice = v_q.correct_option;
  else
    if normalize_answer(p_text) = '' then return 'invalid'; end if;
    v_correct := exists (select 1 from unnest(v_q.accepted_answers) acc
                         where normalize_answer(acc) = normalize_answer(p_text));
  end if;

  insert into answers (session_id, question_id, team_id, answered_by, choice, text_answer,
                       elapsed_ms, is_correct, points)
  values (p_session, v_q.id, v_team, current_email(),
          case when v_q.kind = 'choice' then p_choice end,
          case when v_q.kind = 'text' then trim(p_text) end,
          v_elapsed, v_correct,
          case when v_correct then score_for(v_q.max_points, v_elapsed, v_q.time_limit_seconds) else 0 end)
  on conflict (session_id, question_id, team_id) do nothing;

  if not found then return 'already_answered'; end if;
  return 'ok';
end $$;

grant execute on function my_team(), get_current_question(uuid), my_answer(uuid),
  submit_answer(uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- RPCs do professor (telão)
-- ---------------------------------------------------------------------------

create or replace function host_open_session(p_quiz uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update live_sessions set status = 'finished' where status <> 'finished';
  insert into live_sessions (quiz_id) values (p_quiz) returning id into v_id;
  return v_id;
end $$;

-- Vai para a próxima pergunta (ou encerra). Usa o relógio do servidor.
create or replace function host_next(p_session uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_s live_sessions; v_next integer;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  select * into v_s from live_sessions where id = p_session for update;

  select min(position) into v_next from questions
  where quiz_id = v_s.quiz_id and position > coalesce(v_s.current_position, -1);

  if v_next is null then
    update live_sessions set status = 'finished' where id = p_session;
    return 'finished';
  end if;

  update live_sessions
  set status = 'question', current_position = v_next, question_started_at = now()
  where id = p_session;
  return 'question';
end $$;

create or replace function host_reveal(p_session uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update live_sessions set status = 'reveal' where id = p_session and status = 'question';
end $$;

create or replace function host_finish(p_session uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update live_sessions set status = 'finished' where id = p_session;
end $$;

-- Correção manual de resposta escrita (recalcula os pontos).
create or replace function host_set_correct(p_answer uuid, p_correct boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update answers a
  set is_correct = p_correct,
      points = case when p_correct
                    then score_for(q.max_points, a.elapsed_ms, q.time_limit_seconds) else 0 end
  from questions q
  where a.id = p_answer and q.id = a.question_id;
end $$;

grant execute on function host_open_session(uuid), host_next(uuid), host_reveal(uuid),
  host_finish(uuid), host_set_correct(uuid, boolean), is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Trava de domínio: só cria conta com e-mail institucional (ou de um admin).
-- ---------------------------------------------------------------------------

create or replace function public.enforce_email_domain() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if lower(new.email) like '%@minha.fag.edu.br'
     or exists (select 1 from admins where email = lower(new.email)) then
    return new;
  end if;
  raise exception 'Use seu e-mail institucional (@minha.fag.edu.br).';
end $$;

create trigger enforce_email_domain
  before insert on auth.users
  for each row execute function public.enforce_email_domain();

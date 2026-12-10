-- Duas matérias na mesma plataforma: História da Arquitetura e Arquitetura Brasileira.
-- Cada semestre (a turma) pertence a uma matéria, e cada matéria tem o seu semestre ativo.
-- Um aluno pode estar nas duas, com uma equipe em cada: a equipe dele numa partida é a da
-- turma do quiz que está no ar. Rode depois do 0002 (SQL Editor do Supabase).

alter table semesters add column if not exists course text not null default 'historia'
  check (course in ('historia', 'brasileira'));

-- Um semestre ativo por matéria (antes era um só no site inteiro).
drop index if exists semesters_one_active;
create unique index if not exists semesters_one_active_per_course on semesters (course) where is_active;

create or replace function active_semester_id(p_course text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from semesters where is_active and course = p_course
$$;

-- Equipe do aluno na turma do quiz desta partida.
create or replace function session_team_id(p_session uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select m.team_id
  from live_sessions s
  join quizzes q on q.id = s.quiz_id
  join team_members m on m.semester_id = q.semester_id
  where s.id = p_session and m.email = current_email()
$$;

-- ---------------------------------------------------------------------------
-- Ranking e integrantes
-- ---------------------------------------------------------------------------

drop function if exists get_standings();
create or replace function get_standings(p_course text default 'historia')
returns table (team_id uuid, name text, tag text, color text, logo text, points bigint)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.tag, t.color, t.logo,
         t.bonus_points + coalesce(sum(a.points), 0)
  from teams t
  left join answers a on a.team_id = t.id
  where t.semester_id = active_semester_id(p_course)
  group by t.id
  order by 6 desc, t.name
$$;
grant execute on function get_standings(text) to anon, authenticated;

-- Só nomes, e só de equipes de uma turma ativa (de qualquer matéria).
create or replace function get_team_members(p_team uuid)
returns table (name text)
language sql stable security definer set search_path = public as $$
  select m.name
  from team_members m
  join teams t on t.id = m.team_id
  join semesters s on s.id = t.semester_id
  where m.team_id = p_team and s.is_active
  order by m.name nulls last
$$;

-- ---------------------------------------------------------------------------
-- Jogo: tudo passa a olhar a equipe do aluno na turma da partida
-- ---------------------------------------------------------------------------

drop function if exists my_team();
create or replace function my_team(p_session uuid)
returns table (id uuid, name text, tag text, color text, logo text)
language sql stable security definer set search_path = public as $$
  select id, name, tag, color, logo from teams where id = session_team_id(p_session)
$$;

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
    and (session_team_id(p_session) is not null or is_admin())
$$;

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
  where s.id = p_session and a.team_id = session_team_id(p_session)
$$;

create or replace function submit_answer(p_session uuid, p_choice integer, p_text text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_team uuid := session_team_id(p_session);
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

grant execute on function my_team(uuid) to authenticated;

-- As versões de uma turma só não são mais usadas.
drop function if exists my_team_id();
drop function if exists active_semester_id();

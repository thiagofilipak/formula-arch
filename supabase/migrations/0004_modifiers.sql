-- Modificadores: o professor escolhe um por partida (a dinâmica da semana) e ele muda as regras.
--   none      pontuação normal
--   double    pontos dobrados
--   wrong     só vale errar: a equipe pontua pelas respostas ERRADAS
--   rivals    arqui-inimigos: cada equipe escolhe uma rival; quem pontua mais na partida tira
--             pontos da outra (se a escolhida pontuar mais, quem perde é quem escolheu)
--   ultimatum acertar vale pontos normais, errar PERDE pontos
-- Rode depois do 0003 (SQL Editor do Supabase).

alter table live_sessions add column if not exists modifier text not null default 'none'
  check (modifier in ('none', 'double', 'wrong', 'rivals', 'ultimatum'));

-- Ajustes de pontos fora das respostas (hoje: o resultado dos arqui-inimigos).
create table if not exists point_adjustments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references live_sessions on delete cascade,
  team_id uuid not null references teams on delete cascade,
  points integer not null,
  reason text not null,
  created_at timestamptz not null default now()
);
alter table point_adjustments enable row level security;
create policy admin_all on point_adjustments for all using (is_admin()) with check (is_admin());

-- Rival escolhida por cada equipe numa partida.
create table if not exists rivalries (
  session_id uuid not null references live_sessions on delete cascade,
  team_id uuid not null references teams on delete cascade,
  rival_id uuid not null references teams on delete cascade,
  primary key (session_id, team_id),
  check (team_id <> rival_id)
);
alter table rivalries enable row level security;
create policy admin_all on rivalries for all using (is_admin()) with check (is_admin());

-- ---------------------------------------------------------------------------
-- Pontuação de uma resposta, conforme o modificador
-- ---------------------------------------------------------------------------

create or replace function answer_points(p_modifier text, p_correct boolean, p_max integer,
                                         p_elapsed integer, p_limit integer)
returns integer language sql immutable as $$
  select case p_modifier
    when 'double'    then case when p_correct then 2 * score_for(p_max, p_elapsed, p_limit) else 0 end
    when 'wrong'     then case when p_correct then 0 else score_for(p_max, p_elapsed, p_limit) end
    when 'ultimatum' then case when p_correct then score_for(p_max, p_elapsed, p_limit)
                               else -round(p_max / 2.0)::integer end
    else                  case when p_correct then score_for(p_max, p_elapsed, p_limit) else 0 end
  end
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
          answer_points(v_session.modifier, v_correct, v_q.max_points, v_elapsed, v_q.time_limit_seconds))
  on conflict (session_id, question_id, team_id) do nothing;

  if not found then return 'already_answered'; end if;
  return 'ok';
end $$;

-- Correção manual de resposta escrita: recalcula com o modificador da partida.
create or replace function host_set_correct(p_answer uuid, p_correct boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update answers a
  set is_correct = p_correct,
      points = answer_points(s.modifier, p_correct, q.max_points, a.elapsed_ms, q.time_limit_seconds)
  from questions q, live_sessions s
  where a.id = p_answer and q.id = a.question_id and s.id = a.session_id;
end $$;

-- ---------------------------------------------------------------------------
-- Arqui-inimigos
-- ---------------------------------------------------------------------------

-- Pontos que cada equipe perde/ganha por ser derrotada ou derrotar, por confronto.
create or replace function rival_penalty() returns integer
language sql immutable as $$ select 500 $$;

-- Rival que a minha equipe escolheu nesta partida (só leitura; null se ainda não escolheu).
create or replace function my_rival(p_session uuid)
returns table (id uuid, name text, tag text, color text)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.tag, t.color
  from rivalries r join teams t on t.id = r.rival_id
  where r.session_id = p_session and r.team_id = session_team_id(p_session)
$$;

-- Equipes que dá para escolher: as outras da mesma turma.
create or replace function rival_candidates(p_session uuid)
returns table (id uuid, name text, tag text, color text)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.tag, t.color
  from live_sessions s
  join quizzes q on q.id = s.quiz_id
  join teams t on t.semester_id = q.semester_id
  where s.id = p_session and t.id <> session_team_id(p_session)
    and session_team_id(p_session) is not null
  order by t.name
$$;

-- A escolha vale só até a primeira pergunta abrir (lobby) e pode ser trocada até lá.
create or replace function choose_rival(p_session uuid, p_rival uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_team uuid := session_team_id(p_session);
  v_session live_sessions;
begin
  if v_team is null then return 'not_in_team'; end if;
  select * into v_session from live_sessions where id = p_session;
  if v_session.modifier <> 'rivals' or v_session.status <> 'lobby' then return 'closed'; end if;
  if p_rival = v_team
     or not exists (select 1 from teams t join quizzes q on q.semester_id = t.semester_id
                    where t.id = p_rival and q.id = v_session.quiz_id) then
    return 'invalid';
  end if;
  insert into rivalries (session_id, team_id, rival_id) values (p_session, v_team, p_rival)
  on conflict (session_id, team_id) do update set rival_id = excluded.rival_id;
  return 'ok';
end $$;

-- Acerto de contas ao encerrar: compara os pontos das respostas na partida. Roda uma vez só.
create or replace function settle_rivalries(p_session uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from live_sessions where id = p_session and modifier = 'rivals')
     or exists (select 1 from point_adjustments where session_id = p_session) then
    return;
  end if;

  with score as (
    select r.team_id, r.rival_id,
           coalesce((select sum(points) from answers where session_id = p_session and team_id = r.team_id), 0) as mine,
           coalesce((select sum(points) from answers where session_id = p_session and team_id = r.rival_id), 0) as theirs
    from rivalries r where r.session_id = p_session
  )
  insert into point_adjustments (session_id, team_id, points, reason)
  select p_session,
         case when mine > theirs then rival_id else team_id end,
         -rival_penalty(),
         case when mine > theirs then 'arqui-inimigos: derrotada' else 'arqui-inimigos: derrota' end
  from score
  where mine <> theirs;   -- empate: ninguém perde
end $$;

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
    perform settle_rivalries(p_session);
    return 'finished';
  end if;

  update live_sessions
  set status = 'question', current_position = v_next, question_started_at = now()
  where id = p_session;
  return 'question';
end $$;

create or replace function host_finish(p_session uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update live_sessions set status = 'finished' where id = p_session;
  perform settle_rivalries(p_session);
end $$;

-- Abrir sala agora recebe o modificador; encerra a anterior (e acerta as contas dela).
drop function if exists host_open_session(uuid);
create or replace function host_open_session(p_quiz uuid, p_modifier text default 'none') returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_old uuid;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  for v_old in select id from live_sessions where status <> 'finished' loop
    update live_sessions set status = 'finished' where id = v_old;
    perform settle_rivalries(v_old);
  end loop;
  insert into live_sessions (quiz_id, modifier) values (p_quiz, p_modifier) returning id into v_id;
  return v_id;
end $$;

grant execute on function my_rival(uuid), rival_candidates(uuid), choose_rival(uuid, uuid),
  host_open_session(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Ranking: respostas + ajustes
-- ---------------------------------------------------------------------------

create or replace function get_standings(p_course text default 'historia')
returns table (team_id uuid, name text, tag text, color text, logo text, points bigint)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.tag, t.color, t.logo,
         t.bonus_points
           + coalesce((select sum(a.points) from answers a where a.team_id = t.id), 0)
           + coalesce((select sum(p.points) from point_adjustments p where p.team_id = t.id), 0)
  from teams t
  where t.semester_id = active_semester_id(p_course)
  order by 6 desc, t.name
$$;
grant execute on function get_standings(text) to anon, authenticated;

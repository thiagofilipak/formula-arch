-- Mais modificadores e arqui-inimigos com sorteio. Rode depois do 0004.
--   challenger  desafiante: a(s) equipe(s) em último no ranking da turma, ao começar, pontuam em dobro
--   roulette    roleta russa: uma pergunta sorteada em segredo vale 5x
--   rivals      quem não escolheu rival é sorteada ao começar, e os confrontos aparecem num passo
--               próprio ('matchups') antes da primeira pergunta

alter table live_sessions drop constraint if exists live_sessions_modifier_check;
alter table live_sessions add constraint live_sessions_modifier_check
  check (modifier in ('none', 'double', 'wrong', 'rivals', 'ultimatum', 'challenger', 'roulette'));

alter table live_sessions drop constraint if exists live_sessions_status_check;
alter table live_sessions add constraint live_sessions_status_check
  check (status in ('lobby', 'matchups', 'question', 'reveal', 'finished'));

-- Equipes desafiantes da partida (fixadas ao começar). Público: o aviso mostra quem são.
alter table live_sessions add column if not exists challenger_ids uuid[] not null default '{}';

-- A pergunta da roleta fica fora do alcance dos alunos (live_sessions é legível por eles).
create table if not exists session_secrets (
  session_id uuid primary key references live_sessions on delete cascade,
  roulette_position integer
);
alter table session_secrets enable row level security;
create policy admin_all on session_secrets for all using (is_admin()) with check (is_admin());

alter table rivalries add column if not exists auto boolean not null default false;

-- ---------------------------------------------------------------------------
-- Pontuação: o multiplicador da equipe na pergunta e a regra de cada modificador
-- ---------------------------------------------------------------------------

create or replace function team_total(p_team uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select t.bonus_points
         + coalesce((select sum(points) from answers where team_id = t.id), 0)
         + coalesce((select sum(points) from point_adjustments where team_id = t.id), 0)
  from teams t where t.id = p_team
$$;

create or replace function score_multiplier(p_session uuid, p_position integer, p_team uuid)
returns integer language sql stable security definer set search_path = public as $$
  select case s.modifier
    when 'double'     then 2
    when 'challenger' then case when p_team = any(s.challenger_ids) then 2 else 1 end
    when 'roulette'   then case when coalesce((select roulette_position from session_secrets
                                               where session_id = s.id), -1) = p_position
                                then 5 else 1 end
    else 1
  end
  from live_sessions s where s.id = p_session
$$;

drop function if exists answer_points(text, boolean, integer, integer, integer);
create or replace function answer_points(p_modifier text, p_correct boolean, p_max integer,
                                         p_elapsed integer, p_limit integer, p_mult integer default 1)
returns integer language sql immutable as $$
  select p_mult * case p_modifier
    when 'wrong'     then case when p_correct then 0 else score_for(p_max, p_elapsed, p_limit) end
    when 'ultimatum' then case when p_correct then score_for(p_max, p_elapsed, p_limit)
                               else -round(p_max / 2.0)::integer end
    else                  case when p_correct then score_for(p_max, p_elapsed, p_limit) else 0 end
  end
$$;

-- O que a pergunta aberta vale para a minha equipe (1, 2 ou 5): o telão e o celular avisam.
create or replace function question_multiplier(p_session uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce(score_multiplier(s.id, s.current_position, session_team_id(s.id)), 1)
  from live_sessions s
  where s.id = p_session and s.status in ('question', 'reveal')
    and (session_team_id(s.id) is not null or is_admin())
$$;
grant execute on function question_multiplier(uuid) to authenticated;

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
          answer_points(v_session.modifier, v_correct, v_q.max_points, v_elapsed, v_q.time_limit_seconds,
                        score_multiplier(p_session, v_q.position, v_team)))
  on conflict (session_id, question_id, team_id) do nothing;

  if not found then return 'already_answered'; end if;
  return 'ok';
end $$;

create or replace function host_set_correct(p_answer uuid, p_correct boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update answers a
  set is_correct = p_correct,
      points = answer_points(s.modifier, p_correct, q.max_points, a.elapsed_ms, q.time_limit_seconds,
                             score_multiplier(s.id, q.position, a.team_id))
  from questions q, live_sessions s
  where a.id = p_answer and q.id = a.question_id and s.id = a.session_id;
end $$;

-- ---------------------------------------------------------------------------
-- Confrontos dos arqui-inimigos (visíveis só depois que a sala sai do lobby)
-- ---------------------------------------------------------------------------

create or replace function get_rivalries(p_session uuid)
returns table (team_name text, team_tag text, team_color text,
               rival_name text, rival_tag text, rival_color text, auto boolean)
language sql stable security definer set search_path = public as $$
  select t.name, t.tag, t.color, r.name, r.tag, r.color, v.auto
  from live_sessions s
  join rivalries v on v.session_id = s.id
  join teams t on t.id = v.team_id
  join teams r on r.id = v.rival_id
  where s.id = p_session and s.status <> 'lobby'
    and (session_team_id(s.id) is not null or is_admin())
  order by t.name
$$;
grant execute on function get_rivalries(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Começar o quiz: sorteios e fixações que dependem do modificador
-- ---------------------------------------------------------------------------

create or replace function host_next(p_session uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_s live_sessions; v_next integer; v_semester uuid; v_team record; v_rival uuid;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  select * into v_s from live_sessions where id = p_session for update;
  select semester_id into v_semester from quizzes where id = v_s.quiz_id;

  if v_s.status = 'lobby' then
    if v_s.modifier = 'challenger' then
      update live_sessions set challenger_ids = coalesce((
        select array_agg(id) from teams
        where semester_id = v_semester
          and team_total(id) = (select min(team_total(id)) from teams where semester_id = v_semester)
      ), '{}') where id = p_session;
    elsif v_s.modifier = 'roulette' then
      insert into session_secrets (session_id, roulette_position)
      values (p_session, (select position from questions where quiz_id = v_s.quiz_id
                          order by random() limit 1))
      on conflict (session_id) do update set roulette_position = excluded.roulette_position;
    elsif v_s.modifier = 'rivals' then
      -- Quem não escolheu ganha uma rival sorteada; ninguém fica de fora.
      for v_team in select id from teams where semester_id = v_semester
                    and id not in (select team_id from rivalries where session_id = p_session) loop
        select id into v_rival from teams
        where semester_id = v_semester and id <> v_team.id order by random() limit 1;
        if v_rival is not null then
          insert into rivalries (session_id, team_id, rival_id, auto)
          values (p_session, v_team.id, v_rival, true);
        end if;
      end loop;
      update live_sessions set status = 'matchups' where id = p_session;
      return 'matchups';
    end if;
  end if;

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

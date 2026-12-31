-- Fecha dois furos do jogo ao vivo. Rode depois do 0012.
--
-- 1) O ranking público (get_standings) somava a resposta da pergunta ainda aberta: qualquer pessoa, até sem
--    login, via os pontos de uma equipe subirem assim que ela acertava, antes da revelação. Agora a pergunta
--    em andamento só entra na soma quando é revelada.
-- 2) submit_answer aceitava textos de qualquer tamanho. Agora o texto tem no máximo 300 caracteres.

create or replace function get_standings(p_course text default 'historia')
returns table (team_id uuid, name text, tag text, color text, logo text, points bigint)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.tag, t.color, t.logo,
         t.bonus_points
           + coalesce((select sum(a.points) from answers a
                       where a.team_id = t.id
                         and not exists (select 1
                                         from live_sessions s
                                         join questions q on q.quiz_id = s.quiz_id and q.position = s.current_position
                                         where s.id = a.session_id and s.status = 'question' and q.id = a.question_id)), 0)
           + coalesce((select sum(p.points) from point_adjustments p where p.team_id = t.id), 0)
  from teams t
  where t.semester_id = active_semester_id(p_course)
  order by 6 desc, t.name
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
  if v_elapsed > v_q.time_limit_seconds * 1000 + 1500 then return 'too_late'; end if;

  if v_q.kind = 'choice' then
    if p_choice is null then return 'invalid'; end if;
    v_correct := p_choice = v_q.correct_option;
  else
    if char_length(coalesce(p_text, '')) > 300 then return 'invalid'; end if;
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

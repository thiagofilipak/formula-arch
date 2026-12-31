-- Relâmpago: o "choque". Rode depois do 0015.
--
-- A equipe que responde primeiro e ERRA leva um choque: fica sem poder responder a pergunta seguinte
-- (só ela; na outra depois dessa já está livre). Os pontos não mudam, e a pergunta errada continua perdida
-- para todo mundo. Se o professor aceitar a resposta depois (resposta de texto com erro de digitação),
-- ela deixa de estar errada e a equipe não leva choque: o banco confere is_correct na hora do envio.
--
-- "Pergunta seguinte" é a de maior posição abaixo da atual no mesmo quiz, então buracos na numeração
-- não atrapalham. No relâmpago só uma equipe responde cada pergunta, logo no máximo uma está em choque.

-- Interna: usada pelo submit_answer e pelo aviso do celular. Os alunos não chamam direto.
create or replace function team_shocked(p_session uuid, p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from live_sessions s
    join questions cur on cur.quiz_id = s.quiz_id and cur.position = s.current_position
    join questions prev on prev.quiz_id = s.quiz_id
         and prev.position = (select max(position) from questions
                              where quiz_id = s.quiz_id and position < cur.position)
    join answers a on a.session_id = s.id and a.question_id = prev.id and a.team_id = p_team
    where s.id = p_session and s.modifier = 'lightning' and s.status in ('question', 'reveal')
      and a.is_correct = false
  )
$$;
revoke execute on function team_shocked(uuid, uuid) from public, anon, authenticated;

-- A minha equipe está em choque nesta pergunta? O celular mostra o aviso em vez da pergunta.
create or replace function lightning_shocked(p_session uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(team_shocked(p_session, session_team_id(p_session)), false)
$$;
revoke execute on function lightning_shocked(uuid) from public, anon;
grant execute on function lightning_shocked(uuid) to authenticated;

-- submit_answer do 0015 + o choque (devolve 'shocked').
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

  -- Relâmpago: errou como primeira equipe na pergunta anterior, então fica de fora desta.
  if team_shocked(p_session, v_team) then return 'shocked'; end if;

  if v_q.kind = 'choice' then
    if p_choice is null then return 'invalid'; end if;
    v_correct := p_choice = v_q.correct_option;
  else
    if char_length(coalesce(p_text, '')) > 300 then return 'invalid'; end if;
    if normalize_answer(p_text) = '' then return 'invalid'; end if;
    v_correct := exists (select 1 from unnest(v_q.accepted_answers) acc
                         where normalize_answer(acc) = normalize_answer(p_text));
  end if;

  -- Relâmpago: uma resposta de outra equipe já fechou a pergunta.
  if v_session.modifier = 'lightning' then
    perform pg_advisory_xact_lock(hashtextextended('lightning:' || p_session::text, 0));
    if exists (select 1 from answers
               where session_id = p_session and question_id = v_q.id and team_id <> v_team) then
      return 'taken';
    end if;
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

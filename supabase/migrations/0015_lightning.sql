-- Modificador "relâmpago". Rode depois do 0014.
--
-- Só a primeira equipe a enviar resposta numa pergunta responde: a pergunta fica dela e as outras ficam
-- de fora. Quem for mais rápido leva os pontos (a pontuação é a normal: acertou, pontua; errou, 0), e se a
-- primeira resposta estiver errada a pergunta se perde para todo mundo.
--
-- As respostas chegam em paralelo, então a decisão de quem foi primeiro é serializada com um lock de
-- transação por sessão: a segunda chamada espera a primeira gravar e só então confere se a pergunta já
-- tem dono. Só submit_answer grava em answers (os alunos não têm acesso direto à tabela).

alter table live_sessions drop constraint if exists live_sessions_modifier_check;
alter table live_sessions add constraint live_sessions_modifier_check
  check (modifier in ('none', 'double', 'wrong', 'rivals', 'ultimatum', 'challenger', 'roulette', 'lightning'));

-- submit_answer do 0013 + a regra do relâmpago (devolve 'taken' quando outra equipe já respondeu).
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

-- Quem levou a pergunta aberta (só o nome da equipe, nunca se acertou): o celular das outras equipes avisa.
-- Vale só no relâmpago e só para quem está numa equipe da turma ou é o professor.
create or replace function lightning_winner(p_session uuid) returns text
language sql stable security definer set search_path = public as $$
  select t.name
  from live_sessions s
  join questions q on q.quiz_id = s.quiz_id and q.position = s.current_position
  join answers a on a.session_id = s.id and a.question_id = q.id
  join teams t on t.id = a.team_id
  where s.id = p_session and s.modifier = 'lightning' and s.status in ('question', 'reveal')
    and (session_team_id(p_session) is not null or is_admin())
  order by a.created_at
  limit 1
$$;

revoke execute on function lightning_winner(uuid) from public, anon;
grant execute on function lightning_winner(uuid) to authenticated;

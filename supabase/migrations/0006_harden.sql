-- Endurecimento dos modificadores. Rode depois do 0005.
--
-- Toda função nova no schema public nasce executável por anon e authenticated. As auxiliares
-- abaixo são internas (security definer): chamadas direto por um aluno, score_multiplier revelaria
-- qual pergunta é a da roleta russa e settle_rivalries acertaria os arqui-inimigos antes da hora.

revoke execute on function score_multiplier(uuid, integer, uuid) from public, anon, authenticated;
revoke execute on function team_total(uuid) from public, anon, authenticated;
revoke execute on function settle_rivalries(uuid) from public, anon, authenticated;

-- As de uso do jogo exigem sessão: anon não precisa delas.
revoke execute on function question_multiplier(uuid), get_rivalries(uuid), my_rival(uuid),
  rival_candidates(uuid), choose_rival(uuid, uuid), host_open_session(uuid, text) from public, anon;

-- Duas chamadas ao mesmo tempo (professor encerrando enquanto o telão avança) não podem
-- acertar as contas duas vezes: a trava da partida serializa.
create or replace function settle_rivalries(p_session uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from live_sessions where id = p_session for update;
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
  where mine <> theirs;
end $$;
revoke execute on function settle_rivalries(uuid) from public, anon, authenticated;

-- Trava no avanço do quiz: host_next não pula uma pergunta que ainda está aberta.
--
-- Encontrado no ensaio com telas reais: um clique duplo em "primeira pergunta" atravessou a pergunta 1.
-- A tela do telão agora também espera um instante entre uma etapa e outra, mas a regra tem de valer no
-- banco, porque o clique repetido pode vir de outra aba ou de um pedido refeito pela rede.
-- Mesma função da 0005, com uma única linha nova (o retorno antecipado).

create or replace function host_next(p_session uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_s live_sessions; v_next integer; v_semester uuid; v_team record; v_rival uuid;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  select * into v_s from live_sessions where id = p_session for update;
  select semester_id into v_semester from quizzes where id = v_s.quiz_id;

  -- Só avança a partir de uma tela em que "avançar" faz sentido: sala aberta, confrontos ou revelação.
  -- Com a pergunta ainda aberta (ou o quiz já encerrado) a chamada não faz nada. Assim, um clique duplo,
  -- uma segunda aba ou um pedido repetido pela rede não conseguem pular uma pergunta.
  if v_s.status in ('question', 'finished') then return v_s.status; end if;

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

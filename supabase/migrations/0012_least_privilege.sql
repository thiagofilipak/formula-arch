-- Menor privilégio: segunda camada de defesa por baixo das regras de linha (RLS).
--
-- O Supabase entrega, por padrão, todas as permissões de tabela aos papéis anon (qualquer visitante)
-- e authenticated (qualquer aluno logado), e deixa só o RLS segurando. Aqui tiramos tudo e devolvemos
-- apenas o que o site realmente usa (mapeado em src/): se uma regra de linha for escrita errada um dia,
-- o dado continua inacessível. As funções internas (SECURITY DEFINER) rodam como dono e não são afetadas.
-- Rode depois do 0011.

-- 1) Tudo fechado para visitantes e logados...
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- ...e tabelas e funções novas já nascem fechadas (só dá acesso quem conceder de propósito).
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

-- 2) Visitantes (anon) não acessam nenhuma tabela. O ranking e o hall vêm de funções (get_standings,
--    get_team_members, get_hall_of_fame), que continuam abertas.

-- 3) Logados: só leitura onde o site só lê (o RLS ainda limita tudo ao admin, exceto live_sessions)...
grant select on answers, hall_of_fame, hall_students, live_sessions, point_adjustments to authenticated;

-- ...e edição onde o painel do admin edita (o RLS deixa só o admin escrever).
grant select, insert, update, delete on questions, teams, team_members to authenticated;
grant select, insert, update on semesters to authenticated;
grant select, insert on quizzes to authenticated;

-- admins, rivalries, session_secrets e hall_of_fame_members ficam sem acesso direto algum.

-- 4) Funções puras de apoio não precisam ser chamáveis por visitantes (os logados e as funções internas seguem usando).
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('answer_points', 'score_for', 'normalize_answer', 'rival_penalty')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;

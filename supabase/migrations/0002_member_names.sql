-- Nome dos integrantes, para o ranking público mostrar quem está em cada equipe.
-- Rode depois do 0001 (SQL Editor do Supabase).

alter table team_members add column if not exists name text;

-- Integrantes de uma equipe do semestre ativo: só os nomes. Os e-mails continuam privados
-- (a tabela segue fechada pelas regras do 0001; esta função devolve apenas a coluna name).
create or replace function get_team_members(p_team uuid)
returns table (name text)
language sql stable security definer set search_path = public as $$
  select m.name
  from team_members m
  join teams t on t.id = m.team_id
  where m.team_id = p_team
    and t.semester_id = active_semester_id()
  order by m.name nulls last
$$;
grant execute on function get_team_members(uuid) to anon, authenticated;

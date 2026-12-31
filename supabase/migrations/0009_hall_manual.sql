-- Lançamento manual de campeões de bimestres antigos no hall da fama. Rode depois do 0008.
--
-- O aluno é reconhecido pelo e-mail da FAG (hall_students.key): se ele já está no hall, ou se
-- ganha outro bimestre depois por uma coroação normal, os títulos se juntam na mesma pessoa,
-- mesmo que tenha trocado de time ou de matéria.

-- Registra um integrante no título (interno: usado pelo lançamento manual e pela coroação).
create or replace function hall_add_member(p_entry uuid, p_email text, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare v_student uuid;
begin
  insert into hall_students (key, name) values (lower(trim(p_email)), nullif(trim(p_name), ''))
  on conflict (key) do update set name = coalesce(excluded.name, hall_students.name)
  returning id into v_student;
  insert into hall_of_fame_members (entry_id, student_id) values (p_entry, v_student) on conflict do nothing;
end $$;
revoke execute on function hall_add_member(uuid, text, text) from public, anon, authenticated;

-- p_members: [{"email": "...@minha.fag.edu.br", "name": "Fulano"}, ...]
create or replace function admin_add_champion(
  p_course text, p_year integer, p_bimester integer, p_team_name text, p_team_tag text,
  p_team_color text, p_points integer, p_members jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_entry uuid; v_member jsonb; v_email text;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  if p_course not in ('historia', 'brasileira') then raise exception 'matéria inválida'; end if;
  if p_bimester not in (1, 2) then raise exception 'bimestre inválido'; end if;
  if p_year not between 2000 and 2100 then raise exception 'ano inválido'; end if;
  if nullif(trim(p_team_name), '') is null then raise exception 'informe o nome do time'; end if;
  if char_length(trim(p_team_tag)) not between 1 and 3 then raise exception 'a sigla tem de 1 a 3 letras'; end if;
  if coalesce(p_points, 0) < 0 then raise exception 'pontos inválidos'; end if;
  if jsonb_typeof(p_members) is distinct from 'array' or jsonb_array_length(p_members) = 0 then
    raise exception 'informe ao menos um integrante';
  end if;
  if exists (select 1 from hall_of_fame where course = p_course and year = p_year and bimester = p_bimester
             and lower(team_name) = lower(trim(p_team_name))) then
    raise exception 'este time já está registrado neste bimestre';
  end if;

  for v_member in select * from jsonb_array_elements(p_members) loop
    v_email := lower(trim(v_member ->> 'email'));
    if v_email is null or v_email not like '%@minha.fag.edu.br' then
      raise exception 'e-mail fora do domínio da FAG: %', coalesce(v_email, '(vazio)');
    end if;
  end loop;

  insert into hall_of_fame (semester_id, course, year, bimester, team_name, team_tag, team_color, points)
  values (null, p_course, p_year, p_bimester, trim(p_team_name), upper(trim(p_team_tag)),
          coalesce(nullif(trim(p_team_color), ''), '#888888'), coalesce(p_points, 0))
  returning id into v_entry;

  for v_member in select * from jsonb_array_elements(p_members) loop
    perform hall_add_member(v_entry, v_member ->> 'email', v_member ->> 'name');
  end loop;
  return v_entry;
end $$;

-- Remove um título (lançamento errado). Alunos que ficarem sem título saem do hall.
create or replace function admin_remove_champion(p_entry uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  delete from hall_of_fame where id = p_entry;
  delete from hall_students s where not exists (select 1 from hall_of_fame_members m where m.student_id = s.id);
end $$;

revoke execute on function admin_add_champion(text, integer, integer, text, text, text, integer, jsonb),
  admin_remove_champion(uuid) from public, anon;
grant execute on function admin_add_champion(text, integer, integer, text, text, text, integer, jsonb),
  admin_remove_champion(uuid) to authenticated;

-- A coroação passa a usar o mesmo registro de integrantes (um só caminho para ligar o aluno pelo e-mail).
create or replace function admin_crown_bimester(p_semester uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_sem semesters;
  v_top bigint;
  v_team record;
  v_entry uuid;
  v_member record;
  v_count integer := 0;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  select * into v_sem from semesters where id = p_semester;
  if not found then raise exception 'semestre não encontrado'; end if;
  if exists (select 1 from hall_of_fame where semester_id = p_semester) then
    raise exception 'este bimestre já foi coroado';
  end if;

  select max(team_total(id)) into v_top from teams where semester_id = p_semester;
  if v_top is null or v_top <= 0 then
    raise exception 'ninguém pontuou neste semestre ainda';
  end if;

  for v_team in select * from teams where semester_id = p_semester and team_total(id) = v_top loop
    insert into hall_of_fame (semester_id, course, year, bimester, team_name, team_tag, team_color, team_logo, points)
    values (p_semester, v_sem.course, v_sem.year, v_sem.bimester, v_team.name, v_team.tag,
            v_team.color, v_team.logo, v_top)
    returning id into v_entry;
    v_count := v_count + 1;

    for v_member in select email, name from team_members where team_id = v_team.id loop
      perform hall_add_member(v_entry, v_member.email, v_member.name);
    end loop;
  end loop;
  return v_count;
end $$;

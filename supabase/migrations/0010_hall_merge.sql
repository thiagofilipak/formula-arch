-- Lançamento manual une os integrantes: se o time já está registrado naquele bimestre
-- (mesma matéria, ano, bimestre e nome), os novos integrantes entram nele em vez de dar erro.
-- Assim dá para lançar os campeões de um time um a um, ou completar um integrante esquecido.
-- Rode depois do 0009.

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

  for v_member in select * from jsonb_array_elements(p_members) loop
    v_email := lower(trim(v_member ->> 'email'));
    if v_email is null or v_email not like '%@minha.fag.edu.br' then
      raise exception 'e-mail fora do domínio da FAG: %', coalesce(v_email, '(vazio)');
    end if;
  end loop;

  select id into v_entry from hall_of_fame
  where course = p_course and year = p_year and bimester = p_bimester
    and lower(team_name) = lower(trim(p_team_name))
  order by crowned_at limit 1;

  if v_entry is null then
    insert into hall_of_fame (semester_id, course, year, bimester, team_name, team_tag, team_color, points)
    values (null, p_course, p_year, p_bimester, trim(p_team_name), upper(trim(p_team_tag)),
            coalesce(nullif(trim(p_team_color), ''), '#888888'), coalesce(p_points, 0))
    returning id into v_entry;
  elsif coalesce(p_points, 0) > 0 then
    -- time já registrado: só completa os pontos se ainda estavam zerados.
    update hall_of_fame set points = p_points where id = v_entry and points = 0;
  end if;

  for v_member in select * from jsonb_array_elements(p_members) loop
    perform hall_add_member(v_entry, v_member ->> 'email', v_member ->> 'name');
  end loop;
  return v_entry;
end $$;

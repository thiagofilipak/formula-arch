-- Ícones de time (biblioteca em src/lib/teamIcons.ts; teams.logo = "icon:<id>").
-- As funções abaixo passam a devolver o logo para o telão e o celular mostrarem o ícone.
-- Rode depois do 0010.

-- Confrontos dos arqui-inimigos, agora com o logo de cada equipe.
drop function if exists get_rivalries(uuid);
create or replace function get_rivalries(p_session uuid)
returns table (team_name text, team_tag text, team_color text, team_logo text,
               rival_name text, rival_tag text, rival_color text, rival_logo text, auto boolean)
language sql stable security definer set search_path = public as $$
  select t.name, t.tag, t.color, t.logo, r.name, r.tag, r.color, r.logo, v.auto
  from live_sessions s
  join rivalries v on v.session_id = s.id
  join teams t on t.id = v.team_id
  join teams r on r.id = v.rival_id
  where s.id = p_session and s.status <> 'lobby'
    and (session_team_id(s.id) is not null or is_admin())
  order by t.name
$$;

drop function if exists rival_candidates(uuid);
create or replace function rival_candidates(p_session uuid)
returns table (id uuid, name text, tag text, color text, logo text)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.tag, t.color, t.logo
  from live_sessions s
  join quizzes q on q.id = s.quiz_id
  join teams t on t.semester_id = q.semester_id
  where s.id = p_session and t.id <> session_team_id(p_session)
    and session_team_id(p_session) is not null
  order by t.name
$$;

revoke execute on function get_rivalries(uuid), rival_candidates(uuid) from public, anon;
grant execute on function get_rivalries(uuid), rival_candidates(uuid) to authenticated;

-- Lançamento manual de campeão, agora com o ícone do time.
drop function if exists admin_add_champion(text, integer, integer, text, text, text, integer, jsonb);
create or replace function admin_add_champion(
  p_course text, p_year integer, p_bimester integer, p_team_name text, p_team_tag text,
  p_team_color text, p_points integer, p_members jsonb, p_logo text default null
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
    insert into hall_of_fame (semester_id, course, year, bimester, team_name, team_tag, team_color, team_logo, points)
    values (null, p_course, p_year, p_bimester, trim(p_team_name), upper(trim(p_team_tag)),
            coalesce(nullif(trim(p_team_color), ''), '#888888'), nullif(trim(p_logo), ''), coalesce(p_points, 0))
    returning id into v_entry;
  else
    -- time já registrado: completa o que ainda estava vazio (pontos zerados, sem ícone).
    update hall_of_fame
    set points = case when points = 0 and coalesce(p_points, 0) > 0 then p_points else points end,
        team_logo = coalesce(team_logo, nullif(trim(p_logo), ''))
    where id = v_entry;
  end if;

  for v_member in select * from jsonb_array_elements(p_members) loop
    perform hall_add_member(v_entry, v_member ->> 'email', v_member ->> 'name');
  end loop;
  return v_entry;
end $$;

revoke execute on function admin_add_champion(text, integer, integer, text, text, text, integer, jsonb, text) from public, anon;
grant execute on function admin_add_champion(text, integer, integer, text, text, text, integer, jsonb, text) to authenticated;

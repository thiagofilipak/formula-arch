-- Hall da fama: os times campeões de cada bimestre ficam registrados para sempre.
-- Rode depois do 0007.
--
-- Modelo: cada bimestre de uma matéria é um "semestre" (turma) com ano e número do bimestre.
-- Ao encerrar o bimestre, o professor coroa o campeão: o time (nome, sigla, cor, pontos) e os
-- integrantes daquele momento são copiados para o hall. Como é uma cópia, o histórico não muda
-- se a equipe for editada, o aluno trocar de grupo ou o semestre for apagado.
-- O aluno é registrado à parte (hall_students), ligado a cada título que ganhou por um time.

alter table semesters add column if not exists year integer not null default extract(year from now())::integer;
alter table semesters add column if not exists bimester integer not null default 1
  check (bimester in (1, 2));

-- Alunos do hall. A chave é o e-mail (nunca sai do banco); o nome é o que aparece.
create table if not exists hall_students (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key = lower(key)),
  name text
);

create table if not exists hall_of_fame (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid references semesters on delete set null,   -- o título sobrevive ao semestre
  course text not null check (course in ('historia', 'brasileira')),
  year integer not null,
  bimester integer not null check (bimester in (1, 2)),
  team_name text not null,
  team_tag text not null,
  team_color text not null,
  team_logo text,
  points integer not null,
  crowned_at timestamptz not null default now(),
  unique (semester_id, team_name)
);

create table if not exists hall_of_fame_members (
  entry_id uuid not null references hall_of_fame on delete cascade,
  student_id uuid not null references hall_students on delete restrict,
  primary key (entry_id, student_id)
);

alter table hall_students enable row level security;
alter table hall_of_fame enable row level security;
alter table hall_of_fame_members enable row level security;
create policy admin_all on hall_students for all using (is_admin()) with check (is_admin());
create policy admin_all on hall_of_fame for all using (is_admin()) with check (is_admin());
create policy admin_all on hall_of_fame_members for all using (is_admin()) with check (is_admin());

-- ---------------------------------------------------------------------------
-- Coroar e desfazer (só o professor)
-- ---------------------------------------------------------------------------

-- Coroa o time (ou os times, se empatarem em primeiro) com mais pontos do semestre.
create or replace function admin_crown_bimester(p_semester uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_sem semesters;
  v_top bigint;
  v_team record;
  v_entry uuid;
  v_member record;
  v_student uuid;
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

    for v_member in select lower(email) as email, nullif(trim(name), '') as name
                    from team_members where team_id = v_team.id loop
      insert into hall_students (key, name) values (v_member.email, v_member.name)
      on conflict (key) do update set name = coalesce(excluded.name, hall_students.name)
      returning id into v_student;
      insert into hall_of_fame_members (entry_id, student_id) values (v_entry, v_student)
      on conflict do nothing;
    end loop;
  end loop;
  return v_count;
end $$;

-- Desfaz a coroação (erro de cálculo, empate a ajustar). Alunos que ficarem sem título saem do hall.
create or replace function admin_uncrown_bimester(p_semester uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  delete from hall_of_fame where semester_id = p_semester;
  delete from hall_students s where not exists (select 1 from hall_of_fame_members m where m.student_id = s.id);
end $$;

revoke execute on function admin_crown_bimester(uuid), admin_uncrown_bimester(uuid) from public, anon;
grant execute on function admin_crown_bimester(uuid), admin_uncrown_bimester(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Leitura pública: sem e-mails, só o nome do aluno e um id interno para juntar os títulos dele
-- ---------------------------------------------------------------------------

create or replace function get_hall_of_fame()
returns table (entry_id uuid, course text, year integer, bimester integer, team_name text,
               team_tag text, team_color text, team_logo text, points integer, members jsonb)
language sql stable security definer set search_path = public as $$
  select h.id, h.course, h.year, h.bimester, h.team_name, h.team_tag, h.team_color, h.team_logo, h.points,
         coalesce(jsonb_agg(jsonb_build_object('student_id', s.id, 'name', s.name) order by s.name nulls last)
                  filter (where s.id is not null), '[]'::jsonb)
  from hall_of_fame h
  left join hall_of_fame_members m on m.entry_id = h.id
  left join hall_students s on s.id = m.student_id
  group by h.id
  order by h.year desc, h.bimester desc, h.course, h.team_name
$$;
grant execute on function get_hall_of_fame() to anon, authenticated;

-- Fecha o acesso anônimo ao que exige login e fixa o search_path das funções puras.
-- Continuam abertas para anon só o ranking e os nomes das equipes (a home é pública)
-- e is_admin/current_email, que as políticas de RLS avaliam com o papel de quem consulta.

revoke execute on function
  submit_answer(uuid, integer, text), my_answer(uuid), my_team(uuid), get_current_question(uuid),
  host_next(uuid), host_reveal(uuid), host_finish(uuid), host_set_correct(uuid, boolean),
  session_team_id(uuid)
from public, anon;

-- Só são chamadas por dentro de outras funções (que rodam como dono) ou pelo gatilho de login.
revoke execute on function active_semester_id(text), enforce_email_domain() from public, anon, authenticated;

alter function rival_penalty() set search_path = public;
alter function score_for(integer, integer, integer) set search_path = public;
alter function current_email() set search_path = public;
alter function normalize_answer(text) set search_path = public;
alter function answer_points(text, boolean, integer, integer, integer, integer) set search_path = public;

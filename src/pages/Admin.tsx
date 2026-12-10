import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { supabase, INSTITUTION_DOMAIN } from "../lib/supabase";
import type { Question, QuestionKind, Quiz, Semester, Team, TeamMember } from "../lib/types";

export default function Admin() {
  const [semesters, setSemesters] = useState<Semester[]>([]);

  const load = useCallback(async () => {
    const { data } = await supabase.from("semesters").select("*").order("created_at", { ascending: false });
    setSemesters((data as Semester[]) ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const active = semesters.find((s) => s.is_active);

  return (
    <main className="admin stack">
      <nav className="row">
        <Link to="/telao">Telão</Link>
        <Link to="/">Ranking</Link>
        <button className="link" onClick={() => supabase.auth.signOut()}>
          Sair
        </button>
      </nav>
      <Semesters semesters={semesters} onChanged={load} />
      {active && (
        <>
          <Teams semester={active} />
          <Quizzes semester={active} />
        </>
      )}
    </main>
  );
}

// ---------------------------------------------------------------------------

function Semesters({ semesters, onChanged }: { semesters: Semester[]; onChanged: () => void }) {
  const [name, setName] = useState("");

  async function create(e: FormEvent) {
    e.preventDefault();
    await supabase.from("semesters").insert({ name });
    setName("");
    onChanged();
  }

  async function activate(id: string) {
    // Desativa primeiro por causa do índice único de semestre ativo.
    await supabase.from("semesters").update({ is_active: false }).eq("is_active", true);
    await supabase.from("semesters").update({ is_active: true }).eq("id", id);
    onChanged();
  }

  return (
    <section className="stack">
      <h1>Semestres</h1>
      <ul className="plain">
        {semesters.map((s) => (
          <li key={s.id} className="row">
            <span className="grow">{s.name}</span>
            {s.is_active ? <strong>ativo</strong> : <button className="secondary" onClick={() => activate(s.id)}>Ativar</button>}
          </li>
        ))}
      </ul>
      <form onSubmit={create} className="row">
        <input required placeholder="Ex.: 2027/1" value={name} onChange={(e) => setName(e.target.value)} />
        <button>Criar semestre</button>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------

function Teams({ semester }: { semester: Semester }) {
  const [teams, setTeams] = useState<Team[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);

  const load = useCallback(async () => {
    const [t, m] = await Promise.all([
      supabase.from("teams").select("*").eq("semester_id", semester.id).order("name"),
      supabase.from("team_members").select("*").eq("semester_id", semester.id).order("email"),
    ]);
    setTeams((t.data as Team[]) ?? []);
    setMembers((m.data as TeamMember[]) ?? []);
  }, [semester.id]);

  useEffect(() => {
    load();
  }, [load]);

  async function create() {
    await supabase.from("teams").insert({ semester_id: semester.id, name: "Nova equipe", tag: "NOV" });
    load();
  }

  return (
    <section className="stack">
      <h1>Equipes — {semester.name}</h1>
      {teams.map((t) => (
        <TeamEditor
          key={t.id}
          team={t}
          members={members.filter((m) => m.team_id === t.id)}
          onChanged={load}
        />
      ))}
      <button onClick={create}>Adicionar equipe</button>
    </section>
  );
}

function TeamEditor(props: { team: Team; members: TeamMember[]; onChanged: () => void }) {
  const { team, members, onChanged } = props;
  const [draft, setDraft] = useState(team);
  const [emails, setEmails] = useState(members.map((m) => m.email).join("\n"));
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => setDraft(team), [team]);
  useEffect(() => setEmails(members.map((m) => m.email).join("\n")), [members]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const list = [...new Set(emails.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))];
    const invalid = list.filter((em) => !em.endsWith(INSTITUTION_DOMAIN));
    if (invalid.length) {
      setMessage(`E-mails fora do domínio: ${invalid.join(", ")}`);
      return;
    }

    const { error: teamError } = await supabase
      .from("teams")
      .update({
        name: draft.name,
        tag: draft.tag.toUpperCase().slice(0, 3),
        color: draft.color,
        logo: draft.logo || null,
        bonus_points: draft.bonus_points,
      })
      .eq("id", team.id);
    if (teamError) {
      setMessage(teamError.message);
      return;
    }

    const current = members.map((m) => m.email);
    const removed = current.filter((em) => !list.includes(em));
    const added = list.filter((em) => !current.includes(em));
    if (removed.length) {
      await supabase.from("team_members").delete().eq("team_id", team.id).in("email", removed);
    }
    if (added.length) {
      const { error } = await supabase
        .from("team_members")
        .insert(added.map((email) => ({ email, team_id: team.id, semester_id: team.semester_id })));
      if (error) {
        setMessage(
          error.code === "23505" ? "Algum desses e-mails já está em outra equipe." : error.message,
        );
        onChanged();
        return;
      }
    }
    setMessage("Salvo.");
    onChanged();
  }

  async function remove() {
    if (!confirm(`Excluir a equipe ${team.name}? Os pontos dela somem do ranking.`)) return;
    await supabase.from("teams").delete().eq("id", team.id);
    onChanged();
  }

  return (
    <form onSubmit={save} className="card stack">
      <div className="row wrap">
        <label>
          Nome
          <input required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </label>
        <label>
          Sigla
          <input
            required
            maxLength={3}
            size={4}
            value={draft.tag}
            onChange={(e) => setDraft({ ...draft, tag: e.target.value })}
          />
        </label>
        <label>
          Cor
          <input type="color" value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} />
        </label>
        <label>
          Logo
          <input
            placeholder="ex.: 2"
            size={6}
            value={draft.logo ?? ""}
            onChange={(e) => setDraft({ ...draft, logo: e.target.value })}
          />
        </label>
        <label>
          Pontos extras
          <input
            type="number"
            value={draft.bonus_points}
            onChange={(e) => setDraft({ ...draft, bonus_points: Number(e.target.value) })}
          />
        </label>
      </div>
      <label>
        E-mails dos integrantes (um por linha)
        <textarea rows={4} value={emails} onChange={(e) => setEmails(e.target.value)} />
      </label>
      <div className="row">
        <button>Salvar</button>
        <button type="button" className="secondary" onClick={remove}>
          Excluir
        </button>
        {message && <span className="muted">{message}</span>}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------

function Quizzes({ semester }: { semester: Semester }) {
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [title, setTitle] = useState("");

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("quizzes")
      .select("*")
      .eq("semester_id", semester.id)
      .order("created_at", { ascending: false });
    setQuizzes((data as Quiz[]) ?? []);
  }, [semester.id]);

  useEffect(() => {
    load();
  }, [load]);

  async function create(e: FormEvent) {
    e.preventDefault();
    const { data } = await supabase.from("quizzes").insert({ semester_id: semester.id, title }).select().single();
    setTitle("");
    await load();
    if (data) setSelected((data as Quiz).id);
  }

  return (
    <section className="stack">
      <h1>Quizzes</h1>
      <ul className="plain">
        {quizzes.map((q) => (
          <li key={q.id}>
            <button className={selected === q.id ? "" : "secondary"} onClick={() => setSelected(q.id)}>
              {q.title}
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={create} className="row">
        <input required placeholder="Ex.: Semana 3 — Gótico" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button>Criar quiz</button>
      </form>
      {selected && <QuestionsEditor key={selected} quizId={selected} />}
    </section>
  );
}

function QuestionsEditor({ quizId }: { quizId: string }) {
  const [questions, setQuestions] = useState<Question[]>([]);

  const load = useCallback(async () => {
    const { data } = await supabase.from("questions").select("*").eq("quiz_id", quizId).order("position");
    setQuestions((data as Question[]) ?? []);
  }, [quizId]);

  useEffect(() => {
    load();
  }, [load]);

  async function add(kind: QuestionKind) {
    const position = questions.length ? questions[questions.length - 1].position + 1 : 0;
    await supabase.from("questions").insert({
      quiz_id: quizId,
      position,
      kind,
      prompt: "Nova pergunta",
      options: kind === "choice" ? ["", "", "", ""] : [],
      correct_option: kind === "choice" ? 0 : null,
    });
    load();
  }

  async function move(index: number, delta: number) {
    const a = questions[index];
    const b = questions[index + delta];
    if (!a || !b) return;
    // Troca em três passos por causa do unique (quiz_id, position).
    await supabase.from("questions").update({ position: -1 }).eq("id", a.id);
    await supabase.from("questions").update({ position: a.position }).eq("id", b.id);
    await supabase.from("questions").update({ position: b.position }).eq("id", a.id);
    load();
  }

  return (
    <div className="stack">
      {questions.map((q, i) => (
        <QuestionEditor
          key={q.id}
          index={i}
          question={q}
          onChanged={load}
          onMove={(delta) => move(i, delta)}
        />
      ))}
      <div className="row">
        <button onClick={() => add("choice")}>+ Múltipla escolha</button>
        <button onClick={() => add("text")}>+ Resposta escrita</button>
      </div>
    </div>
  );
}

function QuestionEditor(props: {
  index: number;
  question: Question;
  onChanged: () => void;
  onMove: (delta: number) => void;
}) {
  const { index, question, onChanged, onMove } = props;
  const [draft, setDraft] = useState(question);
  const [accepted, setAccepted] = useState(question.accepted_answers.join("\n"));
  const [saved, setSaved] = useState(false);

  useEffect(() => setDraft(question), [question]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const options = draft.options.map((o) => o.trim()).filter(Boolean);
    await supabase
      .from("questions")
      .update({
        prompt: draft.prompt,
        options: draft.kind === "choice" ? options : [],
        correct_option: draft.kind === "choice" ? Math.min(draft.correct_option ?? 0, options.length - 1) : null,
        accepted_answers:
          draft.kind === "text" ? accepted.split("\n").map((s) => s.trim()).filter(Boolean) : [],
        time_limit_seconds: draft.time_limit_seconds,
        max_points: draft.max_points,
      })
      .eq("id", question.id);
    setSaved(true);
    onChanged();
  }

  async function remove() {
    if (!confirm("Excluir esta pergunta?")) return;
    await supabase.from("questions").delete().eq("id", question.id);
    onChanged();
  }

  const setOption = (i: number, value: string) => {
    const options = [...draft.options];
    options[i] = value;
    setDraft({ ...draft, options });
    setSaved(false);
  };

  return (
    <form onSubmit={save} className="card stack" onChange={() => setSaved(false)}>
      <div className="row spread">
        <strong>
          {index + 1}. {question.kind === "choice" ? "Múltipla escolha" : "Resposta escrita"}
        </strong>
        <span className="row">
          <button type="button" className="secondary" onClick={() => onMove(-1)}>↑</button>
          <button type="button" className="secondary" onClick={() => onMove(1)}>↓</button>
        </span>
      </div>
      <label>
        Enunciado
        <textarea rows={2} value={draft.prompt} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} />
      </label>

      {draft.kind === "choice" ? (
        <div className="stack">
          {draft.options.map((opt, i) => (
            <label key={i} className="row">
              <input
                type="radio"
                name={`correct-${question.id}`}
                checked={draft.correct_option === i}
                onChange={() => setDraft({ ...draft, correct_option: i })}
              />
              <input className="grow" placeholder={`Opção ${i + 1}`} value={opt} onChange={(e) => setOption(i, e.target.value)} />
            </label>
          ))}
          {draft.options.length < 6 && (
            <button type="button" className="link" onClick={() => setOption(draft.options.length, "")}>
              + opção
            </button>
          )}
          <span className="muted">Marque a opção correta.</span>
        </div>
      ) : (
        <label>
          Respostas aceitas (uma por linha; maiúsculas e acentos são ignorados)
          <textarea rows={3} value={accepted} onChange={(e) => setAccepted(e.target.value)} />
        </label>
      )}

      <div className="row wrap">
        <label>
          Tempo (s)
          <input
            type="number"
            min={5}
            value={draft.time_limit_seconds}
            onChange={(e) => setDraft({ ...draft, time_limit_seconds: Number(e.target.value) })}
          />
        </label>
        <label>
          Pontos máx.
          <input
            type="number"
            min={0}
            step={100}
            value={draft.max_points}
            onChange={(e) => setDraft({ ...draft, max_points: Number(e.target.value) })}
          />
        </label>
      </div>
      <div className="row">
        <button>Salvar</button>
        <button type="button" className="secondary" onClick={remove}>
          Excluir
        </button>
        {saved && <span className="muted">Salvo.</span>}
      </div>
    </form>
  );
}

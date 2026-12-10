import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { COURSES, courseName, type CourseId } from "../lib/courses";
import { supabase } from "../lib/supabase";
import { OPTION_COLORS, OPTION_SHAPES, useCountdown, useLiveSession } from "../lib/live";
import type { Answer, LiveSession, Question, Quiz, Team } from "../lib/types";

export default function Host() {
  const { live, refresh } = useLiveSession();
  const [teams, setTeams] = useState<Team[]>([]);
  const quizId = live?.quiz_id;

  // Placar com as equipes da turma do quiz no ar (cada matéria tem o seu semestre ativo).
  useEffect(() => {
    setTeams([]);
    if (!quizId) return;
    let cancelled = false;
    (async () => {
      const { data: quiz } = await supabase.from("quizzes").select("semester_id").eq("id", quizId).single();
      if (!quiz || cancelled) return;
      const { data } = await supabase.from("teams").select("*").eq("semester_id", quiz.semester_id).order("name");
      if (!cancelled) setTeams((data as Team[]) ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [quizId]);

  if (live === undefined) return <p className="center muted">Carregando…</p>;

  return (
    <div className="host">
      <nav className="host-nav">
        <Link to="/admin">Admin</Link>
        <Link to="/">Ranking</Link>
      </nav>
      {!live || live.status === "finished" ? (
        <>
          {live && <SessionScoreboard live={live} teams={teams} title="Resultado do quiz" />}
          <QuizPicker onOpened={refresh} />
        </>
      ) : (
        <LiveHost live={live} teams={teams} />
      )}
    </div>
  );
}

type QuizWithCourse = Quiz & { semesters: { course: CourseId } };

function QuizPicker({ onOpened }: { onOpened: () => void }) {
  const [quizzes, setQuizzes] = useState<QuizWithCourse[]>([]);

  // Quizzes das turmas ativas das duas matérias, agrupados por matéria.
  useEffect(() => {
    supabase
      .from("quizzes")
      .select("*, semesters!inner(is_active, course)")
      .eq("semesters.is_active", true)
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        const list = (data as QuizWithCourse[]) ?? [];
        const order = (q: QuizWithCourse) => COURSES.findIndex((c) => c.id === q.semesters.course);
        setQuizzes(list.sort((a, b) => order(a) - order(b)));
      });
  }, []);

  async function open(quizId: string) {
    const { error } = await supabase.rpc("host_open_session", { p_quiz: quizId });
    if (error) alert(error.message);
    else onOpened();
  }

  return (
    <section className="stack">
      <h1>Escolha o quiz</h1>
      {quizzes.length === 0 && (
        <p className="muted">
          Nenhum quiz neste semestre. Crie um no <Link to="/admin">admin</Link>.
        </p>
      )}
      {quizzes.map((q) => (
        <button key={q.id} onClick={() => open(q.id)}>
          Abrir sala: {q.title} <span className="muted">({courseName(q.semesters.course)})</span>
        </button>
      ))}
    </section>
  );
}

function useSessionData(live: LiveSession) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);

  useEffect(() => {
    supabase
      .from("questions")
      .select("*")
      .eq("quiz_id", live.quiz_id)
      .order("position")
      .then(({ data }) => setQuestions((data as Question[]) ?? []));
  }, [live.quiz_id]);

  const loadAnswers = useCallback(async () => {
    const { data } = await supabase.from("answers").select("*").eq("session_id", live.id);
    setAnswers((data as Answer[]) ?? []);
  }, [live.id]);

  useEffect(() => {
    loadAnswers();
    const channel = supabase
      .channel(`answers-${live.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "answers", filter: `session_id=eq.${live.id}` },
        loadAnswers,
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [live.id, loadAnswers]);

  return { questions, answers, loadAnswers };
}

function LiveHost({ live, teams }: { live: LiveSession; teams: Team[] }) {
  const { questions, answers, loadAnswers } = useSessionData(live);
  const index = questions.findIndex((q) => q.position === live.current_position);
  const question = questions[index];
  const current = answers.filter((a) => a.question_id === question?.id);
  const isLast = index === questions.length - 1;

  const next = () => supabase.rpc("host_next", { p_session: live.id });
  const reveal = () => supabase.rpc("host_reveal", { p_session: live.id });
  const finish = () => supabase.rpc("host_finish", { p_session: live.id });

  if (live.status === "lobby") {
    const joinUrl = `${window.location.origin}${import.meta.env.BASE_URL}#/jogar`;
    return (
      <section className="stack center">
        <h1>Entre pelo celular</h1>
        <p className="big">{joinUrl}</p>
        <p className="muted">
          {teams.length} equipes · {questions.length} perguntas
        </p>
        <div className="row">
          <button onClick={next} disabled={questions.length === 0}>
            Começar quiz
          </button>
          <button className="secondary" onClick={finish}>
            Cancelar
          </button>
        </div>
      </section>
    );
  }

  if (!question) return <p className="center muted">Carregando pergunta…</p>;

  return (
    <section className="stack">
      <div className="row spread">
        <span className="muted">
          Pergunta {index + 1}/{questions.length}
        </span>
        {live.status === "question" && (
          <HostTimer
            key={question.id}
            live={live}
            question={question}
            answered={current.length}
            totalTeams={teams.length}
            onDone={reveal}
          />
        )}
      </div>

      <h1 className="host-prompt">{question.prompt}</h1>

      {question.kind === "choice" && (
        <div className="option-grid">
          {question.options.map((opt, i) => {
            const count = current.filter((a) => a.choice === i).length;
            const dim = live.status === "reveal" && i !== question.correct_option;
            return (
              <div
                key={i}
                className="option"
                style={{ background: OPTION_COLORS[i % OPTION_COLORS.length], opacity: dim ? 0.35 : 1 }}
              >
                <span>{OPTION_SHAPES[i % OPTION_SHAPES.length]}</span> {opt}
                {live.status === "reveal" && <strong className="count">{count}</strong>}
              </div>
            );
          })}
        </div>
      )}

      {live.status === "reveal" && question.kind === "text" && (
        <TextAnswers question={question} answers={current} teams={teams} onChanged={loadAnswers} />
      )}

      {live.status === "question" ? (
        <div className="row">
          <button onClick={reveal}>Revelar agora</button>
        </div>
      ) : (
        <>
          <SessionScoreboard live={live} teams={teams} answers={answers} title="Placar do quiz" />
          <div className="row">
            <button onClick={next}>{isLast ? "Encerrar quiz" : "Próxima pergunta"}</button>
          </div>
        </>
      )}
    </section>
  );
}

/** Mostra o tempo e revela sozinho quando o tempo acaba ou todas as equipes respondem. */
function HostTimer(props: {
  live: LiveSession;
  question: Question;
  answered: number;
  totalTeams: number;
  onDone: () => void;
}) {
  const { live, question, answered, totalTeams, onDone } = props;
  const remaining = useCountdown(live.question_started_at, question.time_limit_seconds);
  const done = useRef(false);

  useEffect(() => {
    const allAnswered = totalTeams > 0 && answered >= totalTeams;
    if (!done.current && (remaining <= 0 || allAnswered)) {
      done.current = true;
      onDone();
    }
  }, [remaining, answered, totalTeams, onDone]);

  return (
    <span className="row">
      <span className="muted">
        {answered}/{totalTeams} responderam
      </span>
      <span className="timer">{Math.ceil(remaining)}s</span>
    </span>
  );
}

function TextAnswers(props: { question: Question; answers: Answer[]; teams: Team[]; onChanged: () => void }) {
  const { question, answers, teams, onChanged } = props;
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? "?";

  async function toggle(a: Answer) {
    await supabase.rpc("host_set_correct", { p_answer: a.id, p_correct: !a.is_correct });
    onChanged();
  }

  return (
    <div className="stack">
      <p className="muted">Aceitas: {question.accepted_answers.join(" · ") || "—"}</p>
      <ul className="text-answers">
        {answers.map((a) => (
          <li key={a.id} className={a.is_correct ? "correct" : "wrong"}>
            <span className="grow">
              <strong>{teamName(a.team_id)}:</strong> {a.text_answer}
            </span>
            <span>{a.points} pts</span>
            <button className="secondary" onClick={() => toggle(a)}>
              {a.is_correct ? "Marcar errada" : "Marcar certa"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SessionScoreboard(props: { live: LiveSession; teams: Team[]; answers?: Answer[]; title: string }) {
  const { live, teams, title } = props;
  const [loaded, setLoaded] = useState<Answer[]>([]);

  useEffect(() => {
    if (props.answers) return;
    supabase
      .from("answers")
      .select("*")
      .eq("session_id", live.id)
      .then(({ data }) => setLoaded((data as Answer[]) ?? []));
  }, [live.id, props.answers]);

  const answers = props.answers ?? loaded;
  const rows = useMemo(
    () =>
      teams
        .map((t) => ({
          team: t,
          points: answers.filter((a) => a.team_id === t.id).reduce((sum, a) => sum + a.points, 0),
        }))
        .sort((a, b) => b.points - a.points),
    [teams, answers],
  );

  return (
    <section>
      <h2>{title}</h2>
      <ol className="standings-list">
        {rows.map((r, i) => (
          <li key={r.team.id}>
            <span className="rank">{i + 1}</span>
            <span className="dot" style={{ background: r.team.color }} />
            <span className="grow">{r.team.name}</span>
            <span>{r.points} pts</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Shape from "../components/Shape";
import SitePage, { SiteLoading } from "../components/SitePage";
import { COURSES, courseName, type CourseId } from "../lib/courses";
import { supabase } from "../lib/supabase";
import { optionStyle, useCountdown, useLiveSession } from "../lib/live";
import type { Answer, LiveSession, Question, Quiz, Team } from "../lib/types";

const pad = (n: number) => String(n).padStart(2, "0");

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

  if (live === undefined) return <SiteLoading />;

  return (
    <SitePage className="host-page" action={<Link to="/admin">admin</Link>}>
      <main className="host-main site-ui">
        {!live || live.status === "finished" ? (
          <>
            {live && <SessionScoreboard live={live} teams={teams} title="resultado do quiz" />}
            <QuizPicker onOpened={refresh} />
          </>
        ) : (
          <LiveHost live={live} teams={teams} />
        )}
      </main>
    </SitePage>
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
    <section className="host-section">
      <h1>escolha o quiz</h1>
      {quizzes.length === 0 && (
        <p className="muted">
          nenhum quiz nas turmas ativas. crie um no <Link to="/admin">admin</Link>.
        </p>
      )}
      <ul className="host-quizzes">
        {quizzes.map((q) => (
          <li key={q.id}>
            <span className="content">{q.title}</span>
            <span className="muted">{courseName(q.semesters.course)}</span>
            <button onClick={() => open(q.id)}>[ abrir sala → ]</button>
          </li>
        ))}
      </ul>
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
  const asking = live.status === "question";

  const next = () => supabase.rpc("host_next", { p_session: live.id });
  const reveal = useCallback(() => supabase.rpc("host_reveal", { p_session: live.id }), [live.id]);
  const finish = () => supabase.rpc("host_finish", { p_session: live.id });

  const limit = question?.time_limit_seconds ?? 0;
  const remaining = useCountdown(asking ? live.question_started_at : null, limit);

  // Revela sozinho quando o tempo acaba ou todas as equipes respondem (uma vez por pergunta).
  const revealed = useRef<string | null>(null);
  useEffect(() => {
    if (!asking || !question || revealed.current === question.id) return;
    const allAnswered = teams.length > 0 && current.length >= teams.length;
    if (remaining <= 0 || allAnswered) {
      revealed.current = question.id;
      reveal();
    }
  }, [asking, question, remaining, current.length, teams.length, reveal]);

  if (live.status === "lobby") {
    const joinUrl = `${window.location.origin}${import.meta.env.BASE_URL}#/jogar`;
    return (
      <section className="host-lobby">
        <div className="muted">sala aberta</div>
        <h1>entre pelo celular</h1>
        <p className="host-url">{joinUrl}</p>
        <p className="muted">
          {teams.length} equipes · {questions.length} perguntas
        </p>
        <div className="row">
          <button onClick={next} disabled={questions.length === 0}>
            [ começar quiz → ]
          </button>
          <button className="secondary" onClick={finish}>
            cancelar
          </button>
        </div>
      </section>
    );
  }

  if (!question) {
    return (
      <p className="muted">
        <span className="pixel-square blinking" /> carregando pergunta…
      </p>
    );
  }

  return (
    <section className="host-question">
      <div className="host-meta">
        <span className="muted">
          pergunta {pad(index + 1)}/{pad(questions.length)}
        </span>
        {asking && (
          <span className="muted">
            {current.length}/{teams.length} responderam
          </span>
        )}
        {asking && <span className="host-timer">{Math.ceil(remaining)}</span>}
      </div>
      {asking && (
        <div className="play-timebar" aria-hidden="true">
          <div style={{ width: `${limit ? Math.max(0, Math.min(1, remaining / limit)) * 100 : 0}%` }} />
        </div>
      )}

      <p className="host-prompt content">{question.prompt}</p>

      {question.kind === "choice" && (
        <div className="host-options">
          {question.options.map((opt, i) => {
            const count = current.filter((a) => a.choice === i).length;
            const dim = live.status === "reveal" && i !== question.correct_option;
            return (
              <div key={i} className={dim ? "host-option dim" : "host-option"} style={optionStyle(i)}>
                <span className="host-shape">
                  <Shape index={i} />
                </span>
                <span className="content">{opt}</span>
                {live.status === "reveal" && <strong className="host-count">{count}</strong>}
              </div>
            );
          })}
        </div>
      )}

      {live.status === "reveal" && question.kind === "text" && (
        <TextAnswers question={question} answers={current} teams={teams} onChanged={loadAnswers} />
      )}

      {asking ? (
        <div className="row">
          <button onClick={reveal}>[ revelar agora ]</button>
        </div>
      ) : (
        <>
          <SessionScoreboard live={live} teams={teams} answers={answers} title="placar do quiz" />
          <div className="row">
            <button onClick={next}>{isLast ? "[ encerrar quiz ]" : "[ próxima pergunta → ]"}</button>
          </div>
        </>
      )}
    </section>
  );
}

function TextAnswers(props: { question: Question; answers: Answer[]; teams: Team[]; onChanged: () => void }) {
  const { question, answers, teams, onChanged } = props;
  const team = (id: string) => teams.find((t) => t.id === id);

  async function toggle(a: Answer) {
    await supabase.rpc("host_set_correct", { p_answer: a.id, p_correct: !a.is_correct });
    onChanged();
  }

  return (
    <div className="host-section">
      <p className="muted">
        aceitas: <span className="content">{question.accepted_answers.join(" · ") || "—"}</span>
      </p>
      <ul className="board">
        {answers.map((a) => (
          <li key={a.id}>
            <span className="muted">{a.is_correct ? "✓" : "×"}</span>
            <span className="pixel-square" style={{ background: team(a.team_id)?.color }} />
            <span className="name">
              {team(a.team_id)?.name ?? "?"}: <span className="content">{a.text_answer}</span>
            </span>
            <span className="pts">{a.points} pts</span>
            <button className="secondary" onClick={() => toggle(a)}>
              {a.is_correct ? "marcar errada" : "marcar certa"}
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
    <section className="host-section">
      <h2>{title}</h2>
      <ol className="board">
        {rows.map((r, i) => (
          <li key={r.team.id}>
            <span className="muted">{pad(i + 1)}</span>
            <span className="pixel-square" style={{ background: r.team.color }} />
            <span className="name">{r.team.name}</span>
            <span className="muted">{r.team.tag}</span>
            <span className="pts">{r.points} pts</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

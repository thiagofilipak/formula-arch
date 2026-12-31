import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Shape from "../components/Shape";
import Matchups from "../components/Matchups";
import ModifierIcon from "../components/ModifierIcon";
import SitePage, { SiteLoading } from "../components/SitePage";
import TeamMark from "../components/TeamMark";
import { COURSES, courseName, type CourseId } from "../lib/courses";
import { MODIFIERS, activeModifier, modifierOf, type SessionModifier } from "../lib/modifiers";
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
  const [modifier, setModifier] = useState<SessionModifier>("none");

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
    const { error } = await supabase.rpc("host_open_session", { p_quiz: quizId, p_modifier: modifier });
    if (error) alert(error.message);
    else onOpened();
  }

  return (
    <section className="host-section">
      <h1>escolha o quiz</h1>
      <div className="modifier-picker" role="radiogroup" aria-label="modificador da semana">
        <div className="muted">modificador da semana</div>
        <ul>
          {MODIFIERS.map((m) => (
            <li key={m.id}>
              <button type="button" role="radio" aria-checked={modifier === m.id} onClick={() => setModifier(m.id)}>
                <ModifierIcon id={m.id} className="modifier-icon" />
                <span>{m.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="muted">{modifierOf(modifier)?.rule}</p>
      </div>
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

/**
 * Verdadeiro só depois que `key` ficou parada por `ms`. Quando a chave muda (a tela mudou), volta a falso
 * na mesma hora, sem nenhum quadro de brecha: o que vale é comparar a chave que já "assentou" com a atual.
 */
function useSettled(key: string, ms = 1500) {
  const [settledKey, setSettledKey] = useState<string | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => setSettledKey(key), ms);
    return () => window.clearTimeout(id);
  }, [key, ms]);
  return settledKey === key;
}

function LiveHost({ live, teams }: { live: LiveSession; teams: Team[] }) {
  const { questions, answers, loadAnswers } = useSessionData(live);
  const index = questions.findIndex((q) => q.position === live.current_position);
  const question = questions[index];
  const current = answers.filter((a) => a.question_id === question?.id);
  const isLast = index === questions.length - 1;
  const asking = live.status === "question";

  // Um clique por vez: um duplo clique em "próxima" pularia uma pergunta inteira.
  const [pending, setPending] = useState(false);
  async function act(rpc: "host_next" | "host_finish") {
    if (pending) return;
    setPending(true);
    const { error } = await supabase.rpc(rpc, { p_session: live.id });
    setPending(false);
    if (error) alert(error.message);
  }
  const next = () => act("host_next");
  const finish = () => act("host_finish");
  // Cada tela nova trava os botões que avançam por um instante: o segundo clique de um clique duplo cairia
  // no botão da tela seguinte (que aparece no mesmo lugar) e atravessaria uma etapa inteira.
  const settled = useSettled(`${live.status}:${live.current_position}`);
  function endNow() {
    if (window.confirm("encerrar o quiz agora? as perguntas que faltam não serão feitas.")) finish();
  }
  // O cliente do Supabase só envia o pedido quando alguém espera a resposta: sem o await, nada vai ao servidor.
  const reveal = useCallback(async () => {
    const { error } = await supabase.rpc("host_reveal", { p_session: live.id });
    if (error) alert(error.message);
  }, [live.id]);

  const limit = question?.time_limit_seconds ?? 0;
  const remaining = useCountdown(asking ? live.question_started_at : null, limit);

  // Relâmpago: a equipe que enviou primeiro leva a pergunta.
  const lightning = live.modifier === "lightning";
  const winner = lightning && current.length > 0 ? (teams.find((t) => t.id === current[0].team_id)?.name ?? "uma equipe") : null;
  // Choque: quem errou sozinho a pergunta anterior fica de fora desta (a regra de verdade está no banco).
  const previous = index > 0 ? questions[index - 1] : null;
  const shocked =
    lightning && previous
      ? teams.filter((t) => answers.some((a) => a.team_id === t.id && a.question_id === previous.id && a.is_correct === false))
      : [];
  const winnerWrong = lightning && current.length > 0 && current[0].is_correct === false;

  // Revela sozinho quando o tempo acaba ou todas as equipes respondem (uma vez por pergunta).
  const revealed = useRef<string | null>(null);
  useEffect(() => {
    if (!asking || !question || revealed.current === question.id) return;
    // Relâmpago: a primeira resposta fecha a pergunta para todo mundo, então não há mais o que esperar.
    const allAnswered = live.modifier === "lightning" ? current.length >= 1 : teams.length > 0 && current.length >= teams.length;
    if (remaining <= 0 || allAnswered) {
      revealed.current = question.id;
      reveal();
    }
  }, [asking, question, remaining, current.length, teams.length, live.modifier, reveal]);

  if (live.status === "lobby") {
    const joinUrl = `${window.location.origin}${import.meta.env.BASE_URL}#/jogar`;
    return (
      <section className="host-lobby">
        <div className="muted">sala aberta</div>
        <h1>entre pelo celular</h1>
        <ModifierBadge modifier={live.modifier} live={live} teams={teams} />
        <p className="host-url">{joinUrl}</p>
        <p className="muted">
          {teams.length} equipes · {questions.length} perguntas
        </p>
        <div className="row">
          <button onClick={next} disabled={questions.length === 0 || pending || !settled}>
            [ começar quiz → ]
          </button>
          <button className="secondary" onClick={finish}>
            cancelar
          </button>
        </div>
      </section>
    );
  }

  if (live.status === "matchups") {
    return (
      <section className="host-section">
        <ModifierBadge modifier={live.modifier} live={live} teams={teams} />
        <h1>os confrontos</h1>
        <Matchups sessionId={live.id} />
        <div className="row">
          <button onClick={next} disabled={pending || !settled}>[ primeira pergunta → ]</button>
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
      <ModifierBadge modifier={live.modifier} live={live} teams={teams} />
      <div className="host-meta">
        <span className="muted">
          pergunta {pad(index + 1)}/{pad(questions.length)}
        </span>
        {asking && (
          <span className="muted">
            {lightning ? (winner ? `${winner} respondeu primeiro` : "vale a primeira resposta") : `${current.length}/${teams.length} responderam`}
          </span>
        )}
        {lightning && live.status === "reveal" && (
          <span className="muted">
            {winner
              ? `levou a pergunta: ${winner}${winnerWrong ? (isLast ? " (errou)" : " (errou: choque na próxima)") : ""}`
              : "ninguém respondeu"}
          </span>
        )}
        {shocked.length > 0 && <span className="muted">em choque: {shocked.map((t) => t.name).join(", ")}</span>}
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
          <button onClick={reveal} disabled={!settled}>[ revelar agora ]</button>
          {!isLast && <button className="secondary" onClick={endNow} disabled={pending}>encerrar quiz agora</button>}
        </div>
      ) : (
        <>
          <SessionScoreboard live={live} teams={teams} answers={answers} title="placar do quiz" />
          <div className="row">
            <button onClick={next} disabled={pending || !settled}>{isLast ? "[ encerrar quiz ]" : "[ próxima pergunta → ]"}</button>
            {!isLast && <button className="secondary" onClick={endNow} disabled={pending}>encerrar quiz agora</button>}
          </div>
        </>
      )}
    </section>
  );
}

function ModifierBadge({ modifier, live, teams }: { modifier: SessionModifier; live: LiveSession; teams: Team[] }) {
  const m = activeModifier(modifier);
  const [mult, setMult] = useState(1);
  const asking = live.status === "question" || live.status === "reveal";

  // Roleta russa: só quando a pergunta sorteada abre é que o 5x aparece.
  useEffect(() => {
    if (modifier !== "roulette" || !asking) return setMult(1);
    supabase.rpc("question_multiplier", { p_session: live.id }).then(({ data }) => setMult(Number(data) || 1));
  }, [modifier, asking, live.id, live.current_position]);

  if (!m) return null;
  const challengers = teams.filter((t) => live.challenger_ids.includes(t.id)).map((t) => t.name);
  return (
    <p className="modifier-badge">
      <ModifierIcon id={m.id} className="modifier-icon" />
      <span>
        <strong>{m.name}</strong> <span className="muted">· {m.rule}</span>
        {modifier === "challenger" && challengers.length > 0 && (
          <>
            <br />
            desafiante{challengers.length > 1 ? "s" : ""}: <strong>{challengers.join(", ")}</strong>
          </>
        )}
        {mult > 1 && (
          <>
            <br />
            <strong>esta pergunta vale {mult}x!</strong>
          </>
        )}
      </span>
    </p>
  );
}

function TextAnswers(props: { question: Question; answers: Answer[]; teams: Team[]; onChanged: () => void }) {
  const { question, answers, teams, onChanged } = props;
  const team = (id: string) => teams.find((t) => t.id === id);

  async function toggle(a: Answer) {
    const { error } = await supabase.rpc("host_set_correct", { p_answer: a.id, p_correct: !a.is_correct });
    if (error) alert(error.message);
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
            <TeamMark logo={team(a.team_id)?.logo} color={team(a.team_id)?.color} />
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
  // Arqui-inimigos: o acerto de contas entra ao encerrar, então o placar final inclui os ajustes.
  const [adjustments, setAdjustments] = useState<{ team_id: string; points: number }[]>([]);
  const finished = live.status === "finished";

  useEffect(() => {
    if (!finished) return setAdjustments([]);
    supabase
      .from("point_adjustments")
      .select("team_id, points")
      .eq("session_id", live.id)
      .then(({ data }) => setAdjustments(data ?? []));
  }, [live.id, finished]);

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
          points:
            answers.filter((a) => a.team_id === t.id).reduce((sum, a) => sum + a.points, 0) +
            adjustments.filter((a) => a.team_id === t.id).reduce((sum, a) => sum + a.points, 0),
        }))
        .sort((a, b) => b.points - a.points),
    [teams, answers, adjustments],
  );

  return (
    <section className="host-section">
      <h2>{title}</h2>
      <ol className="board">
        {rows.map((r, i) => (
          <li key={r.team.id}>
            <span className="muted">{pad(i + 1)}</span>
            <TeamMark logo={r.team.logo} color={r.team.color} />
            <span className="name">{r.team.name}</span>
            <span className="muted">{r.team.tag}</span>
            <span className="pts">{r.points} pts</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

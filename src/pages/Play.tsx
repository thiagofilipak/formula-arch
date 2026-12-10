import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { OPTION_COLORS, OPTION_SHAPES, useCountdown, useLiveSession } from "../lib/live";
import type { CurrentQuestion, LiveSession } from "../lib/types";

interface MyTeam {
  id: string;
  name: string;
  tag: string;
  color: string;
}

interface MyAnswer {
  answered_by: string;
  choice: number | null;
  text_answer: string | null;
  is_correct: boolean | null;
  points: number | null;
}

export default function Play() {
  const [team, setTeam] = useState<MyTeam | null | undefined>(undefined);
  const { live } = useLiveSession();
  const sessionId = live?.id;

  // A equipe é a da turma do quiz no ar: o aluno pode estar nas duas matérias.
  useEffect(() => {
    setTeam(undefined);
    if (!sessionId) return;
    let cancelled = false;
    supabase.rpc("my_team", { p_session: sessionId }).then(({ data }) => {
      if (!cancelled) setTeam((data as MyTeam[] | null)?.[0] ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  if (live === undefined) return <p className="center muted">Carregando…</p>;
  // Nenhuma partida ainda: não dá para saber a turma, então só espera.
  if (live === null) return <Waiting />;
  if (team === undefined) return <p className="center muted">Carregando…</p>;
  if (team === null) {
    // A última partida já acabou e era de outra turma: o aluno só espera a próxima.
    return live.status === "finished" ? <Waiting /> : <NotInTeam />;
  }

  return (
    <div className="play" style={{ borderTopColor: team.color }}>
      <header className="play-header">
        <span className="dot" style={{ background: team.color }} />
        <strong>{team.name}</strong>
        <span className="muted">({team.tag})</span>
      </header>
      <PlayBody live={live} />
    </div>
  );
}

function PlayBody({ live }: { live: LiveSession | null }) {
  if (!live || live.status === "lobby") {
    return <p className="center big">Aguardando o professor começar…</p>;
  }
  if (live.status === "finished") {
    return (
      <div className="center stack">
        <p className="big">Quiz encerrado!</p>
        <Link to="/" className="button">
          Ver ranking
        </Link>
      </div>
    );
  }
  // A key força recarregar tudo quando muda a pergunta ou o status.
  return <QuestionView key={`${live.current_position}-${live.status}`} live={live} />;
}

function QuestionView({ live }: { live: LiveSession }) {
  const [question, setQuestion] = useState<CurrentQuestion | null>(null);
  const [answer, setAnswer] = useState<MyAnswer | null>(null);
  const [offset, setOffset] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadAnswer = useCallback(async () => {
    const { data } = await supabase.rpc("my_answer", { p_session: live.id });
    setAnswer((data as MyAnswer[] | null)?.[0] ?? null);
  }, [live.id]);

  useEffect(() => {
    supabase.rpc("get_current_question", { p_session: live.id }).then(({ data }) => {
      const q = (data as CurrentQuestion[] | null)?.[0] ?? null;
      setQuestion(q);
      if (q) setOffset(new Date(q.server_now).getTime() - Date.now());
    });
    loadAnswer();
  }, [live.id, loadAnswer]);

  // Outro integrante pode responder pela equipe: confere de tempos em tempos.
  useEffect(() => {
    if (live.status !== "question" || answer) return;
    const id = window.setInterval(loadAnswer, 2000);
    return () => window.clearInterval(id);
  }, [live.status, answer, loadAnswer]);

  const remaining = useCountdown(question?.started_at ?? null, question?.time_limit_seconds ?? 0, offset);

  async function submit(choice: number | null, textAnswer: string | null) {
    setBusy(true);
    setMessage(null);
    const { data, error } = await supabase.rpc("submit_answer", {
      p_session: live.id,
      p_choice: choice,
      p_text: textAnswer,
    });
    setBusy(false);
    if (error) setMessage(error.message);
    else if (data === "too_late" || data === "closed") setMessage("Tempo esgotado.");
    else if (data === "invalid") setMessage("Resposta inválida.");
    await loadAnswer();
  }

  if (!question) return <p className="center muted">Carregando pergunta…</p>;

  const header = (
    <div className="play-question-header">
      <span className="muted">
        Pergunta {question.number}/{question.total}
      </span>
      {live.status === "question" && <span className="timer">{Math.ceil(remaining)}s</span>}
    </div>
  );

  if (live.status === "reveal") {
    return (
      <div className="stack">
        {header}
        {!answer ? (
          <p className="center big">Sua equipe não respondeu.</p>
        ) : answer.is_correct ? (
          <p className="center big correct">Acertou! +{answer.points}</p>
        ) : (
          <p className="center big wrong">Errou.</p>
        )}
        <p className="center muted">Olhe o telão para a resposta certa.</p>
      </div>
    );
  }

  if (answer) {
    return (
      <div className="stack">
        {header}
        <p className="center big">Resposta enviada!</p>
        <p className="center muted">
          {answer.choice !== null
            ? `${OPTION_SHAPES[answer.choice]} ${question.options[answer.choice]}`
            : `“${answer.text_answer}”`}
          <br />
          por {answer.answered_by}
        </p>
      </div>
    );
  }

  const timeUp = remaining <= 0;

  return (
    <div className="stack">
      {header}
      <p className="prompt">{question.prompt}</p>
      {question.kind === "choice" ? (
        <div className="option-grid">
          {question.options.map((opt, i) => (
            <button
              key={i}
              className="option"
              style={{ background: OPTION_COLORS[i % OPTION_COLORS.length] }}
              disabled={busy || timeUp}
              onClick={() => submit(i, null)}
            >
              <span>{OPTION_SHAPES[i % OPTION_SHAPES.length]}</span> {opt}
            </button>
          ))}
        </div>
      ) : (
        <form
          className="stack"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            submit(null, text);
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Sua resposta"
            autoFocus
            disabled={busy || timeUp}
          />
          <button disabled={busy || timeUp || !text.trim()}>Enviar</button>
        </form>
      )}
      {timeUp && <p className="center muted">Tempo esgotado.</p>}
      {message && <p className="error center">{message}</p>}
    </div>
  );
}

function Waiting() {
  return (
    <div className="play">
      <p className="center big">Aguardando o professor começar…</p>
    </div>
  );
}

function NotInTeam() {
  return (
    <main className="narrow stack">
      <p>Seu e-mail ainda não está em nenhuma equipe da turma deste quiz. Fale com o professor.</p>
      <button className="link" onClick={() => supabase.auth.signOut()}>
        Sair
      </button>
    </main>
  );
}

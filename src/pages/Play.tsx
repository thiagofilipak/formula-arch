import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import DitherBand from "../components/DitherBand";
import Shape from "../components/Shape";
import SitePage from "../components/SitePage";
import { supabase } from "../lib/supabase";
import { optionStyle, useCountdown, useLiveSession } from "../lib/live";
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

  let body: ReactNode;
  if (live === undefined || (live && team === undefined)) body = <Loading />;
  // Nenhuma partida ainda: não dá para saber a turma, então só espera.
  else if (live === null) body = <Waiting />;
  // A última partida já acabou e era de outra turma: o aluno só espera a próxima.
  else if (!team) body = live.status === "finished" ? <Waiting /> : <NotInTeam />;
  else
    body = (
      <>
        <header className="play-team">
          <span className="pixel-square" style={{ background: team.color }} />
          <span>{team.name}</span>
          <span className="soft">{team.tag}</span>
        </header>
        <PlayBody live={live} />
      </>
    );

  return (
    <SitePage
      className="play-page"
      action={
        <button type="button" onClick={() => supabase.auth.signOut()}>
          sair
        </button>
      }
    >
      <main className="play-main">{body}</main>
      <DitherBand pixel={3} className="site-dither" />
    </SitePage>
  );
}

function PlayBody({ live }: { live: LiveSession }) {
  if (live.status === "lobby") return <Waiting />;
  if (live.status === "finished") {
    return (
      <Status title="fim do quiz">
        <p className="soft">os pontos já entraram no ranking.</p>
        <Link to="/" className="site-button">
          [ ver ranking → ]
        </Link>
      </Status>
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

  const limit = question?.time_limit_seconds ?? 0;
  const remaining = useCountdown(question?.started_at ?? null, limit, offset);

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
    else if (data === "too_late" || data === "closed") setMessage("tempo esgotado.");
    else if (data === "invalid") setMessage("resposta inválida.");
    await loadAnswer();
  }

  if (!question) return <Loading />;

  const meta = (
    <div className="play-meta">
      <span className="soft">
        pergunta {String(question.number).padStart(2, "0")}/{String(question.total).padStart(2, "0")}
      </span>
      {live.status === "question" && !answer && <span className="play-timer">{Math.ceil(remaining)}</span>}
    </div>
  );

  if (live.status === "reveal") {
    return (
      <>
        {meta}
        {!answer ? (
          <Status title="sem resposta">
            <p className="soft">sua equipe não respondeu a tempo.</p>
          </Status>
        ) : answer.is_correct ? (
          <Status title="acertou" inverted>
            <p>+{answer.points} pts</p>
          </Status>
        ) : (
          <Status title="errou">
            <p className="soft">fica para a próxima.</p>
          </Status>
        )}
        <p className="soft">olhe o telão para a resposta certa.</p>
      </>
    );
  }

  if (answer) {
    return (
      <>
        {meta}
        <Status title="enviada">
          <div className="play-chosen">
            {answer.choice !== null ? (
              <>
                <span className="play-shape" style={optionStyle(answer.choice)}>
                  <Shape index={answer.choice} />
                </span>
                {question.options[answer.choice]}
              </>
            ) : (
              `“${answer.text_answer}”`
            )}
          </div>
          <p className="soft">por {answer.answered_by}. agora é esperar o tempo acabar.</p>
        </Status>
      </>
    );
  }

  const timeUp = remaining <= 0;

  return (
    <>
      {meta}
      {/* Tempo restante: a parte cheia encolhe; o que já passou fica pontilhado. */}
      <div className="play-timebar" aria-hidden="true">
        <div style={{ width: `${limit ? Math.max(0, Math.min(1, remaining / limit)) * 100 : 0}%` }} />
      </div>
      <p className="play-prompt">{question.prompt}</p>
      {question.kind === "choice" ? (
        <div className="play-options">
          {question.options.map((opt, i) => (
            <button
              key={i}
              className="play-option"
              style={optionStyle(i)}
              disabled={busy || timeUp}
              onClick={() => submit(i, null)}
            >
              <span className="play-shape">
                <Shape index={i} />
              </span>
              <span>{opt}</span>
            </button>
          ))}
        </div>
      ) : (
        <form
          className="site-form"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            submit(null, text);
          }}
        >
          <label className="site-field">
            sua resposta
            <input value={text} onChange={(e) => setText(e.target.value)} autoFocus disabled={busy || timeUp} />
          </label>
          <button className="site-button" disabled={busy || timeUp || !text.trim()}>
            [ enviar → ]
          </button>
        </form>
      )}
      {timeUp && <p className="soft">tempo esgotado.</p>}
      {message && <p className="site-error">! {message}</p>}
    </>
  );
}

/** Estado grande, com o título em pixel; `inverted` destaca (ex.: acertou). */
function Status(props: { title: string; inverted?: boolean; children?: ReactNode }) {
  return (
    <section className={props.inverted ? "play-status inverted" : "play-status"}>
      <h1>{props.title}</h1>
      {props.children}
    </section>
  );
}

function Loading() {
  return (
    <p className="soft">
      <span className="pixel-square blinking" /> carregando…
    </p>
  );
}

function Waiting() {
  return (
    <Status title="aguardando">
      <p className="soft">
        <span className="pixel-square blinking" /> o professor ainda não começou o quiz. deixe esta tela aberta.
      </p>
    </Status>
  );
}

function NotInTeam() {
  return (
    <Status title="sem equipe">
      <p className="soft">seu e-mail ainda não está em nenhuma equipe da turma deste quiz. fale com o professor.</p>
    </Status>
  );
}

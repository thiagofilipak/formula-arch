import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import DitherBand from "../components/DitherBand";
import Matchups from "../components/Matchups";
import ModifierIcon from "../components/ModifierIcon";
import Shape from "../components/Shape";
import SitePage from "../components/SitePage";
import TeamMark from "../components/TeamMark";
import { activeModifier } from "../lib/modifiers";
import { supabase } from "../lib/supabase";
import { optionStyle, useCountdown, useLiveSession } from "../lib/live";
import type { CurrentQuestion, LiveSession } from "../lib/types";

interface MyTeam {
  id: string;
  name: string;
  tag: string;
  color: string;
  logo: string | null;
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
          <TeamMark logo={team.logo} color={team.color} />
          <span>{team.name}</span>
          <span className="soft">{team.tag}</span>
        </header>
        <ModifierBanner live={live} team={team} />
        <PlayBody live={live} team={team} />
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

/** O modificador da partida, sempre à vista: ele muda como os pontos são contados. */
function ModifierBanner({ live, team }: { live: LiveSession; team: MyTeam }) {
  const m = activeModifier(live.modifier);
  const [mult, setMult] = useState(1);
  const asking = live.status === "question" || live.status === "reveal";

  // Roleta russa: o 5x só aparece quando a pergunta sorteada abre.
  useEffect(() => {
    if (live.modifier !== "roulette" || !asking) return setMult(1);
    supabase.rpc("question_multiplier", { p_session: live.id }).then(({ data }) => setMult(Number(data) || 1));
  }, [live.modifier, asking, live.id, live.current_position]);

  if (!m || live.status === "finished") return null;
  const challenger = live.modifier === "challenger" && live.challenger_ids.includes(team.id);
  return (
    <aside className="modifier-badge">
      <ModifierIcon id={m.id} className="modifier-icon" />
      <span>
        <strong>{m.name}</strong>
        <br />
        <span className="soft">{m.rule}</span>
        {challenger && (
          <>
            <br />
            <strong>sua equipe é a desafiante: pontos em dobro!</strong>
          </>
        )}
        {mult > 1 && (
          <>
            <br />
            <strong>esta pergunta vale {mult}x!</strong>
          </>
        )}
      </span>
    </aside>
  );
}

interface RivalTeam {
  id: string;
  name: string;
  tag: string;
  color: string;
  logo: string | null;
}

/** Arqui-inimigos: a equipe escolhe a rival na sala de espera; dá para trocar até o quiz começar. */
function RivalPicker({ live }: { live: LiveSession }) {
  const [candidates, setCandidates] = useState<RivalTeam[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    supabase.rpc("rival_candidates", { p_session: live.id }).then(({ data }) => setCandidates((data as RivalTeam[]) ?? []));
    supabase.rpc("my_rival", { p_session: live.id }).then(({ data }) => setChosen((data as RivalTeam[] | null)?.[0]?.id ?? null));
  }, [live.id]);

  async function choose(id: string) {
    setMessage(null);
    const { data, error } = await supabase.rpc("choose_rival", { p_session: live.id, p_rival: id });
    if (error || data !== "ok") setMessage(data === "closed" ? "o quiz já começou." : "não foi possível escolher.");
    else setChosen(id);
  }

  return (
    <section className="rival-picker">
      <h1>{chosen ? "rival escolhida" : "escolha sua rival"}</h1>
      <ul>
        {candidates.map((t) => (
          <li key={t.id}>
            <button type="button" aria-pressed={t.id === chosen} onClick={() => choose(t.id)}>
              <TeamMark logo={t.logo} color={t.color} />
              <span className="name">{t.name}</span>
              <span className="soft">{t.tag}</span>
              <span>{t.id === chosen ? "[x]" : "[ ]"}</span>
            </button>
          </li>
        ))}
      </ul>
      {message && <p className="site-error">! {message}</p>}
    </section>
  );
}

function PlayBody({ live, team }: { live: LiveSession; team: MyTeam }) {
  if (live.status === "matchups") {
    return (
      <section className="play-status">
        <h1>os confrontos</h1>
        <Matchups sessionId={live.id} mine={team.name} />
        <p className="soft">o professor vai abrir a primeira pergunta.</p>
      </section>
    );
  }
  if (live.status === "lobby") {
    return (
      <>
        {live.modifier === "rivals" && <RivalPicker live={live} />}
        <Waiting />
      </>
    );
  }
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
  // Relâmpago: nome da equipe que levou a pergunta (se não foi a minha, a minha fica de fora).
  const [taken, setTaken] = useState<string | null>(null);
  // Relâmpago: minha equipe errou sozinha a pergunta anterior e leva um choque (fica de fora desta).
  const [shocked, setShocked] = useState(false);
  const lightning = live.modifier === "lightning";

  const loadAnswer = useCallback(async () => {
    const { data } = await supabase.rpc("my_answer", { p_session: live.id });
    setAnswer((data as MyAnswer[] | null)?.[0] ?? null);
    if (lightning) {
      const { data: winner } = await supabase.rpc("lightning_winner", { p_session: live.id });
      setTaken((winner as string | null) ?? null);
    }
  }, [live.id, lightning]);

  useEffect(() => {
    supabase.rpc("get_current_question", { p_session: live.id }).then(({ data }) => {
      const q = (data as CurrentQuestion[] | null)?.[0] ?? null;
      setQuestion(q);
      if (q) setOffset(new Date(q.server_now).getTime() - Date.now());
    });
    loadAnswer();
    if (lightning) supabase.rpc("lightning_shocked", { p_session: live.id }).then(({ data }) => setShocked(data === true));
  }, [live.id, loadAnswer, lightning]);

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
    else if (data === "shocked") setShocked(true);
    else if (data === "taken") setMessage(null); // a tela "tarde demais" aparece sozinha, com o nome de quem levou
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
      {live.status === "question" && !answer && !taken && !shocked && <span className="play-timer">{Math.ceil(remaining)}</span>}
    </div>
  );

  if (live.status === "reveal") {
    return (
      <>
        {meta}
        {!answer ? (
          <Status title={shocked ? "choque" : taken ? "tarde demais" : "sem resposta"}>
            <p className="soft">
              {shocked
                ? "sua equipe errou a pergunta anterior e ficou de fora desta."
                : taken
                  ? `a equipe ${taken} respondeu primeiro.`
                  : "sua equipe não respondeu a tempo."}
            </p>
          </Status>
        ) : (
          <Status title={answer.is_correct ? "acertou" : "errou"} inverted={(answer.points ?? 0) > 0}>
            {answer.points ? (
              <p>
                {answer.points > 0 ? "+" : "−"}
                {Math.abs(answer.points)} pts
              </p>
            ) : (
              <p className="soft">sem pontos nesta.</p>
            )}
          </Status>
        )}
        {lightning && answer?.is_correct === false && question.number < question.total && (
          <p className="soft">choque! sua equipe fica de fora da próxima pergunta.</p>
        )}
        <p className="soft">olhe o telão para a resposta certa.</p>
      </>
    );
  }

  // Relâmpago: choque da pergunta anterior, a minha equipe não responde esta.
  if (!answer && shocked) {
    return (
      <>
        {meta}
        <Status title="choque">
          <p className="soft">sua equipe errou a pergunta anterior e fica de fora desta. aguarde a próxima.</p>
        </Status>
      </>
    );
  }

  // Relâmpago: outra equipe foi mais rápida e a pergunta já tem dona.
  if (!answer && taken) {
    return (
      <>
        {meta}
        <Status title="tarde demais">
          <p className="soft">a equipe {taken} respondeu primeiro. aguarde a próxima pergunta.</p>
        </Status>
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
          <p className="soft">
            por {answer.answered_by}. {lightning ? "a pergunta é da sua equipe. agora é esperar a revelação." : "agora é esperar o tempo acabar."}
          </p>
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

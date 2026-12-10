import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import AsciiStage from "../components/AsciiStage";
import DissolveText from "../components/DissolveText";
import DitherBand from "../components/DitherBand";
import { WORKS } from "../lib/ascii";
import { COURSES, useCourse } from "../lib/courses";
import { fetchRoster, useStandings, type Roster } from "../lib/standings";
import { useTheme } from "../lib/theme";

const WORK_SECONDS = 9;
/** Link para sugerir obras. Enquanto for null, "sugira aqui!" aparece sem link. */
const SUGGEST_URL: string | null = null;
/** Música da semana: link de uma faixa, álbum ou playlist do Spotify. */
const MUSIC_URL = "https://open.spotify.com/track/3FIuBxOxuQ6kYy8JO0gq2a"; // Construção, Chico Buarque

/** Link do Spotify (inclusive os /intl-pt/...) para o endereço do player embutido, no tema escuro. */
function spotifyEmbed(url: string) {
  const path = new URL(url).pathname.replace(/^\/intl-[a-z-]+/, "");
  return `https://open.spotify.com/embed${path}?theme=0`;
}

/** Lista de integrantes de uma equipe: ainda carregando, com erro, ou os nomes. */
type RosterState = "loading" | "error" | Roster;

export default function Ranking() {
  const [course, setCourse] = useCourse();
  const { standings, error } = useStandings(course);
  const topPoints = standings[0]?.points;
  // Clicar numa equipe mostra os integrantes; uma aberta por vez, para a página continuar cabendo.
  const [openTeam, setOpenTeam] = useState<string | null>(null);
  const [rosters, setRosters] = useState<Record<string, RosterState>>({});

  function toggleTeam(teamId: string) {
    if (openTeam === teamId) return setOpenTeam(null);
    setOpenTeam(teamId);
    const known = rosters[teamId];
    if (known && known !== "error") return;
    setRosters((r) => ({ ...r, [teamId]: "loading" }));
    fetchRoster(teamId).then(
      (roster) => setRosters((r) => ({ ...r, [teamId]: roster })),
      () => setRosters((r) => ({ ...r, [teamId]: "error" })),
    );
  }
  const [workIndex, setWorkIndex] = useState(0);
  const work = WORKS[workIndex];
  const { theme, toggle } = useTheme();

  // A home tem fundo claro; as outras telas continuam no tema escuro.
  useEffect(() => {
    document.body.dataset.page = "home";
    return () => {
      delete document.body.dataset.page;
    };
  }, []);

  // Troca de obra de tempos em tempos, menos enquanto alguém está olhando ou girando a obra.
  const paused = useRef(false);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!paused.current) setWorkIndex((i) => (i + 1) % WORKS.length);
    }, WORK_SECONDS * 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="home">
      <nav className="home-nav">
        <Link to="/" className="home-nav-item home-nav-brand">
          <span className="pixel-square" />
          arquiztetura
        </Link>
        <span className="home-nav-item home-nav-info">prof. thiago filipak</span>
        <button type="button" className="home-nav-item home-nav-theme" onClick={toggle}>
          [ {theme === "dark" ? "claro" : "escuro"} ]
        </button>
        <Link to="/jogar" className="home-nav-item home-nav-play">
          <span className="pixel-square blinking" />
          jogar
        </Link>
      </nav>

      <main className="home-board">
        <figure
          className="home-figure"
          onPointerEnter={() => (paused.current = true)}
          onPointerLeave={() => (paused.current = false)}
        >
          <AsciiStage work={work} className="home-scene" />
          <figcaption>
            <DissolveText text={`fig. ${String(workIndex + 1).padStart(2, "0")}`} />
            <DissolveText text={work.name} />
            <DissolveText className="soft" text={`${work.author}, ${work.place}, ${work.year}`} />
          </figcaption>
          <p className="home-suggest">
            quer ver uma obra específica?{" "}
            {SUGGEST_URL ? <a href={SUGGEST_URL}>sugira aqui!</a> : <span className="link">sugira aqui!</span>}
          </p>
        </figure>

        <section className="home-standings">
          <h2>ranking</h2>
          <div className="course-toggle" role="tablist" aria-label="matéria">
            {COURSES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={c.id === course}
                onClick={() => {
                  setCourse(c.id);
                  setOpenTeam(null);
                }}
              >
                <span className="course-long">{c.name}</span>
                <span className="course-short">{c.short}</span>
              </button>
            ))}
          </div>
          {error && <p className="soft">ranking indisponível no momento</p>}
          <ol>
            {standings.map((s, i) => {
              const open = openTeam === s.team_id;
              return (
                <li key={s.team_id} className={s.points === topPoints ? "leader" : undefined}>
                  <button type="button" className="team-row" aria-expanded={open} onClick={() => toggleTeam(s.team_id)}>
                    <span className="soft">{String(i + 1).padStart(2, "0")}</span>
                    <span className="pixel-square" style={{ background: s.color }} />
                    <span className="name">{s.name}</span>
                    <span className="soft">{s.tag}</span>
                    {/* Só o líder mostra a pontuação, para manter o suspense. */}
                    <span className="pts">{s.points === topPoints ? `${s.points} pts` : "?? pts"}</span>
                    <span className="soft">{open ? "−" : "+"}</span>
                  </button>
                  {open && <TeamRoster roster={rosters[s.team_id]} />}
                </li>
              );
            })}
          </ol>
        </section>
      </main>

      <DitherBand key={theme} pixel={3} className="home-dither" />

      <footer className="home-foot">
        {/* Provisório: aqui vai a explicação de como o site e o quiz funcionam. */}
        <section className="home-how">
          <div className="home-foot-label">como funciona</div>
          <h2>em breve</h2>
          <p>aqui vamos explicar o quiz: equipes, rodadas e pontuação.</p>
          <Link to="/jogar" className="home-cta">
            [ entrar no quiz → ]
          </Link>
        </section>

        <section className="home-music">
          <div className="home-foot-label">música da semana</div>
          <iframe
            src={spotifyEmbed(MUSIC_URL)}
            title="música da semana no spotify"
            loading="lazy"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          />
        </section>
      </footer>
    </div>
  );
}

/** Integrantes em árvore: ├ para cada nome, └ no último. */
function TeamRoster({ roster }: { roster: RosterState | undefined }) {
  if (!roster || roster === "loading") return <p className="roster soft">carregando…</p>;
  if (roster === "error") return <p className="roster soft">não foi possível carregar os integrantes</p>;
  const lines = [...roster.names];
  if (roster.unnamed) lines.push(`+${roster.unnamed} sem nome cadastrado`);
  if (!lines.length) return <p className="roster soft">nenhum integrante cadastrado</p>;
  return (
    <ul className="roster">
      {lines.map((line, i) => (
        <li key={i} className={roster.unnamed && i === lines.length - 1 ? "soft" : undefined}>
          <span className="soft">{i === lines.length - 1 ? "└" : "├"}</span> {line}
        </li>
      ))}
    </ul>
  );
}

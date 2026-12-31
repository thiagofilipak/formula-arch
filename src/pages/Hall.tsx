import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AwardIcon from "../components/AwardIcon";
import DitherBand from "../components/DitherBand";
import SitePage from "../components/SitePage";
import TeamMark from "../components/TeamMark";
import { COURSES, type CourseId } from "../lib/courses";
import { AWARDS, studentsFrom, useHallOfFame, type HallEntry } from "../lib/hall";

const courseShort = (id: CourseId) => COURSES.find((c) => c.id === id)?.short ?? id;
const courseLong = (id: CourseId) => COURSES.find((c) => c.id === id)?.name ?? id;
const when = (e: HallEntry) => `${e.year} · ${e.bimester}º bimestre`;

export default function Hall() {
  const { entries, error } = useHallOfFame();
  const [view, setView] = useState<"alunos" | "times">("alunos");
  const students = useMemo(() => (entries ? studentsFrom(entries) : []), [entries]);
  // Clicar num título mostra o time inteiro daquele bimestre; chave = aluno + título.
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <SitePage className="hall" action={<Link to="/">ranking</Link>}>
      <main className="hall-main">
        <header className="hall-head">
          <div className="home-foot-label">registro eterno</div>
          <h1>hall da fama</h1>
          <p className="soft">
            os times que ganham um bimestre ficam registrados para sempre, com os integrantes da época. cada aluno também
            é registrado à parte, com o time pelo qual ganhou, e recebe a premiação pela soma dos títulos de todos os anos.
            toque em um título para ver quem era do time.
          </p>
        </header>

        <ul className="award-legend">
          {AWARDS.map((a) => (
            <li key={a.id}>
              <AwardIcon id={a.id} className="pixel-icon" />
              <div>
                <strong>{a.name}</strong>
                <p>{a.rule}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="course-toggle" role="tablist" aria-label="visão do hall">
          <button type="button" role="tab" aria-selected={view === "alunos"} onClick={() => setView("alunos")}>
            alunos
          </button>
          <button type="button" role="tab" aria-selected={view === "times"} onClick={() => setView("times")}>
            times
          </button>
        </div>

        {error && <p className="soft">hall da fama indisponível no momento.</p>}
        {!error && !entries && <p className="soft">carregando…</p>}
        {entries && entries.length === 0 && (
          <p className="soft">ainda não há campeões. o primeiro nome entra quando o primeiro bimestre for encerrado.</p>
        )}

        {entries && entries.length > 0 && view === "alunos" && (
          <div className="hall-awards">
            {AWARDS.map((award) => {
              const list = students.filter((s) => s.award === award.id);
              if (!list.length) return null;
              return (
                <section key={award.id} className="hall-award">
                  <h2>
                    <AwardIcon id={award.id} className="pixel-icon" />
                    {award.name}
                    <span className="soft">{list.length}</span>
                  </h2>
                  <ul className="hall-students">
                    {list.map((s) => (
                      <li key={s.id}>
                        <div className="hall-student-name">{s.name ?? <span className="soft">sem nome cadastrado</span>}</div>
                        <ul>
                          {s.titles.map((t) => {
                            const key = `${s.id}-${t.entry_id}`;
                            const isOpen = open.has(key);
                            return (
                              <li key={t.entry_id}>
                                <button type="button" className="hall-title" aria-expanded={isOpen} onClick={() => toggle(key)}>
                                  <TeamMark logo={t.team_logo} color={t.team_color} />
                                  <span className="hall-title-name">{t.team_name}</span>
                                  <span className="soft">{isOpen ? "−" : "+"}</span>
                                  <span className="soft hall-title-when">
                                    {courseShort(t.course)} · {when(t)}
                                  </span>
                                </button>
                                {isOpen && <TeamMates entry={t} me={s.id} />}
                              </li>
                            );
                          })}
                        </ul>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}

        {entries && entries.length > 0 && view === "times" && (
          <ol className="hall-teams">
            {entries.map((e) => (
              <li key={e.entry_id}>
                <div className="soft">
                  {when(e)} · {courseLong(e.course)}
                </div>
                <div className="hall-team-name">
                  <TeamMark logo={e.team_logo} color={e.team_color} />
                  <span>{e.team_name}</span>
                  <span className="soft">{e.team_tag}</span>
                  <span className="hall-points">{e.points} pts</span>
                </div>
                <ul className="roster">
                  {e.members.length === 0 && <li className="soft">sem integrantes registrados</li>}
                  {e.members.map((m, i) => (
                    <li key={m.student_id}>
                      <span className="soft">{i === e.members.length - 1 ? "└" : "├"}</span>{" "}
                      {m.name ?? <span className="soft">sem nome cadastrado</span>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </main>
      <DitherBand pixel={3} className="site-dither" />
    </SitePage>
  );
}

/** Integrantes do time naquele bimestre, em árvore; o próprio aluno aparece em destaque. */
function TeamMates({ entry, me }: { entry: HallEntry; me: string }) {
  return (
    <ul className="roster hall-mates">
      {entry.members.map((m, i) => (
        <li key={m.student_id} className={m.student_id === me ? "me" : undefined}>
          <span className="soft">{i === entry.members.length - 1 ? "└" : "├"}</span>{" "}
          {m.name ?? <span className="soft">sem nome cadastrado</span>}
        </li>
      ))}
    </ul>
  );
}

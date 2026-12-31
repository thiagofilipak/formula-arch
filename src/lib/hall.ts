import { useEffect, useState } from "react";
import type { CourseId } from "./courses";
import { supabase } from "./supabase";

/** Um título de bimestre: o time campeão e os integrantes daquele momento. */
export interface HallEntry {
  entry_id: string;
  course: CourseId;
  year: number;
  bimester: 1 | 2;
  team_name: string;
  team_tag: string;
  team_color: string;
  team_logo: string | null;
  points: number;
  members: { student_id: string; name: string | null }[];
}

export type AwardId = "grand" | "petit" | "double" | "allrounder" | "starchitect";

/** Premiações, da mais alta para a mais baixa. `tier` empata The Double e All-Rounder. */
export const AWARDS: { id: AwardId; name: string; tier: number; rule: string }[] = [
  { id: "grand", name: "grand chelem", tier: 4, rule: "ganhou os 2 bimestres das duas matérias" },
  { id: "petit", name: "petit chelem", tier: 3, rule: "ganhou 2 bimestres de uma matéria e 1 da outra" },
  { id: "double", name: "the double", tier: 2, rule: "ganhou os 2 bimestres da mesma matéria" },
  { id: "allrounder", name: "all-rounder", tier: 2, rule: "ganhou 1 bimestre de cada matéria" },
  { id: "starchitect", name: "starchitect", tier: 1, rule: "ganhou 1 bimestre" },
];

export const awardInfo = (id: AwardId) => AWARDS.find((a) => a.id === id)!;

/**
 * Premiação de um aluno pelos bimestres que ganhou em cada matéria, em qualquer ano (um aluno pode
 * cursar uma matéria num ano e a outra dois anos depois). Cada matéria tem 2 bimestres, então conta até 2.
 */
export function awardFor(historia: number, brasileira: number): AwardId | null {
  historia = Math.min(historia, 2);
  brasileira = Math.min(brasileira, 2);
  const [a, b] = historia >= brasileira ? [historia, brasileira] : [brasileira, historia];
  if (a === 2 && b === 2) return "grand";
  if (a === 2 && b === 1) return "petit";
  if (a === 2 && b === 0) return "double";
  if (a === 1 && b === 1) return "allrounder";
  if (a === 1 && b === 0) return "starchitect";
  return null;
}


export interface HallStudent {
  id: string;
  name: string | null;
  /** Premiação pela soma dos títulos de todos os anos. */
  award: AwardId;
  /** Todos os títulos, do mais recente para o mais antigo. */
  titles: HallEntry[];
}

const byRecent = (a: HallEntry, b: HallEntry) => b.year - a.year || b.bimester - a.bimester;

/** Junta os títulos de cada aluno (pelo id interno) e calcula a premiação dele. */
export function studentsFrom(entries: HallEntry[]): HallStudent[] {
  const byStudent = new Map<string, { name: string | null; titles: HallEntry[] }>();
  for (const entry of entries) {
    for (const m of entry.members) {
      const s = byStudent.get(m.student_id) ?? { name: m.name, titles: [] };
      s.name = s.name ?? m.name;
      s.titles.push(entry);
      byStudent.set(m.student_id, s);
    }
  }

  const students: HallStudent[] = [];
  for (const [id, s] of byStudent) {
    // Um título por matéria, ano e bimestre (duas turmas empatadas no mesmo bimestre contam uma vez).
    const unique = new Map<string, HallEntry>();
    for (const t of s.titles) unique.set(`${t.course}-${t.year}-${t.bimester}`, t);
    const titles = [...unique.values()].sort(byRecent);

    const award = awardFor(
      titles.filter((t) => t.course === "historia").length,
      titles.filter((t) => t.course === "brasileira").length,
    );
    if (award) students.push({ id, name: s.name, award, titles });
  }
  return students.sort((a, b) => (a.name ?? "\uffff").localeCompare(b.name ?? "\uffff", "pt-BR"));
}

/** Hall da fama completo (público): lê pela função do banco, que não expõe e-mails. */
export function useHallOfFame() {
  const [entries, setEntries] = useState<HallEntry[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc("get_hall_of_fame").then(({ data, error }) => {
      if (cancelled) return;
      if (error) setError(true);
      else setEntries((data as HallEntry[]) ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return { entries, error };
}

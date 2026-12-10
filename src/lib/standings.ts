import { useEffect, useState } from "react";
import type { CourseId } from "./courses";
import { supabase } from "./supabase";
import type { Standing } from "./types";

/** Ranking do semestre ativo de uma matéria, atualizado a cada `pollSeconds`. */
export function useStandings(course: CourseId, pollSeconds = 10) {
  const [standings, setStandings] = useState<Standing[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Troca de matéria: limpa antes, para não mostrar as equipes da outra enquanto carrega.
    setStandings([]);
    setError(null);
    const load = async () => {
      const { data, error } = await supabase.rpc("get_standings", { p_course: course });
      if (cancelled) return;
      if (error) setError(error.message);
      else {
        setError(null);
        setStandings((data as Standing[]).map((s) => ({ ...s, points: Number(s.points) })));
      }
    };
    load();
    const id = window.setInterval(load, pollSeconds * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [course, pollSeconds]);

  return { standings, error };
}

/** Logo pode ser um nome de arquivo em public/logos (ex.: "2") ou uma URL completa. */
export function logoUrl(logo: string | null) {
  if (!logo) return null;
  if (/^https?:\/\//.test(logo)) return logo;
  const file = logo.includes(".") ? logo : `${logo}.png`;
  return `${import.meta.env.BASE_URL}logos/${file}`;
}

export interface Roster {
  names: string[];
  /** Integrantes cadastrados sem nome. */
  unnamed: number;
}

/** Nomes dos integrantes de uma equipe de uma turma ativa. Os e-mails não saem do banco. */
export async function fetchRoster(teamId: string): Promise<Roster> {
  const { data, error } = await supabase.rpc("get_team_members", { p_team: teamId });
  if (error) throw error;
  const rows = data as { name: string | null }[];
  return {
    names: rows.map((r) => r.name).filter((n): n is string => !!n),
    unnamed: rows.filter((r) => !r.name).length,
  };
}

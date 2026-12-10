import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import type { Standing } from "./types";

export function useStandings(pollSeconds = 10) {
  const [standings, setStandings] = useState<Standing[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const { data, error } = await supabase.rpc("get_standings");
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
  }, [pollSeconds]);

  return { standings, error };
}

/** Logo pode ser um nome de arquivo em public/logos (ex.: "2") ou uma URL completa. */
export function logoUrl(logo: string | null) {
  if (!logo) return null;
  if (/^https?:\/\//.test(logo)) return logo;
  const file = logo.includes(".") ? logo : `${logo}.png`;
  return `${import.meta.env.BASE_URL}logos/${file}`;
}

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import type { LiveSession } from "./types";

/**
 * Partida ao vivo mais recente que ainda não terminou (ou a última encerrada há pouco).
 * Atualiza via Realtime e também quando o celular volta do bloqueio de tela,
 * já que o websocket costuma cair nesse caso.
 */
export function useLiveSession() {
  const [live, setLive] = useState<LiveSession | null | undefined>(undefined);

  const refresh = useCallback(async () => {
    const { data } = await supabase
      .from("live_sessions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    setLive((data as LiveSession | null) ?? null);
  }, []);

  useEffect(() => {
    refresh();
    const channel = supabase
      .channel("live_sessions")
      .on("postgres_changes", { event: "*", schema: "public", table: "live_sessions" }, refresh)
      .subscribe();
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return { live, refresh };
}

/** Segundos restantes, usando o relógio do servidor para não depender do relógio do celular. */
export function useCountdown(startedAt: string | null, limitSeconds: number, clockOffsetMs = 0) {
  const compute = useCallback(() => {
    if (!startedAt) return limitSeconds;
    const elapsed = (Date.now() + clockOffsetMs - new Date(startedAt).getTime()) / 1000;
    return Math.max(0, limitSeconds - elapsed);
  }, [startedAt, limitSeconds, clockOffsetMs]);

  const [remaining, setRemaining] = useState(compute);

  useEffect(() => {
    setRemaining(compute());
    const id = window.setInterval(() => setRemaining(compute()), 200);
    return () => window.clearInterval(id);
  }, [compute]);

  return remaining;
}

export const OPTION_COLORS = ["#e21b3c", "#1368ce", "#d89e00", "#26890c", "#864cbf", "#0aa3a3"];
export const OPTION_SHAPES = ["▲", "◆", "●", "■", "★", "⬟"];

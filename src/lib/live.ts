import { useCallback, useEffect, useState, type CSSProperties } from "react";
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

/**
 * Segundos restantes, usando o relógio do servidor para não depender do relógio do celular.
 *
 * O valor é calculado a cada renderização a partir de `startedAt` e `limitSeconds`, nunca guardado em estado:
 * um estado só se atualiza depois da renderização, e nesse intervalo a tela da pergunta nova via o tempo
 * restante da anterior (0), o que fazia o telão revelar a pergunta 1 no instante em que ela abria.
 */
export function useCountdown(startedAt: string | null, limitSeconds: number, clockOffsetMs = 0) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 200);
    return () => window.clearInterval(id);
  }, []);

  if (!startedAt) return limitSeconds;
  const elapsed = (Date.now() + clockOffsetMs - new Date(startedAt).getTime()) / 1000;
  return Math.max(0, limitSeconds - elapsed);
}

/**
 * Cor de cada alternativa: a única cor do site fora das equipes, igual no telão e no celular,
 * junto com a forma (▲ ◆ ● ■ ★ ⬟, em components/Shape) e a posição.
 */
export const OPTION_COLORS = ["#e21b3c", "#1368ce", "#d89e00", "#26890c", "#864cbf", "#0aa3a3"];

/** Estilo que entrega a cor da alternativa ao CSS (var(--option)). */
export const optionStyle = (index: number) =>
  ({ "--option": OPTION_COLORS[index % OPTION_COLORS.length] }) as CSSProperties;

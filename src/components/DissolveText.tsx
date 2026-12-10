import { useEffect, useRef, useState } from "react";
import { DISSOLVE_MS, dissolveDelays, dissolveText } from "../lib/ascii3d/frame";

/** Texto que, ao mudar, dissolve letra a letra passando por ░ ▒ ▓ (a mesma transição do quadro). */
export default function DissolveText({ text, className }: { text: string; className?: string }) {
  const [shown, setShown] = useState(text);
  const shownRef = useRef(text);

  useEffect(() => {
    const from = shownRef.current;
    if (from === text) return;
    const show = (value: string) => {
      shownRef.current = value;
      setShown(value);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      show(text);
      return;
    }
    const delays = dissolveDelays(Math.max(from.length, text.length));
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const p = (now - start) / DISSOLVE_MS;
      if (p >= 1) return show(text);
      show(dissolveText(from, text, delays, p));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [text]);

  return <span className={className}>{shown}</span>;
}

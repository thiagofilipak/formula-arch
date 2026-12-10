import { useEffect, useRef } from "react";

// Matriz de Bayer 4x4: o limiar de cada pixel no dither ordenado.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** Faixa com degradê em dither ordenado, do papel (em cima) à tinta (embaixo). */
export default function DitherBand({ pixel = 4, className }: { pixel?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;

    const draw = () => {
      const w = Math.max(1, Math.round(canvas.clientWidth / pixel));
      const h = Math.max(1, Math.round(canvas.clientHeight / pixel));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = getComputedStyle(canvas).color;
      for (let y = 0; y < h; y++) {
        const level = h === 1 ? 1 : y / (h - 1);
        for (let x = 0; x < w; x++) {
          if (level > BAYER[(y % 4) * 4 + (x % 4)]) ctx.fillRect(x, y, 1, 1);
        }
      }
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    // Troca de tema (data-theme no <html>): redesenha com a cor nova.
    const themeObserver = new MutationObserver(draw);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      observer.disconnect();
      themeObserver.disconnect();
    };
  }, [pixel]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

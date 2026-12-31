import type { CSSProperties } from "react";

/**
 * Desenha um ícone 16x16 em pixels: cada "#" é um pixel pintado com a cor do texto (currentColor).
 * Usado pelos ícones dos modificadores e das premiações: todos são o mesmo bloco, com o símbolo vazado.
 */
const SIZE = 16;

/** Um retângulo por trecho contínuo de pixels de cada linha, para o SVG ficar enxuto. */
function runs(rows: string[]) {
  const out: { x: number; y: number; w: number }[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < SIZE) {
      if (row[x] !== "#") {
        x++;
        continue;
      }
      const start = x;
      while (x < SIZE && row[x] === "#") x++;
      out.push({ x: start, y, w: x - start });
    }
  });
  return out;
}

export default function PixelIcon({ rows, className, style }: { rows: string[]; className?: string; style?: CSSProperties }) {
  return (
    <svg className={className} style={style} viewBox={`0 0 ${SIZE} ${SIZE}`} shapeRendering="crispEdges" fill="currentColor" aria-hidden="true">
      {runs(rows).map((r) => (
        <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
      ))}
    </svg>
  );
}

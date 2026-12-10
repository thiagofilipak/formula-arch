// Formas das opções do quiz (as mesmas do telão: ▲ ◆ ● ■ ★ ⬟), desenhadas em SVG porque
// a Geist Mono não tem todos esses glifos. Sempre na cor do texto, sem cores próprias.

/** Polígono regular (ou estrela, com raio interno) centrado em 10,10, com a primeira ponta para cima. */
function polygon(points: number, radius: number, inner?: number) {
  const n = inner ? points * 2 : points;
  return Array.from({ length: n }, (_, i) => {
    const r = inner && i % 2 ? inner : radius;
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return `${(10 + r * Math.cos(a)).toFixed(2)},${(10 + r * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
}

const SHAPES = [
  polygon(3, 10), // triângulo
  polygon(4, 9.5), // losango
  null, // círculo
  "3,3 17,3 17,17 3,17", // quadrado
  polygon(5, 10, 4.2), // estrela
  polygon(5, 9.5), // pentágono
];

export default function Shape({ index }: { index: number }) {
  const points = SHAPES[index % SHAPES.length];
  return (
    <svg viewBox="0 0 20 20" width="1em" height="1em" aria-hidden="true">
      {points ? <polygon points={points} fill="currentColor" /> : <circle cx="10" cy="10" r="8" fill="currentColor" />}
    </svg>
  );
}

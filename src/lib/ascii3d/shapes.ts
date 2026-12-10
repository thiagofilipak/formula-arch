import type { Box, Cylinder, Dome, Material, Prism, Vec3 } from "./engine";

// Atalhos para montar as obras. Tudo em metros; em planta, [x, z].

export type Point = [number, number];

export function box(min: Vec3, max: Vec3, material: Material, group: number): Box {
  return { kind: "box", min, max, material, group };
}

export function column(center: Point, radius: number, y0: number, y1: number, material: Material, group: number): Cylinder {
  return { kind: "cylinder", center, radius, y0, y1, material, group };
}

export function dome(center: Point, y0: number, radius: number, height: number, material: Material, group: number): Dome {
  return { kind: "dome", center, y0, radius, height, material, group };
}

/** Prisma: contorno extrudado de `from` a `to`. Vertical por padrão (pontos [x, z]); com eixo "x", pontos [z, y]. */
export function prism(
  points: Point[],
  from: number,
  to: number,
  material: Material,
  group: number,
  axis: "y" | "x" = "y",
): Prism {
  return { kind: "prism", points, axis, from, to, material, group };
}

/** Pontos de um arco de círculo, do ângulo a0 ao a1 (radianos), incluindo as pontas. */
export function arc(center: Point, radius: number, a0: number, a1: number, steps = 12): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / steps;
    return [center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a)];
  });
}

/** Junta trechos de caminho, sem repetir o ponto onde um trecho emenda no outro. */
export function path(...parts: Point[][]): Point[] {
  const out: Point[] = [];
  for (const p of parts.flat()) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-6) out.push(p);
  }
  return out;
}

/** Contorno de uma parede de espessura `thickness` que segue o caminho (aberto) `line`. */
export function wall(line: Point[], thickness: number): Point[] {
  const [left, right] = wallSides(line, thickness);
  return [...left, ...right.reverse()];
}

/**
 * A mesma parede, em trechos de quatro pontos (um por segmento do caminho). Cada trecho tem uma
 * caixa envolvente justa, e o motor descarta de uma vez os que estão longe do raio.
 */
export function wallSegments(line: Point[], thickness: number): Point[][] {
  const [left, right] = wallSides(line, thickness);
  return line.slice(1).map((_, i) => [left[i], left[i + 1], right[i + 1], right[i]]);
}

/**
 * Parede curva lisa: os mesmos trechos de `wallSegments`, com a normal interpolada ao longo de cada
 * um, para a luz correr contínua pela curva em vez de mudar aos saltos de trecho em trecho.
 */
export function curvedWall(
  line: Point[],
  thickness: number,
  from: number,
  to: number,
  material: Material,
  group: number,
): Prism[] {
  const [left, right, normals] = wallSides(line, thickness);
  const flip = ([a, b]: Point): Point => [-a, -b];
  return line.slice(1).map((_, i) => ({
    kind: "prism",
    points: [left[i], left[i + 1], right[i + 1], right[i]],
    from,
    to,
    material,
    group,
    smooth: [[normals[i], normals[i + 1]], null, [flip(normals[i + 1]), flip(normals[i])], null],
  }));
}

/** As duas bordas da parede, afastadas meia espessura para cada lado do caminho, e a normal em cada ponto. */
function wallSides(line: Point[], thickness: number): [Point[], Point[], Point[]] {
  const half = thickness / 2;
  const left: Point[] = [];
  const right: Point[] = [];
  const normals: Point[] = [];
  line.forEach((p, i) => {
    // Direção média dos trechos que chegam e saem deste ponto.
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz);
    const nx = -dz / l, nz = dx / l;
    left.push([p[0] + nx * half, p[1] + nz * half]);
    right.push([p[0] - nx * half, p[1] - nz * half]);
    normals.push([nx, nz]);
  });
  return [left, right, normals];
}

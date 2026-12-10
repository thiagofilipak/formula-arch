// Renderizador 3D em ASCII, sem dependências.
// Cada caractere é um ponto da tela: um raio sai da câmera, acha a superfície mais próxima,
// calcula a luz (com sombra projetada) e vira um caractere mais ou menos denso.
// As faces são só tom, como no globo de referência. Linhas (| - / \) só nos caixilhos.

export type Vec3 = [number, number, number];

export interface Material {
  /** Quanto a superfície reflete a luz, de 0 a 1. */
  albedo: number;
  /** Desenha em cinza em vez de tinta cheia (ex.: vidro, sombra). */
  soft?: boolean;
  /** Divide as faces verticais em painéis [largura, altura], em metros. As divisões viram linhas. */
  panels?: [number, number];
  /**
   * Faixas horizontais nas faces verticais (ex.: brises): [período, fração, albedo], em metros.
   * Em cada período, a faixa de baixo sai em tinta cheia com o albedo dela; o resto usa o material.
   */
  bands?: [number, number, number];
  /** Chão invisível: só aparece onde recebe sombra. Não conta no enquadramento. */
  shadowOnly?: boolean;
}

export interface Box {
  kind: "box";
  min: Vec3;
  max: Vec3;
  material: Material;
  /** Faces coplanares do mesmo grupo se fundem, sem linha entre elas (ex.: pilar e viga). */
  group: number;
}

export interface Cylinder {
  kind: "cylinder";
  /** Centro em planta [x, z]. O cilindro é sempre vertical. */
  center: [number, number];
  radius: number;
  y0: number;
  y1: number;
  material: Material;
  group: number;
}

export interface Prism {
  kind: "prism";
  /**
   * Contorno da seção, fechado (o último ponto liga ao primeiro).
   * Extrusão vertical (padrão): pontos em planta [x, z]. Extrusão ao longo de x: pontos [z, y].
   */
  points: [number, number][];
  axis?: "y" | "x";
  /**
   * Normais suaves por aresta do contorno ([no começo, no fim], no plano da seção), ou null para
   * lado plano. Faz uma curva montada com trechos retos não parecer facetada.
   */
  smooth?: ([[number, number], [number, number]] | null)[];
  /** Onde a extrusão começa e termina, no eixo dela. */
  from: number;
  to: number;
  material: Material;
  group: number;
}

export interface Dome {
  kind: "dome";
  /** Centro da base em planta [x, z]. */
  center: [number, number];
  /** Altura da base. */
  y0: number;
  /** Raio na base e altura: metade de cima de um elipsoide (altura > raio = cúpula alongada). */
  radius: number;
  height: number;
  /** Painéis: u corre em volta (no equador) e v sobe pelo meridiano, em metros. */
  material: Material;
  group: number;
}

export type Primitive = Box | Cylinder | Prism | Dome;

export interface Scene {
  primitives: Primitive[];
  /** Zoom sobre o enquadramento pela altura. Acima de 1, as pontas da obra saem do quadro. */
  zoom?: number;
  /** Altura inicial do olhar, em radianos. */
  elevation?: number;
  /** Altura, em metros, do ponto para onde a câmera olha. Padrão: o meio da obra. */
  focus?: number;
}

export interface View {
  /** Ângulo em volta da obra, em radianos. */
  azimuth: number;
  /** Altura do olhar, em radianos (0 = horizonte). */
  elevation: number;
}

/** Tom de cada caractere: tinta cheia, cinza, ou cinza quase apagado (o fundo). */
export const Tone = { Ink: 0, Soft: 1, Faint: 2 } as const;

/** Um quadro de caracteres, linha a linha: o código de cada caractere e o tom dele. */
export interface Frame {
  cols: number;
  rows: number;
  codes: Uint16Array;
  tones: Uint8Array;
}

const code = (ch: string) => ch.charCodeAt(0);

// Escala medida na Geist Mono: do menos ao mais denso. Sem | - / \, que ficam para os caixilhos.
const RAMP = Array.from(" .:;~=*coe#%8&@", code);
/** Distância da câmera, em raios da obra. Longe = perspectiva suave. */
const DISTANCE = 6;
const ZOOM = 1.25;
/** Altura do olhar usada para definir a escala; a escala não muda enquanto a câmera orbita. */
const FIT_ELEVATION = 0.14;
/** Caractere do fundo, em tom `Faint`: nenhuma célula fica vazia. */
export const BACKDROP = code(".");
const EPS = 1e-4;
const AMBIENT = 0.1;
/** Tom da sombra num chão `shadowOnly`. */
const SHADOW = 0.03;
const KEY = 0.9;
const FILL = 0.22;

const BACKGROUND = -1;

/** Prepara uma cena e devolve a função que desenha um quadro. */
export function createRenderer(scene: Scene) {
  const prims = scene.primitives;
  const { radius, yMin, yMax } = measure(prims);
  const ty = scene.focus ?? (yMin + yMax) / 2;
  const dist = DISTANCE * radius;
  const scale = frameHeight(radius, yMin, yMax, dist, ty) / (scene.zoom ?? ZOOM);
  const hit = { t: 0, nx: 0, ny: 0, nz: 0, surface: 0, panel: 0, prim: 0 };

  let size = 0;
  let surface = new Float64Array(0);
  let panel = new Int32Array(0);
  let depth = new Float32Array(0);
  let light = new Float32Array(0);
  /** Cada amostra sai em cinza (1) ou em tinta (0)? */
  let softAt = new Uint8Array(0);

  const bvh = buildBvh(prims);
  const stack = new Int32Array(64);
  const stackT = new Float64Array(64);

  /** Peça mais próxima no raio (índice em `prims`, ou -1), com os dados do ponto em `hit`. */
  function nearest(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) {
    const ix = 1 / (dx || 1e-30), iy = 1 / (dy || 1e-30), iz = 1 / (dz || 1e-30);
    const { bounds, left, right, start, count, order } = bvh;
    let best = Infinity;
    let found = -1;
    let nx = 0, ny = 0, nz = 0, surf = 0, pan = 0;
    let sp = 0;
    const tRoot = enter(bounds, 0, ox, oy, oz, ix, iy, iz, best);
    if (tRoot < best) {
      stack[sp] = 0;
      stackT[sp++] = tRoot;
    }
    while (sp > 0) {
      sp--;
      if (stackT[sp] >= best) continue; // uma peça mais perto já foi achada
      const node = stack[sp];
      if (count[node] > 0) {
        for (let i = start[node], end = start[node] + count[node]; i < end; i++) {
          const k = order[i];
          if (intersect(prims[k], ox, oy, oz, dx, dy, dz, best, hit)) {
            best = hit.t;
            found = k;
            nx = hit.nx; ny = hit.ny; nz = hit.nz; surf = hit.surface; pan = hit.panel;
          }
        }
        continue;
      }
      // Empilha o filho mais longe primeiro: o mais perto é visitado antes e encurta a busca.
      const l = left[node], r = right[node];
      const tl = enter(bounds, l * 6, ox, oy, oz, ix, iy, iz, best);
      const tr = enter(bounds, r * 6, ox, oy, oz, ix, iy, iz, best);
      const leftFirst = tl <= tr;
      const tFar = leftFirst ? tr : tl, tNear = leftFirst ? tl : tr;
      if (tFar < best) {
        stack[sp] = leftFirst ? r : l;
        stackT[sp++] = tFar;
      }
      if (tNear < best) {
        stack[sp] = leftFirst ? l : r;
        stackT[sp++] = tNear;
      }
    }
    hit.t = best; hit.nx = nx; hit.ny = ny; hit.nz = nz; hit.surface = surf; hit.panel = pan; hit.prim = found;
    return found;
  }

  /** Alguma peça no caminho do raio? (para a sombra) */
  function blocked(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) {
    const ix = 1 / (dx || 1e-30), iy = 1 / (dy || 1e-30), iz = 1 / (dz || 1e-30);
    const { bounds, left, right, start, count, order } = bvh;
    let sp = 0;
    stack[sp++] = 0;
    while (sp > 0) {
      const node = stack[--sp];
      if (enter(bounds, node * 6, ox, oy, oz, ix, iy, iz, Infinity) === Infinity) continue;
      if (count[node] > 0) {
        for (let i = start[node], end = start[node] + count[node]; i < end; i++) {
          if (intersect(prims[order[i]], ox, oy, oz, dx, dy, dz, Infinity, hit)) return true;
        }
        continue;
      }
      stack[sp++] = left[node];
      stack[sp++] = right[node];
    }
    return false;
  }

  return function render(view: View, cols: number, rows: number, cellW: number, cellH: number): Frame {
    const codes = new Uint16Array(cols * rows);
    const tones = new Uint8Array(cols * rows);
    // Amostras nos cantos das células: (cols + 1) x (rows + 1).
    const lw = cols + 1;
    const lattice = lw * (rows + 1);
    if (lattice !== size) {
      size = lattice;
      surface = new Float64Array(lattice);
      panel = new Int32Array(lattice);
      depth = new Float32Array(lattice);
      light = new Float32Array(lattice);
      softAt = new Uint8Array(lattice);
    }

    // Câmera em órbita, de longe (perspectiva suave), sempre olhando o meio da obra.
    const W = cols * cellW;
    const H = rows * cellH;
    const { cx, cy, cz, fx, fy, fz, rx, rz, ux, uy, uz } = camera(view.azimuth, view.elevation, dist, ty);

    // As luzes acompanham a câmera, como se a obra girasse sob uma luz fixa.
    const key = toWorld(-0.6, 0.8, 0.55);
    const fill = toWorld(0.7, 0.1, 0.3);
    function toWorld(r: number, u: number, back: number): Vec3 {
      const x = rx * r + ux * u - fx * back;
      const y = uy * u - fy * back;
      const z = rz * r + uz * u - fz * back;
      const l = Math.hypot(x, y, z);
      return [x / l, y / l, z / l];
    }

    for (let j = 0; j <= rows; j++) {
      const sy = -((j * cellH - H / 2) / (H / 2)) * scale;
      for (let i = 0; i <= cols; i++) {
        const sx = ((i * cellW - W / 2) / (H / 2)) * scale;
        let dx = fx + rx * sx + ux * sy;
        let dy = fy + uy * sy;
        let dz = fz + rz * sx + uz * sy;
        const dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
        dx /= dl; dy /= dl; dz /= dl;

        const idx = j * lw + i;
        const k = nearest(cx, cy, cz, dx, dy, dz);
        if (k < 0) {
          surface[idx] = BACKGROUND;
          depth[idx] = Infinity;
          light[idx] = 0;
          softAt[idx] = 0;
          continue;
        }
        const { t, nx, ny, nz } = hit;
        const material = prims[k].material;
        surface[idx] = hit.surface;
        panel[idx] = hit.panel;
        depth[idx] = t;
        softAt[idx] = material.soft ? 1 : 0;

        const px = cx + dx * t + nx * EPS * 10;
        const py = cy + dy * t + ny * EPS * 10;
        const pz = cz + dz * t + nz * EPS * 10;
        const nk = nx * key[0] + ny * key[1] + nz * key[2];
        const lit = nk > 0 && !blocked(px, py, pz, key[0], key[1], key[2]);
        if (material.shadowOnly) {
          // Chão iluminado some (vira fundo); na sombra ganha um tom leve.
          if (lit) {
            surface[idx] = BACKGROUND;
            depth[idx] = Infinity;
            softAt[idx] = 0;
          }
          light[idx] = lit ? 0 : SHADOW;
          continue;
        }
        let lum = AMBIENT;
        if (lit) lum += KEY * nk;
        const nf = nx * fill[0] + ny * fill[1] + nz * fill[2];
        if (nf > 0) lum += FILL * nf;
        let albedo = material.albedo;
        const bands = material.bands;
        if (bands && ny > -0.5 && ny < 0.5) {
          const f = (((py % bands[0]) + bands[0]) % bands[0]) / bands[0];
          if (f < bands[1]) {
            albedo = bands[2];
            softAt[idx] = 0;
          }
        }
        light[idx] = Math.min(1, lum * albedo);
      }
    }

    // Cada célula olha os 4 cantos. Tom = média da luz (o fundo conta como 0, o que suaviza a silhueta).
    // Se os 4 cantos estão na mesma face mas em painéis diferentes, vira linha de caixilho.
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = j * lw + i, b = a + 1, c = a + lw, d = c + 1;
        const sa = surface[a], sb = surface[b], sc = surface[c], sd = surface[d];
        const cell = j * cols + i;
        if (sa === BACKGROUND && sb === BACKGROUND && sc === BACKGROUND && sd === BACKGROUND) {
          codes[cell] = BACKDROP;
          tones[cell] = Tone.Faint;
          continue;
        }
        let ch: number;
        if (sa === sb && sb === sc && sc === sd && !(panel[a] === panel[b] && panel[b] === panel[c] && panel[c] === panel[d]))
          ch = edge(panel[a], panel[b], panel[c], panel[d]);
        else ch = RAMP[1 + Math.round(((light[a] + light[b] + light[c] + light[d]) / 4) * (RAMP.length - 2))];

        // A célula pertence à superfície da frente.
        let front = a;
        if (depth[b] < depth[front]) front = b;
        if (depth[c] < depth[front]) front = c;
        if (depth[d] < depth[front]) front = d;
        codes[cell] = ch;
        tones[cell] = softAt[front] ? Tone.Soft : Tone.Ink;
      }
    }
    return { cols, rows, codes, tones };
  };
}

function camera(az: number, el: number, dist: number, ty: number) {
  const cx = dist * Math.cos(el) * Math.sin(az);
  const cy = ty + dist * Math.sin(el);
  const cz = dist * Math.cos(el) * Math.cos(az);
  // Frente, direita e cima da câmera.
  let fx = -cx, fy = ty - cy, fz = -cz;
  const fl = Math.hypot(fx, fy, fz);
  fx /= fl; fy /= fl; fz /= fl;
  let rx = -fz, rz = fx;
  const rl = Math.hypot(rx, rz);
  rx /= rl; rz /= rl;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  return { cx, cy, cz, fx, fy, fz, rx, rz, ux, uy, uz };
}

/** Meia altura, na tela, do cilindro que envolve a obra, visto na altura de referência. */
function frameHeight(radius: number, yMin: number, yMax: number, dist: number, ty: number) {
  const { cx, cy, cz, fx, fy, fz, ux, uy, uz } = camera(0, FIT_ELEVATION, dist, ty);
  let min = Infinity, max = -Infinity;
  for (let s = 0; s < 24; s++) {
    const ang = (s / 24) * Math.PI * 2;
    for (const y of [yMin, yMax]) {
      const qx = radius * Math.cos(ang) - cx, qy = y - cy, qz = radius * Math.sin(ang) - cz;
      const py = (qx * ux + qy * uy + qz * uz) / (qx * fx + qy * fy + qz * fz);
      min = Math.min(min, py);
      max = Math.max(max, py);
    }
  }
  return (max - min) / 2;
}

const [DASH, PIPE, SLASH, BACKSLASH, CROSS, PLUS] = Array.from("-|/\\x+", code);

/** Caractere de linha a partir dos painéis nos cantos (cima-esq, cima-dir, baixo-esq, baixo-dir). */
function edge(a: number, b: number, c: number, d: number) {
  if (a === b && c === d) return DASH;
  if (a === c && b === d) return PIPE;
  // Um canto diferente dos outros três: a borda corta esse canto na diagonal.
  if (b === c && c === d) return SLASH;
  if (a === c && c === d) return BACKSLASH;
  if (a === b && b === d) return BACKSLASH;
  if (a === b && b === c) return SLASH;
  if (a === d && b === c) return CROSS;
  const horizontal = Number(a !== b) + Number(c !== d);
  const vertical = Number(a !== c) + Number(b !== d);
  return horizontal > vertical ? PIPE : vertical > horizontal ? DASH : PLUS;
}

function measure(prims: Primitive[]) {
  let radius = 0, yMin = Infinity, yMax = -Infinity;
  for (const p of prims) {
    if (p.material.shadowOnly) continue;
    if (p.kind === "box") {
      for (const x of [p.min[0], p.max[0]])
        for (const z of [p.min[2], p.max[2]]) radius = Math.max(radius, Math.hypot(x, z));
      yMin = Math.min(yMin, p.min[1]);
      yMax = Math.max(yMax, p.max[1]);
    } else if (p.kind === "cylinder") {
      radius = Math.max(radius, Math.hypot(p.center[0], p.center[1]) + p.radius);
      yMin = Math.min(yMin, p.y0);
      yMax = Math.max(yMax, p.y1);
    } else if (p.kind === "dome") {
      radius = Math.max(radius, Math.hypot(p.center[0], p.center[1]) + p.radius);
      yMin = Math.min(yMin, p.y0);
      yMax = Math.max(yMax, p.y0 + p.height);
    } else {
      const { min, max } = prismData(p);
      for (const x of [min[0], max[0]])
        for (const z of [min[2], max[2]]) radius = Math.max(radius, Math.hypot(x, z));
      yMin = Math.min(yMin, min[1]);
      yMax = Math.max(yMax, max[1]);
    }
  }
  return { radius, yMin, yMax };
}

interface Hit {
  t: number;
  nx: number;
  ny: number;
  nz: number;
  surface: number;
  panel: number;
}

function intersect(
  p: Primitive,
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  tMax: number,
  hit: Hit,
): boolean {
  if (p.kind === "box") return intersectBox(p, ox, oy, oz, dx, dy, dz, tMax, hit);
  if (p.kind === "cylinder") return intersectCylinder(p, ox, oy, oz, dx, dy, dz, tMax, hit);
  if (p.kind === "dome") return intersectDome(p, ox, oy, oz, dx, dy, dz, tMax, hit);
  return intersectPrism(p, ox, oy, oz, dx, dy, dz, tMax, hit);
}

/** Painel em que cai o ponto (u na horizontal da face, v na vertical), em metros. */
function panelId(u: number, v: number, panels: [number, number]) {
  return Math.max(0, Math.floor(u / panels[0])) * 4096 + Math.max(0, Math.floor(v / panels[1]));
}

// Identificador da superfície: grupo + direção da face + plano.
// Faces coplanares do mesmo grupo recebem o mesmo número (contam como uma face só).
function surfaceId(group: number, face: number, plane: number) {
  return (group * 8 + face) * 4096 + ((Math.round(plane * 4) + 2048) & 4095);
}

function intersectBox(
  b: Box,
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  tMax: number,
  hit: Hit,
): boolean {
  const min = b.min, max = b.max;
  // Faixas x, y e z escritas por extenso: é o trecho mais quente do motor.
  let near = -Infinity, far = Infinity, axis = 0, sign = -1;
  if (dx > -1e-12 && dx < 1e-12) {
    if (ox < min[0] || ox > max[0]) return false;
  } else {
    let t1 = (min[0] - ox) / dx, t2 = (max[0] - ox) / dx, s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > near) { near = t1; axis = 0; sign = s; }
    if (t2 < far) far = t2;
  }
  if (dy > -1e-12 && dy < 1e-12) {
    if (oy < min[1] || oy > max[1]) return false;
  } else {
    let t1 = (min[1] - oy) / dy, t2 = (max[1] - oy) / dy, s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > near) { near = t1; axis = 1; sign = s; }
    if (t2 < far) far = t2;
  }
  if (dz > -1e-12 && dz < 1e-12) {
    if (oz < min[2] || oz > max[2]) return false;
  } else {
    let t1 = (min[2] - oz) / dz, t2 = (max[2] - oz) / dz, s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > near) { near = t1; axis = 2; sign = s; }
    if (t2 < far) far = t2;
  }
  if (near > far || far < EPS || near < EPS || near >= tMax) return false;

  hit.t = near;
  hit.nx = axis === 0 ? sign : 0;
  hit.ny = axis === 1 ? sign : 0;
  hit.nz = axis === 2 ? sign : 0;

  hit.panel = 0;
  const panels = b.material.panels;
  if (panels && axis !== 1) {
    // Faces verticais: u corre na horizontal da face, v na vertical.
    const u = axis === 0 ? oz + dz * near - min[2] : ox + dx * near - min[0];
    const v = oy + dy * near - min[1];
    hit.panel = panelId(u, v, panels);
  }
  const plane = sign > 0 ? max[axis] : min[axis];
  hit.surface = surfaceId(b.group, axis * 2 + (sign > 0 ? 1 : 0), plane);
  return true;
}

function intersectCylinder(
  c: Cylinder,
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  tMax: number,
  hit: Hit,
): boolean {
  let best = tMax;
  let face = -1;
  const px = ox - c.center[0], pz = oz - c.center[1];

  // Lateral.
  const qa = dx * dx + dz * dz;
  if (qa > 1e-12) {
    const qb = 2 * (px * dx + pz * dz);
    const qc = px * px + pz * pz - c.radius * c.radius;
    const disc = qb * qb - 4 * qa * qc;
    if (disc >= 0) {
      const t = (-qb - Math.sqrt(disc)) / (2 * qa);
      const y = oy + dy * t;
      if (t > EPS && t < best && y >= c.y0 && y <= c.y1) {
        best = t;
        face = 0;
      }
    }
  }
  // Tampas de cima e de baixo.
  if (Math.abs(dy) > 1e-12) {
    for (let f = 1; f <= 2; f++) {
      const t = ((f === 1 ? c.y1 : c.y0) - oy) / dy;
      if (t > EPS && t < best) {
        const x = px + dx * t, z = pz + dz * t;
        if (x * x + z * z <= c.radius * c.radius) {
          best = t;
          face = f;
        }
      }
    }
  }
  if (face < 0) return false;

  hit.t = best;
  if (face === 0) {
    hit.nx = (px + dx * best) / c.radius;
    hit.ny = 0;
    hit.nz = (pz + dz * best) / c.radius;
  } else {
    hit.nx = 0;
    hit.ny = face === 1 ? 1 : -1;
    hit.nz = 0;
  }
  hit.surface = surfaceId(c.group, 6 + Math.min(face, 1), face === 2 ? c.y0 : c.y1);
  hit.panel = 0;
  const panels = c.material.panels;
  if (panels && face === 0) {
    // Na lateral, u corre em volta do cilindro (ex.: as caneluras de uma coluna).
    const u = (Math.atan2(pz + dz * best, px + dx * best) + Math.PI) * c.radius;
    hit.panel = panelId(u, oy + dy * best - c.y0, panels);
  }
  return true;
}

/**
 * Cúpula: metade de cima de um elipsoide, sólida (com a base fechada). O teste vira o de uma esfera
 * de raio 1 depois de achatar o espaço pelo raio (x, z) e pela altura (y).
 */
function intersectDome(
  c: Dome,
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  tMax: number,
  hit: Hit,
): boolean {
  const R = c.radius, H = c.height;
  const X = (ox - c.center[0]) / R, Y = (oy - c.y0) / H, Z = (oz - c.center[1]) / R;
  const DX = dx / R, DY = dy / H, DZ = dz / R;
  const a = DX * DX + DY * DY + DZ * DZ;
  const b = 2 * (X * DX + Y * DY + Z * DZ);
  const disc = b * b - 4 * a * (X * X + Y * Y + Z * Z - 1);
  if (disc < 0) return false;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t > EPS && t < tMax && Y + DY * t >= 0) {
    const hx = X + DX * t, hy = Y + DY * t, hz = Z + DZ * t;
    // Normal do elipsoide: gradiente de x²/R² + y²/H² + z²/R².
    let nx = hx / R, ny = hy / H, nz = hz / R;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    nx /= l; ny /= l; nz /= l;
    hit.t = t;
    hit.nx = nx; hit.ny = ny; hit.nz = nz;
    hit.surface = surfaceId(c.group, 6, c.y0);
    hit.panel = 0;
    const panels = c.material.panels;
    if (panels) {
      // u em volta (meridianos) e v subindo (anéis), medidos como arco no equador e no meridiano.
      const u = (Math.atan2(hz, hx) + Math.PI) * R;
      const v = Math.asin(Math.min(1, hy)) * R;
      hit.panel = panelId(u, v, panels);
    }
    return true;
  }
  // Base: o raio entra pela parte de baixo da cúpula.
  if (Math.abs(dy) > 1e-12) {
    const tb = (c.y0 - oy) / dy;
    const bx = X + DX * tb, bz = Z + DZ * tb;
    if (tb > EPS && tb < tMax && bx * bx + bz * bz <= 1) {
      hit.t = tb;
      hit.nx = 0; hit.ny = -1; hit.nz = 0;
      hit.surface = surfaceId(c.group, 7, c.y0);
      hit.panel = 0;
      return true;
    }
  }
  return false;
}

// Dados do prisma calculados uma vez: contorno em arrays, caixa envolvente e comprimento acumulado
// do contorno (para os painéis correrem contínuos em volta das curvas).
interface PrismData {
  as: Float64Array;
  bs: Float64Array;
  cum: Float64Array;
  min: Vec3;
  max: Vec3;
}
const prismCache = new WeakMap<Prism, PrismData>();

function prismData(p: Prism): PrismData {
  let data = prismCache.get(p);
  if (data) return data;
  const n = p.points.length;
  const as = new Float64Array(n), bs = new Float64Array(n), cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    as[i] = p.points[i][0];
    bs[i] = p.points[i][1];
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    cum[i + 1] = cum[i] + Math.hypot(as[j] - as[i], bs[j] - bs[i]);
  }
  const aMin = Math.min(...as), aMax = Math.max(...as), bMin = Math.min(...bs), bMax = Math.max(...bs);
  data =
    p.axis === "x"
      ? { as, bs, cum, min: [p.from, bMin, aMin], max: [p.to, bMax, aMax] }
      : { as, bs, cum, min: [aMin, p.from, bMin], max: [aMax, p.to, bMax] };
  prismCache.set(p, data);
  return data;
}

/** O raio passa pela caixa antes de `tMax`? Teste barato antes de olhar o que tem dentro. */
function crossesBounds(
  min: Vec3, max: Vec3,
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  tMax: number,
) {
  const ix = 1 / (dx || 1e-30), iy = 1 / (dy || 1e-30), iz = 1 / (dz || 1e-30);
  let t1 = (min[0] - ox) * ix, t2 = (max[0] - ox) * ix;
  let near = t1 < t2 ? t1 : t2, far = t1 < t2 ? t2 : t1;
  t1 = (min[1] - oy) * iy; t2 = (max[1] - oy) * iy;
  near = Math.max(near, t1 < t2 ? t1 : t2); far = Math.min(far, t1 < t2 ? t2 : t1);
  t1 = (min[2] - oz) * iz; t2 = (max[2] - oz) * iz;
  near = Math.max(near, t1 < t2 ? t1 : t2); far = Math.min(far, t1 < t2 ? t2 : t1);
  return far >= near && far >= EPS && near < tMax;
}

/**
 * Distância em que o raio entra na caixa `b[k .. k+5]` (min x, y, z, max x, y, z), usando a direção
 * inversa já calculada. Negativa se o raio começa dentro; Infinity se não cruza antes de `tMax`.
 */
function enter(
  b: Float64Array, k: number,
  ox: number, oy: number, oz: number,
  ix: number, iy: number, iz: number,
  tMax: number,
) {
  let t1 = (b[k] - ox) * ix, t2 = (b[k + 3] - ox) * ix;
  let near = t1 < t2 ? t1 : t2, far = t1 < t2 ? t2 : t1;
  t1 = (b[k + 1] - oy) * iy; t2 = (b[k + 4] - oy) * iy;
  near = Math.max(near, t1 < t2 ? t1 : t2); far = Math.min(far, t1 < t2 ? t2 : t1);
  t1 = (b[k + 2] - oz) * iz; t2 = (b[k + 5] - oz) * iz;
  near = Math.max(near, t1 < t2 ? t1 : t2); far = Math.min(far, t1 < t2 ? t2 : t1);
  return far >= near && far >= EPS && near < tMax ? near : Infinity;
}

function insidePolygon(as: Float64Array, bs: Float64Array, a: number, b: number) {
  let inside = false;
  for (let i = 0, j = as.length - 1; i < as.length; j = i++) {
    if (bs[i] > b !== bs[j] > b && a < ((as[j] - as[i]) * (b - bs[i])) / (bs[j] - bs[i]) + as[i]) inside = !inside;
  }
  return inside;
}

function intersectPrism(
  p: Prism,
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  tMax: number,
  hit: Hit,
): boolean {
  const { as, bs, cum, min, max } = prismData(p);
  if (!crossesBounds(min, max, ox, oy, oz, dx, dy, dz, tMax)) return false;

  // Coordenadas do prisma: (a, b) no plano da seção, h ao longo da extrusão.
  const alongX = p.axis === "x";
  const oa = alongX ? oz : ox, ob = alongX ? oy : oz, oh = alongX ? ox : oy;
  const da = alongX ? dz : dx, db = alongX ? dy : dz, dh = alongX ? dx : dy;

  const n = as.length;
  let best = tMax;
  let face = -1; // 0 = lado, 1 = tampa do fim, 2 = tampa do começo
  let edge = 0, along = 0;

  // Lados: cada aresta do contorno vira uma parede ao longo da extrusão.
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ea = as[j] - as[i], eb = bs[j] - bs[i];
    const denom = da * eb - db * ea;
    if (Math.abs(denom) < 1e-12) continue;
    const wa = as[i] - oa, wb = bs[i] - ob;
    const t = (wa * eb - wb * ea) / denom;
    if (t <= EPS || t >= best) continue;
    const s = (wa * db - wb * da) / denom;
    if (s < 0 || s > 1) continue;
    const h = oh + dh * t;
    if (h < p.from || h > p.to) continue;
    best = t;
    face = 0;
    edge = i;
    along = s;
  }
  // Tampas nas duas pontas da extrusão.
  if (Math.abs(dh) > 1e-12) {
    for (let f = 1; f <= 2; f++) {
      const t = ((f === 1 ? p.to : p.from) - oh) / dh;
      if (t <= EPS || t >= best) continue;
      if (insidePolygon(as, bs, oa + da * t, ob + db * t)) {
        best = t;
        face = f;
      }
    }
  }
  if (face < 0) return false;

  hit.t = best;
  hit.panel = 0;
  if (face === 0) {
    const j = (edge + 1) % n;
    const curve = p.smooth?.[edge];
    let na = curve ? curve[0][0] + (curve[1][0] - curve[0][0]) * along : bs[j] - bs[edge];
    let nb = curve ? curve[0][1] + (curve[1][1] - curve[0][1]) * along : as[edge] - as[j];
    const l = Math.sqrt(na * na + nb * nb);
    na /= l;
    nb /= l;
    // A normal aponta para quem olha (o raio sempre entra pelo lado de fora).
    if (na * da + nb * db > 0) {
      na = -na;
      nb = -nb;
    }
    hit.nx = alongX ? 0 : na;
    hit.ny = alongX ? nb : 0;
    hit.nz = alongX ? na : nb;
    const panels = p.material.panels;
    if (panels) hit.panel = panelId(cum[edge] + along * (cum[edge + 1] - cum[edge]), oh + dh * best - p.from, panels);
    // Os lados contam como uma superfície só: as dobras do contorno aparecem pelo tom, sem linha.
    hit.surface = surfaceId(p.group, 6, 0);
  } else {
    const sign = face === 1 ? 1 : -1;
    hit.nx = alongX ? sign : 0;
    hit.ny = alongX ? 0 : sign;
    hit.nz = 0;
    hit.surface = surfaceId(p.group, 7, face === 1 ? p.to : p.from);
  }
  return true;
}

// Índice espacial (BVH): agrupa as peças em caixas dentro de caixas, para cada raio
// só testar as peças perto dele. Faz diferença em obras com muitas peças (colunas, brises).
interface BvhNode {
  min: Vec3;
  max: Vec3;
  /** Folha: peças order[start .. start + count]. Nó interno: count = 0 e dois filhos. */
  start: number;
  count: number;
  left: number;
  right: number;
}

const LEAF_SIZE = 4;

function primitiveBounds(p: Primitive): { min: Vec3; max: Vec3 } {
  if (p.kind === "box") return p;
  if (p.kind === "prism") return prismData(p);
  if (p.kind === "dome") {
    const [x, z] = p.center;
    return { min: [x - p.radius, p.y0, z - p.radius], max: [x + p.radius, p.y0 + p.height, z + p.radius] };
  }
  const [cx, cz] = p.center;
  return { min: [cx - p.radius, p.y0, cz - p.radius], max: [cx + p.radius, p.y1, cz + p.radius] };
}

function buildBvh(prims: Primitive[]) {
  const boxes = prims.map(primitiveBounds);
  const order = prims.map((_, i) => i);
  const nodes: BvhNode[] = [];

  const build = (start: number, end: number): number => {
    const min: Vec3 = [Infinity, Infinity, Infinity];
    const max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (let i = start; i < end; i++) {
      const b = boxes[order[i]];
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], b.min[a]);
        max[a] = Math.max(max[a], b.max[a]);
      }
    }
    const index = nodes.length;
    const node: BvhNode = { min, max, start, count: end - start, left: -1, right: -1 };
    nodes.push(node);
    if (end - start <= LEAF_SIZE) return index;

    // Divide pela mediana dos centros, no eixo mais comprido.
    const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    const axis = size[0] >= size[1] && size[0] >= size[2] ? 0 : size[1] >= size[2] ? 1 : 2;
    const center = (i: number) => boxes[i].min[axis] + boxes[i].max[axis];
    const sorted = order.slice(start, end).sort((i, j) => center(i) - center(j));
    order.splice(start, end - start, ...sorted);
    const mid = (start + end) >> 1;
    node.count = 0;
    node.left = build(start, mid);
    node.right = build(mid, end);
    return index;
  };
  build(0, prims.length);

  // Arrays planos: o laço de busca não cria nem lê objetos.
  const bounds = new Float64Array(nodes.length * 6);
  const left = new Int32Array(nodes.length), right = new Int32Array(nodes.length);
  const start = new Int32Array(nodes.length), count = new Int32Array(nodes.length);
  nodes.forEach((n, i) => {
    bounds.set([...n.min, ...n.max], i * 6);
    left[i] = n.left;
    right[i] = n.right;
    start[i] = n.start;
    count[i] = n.count;
  });
  return { bounds, left, right, start, count, order: Int32Array.from(order) };
}

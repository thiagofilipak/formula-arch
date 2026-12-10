import { Tone, type Frame } from "./engine";

// Transição entre quadros: cada caractere troca num momento sorteado, passando por ░ ▒ ▓.
const DITHER = "░▒▓";
const DITHER_CODES = Array.from(DITHER, (ch) => ch.charCodeAt(0));
const SPACE = 32;
const NEWLINE = 10;
/** Parte da transição que cada caractere passa no dither. */
const WINDOW = 0.2;
export const DISSOLVE_MS = 1100;

/** Atrasos sorteados para `count` caracteres: quando cada um começa a trocar (0 a 0,75). */
export function dissolveDelays(count: number) {
  const delays = new Float32Array(count);
  for (let i = 0; i < count; i++) delays[i] = Math.random() * (1 - WINDOW - 0.05);
  return delays;
}

/** Fase do caractere: -1 ainda no antigo, 3 já no novo, 0 a 2 = qual glifo de dither. */
function phase(delay: number, p: number) {
  if (p < delay) return -1;
  if (p < delay + WINDOW) return Math.min(DITHER.length - 1, Math.floor(((p - delay) / WINDOW) * DITHER.length));
  return DITHER.length;
}

/** Mistura dois quadros do mesmo tamanho no ponto `p` (0 a 1) da transição. */
export function dissolve(from: Frame, to: Frame, delays: Float32Array, p: number): Frame {
  const n = to.cols * to.rows;
  const codes = new Uint16Array(n);
  const tones = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const f = phase(delays[i], p);
    if (f < 0) {
      codes[i] = from.codes[i];
      tones[i] = from.tones[i];
    } else if (f === DITHER.length) {
      codes[i] = to.codes[i];
      tones[i] = to.tones[i];
    } else {
      codes[i] = DITHER_CODES[f];
      tones[i] = Tone.Ink;
    }
  }
  return { cols: to.cols, rows: to.rows, codes, tones };
}

/** Mesma transição, para uma linha de texto (ex.: a legenda da obra). */
export function dissolveText(from: string, to: string, delays: Float32Array, p: number) {
  const len = Math.max(from.length, to.length);
  let out = "";
  for (let i = 0; i < len; i++) {
    const a = from[i] ?? " ";
    const b = to[i] ?? " ";
    const f = phase(delays[i], p);
    out += f < 0 ? a : f === DITHER.length || (a === " " && b === " ") ? b : DITHER[f];
  }
  return out;
}

const utf16 = new TextDecoder("utf-16le");

/** Separa o quadro em três textos sobrepostos, um por tom (o resto vira espaço). */
export function toLayers(frame: Frame): [string, string, string] {
  const { cols, rows, codes, tones } = frame;
  const width = cols + 1; // + quebra de linha
  const layers = [0, 1, 2].map(() => new Uint16Array(width * rows).fill(SPACE));
  for (let j = 0; j < rows; j++) {
    for (let t = 0; t < 3; t++) layers[t][j * width + cols] = NEWLINE;
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      layers[tones[k]][j * width + i] = codes[k];
    }
  }
  return layers.map((layer) => utf16.decode(layer)) as [string, string, string];
}

// Exportador de figuras: desenha, num canvas, as obras ASCII da home (mesmo motor e mesma fonte do site),
// textos em Geist Pixel/Mono e a faixa pontilhada, para o e-mail de login e para o kit de slides.
import { WORKS } from "../../src/lib/ascii";
import { Tone, createRenderer } from "../../src/lib/ascii3d/engine";

/** Mesmas cores do site (variáveis --site-* em src/styles.css). */
export const TEMAS = {
  claro: { papel: "#f3f2ee", tinta: "#0d0d0d", suave: "#7a7a74", fraco: "#d9d8d2" },
  escuro: { papel: "#0d0d0d", tinta: "#f3f2ee", suave: "#8a8a84", fraco: "#282826" },
} as const;
type Tema = keyof typeof TEMAS;

const LINE_HEIGHT = 1.15; // igual ao CSS de .home-scene pre
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

async function fontes() {
  await Promise.all([document.fonts.load('10px "Geist Mono"'), document.fonts.load('10px "Geist Pixel"')]);
  await document.fonts.ready;
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  return { c, ctx };
}

export interface OpcoesObra {
  obra: string;
  w: number;
  h: number;
  /** Corpo da fonte em pixels do arquivo final (no site é 5px em tela 1x). */
  fs: number;
  azimute?: number;
  elevacao?: number;
  /** Zoom da cena (o da home é o de cada obra, 1,2 a 1,8). Abaixo de 1 a obra aparece inteira, com ar em volta. */
  zoom?: number;
  tema?: Tema;
  borda?: number;
  transparente?: boolean;
}

/** Uma obra da home, num quadro de caracteres, desenhada como imagem. */
async function obra(o: OpcoesObra): Promise<string> {
  await fontes();
  const work = WORKS.find((w) => w.id === o.obra);
  if (!work) throw new Error("obra desconhecida: " + o.obra);
  const cor = TEMAS[o.tema ?? "claro"];
  const { c, ctx } = canvas(o.w, o.h);
  ctx.font = `400 ${o.fs}px "Geist Mono"`;
  const cellW = ctx.measureText("0").width;
  const cellH = o.fs * LINE_HEIGHT;
  const cols = Math.max(1, Math.floor(o.w / cellW));
  const rows = Math.max(1, Math.floor(o.h / cellH));
  const view = { azimuth: o.azimute ?? 0.6, elevation: o.elevacao ?? work.scene.elevation ?? 0.14 };
  const cena = o.zoom === undefined ? work.scene : { ...work.scene, zoom: o.zoom };
  const frame = createRenderer(cena)(view, cols, rows, cellW, cellH);

  if (!o.transparente) {
    ctx.fillStyle = cor.papel;
    ctx.fillRect(0, 0, o.w, o.h);
  }
  ctx.font = `400 ${o.fs}px "Geist Mono"`;
  ctx.textBaseline = "middle";
  const ox = (o.w - cols * cellW) / 2;
  const oy = (o.h - rows * cellH) / 2;
  const tom = [cor.tinta, cor.suave, cor.fraco];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      const code = frame.codes[k];
      if (code === 32) continue;
      const t = frame.tones[k];
      if (o.transparente && t === Tone.Faint) continue; // sem o pontilhado do fundo
      ctx.fillStyle = tom[t];
      ctx.fillText(String.fromCharCode(code), ox + i * cellW, oy + j * cellH + cellH / 2);
    }
  }
  if (o.borda) {
    ctx.strokeStyle = cor.tinta;
    ctx.lineWidth = o.borda;
    ctx.strokeRect(o.borda / 2, o.borda / 2, o.w - o.borda, o.h - o.borda);
  }
  return c.toDataURL("image/png");
}

export interface OpcoesTexto {
  texto: string;
  fonte: "pixel" | "mono";
  fs: number;
  tema?: Tema;
  /** Cor do texto; padrão: a tinta do tema. */
  cor?: string;
  /** Fundo do tema (padrão) ou transparente. */
  transparente?: boolean;
  quadrado?: boolean;
  pad?: number;
}

/** Um texto na fonte do site (título em Geist Pixel, texto em Geist Mono), com ou sem o quadradinho da marca. */
async function texto(o: OpcoesTexto): Promise<string> {
  await fontes();
  const cor = TEMAS[o.tema ?? "claro"];
  const familia = o.fonte === "pixel" ? '"Geist Pixel"' : '"Geist Mono"';
  const fonte = `400 ${o.fs}px ${familia}`;
  const medida = canvas(10, 10).ctx;
  medida.font = fonte;
  const largura = Math.ceil(medida.measureText(o.texto).width);
  const pad = o.pad ?? Math.round(o.fs * 0.2);
  const lado = o.quadrado ? Math.round(o.fs * 0.55) : 0;
  const gap = o.quadrado ? Math.round(o.fs * 0.4) : 0;
  const w = pad * 2 + lado + gap + largura;
  const h = Math.ceil(o.fs * 1.15) + pad * 2;
  const { c, ctx } = canvas(w, h);
  if (!o.transparente) {
    ctx.fillStyle = cor.papel;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.fillStyle = o.cor ?? cor.tinta;
  if (o.quadrado) ctx.fillRect(pad, Math.round((h - lado) / 2), lado, lado);
  ctx.font = fonte;
  ctx.textBaseline = "middle";
  ctx.fillText(o.texto, pad + lado + gap, h / 2 + o.fs * 0.04);
  return c.toDataURL("image/png");
}

export interface OpcoesDither {
  w: number;
  h: number;
  /** Tamanho do "pixel" do dither no arquivo final. */
  pixel: number;
  tema?: Tema;
  /** true: da tinta (em cima) ao papel (embaixo). */
  invertido?: boolean;
}

/** A faixa de dither ordenado do site (papel em cima, tinta embaixo), como imagem. */
async function dither(o: OpcoesDither): Promise<string> {
  const cor = TEMAS[o.tema ?? "claro"];
  const w = Math.max(1, Math.round(o.w / o.pixel));
  const h = Math.max(1, Math.round(o.h / o.pixel));
  const small = canvas(w, h);
  small.ctx.fillStyle = o.invertido ? cor.papel : cor.papel;
  small.ctx.fillRect(0, 0, w, h);
  small.ctx.fillStyle = cor.tinta;
  for (let y = 0; y < h; y++) {
    const nivel = h === 1 ? 1 : y / (h - 1);
    for (let x = 0; x < w; x++) {
      const liga = nivel > BAYER[(y % 4) * 4 + (x % 4)];
      if (o.invertido ? !liga : liga) small.ctx.fillRect(x, y, 1, 1);
    }
  }
  const { c, ctx } = canvas(w * o.pixel, h * o.pixel);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small.c, 0, 0, w * o.pixel, h * o.pixel);
  return c.toDataURL("image/png");
}

Object.assign(window, { figObra: obra, figTexto: texto, figDither: dither, figObras: WORKS.map((w) => w.id) });

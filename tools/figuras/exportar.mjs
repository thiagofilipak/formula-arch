// Gera as imagens do e-mail de login (public/email) e o kit de figuras para slides (public/figuras).
// Uso: com o servidor de desenvolvimento no ar (npm run dev), rode
//   npm i --no-save playwright-core && CHROMIUM_PATH=/caminho/do/chromium node tools/figuras/exportar.mjs
// (sem CHROMIUM_PATH, usa o Chromium que o Playwright instalou). Detalhes em tools/figuras/LEIAME.md.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const URL_FERRAMENTA = process.env.FERRAMENTA_URL ?? "http://localhost:5173/tools/figuras/";
const { chromium } = await import(process.env.PLAYWRIGHT_CORE ?? "playwright-core");

/** Ângulo (em radianos) em que cada obra fica melhor numa imagem parada. */
const OBRAS = { masp: 0.6, "villa-savoye": 1.5, partenon: 1.5, copan: 0.6, reichstag: 0.6 };
const TEMAS = ["claro", "escuro"];

const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true });
const pagina = await navegador.newPage({ viewport: { width: 1200, height: 900 } });
pagina.on("pageerror", (e) => console.error("erro na página:", e.message));
await pagina.goto(URL_FERRAMENTA, { waitUntil: "networkidle" });
await pagina.waitForFunction(() => window.figObra);

const gravados = [];
function gravar(destino, dataUrl) {
  const arquivo = path.join(raiz, destino);
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, Buffer.from(dataUrl.split(",")[1], "base64"));
  gravados.push([destino, fs.statSync(arquivo).size]);
}
const obra = (o) => pagina.evaluate((o) => window.figObra(o), o);
const texto = (o) => pagina.evaluate((o) => window.figTexto(o), o);
const dither = (o) => pagina.evaluate((o) => window.figDither(o), o);

for (const tema of TEMAS) {
  // E-mail: largura 544 px na tela, gravada em 2x (1088) para telas de alta densidade.
  gravar(`public/email/hero-${tema}.png`, await obra({ obra: "masp", w: 1088, h: 460, fs: 8, azimute: OBRAS.masp, tema, borda: 2 }));
  gravar(`public/email/titulo-${tema}.png`, await texto({ texto: "seu código", fonte: "pixel", fs: 96, tema, pad: 8 }));
  gravar(`public/email/faixa-${tema}.png`, await dither({ w: 1200, h: 64, pixel: 8, tema }));

  // Kit de slides: 16:9, 2400x1350, na densidade da home.
  // "recorte" é o enquadramento da home (apertado, as pontas saem do quadro); "inteira" mostra a obra toda, com ar em volta.
  for (const [id, azimute] of Object.entries(OBRAS)) {
    for (const [enquadramento, zoom] of [["recorte", undefined], ["inteira", 0.9]]) {
      // Sem fundo, para pôr sobre qualquer cor ou foto: "tinta" para fundos claros, "papel" para fundos escuros.
      const nome = tema === "claro" ? "tinta" : "papel";
      gravar(`public/figuras/${id}-${enquadramento}-${nome}.png`, await obra({ obra: id, w: 2400, h: 1350, fs: 12, azimute, zoom, tema, transparente: true }));
    }
  }
  gravar(`public/figuras/faixa-${tema}.png`, await dither({ w: 2400, h: 96, pixel: 8, tema }));
}
// Marca (quadradinho + nome) e títulos do site, sem fundo.
for (const [nome, tema] of [["tinta", "claro"], ["papel", "escuro"]]) {
  gravar(`public/figuras/marca-${nome}.png`, await texto({ texto: "arquiztetura", fonte: "mono", fs: 64, tema, transparente: true, quadrado: true, pad: 8 }));
  gravar(`public/figuras/titulo-arquiztetura-${nome}.png`, await texto({ texto: "arquiztetura", fonte: "pixel", fs: 220, tema, transparente: true, pad: 12 }));
}
await navegador.close();
for (const [d, t] of gravados) console.log(String(Math.round(t / 1024)).padStart(5), "KB ", d);
console.log("total:", Math.round(gravados.reduce((s, [, t]) => s + t, 0) / 1024), "KB em", gravados.length, "arquivos");

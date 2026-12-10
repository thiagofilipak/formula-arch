import { useEffect, useRef } from "react";
import { createRenderer, type Frame, type View } from "../lib/ascii3d/engine";
import { DISSOLVE_MS, dissolve, dissolveDelays, toLayers } from "../lib/ascii3d/frame";
import type { AsciiWork } from "../lib/ascii";

const TURN_SPEED = 0.25; // radianos por segundo
/**
 * Cadência: 60 quadros/s; cai para 30 se desenhar um quadro custa caro demais para caber nos
 * 16,7 ms (sobrando tempo para o navegador pintar), e volta quando o custo baixa.
 */
const FRAME_MS = { fast: 1000 / 60, slow: 1000 / 30 };
const COST_MS = { slowDown: 14, speedUp: 12 };
/** Folga na cadência: sem ela, variações de 1 ms fazem pular um quadro e a média despenca. */
const FRAME_SLACK_MS = 4;
/** Altura do olhar, em radianos: começa quase na rua e pode orbitar até quase a vista de cima. */
const ELEVATION = { initial: 0.14, min: 0.02, max: 1.45 };

type Source = (view: View, cols: number, rows: number, cellW: number, cellH: number) => Frame;

interface Stage {
  source: Source | null;
  view: View;
  dirty: boolean;
  /** Último quadro na tela: é dele que parte a próxima transição. */
  shown: Frame | null;
  transition: { from: Frame; start: number; delays: Float32Array } | null;
}

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Quadro onde as obras aparecem em 3D, em ASCII. Giram sozinhas e podem ser arrastadas; a troca de obra dissolve o quadro todo. */
export default function AsciiStage({ work, className }: { work: AsciiWork; className?: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  // Um <pre> por tom, sobrepostos: tinta, cinza e fundo.
  const inkRef = useRef<HTMLPreElement>(null);
  const softRef = useRef<HTMLPreElement>(null);
  const faintRef = useRef<HTMLPreElement>(null);
  const stage = useRef<Stage>({
    source: null,
    view: { azimuth: 0.6, elevation: ELEVATION.initial },
    dirty: true,
    shown: null,
    transition: null,
  });

  // Troca de obra: a nova entra dissolvendo o que estava na tela.
  useEffect(() => {
    const st = stage.current;
    st.source = createRenderer(work.scene);
    st.view.elevation = work.scene.elevation ?? ELEVATION.initial;
    if (st.shown && !reduceMotion()) {
      st.transition = {
        from: st.shown,
        start: performance.now(),
        delays: dissolveDelays(st.shown.cols * st.shown.rows),
      };
    }
    st.dirty = true;
  }, [work]);

  useEffect(() => {
    const box = boxRef.current, ink = inkRef.current, soft = softRef.current, faint = faintRef.current;
    if (!box || !ink || !soft || !faint) return;
    const st = stage.current;
    const view = st.view;
    let cols = 0, rows = 0, cellW = 1, cellH = 1;
    let disposed = false;

    // Tamanho de um caractere, medido na própria fonte do quadro.
    const measure = () => {
      if (disposed) return;
      const probe = document.createElement("span");
      probe.textContent = "0".repeat(100);
      const lines = document.createElement("div");
      lines.textContent = "0\n".repeat(9) + "0";
      ink.replaceChildren(probe, lines);
      cellW = probe.getBoundingClientRect().width / 100;
      cellH = lines.getBoundingClientRect().height / 10;
      cols = Math.max(1, Math.floor(box.clientWidth / cellW));
      rows = Math.max(1, Math.floor(box.clientHeight / cellH));
      ink.replaceChildren();
      st.dirty = true;
    };
    measure();
    document.fonts.ready.then(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(box);

    // Arrastar orbita a obra: na horizontal gira em volta, na vertical sobe ou desce o olhar.
    let drag: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY };
      box.setPointerCapture(e.pointerId);
      box.classList.add("dragging");
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      view.azimuth -= (e.clientX - drag.x) * 0.01;
      view.elevation = Math.min(
        ELEVATION.max,
        Math.max(ELEVATION.min, view.elevation + (e.clientY - drag.y) * 0.008),
      );
      drag = { x: e.clientX, y: e.clientY };
      st.dirty = true;
    };
    const up = () => {
      drag = null;
      box.classList.remove("dragging");
    };
    box.addEventListener("pointerdown", down);
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerup", up);
    box.addEventListener("pointercancel", up);

    const still = reduceMotion();
    let frame = 0;
    let last = performance.now();
    let lastDraw = 0;
    let frameMs = FRAME_MS.fast;
    let cost = 0; // média móvel do custo de desenhar um quadro, em ms
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      if (!drag && !still) {
        view.azimuth += TURN_SPEED * dt;
        st.dirty = true;
      }
      if (st.transition) st.dirty = true;

      if (st.dirty && st.source && now - lastDraw >= frameMs - FRAME_SLACK_MS) {
        const start = performance.now();
        let out = st.source(view, cols, rows, cellW, cellH);
        const tr = st.transition;
        if (tr) {
          const p = (now - tr.start) / DISSOLVE_MS;
          // Se o quadro mudou de tamanho no meio, a transição acaba ali.
          if (p >= 1 || tr.from.cols !== cols || tr.from.rows !== rows) st.transition = null;
          else out = dissolve(tr.from, out, tr.delays, p);
        }
        st.shown = out;
        const [inkText, softText, faintText] = toLayers(out);
        ink.textContent = inkText;
        soft.textContent = softText;
        faint.textContent = faintText;
        lastDraw = now;
        st.dirty = false;
        // A transição custa mais por pouco tempo: não entra na média, para não derrubar a cadência.
        if (!st.transition) {
          cost = cost * 0.9 + (performance.now() - start) * 0.1;
          if (cost > COST_MS.slowDown) frameMs = FRAME_MS.slow;
          else if (cost < COST_MS.speedUp) frameMs = FRAME_MS.fast;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      box.removeEventListener("pointerdown", down);
      box.removeEventListener("pointermove", move);
      box.removeEventListener("pointerup", up);
      box.removeEventListener("pointercancel", up);
    };
  }, []);

  return (
    <div ref={boxRef} className={className} aria-hidden="true">
      <pre ref={faintRef} className="faint" />
      <pre ref={softRef} className="soft" />
      <pre ref={inkRef} />
      <span className="scene-hint">&lt; arraste &gt;</span>
    </div>
  );
}

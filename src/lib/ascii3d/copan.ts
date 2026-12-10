import type { Material, Scene } from "./engine";
import { column, curvedWall, type Point } from "./shapes";

// Edifício Copan (Oscar Niemeyer, 1966), em metros. Eixo x no comprimento, z na profundidade, y para cima.
// Uma lâmina sinuosa em "S" com brises horizontais contínuos em todos os andares, sobre um
// embasamento comercial (a galeria). Medidas aproximadas: o objetivo é a silhueta e as faixas.

const FLOOR = 2.9;
// Fachada: em cada andar, o brise (faixa clara, em tinta) e o recuo das janelas (em cinza).
const FACADE: Material = { albedo: 0.45, soft: true, bands: [FLOOR, 0.4, 0.95] };
const ROOF: Material = { albedo: 0.6 };
const PODIUM: Material = { albedo: 0.85 };
// Vitrines da galeria no térreo.
const GALLERY: Material = { albedo: 0.5, soft: true, panels: [3, 100] };
const GROUND: Material = { albedo: 1, shadowOnly: true, soft: true };

const Group = { Ground: 0, Slab: 1, Podium: 2, Gallery: 3 };

const HALF_LENGTH = 58;
const WAVE = 11; // quanto o "S" avança e recua
const GALLERY_TOP = 4.5;
const PODIUM_TOP = 9;
const TOP = PODIUM_TOP + 35 * FLOOR;

// Eixo da lâmina: uma onda inteira de seno, o "S" em planta.
const STEPS = 60;
const spine: Point[] = Array.from({ length: STEPS + 1 }, (_, i) => {
  const x = -HALF_LENGTH + (2 * HALF_LENGTH * i) / STEPS;
  return [x, WAVE * Math.sin((Math.PI * x) / HALF_LENGTH)];
});

export const copan: Scene = {
  // Olhar de cima (~20°): as linhas de brise ondulam com o "S" e a cobertura mostra a planta sinuosa.
  zoom: 1.8,
  elevation: 0.35,
  // Mira o terço de cima, com folga acima do topo.
  focus: 84,
  primitives: [
    column([0, 0], 260, -1, 0, GROUND, Group.Ground),
    // Lâmina, embasamento e galeria seguem o mesmo "S", em trechos com a luz contínua pela curva.
    ...curvedWall(spine, 24, 0, GALLERY_TOP, GALLERY, Group.Gallery),
    ...curvedWall(spine, 26, GALLERY_TOP, PODIUM_TOP, PODIUM, Group.Podium),
    ...curvedWall(spine, 18, PODIUM_TOP, TOP, FACADE, Group.Slab),
    // Laje de cobertura um pouco mais escura que o brise, para a borda do topo se destacar.
    ...curvedWall(spine, 17.6, TOP, TOP + 0.3, ROOF, Group.Slab),
  ],
};

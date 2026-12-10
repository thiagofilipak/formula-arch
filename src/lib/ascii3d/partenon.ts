import type { Material, Scene } from "./engine";
import { box, column, prism, type Point } from "./shapes";

// Partenon (Ictino e Calícrates, 447–432 a.C.), em metros. Eixo x no comprimento, z na largura, y para cima.
// Templo dórico períptero, 8 × 17 colunas, sobre três degraus. Entablamento com arquitrave,
// friso de tríglifos e métopas e cornija; frontão nas duas pontas e telhado de duas águas.
// A cela e as colunas internas ficam em cinza, vistas entre as colunas.
// Medidas aproximadas e o templo inteiro, sem as ruínas: o objetivo é a silhueta.

const MARBLE: Material = { albedo: 0.9 };
// Coluna dórica: caneluras em volta do fuste. A obra real tem 20; com 12 elas continuam
// legíveis na grade do celular, em vez de virar uma massa de "|".
const RADIUS = 0.85;
const FLUTES = 12;
const SHAFT: Material = { albedo: 0.9, panels: [(2 * Math.PI * RADIUS) / FLUTES, 100] };
// Friso: uma divisão a cada tríglifo ou métopa.
const FRIEZE: Material = { albedo: 0.85, panels: [2.1, 100] };
// Telhado só em tom e mais escuro: as linhas das telhas viravam hachura, e o tom claro
// competia com a colunata, que é o que identifica o templo.
const ROOF: Material = { albedo: 0.55 };
const TYMPANUM: Material = { albedo: 0.7, soft: true };
const CELLA: Material = { albedo: 0.7, soft: true };
const CELLA_COLUMN: Material = { albedo: 0.7, soft: true, panels: [(2 * Math.PI * 0.75) / FLUTES, 100] };
const GROUND: Material = { albedo: 1, shadowOnly: true, soft: true };

const Group = { Ground: 0, Steps: 1, Shaft: 2, Capital: 3, Entablature: 4, Frieze: 5, Roof: 6, Tympanum: 7, Cella: 8 };

const STEP = 0.53;
const STYLOBATE = 3 * STEP;
const SHAFT_TOP = 11.2;
const ECHINUS_TOP = 11.55;
const ABACUS_TOP = 11.9;
const ARCHITRAVE_TOP = 13.25;
const FRIEZE_TOP = 14.6;
const CORNICE_TOP = 15.2;
const RIDGE = 18.6;

// Centros das colunas: 8 nas pontas (x = ±33,6), 17 nas laterais (z = ±14,1).
const END_X = 33.6;
const SIDE_Z = 14.1;
const peristyle: Point[] = [];
for (let k = 0; k < 17; k++) {
  const x = -END_X + (k * 2 * END_X) / 16;
  peristyle.push([x, -SIDE_Z], [x, SIDE_Z]);
}
for (let k = 1; k < 7; k++) {
  const z = -SIDE_Z + (k * 2 * SIDE_Z) / 7;
  peristyle.push([-END_X, z], [END_X, z]);
}

// Pórticos internos da cela: 6 colunas em cada ponta.
const porch: Point[] = [];
for (let k = 0; k < 6; k++) {
  const z = -8.4 + (k * 16.8) / 5;
  porch.push([-25.9, z], [25.9, z]);
}

// Entablamento: borda externa alinhada ao ábaco das colunas.
const EX = END_X + 1.05;
const EZ = SIDE_Z + 1.05;
// Cornija avança 40 cm; o telhado e o frontão nascem dela.
const CX = EX + 0.4;
const CZ = EZ + 0.4;

// Seção do telhado (z, y): um "V" invertido com espessura; o tímpano fica recuado embaixo dele.
const roofSection: Point[] = [
  [-CZ, CORNICE_TOP],
  [0, RIDGE],
  [CZ, CORNICE_TOP],
  [CZ - 1, CORNICE_TOP],
  [0, RIDGE - 0.65],
  [-(CZ - 1), CORNICE_TOP],
];
const tympanum: Point[] = [
  [-(CZ - 1), CORNICE_TOP],
  [CZ - 1, CORNICE_TOP],
  [0, RIDGE - 0.65],
];

// A câmera mira a colunata (não o meio da altura total), para o telhado não tomar o quadro.
export const partenon: Scene = {
  zoom: 1.2,
  elevation: 0.12,
  focus: 7.5,
  primitives: [
    column([0, 0], 90, -1, 0, GROUND, Group.Ground),

    // Crepidoma: três degraus, cada um 70 cm mais estreito que o de baixo.
    ...[0, 1, 2].map((k) => {
      const out = (2 - k) * 0.7;
      return box(
        [-(EX + 0.1 + out), k * STEP, -(EZ + 0.1 + out)],
        [EX + 0.1 + out, (k + 1) * STEP, EZ + 0.1 + out],
        MARBLE,
        Group.Steps,
      );
    }),

    // Colunas: fuste com caneluras, equino e ábaco.
    ...peristyle.flatMap(([x, z]) => [
      column([x, z], RADIUS, STYLOBATE, SHAFT_TOP, SHAFT, Group.Shaft),
      column([x, z], 1.05, SHAFT_TOP, ECHINUS_TOP, MARBLE, Group.Capital),
      box([x - 1.05, ECHINUS_TOP, z - 1.05], [x + 1.05, ABACUS_TOP, z + 1.05], MARBLE, Group.Capital),
    ]),

    // Cela e pórticos internos, em cinza atrás das colunas.
    box([-23.4, STYLOBATE, -9.85], [23.4, ABACUS_TOP, 9.85], CELLA, Group.Cella),
    ...porch.map((p) => column(p, 0.75, STYLOBATE, ABACUS_TOP, CELLA_COLUMN, Group.Cella)),

    // Entablamento: arquitrave lisa, friso de tríglifos, cornija saliente.
    box([-EX, ABACUS_TOP, -EZ], [EX, ARCHITRAVE_TOP, EZ], MARBLE, Group.Entablature),
    box([-EX, ARCHITRAVE_TOP, -EZ], [EX, FRIEZE_TOP, EZ], FRIEZE, Group.Frieze),
    box([-CX, FRIEZE_TOP, -CZ], [CX, CORNICE_TOP, CZ], MARBLE, Group.Entablature),

    // Telhado de duas águas ao longo do templo; o tímpano dos frontões recua 75 cm.
    prism(roofSection, -CX, CX, ROOF, Group.Roof, "x"),
    prism(tympanum, -(CX - 0.75), CX - 0.75, TYMPANUM, Group.Tympanum, "x"),
  ],
};

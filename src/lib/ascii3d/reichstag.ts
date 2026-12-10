import type { Material, Scene } from "./engine";
import { box, column, dome, prism, type Point } from "./shapes";

// Parlamento alemão, o Reichstag (Paul Wallot, 1894; reforma de Norman Foster, 1999), em metros.
// Eixo z no comprimento, x na largura, y para cima. Bloco neorrenascentista com quatro torres de canto
// e o pórtico de seis colunas na fachada principal (x positivo); no meio da cobertura, a cúpula de
// vidro do Foster, com as nervuras e os anéis de aço. Medidas aproximadas: o objetivo é a silhueta.

const STONE: Material = { albedo: 0.85 };
// Embasamento rusticado: juntas horizontais a cada 1,2 m.
const RUSTICATED: Material = { albedo: 0.6, bands: [1.2, 0.75, 0.85] };
// Corpo da fachada: uma divisão por vão, entre as pilastras.
const FACADE: Material = { albedo: 0.85, panels: [4.6, 100] };
const SHAFT: Material = { albedo: 0.9, panels: [(2 * Math.PI * 1.1) / 12, 100] };
const TYMPANUM: Material = { albedo: 0.7, soft: true };
// Cúpula: 24 nervuras em volta e 17 anéis subindo.
const DOME_RADIUS = 20;
const GLASS: Material = { albedo: 0.7, soft: true, panels: [(2 * Math.PI * DOME_RADIUS) / 24, (Math.PI * DOME_RADIUS) / 2 / 17] };
// Cobertura escura: é uma área enorme e plana, e não deve competir com a cúpula e o pórtico.
const ROOF: Material = { albedo: 0.28 };
const GROUND: Material = { albedo: 1, shadowOnly: true, soft: true };

const Group = { Ground: 0, Block: 1, Base: 2, Facade: 3, Tower: 4, Portico: 5, Shaft: 6, Tympanum: 7, Dome: 8, Roof: 9 };

const HALF_X = 47;
const HALF_Z = 68.5;
const BASE_TOP = 8;
const CORNICE = 25;
const ROOF_Y = 28;
const TOWER = 18;
const TOWER_TOP = 36;

// Pórtico na fachada x+: escadaria, seis colunas, entablamento e frontão.
const PORTICO_X = 55.5;
const PORTICO_HALF_Z = 15.5;
const COLUMN_X = 53;
const COLUMN_BASE = 6;
const COLUMN_TOP = 23;
const ENTABLATURE_TOP = 27.5;
const PEDIMENT_TOP = 34;
const columns: Point[] = Array.from({ length: 6 }, (_, k) => [COLUMN_X, -12.5 + k * 5]);
const pediment: Point[] = [
  [-PORTICO_HALF_Z, ENTABLATURE_TOP],
  [PORTICO_HALF_Z, ENTABLATURE_TOP],
  [0, PEDIMENT_TOP],
];

const corners: [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

export const reichstag: Scene = {
  zoom: 1.6,
  elevation: 0.14,
  // Mira a altura da cobertura: a cúpula e o pórtico entram juntos no quadro.
  focus: 30,
  primitives: [
    column([0, 0], 200, -1, 0, GROUND, Group.Ground),

    // Bloco: embasamento rusticado, corpo com pilastras, cornija saliente e cobertura.
    box([-HALF_X - 0.4, 0, -HALF_Z - 0.4], [HALF_X + 0.4, BASE_TOP, HALF_Z + 0.4], RUSTICATED, Group.Base),
    box([-HALF_X, BASE_TOP, -HALF_Z], [HALF_X, CORNICE, HALF_Z], FACADE, Group.Facade),
    box([-HALF_X - 0.6, CORNICE, -HALF_Z - 0.6], [HALF_X + 0.6, ROOF_Y - 1.5, HALF_Z + 0.6], STONE, Group.Block),
    box([-HALF_X, ROOF_Y - 1.5, -HALF_Z], [HALF_X, ROOF_Y, HALF_Z], STONE, Group.Block),
    box([-HALF_X + 1, ROOF_Y, -HALF_Z + 1], [HALF_X - 1, ROOF_Y + 0.05, HALF_Z - 1], ROOF, Group.Roof),

    // Torres de canto, um pouco salientes e mais altas que o bloco.
    ...corners.map(([sx, sz]) =>
      box(
        [sx < 0 ? -HALF_X - 0.8 : HALF_X - TOWER, 0, sz < 0 ? -HALF_Z - 0.8 : HALF_Z - TOWER],
        [sx < 0 ? -HALF_X + TOWER : HALF_X + 0.8, TOWER_TOP, sz < 0 ? -HALF_Z + TOWER : HALF_Z + 0.8],
        STONE,
        Group.Tower,
      ),
    ),

    // Pórtico: três degraus largos até o piso das colunas.
    ...[0, 1, 2].map((k) =>
      box([HALF_X, k * 2, -PORTICO_HALF_Z - 3 + k], [PORTICO_X + 3 - k * 1.5, (k + 1) * 2, PORTICO_HALF_Z + 3 - k], STONE, Group.Portico),
    ),
    ...columns.flatMap(([x, z]) => [
      column([x, z], 1.1, COLUMN_BASE, COLUMN_TOP, SHAFT, Group.Shaft),
      box([x - 1.4, COLUMN_TOP, z - 1.4], [x + 1.4, COLUMN_TOP + 0.6, z + 1.4], STONE, Group.Portico),
    ]),
    box([HALF_X, COLUMN_TOP + 0.6, -PORTICO_HALF_Z], [PORTICO_X, ENTABLATURE_TOP, PORTICO_HALF_Z], STONE, Group.Portico),
    prism(pediment, HALF_X, PORTICO_X, STONE, Group.Portico, "x"),
    prism(
      [
        [-PORTICO_HALF_Z + 1.2, ENTABLATURE_TOP + 0.4],
        [PORTICO_HALF_Z - 1.2, ENTABLATURE_TOP + 0.4],
        [0, PEDIMENT_TOP - 0.9],
      ],
      HALF_X,
      // Quase rente à frente do frontão: aparece como o triângulo do tímpano dentro da moldura de pedra.
      PORTICO_X + 0.05,
      TYMPANUM,
      Group.Tympanum,
      "x",
    ),

    // Cúpula do Foster sobre um tambor baixo.
    column([0, 0], DOME_RADIUS + 1.5, ROOF_Y, ROOF_Y + 2, STONE, Group.Dome),
    dome([0, 0], ROOF_Y + 2, DOME_RADIUS, 23.5, GLASS, Group.Dome),
  ],
};

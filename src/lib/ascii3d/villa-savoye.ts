import type { Material, Scene } from "./engine";
import { arc, box, column, path, prism, wallSegments, type Point } from "./shapes";

// Villa Savoye (Le Corbusier, 1931), em metros. Eixo x na largura, z na profundidade, y para cima.
// Os cinco pontos da nova arquitetura: pilotis, planta livre, fachada livre, janela em fita e
// terraço-jardim. A caixa branca flutua sobre pilotis; o térreo recuado é de vidro e faz um "U"
// no raio de giro do carro; na cobertura, as paredes curvas do solário.
// Medidas aproximadas: o objetivo é a silhueta, não a planta exata.

const WHITE: Material = { albedo: 0.92 };
// Piso do terraço-jardim: mais escuro, para a cobertura não competir com as fachadas brancas.
const TERRACE: Material = { albedo: 0.5 };
// Janela em fita: caixilhos a cada 1,5 m, sem divisão na altura.
const RIBBON: Material = { albedo: 0.6, panels: [1.5, 9], soft: true };
const GROUND_GLASS: Material = { albedo: 0.6, panels: [1.4, 9], soft: true };
const GROUND: Material = { albedo: 1, shadowOnly: true, soft: true };

const Group = { Ground: 0, Box: 1, Ribbon: 2, Pilotis: 3, GroundFloor: 4, Roof: 5 };

// Caixa do pavimento superior.
const HALF_X = 9.75;
const HALF_Z = 10.75;
const SLAB = 3.5; // altura dos pilotis
const SILL = 4.75; // peitoril da janela em fita
const HEAD = 5.85; // topo da janela em fita
const ROOF = 6.9;
const PARAPET = 9.5; // topo das paredes do solário
const PIER = 0.8; // canto cheio onde a janela em fita para

// Pilotis na malha de 4,75 m. Nas fachadas de z, a caixa avança 1,25 m em balanço.
const GRID = [-9.5, -4.75, 0, 4.75, 9.5];
const pilotis: Point[] = GRID.flatMap((x) =>
  GRID.filter((z) => Math.abs(x) === 9.5 || Math.abs(z) === 9.5).map((z): Point => [x, z]),
);

// Térreo em "U": a curva acompanha o giro do carro na frente (z negativo).
const groundFloor = path(arc([0, -4], 6, 0, -Math.PI, 16), [[-6, 9.5], [6, 9.5]]);

// Solário: uma parede em "S" e uma em "C" sobre a cobertura.
const sWall = wallSegments(
  path(
    [[-7, 3]],
    arc([-4, -3], 3, Math.PI, 1.5 * Math.PI, 8),
    arc([-1, -8.5], 2.5, Math.PI / 2, Math.PI / 4, 4),
    [[3.5, -9.4]],
  ),
  0.25,
);
const cWall = wallSegments(arc([5, 2], 2.2, -Math.PI / 2, Math.PI / 2, 10), 0.25);

const corners: [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

// Bem de perto, olhar baixo: o quadro fica na janela em fita e nos pilotis; pontas e solário saem.
export const villaSavoye: Scene = {
  zoom: 1.2,
  elevation: 0.12,
  primitives: [
    // Chão: só a sombra aparece.
    column([0, 0], 60, -1, 0, GROUND, Group.Ground),

    ...pilotis.map((p) => column(p, 0.18, 0, SLAB, WHITE, Group.Pilotis)),
    prism(groundFloor, 0, SLAB - 0.05, GROUND_GLASS, Group.GroundFloor),

    // Caixa branca: faixa de baixo, janela em fita recuada 20 cm, faixa de cima.
    box([-HALF_X, SLAB, -HALF_Z], [HALF_X, SILL, HALF_Z], WHITE, Group.Box),
    box([-HALF_X + 0.2, SILL, -HALF_Z + 0.2], [HALF_X - 0.2, HEAD, HALF_Z - 0.2], RIBBON, Group.Ribbon),
    box([-HALF_X, HEAD, -HALF_Z], [HALF_X, ROOF, HALF_Z], WHITE, Group.Box),
    box([-HALF_X + 0.3, ROOF, -HALF_Z + 0.3], [HALF_X - 0.3, ROOF + 0.05, HALF_Z - 0.3], TERRACE, Group.Roof),
    ...corners.map(([sx, sz]) =>
      box(
        [sx < 0 ? -HALF_X : HALF_X - PIER, SILL, sz < 0 ? -HALF_Z : HALF_Z - PIER],
        [sx < 0 ? -HALF_X + PIER : HALF_X, HEAD, sz < 0 ? -HALF_Z + PIER : HALF_Z],
        WHITE,
        Group.Box,
      ),
    ),

    ...[...sWall, ...cWall].map((segment) => prism(segment, ROOF, PARAPET, WHITE, Group.Roof)),
  ],
};

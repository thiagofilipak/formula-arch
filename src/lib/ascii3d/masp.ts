import type { Material, Scene } from "./engine";
import { box } from "./shapes";

// MASP (Lina Bo Bardi, 1968), em metros. Eixo x ao longo da Paulista, z na largura, y para cima.
// Quatro pilares, duas vigas de cobertura e duas intermediárias seguram a caixa de vidro
// sobre um vão livre de 74 m. Medidas aproximadas: o objetivo é a silhueta, não a planta exata.
// O pórtico (vermelho na obra real) fica em tinta cheia; vidro e sombra, em cinza.

const FRAME: Material = { albedo: 0.95 };
// Caixilhos a cada ~3,5 m e uma linha de piso entre os dois pavimentos.
const GLASS: Material = { albedo: 0.8, panels: [3.55, 5.2], soft: true };
const CONCRETE: Material = { albedo: 0.85 };
const GROUND: Material = { albedo: 1, shadowOnly: true, soft: true };

const Group = { Ground: 0, Glass: 1, Frame: 2, Slab: 3, Core: 4 };

const PILLAR_X = 37;
const FRAME_Z = 15;

export const masp: Scene = {
  primitives: [
    // Chão: só a sombra aparece, marcando o vão livre.
    { kind: "cylinder", center: [0, 0], radius: 90, y0: -1, y1: 0, material: GROUND, group: Group.Ground },

    // Caixa de vidro com dois pavimentos, entre as lajes.
    box([-35.5, 8.6, -13.75], [35.5, 19, 13.75], GLASS, Group.Glass),
    box([-35.5, 7.6, -13.75], [35.5, 8.6, 13.75], CONCRETE, Group.Slab),
    box([-35.5, 19, -13.75], [35.5, 19.6, 13.75], CONCRETE, Group.Slab),

    // Pórtico: pilares e vigas no mesmo grupo, para as juntas não virarem linha.
    ...[-PILLAR_X, PILLAR_X].flatMap((x) =>
      [-FRAME_Z, FRAME_Z].map((z) => box([x - 1.5, 0, z - 1.25], [x + 1.5, 22.5, z + 1.25], FRAME, Group.Frame)),
    ),
    ...[-FRAME_Z, FRAME_Z].flatMap((z) => [
      box([-PILLAR_X - 1.5, 19, z - 1.25], [PILLAR_X + 1.5, 22.5, z + 1.25], FRAME, Group.Frame),
      box([-PILLAR_X - 1.5, 6.8, z - 1.25], [PILLAR_X + 1.5, 8.6, z + 1.25], FRAME, Group.Frame),
    ]),

    // Escada e elevador no vão livre.
    box([22, 0, -3], [27, 7.6, 3], CONCRETE, Group.Core),
  ],
};

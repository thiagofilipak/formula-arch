// Obras da home, na ordem em que aparecem, cada uma com o modelo 3D desenhado em ASCII.
import type { Scene } from "./ascii3d/engine";
import { copan } from "./ascii3d/copan";
import { masp } from "./ascii3d/masp";
import { partenon } from "./ascii3d/partenon";
import { reichstag } from "./ascii3d/reichstag";
import { villaSavoye } from "./ascii3d/villa-savoye";

export interface AsciiWork {
  id: string;
  name: string;
  author: string;
  place: string;
  year: string;
  scene: Scene;
}

export const WORKS: AsciiWork[] = [
  {
    id: "masp",
    name: "masp",
    author: "lina bo bardi",
    place: "são paulo",
    year: "1968",
    scene: masp,
  },
  {
    id: "villa-savoye",
    name: "villa savoye",
    author: "le corbusier",
    place: "poissy",
    year: "1931",
    scene: villaSavoye,
  },
  {
    id: "partenon",
    name: "partenon",
    author: "ictino e calícrates",
    place: "atenas",
    year: "447 a.c.",
    scene: partenon,
  },
  {
    id: "copan",
    name: "edifício copan",
    author: "oscar niemeyer",
    place: "são paulo",
    year: "1966",
    scene: copan,
  },
  {
    id: "reichstag",
    name: "parlamento alemão (reichstag)",
    author: "paul wallot e norman foster",
    place: "berlim",
    year: "1894 / 1999",
    scene: reichstag,
  },
];

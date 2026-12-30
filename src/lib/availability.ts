/**
 * What the app offers today (ROADMAP.md §1, "Hidden until polished"; owner,
 * 2026-12-24). A hidden feature has no tab, menu entry, manual page or link:
 * its code and the documents that use it stay. Read only where the app is
 * composed (the page, the menu, the picker and the manual), never
 * in the engine or the model.
 */
export type Feature = "drills" | "live-runs" | "water-hammer" | "scene" | "networks" | "street-3d" | "comments";

const OFFERED: Readonly<Record<Feature, boolean>> = {
  /** `Simulacros`: a lay with something wrong. */
  drills: true,
  /** Its missions with a clock, the black box and `Simulacros por QR`: the operator's panel has the timed practices. */
  "live-runs": false,
  /** `Golpe de ariete`. */
  "water-hammer": false,
  /** `Escena y Fuego`: `Planta 2D`, `Corte 3D` and `Curvas de fuego`. */
  scene: false,
  /** `Redes y torre`: relay, siamese, standpipe and PLT-11. */
  networks: false,
  /** `3D`: the lay's street in space (UX.md §11). `Tendida` stays the main view. */
  "street-3d": true,
  /** `Enviar comentario`: off until Ninu's address for comments is published (ROADMAP.md §10e). */
  comments: false,
};

export const offers = (feature: Feature): boolean => OFFERED[feature];

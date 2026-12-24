/**
 * What the app offers today (ROADMAP.md §1, "Hidden until polished"; owner,
 * 2026-12-24). A hidden feature has no tab, menu entry, manual page or link:
 * its code and the documents that use it stay. Read only where the app is
 * composed (the page, the menu, the picker, Academia and the manual), never
 * in the engine or the model.
 */
export type Feature = "drills" | "water-hammer" | "scene" | "networks";

const OFFERED: Readonly<Record<Feature, boolean>> = {
  /** `Simulacros`: faults, missions and the live run. */
  drills: false,
  /** `Golpe de ariete`. */
  "water-hammer": false,
  /** `Escena y Fuego`: `Planta 2D`, `Corte 3D` and `Curvas de fuego`. */
  scene: false,
  /** `Redes y torre`: relay, siamese, standpipe and PLT-11. */
  networks: false,
};

export const offers = (feature: Feature): boolean => OFFERED[feature];

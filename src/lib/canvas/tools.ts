import type { PieceId } from "$lib/format/pieces.ts";

/** What `Vista` and `Agregar pieza` read from the street and ask of it (UX.md §6). View state only. */
export type CanvasTools = {
  /** The drawing's scale, in percent of 1:1 world pixels. */
  readonly zoomPct: number;
  zoomBy(factor: number): void;
  showWhole(): void;
  showSelection(): void;
  /** The camera follows the selection. */
  following: boolean;
  /** Heights drawn at twice their size. Absent in 3D, which has one scale. */
  doubled?: boolean;
  /** Pick a piece up: the street lights where it can go. */
  pick(piece: PieceId | null): void;
  /** Only in 3D (UX.md §11). */
  readonly space?: SpaceTools;
};

export type SpaceTools = {
  /** The fixed places to look from, as they read after `Mirar desde`. */
  readonly places: readonly { name: string; go(): void }[];
  /** The way a hose goes on the ground, and whether someone chose it. */
  headingOf(sectionId: string): { deg: number; chosen: boolean } | null;
};

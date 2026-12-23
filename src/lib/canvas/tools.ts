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
  /** Heights drawn at twice their size. */
  doubled: boolean;
  /** Pick a piece up: the street lights where it can go. */
  pick(piece: PieceId | null): void;
};

/**
 * Compatibility facade for the "Piezas" command (UX.md §2 "Pieces"). The
 * behaviour lives in `model/commands/pieces.ts` and the Spanish labels in
 * `lib/format/pieces.ts`; screens keep importing this module until they take
 * the model API directly (ARCHITECTURE.md step 3).
 */
import type { Scenario } from "$hydraulics/scenario.ts";
import {
  removalFor as removalOption,
  spotsFor as spotOptions,
  type PieceId,
  type Spot,
  type SpotOption,
} from "../model/commands/pieces.ts";
import type { LineView } from "../model/line.ts";
import type { Selection } from "../model/selection.ts";
import { pieceLabelText, pieceReasonText } from "./format/pieces.ts";

export * from "../model/commands/pieces.ts";
export { PIECES, type Piece } from "./format/pieces.ts";

export type SpotChoice = {
  spot: Spot;
  /** What a tap does, as a sentence ("Quitar tramo 2"). */
  label: string;
  /** Why it can't go here now, or null. A blocked spot is drawn dimmed and a tap says why. */
  blocked: string | null;
};

const formatOption = (option: SpotOption): SpotChoice => ({
  spot: option.spot,
  label: pieceLabelText(option.label),
  blocked: option.blocked === null ? null : pieceReasonText(option.blocked),
});

/** Every spot the piece can go to on the drawn line, blocked ones included. */
export function spotsFor(piece: PieceId, view: LineView, tree: Scenario): SpotChoice[] {
  return spotOptions(piece, view, tree).map(formatOption);
}

/** What "Quitar" does to the selection, the coupling's join, or a refusal that says why (`spot` null). */
export function removalFor(selection: Selection, view: LineView, tree: Scenario): SpotChoice | { spot: null; label: string; blocked: string } {
  const option = removalOption(selection, view, tree);
  if (option.spot === null) {
    return { spot: null, label: pieceLabelText(option.label), blocked: pieceReasonText(option.blocked) };
  }
  return formatOption(option);
}

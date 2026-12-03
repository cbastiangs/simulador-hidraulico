import type { WyeDevice } from "../../hydraulics/catalog.ts";
import type { Scenario } from "../../hydraulics/scenario.ts";
import type { LineView } from "../../model/line.ts";
import type { Selection } from "../../model/selection.ts";
import {
  isAdding,
  removalFor as modelRemovalFor,
  spotsFor as modelSpotsFor,
  type BlockedReason,
  type JointPosition,
  type PieceId,
  type RemovalOption,
  type Spot,
  type SpotLabel,
  type SpotOption,
} from "../../model/commands/pieces.ts";
import { branchReasonText } from "./reasons.ts";

export type Piece = {
  id: PieceId;
  /** The strip's label: short, under the icon. */
  label: string;
  /** What it is, for the banner while it is picked and for screen readers. */
  name: string;
};

export const PIECES: readonly Piece[] = [
  { id: "hose-1-1/2", label: "1½″", name: "Tramo de 1½″" },
  { id: "hose-2-1/2", label: "2½″", name: "Tramo de 2½″" },
  { id: "wye", label: "Bifurco", name: "Bifurco" },
  { id: "trifurca", label: "Trifurco", name: "Trifurco" },
  { id: "fog", label: "Neblina", name: "Pitón combinado" },
  { id: "smooth-bore", label: "Liso", name: "Pitón de chorro sólido" },
  { id: "eraser", label: "Quitar", name: "Quitar" },
];

const DEVICE_NAME: Record<WyeDevice, string> = { wye: "bifurco", trifurca: "trifurco" };

function jointPositionText(position: JointPosition): string {
  switch (position.at) {
    case "pump-outlet": return "en la salida de la bomba";
    case "line-end": return "al final de la línea";
    case "before-nozzle": return "antes del pitón";
    case "before-wye": return "antes del bifurco";
    case "coupling": return `en el acople ${position.index}`;
  }
}

export function pieceLabelText(label: SpotLabel): string {
  switch (label.kind) {
    case "add-hose": return `Poner un tramo ${jointPositionText(label.position)}`;
    case "connect-hose": return `Conectar una manguera a ${label.outlet}`;
    case "connect-line": return "Conectar una línea a la salida vacía";
    case "add-device": return `Poner un ${DEVICE_NAME[label.device]} ${jointPositionText(label.position)}`;
    case "add-nozzle": return `${label.replacing ? "Cambiar por" : "Poner"} ${label.design === "fog" ? "un pitón combinado" : "un pitón de chorro sólido"}`;
    case "disconnect-discharge": return "Desconectar esta descarga";
    case "remove-section":
      if (label.detail === "disconnect") return "Quitar el tramo y desconectar la línea";
      return label.detail === "numbered" ? `Quitar tramo ${label.index + 1}` : "Quitar tramo";
    case "remove-wye": return label.connected === 1
      ? `Quitar el ${DEVICE_NAME[label.device]} (la línea sigue)`
      : `Quitar el ${DEVICE_NAME[label.device]} y sus ${label.connected} líneas`;
    case "remove-fitting": return `Quitar ${label.fitting === "valve" ? "la válvula" : "el adaptador"} ${jointPositionText(label.position)}`;
    case "remove-nozzle": return "Quitar el pitón (punta abierta)";
    case "join-coupling": return "Quitar el acople (une los dos tramos)";
    case "remove": return "Quitar";
  }
}

export function pieceReasonText(reason: BlockedReason): string {
  switch (reason) {
    case "nozzle-already": return "Ya tiene este pitón";
    case "line-needs-section": return "Una línea necesita al menos un tramo";
    case "same-hose-size": return "Solo se unen tramos del mismo diámetro";
    case "nozzle-is-line-end": return "Es la punta de la manguera: no hay pitón que quitar";
    case "joint-fixed": return "Este acople no se puede quitar";
    case "pump-fixed": return "La bomba no se quita";
    default: return branchReasonText(reason);
  }
}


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
  return modelSpotsFor(piece, view, tree).map(formatOption);
}

/** What "Quitar" does to the selection, the coupling's join, or a refusal that says why (`spot` null). */
export function removalFor(selection: Selection, view: LineView, tree: Scenario): SpotChoice | { spot: null; label: string; blocked: string } {
  const option: RemovalOption = modelRemovalFor(selection, view, tree);
  if (option.spot === null) {
    return { spot: null, label: pieceLabelText(option.label), blocked: pieceReasonText(option.blocked) };
  }
  return formatOption(option);
}

export { isAdding };

export type { PieceId, Spot };

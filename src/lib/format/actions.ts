import type { Action, ActionContext, ActionLabel, ActionReason, Place } from "../../model/commands/actions.ts";
import { actionIndex } from "../../model/commands/actions.ts";
import { branchReasonText } from "./reasons.ts";

/** The unit preference the wording needs, passed by the UI so this module stays pure. */
export type ActionUnits = {
  readonly pressure: string;
  readonly length: string;
  p(n: number | null | undefined, digits?: number): string;
  l(n: number | null | undefined, digits?: number): string;
};

function actionLabelText(label: ActionLabel, c: ActionContext, units: ActionUnits): string {
  switch (label) {
    case "insert-section-before": return "Insertar tramo antes";
    case "insert-section-after": return "Insertar tramo después";
    case "split-section": return "Dividir en dos";
    case "split-section-short": return "Dividir";
    case "join-next-section": return "Unir con el siguiente";
    case "lock-length": return "Bloquear largo";
    case "unlock-length": return "Desbloquear largo";
    case "remove-section": return "Quitar tramo";
    case "insert-section-at-joint": return "Insertar tramo aquí";
    case "join-sections": return "Unir los dos tramos";
    case "add-wye": return "Bifurco aquí";
    case "add-trifurca": return "Trifurco aquí";
    case "view-section-before": return `Ver tramo ${actionIndex(c) ?? 0}`;
    case "view-section-after": return `Ver tramo ${(actionIndex(c) ?? 0) + 1}`;
    case "open-nozzle": return "Abrir pitón";
    case "close-nozzle": return "Cerrar pitón";
    case "attach-nozzle": return "Poner pitón";
    case "detach-nozzle": return "Quitar pitón (punta abierta)";
    case "insert-section-at-outlet": return "Insertar tramo en la salida";
    case "apply-required-pressure":
      return c.requiredPsi === null ? "Presión ideal no disponible" : `Poner la presión ideal (${units.p(c.requiredPsi, 0)} ${units.pressure})`;
    case "fit-line": return "Ver toda la tendida";
  }
}

export function labelOf(a: Action, c: ActionContext, units: ActionUnits, place: Place = "panel"): string {
  const label = place === "quick" && a.short ? a.short : a.label;
  return actionLabelText(typeof label === "function" ? label(c) : label, c, units);
}

export function actionReasonText(reason: ActionReason, units: ActionUnits): string {
  switch (reason) {
    case "unknown-target": return "Ese elemento ya no está en la línea";
    case "section-too-short": return `Muy corto para dividir (mínimo ${units.l(2)} ${units.length})`;
    case "last-section": return "Es el último tramo";
    case "wye-separates-sections": return "Un bifurco separa estos tramos";
    case "line-needs-a-section": return "Una línea necesita al menos un tramo";
    case "branch-needs-a-section": return "Cada línea del bifurco necesita al menos un tramo";
    case "pump-outlet-joins-nothing": return "La salida de la bomba no une tramos";
    case "no-section-before-pump": return "No hay tramo antes de la bomba";
    case "open-end-has-no-bale": return "Sin pitón no hay manija: se corta en la bomba";
    case "required-pressure-unavailable": return "La presión ideal para varias salidas aún no se calcula";
    case "open-end-has-no-required-pressure": return "Sin pitón no hay presión nominal que alcanzar";
    case "only-connected-outlet":
    case "no-wye":
    case "disconnect-outlet-first":
    case "branch-limit":
    case "wye-needs-hose":
    case "existing-wye":
    case "unknown-joint":
    case "wye-depth-limit":
    case "section-limit":
      return branchReasonText(reason);
  }
}

import type { IntentReason } from "../../model/commands/intents.ts";
import { ApparatusParseError, type ApparatusReason } from "../../model/commands/apparatus.ts";
import type { ExerciseReason } from "../../model/commands/exercise.ts";
import { actionReasonText, type ActionUnits } from "./actions.ts";
import { pieceReasonText } from "./pieces.ts";

export function apparatusProblemText(reason: ApparatusReason): string {
  switch (reason) {
    case "disconnect-removed-outlets-first": return "Desconecta primero las líneas de las descargas que vas a quitar.";
  }
}

export function apparatusErrorText(error: unknown, fallback: string): string {
  if (error instanceof ApparatusParseError) {
    return "Revisa el nombre, las descargas y la capacidad: los valores deben ser positivos.";
  }
  return fallback;
}

/** Why an intent did nothing, in Spanish for the crew (ARCHITECTURE.md §5.7: a blocked action says why). */
export function intentReasonText(reason: IntentReason, units: ActionUnits): string {
  switch (reason) {
    case "unknown-line": return "Esa línea ya no está en la tendida";
    case "unknown-action": return "Esa acción no se aplica aquí";
    case "unknown-outlet": return "Esa salida ya no está disponible";
    case "edit-refused": return "Ese cambio no se puede aplicar a esta tendida";
    case "nozzle-already":
    case "line-needs-section":
    case "same-hose-size":
    case "nozzle-is-line-end":
    case "joint-fixed":
    case "pump-fixed":
      return pieceReasonText(reason);
    case "no-tank": return "Esta tendida no tiene tanque";
    case "invalid-tank-capacity": return "La capacidad del tanque debe ser mayor que cero";
    case "invalid-tank-level": return "El agua inicial debe quedar entre cero y la capacidad";
    case "no-pump": return "Esta tendida no tiene bomba";
    case "no-hydrant": return "Esta tendida no está conectada a un hidrante";
    case "no-pool": return "Esta tendida no está conectada a una piscina";
    case "invalid-hydrant-config": return "Revisa los datos del hidrante";
    case "invalid-pool-config": return "Revisa los datos de la piscina";
    case "disconnect-removed-outlets-first": return apparatusProblemText(reason);
    default: return actionReasonText(reason, units);
  }
}

export function exerciseReasonText(reason: ExerciseReason): string {
  switch (reason) {
    case "no-exercise": return "Esta tendida no tiene práctica NFA";
    case "unknown-nozzle": return "Uno de los pitones asignados ya no está en la tendida";
    case "invalid-assignment": return "Revisa las líneas asignadas a la práctica";
    case "invalid-exercise-value": return "Revisa el valor de la práctica";
  }
}

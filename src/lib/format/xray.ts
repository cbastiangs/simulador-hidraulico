import type { UnitFormatter } from "../readings.ts";
import type { CompareDelta, OperatingCliff } from "../../model/selectors/xray.ts";

/** A limit in one line: what it is, what it means, and the part that shows it. */
export function limitText(limit: OperatingCliff, u: UnitFormatter): { lead: string; text: string; go: string } {
  const near = limit.severity === "approaching";
  switch (limit.code) {
    case "governor-ceiling":
      return near
        ? { lead: `A la bomba le quedan ${u.p(limit.marginPsi ?? 0, 0)} ${u.pressure}.`, text: "Si abres otra línea, la presión puede caer.", go: "Ver Bomba" }
        : { lead: "La bomba llegó a su giro máximo.", text: "Da menos presión de la que pides.", go: "Ver Bomba" };
    case "hydrant-zero-intake":
      return near
        ? { lead: `Admisión baja: ${u.p(limit.intakePsi ?? 0, 0)} ${u.pressure}.`, text: "Si abres otra salida, el hidrante puede no alcanzar.", go: "Ver Agua" }
        : { lead: "El hidrante no da más.", text: "La admisión llegó a cero.", go: "Ver Agua" };
    case "pool-envelope":
      return near
        ? { lead: `Aspiras desde ${u.l(limit.liftM, 1)} ${u.length}.`, text: "Es una altura exigente: vigila la admisión.", go: "Ver Agua" }
        : { lead: "Fuera de la tabla de succión.", text: "No hay datos para este caudal o esta altura.", go: "Ver Agua" };
    case "step-350":
      return near
        ? { lead: `Estás cerca de ${u.q(limit.stepGpm, 0)} ${u.flow}.`, text: "Al pasarlos, la regla suma pérdida en los accesorios.", go: "Ver Bomba" }
        : { lead: `Justo en ${u.q(limit.stepGpm, 0)} ${u.flow}.`, text: "La regla salta ahí y no hay un caudal exacto.", go: "Ver Bomba" };
    case "high-point":
      return near
        ? { lead: `Poca presión en el acople ${limit.target.index}: ${u.p(limit.pressurePsi ?? 0, 0)} ${u.pressure}.`, text: "Con más altura o más fricción se corta el agua.", go: "Ver acople" }
        : { lead: "El agua no pasa del punto más alto.", text: "Sube la presión o baja la manguera.", go: "Ver acople" };
    case "nozzle-under-rated":
      return { lead: `Pitón bajo: ${u.p(limit.nozzlePsi, 0)} ${u.pressure}.`, text: `Pide ${u.p(limit.ratedPsi, 0)} ${u.pressure}.`, go: "Ver pitón" };
    case "automatic-under-pumped":
      return { lead: `El pitón automático engaña: ${u.p(limit.nozzlePsi, 0)} ${u.pressure}, pero solo ${u.q(limit.flowGpm, 0)} ${u.flow}.`, text: `Puede dar hasta ${u.q(limit.maxFlowGpm, 0)} ${u.flow}.`, go: "Ver pitón" };
    case "tank-low":
      return near
        ? { lead: `Quedan ${Math.round(limit.remainingGal)} gal en el tanque.`, text: "Es menos de la quinta parte.", go: "Ver Agua" }
        : { lead: "Tanque vacío.", text: "Rellénalo o conecta un hidrante.", go: "Ver Agua" };
  }
}

/** A change as it is shown on a card; null when the shown figure would be zero. */
function change(value: number | null, shown: (v: number) => string, unit: string): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  const text = shown(Math.abs(value));
  return /[1-9]/.test(text) ? `${value > 0 ? "+" : "−"}${text} ${unit}` : null;
}

/** What each reading card changed since the saved lay: pump, nozzle, friction, reaction. The pump gives its flow while its pressure stays. */
export function changeTags(delta: CompareDelta, u: UnitFormatter): (string | null)[] {
  const p = (v: number) => u.p(v, 0);
  return [
    change(delta.pumpPsi, p, u.pressure) ?? change(delta.totalFlowGpm ?? delta.flowGpm, (v) => u.q(v, 0), u.flow),
    change(delta.nozzlePsi, p, u.pressure),
    change(delta.frictionPsi, p, u.pressure),
    change(delta.reactionLbf, (v) => String(Math.round(v)), "lbf"),
  ];
}

/** The comparison in a sentence: the reach where both are published, since no card shows it. */
export function changeText(delta: CompareDelta, u: UnitFormatter): string {
  const reach = change(delta.reachM, (v) => u.l(v, 0), u.length);
  if (reach) return `El chorro llega ${reach.slice(1)} más ${reach[0] === "+" ? "lejos" : "cerca"}.`;
  return changeTags(delta, u).some(Boolean) ? "Cada lectura dice cuánto cambió." : "Todavía no cambia nada.";
}

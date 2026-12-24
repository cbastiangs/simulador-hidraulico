import { wholeReach, type UnitFormatter } from "../readings.ts";
import type { OperatingCliff, PinnedSnapshot } from "../../model/selectors/xray.ts";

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

/** The change between two readings as they are shown, so that it always matches the figures on screen; null when they read the same. */
function change(from: number | null, to: number | null, shown: (v: number) => string, unit: string): string | null {
  if (from === null || to === null) return null;
  const now = shown(to);
  const by = Number(now) - Number(shown(from));
  if (!Number.isFinite(by)) return null;
  const text = Math.abs(by).toFixed(now.split(".")[1]?.length ?? 0);
  return Number(text) === 0 ? null : `${by > 0 ? "+" : "−"}${text} ${unit}`;
}

/** What each reading card changed since the saved lay: pump, nozzle, friction, reaction. The pump gives its flow while its pressure stays. */
export function changeTags(from: PinnedSnapshot, to: PinnedSnapshot, u: UnitFormatter): (string | null)[] {
  const p = (v: number) => u.p(v, 0);
  const q = (v: number) => u.q(v, 0);
  const total = from.totalFlowGpm !== null && to.totalFlowGpm !== null ? "totalFlowGpm" : "flowGpm";
  return [
    change(from.pumpPsi, to.pumpPsi, p, u.pressure) ?? change(from[total], to[total], q, u.flow),
    change(from.nozzlePsi, to.nozzlePsi, p, u.pressure),
    change(from.frictionPsi, to.frictionPsi, p, u.pressure),
    change(from.reactionLbf, to.reactionLbf, (v) => String(Math.round(v)), "lbf"),
  ];
}

/** The comparison in a sentence: the reach where both are published, since no card shows it. */
export function changeText(from: PinnedSnapshot, to: PinnedSnapshot, u: UnitFormatter): string {
  const reach = change(from.reachM, to.reachM, (v) => String(wholeReach(v, u)), u.length);
  if (reach) return `El chorro llega ${reach.slice(1)} más ${reach[0] === "+" ? "lejos" : "cerca"}.`;
  return changeTags(from, to, u).some(Boolean) ? "Cada lectura dice cuánto cambió." : "Todavía no cambia nada.";
}

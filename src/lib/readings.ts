import type { StreamReach } from "$hydraulics/reach.ts";
import { POOL } from "$hydraulics/pool.ts";
import type { BalanceIssue } from "$hydraulics/balance.ts";
import type { HydrantLimit, PumpOperation } from "$hydraulics/pump.ts";
import type { LineData, Scenario, ScenarioNozzle } from "$hydraulics/scenario.ts";
import type { SeriesResult } from "$hydraulics/series.ts";
import type { ScenarioTreeResult } from "$hydraulics/solve.ts";
import { SECONDS_PER_MINUTE } from "$hydraulics/units.ts";

/** The display-unit formatters a message needs; the UI edge passes its `u`. */
export type UnitFormatter = {
  readonly pressure: string;
  readonly flow: string;
  readonly length: string;
  p(value: number | null | undefined, digits?: number): string;
  q(value: number | null | undefined, digits?: number): string;
  l(value: number | null | undefined, digits?: number): string;
};

/** Format an engine reading without turning an unavailable value into a number. */
export const reading = (value: number | null | undefined, digits = 1) =>
  value == null || !Number.isFinite(value) ? "—" : value.toFixed(digits);

/** What the drawn stream may claim (UX.md §6): metres only where a published table backs them. */
export function reachLabel(reach: StreamReach, aimDeg: number, units: UnitFormatter) {
  if (reach.fitted) return `Alcance ≈ ${Math.round(Number(units.l(reach.reachM, 1)))} ${units.length}`;
  return reach.angleProjectionM !== null ? `Dibujo ilustrativo a ${aimDeg}°` : "Dibujo ilustrativo";
}

/** What the nozzle was doing, to compare one ring setting with the next. */
export type NozzlePoint = { ring: number; flowGpm: number; psi: number; reachM: number };

/** What turning the gallonage ring did, with the pump untouched: flow against pressure, and which of the two the reach followed. */
export function ringChangeText(from: NozzlePoint, to: NozzlePoint, units: UnitFormatter) {
  const signed = (value: number, text: string) => `${Number(text) === 0 ? "" : value > 0 ? "+" : "−"}${text}`;
  const flow = to.flowGpm - from.flowGpm;
  const psi = to.psi - from.psi;
  const share = to.reachM / from.reachM;
  // Under 3 % is less than the fit's own error (MODEL.md §3.14).
  const reach = share > 1.03 ? "El chorro llega más lejos." : share < 0.97 ? "El chorro llega menos." : "El alcance casi no cambia.";
  return `De ${units.q(from.ring, 0)} a ${units.q(to.ring, 0)}: ${signed(flow, units.q(Math.abs(flow), 0))} ${units.flow} y ${signed(psi, units.p(Math.abs(psi), 0))} ${units.pressure} en el pitón. ${reach}`;
}

/** Under three quarters of its rating the stream shortens visibly (MODEL.md §3.14). */
export const isWeakStream = (nozzle: Pick<ScenarioNozzle, "design" | "kind" | "ratedPressurePsi">, state: SeriesResult["state"], nozzlePsi: number | null) =>
  isUnderRated(nozzle, state, nozzlePsi) && nozzlePsi! < nozzle.ratedPressurePsi * 0.75;

/** Keep a short, positive endurance visible instead of rounding it to 0.0 min. */
export const enduranceLabel = (minutes: number) => minutes < 1
  ? `${Math.ceil(minutes * SECONDS_PER_MINUTE)} s`
  : `${minutes.toFixed(1)} min`;

/** Below its rating by more than 5 % it gives less than its rated flow (MODEL §3.13). An open end or an automatic has no single rating. */
export const isUnderRated = (nozzle: Pick<ScenarioNozzle, "design" | "kind" | "ratedPressurePsi">, state: SeriesResult["state"], nozzlePsi: number | null) =>
  nozzle.design !== "open-end" && nozzle.kind !== "automatic" && state === "flowing" && nozzlePsi !== null && nozzlePsi < nozzle.ratedPressurePsi * 0.95;

export function balanceMessage(issue: BalanceIssue, units: UnitFormatter, compact = false): string {
  if (issue.step) {
    const { device, aboveGpm, lossPsi } = issue.step;
    const part = device === "wye" ? "Bifurco" : device === "trifurca" ? "Trifurco" : "Accesorios";
    const threshold = `${units.q(aboveGpm, 0)} ${units.flow}`;
    if (compact) return `${part} · +${units.p(lossPsi, 0)} ${units.pressure} sobre ${threshold}`;
    const flow = device ? "el caudal total por el " + part.toLowerCase() : "el caudal por los accesorios";
    return `El modelo suma ${units.p(lossPsi, 0)} ${units.pressure} de pérdida cuando ${flow} supera ${threshold}. Sin esa pérdida se supera el umbral. Al aplicarla, el caudal cae hasta el umbral o por debajo.`;
  }
  if (issue.code === "high-point") return compact ? "Presión insuficiente en un acople" : `El caudal exigiría presión negativa en un acople (${units.p(issue.residualPsi)} ${units.pressure}).`;
  if (compact && issue.code === "allowance-gap") return "Pérdida por accesorios";
  if (issue.code === "allowance-gap") return "La pérdida fija o escalonada de los accesorios no permite un caudal exacto con esta presión.";
  return "No se encontró un caudal que equilibre la presión de la línea.";
}

/** Explain the boundary reported at the attempted pump/lay operating point. */
export function pumpLimitMessage(op: PumpOperation, units: UnitFormatter, compact = false): string {
  if (op.status === "empty") return compact ? "Tanque vacío" : "Tanque vacío. Llénalo o conecta un hidrante.";
  if (op.poolLimit) return compact ? "Caudal fuera de la tabla de aspiración" : poolRangeMessage(units);
  if (op.hydrantLimit) return hydrantLimitMessage(op.hydrantLimit, units);
  if (op.balanceIssue) return balanceMessage(op.balanceIssue, units, compact);
  if (op.status === "outside-curve") {
    const last = op.curve.at(-1);
    return last ? `La demanda supera la curva de ${units.q(last.flowGpm, 0)} ${units.flow} a este giro.` : "Caudal fuera de la curva de la bomba.";
  }
  return "La presión que entrega la bomba y la que necesita la tendida no coinciden a un mismo caudal.";
}

export const deliveredFlow = (result: SeriesResult) => result.pump?.flowGpm === null ? null : result.flowGpm;

/** The pressure this line's nozzle asks of the pump; none for a lay with several lines, an open end or a fixed speed. */
export const idealPumpPsi = (line: LineData, tree: Scenario, result: SeriesResult, branched: boolean): number | null =>
  branched || line.nozzle.design === "open-end" || tree.source.pump?.mode === "rpm" || !line.sections.length ? null : result.requiredPumpPressurePsi;

/** The water runs out before the pump does: said at the water, not at the pump, where both have a place. */
export const supplyFails = (op: PumpOperation | undefined) =>
  !!op && (op.status === "empty" || !!op.poolLimit || op.hydrantLimit === "intake-zero" || op.hydrantLimit === "test-flow");

/** One line when the pump cannot do what is asked of it; empty when it can. */
export function pumpNoteText(tree: Scenario, pumpResult: SeriesResult, network: ScenarioTreeResult | null, units: UnitFormatter, withSupply: boolean): string {
  const op = pumpResult.pump;
  if (!withSupply && supplyFails(op)) return "";
  if (op?.pressurePsi === null) return pumpLimitMessage(op, units, false);
  const issue = network?.issues[0] ?? pumpResult.issues[0];
  if (issue) return balanceMessage(issue, units, false);
  if (op?.status === "limited" && tree.source.pump) return `Al límite de ${tree.source.pump.curve.maxRpm} rpm: da ${units.p(op.pressurePsi, 0)} ${units.pressure}`;
  return "";
}

export function hydrantLimitMessage(limit: HydrantLimit, units: UnitFormatter) {
  switch (limit) {
    case "intake-zero": return `El hidrante no da más: la admisión llegó a ${units.p(0, 0)} ${units.pressure}.`;
    case "test-flow": return "El hidrante no da más: el caudal pasa de lo que da la red.";
    case "below-inlet": return "La presión de descarga solicitada es menor que la presión de admisión.";
  }
}

export function poolRangeMessage(units: UnitFormatter) {
  return `Fuera del intervalo de aspiración con datos (${units.q(POOL.minGpm, 0)}–${units.q(POOL.maxGpm, 0)} ${units.flow}).`;
}

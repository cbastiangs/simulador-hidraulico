import { resolvedNozzle, type Joint, type LineData, type ScenarioNozzle } from "$hydraulics/scenario.ts";
import type { SeriesResult } from "$hydraulics/series.ts";
import type { SignRow } from "$lib/canvas/signs.ts";
import { isUnderRated, pumpLimitMessage, type UnitFormatter } from "$lib/readings.ts";

/**
 * What the signs on the street say (UX.md §6, "States"): the pressure, and one
 * line when their part needs a word. The side view and the 3D street read it
 * from here, so they always say the same.
 */
export type SignText = { value: string; rows: SignRow[]; warn: boolean };

export type SignPlace = {
  at: "pump" | "joint" | "nozzle";
  line: LineData;
  result: SeriesResult;
  psi: number | null;
  /** What the line's nozzle gives. */
  flowGpm: number;
  /** The joint here when its two sizes do not fit. */
  missing?: Joint;
  /** No room for a second worded sign: a phone with several lines has the card and the list for the flow. */
  brief: boolean;
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** What comes out of a line, or why nothing does. */
export function flowLabel(r: SeriesResult, nozzle: Pick<ScenarioNozzle, "open" | "design">, units: UnitFormatter) {
  if (r.pump?.status === "empty") return `tanque vacío · 0 ${units.flow}`;
  if (r.pump?.pressurePsi === null) return `— ${units.flow}`;
  if (r.state === "unbalanced") return "sin caudal exacto";
  if (r.flowGpm > 0) return `${units.q(r.flowGpm, r.flowGpm < 1 ? 1 : 0)} ${units.flow}`;
  if (r.state === "isolated") return "línea aislada";
  if (!nozzle.open && nozzle.design !== "open-end") return "pitón cerrado";
  if (r.state === "no-pressure") return "presión insuficiente";
  return "sin caudal";
}

export function signText({ at, line, result, psi: raw, flowGpm, missing, brief }: SignPlace, units: UnitFormatter): SignText {
  const psi = raw !== null && Number.isFinite(raw) ? raw : null;
  const rows: SignRow[] = [];
  let warn = false;
  const wrong = (text: string) => {
    rows.push({ text });
    warn = true;
  };
  if (at === "nozzle") {
    const { nozzle } = line;
    if (!(flowGpm > 0 && psi !== null)) {
      const text = capital(flowLabel(result, nozzle, units));
      if (result.state === "isolated" || result.state === "nozzle-closed" || result.pump?.status === "stopped") rows.push({ text });
      else wrong(text);
    } else if (isUnderRated(nozzle, result.state, psi)) {
      if (brief) warn = true;
      else wrong(`Da ${units.q(flowGpm, 0)} ${units.flow}, no ${units.q(resolvedNozzle(line.sections, nozzle).ratedFlowGpm, 0)}`);
    }
  }
  if (at === "pump" && result.pump?.pressurePsi === null) wrong(pumpLimitMessage(result.pump, units, true));
  if (psi !== null && psi < 0) wrong("Presión negativa");
  if (missing) wrong(missing.downIn! > missing.upIn! ? "Falta ampliación" : "Falta reducción");
  return { value: psi === null ? "—" : units.p(psi, 0), rows, warn };
}

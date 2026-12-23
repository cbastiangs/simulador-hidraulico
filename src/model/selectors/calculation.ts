import type { Term } from "../../hydraulics/laws.ts";
import type { LineData } from "../../hydraulics/scenario.ts";
import type { SeriesResult } from "../../hydraulics/series.ts";

type TermOf<L extends Term["lawId"]> = Extract<Term, { lawId: L }>;
export type FittingTerm = TermOf<"appliance.fixed" | "appliance.step" | "valve.partial">;
export type NozzleTerm = TermOf<"nozzle.fixed-orifice" | "nozzle.automatic">;

/** One stop or stretch of the water's way. `psi` is what it takes; at the pump and the nozzle, what there is. Null: unknown. */
export type Step =
  | { kind: "pump"; psi: number | null }
  | { kind: "hose"; index: number; term: TermOf<"hose.friction"> | null; psi: number | null }
  | { kind: "rise"; index: number; heightM: number; psiPerMeter: number; psi: number }
  | { kind: "fitting"; joint: number; term: FittingTerm; psi: number }
  | { kind: "nozzle"; term: NozzleTerm | null; psi: number | null };

const isFitting = (t: Term): t is FittingTerm => t.lawId === "appliance.fixed" || t.lawId === "appliance.step" || t.lawId === "valve.partial";

/**
 * A line's applied laws in the order the water meets them. The engine reports
 * height as one term for the line; here each hose carries its own rise at that
 * term's psi per metre, so the steps still add up to the pump's pressure.
 */
export function calculationSteps(line: LineData, result: SeriesResult): Step[] {
  const { terms } = result;
  const height = terms.find((t) => t.lawId === "elevation");
  const still = result.state === "nozzle-closed";
  const fittings = (joint: number): Step[] => terms.filter(isFitting).filter((t) => t.joint === joint).map((term) => ({ kind: "fitting", joint, term, psi: term.valuePsi }));
  const steps: Step[] = [{ kind: "pump", psi: result.nodes[0]?.pressurePsi ?? null }, ...fittings(0)];
  let from = 0;
  for (const [index, s] of line.sections.entries()) {
    const term = terms.find((t) => t.lawId === "hose.friction" && t.sectionIndex === index) as TermOf<"hose.friction"> | undefined;
    steps.push({ kind: "hose", index, term: term ?? null, psi: term ? term.valuePsi : still ? 0 : null });
    const heightM = s.endElevationM - from;
    from = s.endElevationM;
    if (height?.lawId === "elevation" && Math.abs(heightM) >= 0.05) steps.push({ kind: "rise", index, heightM, psiPerMeter: height.inputs.psiPerMeter, psi: heightM * height.inputs.psiPerMeter });
    steps.push(...fittings(index + 1));
  }
  const nozzle = terms.find((t): t is NozzleTerm => t.lawId === "nozzle.fixed-orifice" || t.lawId === "nozzle.automatic");
  steps.push({ kind: "nozzle", term: nozzle ?? null, psi: result.nozzlePressurePsi });
  return steps;
}

export type PressureParts = {
  pumpPsi: number;
  nozzlePsi: number;
  frictionPsi: number;
  fittingsPsi: number;
  heightPsi: number;
  /** What a nozzle below the pump gains: added to the pump's, never a negative part. */
  creditPsi: number;
};

/** Where one line's pump pressure goes; null while a pressure is unknown. */
export function pressureParts(result: SeriesResult): PressureParts | null {
  const pumpPsi = result.nodes[0]?.pressurePsi ?? null;
  if (pumpPsi === null || pumpPsi <= 0 || result.nozzlePressurePsi === null) return null;
  return {
    pumpPsi,
    nozzlePsi: result.nozzlePressurePsi,
    frictionPsi: result.frictionLossPsi,
    fittingsPsi: result.fittingLossPsi,
    heightPsi: Math.max(0, result.elevationPressurePsi),
    creditPsi: Math.max(0, -result.elevationPressurePsi),
  };
}

import { deliveredFlow, enduranceLabel, isUnderRated, poolRangeMessage, hydrantLimitMessage, type UnitFormatter } from "./readings.ts";
import { lineColor } from "./line-colors.ts";
import { leafPaths } from "../model/commands/branch.ts";
import { psiToInchesOfMercury } from "$hydraulics/units.ts";
import type { PumpOperation } from "$hydraulics/pump.ts";
import { branchesOf, resolvedNozzle, type Scenario, type ScenarioBranch } from "$hydraulics/scenario.ts";
import type { ScenarioTreeResult, TreeSegmentResult } from "$hydraulics/solve.ts";
import type { Tank } from "$hydraulics/tank.ts";

// What `Panel de bomba` reads (UX.md §6): each outlet of the pump and the
// water that feeds it, taken from the one solve and put into words. The steel
// panel and the list beside it both read these, so they cannot disagree.

/** The open part: the water, the pump or one outlet by its id. */
export type PanelPart = "water" | "pump" | `outlet:${string}`;
export const outletPart = (id: string): PanelPart => `outlet:${id}`;

export type PanelOutlet = {
  id: string;
  number: number;
  name: string;
  sizeIn: number;
  /** 0 when shut. */
  opening: number;
  /** No hose on it. */
  empty: boolean;
  /** The colours of the lines it feeds, as on the street. */
  colors: string[];
  /** Pressure after the outlet's valve; null when shut or unknown. */
  psi: number | null;
  flowGpm: number | null;
  valveLossPsi: number;
  /** Where its hose ends, and the pressure there. */
  end: "nozzle" | "tip" | "wye";
  endPsi: number | null;
  spilling: boolean;
  /** A nozzle on it gets too little: what it gives and what it should, when there is only one. */
  low: { flowGpm: number; ratedGpm: number } | "several" | null;
};

/** Some nozzle at the end of this line, or past its wye, gets too little pressure. */
export function lowNozzle(branch: ScenarioBranch, reading: TreeSegmentResult | undefined): boolean {
  if (!reading) return false;
  const next = branchesOf(branch);
  if (next.length) return next.some((b) => lowNozzle(b, reading.branches.find((r) => r.id === b.id)));
  return branch.sections.length > 0 && isUnderRated(branch.nozzle, reading.result.state, reading.outletPressurePsi);
}

/** The outlets of a truck, in order. A lay without a truck has none: its one outlet is the pump's. */
export function panelOutlets(tree: Scenario, network: ScenarioTreeResult | null): PanelOutlet[] {
  const lines = leafPaths(tree);
  return (tree.discharges ?? []).map((d, i) => {
    const reading = network?.root.branches.find((b) => b.id === d.id);
    const opening = d.open ? (d.opening ?? 1) : 0;
    const branched = branchesOf(d).length > 0;
    const empty = d.sections.length === 0;
    const flowGpm = reading ? deliveredFlow(reading.result) : 0;
    const low = opening > 0 && lowNozzle(d, reading);
    return {
      id: d.id!,
      number: i + 1,
      name: d.name.replace(" · ", " "),
      sizeIn: d.outletSizeIn,
      opening,
      empty,
      colors: empty ? [] : lines.flatMap((path, n) => (path[0] === d.id ? [lineColor(n)] : [])),
      psi: opening > 0 ? (reading?.inletPressurePsi ?? null) : null,
      flowGpm,
      valveLossPsi: reading?.result.terms.reduce((sum, t) => sum + (t.lawId === "valve.partial" ? t.valuePsi : 0), 0) ?? 0,
      end: branched ? "wye" : d.nozzle.design === "open-end" ? "tip" : "nozzle",
      endPsi: opening > 0 ? (reading?.outletPressurePsi ?? null) : null,
      spilling: empty && opening > 0 && flowGpm !== 0,
      low: !low ? null : branched ? "several" : { flowGpm: flowGpm ?? 0, ratedGpm: resolvedNozzle(d.sections, d.nozzle).ratedFlowGpm },
    };
  });
}

export type PanelWater = {
  kind: "tank" | "hydrant" | "pool";
  /** At the end of the `Agua` row: "Hidrante 58 psi", "Piscina 1.5 m". */
  name: string;
  value: string;
  unit: string;
  /** The intake gauge: psi for its needle, and what its plate says. */
  intakePsi: number | null;
  intake: string;
  intakeUnit: string;
  /** What is wrong with the water, in one line; empty when nothing is. */
  warn: string;
};

export function panelWater(tree: Scenario, op: PumpOperation | undefined, tank: Tank | null, u: UnitFormatter): PanelWater {
  const { hydrant, pool } = tree.source;
  const kind = hydrant ? "hydrant" : pool ? "pool" : "tank";
  const intakePsi = kind === "tank" ? 0 : (op?.intakePsi ?? null);
  const vacuum = intakePsi !== null && intakePsi < 0;
  const intake = vacuum ? `−${psiToInchesOfMercury(-intakePsi).toFixed(1)}` : u.p(intakePsi, 0);
  const intakeUnit = vacuum ? "inHg" : u.pressure;
  const base = { kind, intakePsi, intake, intakeUnit } as const;
  if (hydrant) {
    const warn = op?.hydrantLimit === "intake-zero" || op?.hydrantLimit === "test-flow" ? hydrantLimitMessage(op.hydrantLimit, u) : "";
    return { ...base, name: "Hidrante", value: u.p(op?.hydrantPsi, 0), unit: u.pressure, warn };
  }
  if (pool) return { ...base, name: "Piscina", value: u.l(pool.liftM, 1), unit: u.length, warn: op?.poolLimit ? poolRangeMessage(op.poolLimit, u) : "" };
  if (!tank) return { ...base, name: "Sin límite", value: "", unit: "", warn: "" };
  return { ...base, name: "Tanque", value: tank.remainingGal.toFixed(0), unit: "gal", warn: tank.remainingGal === 0 ? "Tanque vacío: no sale agua" : "" };
}

/** How long the tank lasts, for its row. */
export const tankLasts = (minutes: number | null, totalFlow: number | null) =>
  totalFlow === 0 ? "No se gasta agua" : minutes === null || totalFlow === null ? "Sin caudal conocido" : `Alcanza para ${enduranceLabel(minutes)}`;

import { METHODS } from "../../hydraulics/references.ts";
import { streamReach } from "../../hydraulics/reach.ts";
import { reactionAt, type LineData } from "../../hydraulics/scenario.ts";
import type { SeriesResult } from "../../hydraulics/series.ts";
import type { Tank } from "../../hydraulics/tank.ts";

export type HglNode = {
  /** Coupling index: 0 is pump discharge, sections.length is nozzle inlet. */
  index: number;
  /** Horizontal distance from pump outlet, metres. */
  distanceM: number;
  /** Elevation above pump datum, metres. */
  elevationM: number;
  /** Solved gauge pressure at this coupling, psi (null if unknown/isolated). */
  pressurePsi: number | null;
  /** Total piezometric head H = elevationM + pressurePsi / k, metres above pump datum. */
  headM: number | null;
  /** Cumulative head loss (friction + appliances) from pump to this coupling, psi. */
  lossFromPumpPsi: number | null;
};

export type HglProfile = {
  psiPerMeter: number;
  pumpPsi: number | null;
  pumpHeadM: number | null;
  maxHeadM: number;
  minPressurePsi: number | null;
  minPressureJoint: number | null;
  flowing: boolean;
  nodes: HglNode[];
};

export type PinnedSnapshot = {
  label: string;
  flowGpm: number | null;
  totalFlowGpm: number | null;
  pumpPsi: number | null;
  nozzlePsi: number | null;
  frictionPsi: number | null;
  reactionLbf: number | null;
  /** Horizontal reach at nozzle height, only where a published table backs it (MODEL.md §3.14). */
  reachM: number | null;
  /** The drawn stream's size, whatever backs it; never shown as a number. */
  levelSpanM: number;
  aimDeg: number;
  nozzleDistanceM: number;
  nozzleElevationM: number;
  hgl: HglNode[];
  pumpPoint: { flowGpm: number; pressurePsi: number } | null;
};

export type CompareDelta = {
  flowGpm: number | null;
  flowPct: number | null;
  totalFlowGpm: number | null;
  pumpPsi: number | null;
  nozzlePsi: number | null;
  frictionPsi: number | null;
  reactionLbf: number | null;
  reachM: number | null;
};

export type CliffSeverity = "active" | "approaching";
export type CliffTarget = "pump" | "nozzle" | "tank" | { kind: "joint"; index: number };

export type OperatingCliff =
  | { code: "governor-ceiling"; severity: CliffSeverity; target: "pump"; marginPsi: number | null; maxRpm: number }
  | { code: "hydrant-zero-intake"; severity: CliffSeverity; target: "pump"; intakePsi: number | null }
  | { code: "pool-envelope"; severity: CliffSeverity; target: "pump"; liftM: number }
  | { code: "step-350"; severity: CliffSeverity; target: "pump"; flowGpm: number; stepGpm: number }
  | { code: "high-point"; severity: CliffSeverity; target: { kind: "joint"; index: number }; pressurePsi: number | null }
  | { code: "nozzle-under-rated"; severity: "active"; target: "nozzle"; nozzlePsi: number; ratedPsi: number }
  | { code: "automatic-under-pumped"; severity: "active"; target: "nozzle"; flowGpm: number; maxFlowGpm: number; nozzlePsi: number }
  | { code: "tank-low"; severity: CliffSeverity; target: "tank"; remainingGal: number; capacityGal: number };

function cumulativeDistances(line: LineData, distancesM?: readonly number[]): number[] {
  const expected = line.sections.length + 1;
  if (distancesM && distancesM.length === expected) return [...distancesM];
  const out = [0];
  let acc = 0;
  for (const s of line.sections) {
    acc += s.lengthM;
    out.push(acc);
  }
  return out;
}

/**
 * Pure Hydraulic Grade Line profile for one solved line.
 * Uses the active method's exact hydrostatic factor `psiPerMeterOfHeight`
 * (MODEL.md §3.2): H_i = z_i + P_i / k.
 */
export function hglProfile(
  line: LineData,
  result: SeriesResult,
  distancesM?: readonly number[],
): HglProfile {
  const psiPerMeter = METHODS[line.methodId].psiPerMeterOfHeight;
  const dists = cumulativeDistances(line, distancesM);
  const unavailable = result.pump?.pressurePsi === null && result.pump?.status !== "empty";
  const pumpPsi = unavailable ? null : (result.nodes[0]?.pressurePsi ?? null);
  const pumpHeadM = pumpPsi === null ? null : pumpPsi / psiPerMeter;

  const nodes: HglNode[] = [];
  let maxHeadM = pumpHeadM ?? 0;
  let minPressurePsi: number | null = null;
  let minPressureJoint: number | null = null;

  for (let i = 0; i <= line.sections.length; i++) {
    const elevationM = i === 0 ? 0 : line.sections[i - 1].endElevationM;
    const rawPsi = unavailable ? null : (result.nodes[i]?.pressurePsi ?? null);
    const pressurePsi = rawPsi !== null && Number.isFinite(rawPsi) ? rawPsi : null;
    const headM = pressurePsi === null ? null : elevationM + pressurePsi / psiPerMeter;
    const lossFromPumpPsi = pumpHeadM !== null && headM !== null ? (pumpHeadM - headM) * psiPerMeter : null;
    if (headM !== null && headM > maxHeadM) maxHeadM = headM;
    if (elevationM > maxHeadM) maxHeadM = elevationM;
    if (i > 0 && pressurePsi !== null && (minPressurePsi === null || pressurePsi < minPressurePsi)) {
      minPressurePsi = pressurePsi;
      minPressureJoint = i;
    }
    nodes.push({
      index: i,
      distanceM: dists[i] ?? 0,
      elevationM,
      pressurePsi,
      headM,
      lossFromPumpPsi,
    });
  }

  return {
    psiPerMeter,
    pumpPsi,
    pumpHeadM,
    maxHeadM,
    minPressurePsi,
    minPressureJoint,
    flowing: result.state === "flowing" && !unavailable,
    nodes,
  };
}

/** Captures an immutable operating snapshot for A/B ghost comparison. */
export function captureSnapshot(
  label: string,
  line: LineData,
  result: SeriesResult,
  pumpResult: SeriesResult,
  totalFlowGpm: number | null,
  distancesM?: readonly number[],
): PinnedSnapshot {
  const unavailable = pumpResult.pump?.pressurePsi === null && pumpResult.pump?.status !== "empty";
  const hasLine = line.sections.length > 0;
  const flowing = hasLine && result.state === "flowing" && !unavailable;
  const flowGpm = !hasLine || unavailable ? null : flowing ? result.flowGpm : 0;
  const pumpPsi = unavailable ? null : (pumpResult.pump ? pumpResult.pump.pressurePsi : line.source.pressurePsi);
  const nozzlePsi = !hasLine || unavailable ? null : result.nozzlePressurePsi;
  const frictionPsi = !hasLine || unavailable
    ? null
    : flowing
      ? result.terms.filter((t) => t.lawId === "hose.friction").reduce((sum, t) => sum + t.valuePsi, 0)
      : 0;
  const reaction = hasLine && !unavailable
    ? reactionAt(line, { flowGpm: flowGpm ?? 0, nozzlePressurePsi: nozzlePsi }, line.methodId)
    : null;
  const reach = hasLine && flowing && nozzlePsi !== null
    ? streamReach(line.nozzle, result.flowGpm, nozzlePsi)
    : null;
  const profile = hglProfile(line, result, distancesM);
  const lastNode = profile.nodes.at(-1);
  const pumpPoint = pumpResult.pump && pumpResult.pump.flowGpm !== null && pumpResult.pump.pressurePsi !== null
    ? { flowGpm: pumpResult.pump.flowGpm, pressurePsi: pumpResult.pump.pressurePsi }
    : null;

  return {
    label,
    flowGpm,
    totalFlowGpm: unavailable ? null : totalFlowGpm,
    pumpPsi,
    nozzlePsi,
    frictionPsi,
    reactionLbf: reaction ? (flowing ? reaction.lbf : 0) : null,
    reachM: reach?.fitted ? reach.reachM : null,
    levelSpanM: reach?.levelSpanM ?? 0,
    aimDeg: line.nozzle.aimDeg,
    nozzleDistanceM: lastNode?.distanceM ?? 0,
    nozzleElevationM: lastNode?.elevationM ?? 0,
    hgl: profile.nodes,
    pumpPoint,
  };
}

const diff = (a: number | null, b: number | null): number | null =>
  a === null || b === null ? null : b - a;

/** Signed deltas from pinned reference A to live state B (B - A). */
export function compareSnapshots(a: PinnedSnapshot, b: PinnedSnapshot): CompareDelta {
  const flowGpm = diff(a.flowGpm, b.flowGpm);
  const flowPct = flowGpm !== null && a.flowGpm !== null && a.flowGpm > 0
    ? (flowGpm / a.flowGpm) * 100
    : null;
  return {
    flowGpm,
    flowPct,
    totalFlowGpm: diff(a.totalFlowGpm, b.totalFlowGpm),
    pumpPsi: diff(a.pumpPsi, b.pumpPsi),
    nozzlePsi: diff(a.nozzlePsi, b.nozzlePsi),
    frictionPsi: diff(a.frictionPsi, b.frictionPsi),
    reactionLbf: diff(a.reactionLbf, b.reactionLbf),
    reachM: diff(a.reachM, b.reachM),
  };
}

/**
 * Real active or approaching physical/model limits for the current operating point.
 * Never fabricates limits not grounded in the solver's outputs.
 */
export function operatingCliffs(
  line: LineData,
  result: SeriesResult,
  pumpResult: SeriesResult,
  tank: Tank | null = null,
): OperatingCliff[] {
  const cliffs: OperatingCliff[] = [];
  const op = pumpResult.pump;
  const pump = line.source.pump;

  // 1. Governor ceiling (active when limited, approaching within 15 psi of ceiling curve)
  if (op && pump) {
    if (op.status === "limited") {
      cliffs.push({ code: "governor-ceiling", severity: "active", target: "pump", marginPsi: 0, maxRpm: pump.curve.maxRpm });
    } else if (op.status === "holding" && op.pressurePsi !== null && op.flowGpm !== null && op.curve.length >= 2) {
      const q = op.flowGpm;
      const hi = op.curve.findIndex((pt) => pt.flowGpm >= q);
      if (hi >= 0) {
        const pCeil = hi === 0
          ? op.curve[0].pressurePsi
          : op.curve[hi - 1].pressurePsi + ((q - op.curve[hi - 1].flowGpm) / (op.curve[hi].flowGpm - op.curve[hi - 1].flowGpm)) * (op.curve[hi].pressurePsi - op.curve[hi - 1].pressurePsi);
        const marginPsi = pCeil - op.pressurePsi;
        if (marginPsi >= 0 && marginPsi <= 15) {
          cliffs.push({ code: "governor-ceiling", severity: "approaching", target: "pump", marginPsi, maxRpm: pump.curve.maxRpm });
        }
      }
    }
  }

  // 2. Hydrant zero-gauge intake cliff
  if (op && line.source.hydrant) {
    const intakePsi = op.intakePsi ?? null;
    if (op.hydrantLimit === "intake-zero") {
      cliffs.push({ code: "hydrant-zero-intake", severity: "active", target: "pump", intakePsi });
    } else if (intakePsi !== null && intakePsi <= 10 && op.status !== "stopped") {
      cliffs.push({ code: "hydrant-zero-intake", severity: "approaching", target: "pump", intakePsi });
    }
  }

  // 3. Primed-pool draft envelope / high lift
  if (op && line.source.pool) {
    if (op.poolLimit) {
      cliffs.push({ code: "pool-envelope", severity: "active", target: "pump", liftM: line.source.pool.liftM });
    } else if (line.source.pool.liftM >= 2.5 && op.status !== "stopped") {
      cliffs.push({ code: "pool-envelope", severity: "approaching", target: "pump", liftM: line.source.pool.liftM });
    }
  }

  // 4. Stepped 350 gpm appliance rule (MODEL.md §2, §3.10)
  const stepRule = METHODS[line.methodId].fittingStep;
  const gapIssue = result.issues.find((i) => i.code === "allowance-gap");
  const activeStepGpm =
    result.unsatisfied?.stepGpm ?? pumpResult.unsatisfied?.stepGpm ?? gapIssue?.step?.aboveGpm ?? null;
  if (activeStepGpm !== null) {
    cliffs.push({
      code: "step-350",
      severity: "active",
      target: "pump",
      flowGpm: activeStepGpm,
      stepGpm: activeStepGpm,
    });
  } else if (stepRule && result.state === "flowing") {
    let approachingFlow: number | null = null;
    for (const t of result.terms) {
      if (t.lawId !== "appliance.step") continue;
      const q = t.inputs.flowGpm;
      if (Math.abs(q - stepRule.aboveGpm) <= stepRule.aboveGpm * 0.15) {
        if (
          approachingFlow === null ||
          Math.abs(q - stepRule.aboveGpm) < Math.abs(approachingFlow - stepRule.aboveGpm)
        ) {
          approachingFlow = q;
        }
      }
    }
    if (approachingFlow !== null) {
      cliffs.push({
        code: "step-350",
        severity: "approaching",
        target: "pump",
        flowGpm: approachingFlow,
        stepGpm: stepRule.aboveGpm,
      });
    }
  }

  // 5. High-point collapse / low coupling pressure
  if (line.sections.length > 0) {
    if (result.state === "no-pressure") {
      let highestIdx = 1;
      let highestM = -Infinity;
      line.sections.forEach((s, i) => {
        if (s.endElevationM > highestM) { highestM = s.endElevationM; highestIdx = i + 1; }
      });
      cliffs.push({ code: "high-point", severity: "active", target: { kind: "joint", index: highestIdx }, pressurePsi: 0 });
    } else if (result.state === "flowing") {
      let lowestIdx: number | null = null;
      let lowestPsi = Infinity;
      for (let i = 1; i < line.sections.length; i++) {
        const p = result.nodes[i]?.pressurePsi;
        if (p !== null && p !== undefined && Number.isFinite(p) && p < lowestPsi) {
          lowestPsi = p;
          lowestIdx = i;
        }
      }
      if (lowestIdx !== null && lowestPsi < 8) {
        cliffs.push({ code: "high-point", severity: "approaching", target: { kind: "joint", index: lowestIdx }, pressurePsi: lowestPsi });
      }
    }
  }

  // 6. Rated nozzle significantly under-pumped (< 95% rated NP) or automatic nozzle starved while holding NP_set
  if (
    line.sections.length > 0 &&
    line.nozzle.design !== "open-end" &&
    result.state === "flowing" &&
    result.nozzlePressurePsi !== null
  ) {
    if (
      line.nozzle.kind === "automatic" &&
      line.nozzle.maxFlowGpm !== undefined &&
      result.nozzlePressurePsi >= line.nozzle.ratedPressurePsi * 0.95 &&
      result.flowGpm < line.nozzle.maxFlowGpm * 0.6
    ) {
      cliffs.push({
        code: "automatic-under-pumped",
        severity: "active",
        target: "nozzle",
        flowGpm: result.flowGpm,
        maxFlowGpm: line.nozzle.maxFlowGpm,
        nozzlePsi: result.nozzlePressurePsi,
      });
    } else if (result.nozzlePressurePsi < line.nozzle.ratedPressurePsi * 0.95) {
      cliffs.push({
        code: "nozzle-under-rated",
        severity: "active",
        target: "nozzle",
        nozzlePsi: result.nozzlePressurePsi,
        ratedPsi: line.nozzle.ratedPressurePsi,
      });
    }
  }

  // 7. Finite tank empty or below 20%
  if (tank && !line.source.hydrant && !line.source.pool) {
    if (tank.remainingGal <= 0) {
      cliffs.push({ code: "tank-low", severity: "active", target: "tank", remainingGal: 0, capacityGal: tank.capacityGal });
    } else if (tank.remainingGal < tank.capacityGal * 0.2) {
      cliffs.push({ code: "tank-low", severity: "approaching", target: "tank", remainingGal: tank.remainingGal, capacityGal: tank.capacityGal });
    }
  }

  return cliffs;
}

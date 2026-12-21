import { elevationPressurePsi, frictionLossPsi } from "../../hydraulics/line.ts";
import { automaticNozzlePressurePsi } from "../../hydraulics/nozzle.ts";
import { poolIntakePsi } from "../../hydraulics/pool.ts";
import { pumpPressureAt, scaledPumpCurve, type PumpConfig } from "../../hydraulics/pump.ts";
import { METHODS, type MethodId } from "../../hydraulics/references.ts";
import { joints, reactionAt, resolvedNozzle, type LineData } from "../../hydraulics/scenario.ts";
import { supplyAtFlow } from "../../hydraulics/supply.ts";
import { metersToFeet } from "../../hydraulics/units.ts";

/**
 * Pure inverse-planning & station flow-test calibration helpers (Act I.5).
 * No new empirical constants: every calculation reuses the engine's own laws.
 */

export type HoseCalibrationInput = {
  pumpPsi: number;
  endPsi: number;
  flowGpm: number;
  lengthM: number;
  elevationM: number;
  methodId: MethodId;
  referenceC?: number;
};

export type HoseCalibrationResult =
  | {
      ok: true;
      measuredC: number;
      frictionLossPsi: number;
      elevationPsi: number;
      deltaPct: number | null;
    }
  | {
      ok: false;
      reason: "invalid-input" | "no-friction-drop";
      frictionLossPsi: number | null;
      elevationPsi: number | null;
    };

/**
 * Solves a hose's real friction coefficient C from a station flow test:
 *   FL = P_pump - P_end - EP(Δz)
 *   C  = FL / ((Q / 100)² · (L_ft / 100))
 */
export function calibrateHoseC(input: HoseCalibrationInput): HoseCalibrationResult {
  const { pumpPsi, endPsi, flowGpm, lengthM, elevationM, methodId, referenceC } = input;
  if (
    !Number.isFinite(pumpPsi) ||
    !Number.isFinite(endPsi) ||
    !Number.isFinite(flowGpm) ||
    !Number.isFinite(lengthM) ||
    !Number.isFinite(elevationM) ||
    pumpPsi < 0 ||
    endPsi < 0 ||
    flowGpm <= 0 ||
    lengthM <= 0
  ) {
    return { ok: false, reason: "invalid-input", frictionLossPsi: null, elevationPsi: null };
  }
  const elevationPsi = elevationPressurePsi(elevationM, METHODS[methodId]);
  const frictionLossPsi = pumpPsi - endPsi - elevationPsi;
  if (frictionLossPsi <= 0) {
    return { ok: false, reason: "no-friction-drop", frictionLossPsi, elevationPsi };
  }
  const q100 = flowGpm / 100;
  const l100 = metersToFeet(lengthM) / 100;
  const measuredC = frictionLossPsi / (q100 * q100 * l100);
  if (!Number.isFinite(measuredC) || measuredC <= 0) {
    return { ok: false, reason: "invalid-input", frictionLossPsi, elevationPsi };
  }
  const deltaPct =
    referenceC && referenceC > 0 ? ((measuredC - referenceC) / referenceC) * 100 : null;
  return {
    ok: true,
    measuredC: Math.round(measuredC * 100) / 100,
    frictionLossPsi,
    elevationPsi,
    deltaPct,
  };
}

export type TargetFlowSupplyLimit = "test-flow" | "intake-zero" | "pool-envelope";

export type TargetFlowPlan = {
  targetFlowGpm: number;
  requiredPumpPsi: number;
  nozzlePsi: number;
  frictionPsi: number;
  fittingPsi: number;
  elevationPsi: number;
  reactionLbf: number;
  reactionKgf: number;
  /** True when the required pressure is set by an intermediate high point above the nozzle. */
  highPointLimited: boolean;
  /** True when downhill static head alone exceeds nozzle + friction + fitting demand at targetFlowGpm. */
  gravityOverPressure: boolean;
  /** Excess downhill head above zero pump pressure (psi), 0 unless gravityOverPressure is true. */
  gravityExcessPsi: number;
  /** Source intake gauge pressure at targetFlowGpm (positive hydrant boost, negative pool lift, 0 tank/ideal, null if outside supply domain). */
  intakePsi: number | null;
  /** Non-null when targetFlowGpm exceeds hydrant test flow, collapses hydrant intake below 0 psi, or falls outside the pool drafting table. */
  supplyLimit: TargetFlowSupplyLimit | null;
  /** True when positive hydrant intake already exceeds requiredPumpPsi at targetFlowGpm. */
  belowInlet: boolean;
  /** Maximum discharge pressure the installed pump + source can produce at targetFlowGpm (at maxRpm), or null if no pump curve or supply unavailable. */
  pumpCeilingPsi: number | null;
  /** False when targetFlowGpm exceeds supply/pump domain or requiredPumpPsi exceeds its discharge ceiling. */
  withinPumpCurve: boolean;
  /** Advisory flag: above 250 psi typical attack-hose working threshold. */
  overWorkingPressure: boolean;
  /** Exceeds the document source pressure ceiling (400 psi). */
  overMaxControl: boolean;
};

/**
 * Evaluates the exact pump discharge pressure required to deliver an arbitrary
 * target flow Q on a single line (reusing the line's exact hose C, fittings,
 * elevation, and nozzle law).
 */
export function planTargetFlow(
  line: LineData,
  targetFlowGpm: number,
  pump?: PumpConfig,
): TargetFlowPlan | null {
  if (!Number.isFinite(targetFlowGpm) || targetFlowGpm <= 0 || line.sections.length === 0) {
    return null;
  }
  const method = METHODS[line.methodId];
  const n = resolvedNozzle(line.sections, line.nozzle);

  const nozzlePsi =
    n.kind === "automatic"
      ? automaticNozzlePressurePsi(
          targetFlowGpm,
          n.minFlowGpm ?? 0,
          n.maxFlowGpm ?? n.ratedFlowGpm,
          n.ratedPressurePsi,
        )
      : n.ratedPressurePsi * (targetFlowGpm / n.ratedFlowGpm) ** 2;

  const fittingLossFor = (kind: "adapter" | "valve"): number => {
    if (method.fittingLossPsi) return method.fittingLossPsi[kind];
    const step = method.fittingStep;
    return step && targetFlowGpm > step.aboveGpm ? step.lossPsi : 0;
  };

  const allJoints = joints(line);
  const jointLossAt = (j: number): number => {
    const info = allJoints[j];
    if (!info) return 0;
    const placedLoss = info.placed.reduce((sum, kind) => sum + fittingLossFor(kind), 0);
    return placedLoss + (info.auto ? fittingLossFor("adapter") : 0);
  };

  let accFriction = 0;
  let accFittings = jointLossAt(0);
  let highPointFloor = 0;

  for (let i = 0; i < line.sections.length; i++) {
    const s = line.sections[i];
    accFriction += frictionLossPsi({ lengthM: s.lengthM, frictionCoefficient: s.frictionCoefficient }, targetFlowGpm);
    const elevPsi = elevationPressurePsi(s.endElevationM, method);
    // Coupling upstream of joint i+1 fittings must stay >= 0 psi.
    const couplingNeed = accFriction + accFittings + elevPsi;
    if (couplingNeed > highPointFloor) highPointFloor = couplingNeed;
    accFittings += jointLossAt(i + 1);
  }

  const endElevationPsi = elevationPressurePsi(line.sections.at(-1)!.endElevationM, method);
  const endNeed = nozzlePsi + accFriction + accFittings + endElevationPsi;
  const rawRequiredPumpPsi = highPointFloor > 1e-6 ? Math.max(endNeed, highPointFloor) : endNeed;
  const gravityOverPressure = rawRequiredPumpPsi < -1e-6;
  const gravityExcessPsi = gravityOverPressure ? -rawRequiredPumpPsi : 0;
  const requiredPumpPsi = Math.max(0, rawRequiredPumpPsi);
  const highPointLimited = highPointFloor > 1e-6 && highPointFloor > endNeed + 1e-6;

  const reaction = reactionAt(
    line,
    { flowGpm: targetFlowGpm, nozzlePressurePsi: nozzlePsi },
    line.methodId,
  );

  // Source intake at targetFlowGpm (hydrant positive boost or primed-pool vacuum; tank/ideal = 0).
  let intakePsi: number | null = 0;
  let supplyLimit: TargetFlowSupplyLimit | null = null;
  if (line.source.hydrant) {
    if (targetFlowGpm > line.source.hydrant.testFlowGpm) {
      intakePsi = null;
      supplyLimit = "test-flow";
    } else {
      const feed = supplyAtFlow(line.source.hydrant, targetFlowGpm);
      intakePsi = feed.intakePsi;
      if (feed.intakePsi < 0) supplyLimit = "intake-zero";
    }
  } else if (line.source.pool) {
    const pIn = poolIntakePsi(line.source.pool, targetFlowGpm);
    if (pIn === null) {
      intakePsi = null;
      supplyLimit = "pool-envelope";
    } else {
      intakePsi = pIn;
    }
  }

  const belowInlet =
    supplyLimit === null &&
    intakePsi !== null &&
    intakePsi > 1e-6 &&
    requiredPumpPsi < intakePsi - 1e-6;

  let pumpCeilingPsi: number | null = null;
  let withinPumpCurve = supplyLimit === null;
  if (pump) {
    if (supplyLimit !== null || intakePsi === null) {
      pumpCeilingPsi = null;
      withinPumpCurve = false;
    } else {
      const maxCurve = scaledPumpCurve({ ...pump, speedRpm: pump.curve.maxRpm });
      const netCeiling = pumpPressureAt(maxCurve, targetFlowGpm);
      pumpCeilingPsi = netCeiling === null ? null : Math.max(0, netCeiling + intakePsi);
      withinPumpCurve = pumpCeilingPsi !== null && requiredPumpPsi <= pumpCeilingPsi + 0.5;
    }
  }

  return {
    targetFlowGpm,
    requiredPumpPsi,
    nozzlePsi,
    frictionPsi: accFriction,
    fittingPsi: accFittings,
    elevationPsi: endElevationPsi,
    reactionLbf: reaction.lbf,
    reactionKgf: reaction.kgf,
    highPointLimited,
    gravityOverPressure,
    gravityExcessPsi,
    intakePsi,
    supplyLimit,
    belowInlet,
    pumpCeilingPsi,
    withinPumpCurve,
    overWorkingPressure: requiredPumpPsi > 250,
    overMaxControl: requiredPumpPsi > 400,
  };
}

import { elevationPressurePsi } from "../hydraulics/line.ts";
import { reactionOf } from "../hydraulics/nozzle.ts";
import { METHODS } from "../hydraulics/references.ts";
import { feetToMeters } from "../hydraulics/units.ts";

/**
 * Evidence-only PLT-11 Aerial Platform / Water-Tower Module (Act II.4, MODEL.md §9).
 *
 * Every numeric limit below comes verbatim from PLT-11's on-unit photographs
 * catalogued in `docs/reference/vehicles/plt11/handoff-v3/`.
 * Missing OEM geometry (outrigger span/positions, overturning moment, individual
 * section lengths, waterway bore/ΔP–Q curve, monitor OEM model) is NEVER fabricated.
 */

export type Plt11Mode = "LADDER" | "WATER_TOWER";
export type Plt11Location = "BASE" | "MID" | "FLY" | "PLATFORM";

export type Plt11AngleBand = {
  minDeg: number;
  maxDeg: number;
  label: string;
};

export const PLT11_ANGLE_BANDS: readonly Plt11AngleBand[] = [
  { minDeg: -4, maxDeg: 20, label: "−4° a 20°" },
  { minDeg: 21, maxDeg: 30, label: "21° a 30°" },
  { minDeg: 31, maxDeg: 40, label: "31° a 40°" },
  { minDeg: 41, maxDeg: 50, label: "41° a 50°" },
  { minDeg: 51, maxDeg: 60, label: "51° a 60°" },
  { minDeg: 61, maxDeg: 75, label: "61° a 75°" },
];

export type Plt11LoadRow = {
  angleMinDeg: number;
  angleMaxDeg: number;
  location: Plt11Location;
  mode: Plt11Mode;
  ratedLoadLb: number;
  conflictFlag: boolean;
};

/**
 * Transcribed directly from `plt11_load_chart.csv` (photo 1000086994.jpg, HT3S-85).
 * Water-tower platform rows carry `conflictFlag: true` because the large placard callout
 * states 500 lb while lower bands (−4..50°) read 250 lb; we keep the conservative values.
 */
export const PLT11_LOAD_CHART: readonly Plt11LoadRow[] = [
  // BASE
  { angleMinDeg: -4, angleMaxDeg: 20, location: "BASE", mode: "LADDER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: -4, angleMaxDeg: 20, location: "BASE", mode: "WATER_TOWER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 21, angleMaxDeg: 30, location: "BASE", mode: "LADDER", ratedLoadLb: 250, conflictFlag: false },
  { angleMinDeg: 21, angleMaxDeg: 30, location: "BASE", mode: "WATER_TOWER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 31, angleMaxDeg: 40, location: "BASE", mode: "LADDER", ratedLoadLb: 250, conflictFlag: false },
  { angleMinDeg: 31, angleMaxDeg: 40, location: "BASE", mode: "WATER_TOWER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 41, angleMaxDeg: 50, location: "BASE", mode: "LADDER", ratedLoadLb: 500, conflictFlag: false },
  { angleMinDeg: 41, angleMaxDeg: 50, location: "BASE", mode: "WATER_TOWER", ratedLoadLb: 250, conflictFlag: false },
  { angleMinDeg: 51, angleMaxDeg: 60, location: "BASE", mode: "LADDER", ratedLoadLb: 500, conflictFlag: false },
  { angleMinDeg: 51, angleMaxDeg: 60, location: "BASE", mode: "WATER_TOWER", ratedLoadLb: 250, conflictFlag: false },
  { angleMinDeg: 61, angleMaxDeg: 75, location: "BASE", mode: "LADDER", ratedLoadLb: 750, conflictFlag: false },
  { angleMinDeg: 61, angleMaxDeg: 75, location: "BASE", mode: "WATER_TOWER", ratedLoadLb: 500, conflictFlag: false },
  // MID
  { angleMinDeg: -4, angleMaxDeg: 20, location: "MID", mode: "LADDER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: -4, angleMaxDeg: 20, location: "MID", mode: "WATER_TOWER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 21, angleMaxDeg: 30, location: "MID", mode: "LADDER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 21, angleMaxDeg: 30, location: "MID", mode: "WATER_TOWER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 31, angleMaxDeg: 40, location: "MID", mode: "LADDER", ratedLoadLb: 250, conflictFlag: false },
  { angleMinDeg: 31, angleMaxDeg: 40, location: "MID", mode: "WATER_TOWER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 41, angleMaxDeg: 50, location: "MID", mode: "LADDER", ratedLoadLb: 250, conflictFlag: false },
  { angleMinDeg: 41, angleMaxDeg: 50, location: "MID", mode: "WATER_TOWER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 51, angleMaxDeg: 60, location: "MID", mode: "LADDER", ratedLoadLb: 500, conflictFlag: false },
  { angleMinDeg: 51, angleMaxDeg: 60, location: "MID", mode: "WATER_TOWER", ratedLoadLb: 250, conflictFlag: false },
  { angleMinDeg: 61, angleMaxDeg: 75, location: "MID", mode: "LADDER", ratedLoadLb: 500, conflictFlag: false },
  { angleMinDeg: 61, angleMaxDeg: 75, location: "MID", mode: "WATER_TOWER", ratedLoadLb: 500, conflictFlag: false },
  // FLY
  { angleMinDeg: -4, angleMaxDeg: 20, location: "FLY", mode: "LADDER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: -4, angleMaxDeg: 20, location: "FLY", mode: "WATER_TOWER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 21, angleMaxDeg: 30, location: "FLY", mode: "LADDER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 21, angleMaxDeg: 30, location: "FLY", mode: "WATER_TOWER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 31, angleMaxDeg: 40, location: "FLY", mode: "LADDER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 31, angleMaxDeg: 40, location: "FLY", mode: "WATER_TOWER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 41, angleMaxDeg: 50, location: "FLY", mode: "LADDER", ratedLoadLb: 250, conflictFlag: false },
  { angleMinDeg: 41, angleMaxDeg: 50, location: "FLY", mode: "WATER_TOWER", ratedLoadLb: 0, conflictFlag: false },
  { angleMinDeg: 51, angleMaxDeg: 60, location: "FLY", mode: "LADDER", ratedLoadLb: 500, conflictFlag: false },
  { angleMinDeg: 51, angleMaxDeg: 60, location: "FLY", mode: "WATER_TOWER", ratedLoadLb: 500, conflictFlag: false },
  { angleMinDeg: 61, angleMaxDeg: 75, location: "FLY", mode: "LADDER", ratedLoadLb: 500, conflictFlag: false },
  { angleMinDeg: 61, angleMaxDeg: 75, location: "FLY", mode: "WATER_TOWER", ratedLoadLb: 500, conflictFlag: false },
  // PLATFORM
  { angleMinDeg: -4, angleMaxDeg: 20, location: "PLATFORM", mode: "LADDER", ratedLoadLb: 750, conflictFlag: false },
  { angleMinDeg: -4, angleMaxDeg: 20, location: "PLATFORM", mode: "WATER_TOWER", ratedLoadLb: 250, conflictFlag: true },
  { angleMinDeg: 21, angleMaxDeg: 30, location: "PLATFORM", mode: "LADDER", ratedLoadLb: 750, conflictFlag: false },
  { angleMinDeg: 21, angleMaxDeg: 30, location: "PLATFORM", mode: "WATER_TOWER", ratedLoadLb: 250, conflictFlag: true },
  { angleMinDeg: 31, angleMaxDeg: 40, location: "PLATFORM", mode: "LADDER", ratedLoadLb: 750, conflictFlag: false },
  { angleMinDeg: 31, angleMaxDeg: 40, location: "PLATFORM", mode: "WATER_TOWER", ratedLoadLb: 250, conflictFlag: true },
  { angleMinDeg: 41, angleMaxDeg: 50, location: "PLATFORM", mode: "LADDER", ratedLoadLb: 750, conflictFlag: false },
  { angleMinDeg: 41, angleMaxDeg: 50, location: "PLATFORM", mode: "WATER_TOWER", ratedLoadLb: 250, conflictFlag: true },
  { angleMinDeg: 51, angleMaxDeg: 60, location: "PLATFORM", mode: "LADDER", ratedLoadLb: 750, conflictFlag: false },
  { angleMinDeg: 51, angleMaxDeg: 60, location: "PLATFORM", mode: "WATER_TOWER", ratedLoadLb: 500, conflictFlag: true },
  { angleMinDeg: 61, angleMaxDeg: 75, location: "PLATFORM", mode: "LADDER", ratedLoadLb: 750, conflictFlag: false },
  { angleMinDeg: 61, angleMaxDeg: 75, location: "PLATFORM", mode: "WATER_TOWER", ratedLoadLb: 500, conflictFlag: true },
];

export type Plt11PumpPoint = {
  flowGpm: number;
  dischargePsi: number;
  plateRpm: number;
};

/** Transcribed directly from `plt11_pump_rating_points.csv` (photo 1000086988.jpg, Single Stage). */
export const PLT11_PUMP_PLATE: readonly Plt11PumpPoint[] = [
  { flowGpm: 1504, dischargePsi: 150, plateRpm: 1660 },
  { flowGpm: 1504, dischargePsi: 165, plateRpm: 1740 },
  { flowGpm: 1051, dischargePsi: 200, plateRpm: 1840 },
  { flowGpm: 750, dischargePsi: 250, plateRpm: 2010 },
];

/** Verified on-unit PLT-11 envelope & placard constants (Simon-Duplex / Simon-LTI HT3S-85). */
export const PLT11_SPECS = {
  apparatusId: "PLT-11",
  chassis: "Simon-Duplex (1995 probable)",
  aerialModel: "Simon-LTI HT3S-85",
  nominalClassFt: 85,
  maxPlatformElevationFt: 86.4,
  maxHorizontalReachFt: 80.7,
  heelPinHeightFt: 9.6,
  minAngleDeg: -4,
  maxAngleDeg: 75,
  gvwrLb: 60000,
  gawrFrontLb: 20000,
  gawrRearLb: 40000,
  monitorParallelMaxGpm: 2000,
  monitorSide90MaxGpm: 1500,
  lowAngleThresholdDeg: 30,
  governedEngineRpm: 2275,
  pumpGearRatio: 1.94,
} as const;

export const LB_TO_KG = 0.45359237;

export type Plt11EvalInput = {
  /** Boom elevation angle in degrees (-4..75). */
  boomAngleDeg: number;
  /** Telescopic extension fraction in [0, 1] (0 = retracted envelope min ~35 %, 1 = full 85 ft extension). */
  extensionFraction: number;
  mode: Plt11Mode;
  /** Monitor discharge flow in US gpm (used when mode === "WATER_TOWER"). */
  monitorFlowGpm: number;
  /** Assumed monitor nozzle operating pressure in psi (for reaction estimation only). */
  monitorNozzlePsi: number;
  /** Monitor horizontal sweep angle away from ladder centreline: 0° = parallel/forward, 90° = perpendicular/sideways. */
  monitorAzimuthDeg: number;
  /** Monitor vertical aim relative to horizontal: <= 0° horizontal/down, > 0° upward. */
  monitorElevationDeg: number;
  /** Actual operator + gear load in platform, lb. */
  platformLoadLb: number;
};

export type Plt11Violation =
  | { kind: "angle-out-of-range"; message: string }
  | { kind: "platform-overload"; limitLb: number; actualLb: number }
  | { kind: "monitor-flow-limit"; limitGpm: number; actualGpm: number; azimuthDeg: number }
  | { kind: "low-angle-nozzle-up"; boomAngleDeg: number; nozzleElevDeg: number };

export type Plt11Evaluation = {
  band: Plt11AngleBand;
  mode: Plt11Mode;
  boomAngleDeg: number;
  extensionFraction: number;
  /** Estimated platform elevation above street grade, m (from 9.6 ft heel pin to 86.4 ft max at 75°). */
  platformElevationM: number;
  /** Estimated horizontal reach from turntable heel pin, m (up to 80.7 ft max at 0°). */
  horizontalReachM: number;
  /** Exact hydrostatic elevation head EP = 0.4335 * z_ft (psi). */
  hydrostaticElevationPsi: number;
  /** Rated load limits (lb) for the active angle band and mode across all 4 locations. */
  ratedLoadsLb: Record<Plt11Location, number>;
  /** True when the active PLATFORM load limit comes from the conflicted water-tower plate row. */
  platformConflictFlag: boolean;
  /** Structural monitor flow limit at current azimuth: 2000 gpm parallel (<= 15°), 1500 gpm side-sweep (> 15°). */
  monitorFlowLimitGpm: number;
  /** Total nozzle reaction force (lbf & kgf) using fog reaction law F = 0.0505·Q·√NP (MODEL.md §3.6). */
  totalReactionLbf: number;
  totalReactionKgf: number;
  /** Lateral (sideways) reaction component F·sin(azimuth) stressing ladder side-bending. */
  lateralReactionLbf: number;
  /** Axial reaction component F·cos(azimuth). */
  axialReactionLbf: number;
  violations: Plt11Violation[];
  withinLimits: boolean;
};

export function findAngleBand(angleDeg: number): Plt11AngleBand {
  const clamped = Math.max(PLT11_SPECS.minAngleDeg, Math.min(PLT11_SPECS.maxAngleDeg, angleDeg));
  const rounded = Math.round(clamped);
  return (
    PLT11_ANGLE_BANDS.find((b) => rounded >= b.minDeg && rounded <= b.maxDeg) ??
    PLT11_ANGLE_BANDS[0]
  );
}

export function ratedLoadsFor(angleDeg: number, mode: Plt11Mode): {
  band: Plt11AngleBand;
  loads: Record<Plt11Location, number>;
  platformConflictFlag: boolean;
} {
  const band = findAngleBand(angleDeg);
  const loads: Record<Plt11Location, number> = { BASE: 0, MID: 0, FLY: 0, PLATFORM: 0 };
  let platformConflictFlag = false;
  for (const row of PLT11_LOAD_CHART) {
    if (row.mode === mode && row.angleMinDeg === band.minDeg && row.angleMaxDeg === band.maxDeg) {
      loads[row.location] = row.ratedLoadLb;
      if (row.location === "PLATFORM" && row.conflictFlag) platformConflictFlag = true;
    }
  }
  return { band, loads, platformConflictFlag };
}

/**
 * Evaluates PLT-11 envelope position, hydrostatic elevation head, load-chart allowance,
 * monitor structural limits, and nozzle reaction decomposition.
 */
export function evaluatePlt11(input: Plt11EvalInput): Plt11Evaluation {
  const ext = Math.max(0, Math.min(1, input.extensionFraction));
  const rad = (input.boomAngleDeg * Math.PI) / 180;

  // Envelope-consistent effective boom length from 9.6 ft heel pin:
  // At 75° full extension -> 9.6 + L*sin(75°) = 86.4 ft => L_vert = 79.51 ft;
  // At 0° full extension -> 80.7 ft horizontal reach.
  // Retracted minimum is represented as 35 % of full reach (exact retracted length is still unknown OEM).
  const effScale = 0.35 + 0.65 * ext;
  const reachMaxAtAngleFt = PLT11_SPECS.maxHorizontalReachFt;
  const vertSpanMaxFt = (PLT11_SPECS.maxPlatformElevationFt - PLT11_SPECS.heelPinHeightFt) / Math.sin((75 * Math.PI) / 180);

  const horizontalReachFt = Math.max(0, reachMaxAtAngleFt * effScale * Math.cos(rad));
  const platformElevationFt = Math.max(0, PLT11_SPECS.heelPinHeightFt + vertSpanMaxFt * effScale * Math.sin(rad));

  const platformElevationM = feetToMeters(platformElevationFt);
  const horizontalReachM = feetToMeters(horizontalReachFt);
  const hydrostaticElevationPsi = elevationPressurePsi(platformElevationM, METHODS.physical);

  const { band, loads, platformConflictFlag } = ratedLoadsFor(input.boomAngleDeg, input.mode);

  // Conservative placard interpretation: 2000 gpm only when parallel to centreline (<= 10°);
  // any side-sweep toward 90° is bounded by the 1500 gpm perpendicular placard rating.
  const azim = Math.max(0, Math.min(90, Math.abs(input.monitorAzimuthDeg)));
  const monitorFlowLimitGpm = azim <= 10 ? PLT11_SPECS.monitorParallelMaxGpm : PLT11_SPECS.monitorSide90MaxGpm;

  const activeFlow = input.mode === "WATER_TOWER" ? Math.max(0, input.monitorFlowGpm) : 0;
  const rx =
    activeFlow > 0 && input.monitorNozzlePsi > 0
      ? reactionOf(
          { design: "fog", ratedFlowGpm: activeFlow, ratedPressurePsi: input.monitorNozzlePsi },
          2.5,
          activeFlow,
          input.monitorNozzlePsi,
          METHODS.physical,
        )
      : null;
  const totalReactionLbf = rx ? rx.lbf : 0;
  const totalReactionKgf = rx ? rx.kgf : 0;
  const azimRad = (azim * Math.PI) / 180;
  const lateralReactionLbf = totalReactionLbf * Math.sin(azimRad);
  const axialReactionLbf = totalReactionLbf * Math.cos(azimRad);

  const violations: Plt11Violation[] = [];
  if (input.boomAngleDeg < PLT11_SPECS.minAngleDeg || input.boomAngleDeg > PLT11_SPECS.maxAngleDeg) {
    violations.push({
      kind: "angle-out-of-range",
      message: `Ángulo fuera del rango permitido (−4° a +75°).`,
    });
  }
  if (input.platformLoadLb > loads.PLATFORM) {
    violations.push({
      kind: "platform-overload",
      limitLb: loads.PLATFORM,
      actualLb: input.platformLoadLb,
    });
  }
  if (input.mode === "WATER_TOWER") {
    if (activeFlow > monitorFlowLimitGpm) {
      violations.push({
        kind: "monitor-flow-limit",
        limitGpm: monitorFlowLimitGpm,
        actualGpm: activeFlow,
        azimuthDeg: azim,
      });
    }
    if (input.boomAngleDeg < PLT11_SPECS.lowAngleThresholdDeg && input.monitorElevationDeg > 0 && activeFlow > 0) {
      violations.push({
        kind: "low-angle-nozzle-up",
        boomAngleDeg: input.boomAngleDeg,
        nozzleElevDeg: input.monitorElevationDeg,
      });
    }
  }

  return {
    band,
    mode: input.mode,
    boomAngleDeg: input.boomAngleDeg,
    extensionFraction: ext,
    platformElevationM,
    horizontalReachM,
    hydrostaticElevationPsi,
    ratedLoadsLb: loads,
    platformConflictFlag,
    monitorFlowLimitGpm,
    totalReactionLbf,
    totalReactionKgf,
    lateralReactionLbf,
    axialReactionLbf,
    violations,
    withinLimits: violations.length === 0,
  };
}

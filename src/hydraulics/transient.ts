import {
  LITERS_PER_CUBIC_METER,
  LITERS_PER_US_GALLON,
  METERS_PER_INCH,
  PASCALS_PER_PSI,
  SECONDS_PER_MINUTE,
  STANDARD_GRAVITY,
  metersToFeet,
} from "./units.ts";

/**
 * 1D Water-Hammer Transient Teaching Solver — Method of Characteristics (MOC),
 * Wylie & Streeter (1993), Courant-exact grid (Δt = Δx / a), MODEL.md §9.
 *
 * Separate teaching lab: never mixed into steady-state solves.
 * Wave speed `a` in woven fire hose is an explicitly adjustable illustrative
 * teaching parameter (200–450 m/s typical compliant hose vs ~1100 m/s rigid
 * steel standpipe).
 */

const WATER_DENSITY_KG_M3 = 998.2;
const M3S_PER_GPM = LITERS_PER_US_GALLON / (LITERS_PER_CUBIC_METER * SECONDS_PER_MINUTE);
const PSI_PER_METER_HEAD = (WATER_DENSITY_KG_M3 * STANDARD_GRAVITY) / PASCALS_PER_PSI;
/** Approximate liquid-column vapor-pressure floor at sea level (~ -10 m head / -14.2 psig). */
const VAPOR_HEAD_M = -10.0;

export type TransientInput = {
  /** Hose / pipe length, metres. */
  lengthM: number;
  /** Inside diameter, inches. */
  diameterIn: number;
  /** Hose friction coefficient C (set 0 for frictionless Joukowsky verification). */
  frictionCoefficient: number;
  /** Upstream constant source pressure (pump/hydrant), psi. */
  pumpPsi: number;
  /** Nozzle rated flow, US gpm. */
  nozzleRatedFlowGpm: number;
  /** Nozzle rated pressure, psi. */
  nozzleRatedPsi: number;
  /** Pressure wave speed a, m/s (illustrative fire hose ~300 m/s; steel pipe ~1100 m/s). */
  waveSpeedMs: number;
  /** Linear valve/bail closure duration, seconds (0 = instantaneous). */
  closureSec: number;
  /** Total simulated window, seconds (default 4.0 s). */
  durationSec?: number;
  /** Spatial grid reaches N (default 24). */
  segments?: number;
  /** Delay before bail starts closing so the steady baseline is visible, seconds (default 0.2 s). */
  startCloseSec?: number;
};

export type TransientSample = {
  tSec: number;
  nozzlePsi: number;
  midPsi: number;
  pumpFlowGpm: number;
  nozzleFlowGpm: number;
  valveOpening: number;
  /** Pressure along the hose from pump (index 0) to nozzle (index N), psi. */
  profilePsi: number[];
};

export type TransientResult = {
  initialFlowGpm: number;
  initialVelocityMs: number;
  initialNozzlePsi: number;
  /** Critical closure time T_c = 2·L / a (seconds). Closing faster hits near-full Joukowsky surge. */
  criticalTimeSec: number;
  /** Theoretical frictionless instantaneous Joukowsky pressure rise ΔP = ρ·a·v₀ (psi). */
  joukowskySurgePsi: number;
  peakNozzlePsi: number;
  peakSurgePsi: number;
  minNozzlePsi: number;
  cavitationDetected: boolean;
  /** True when the 20,000-step safety cap ended the simulation before `durationSec`. */
  truncated: boolean;
  /** Actual simulated end time reached, seconds (equals `durationSec` unless `truncated`). */
  simulatedDurationSec: number;
  samples: TransientSample[];
};

/** Exact Joukowsky surge formula: ΔP = ρ · a · Δv (converted to psi). */
export function joukowskySurgePsi(velocityMs: number, waveSpeedMs: number): number {
  const deltaPa = WATER_DENSITY_KG_M3 * waveSpeedMs * Math.max(0, velocityMs);
  return deltaPa / PASCALS_PER_PSI;
}

export function simulateWaterHammer(input: TransientInput): TransientResult {
  if (!Number.isFinite(input.nozzleRatedFlowGpm) || input.nozzleRatedFlowGpm <= 0) {
    throw new RangeError(`nozzleRatedFlowGpm must be a finite positive number (got ${input.nozzleRatedFlowGpm})`);
  }
  if (!Number.isFinite(input.nozzleRatedPsi) || input.nozzleRatedPsi <= 0) {
    throw new RangeError(`nozzleRatedPsi must be a finite positive number (got ${input.nozzleRatedPsi})`);
  }
  const lengthM = Math.max(1, input.lengthM);
  const diameterIn = Math.max(0.5, input.diameterIn);
  const frictionC = Math.max(0, input.frictionCoefficient);
  const pumpPsi = Math.max(1, input.pumpPsi);
  const waveSpeedMs = Math.max(50, Math.min(1480, input.waveSpeedMs));
  const closureSec = Math.max(0, input.closureSec);
  const startCloseSec = Math.max(0, input.startCloseSec ?? 0.2);
  const durationSec = Math.max(startCloseSec + closureSec + 1.5, input.durationSec ?? 4.0);
  const N = Math.max(8, Math.min(64, Math.round(input.segments ?? 24)));

  // Pipe geometry & characteristic impedance B = a / (g · A)
  const dM = diameterIn * METERS_PER_INCH;
  const areaM2 = (Math.PI / 4) * dM * dM;
  const B = waveSpeedMs / (STANDARD_GRAVITY * areaM2);

  // Exact steady-state flow at t = 0
  const rHosePsi = (frictionC * (metersToFeet(lengthM) / 100)) / 100 ** 2;
  const rNozPsi = input.nozzleRatedPsi / input.nozzleRatedFlowGpm ** 2;
  const q0Gpm = Math.sqrt(pumpPsi / (rHosePsi + rNozPsi));
  const q0M3s = q0Gpm * M3S_PER_GPM;
  const v0Ms = q0M3s / areaM2;
  const pNoz0Psi = rNozPsi * q0Gpm * q0Gpm;

  const hPumpM = pumpPsi / PSI_PER_METER_HEAD;
  const rReach = (rHosePsi / (PSI_PER_METER_HEAD * M3S_PER_GPM * M3S_PER_GPM)) / N;
  const eNoz = (input.nozzleRatedFlowGpm * M3S_PER_GPM) / Math.sqrt(input.nozzleRatedPsi / PSI_PER_METER_HEAD);

  const dx = lengthM / N;
  const dt = dx / waveSpeedMs; // Courant = 1 exact
  const rawSteps = Math.ceil(durationSec / dt);
  const truncated = rawSteps > 20_000;
  const totalSteps = Math.min(20_000, rawSteps);
  const targetSamples = 160;
  const sampleStride = Math.max(1, Math.floor(totalSteps / targetSamples));

  let H = new Float64Array(N + 1);
  let Q = new Float64Array(N + 1);
  let Hnext = new Float64Array(N + 1);
  let Qnext = new Float64Array(N + 1);

  for (let i = 0; i <= N; i++) {
    H[i] = hPumpM - i * rReach * q0M3s * q0M3s;
    Q[i] = q0M3s;
  }

  let peakNozzlePsi = pNoz0Psi;
  let minNozzlePsi = pNoz0Psi;
  let cavitationDetected = false;
  const samples: TransientSample[] = [];
  const midIdx = Math.floor(N / 2);

  const sampleAt = (tSec: number, tau: number): TransientSample => {
    const profilePsi = new Array<number>(N + 1);
    for (let i = 0; i <= N; i++) {
      profilePsi[i] = H[i] * PSI_PER_METER_HEAD;
    }
    return {
      tSec: Math.round(tSec * 1000) / 1000,
      nozzlePsi: profilePsi[N],
      midPsi: profilePsi[midIdx],
      pumpFlowGpm: Q[0] / M3S_PER_GPM,
      nozzleFlowGpm: Q[N] / M3S_PER_GPM,
      valveOpening: tau,
      profilePsi,
    };
  };

  samples.push(sampleAt(0, 1));
  /** The highest instant since the last kept sample, so the drawn curve reaches the peak it reports. */
  let crest: TransientSample | null = null;

  for (let step = 1; step <= totalSteps; step++) {
    const t = step * dt;
    const tau =
      t <= startCloseSec
        ? 1
        : closureSec <= 0
          ? 0
          : Math.max(0, 1 - (t - startCloseSec) / closureSec);

    // Upstream reservoir boundary (i = 0): constant pump head H_0
    const cm0 = H[1] - B * Q[1] + rReach * Q[1] * Math.abs(Q[1]);
    Hnext[0] = hPumpM;
    Qnext[0] = (hPumpM - cm0) / B;

    // Interior nodes (1 <= i <= N - 1)
    for (let i = 1; i < N; i++) {
      const cp = H[i - 1] + B * Q[i - 1] - rReach * Q[i - 1] * Math.abs(Q[i - 1]);
      const cm = H[i + 1] - B * Q[i + 1] + rReach * Q[i + 1] * Math.abs(Q[i + 1]);
      let hi = 0.5 * (cp + cm);
      const qi = (cp - cm) / (2 * B);
      if (hi < VAPOR_HEAD_M) {
        hi = VAPOR_HEAD_M;
        cavitationDetected = true;
      }
      Hnext[i] = hi;
      Qnext[i] = qi;
    }

    // Downstream closing nozzle boundary (i = N)
    const cpN = H[N - 1] + B * Q[N - 1] - rReach * Q[N - 1] * Math.abs(Q[N - 1]);
    if (tau <= 1e-9 || cpN <= 0) {
      Qnext[N] = 0;
      let hN = cpN;
      if (hN < VAPOR_HEAD_M) {
        hN = VAPOR_HEAD_M;
        cavitationDetected = true;
      }
      Hnext[N] = hN;
    } else {
      const kTau = tau * eNoz;
      const k2 = kTau * kTau;
      const qN = (-k2 * B + Math.sqrt(k2 * k2 * B * B + 4 * k2 * cpN)) / 2;
      Qnext[N] = qN;
      let hN = cpN - B * qN;
      if (hN < VAPOR_HEAD_M) {
        hN = VAPOR_HEAD_M;
        cavitationDetected = true;
      }
      Hnext[N] = hN;
    }

    // Swap buffers
    const tmpH = H;
    H = Hnext;
    Hnext = tmpH;
    const tmpQ = Q;
    Q = Qnext;
    Qnext = tmpQ;

    const nozPsi = H[N] * PSI_PER_METER_HEAD;
    if (nozPsi > peakNozzlePsi) {
      peakNozzlePsi = nozPsi;
      crest = sampleAt(t, tau);
    }
    if (nozPsi < minNozzlePsi) minNozzlePsi = nozPsi;

    if (step % sampleStride === 0 || step === totalSteps) {
      if (crest && crest.nozzlePsi > H[N] * PSI_PER_METER_HEAD) samples.push(crest);
      crest = null;
      samples.push(sampleAt(t, tau));
    }
  }

  return {
    initialFlowGpm: q0Gpm,
    initialVelocityMs: v0Ms,
    initialNozzlePsi: pNoz0Psi,
    criticalTimeSec: (2 * lengthM) / waveSpeedMs,
    joukowskySurgePsi: joukowskySurgePsi(v0Ms, waveSpeedMs),
    peakNozzlePsi,
    peakSurgePsi: Math.max(0, peakNozzlePsi - pNoz0Psi),
    minNozzlePsi,
    cavitationDetected,
    truncated,
    simulatedDurationSec: Math.round(totalSteps * dt * 1000) / 1000,
    samples,
  };
}

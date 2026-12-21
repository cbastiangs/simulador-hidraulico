import { SECONDS_PER_MINUTE } from "../hydraulics/units.ts";
import {
  REFERENCE_COOLING_KW_PER_GPM,
  referenceCoolingCapacityKw,
  type EtaHeat,
} from "./absorption.ts";

/**
 * Single-compartment two-zone + flow-path fire dynamics engine (docs/MODEL.md §3.12b).
 *
 * Implements published fire-protection engineering laws:
 * - NFPA 92 Annex B / SFPE standard t² fire growth
 * - Kawagoe (1958) & Huggett (1980) ventilation-limited HRR ceiling
 * - McCaffrey, Quintiere & Harkleroad (1981) upper-layer temperature & flashover
 * - Thomas (1981) flashover HRR correlation
 * - NIST CFAST (TN 1889v1) / Karlsson & Quintiere two-zone mass & energy balance
 *   with Zukoski (1981) plume entrainment and Bernoulli hydrostatic vent flow
 *
 * Honesty contract: water application requires an explicit user-supplied `EtaHeat`
 * (no default η), models thermodynamic cooling of the upper gas layer, and exposes
 * power balance ratios without claiming certified extinguishment or safe entry.
 */

export const AMBIENT_TEMP_C = 20;
export const AMBIENT_TEMP_K = AMBIENT_TEMP_C + 273.15;
export const AMBIENT_DENSITY_KG_PER_M3 = 1.204;
export const AIR_CP_KJ_PER_KG_K = 1.005;
export const GRAVITY_M_PER_S2 = 9.80665;
export const AMBIENT_O2_MASS_FRACTION = 0.232;
/** Lower oxygen mass fraction floor for flaming combustion (SFPE Handbook / Quintiere). */
export const O2_EXTINCTION_MASS_FRACTION = 0.13;
/** Huggett (1980) heat released per kg of O2 consumed, kJ/kg O2. */
export const HUGGETT_KJ_PER_KG_O2 = 13100;
/** Standard vertical vent orifice discharge coefficient (Karlsson & Quintiere §5.2). */
export const VENT_CD = 0.68;
/** Typical convective fraction (1 - chi_r) with radiative fraction chi_r = 0.30. */
export const CONVECTIVE_FRACTION = 0.70;
/** Flashover reference upper-layer temperature rise (MQH 1981: ΔT = 500 K → ~520 °C). */
export const FLASHOVER_TEMP_C = 520;

export type T2GrowthId = "slow" | "medium" | "fast" | "ultrafast";

/** NFPA 92 Annex B t² growth coefficients α in kW/s² (1055 kW at 600, 300, 150, 75 s). */
export const T2_GROWTH_ALPHA_KW_PER_S2: Record<T2GrowthId, number> = {
  slow: 0.00293,
  medium: 0.0117,
  fast: 0.0469,
  ultrafast: 0.1876,
};

export type WallMaterialId = "gypsum" | "concrete" | "brick";

export type WallMaterial = {
  id: WallMaterialId;
  /** Thermal conductivity k, W/(m·K). */
  kWPerMK: number;
  /** Density ρ, kg/m³. */
  densityKgPerM3: number;
  /** Specific heat c, J/(kg·K). */
  specificHeatJPerKgK: number;
  /** Effective lining thickness δ, m. */
  thicknessM: number;
};

/** Published enclosure lining thermal properties (SFPE Handbook / NIST CFAST). */
export const WALL_MATERIALS: Record<WallMaterialId, WallMaterial> = {
  gypsum: {
    id: "gypsum",
    kWPerMK: 0.17,
    densityKgPerM3: 930,
    specificHeatJPerKgK: 1090,
    thicknessM: 0.016,
  },
  concrete: {
    id: "concrete",
    kWPerMK: 1.6,
    densityKgPerM3: 2400,
    specificHeatJPerKgK: 750,
    thicknessM: 0.15,
  },
  brick: {
    id: "brick",
    kWPerMK: 0.69,
    densityKgPerM3: 1600,
    specificHeatJPerKgK: 840,
    thicknessM: 0.12,
  },
};

export type NistReferenceFire = {
  id: string;
  testCode: string;
  peakHrrKw: number;
  url: string;
};

/** Open-calorimeter measured peak HRRs (MODEL.md §3.12, NIST Design Fires). */
export const NIST_REFERENCE_FIRES: readonly NistReferenceFire[] = [
  {
    id: "test017",
    testCode: "NIST Test017",
    peakHrrKw: 447,
    url: "https://www.nist.gov/el/fcd/design-fires-residential-and-office-items/test017",
  },
  {
    id: "test016",
    testCode: "NIST Test016",
    peakHrrKw: 621,
    url: "https://www.nist.gov/el/fcd/design-fires-residential-and-office-items/test016",
  },
  {
    id: "test027",
    testCode: "NIST Test027",
    peakHrrKw: 1733,
    url: "https://www.nist.gov/el/fcd/design-fires-residential-and-office-items/test027",
  },
  {
    id: "test029",
    testCode: "NIST Test029",
    peakHrrKw: 1984,
    url: "https://www.nist.gov/el/fcd/design-fires-residential-and-office-items/test029",
  },
  {
    id: "test034",
    testCode: "NIST Test034",
    peakHrrKw: 4021,
    url: "https://www.nist.gov/el/fcd/design-fires-residential-and-office-items/test034",
  },
  {
    id: "test038",
    testCode: "NIST Test038",
    peakHrrKw: 4563,
    url: "https://www.nist.gov/el/fcd/design-fires-residential-and-office-items/test038",
  },
];

export type CompartmentRoom = {
  lengthM: number;
  widthM: number;
  heightM: number;
  wallMaterial: WallMaterialId;
};

export type CompartmentVent = {
  id: string;
  kind: "door" | "window";
  widthM: number;
  sillM: number;
  soffitM: number;
  /** Fraction open in [0, 1] at t = 0. */
  openingFraction: number;
};

export type VentChangeEvent = {
  atSec: number;
  ventId: string;
  openingFraction: number;
};

export type FireSourceSpec = {
  growthId: T2GrowthId;
  /** Peak fuel-controlled HRR cap, kW. */
  peakHrrKw: number;
  /** Initial fire size at t = 0, kW (default 25 kW incipient ignition). */
  initialHrrKw?: number;
};

export type WaterAttackSpec = {
  /** Time when stream begins applying water to the compartment, s. */
  startSec: number;
  /** Solved delivered flow applied to the fire, US gpm. */
  deliveredFlowGpm: number;
  /** Total pump discharge flow for tank depletion (defaults to deliveredFlowGpm). */
  totalPumpFlowGpm?: number;
  /** Explicit user-chosen effectiveness η (no default). */
  etaHeat: EtaHeat;
  /** Onboard tank capacity in US gallons, or null when supplied by hydrant/unlimited. */
  tankCapacityGal?: number | null;
};

export type CompartmentSimulationInput = {
  room: CompartmentRoom;
  vents: CompartmentVent[];
  ventEvents?: VentChangeEvent[];
  fire: FireSourceSpec;
  attack: WaterAttackSpec;
  durationSec?: number;
  dtSec?: number;
  sampleIntervalSec?: number;
};

export type VentFlowSample = {
  id: string;
  kind: "door" | "window";
  openingFraction: number;
  neutralPlaneM: number | null;
  exhaustKgPerS: number;
  intakeKgPerS: number;
};

export type FireRegime = "fuel-controlled" | "ventilation-limited" | "oxygen-starved";

export type CompartmentSample = {
  tSec: number;
  fuelDemandKw: number;
  actualHrrKw: number;
  ventilationLimitKw: number;
  /** Declared full-vaporization water cooling capacity when active (alias of `declaredWaterCoolingKw`), kW. */
  waterCoolingKw: number;
  /** Nominal full-vaporization water cooling capacity when water is active, kW. */
  declaredWaterCoolingKw: number;
  /** Boiling-scaled actual cooling removed from the upper gas layer in the ODE, kW. */
  effectiveWaterCoolingKw: number;
  /** waterCoolingKw / actualHrrKw (null when actualHrrKw <= 0). */
  coolingRatio: number | null;
  upperTempC: number;
  mqhRefTempC: number | null;
  interfaceHeightM: number;
  oxygenFraction: number;
  regime: FireRegime;
  flashoverRisk: boolean;
  waterActive: boolean;
  tankRemainingGal: number | null;
  vents: VentFlowSample[];
};

export type CompartmentSimulationSummary = {
  floorAreaM2: number;
  volumeM3: number;
  wallAreaM2: number;
  initialVentFactor: number;
  initialVentLimitKw: number;
  thomasFlashoverKw: number;
  mqhFlashoverKw: number;
  peakTempC: number;
  peakActualHrrKw: number;
  flashoverReachedSec: number | null;
  tankEmptySec: number | null;
  finalUpperTempC: number;
  finalInterfaceM: number;
};

export type CompartmentSimulationResult = {
  lawId: "fire.two-zone";
  samples: CompartmentSample[];
  summary: CompartmentSimulationSummary;
};

function requirePositive(value: number, name: string) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be > 0, got ${value}`);
  }
}

function requireNonNegative(value: number, name: string) {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be >= 0, got ${value}`);
  }
}

function validateEta(etaHeat: EtaHeat) {
  if (!Number.isFinite(etaHeat?.value) || etaHeat.value < 0 || etaHeat.value > 1) {
    throw new RangeError(`etaHeat.value must be in [0, 1], got ${etaHeat?.value}`);
  }
  if (etaHeat.basis === "assumed") {
    if (typeof etaHeat.rationale !== "string" || !etaHeat.rationale.trim()) {
      throw new RangeError("etaHeat.rationale is required for assumed η");
    }
  } else if (etaHeat.basis === "sourced") {
    if (!etaHeat.sourceUrl?.trim() || !etaHeat.locator?.trim() || !etaHeat.applicability?.trim()) {
      throw new RangeError("sourced η requires sourceUrl, locator, and applicability");
    }
  } else {
    throw new RangeError('etaHeat.basis must be "assumed" or "sourced"');
  }
}

/** Total vertical ventilation factor Σ(A_o · √H_o) in m^(5/2) across open vents. */
export function ventilationFactor(vents: readonly CompartmentVent[]): number {
  let vf = 0;
  for (const v of vents) {
    const open = Math.max(0, Math.min(1, v.openingFraction));
    const h = Math.max(0, v.soffitM - v.sillM);
    const w = Math.max(0, v.widthM) * open;
    if (w > 0 && h > 0) {
      vf += w * h * Math.sqrt(h);
    }
  }
  return vf;
}

/** Kawagoe (1958) / Huggett (1980) stoichiometric ventilation-limited HRR ceiling, kW. */
export function ventilationLimitedHrrKw(vents: readonly CompartmentVent[]): number {
  const vf = ventilationFactor(vents);
  return 0.5 * AMBIENT_O2_MASS_FRACTION * HUGGETT_KJ_PER_KG_O2 * vf;
}

/** Conduction-limited effective wall heat-transfer coefficient h_k(t) in kW/(m²·K). */
export function effectiveConductanceKwPerM2K(materialId: WallMaterialId, elapsedSec: number): number {
  const m = WALL_MATERIALS[materialId];
  const t = Math.max(1, elapsedSec);
  const kThermalW = Math.sqrt((m.kWPerMK * m.densityKgPerM3 * m.specificHeatJPerKgK) / t);
  const steadyW = m.kWPerMK / m.thicknessM;
  return Math.max(kThermalW, steadyW) / 1000;
}

/**
 * McCaffrey, Quintiere & Harkleroad (1981) pre-flashover upper-layer temperature rise ΔT (K).
 * Returns null when ventFactor <= 0.
 */
export function mqhTemperatureRiseK(params: {
  hrrKw: number;
  ventFactor: number;
  wallAreaM2: number;
  hkKwPerM2K: number;
}): number | null {
  const { hrrKw, ventFactor, wallAreaM2, hkKwPerM2K } = params;
  if (ventFactor <= 0 || wallAreaM2 <= 0 || hkKwPerM2K <= 0) return null;
  if (hrrKw <= 0) return 0;
  return 6.85 * Math.cbrt((hrrKw * hrrKw) / (ventFactor * hkKwPerM2K * wallAreaM2));
}

/** Published flashover HRR reference thresholds: Thomas (1981) and MQH (1981, ΔT = 500 K). */
export function flashoverThresholdsKw(params: {
  wallAreaM2: number;
  ventFactor: number;
  hkKwPerM2K: number;
}): { thomasKw: number; mqhKw: number } {
  const { wallAreaM2, ventFactor, hkKwPerM2K } = params;
  const thomasKw = 7.8 * wallAreaM2 + 378 * ventFactor;
  const mqhKw = ventFactor > 0 ? 610 * Math.sqrt(hkKwPerM2K * wallAreaM2 * ventFactor) : 0;
  return { thomasKw, mqhKw };
}

/** Exact delivered flow (US gpm) needed to match target HRR at explicit effectiveness η. */
export function requiredFlowForHrrGpm(hrrKw: number, etaValue: number): number | null {
  if (!Number.isFinite(hrrKw) || hrrKw < 0 || !Number.isFinite(etaValue) || etaValue <= 0) return null;
  return hrrKw / (REFERENCE_COOLING_KW_PER_GPM * etaValue);
}

/** Exact effectiveness η required for a given flow (US gpm) to match target HRR. */
export function requiredEtaForFlow(hrrKw: number, flowGpm: number): number | null {
  if (!Number.isFinite(hrrKw) || hrrKw < 0 || !Number.isFinite(flowGpm) || flowGpm <= 0) return null;
  return hrrKw / (REFERENCE_COOLING_KW_PER_GPM * flowGpm);
}

/**
 * Integrates Bernoulli hydrostatic flow across all open vertical vents (doorways / windows)
 * and solves the floor pressure offset ΔP0 so quasi-steady mass balance holds.
 */
export function solveVentFlows(params: {
  vents: readonly CompartmentVent[];
  interfaceHeightM: number;
  upperDensityKgPerM3: number;
}): {
  perVent: VentFlowSample[];
  totalExhaustKgPerS: number;
  totalIntakeKgPerS: number;
  dp0Pa: number;
} {
  const { vents, interfaceHeightM, upperDensityKgPerM3 } = params;
  const drhoG = Math.max(0, (AMBIENT_DENSITY_KG_PER_M3 - upperDensityKgPerM3) * GRAVITY_M_PER_S2);
  const STRIPS = 24;

  const active = vents.filter(
    (v) => v.openingFraction > 1e-4 && v.widthM > 0 && v.soffitM > v.sillM,
  );
  if (active.length === 0 || drhoG < 1e-6) {
    return {
      perVent: vents.map((v) => ({
        id: v.id,
        kind: v.kind,
        openingFraction: v.openingFraction,
        neutralPlaneM: null,
        exhaustKgPerS: 0,
        intakeKgPerS: 0,
      })),
      totalExhaustKgPerS: 0,
      totalIntakeKgPerS: 0,
      dp0Pa: 0,
    };
  }

  let maxSoffitAboveLayer = 0;
  for (const v of active) {
    const above = v.soffitM - interfaceHeightM;
    if (above > maxSoffitAboveLayer) maxSoffitAboveLayer = above;
  }
  if (maxSoffitAboveLayer <= 1e-5) {
    return {
      perVent: vents.map((v) => ({
        id: v.id,
        kind: v.kind,
        openingFraction: v.openingFraction,
        neutralPlaneM: null,
        exhaustKgPerS: 0,
        intakeKgPerS: 0,
      })),
      totalExhaustKgPerS: 0,
      totalIntakeKgPerS: 0,
      dp0Pa: 0,
    };
  }

  const evalAt = (dp0: number) => {
    let totalOut = 0;
    let totalIn = 0;
    for (const v of active) {
      const w = v.widthM * Math.min(1, v.openingFraction);
      const dz = (v.soffitM - v.sillM) / STRIPS;
      for (let i = 0; i < STRIPS; i++) {
        const z = v.sillM + (i + 0.5) * dz;
        const dp = dp0 + (z > interfaceHeightM ? drhoG * (z - interfaceHeightM) : 0);
        if (dp > 0) {
          const rho = z > interfaceHeightM ? upperDensityKgPerM3 : AMBIENT_DENSITY_KG_PER_M3;
          totalOut += VENT_CD * w * Math.sqrt(2 * rho * dp) * dz;
        } else if (dp < 0) {
          totalIn += VENT_CD * w * Math.sqrt(2 * AMBIENT_DENSITY_KG_PER_M3 * -dp) * dz;
        }
      }
    }
    return { totalOut, totalIn, net: totalOut - totalIn };
  };

  // At dp0 = -drhoG * maxSoffitAboveLayer, dp <= 0 everywhere → net <= 0.
  // At dp0 = 0, dp >= 0 everywhere → net >= 0.
  let lo = -drhoG * maxSoffitAboveLayer;
  let hi = 0;
  for (let iter = 0; iter < 28; iter++) {
    const mid = 0.5 * (lo + hi);
    if (evalAt(mid).net > 0) hi = mid;
    else lo = mid;
  }
  const dp0Pa = 0.5 * (lo + hi);

  let totalExhaustKgPerS = 0;
  let totalIntakeKgPerS = 0;
  const perVent: VentFlowSample[] = vents.map((v) => {
    const open = Math.max(0, Math.min(1, v.openingFraction));
    if (open <= 1e-4 || v.widthM <= 0 || v.soffitM <= v.sillM) {
      return {
        id: v.id,
        kind: v.kind,
        openingFraction: open,
        neutralPlaneM: null,
        exhaustKgPerS: 0,
        intakeKgPerS: 0,
      };
    }
    const w = v.widthM * open;
    const dz = (v.soffitM - v.sillM) / STRIPS;
    let out = 0;
    let inp = 0;
    for (let i = 0; i < STRIPS; i++) {
      const z = v.sillM + (i + 0.5) * dz;
      const dp = dp0Pa + (z > interfaceHeightM ? drhoG * (z - interfaceHeightM) : 0);
      if (dp > 0) {
        const rho = z > interfaceHeightM ? upperDensityKgPerM3 : AMBIENT_DENSITY_KG_PER_M3;
        out += VENT_CD * w * Math.sqrt(2 * rho * dp) * dz;
      } else if (dp < 0) {
        inp += VENT_CD * w * Math.sqrt(2 * AMBIENT_DENSITY_KG_PER_M3 * -dp) * dz;
      }
    }
    totalExhaustKgPerS += out;
    totalIntakeKgPerS += inp;
    const znRaw = interfaceHeightM - dp0Pa / drhoG;
    const neutralPlaneM =
      out > 1e-5 && inp > 1e-5 ? Math.max(v.sillM, Math.min(v.soffitM, znRaw)) : null;
    return {
      id: v.id,
      kind: v.kind,
      openingFraction: open,
      neutralPlaneM,
      exhaustKgPerS: out,
      intakeKgPerS: inp,
    };
  });

  return { perVent, totalExhaustKgPerS, totalIntakeKgPerS, dp0Pa };
}

/**
 * Runs the single-compartment two-zone + flow-path ODE coupled to solved hydraulic flow
 * and onboard tank endurance.
 */
export function simulateCompartmentFire(
  input: CompartmentSimulationInput,
): CompartmentSimulationResult {
  const { room, fire, attack } = input;
  requirePositive(room.lengthM, "room.lengthM");
  requirePositive(room.widthM, "room.widthM");
  requirePositive(room.heightM, "room.heightM");
  requirePositive(fire.peakHrrKw, "fire.peakHrrKw");
  requireNonNegative(fire.initialHrrKw ?? 25, "fire.initialHrrKw");
  requireNonNegative(attack.startSec, "attack.startSec");
  requireNonNegative(attack.deliveredFlowGpm, "attack.deliveredFlowGpm");
  validateEta(attack.etaHeat);

  const durationSec = input.durationSec ?? 360;
  const dtSec = input.dtSec ?? 0.25;
  const sampleIntervalSec = input.sampleIntervalSec ?? 2;
  requirePositive(durationSec, "durationSec");
  requirePositive(dtSec, "dtSec");
  requirePositive(sampleIntervalSec, "sampleIntervalSec");

  const floorAreaM2 = room.lengthM * room.widthM;
  const volumeM3 = floorAreaM2 * room.heightM;
  const totalSurfaceM2 = 2 * floorAreaM2 + 2 * (room.lengthM + room.widthM) * room.heightM;
  const vents = input.vents.map((v) => ({ ...v }));
  const events = [...(input.ventEvents ?? [])].sort((a, b) => a.atSec - b.atSec);
  let nextEventIdx = 0;

  const openVentArea = (vs: readonly CompartmentVent[]) =>
    vs.reduce(
      (sum, v) =>
        sum +
        Math.max(0, v.widthM) *
          Math.max(0, v.soffitM - v.sillM) *
          Math.max(0, Math.min(1, v.openingFraction)),
      0,
    );

  const alpha = T2_GROWTH_ALPHA_KW_PER_S2[fire.growthId];
  const initialHrrKw = Math.min(fire.peakHrrKw, fire.initialHrrKw ?? 25);
  const fullWaterCoolingKw =
    referenceCoolingCapacityKw(attack.deliveredFlowGpm) * attack.etaHeat.value;
  const totalPumpFlowGpm = attack.totalPumpFlowGpm ?? attack.deliveredFlowGpm;

  // Initial state: thin nascent ceiling layer (2 % of room height) at ambient temperature.
  let upperTempK = AMBIENT_TEMP_K;
  let upperMassKg = Math.max(0.5, 0.02 * volumeM3 * AMBIENT_DENSITY_KG_PER_M3);
  const roomAirMassKg = volumeM3 * AMBIENT_DENSITY_KG_PER_M3;
  let o2MassKg = roomAirMassKg * AMBIENT_O2_MASS_FRACTION;
  let tankRemainingGal: number | null =
    attack.tankCapacityGal != null && Number.isFinite(attack.tankCapacityGal)
      ? Math.max(0, attack.tankCapacityGal)
      : null;

  const initialWallAreaM2 = Math.max(1, totalSurfaceM2 - openVentArea(vents));
  const initialVentFactor = ventilationFactor(vents);
  const initialVentLimitKw = ventilationLimitedHrrKw(vents);
  const refHk = effectiveConductanceKwPerM2K(room.wallMaterial, Math.min(150, durationSec));
  const initialFlashover = flashoverThresholdsKw({
    wallAreaM2: initialWallAreaM2,
    ventFactor: initialVentFactor,
    hkKwPerM2K: refHk,
  });

  const samples: CompartmentSample[] = [];
  let peakTempC = AMBIENT_TEMP_C;
  let peakActualHrrKw = 0;
  let flashoverReachedSec: number | null = null;
  let tankEmptySec: number | null = null;

  const steps = Math.ceil(durationSec / dtSec);
  const sampleEvery = Math.max(1, Math.round(sampleIntervalSec / dtSec));

  for (let step = 0; step <= steps; step++) {
    const tSec = Math.min(durationSec, step * dtSec);

    while (nextEventIdx < events.length && events[nextEventIdx].atSec <= tSec + 1e-9) {
      const ev = events[nextEventIdx++];
      const target = vents.find((v) => v.id === ev.ventId);
      if (target) target.openingFraction = Math.max(0, Math.min(1, ev.openingFraction));
    }

    const upperDensity = AMBIENT_DENSITY_KG_PER_M3 * (AMBIENT_TEMP_K / upperTempK);
    const layerDepthM = Math.max(0.05, Math.min(room.heightM - 0.05, upperMassKg / (upperDensity * floorAreaM2)));
    const interfaceHeightM = room.heightM - layerDepthM;

    const vf = ventilationFactor(vents);
    const ventLimitKw = ventilationLimitedHrrKw(vents);
    const ventFlows = solveVentFlows({
      vents,
      interfaceHeightM,
      upperDensityKgPerM3: upperDensity,
    });

    const fuelDemandKw = Math.min(fire.peakHrrKw, initialHrrKw + alpha * tSec * tSec);
    const o2Fraction = Math.max(0, Math.min(AMBIENT_O2_MASS_FRACTION, o2MassKg / roomAirMassKg));

    // Available O2 power from fresh vent air + excess compartment O2 above extinction floor.
    const excessO2Kg = Math.max(0, o2MassKg - roomAirMassKg * O2_EXTINCTION_MASS_FRACTION);
    // Stored room O2 supports combustion over a ~15 s mixing horizon; open vents supply Kawagoe ceiling.
    const storedO2PowerKw = (excessO2Kg / 15) * HUGGETT_KJ_PER_KG_O2;
    const inflowO2PowerKw = ventFlows.totalIntakeKgPerS * AMBIENT_O2_MASS_FRACTION * HUGGETT_KJ_PER_KG_O2;

    let actualHrrKw: number;
    let regime: FireRegime;
    if (vf <= 1e-4) {
      // All vents closed: fire burns stored room oxygen until oxygen-starved.
      actualHrrKw = Math.min(fuelDemandKw, storedO2PowerKw);
      regime = actualHrrKw < fuelDemandKw * 0.95 ? "oxygen-starved" : "fuel-controlled";
    } else {
      // Open vents: Kawagoe ventilation limit bounds sustained HRR, smoothed by room O2 inventory.
      const ventCapKw = Math.max(ventLimitKw, inflowO2PowerKw);
      const o2SupplyKw = Math.min(ventCapKw, inflowO2PowerKw + storedO2PowerKw);
      if (fuelDemandKw > ventLimitKw) {
        actualHrrKw = Math.min(fuelDemandKw, o2SupplyKw);
        regime = "ventilation-limited";
      } else {
        actualHrrKw = Math.min(fuelDemandKw, o2SupplyKw);
        regime = actualHrrKw < fuelDemandKw * 0.95 ? "ventilation-limited" : "fuel-controlled";
      }
    }

    const waterActive =
      tSec >= attack.startSec &&
      attack.deliveredFlowGpm > 0 &&
      (tankRemainingGal === null || tankRemainingGal > 0);
    const upperTempC = upperTempK - 273.15;
    // Smooth thermodynamic boiling transition across 95–105 °C: above 105 °C full reference
    // vaporization capacity applies; below 95 °C only liquid sensible heating (4.184 kJ/kg·K) acts.
    const sensibleFrac = Math.max(0, (4.184 * (upperTempC - AMBIENT_TEMP_C)) / 2591.5757);
    const boilBlend = Math.max(0, Math.min(1, (upperTempC - 95) / 10));
    const boilingScale = sensibleFrac + (1 - sensibleFrac) * boilBlend;
    const waterCoolingKw = waterActive ? fullWaterCoolingKw * boilingScale : 0;
    const declaredCoolingKw = waterActive ? fullWaterCoolingKw : 0;

    const wallAreaM2 = Math.max(1, totalSurfaceM2 - openVentArea(vents));
    const hk = effectiveConductanceKwPerM2K(room.wallMaterial, tSec);
    const mqhDelta = mqhTemperatureRiseK({
      hrrKw: actualHrrKw,
      ventFactor: vf,
      wallAreaM2,
      hkKwPerM2K: hk,
    });
    const mqhRefTempC = mqhDelta !== null ? AMBIENT_TEMP_C + mqhDelta : null;
    const flashoverRisk = upperTempC >= FLASHOVER_TEMP_C;

    if (upperTempC > peakTempC) peakTempC = upperTempC;
    if (actualHrrKw > peakActualHrrKw) peakActualHrrKw = actualHrrKw;
    if (flashoverRisk && flashoverReachedSec === null) flashoverReachedSec = tSec;

    if (step % sampleEvery === 0 || step === steps) {
      samples.push({
        tSec: Math.round(tSec * 100) / 100,
        fuelDemandKw,
        actualHrrKw,
        ventilationLimitKw: ventLimitKw,
        waterCoolingKw: declaredCoolingKw,
        declaredWaterCoolingKw: declaredCoolingKw,
        effectiveWaterCoolingKw: waterCoolingKw,
        coolingRatio: actualHrrKw > 1e-3 ? declaredCoolingKw / actualHrrKw : null,
        upperTempC,
        mqhRefTempC,
        interfaceHeightM,
        oxygenFraction: o2Fraction,
        regime,
        flashoverRisk,
        waterActive,
        tankRemainingGal: tankRemainingGal === null ? null : Math.round(tankRemainingGal * 10) / 10,
        vents: ventFlows.perVent,
      });
    }

    if (step === steps) break;

    // --- Advance two-zone ODE by dtSec ---
    const qConvKw = CONVECTIVE_FRACTION * actualHrrKw;

    // Zukoski (1981) plume entrainment into upper layer (kg/s), smoothly capped for stability.
    const plumeKgPerS =
      qConvKw > 0 ? 0.071 * Math.cbrt(qConvKw) * Math.pow(Math.max(0.05, interfaceHeightM), 5 / 3) : 0;

    // Upper-layer contact wall & ceiling area (minus open vent area above the interface).
    let openUpperVentArea = 0;
    for (const v of vents) {
      const open = Math.max(0, Math.min(1, v.openingFraction));
      const hAbove = Math.max(0, v.soffitM - Math.max(v.sillM, interfaceHeightM));
      openUpperVentArea += Math.max(0, v.widthM) * open * hAbove;
    }
    const upperWallAreaM2 = Math.max(
      floorAreaM2 * 0.5,
      floorAreaM2 + 2 * (room.lengthM + room.widthM) * layerDepthM - openUpperVentArea,
    );

    // Semi-implicit upper-layer energy balance (unconditionally stable, exact steady state):
    // m_u c_p (ΔT^{n+1} - ΔT^n)/dt = Q_c - Q_water - (m_p c_p + h_k A_wall_u) ΔT^{n+1}
    const heatCapKjPerK = Math.max(0.5, upperMassKg) * AIR_CP_KJ_PER_KG_K;
    const lossCoeffKwPerK = plumeKgPerS * AIR_CP_KJ_PER_KG_K + hk * upperWallAreaM2;
    const prevDeltaT = Math.max(0, upperTempK - AMBIENT_TEMP_K);
    const nextDeltaT = Math.max(
      0,
      Math.min(
        1100, // Physical upper bound for compartment gas temperature (~1120 °C)
        (heatCapKjPerK * prevDeltaT + dtSec * (qConvKw - waterCoolingKw)) /
          (heatCapKjPerK + dtSec * lossCoeffKwPerK),
      ),
    );
    upperTempK = AMBIENT_TEMP_K + nextDeltaT;

    // Update upper-layer gas mass: + plume entrainment - hot vent exhaust (clamped inside room volume).
    const nextDensity = AMBIENT_DENSITY_KG_PER_M3 * (AMBIENT_TEMP_K / upperTempK);
    const minMass = 0.02 * volumeM3 * nextDensity;
    const maxMass = 0.96 * volumeM3 * nextDensity;
    upperMassKg = Math.max(
      minMass,
      Math.min(maxMass, upperMassKg + dtSec * (plumeKgPerS - ventFlows.totalExhaustKgPerS)),
    );

    // Update compartment O2 mass inventory.
    const o2ConsumedKgPerS = actualHrrKw / HUGGETT_KJ_PER_KG_O2;
    const o2InKgPerS = ventFlows.totalIntakeKgPerS * AMBIENT_O2_MASS_FRACTION;
    const o2OutKgPerS = ventFlows.totalExhaustKgPerS * o2Fraction;
    // When open vents exist, buoyancy-driven fresh air replenishes toward ambient O2 at the vent rate.
    o2MassKg = Math.max(
      0,
      Math.min(
        roomAirMassKg * AMBIENT_O2_MASS_FRACTION,
        o2MassKg + dtSec * (o2InKgPerS - o2OutKgPerS - o2ConsumedKgPerS),
      ),
    );

    // Update onboard tank depletion.
    if (waterActive && tankRemainingGal !== null && totalPumpFlowGpm > 0) {
      tankRemainingGal = Math.max(0, tankRemainingGal - (totalPumpFlowGpm * dtSec) / SECONDS_PER_MINUTE);
      if (tankRemainingGal === 0 && tankEmptySec === null) {
        tankEmptySec = Math.round((tSec + dtSec) * 100) / 100;
      }
    }
  }

  const lastSample = samples[samples.length - 1];
  return {
    lawId: "fire.two-zone",
    samples,
    summary: {
      floorAreaM2,
      volumeM3,
      wallAreaM2: initialWallAreaM2,
      initialVentFactor,
      initialVentLimitKw,
      thomasFlashoverKw: initialFlashover.thomasKw,
      mqhFlashoverKw: initialFlashover.mqhKw,
      peakTempC,
      peakActualHrrKw,
      flashoverReachedSec,
      tankEmptySec,
      finalUpperTempC: lastSample?.upperTempC ?? AMBIENT_TEMP_C,
      finalInterfaceM: lastSample?.interfaceHeightM ?? room.heightM,
    },
  };
}

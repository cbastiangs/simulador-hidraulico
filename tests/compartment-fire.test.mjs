import assert from "node:assert/strict";
import test from "node:test";
import {
  AMBIENT_DENSITY_KG_PER_M3,
  AMBIENT_TEMP_C,
  AMBIENT_TEMP_K,
  T2_GROWTH_ALPHA_KW_PER_S2,
  effectiveConductanceKwPerM2K,
  flashoverThresholdsKw,
  mqhTemperatureRiseK,
  requiredEtaForFlow,
  requiredFlowForHrrGpm,
  simulateCompartmentFire,
  solveVentFlows,
  ventilationFactor,
  ventilationLimitedHrrKw,
} from "../src/extinguishment/compartment.ts";

const STANDARD_DOOR = {
  id: "door",
  kind: "door",
  widthM: 0.9,
  sillM: 0,
  soffitM: 2.0,
  openingFraction: 1,
};

const STANDARD_WINDOW = {
  id: "window",
  kind: "window",
  widthM: 1.2,
  sillM: 1.0,
  soffitM: 2.0,
  openingFraction: 0,
};

const EXPLICIT_ETA = {
  value: 0.2,
  basis: "assumed",
  rationale: "Benchmark sensitivity assumption (20 % of full-vaporization reference)",
};

test("Kawagoe / Huggett ventilation limit & NFPA 92 t² rates match published hand arithmetic", () => {
  // 0.9 m × 2.0 m doorway: A_o * sqrt(H_o) = 1.8 * sqrt(2) = 2.54558 m^(5/2)
  const vf = ventilationFactor([STANDARD_DOOR]);
  assert.ok(Math.abs(vf - 1.8 * Math.SQRT2) < 1e-6);

  // Kawagoe/Huggett: 0.5 * 0.232 * 13100 * 2.54558 = 3868.3 kW (~3.87 MW)
  const qVent = ventilationLimitedHrrKw([STANDARD_DOOR]);
  assert.ok(Math.abs(qVent - 0.5 * 0.232 * 13100 * vf) < 1e-6);
  assert.ok(qVent > 3800 && qVent < 3950);

  // NFPA 92 standard t² fires reach ~1055 kW at 600, 300, 150, 75 s
  assert.ok(Math.abs(T2_GROWTH_ALPHA_KW_PER_S2.slow * 600 ** 2 - 1055) < 5);
  assert.ok(Math.abs(T2_GROWTH_ALPHA_KW_PER_S2.medium * 300 ** 2 - 1055) < 5);
  assert.ok(Math.abs(T2_GROWTH_ALPHA_KW_PER_S2.fast * 150 ** 2 - 1055) < 5);
  assert.ok(Math.abs(T2_GROWTH_ALPHA_KW_PER_S2.ultrafast * 75 ** 2 - 1055) < 5);
});

test("MQH (1981) upper-layer temperature & Thomas (1981) flashover match published formulas", () => {
  // 4 m × 4 m × 2.5 m gypsum room, 0.9 m × 2.0 m open doorway, t = 150 s, Q = 1000 kW
  const vf = ventilationFactor([STANDARD_DOOR]); // 2.5456
  const wallAreaM2 = 2 * 16 + 2 * 8 * 2.5 - 1.8; // 70.2 m²
  const hk = effectiveConductanceKwPerM2K("gypsum", 150);
  // sqrt(0.17 * 930 * 1090 / 150) / 1000 = 0.03389 kW/(m²·K)
  assert.ok(Math.abs(hk - 0.03389) < 0.0002);

  const dT = mqhTemperatureRiseK({ hrrKw: 1000, ventFactor: vf, wallAreaM2, hkKwPerM2K: hk });
  assert.ok(dT !== null && Math.abs(dT - 376) < 4, `expected ~376 K, got ${dT}`);

  const fo = flashoverThresholdsKw({ wallAreaM2, ventFactor: vf, hkKwPerM2K: hk });
  // Thomas: 7.8 * 70.2 + 378 * 2.5456 = 547.56 + 962.23 = 1509.8 kW
  assert.ok(Math.abs(fo.thomasKw - 1509.8) < 2);
  // MQH: 610 * sqrt(0.03389 * 70.2 * 2.5456) = 1501.2 kW
  assert.ok(Math.abs(fo.mqhKw - 1501.2) < 10);
});

test("Bernoulli hydrostatic vent solver conserves mass (exhaust == intake) and finds neutral plane", () => {
  const upperTempK = 400 + 273.15;
  const upperDensity = AMBIENT_DENSITY_KG_PER_M3 * (AMBIENT_TEMP_K / upperTempK);
  const solved = solveVentFlows({
    vents: [STANDARD_DOOR],
    interfaceHeightM: 0.9,
    upperDensityKgPerM3: upperDensity,
  });
  assert.ok(solved.totalExhaustKgPerS > 0.3 && solved.totalExhaustKgPerS < 1.5);
  assert.ok(Math.abs(solved.totalExhaustKgPerS - solved.totalIntakeKgPerS) < 1e-4);
  const door = solved.perVent[0];
  assert.ok(door.neutralPlaneM !== null && door.neutralPlaneM > 0.9 && door.neutralPlaneM < 2.0);
});

test("two-zone steady-state temperature tracks MQH (1981) benchmark within 15 %", () => {
  const res = simulateCompartmentFire({
    room: { lengthM: 4, widthM: 4, heightM: 2.5, wallMaterial: "gypsum" },
    vents: [STANDARD_DOOR],
    fire: { growthId: "fast", peakHrrKw: 1000, initialHrrKw: 1000 },
    attack: { startSec: 999, deliveredFlowGpm: 0, etaHeat: EXPLICIT_ETA },
    durationSec: 160,
    dtSec: 0.25,
    sampleIntervalSec: 10,
  });
  const s150 = res.samples.find((s) => Math.abs(s.tSec - 150) < 1);
  assert.ok(s150.mqhRefTempC !== null);
  const relErr = Math.abs(s150.upperTempC - s150.mqhRefTempC) / s150.mqhRefTempC;
  assert.ok(
    relErr < 0.15,
    `two-zone T=${s150.upperTempC.toFixed(1)} °C vs MQH=${s150.mqhRefTempC.toFixed(1)} °C (err ${(relErr * 100).toFixed(1)}%)`,
  );
  assert.ok(s150.interfaceHeightM > 0.4 && s150.interfaceHeightM < 1.8);
});

test("door control chokes oxygen-starved fire; opening door triggers real flow-path HRR surge", () => {
  const res = simulateCompartmentFire({
    room: { lengthM: 4, widthM: 4, heightM: 2.5, wallMaterial: "gypsum" },
    vents: [{ ...STANDARD_DOOR, openingFraction: 0 }, STANDARD_WINDOW],
    ventEvents: [{ atSec: 140, ventId: "door", openingFraction: 1 }],
    fire: { growthId: "fast", peakHrrKw: 3500, initialHrrKw: 200 },
    attack: { startSec: 999, deliveredFlowGpm: 0, etaHeat: EXPLICIT_ETA },
    durationSec: 220,
    dtSec: 0.25,
    sampleIntervalSec: 5,
  });
  const choked = res.samples.find((s) => s.tSec === 130);
  const surged = res.samples.find((s) => s.tSec === 200);
  assert.equal(choked.regime, "oxygen-starved");
  assert.ok(choked.actualHrrKw < 500, `expected choked HRR < 500 kW, got ${choked.actualHrrKw}`);
  assert.ok(
    surged.actualHrrKw > choked.actualHrrKw * 3,
    `opening door should surge HRR: ${choked.actualHrrKw.toFixed(0)} → ${surged.actualHrrKw.toFixed(0)} kW`,
  );
  assert.ok(surged.upperTempC > choked.upperTempC + 150);
});

test("higher delivered flow cools upper layer more effectively; onboard tank depletion causes temperature rebound", () => {
  // Large 6 m × 5 m compartment with door + window open (~5.4 MW ventilation limit),
  // ultrafast fire reaching 5 MW well before water application at t = 120 s.
  // At explicit η = 0.15: 95 gpm provides 2.33 MW cooling (< 3.5 MW convective load),
  // whereas 250 gpm provides 6.12 MW cooling (>> 3.5 MW convective load).
  const eta15 = {
    value: 0.15,
    basis: "assumed",
    rationale: "Benchmark sensitivity comparison at 15 % effectiveness",
  };
  const base = {
    room: { lengthM: 6, widthM: 5, heightM: 2.8, wallMaterial: "gypsum" },
    vents: [STANDARD_DOOR, { ...STANDARD_WINDOW, widthM: 1.8, openingFraction: 1 }],
    fire: { growthId: "ultrafast", peakHrrKw: 5000, initialHrrKw: 100 },
    durationSec: 260,
    dtSec: 0.25,
    sampleIntervalSec: 5,
  };

  const smallLine = simulateCompartmentFire({
    ...base,
    attack: { startSec: 120, deliveredFlowGpm: 95, etaHeat: eta15, tankCapacityGal: null },
  });
  const bigLine = simulateCompartmentFire({
    ...base,
    attack: { startSec: 120, deliveredFlowGpm: 250, etaHeat: eta15, tankCapacityGal: null },
  });
  const bigLineSmallTank = simulateCompartmentFire({
    ...base,
    attack: { startSec: 120, deliveredFlowGpm: 250, etaHeat: eta15, tankCapacityGal: 250 },
  });

  // 250 gpm holds the upper gas layer dramatically cooler than 95 gpm at t = 170 s
  const t170Small = smallLine.samples.find((s) => s.tSec === 170);
  const t170Big = bigLine.samples.find((s) => s.tSec === 170);
  assert.ok(
    t170Big.upperTempC + 150 < t170Small.upperTempC,
    `expected 250 gpm (${t170Big.upperTempC.toFixed(0)} °C) << 95 gpm (${t170Small.upperTempC.toFixed(0)} °C)`,
  );

  // 250 gal at 250 gpm empties in exactly 60 s (at t = 180 s), after which temp rebounds
  assert.ok(bigLineSmallTank.summary.tankEmptySec !== null);
  assert.ok(Math.abs(bigLineSmallTank.summary.tankEmptySec - 180) <= 0.5);
  const t175 = bigLineSmallTank.samples.find((s) => s.tSec === 175);
  const t250 = bigLineSmallTank.samples.find((s) => s.tSec === 250);
  assert.equal(t175.waterActive, true);
  assert.equal(t250.waterActive, false);
  assert.ok(t250.upperTempC > t175.upperTempC + 200, "temperature must rebound once tank runs dry");
});

test("rejects missing or invalid explicit η and computes exact phase-map curves", () => {
  assert.throws(() =>
    simulateCompartmentFire({
      room: { lengthM: 4, widthM: 4, heightM: 2.5, wallMaterial: "gypsum" },
      vents: [STANDARD_DOOR],
      fire: { growthId: "medium", peakHrrKw: 1500 },
      attack: {
        startSec: 60,
        deliveredFlowGpm: 150,
        etaHeat: { value: 0.2, basis: "assumed", rationale: "   " },
      },
    }),
  );

  const q = requiredFlowForHrrGpm(4021, 0.2);
  assert.ok(q !== null && Math.abs(q - 4021 / (163.20989 * 0.2)) < 0.05);
  const eta = requiredEtaForFlow(4021, q);
  assert.ok(eta !== null && Math.abs(eta - 0.2) < 1e-6);
  assert.equal(AMBIENT_TEMP_C, 20);

  // Below 95 °C, effective (boiling-scaled) cooling is strictly below declared nominal capacity
  const coolRoom = simulateCompartmentFire({
    room: { lengthM: 4, widthM: 4, heightM: 2.5, wallMaterial: "gypsum" },
    vents: [STANDARD_DOOR],
    fire: { growthId: "slow", peakHrrKw: 60, initialHrrKw: 30 },
    attack: { startSec: 0, deliveredFlowGpm: 95, etaHeat: EXPLICIT_ETA },
    durationSec: 20,
    dtSec: 0.25,
    sampleIntervalSec: 5,
  });
  const s5 = coolRoom.samples.find((s) => s.tSec === 5);
  assert.ok(s5 && s5.upperTempC < 95);
  assert.equal(s5.declaredWaterCoolingKw, s5.waterCoolingKw);
  assert.ok(s5.declaredWaterCoolingKw > 0);
  assert.ok(s5.effectiveWaterCoolingKw < s5.declaredWaterCoolingKw * 0.2);
});

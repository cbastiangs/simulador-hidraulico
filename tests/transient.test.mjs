import assert from "node:assert/strict";
import test from "node:test";

import { joukowskySurgePsi, simulateWaterHammer } from "../src/hydraulics/transient.ts";

const near = (actual, expected, tol = 0.5, label = "") =>
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label ? `${label}: ` : ""}expected ${expected} ± ${tol}, got ${actual}`,
  );

test("1D MOC instantaneous closure on frictionless hose reproduces exact Joukowsky equation ΔP = ρ·a·v₀", () => {
  const res = simulateWaterHammer({
    lengthM: 60,
    diameterIn: 2.5,
    frictionCoefficient: 0,
    pumpPsi: 100,
    nozzleRatedFlowGpm: 250,
    nozzleRatedPsi: 100,
    waveSpeedMs: 300,
    closureSec: 0,
    startCloseSec: 0.1,
    durationSec: 1.5,
    segments: 24,
  });

  // Exact steady flow = 250 gpm, nozzle = 100 psi
  near(res.initialFlowGpm, 250, 0.01, "initial steady flow");
  near(res.initialNozzlePsi, 100, 0.01, "initial steady nozzle psi");
  // Critical closure time T_c = 2 * 60 / 300 = 0.4 s
  near(res.criticalTimeSec, 0.4, 1e-6, "critical time 2L/a");

  // Peak pressure rise must match Joukowsky ΔP = ρ·a·v₀ to < 0.5%
  const exactJoukowsky = joukowskySurgePsi(res.initialVelocityMs, 300);
  near(res.peakSurgePsi, exactJoukowsky, exactJoukowsky * 0.005, "Joukowsky surge match");
  near(res.peakNozzlePsi, 100 + exactJoukowsky, 1.0, "peak nozzle pressure = P0 + ΔP_J");
});

test("slow controlled bail closure (3.0 s >> 2L/a) dramatically reduces peak water-hammer surge vs 0.2 s slam-shut", () => {
  const base = {
    lengthM: 60,
    diameterIn: 1.75,
    frictionCoefficient: 15.5,
    pumpPsi: 150,
    nozzleRatedFlowGpm: 150,
    nozzleRatedPsi: 100,
    waveSpeedMs: 300,
    startCloseSec: 0.2,
    durationSec: 4.5,
  };

  const slam = simulateWaterHammer({ ...base, closureSec: 0.2 });
  const slow = simulateWaterHammer({ ...base, closureSec: 3.0 });

  // Slam shut (< T_c = 0.4 s) generates a massive surge (> 180 psi spike above initial nozzle psi!)
  assert.ok(slam.peakNozzlePsi > 300, `expected >300 psi slam peak, got ${slam.peakNozzlePsi}`);
  // Controlled 3.0 s closure cuts the overpressure surge dramatically
  assert.ok(
    slow.peakSurgePsi < slam.peakSurgePsi * 0.5,
    `expected slow surge (${slow.peakSurgePsi}) < 50% of slam surge (${slam.peakSurgePsi})`,
  );
  // Rigid steel pipe (1100 m/s) generates a far sharper peak than elastic fire hose (300 m/s)
  const steel = simulateWaterHammer({ ...base, waveSpeedMs: 1100, closureSec: 0.1 });
  assert.ok(steel.peakNozzlePsi > slam.peakNozzlePsi * 1.8, "steel pipe produces much higher surge than elastic hose");
  assert.equal(steel.truncated, false);

  // Invalid nozzle ratings throw RangeError; very long fine-grid runs report truncation explicitly
  assert.throws(() => simulateWaterHammer({ ...base, nozzleRatedFlowGpm: 0 }), RangeError);
  assert.throws(() => simulateWaterHammer({ ...base, nozzleRatedPsi: -10 }), RangeError);
  const capped = simulateWaterHammer({
    ...base,
    closureSec: 0.2,
    lengthM: 5,
    waveSpeedMs: 1400,
    segments: 64,
    durationSec: 10,
  });
  assert.equal(capped.truncated, true);
  assert.ok(capped.simulatedDurationSec < 10);
});

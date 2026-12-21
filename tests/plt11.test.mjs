import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  PLT11_LOAD_CHART,
  PLT11_PUMP_PLATE,
  PLT11_SPECS,
  evaluatePlt11,
  ratedLoadsFor,
} from "../src/model/plt11.ts";

test("PLT-11 load chart matches every row of on-disk plt11_load_chart.csv verbatim", () => {
  const csv = readFileSync(
    new URL("../docs/reference/vehicles/plt11/handoff-v3/data/plt11_load_chart.csv", import.meta.url),
    "utf8",
  ).trim().split(/\r?\n/);
  const rows = csv.slice(1).map((line) => {
    const [model, minDeg, maxDeg, loc, mode, lb, , status] = line.split(",");
    assert.equal(model, "HT3S-85");
    return {
      angleMinDeg: Number(minDeg),
      angleMaxDeg: Number(maxDeg),
      location: loc,
      mode,
      ratedLoadLb: Number(lb),
      conflictFlag: status.includes("conflict"),
    };
  });
  assert.equal(PLT11_LOAD_CHART.length, rows.length);
  for (let i = 0; i < rows.length; i++) {
    assert.deepEqual(PLT11_LOAD_CHART[i], rows[i], `row ${i + 1} mismatch`);
  }
});

test("PLT-11 pump plate matches on-disk plt11_pump_rating_points.csv verbatim", () => {
  const csv = readFileSync(
    new URL("../docs/reference/vehicles/plt11/handoff-v3/data/plt11_pump_rating_points.csv", import.meta.url),
    "utf8",
  ).trim().split(/\r?\n/);
  const rows = csv.slice(1).map((line) => {
    const [gpm, psi, rpm] = line.split(",");
    return { flowGpm: Number(gpm), dischargePsi: Number(psi), plateRpm: Number(rpm) };
  });
  assert.deepEqual(PLT11_PUMP_PLATE, rows);
});

test("PLT-11 envelope endpoints, conservative platform conflict, and monitor structural rules", () => {
  // Full extension at 75° reaches 86.4 ft (26.33 m), hydrostatic EP ≈ 86.4 * 0.4335 = 37.45 psi
  const maxElev = evaluatePlt11({
    boomAngleDeg: 75,
    extensionFraction: 1,
    mode: "LADDER",
    monitorFlowGpm: 0,
    monitorNozzlePsi: 100,
    monitorAzimuthDeg: 0,
    monitorElevationDeg: 0,
    platformLoadLb: 750,
  });
  assert.equal(maxElev.withinLimits, true);
  assert.ok(Math.abs(maxElev.platformElevationM - 26.33472) < 0.02);
  assert.ok(Math.abs(maxElev.hydrostaticElevationPsi - 37.45) < 0.15);

  // Full extension at 0° reaches 80.7 ft (24.60 m) horizontal reach
  const maxReach = evaluatePlt11({
    boomAngleDeg: 0,
    extensionFraction: 1,
    mode: "LADDER",
    monitorFlowGpm: 0,
    monitorNozzlePsi: 100,
    monitorAzimuthDeg: 0,
    monitorElevationDeg: 0,
    platformLoadLb: 500,
  });
  assert.ok(Math.abs(maxReach.horizontalReachM - 24.59736) < 0.02);

  // Conservative water-tower platform rule: 400 lb at 40° exceeds the 250 lb band limit & flags conflict
  const wetLow = ratedLoadsFor(40, "WATER_TOWER");
  assert.equal(wetLow.loads.PLATFORM, 250);
  assert.equal(wetLow.platformConflictFlag, true);

  const overload = evaluatePlt11({
    boomAngleDeg: 40,
    extensionFraction: 1,
    mode: "WATER_TOWER",
    monitorFlowGpm: 1000,
    monitorNozzlePsi: 100,
    monitorAzimuthDeg: 0,
    monitorElevationDeg: 0,
    platformLoadLb: 400,
  });
  assert.equal(overload.withinLimits, false);
  assert.ok(overload.violations.some((v) => v.kind === "platform-overload"));

  // Sideways 90° monitor sweep caps flow at 1500 gpm (not 2000 gpm) and decomposes lateral reaction
  const sideOver = evaluatePlt11({
    boomAngleDeg: 60,
    extensionFraction: 1,
    mode: "WATER_TOWER",
    monitorFlowGpm: 1800,
    monitorNozzlePsi: 100,
    monitorAzimuthDeg: 90,
    monitorElevationDeg: 0,
    platformLoadLb: 250,
  });
  assert.equal(sideOver.monitorFlowLimitGpm, PLT11_SPECS.monitorSide90MaxGpm);
  assert.ok(sideOver.violations.some((v) => v.kind === "monitor-flow-limit"));
  assert.ok(Math.abs(sideOver.lateralReactionLbf - sideOver.totalReactionLbf) < 1e-6);

  // Below 30° boom elevation: monitor aimed upward (> 0°) is forbidden
  const lowAngleUp = evaluatePlt11({
    boomAngleDeg: 20,
    extensionFraction: 1,
    mode: "WATER_TOWER",
    monitorFlowGpm: 1000,
    monitorNozzlePsi: 100,
    monitorAzimuthDeg: 0,
    monitorElevationDeg: 15,
    platformLoadLb: 200,
  });
  assert.ok(lowAngleUp.violations.some((v) => v.kind === "low-angle-nozzle-up"));

  // Conservative angle-band lookup floors fractional angles instead of rounding up into a higher load band
  const ladderBoundary = ratedLoadsFor(20.6, "LADDER");
  assert.equal(ladderBoundary.band.maxDeg, 20);
  assert.equal(ladderBoundary.loads.BASE, 0);

  const wetBoundary = ratedLoadsFor(50.8, "WATER_TOWER");
  assert.equal(wetBoundary.band.maxDeg, 50);
  assert.equal(wetBoundary.loads.PLATFORM, 250);
});

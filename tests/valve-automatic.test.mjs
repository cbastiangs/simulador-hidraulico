import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { parseScenario } from "../src/hydraulics/scenario.ts";
import { solveScenarioTree } from "../src/hydraulics/solve.ts";
import { pathResult } from "../src/hydraulics/tree.ts";
import { valvePartialResistance } from "../src/hydraulics/nozzle.ts";
import { parseDocument } from "../src/model/document.ts";
import { runIntent } from "../src/model/commands/intents.ts";
import { lineTo } from "../src/model/line.ts";
import { operatingCliffs } from "../src/model/selectors/xray.ts";

const preset = (name) =>
  parseDocument(JSON.parse(readFileSync(new URL(`../data/presets/${name}`, import.meta.url), "utf8"))).scenario;

test("nozzle.automatic holds exact NP_set inside [Q_min, Q_max] and behaves as fixed orifice outside", () => {
  // 60 m of 1½" (C = 24) -> R_hose = 24 * (60 / 0.3048) / 10000 / 100 = 0.0047244094488 psi/gpm²
  const rHose = (24 * (60 / 0.3048)) / 1_000_000;
  const makeAuto = (pressurePsi) => parseScenario({
    schema: "simulador-hidraulico/scenario",
    version: 1,
    name: "Auto test",
    methodId: "physical",
    source: { kind: "fixed-pressure", pressurePsi },
    sections: [{ hoseSizeId: "1-1/2", diameterIn: 1.5, frictionCoefficient: 24, lengthM: 60, endElevationM: 0 }],
    nozzle: {
      kind: "automatic",
      specId: "fog-auto-100",
      settingsGpm: [],
      minFlowGpm: 60,
      maxFlowGpm: 150,
      ratedFlowGpm: 150,
      ratedPressurePsi: 100,
      pattern: 0,
      open: true,
      design: "fog",
      inletIn: 1.5,
    },
  });

  // 1. Inside regulating band (120 psi): Q = sqrt((120 - 100) / R_hose) ≈ 65.06 gpm at EXACT 100.0 psi!
  const mid = makeAuto(120);
  const midRes = solveScenarioTree(mid).root.result;
  const expectedMidQ = Math.sqrt(20 / rHose);
  assert.ok(Math.abs(midRes.flowGpm - expectedMidQ) < 1e-6);
  assert.ok(Math.abs(midRes.nozzlePressurePsi - 100) < 1e-6);
  const autoTerm = midRes.terms.find((t) => t.lawId === "nozzle.automatic");
  assert.equal(autoTerm.inputs.regime, "regulating");
  // Must flag the classic under-pumped automatic-nozzle illusion cliff!
  const cliffs = operatingCliffs(lineTo(mid, []).line, midRes, midRes);
  assert.ok(cliffs.some((c) => c.code === "automatic-under-pumped" && c.severity === "active"));

  // 2. Below Q_min (80 psi): fixed orifice at (60 gpm, 100 psi)
  const low = makeAuto(80);
  const lowRes = solveScenarioTree(low).root.result;
  const expectedLowQ = Math.sqrt(80 / (rHose + 100 / 3600));
  assert.ok(Math.abs(lowRes.flowGpm - expectedLowQ) < 1e-6);
  assert.ok(lowRes.nozzlePressurePsi < 100);
  assert.equal(lowRes.terms.find((t) => t.lawId === "nozzle.automatic").inputs.regime, "below-min");

  // 3. Above Q_max (250 psi): fixed orifice at (150 gpm, 100 psi)
  const high = makeAuto(250);
  const highRes = solveScenarioTree(high).root.result;
  const expectedHighQ = Math.sqrt(250 / (rHose + 100 / 22500));
  assert.ok(Math.abs(highRes.flowGpm - expectedHighQ) < 1e-6);
  assert.ok(highRes.nozzlePressurePsi > 100);
  assert.equal(highRes.terms.find((t) => t.lawId === "nozzle.automatic").inputs.regime, "above-max");
});

test("valve.partial gates down one discharge while keeping energy conservation exact", () => {
  const base = parseScenario(JSON.parse(readFileSync(new URL("./fixtures/v1/presets/segunda-descarga.json", import.meta.url), "utf8")));
  // Ensure both discharges are open at 100% first
  const bothOpen = {
    ...base,
    source: { kind: "fixed-pressure", pressurePsi: 180 },
    discharges: base.discharges.map((d) => ({ ...d, open: true })),
  };
  const openSolved = solveScenarioTree(bothOpen);
  const d0Id = bothOpen.discharges[0].id;
  const d1Id = bothOpen.discharges[1].id;
  const open0 = pathResult(openSolved.root, [d0Id]);
  const open1 = pathResult(openSolved.root, [d1Id]);
  assert.equal(open0.ok, true);
  assert.equal(open1.ok, true);

  // Gate discharge 0 down to 25% via typed intent
  const gatedOutcome = runIntent(bothOpen, { kind: "set-gate-opening", path: [d0Id], opening: 0.25 });
  assert.equal(gatedOutcome.ok, true);
  assert.equal(gatedOutcome.scenario.discharges[0].opening, 0.25);

  const gatedSolved = solveScenarioTree(gatedOutcome.scenario);
  const gated0 = pathResult(gatedSolved.root, [d0Id]);
  const gated1 = pathResult(gatedSolved.root, [d1Id]);
  assert.equal(gated0.ok, true);
  assert.equal(gated1.ok, true);

  // Discharge 0 flow and downstream pressure drop sharply; Discharge 1 (fixed 180 psi source) is unchanged
  assert.ok(gated0.result.flowGpm < open0.result.flowGpm * 0.85, "gating to 25% reduces flow");
  assert.ok(Math.abs(gated1.result.flowGpm - open1.result.flowGpm) < 1e-6, "ungated sibling unchanged on fixed source");

  const valveTerm = gated0.result.terms.find((t) => t.lawId === "valve.partial");
  assert.ok(valveTerm, "emits valve.partial term");
  const expectedDrop = valvePartialResistance(0.25, bothOpen.discharges[0].outletSizeIn) * gated0.result.flowGpm ** 2;
  assert.ok(Math.abs(valveTerm.valuePsi - expectedDrop) < 1e-6);

  // Inlet pressure reported on discharge 0 equals P_pump - ΔP_valve
  const seg0 = gatedSolved.root.branches[0];
  assert.ok(Math.abs(seg0.inletPressurePsi - (180 - valveTerm.valuePsi)) < 1e-6);

  // Sum of terms on discharge 0 equals exact pump pressure (180 psi)
  const termSum = gated0.result.terms.reduce((sum, t) => sum + t.valuePsi, 0);
  assert.ok(Math.abs(termSum - 180) < 1e-5, `expected 180, got ${termSum}`);

  // Closing to 0 isolates the discharge; opening back to 1 matches original exactly
  const shut = runIntent(gatedOutcome.scenario, { kind: "set-gate-opening", path: [d0Id], opening: 0 });
  assert.equal(shut.ok, true);
  assert.equal(shut.scenario.discharges[0].open, false);
  const full = runIntent(shut.scenario, { kind: "set-gate-opening", path: [d0Id], opening: 1 });
  assert.equal(full.ok, true);
  assert.equal(full.scenario.discharges[0].opening, undefined);
  const fullRes = pathResult(solveScenarioTree(full.scenario).root, [d0Id]);
  assert.ok(Math.abs(fullRes.result.flowGpm - open0.result.flowGpm) < 1e-6);
});

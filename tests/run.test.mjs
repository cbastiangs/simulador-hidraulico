import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { advanceRun, pauseRun, resumeRun, startRun } from "../src/model/run.ts";
import { parseScenario } from "../src/hydraulics/scenario.ts";
import { solveScenarioTree, solveScenarioTreeWithTank } from "../src/hydraulics/solve.ts";

const tank = { capacityGal: 1000, remainingGal: 1000 };

const lineScenario = (source) => parseScenario({
  schema: "simulador-hidraulico/scenario",
  version: 1,
  name: "run",
  methodId: "cgbvp-2019",
  source: { kind: "fixed-pressure", pressurePsi: 150, ...source },
  sections: [{ hoseSizeId: "1-1/2", diameterIn: 1.5, frictionCoefficient: 24, lengthM: 30, endElevationM: 0 }],
  nozzle: { kind: "fixed-orifice", specId: null, settingsGpm: [], ratedFlowGpm: 100, ratedPressurePsi: 100, pattern: 0.25, open: true },
});

const near = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${expected} ± ${tolerance}, got ${actual}`);

test("elapsed time integrates deterministically and zero flow keeps the run alive", () => {
  let run = resumeRun(startRun(tank), 1000);
  assert.deepEqual(run, { remainingGal: 1000, running: true, lastTickMs: 1000 });

  run = advanceRun(run, tank, 250, 61000);
  assert.deepEqual(run, { remainingGal: 750, running: true, lastTickMs: 61000 });

  const split = advanceRun(advanceRun(run, tank, 250, 121000), tank, 250, 181000);
  const once = advanceRun(run, tank, 250, 181000);
  near(split.remainingGal, once.remainingGal);
  assert.deepEqual(split, once);

  const idle = advanceRun(run, tank, 0, 121000);
  assert.deepEqual(idle, { remainingGal: 750, running: true, lastTickMs: 121000 });
  assert.equal(advanceRun(idle, tank, 250, 121000), idle);
  assert.equal(advanceRun(idle, tank, 250, 120000), idle);
});

test("run state is isolated from the tank's starting level", () => {
  const source = { capacityGal: 1000, remainingGal: 800 };
  const started = startRun(source);
  assert.deepEqual(started, { remainingGal: 800, running: false, lastTickMs: null });

  let run = resumeRun(started, 0);
  run = advanceRun(run, source, 100, 60000);
  assert.equal(run.remainingGal, 700);
  assert.equal(source.remainingGal, 800);
  assert.equal(started.remainingGal, 800);
  assert.equal(startRun(source).remainingGal, 800);
});

test("pause, resume, depletion and bad supply stop without overdrawing", () => {
  let run = resumeRun(startRun(tank), 0);
  const paused = pauseRun(run);
  assert.deepEqual(paused, { remainingGal: 1000, running: false, lastTickMs: null });
  assert.equal(pauseRun(paused), paused);
  assert.equal(resumeRun(run, 500), run);

  run = resumeRun(paused, 1000);
  const external = advanceRun(run, tank, null, 2000);
  assert.deepEqual(external, { remainingGal: 1000, running: false, lastTickMs: null });
  assert.equal(resumeRun(external, 3000).running, true);
  assert.deepEqual(advanceRun(resumeRun(external, 3000), undefined, 250, 4000),
    { remainingGal: 1000, running: false, lastTickMs: null });

  const invalid = advanceRun(resumeRun(external, 5000), tank, -1, 6000);
  assert.deepEqual(invalid, { remainingGal: 1000, running: false, lastTickMs: null });

  let depleted = resumeRun(startRun(tank), 0);
  depleted = advanceRun(depleted, tank, 250, 300000);
  assert.deepEqual(depleted, { remainingGal: 0, running: false, lastTickMs: null });
  assert.equal(resumeRun(depleted, 400000), depleted);
  assert.deepEqual(startRun(undefined), { remainingGal: null, running: false, lastTickMs: null });
  const noTank = startRun(undefined);
  assert.equal(resumeRun(noTank, 100), noTank);
  assert.equal(advanceRun(noTank, undefined, 250, 200), noTank);
});

test("the solver uses the run level only at the empty edge", () => {
  const scenario = lineScenario({ tank });
  const full = solveScenarioTree(scenario);
  assert.ok(full.totalFlowGpm > 0);
  near(solveScenarioTreeWithTank(scenario, 500).totalFlowGpm, full.totalFlowGpm);

  const empty = solveScenarioTreeWithTank(scenario, 0);
  assert.equal(empty.totalFlowGpm, 0);
  assert.equal(empty.root.result.state, "isolated");
  assert.equal(empty.root.result.pump.status, "empty");
  assert.equal(scenario.source.tank.remainingGal, 1000);
});

test("an external supply keeps solving with an empty run tank", () => {
  const preset = JSON.parse(readFileSync(new URL("./fixtures/v1/presets/segunda-descarga.json", import.meta.url)));
  preset.source.tank = { capacityGal: 500, remainingGal: 500 };
  preset.source.hydrant = { layout: "single", outlet: "2.5", testFlowGpm: 500, intakeRefPsi: 0, siameseRefPsi: 0 };
  const external = parseScenario(preset);
  const result = solveScenarioTreeWithTank(external, 0);
  assert.ok(result.totalFlowGpm > 0);
  assert.notEqual(result.root.result.pump.status, "empty");
});

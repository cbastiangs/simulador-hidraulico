import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { poolRigReading, hydrantRigReading } from "../src/lib/rigs.ts";
import { METHODS } from "../src/hydraulics/references.ts";
import { missingAdapters, parseScenario, toSeriesLine } from "../src/hydraulics/scenario.ts";
import { solveSeriesLine } from "../src/hydraulics/series.ts";
import { solveScenario } from "../src/hydraulics/solve.ts";
import { feetToMeters } from "../src/hydraulics/units.ts";

import { parseDocument } from "../src/model/document.ts";

const PRESSURES = [0, 50, 100, 125, 150, 200];
const HEIGHTS = [-3, 0, 3, 6];

function documents() {
  const out = [];
  for (const directory of ["../data/presets/", "../data/exercises/"]) {
    const root = new URL(directory, import.meta.url);
    for (const file of readdirSync(root).filter((name) => name.endsWith(".json"))) {
      const document = parseDocument(JSON.parse(readFileSync(new URL(file, root), "utf8")));
      out.push({ file, scenario: document.scenario });
    }
  }
  return out;
}

function same(actual, expected, tolerance = 0.5) {
  if (actual === null || expected === null) return actual === expected;
  return Math.abs(actual - expected) <= tolerance;
}

/**
 * The series oracle's reading of a single line, the way the app solved one
 * before the single solver (ARCHITECTURE.md §5.3): a missing adapter leaves
 * the line unconnected, with static pressure up to that joint.
 */
function oracle(scenario, methodId) {
  const line = toSeriesLine(scenario);
  const missing = missingAdapters(scenario);
  const result = solveSeriesLine(missing.length ? { ...line, nozzle: { ...line.nozzle, open: false } } : line, METHODS[methodId]);
  if (!missing.length) return result;
  return { ...result, state: "isolated", issues: [], nozzlePressurePsi: null,
    nodes: result.nodes.map((node, i) => i > missing[0].index ? { ...node, pressurePsi: null } : node) };
}

/** Every field of two readings, numbers within 1e-6; `segmentId` is the tree's own addition. */
function sameReading(actual, expected, label) {
  const walk = (a, b, path) => {
    if (typeof a === "number" && typeof b === "number") return assert.ok(Math.abs(a - b) <= 1e-6, `${label} ${path}: ${a} vs ${b}`);
    if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return assert.equal(a, b, `${label} ${path}`);
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (key === "segmentId") continue;
      walk(a[key], b[key], `${path}.${key}`);
    }
  };
  walk(actual, expected, "result");
}

const VARIANTS = {
  plain: (s) => s,
  closed: (s) => ({ ...s, nozzle: { ...s.nozzle, open: false } }),
  // A 2½" outlet on a 1½" line, adapters by hand: unconnected at joint 0.
  manual: (s) => ({ ...s, autoFittings: false, source: { ...s.source, outletSizeIn: 2.5 } }),
  // The line climbs 20 m and comes back down: the high point can run dry.
  peak: (s) => ({ ...s, sections: [...s.sections.map((x) => ({ ...x, endElevationM: x.endElevationM + 20 })), { ...s.sections.at(-1), id: "peak", endElevationM: s.sections.at(-1).endElevationM }] }),
};

test("the one solver reads every single line exactly as the series oracle", () => {
  // The oracle solves a fixed-pressure source: built-in lays carry the CX pump, so compare their lines without it.
  const single = documents()
    .filter(({ scenario }) => !scenario.wye && !scenario.discharges && !scenario.source.tank)
    .map(({ file, scenario }) => ({ file, scenario: { ...scenario, source: { ...scenario.source, pump: undefined } } }));
  assert.ok(single.length > 0);
  let cases = 0;
  for (const { file, scenario } of single) {
    for (const methodId of Object.keys(METHODS)) {
      for (const pressurePsi of PRESSURES) {
        for (const heightM of HEIGHTS) {
          for (const [variant, change] of Object.entries(VARIANTS)) {
            const input = change({
              ...scenario,
              sections: scenario.sections.map((section) => ({ ...section, endElevationM: heightM })),
              source: { ...scenario.source, pressurePsi },
            });
            sameReading(solveScenario(input, methodId), oracle(input, methodId), `${file} ${methodId} ${pressurePsi} psi ${heightM} m ${variant}`);
            cases++;
          }
        }
      }
    }
  }
  assert.ok(cases > 1000);
});

test("inside the step allowance's gap, the one solver reports what the oracle does", () => {
  // series.test.mjs: 100 ft of 2½" (C = 2), a reducer at the nozzle, 400 gpm at 100 psi.
  const line = (pressurePsi) => parseScenario({
    schema: "simulador-hidraulico/scenario", version: 1, name: "gap", methodId: "physical",
    source: { kind: "fixed-pressure", pressurePsi },
    sections: [{ hoseSizeId: null, diameterIn: 2.5, frictionCoefficient: 2, lengthM: feetToMeters(100), endElevationM: 0, endFittings: ["adapter"] }],
    nozzle: { kind: "fixed-orifice", specId: null, settingsGpm: [], ratedFlowGpm: 400, ratedPressurePsi: 100, pattern: 0, open: true },
  });
  for (const pressurePsi of [100, 101.0625, 103, 106, 111.0625, 112, 142]) {
    const actual = solveScenario(line(pressurePsi));
    sameReading(actual, oracle(line(pressurePsi), "physical"), `${pressurePsi} psi`);
    assert.equal(actual.unsatisfied !== null, pressurePsi > 101.0625 && pressurePsi <= 111.0625, `${pressurePsi} psi: gap`);
  }
});

const RIGS = JSON.parse(readFileSync(new URL("./fixtures/v1/rigs.json", import.meta.url), "utf8"));

test("the hydrant rig matches its frozen pre-compile readings", () => {
  assert.ok(RIGS.hydrant.length > 0);
  for (const expected of RIGS.hydrant) {
    const actual = hydrantRigReading({
      layout: expected.layout,
      outlet: expected.outlet,
      testFlowGpm: expected.testFlowGpm,
      intakeRefPsi: expected.referencePsi,
      siameseRefPsi: expected.referencePsi,
    });
    for (const key of ["totalGpm", "perHoseGpm", "portGpm", "hydrantPsi", "hoseLossPsi", "intakePsi", "intakeLossPsi", "siameseLossPsi", "dischargePsi"]) {
      assert.ok(same(actual[key], expected[key], 1e-6), `${expected.layout} ${expected.outlet} ${expected.testFlowGpm} gpm ${expected.referencePsi} psi: ${key} ${actual[key]} vs ${expected[key]}`);
    }
  }
});

test("the pool rig matches its frozen pre-compile readings", () => {
  assert.ok(RIGS.pool.length > 0);
  for (const expected of RIGS.pool) {
    const actual = poolRigReading({ liftM: expected.liftM });
    for (const key of ["flowGpm", "intakePsi", "dischargePsi"]) {
      assert.ok(same(actual[key], expected[key], 1e-6), `${expected.liftM} m: ${key} ${actual[key]} vs ${expected[key]}`);
    }
  }
});

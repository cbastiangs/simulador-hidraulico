import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { SUPPLY_RIG_NOZZLE } from "../src/hydraulics/catalog.ts";
import { solvePoolDraft } from "../src/hydraulics/drafting.ts";
import { solveHydrantSupply } from "../src/hydraulics/hydrant.ts";
import { WATEROUS_CX } from "../src/hydraulics/pump.ts";
import { METHODS } from "../src/hydraulics/references.ts";
import { missingAdapters, parseScenario, toSeriesLine } from "../src/hydraulics/scenario.ts";
import { solveSeriesLine } from "../src/hydraulics/series.ts";
import { solveScenario } from "../src/hydraulics/solve.ts";
import { feetToMeters } from "../src/hydraulics/units.ts";
import { HYDRANT_CASES, HYDRANT_OUTLETS } from "../src/hydraulics/supply.ts";
import { parseDocument } from "../src/lib/document.ts";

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
  const single = documents().filter(({ scenario }) => !scenario.wye && !scenario.discharges && !scenario.source.pump && !scenario.source.tank);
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

function rigScenario(source) {
  return parseScenario({
    schema: "simulador-hidraulico/scenario",
    version: 1,
    name: "rig",
    methodId: "physical",
    source: {
      kind: "fixed-pressure",
      pressurePsi: 0,
      pump: { curve: WATEROUS_CX, mode: "rpm", speedRpm: WATEROUS_CX.referenceRpm },
      ...source,
    },
    sections: [{
      hoseSizeId: "2-1/2",
      diameterIn: 2.5,
      frictionCoefficient: 2,
      lengthM: 30,
      endElevationM: 0,
    }],
    nozzle: {
      kind: "fixed-orifice",
      specId: SUPPLY_RIG_NOZZLE.specId,
      inletIn: 2.5,
      settingsGpm: [],
      ratedFlowGpm: SUPPLY_RIG_NOZZLE.ratedFlowGpm,
      ratedPressurePsi: SUPPLY_RIG_NOZZLE.ratedPressurePsi,
      pattern: 0,
      open: true,
      design: "fog",
    },
  });
}

test("the hydrant rig reproduces through the scenario solver", () => {
  let cases = 0;
  for (const layout of HYDRANT_CASES) {
    for (const outlet of HYDRANT_OUTLETS) {
      for (const testFlowGpm of [400, 500, 800, 1500]) {
        for (const referencePsi of [0, 5, 10]) {
          const hydrant = { layout, outlet, testFlowGpm, intakeRefPsi: referencePsi, siameseRefPsi: referencePsi };
          const scenario = rigScenario({ hydrant });
          const lesson = solveHydrantSupply(layout, referencePsi, referencePsi, outlet, testFlowGpm);
          const actual = solveScenario(scenario);
          const label = `${layout} ${outlet} ${testFlowGpm} gpm ${referencePsi} psi`;
          assert.ok(same(actual.flowGpm, lesson.totalGpm, 1e-3), `${label}: flow`);
          assert.ok(same(actual.pump?.intakePsi, lesson.intakePsi), `${label}: intake`);
          assert.ok(same(actual.nodes[0]?.pressurePsi, lesson.dischargePsi), `${label}: discharge`);
          cases++;
        }
      }
    }
  }
  assert.ok(cases > 0);
});

test("the pool rig reproduces through the scenario solver", () => {
  for (let i = 0; i < 11; i++) {
    const liftM = 0.5 + i * 0.25;
    const scenario = rigScenario({ pool: { liftM } });
    const lesson = solvePoolDraft(liftM);
    const actual = solveScenario(scenario);
    assert.ok(same(actual.flowGpm, lesson.flowGpm, 1e-3), `${liftM} m: flow`);
    assert.ok(same(actual.pump?.intakePsi, lesson.intakePsi), `${liftM} m: intake`);
    assert.ok(same(actual.nodes[0]?.pressurePsi, lesson.dischargePsi), `${liftM} m: discharge`);
  }
});

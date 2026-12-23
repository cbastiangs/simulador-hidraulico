import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { solveScenarioTree } from "../src/hydraulics/solve.ts";
import { pathResult } from "../src/hydraulics/tree.ts";
import { leafPaths } from "../src/model/commands/branch.ts";
import { parseDocument } from "../src/model/document.ts";
import { lineTo } from "../src/model/line.ts";
import { calculationSteps, pressureParts } from "../src/model/selectors/calculation.ts";

const preset = (name) => parseDocument(JSON.parse(readFileSync(new URL(`../data/presets/${name}.json`, import.meta.url), "utf8"))).scenario;

test("the steps and the parts shown for a line both add up to the pump's pressure", () => {
  for (const [name, methodId] of [["reduccion-un-piso", "physical"], ["reduccion-un-piso", "cgbvp-2019"], ["ataque-tercer-piso", "physical"], ["bifurcada", "cgbvp-2019"]]) {
    const scenario = { ...preset(name), methodId };
    const { root } = solveScenarioTree(scenario);
    for (const path of leafPaths(scenario)) {
      const { result } = pathResult(root, path);
      const [pump, ...rest] = calculationSteps(lineTo(scenario, path).line, result);
      const near = (sum, what) => assert.ok(Math.abs(sum - pump.psi) < 0.05, `${name} ${methodId} ${what}: ${sum} of ${pump.psi}`);
      near(rest.reduce((sum, s) => sum + s.psi, 0), "steps");
      const p = pressureParts(result);
      near(p.nozzlePsi + p.frictionPsi + p.fittingsPsi + p.heightPsi - p.creditPsi, "parts");
    }
  }
});

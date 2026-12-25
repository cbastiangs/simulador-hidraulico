import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { parseScenario } from "../src/hydraulics/scenario.ts";
import { solveScenarioTree } from "../src/hydraulics/solve.ts";
import { pathResult } from "../src/hydraulics/tree.ts";
import { parseDocument } from "../src/model/document.ts";
import { lineTo } from "../src/model/line.ts";
import {
  captureSnapshot,
  hglProfile,
  operatingCliffs,
} from "../src/model/selectors/xray.ts";
import { changeTags, changeText } from "../src/lib/format/xray.ts";

const preset = (name) =>
  parseDocument(JSON.parse(readFileSync(new URL(`../data/presets/${name}`, import.meta.url), "utf8"))).scenario;

test("hglProfile conserves total hydraulic head minus friction and fittings", () => {
  const scenario = preset("ataque-tercer-piso.json");
  const view = lineTo(scenario, []);
  const solved = solveScenarioTree(scenario).root.result;
  const hgl = hglProfile(view.line, solved);

  assert.equal(hgl.flowing, true);
  assert.equal(hgl.nodes.length, view.line.sections.length + 1);
  assert.equal(hgl.nodes[0].elevationM, 0);
  assert.equal(hgl.nodes[0].lossFromPumpPsi, 0);

  // Total head loss at the nozzle equals sum of hose friction + fitting allowances.
  const expectedLossPsi = solved.terms
    .filter((t) => t.lawId === "hose.friction" || t.lawId === "appliance.fixed" || t.lawId === "appliance.step")
    .reduce((sum, t) => sum + t.valuePsi, 0);
  const nozzleNode = hgl.nodes.at(-1);
  assert.ok(nozzleNode.lossFromPumpPsi !== null);
  assert.ok(
    Math.abs(nozzleNode.lossFromPumpPsi - expectedLossPsi) < 1e-4,
    `expected ${expectedLossPsi}, got ${nozzleNode.lossFromPumpPsi}`,
  );
  // Head strictly drops along flowing sections (positive friction).
  for (let i = 1; i < hgl.nodes.length; i++) {
    assert.ok(hgl.nodes[i].headM < hgl.nodes[i - 1].headM, `node ${i} head must drop from ${i - 1}`);
  }
});

test("a shut line of a wye still loses what the hose it shares loses", () => {
  const scenario = preset("bifurcada.json");
  const id = scenario.wye.branches[0].id;
  scenario.wye.branches[0].nozzle.open = false;
  const { root, totalFlowGpm } = solveScenarioTree(scenario);
  const path = pathResult(root, [id]);
  assert.ok(path.ok);
  const snap = captureSnapshot("cerrada", lineTo(scenario, [id]).line, path.result, root.result, totalFlowGpm);
  assert.equal(snap.flowGpm, 0);
  // CGBVP: 2 psi per 100 ft of 2½″ at 100 gpm, over the 30 m both lines share.
  const feed = 2 * (totalFlowGpm / 100) ** 2 * (30 / 0.3048 / 100);
  assert.ok(Math.abs(snap.frictionPsi - feed) < 1e-3, `expected ${feed}, got ${snap.frictionPsi}`);
});

test("the comparison is the difference of the shown figures when upgrading 1½″ hose to 2½″", () => {
  const base = preset("alcance-turbojet.json");
  const viewA = lineTo(base, []);
  const resA = solveScenarioTree(base).root.result;
  const snapA = captureSnapshot("1½″", viewA.line, resA, resA, resA.flowGpm);

  const upgraded = parseScenario({
    ...base,
    sections: base.sections.map((s) => ({ ...s, hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2 })),
  });
  const viewB = lineTo(upgraded, []);
  const resB = solveScenarioTree(upgraded).root.result;
  const snapB = captureSnapshot("2½″", viewB.line, resB, resB, resB.flowGpm);

  const u = { pressure: "psi", flow: "gpm", length: "m", p: (v, d) => v.toFixed(d), q: (v, d) => v.toFixed(d), l: (v, d) => v.toFixed(d) };
  const shown = (key) => Math.round(snapB[key]) - Math.round(snapA[key]);
  const [, nozzle, friction] = changeTags(snapA, snapB, u);
  assert.ok(shown("nozzlePsi") > 15 && shown("frictionPsi") < -15, "a wider hose loses less and leaves more at the nozzle");
  assert.equal(nozzle, `+${shown("nozzlePsi")} psi`);
  assert.equal(friction, `−${-shown("frictionPsi")} psi`);
  assert.match(changeText(snapA, snapB, u), /más lejos\.$/);

  // 43.6 and 44.4 m both read 44: the sentence must not claim a metre.
  assert.equal(changeText({ ...snapA, reachM: 43.6 }, { ...snapA, reachM: 44.4 }, u), "Todavía no cambia nada.");
});

test("operatingCliffs detects under-pumped nozzle, high-point collapse, and low tank", () => {
  const base = preset("alcance-turbojet.json");
  // Low pump pressure (60 psi) -> under-pumped 100 psi nozzle
  const lowP = parseScenario({ ...base, source: { ...base.source, pressurePsi: 60 } });
  const lowView = lineTo(lowP, []);
  const lowRes = solveScenarioTree(lowP).root.result;
  const lowCliffs = operatingCliffs(lowView.line, lowRes, lowRes, { capacityGal: 500, remainingGal: 50 });
  assert.ok(lowCliffs.some((c) => c.code === "nozzle-under-rated" && c.severity === "active"));
  assert.ok(lowCliffs.some((c) => c.code === "tank-low" && c.severity === "approaching"));

  // High elevation beyond pump head -> active high-point cliff
  const tooHigh = parseScenario({
    ...base,
    source: { ...base.source, pressurePsi: 20 },
    sections: base.sections.map((s) => ({ ...s, lengthM: 30, endElevationM: 25 })),
  });
  const highView = lineTo(tooHigh, []);
  const highRes = solveScenarioTree(tooHigh).root.result;
  const highCliffs = operatingCliffs(highView.line, highRes, highRes);
  assert.ok(highCliffs.some((c) => c.code === "high-point" && c.severity === "active"));

  // Branched lay under physical method (step-350): each branch carries ~165 gpm (< 297.5),
  // while the shared wye feed carries ~330 gpm (within 15% of 350 gpm). Approaching cliff
  // must read the shared appliance.step term's feed flow, not the leaf branch flow.
  const hose = (id, d, c) => ({ hoseSizeId: id, diameterIn: d, frictionCoefficient: c, lengthM: 30, endElevationM: 0 });
  const noz = (q) => ({ kind: "fixed-orifice", specId: null, settingsGpm: [], ratedFlowGpm: q, ratedPressurePsi: 100, pattern: 0, open: true });
  const branched = parseScenario({
    schema: "simulador-hidraulico/scenario",
    version: 1,
    name: "wye-step",
    methodId: "physical",
    source: { kind: "fixed-pressure", pressurePsi: 130 },
    sections: [hose("2-1/2", 2.5, 2)],
    nozzle: noz(150),
    wye: {
      branches: [
        { id: "a", name: "a", open: true, sections: [hose("1-3/4", 1.75, 15.5)], nozzle: noz(175) },
        { id: "b", name: "b", open: true, sections: [hose("1-3/4", 1.75, 15.5)], nozzle: noz(175) },
      ],
    },
  });
  const tree = solveScenarioTree(branched);
  assert.ok(tree.root.flowGpm > 300 && tree.root.flowGpm < 350, `feed flow ${tree.root.flowGpm}`);
  const branchA = pathResult(tree.root, ["a"]);
  assert.equal(branchA.ok, true);
  assert.ok(branchA.result.flowGpm < 200);
  const viewA = lineTo(branched, ["a"]);
  const branchCliffs = operatingCliffs(viewA.line, branchA.result, tree.root.result);
  const stepCliff = branchCliffs.find((c) => c.code === "step-350" && c.severity === "approaching");
  assert.ok(stepCliff, "expected approaching step-350 cliff from shared feed flow");
  assert.ok(Math.abs(stepCliff.flowGpm - tree.root.flowGpm) < 1e-6);
});

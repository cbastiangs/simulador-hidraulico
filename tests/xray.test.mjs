import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { parseScenario } from "../src/hydraulics/scenario.ts";
import { solveScenarioTree } from "../src/hydraulics/solve.ts";
import { parseDocument } from "../src/model/document.ts";
import { lineTo } from "../src/model/line.ts";
import {
  captureSnapshot,
  compareSnapshots,
  hglProfile,
  operatingCliffs,
} from "../src/model/selectors/xray.ts";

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

test("compareSnapshots computes exact signed deltas when upgrading 1½″ hose to 2½″", () => {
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

  const delta = compareSnapshots(snapA, snapB);
  assert.ok(delta.flowGpm > 5, "wider hose increases delivered flow");
  assert.ok(delta.flowPct > 5, "percentage gain is positive");
  assert.ok(delta.frictionPsi < -15, "friction loss drops sharply");
  assert.ok(delta.nozzlePsi > 15, "nozzle pressure rises");
  assert.ok(delta.reachM > 0, "stream reach increases");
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
});

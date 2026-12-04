import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { parseDocument } from "../src/model/document.ts";
import { readingsById, solveScenarioTree } from "../src/hydraulics/solve.ts";

function preset(name) {
  const url = name === "segunda-descarga" ? `./fixtures/v1/presets/${name}.json` : `../data/presets/${name}.json`;
  return parseDocument(JSON.parse(readFileSync(new URL(url, import.meta.url), "utf8"))).scenario;
}

function walk(node, visit) {
  visit(node);
  for (const child of node.branches) walk(child, visit);
}

for (const name of ["bifurcada", "segunda-descarga"]) {
  test(`readingsById covers every hose and nozzle on ${name}`, () => {
    const scenario = preset(name);
    const network = solveScenarioTree(scenario);
    const readings = readingsById(network);

    const hoses = new Set();
    const nozzles = new Set();
    walk(network.root, (node) => {
      for (const id of node.sectionIds) hoses.add(id);
      nozzles.add(node.nozzleId);
    });
    assert.deepEqual(new Set(readings.hoses.keys()), hoses);
    assert.deepEqual(new Set(readings.nozzles.keys()), nozzles);

    walk(network.root, (node) => {
      node.sectionIds.forEach((id, index) => {
        const reading = readings.hoses.get(id);
        assert.ok(reading, id);
        assert.equal(reading.id, id);
        assert.equal(reading.flowGpm, node.flowGpm);
        assert.equal(reading.inletPressurePsi, node.result.nodes[index].pressurePsi);
        assert.equal(reading.outletPressurePsi, node.result.nodes[index + 1].pressurePsi);
        const term = node.result.terms.find((candidate) => candidate.lawId === "hose.friction" && candidate.sectionIndex === index);
        assert.equal(reading.frictionLossPsi, term?.lawId === "hose.friction" ? term.valuePsi : 0);
      });
    });
    for (const id of nozzles) {
      const reading = readings.nozzles.get(id);
      assert.ok(reading, id);
      assert.equal(reading.id, id);
    }

    for (const branch of network.root.branches) {
      const nozzle = readings.nozzles.get(branch.nozzleId);
      assert.equal(nozzle.flowGpm, branch.flowGpm);
      assert.equal(nozzle.pressurePsi, branch.result.nozzlePressurePsi);
    }
    // The root's nozzle is inactive while it feeds a wye or manifold.
    const rootNozzle = readings.nozzles.get(network.root.nozzleId);
    assert.equal(rootNozzle.flowGpm, 0);
    assert.equal(rootNozzle.pressurePsi, null);
  });
}

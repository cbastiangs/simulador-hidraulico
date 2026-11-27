import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { parseScenario, withElementIds } from "../src/hydraulics/scenario.ts";
import { solveScenario } from "../src/hydraulics/solve.ts";
import * as branch from "../src/lib/branch-edit.ts";
import { parseDocument } from "../src/lib/document.ts";
import * as edit from "../src/lib/edit.ts";

function branchedScenarios() {
  const out = [];
  for (const directory of ["./fixtures/v1/presets/", "./fixtures/v1/exercises/"]) {
    const root = new URL(directory, import.meta.url);
    for (const file of readdirSync(root).filter((name) => name.endsWith(".json"))) {
      const scenario = parseDocument(JSON.parse(readFileSync(new URL(file, root), "utf8"))).scenario;
      if (scenario.wye || scenario.discharges) out.push({ file, scenario });
    }
  }
  return out;
}

function roundTrip(next, label) {
  // The page's edit funnel gives new elements their ids (ARCHITECTURE.md §5.2).
  const wire = JSON.parse(JSON.stringify(withElementIds(next)));
  const parsed = parseScenario(wire);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed)), wire, label);
  solveScenario(parsed);
  return parsed;
}

test("applyPathEdit keeps every branched preset solvable when a hose is added or removed", () => {
  let edits = 0;
  for (const { file, scenario } of branchedScenarios()) {
    for (const path of branch.leafPaths(scenario)) {
      const view = branch.pathView(scenario, path);
      let start = 0;
      for (let segment = 0; segment < view.counts.length; segment++) {
        const count = view.counts[segment];
        const label = `${file} ${path.join("/") || "root"} segment ${segment}`;

        if (count > 0) {
          const inserted = edit.insertSection(view.scenario, start);
          const next = branch.applyPathEdit(scenario, view, inserted, start);
          roundTrip(next, `${label}: insert`);
          const after = branch.pathView(next, path);
          assert.equal(after.counts[segment], count + 1, `${label}: insert count`);
          edits++;
        }

        if (count === 1) {
          const grown = branch.applyPathEdit(scenario, view, edit.insertSection(view.scenario, start), start);
          const grownView = branch.pathView(grown, path);
          const removed = edit.removeSection(grownView.scenario, start);
          const next = branch.applyPathEdit(grown, grownView, removed, start);
          roundTrip(next, `${label}: remove`);
          assert.equal(branch.pathView(next, path).counts[segment], 1, `${label}: remove count`);
          edits++;
        } else if (count > 1) {
          const at = start + count - 1;
          const removed = edit.removeSection(view.scenario, at);
          const next = branch.applyPathEdit(scenario, view, removed, at);
          roundTrip(next, `${label}: remove`);
          const after = branch.pathView(next, path);
          assert.equal(after.counts[segment], count - 1, `${label}: remove count`);
          edits++;
        }

        start += count;
      }
    }
  }
  assert.ok(edits > 0);
});

test("applyPathEdit keeps every wye on the drawn path solvable when its coupling moves", () => {
  let moves = 0;
  for (const { file, scenario } of branchedScenarios()) {
    for (const path of branch.leafPaths(scenario)) {
      const view = branch.pathView(scenario, path);
      for (const junction of view.junctions) {
        if (junction.pump) continue;
        const sectionIndex = junction.joint - 1;
        const section = view.scenario.sections[sectionIndex];
        if (!section) continue;
        const edited = edit.moveCoupling(view.scenario, sectionIndex, {
          runM: section.runM ?? 1,
          elevationM: section.endElevationM + 0.5,
        });
        const next = branch.applyPathEdit(scenario, view, edited);
        roundTrip(next, `${file} ${path.join("/")} wye at ${junction.joint}`);
        const after = branch.pathView(next, path);
        assert.deepEqual(after.counts, view.counts, `${file}: wye move counts`);
        moves++;
      }
    }
  }
  assert.ok(moves > 0);
});

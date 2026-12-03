import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { parseScenario, withElementIds } from "../src/hydraulics/scenario.ts";
import { solveScenario } from "../src/hydraulics/solve.ts";
import * as branch from "../src/model/commands/branch.ts";
import { parseDocument } from "../src/model/document.ts";
import * as edit from "../src/model/commands/edit.ts";
import { anchorAt, editLine, lineTo } from "../src/model/line.ts";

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

test("editLine keeps every branched preset solvable when a hose is added or removed", () => {
  let edits = 0;
  for (const { file, scenario } of branchedScenarios()) {
    for (const path of branch.leafPaths(scenario)) {
      const view = lineTo(scenario, path);
      let start = 0;
      for (let segment = 0; segment < view.segments.length; segment++) {
        const count = view.segments[segment].sectionIds.length;
        const label = `${file} ${path.join("/") || "root"} segment ${segment}`;

        if (count > 0) {
          const inserted = edit.insertSection(view.line, start);
          const next = editLine(scenario, view, inserted, anchorAt(view, start));
          roundTrip(next, `${label}: insert`);
          const after = lineTo(next, path);
          assert.equal(after.segments[segment].sectionIds.length, count + 1, `${label}: insert count`);
          edits++;
        }

        if (count === 1) {
          const grown = editLine(scenario, view, edit.insertSection(view.line, start), anchorAt(view, start));
          const grownView = lineTo(grown, path);
          const removed = edit.removeSection(grownView.line, start);
          const next = editLine(grown, grownView, removed, anchorAt(grownView, start));
          roundTrip(next, `${label}: remove`);
          const after = lineTo(next, path);
          assert.equal(after.segments[segment].sectionIds.length, 1, `${label}: remove count`);
          assert.deepEqual(after.segments[segment].sectionIds, view.segments[segment].sectionIds, `${label}: remove restores the segment`);
          edits++;
        } else if (count > 1) {
          const at = start + count - 1;
          const removed = edit.removeSection(view.line, at);
          const next = editLine(scenario, view, removed, anchorAt(view, at));
          roundTrip(next, `${label}: remove`);
          const after = lineTo(next, path);
          assert.equal(after.segments[segment].sectionIds.length, count - 1, `${label}: remove count`);
          edits++;
        }

        start += count;
      }
    }
  }
  assert.ok(edits > 0);
});

test("editLine keeps every wye on the drawn path solvable when its coupling moves", () => {
  let moves = 0;
  for (const { file, scenario } of branchedScenarios()) {
    for (const path of branch.leafPaths(scenario)) {
      const view = lineTo(scenario, path);
      for (const junction of view.junctions) {
        if (junction.pump) continue;
        const sectionIndex = junction.joint - 1;
        const section = view.line.sections[sectionIndex];
        if (!section) continue;
        const edited = edit.moveCoupling(view.line, sectionIndex, {
          runM: section.runM ?? 1,
          elevationM: section.endElevationM + 0.5,
        });
        const next = editLine(scenario, view, edited);
        roundTrip(next, `${file} ${path.join("/")} wye at ${junction.joint}`);
        const after = lineTo(next, path);
        assert.deepEqual(
          after.segments.map((segment) => segment.sectionIds.length),
          view.segments.map((segment) => segment.sectionIds.length),
          `${file}: wye move counts`,
        );
        assert.deepEqual(
          after.segments.map((segment) => segment.sectionIds),
          view.segments.map((segment) => segment.sectionIds),
          `${file}: wye move ids`,
        );
        moves++;
      }
    }
  }
  assert.ok(moves > 0);
});

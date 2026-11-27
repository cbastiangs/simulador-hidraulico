import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { withElementIds } from "../src/hydraulics/scenario.ts";
import * as branch from "../src/lib/branch-edit.ts";
import { parseDocument } from "../src/lib/document.ts";
import * as edit from "../src/lib/edit.ts";
import { anchorAt, editLine, lineTo } from "../src/model/line.ts";

// ARCHITECTURE.md step 3: `lineTo` + `editLine` (ids) replace `pathView` +
// `applyPathEdit` (counts, hints, WeakMaps). Until the old pair is deleted,
// the new one must give the same tree for every edit the app makes.

function branched() {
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

/** Both mappings of one edit, compared as the page stores them (ids given to new parts). */
function same(scenario, path, change, hint, label) {
  const old = branch.pathView(scenario, path);
  const view = lineTo(scenario, path);
  assert.deepEqual(view.scenario, old.scenario, `${label}: the line`);
  assert.deepEqual(view.junctions, old.junctions, `${label}: junctions`);
  const expected = withElementIds(branch.applyPathEdit(scenario, old, change(old.scenario), hint));
  const actual = withElementIds(editLine(scenario, view, change(view.scenario), anchorAt(view, hint)));
  assert.deepEqual(actual, expected, label);
}

test("editLine matches applyPathEdit for every hose action at every place on every line", () => {
  let cases = 0;
  for (const { file, scenario } of branched()) {
    for (const path of branch.leafPaths(scenario)) {
      const n = lineTo(scenario, path).scenario.sections.length;
      for (let i = 0; i <= n; i++) {
        const label = `${file} ${path.join(">") || "root"} at ${i}`;
        same(scenario, path, (line) => edit.insertSection(line, i), i, `${label}: insert`);
        if (i < n) {
          same(scenario, path, (line) => edit.removeSection(line, i), i, `${label}: remove`);
          same(scenario, path, (line) => edit.splitSection(line, i), i, `${label}: split`);
          same(scenario, path, (line) => edit.setSectionLength(line, i, 45), i, `${label}: length`);
          same(scenario, path, (line) => edit.setEndElevation(line, i, 6), i, `${label}: height`);
          same(scenario, path, (line) => edit.setSectionHose(line, i, "2-1/2"), i, `${label}: size`);
        }
        if (i >= 1 && i < n) same(scenario, path, (line) => edit.mergeAtJoint(line, i), i, `${label}: merge`);
        cases++;
      }
      same(scenario, path, (line) => edit.setNozzleOpen(line, !line.nozzle.open), undefined, `${file} ${path.join(">")}: nozzle`);
    }
  }
  assert.ok(cases > 20);
});

test("editLine matches applyPathEdit when a wye's coupling moves", () => {
  let moves = 0;
  for (const { file, scenario } of branched()) {
    for (const path of branch.leafPaths(scenario)) {
      for (const junction of lineTo(scenario, path).junctions) {
        if (junction.pump) continue;
        const i = junction.joint - 1;
        same(scenario, path, (line) => edit.moveCoupling(line, i, { runM: line.sections[i].runM ?? 1, elevationM: line.sections[i].endElevationM + 0.5 }),
          undefined, `${file} ${path.join(">")} wye at ${junction.joint}`);
        moves++;
      }
    }
  }
  assert.ok(moves > 0);
});

test("editLine never empties a segment and never interleaves segments", () => {
  const { scenario } = branched().find(({ file }) => file === "bifurcada.json");
  const view = lineTo(scenario, scenario.wye.branches.map((b) => b.id).slice(0, 1));
  const [feed] = view.segments;
  const withoutFeed = { ...view.scenario, sections: view.scenario.sections.filter((s) => !feed.sectionIds.includes(s.id)) };
  assert.equal(editLine(scenario, view, withoutFeed), scenario, "emptying the feed is refused");
  const swapped = { ...view.scenario, sections: [...view.scenario.sections].reverse() };
  assert.equal(editLine(scenario, view, swapped), scenario, "a branch hose before a feed hose is refused");
});

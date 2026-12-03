import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { branchesOf, withElementIds } from "../src/hydraulics/scenario.ts";
import * as branch from "../src/model/commands/branch.ts";
import { parseDocument } from "../src/model/document.ts";
import * as edit from "../src/model/commands/edit.ts";
import { anchorAt, editLine, lineTo, segmentAt } from "../src/model/line.ts";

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

/** Every branch id in tree order: the topology an edit must not change. */
function branchIds(scenario) {
  const out = [];
  const visit = (segment) => {
    for (const child of branchesOf(segment)) {
      out.push(child.id);
      visit(child);
    }
  };
  visit(scenario);
  return out;
}

/** The hoses each segment of a line holds, by id, read from the tree itself. */
function idsAt(scenario, view) {
  return view.segments.map(({ path }) => segmentAt(scenario, path).sections.map((section) => section.id));
}

function sectionById(scenario, id) {
  let found;
  const visit = (segment) => {
    found ??= segment.sections.find((section) => section.id === id);
    for (const child of branchesOf(segment)) visit(child);
  };
  visit(scenario);
  return found;
}

/** The segment and offset a line-wide index points at; its end appends to the last segment. */
function locate(view, index) {
  let start = 0;
  for (const [depth, segment] of view.segments.entries()) {
    const end = start + segment.sectionIds.length;
    if (index < end) return { depth, offset: index - start };
    start = end;
  }
  return { depth: view.segments.length - 1, offset: view.segments.at(-1).sectionIds.length };
}

/** The page's edit funnel gives every new part an id before it reaches the document. */
const settled = (scenario) => withElementIds(scenario);

/**
 * The projection is the line's values, not a document: no schema, version,
 * wye or discharges. Exact keys catch a widened projection, not just a
 * renamed one.
 */
function assertProjected(view, label) {
  assert.deepEqual(
    Object.keys(view.line).sort(),
    ["autoFittings", "floorHeightM", "methodId", "name", "nozzle", "sections", "source"],
    `${label}: only the line's values`,
  );
  for (const key of ["schema", "version", "wye", "discharges"]) {
    assert.ok(!(key in view.line), `${label}: the line carries no ${key}`);
  }
}

/** editLine rebuilds the tree so the drawn line is exactly the edited canonical lay. */
function assertRebuilt(next, view, edited, label) {
  assert.deepEqual(lineTo(next, view.path).line, edited, `${label}: the rebuilt line`);
}

test("editLine inserts a hose in the anchor's segment and leaves the rest untouched", () => {
  let cases = 0;
  for (const { file, scenario } of branched()) {
    const topology = branchIds(scenario);
    for (const path of branch.leafPaths(scenario)) {
      const view = lineTo(scenario, path);
      assertProjected(view, `${file} ${path.join(">") || "root"}`);
      const before = view.segments.map((segment) => segment.sectionIds);
      const known = before.flat();
      for (let i = 0; i <= view.line.sections.length; i++) {
        const label = `${file} ${path.join(">") || "root"} at ${i}`;
        const edited = edit.insertSection(view.line, i);
        const next = editLine(scenario, view, edited, anchorAt(view, i));
        assertRebuilt(next, view, edited, `${label}: insert`);
        const after = idsAt(settled(next), view);
        const added = after.flat().filter((id) => !known.includes(id));
        const { depth, offset } = locate(view, i);
        assert.equal(added.length, 1, `${label}: one new hose`);
        for (const [d, ids] of after.entries()) {
          if (d === depth) {
            assert.equal(ids.length, before[d].length + 1, `${label}: segment ${d} grows by one`);
            assert.equal(ids[offset], added[0], `${label}: the new hose sits at the edit`);
            assert.deepEqual(ids.toSpliced(offset, 1), before[d], `${label}: segment ${d} keeps its hoses`);
          } else {
            assert.deepEqual(ids, before[d], `${label}: segment ${d} is untouched`);
          }
        }
        assert.deepEqual(branchIds(next), topology, `${label}: topology`);
        cases++;
      }
    }
  }
  assert.ok(cases > 20);
});

test("editLine removes a hose by id and refuses to empty a segment", () => {
  let cases = 0;
  for (const { file, scenario } of branched()) {
    const topology = branchIds(scenario);
    for (const path of branch.leafPaths(scenario)) {
      const view = lineTo(scenario, path);
      assertProjected(view, `${file} ${path.join(">") || "root"}`);
      const before = view.segments.map((segment) => segment.sectionIds);
      const n = view.line.sections.length;
      for (let i = 0; i < n; i++) {
        const label = `${file} ${path.join(">") || "root"} at ${i}`;
        const at = locate(view, i);
        const removed = view.line.sections[i];
        const edited = edit.removeSection(view.line, i);
        const next = editLine(scenario, view, edited, anchorAt(view, i));
        assertRebuilt(next, view, next === scenario ? view.line : edited, `${label}: remove`);
        if (edited === view.line) {
          assert.deepEqual(idsAt(settled(next), view), before, `${label}: a one-hose line has nothing to remove`);
          assert.deepEqual(branchIds(next), topology, `${label}: topology`);
        } else if (before[at.depth].length === 1) {
          assert.equal(next, scenario, `${label}: refused, it would empty segment ${at.depth}`);
        } else {
          const after = idsAt(settled(next), view);
          assert.ok(!after.flat().includes(removed.id), `${label}: the hose is gone`);
          for (const [d, ids] of after.entries()) {
            assert.deepEqual(ids, d === at.depth ? before[d].toSpliced(at.offset, 1) : before[d], `${label}: segment ${d}`);
          }
          assert.deepEqual(branchIds(next), topology, `${label}: topology`);
          cases++;
        }

        // Grow the segment first, then remove the original: the added hose
        // stays and the edit still finds the removed one by its id.
        const start = i - at.offset;
        const grownEdit = edit.insertSection(view.line, start);
        const grown = settled(editLine(scenario, view, grownEdit, anchorAt(view, start)));
        const grownView = lineTo(grown, path);
        assertProjected(grownView, `${label}: grown`);
        const added = grownView.segments[at.depth].sectionIds[0];
        const grownEdited = edit.removeSection(grownView.line, i + 1);
        const grownNext = editLine(grown, grownView, grownEdited, anchorAt(grownView, i + 1));
        assertRebuilt(grownNext, grownView, grownNext === grown ? grownView.line : grownEdited, `${label}: grown remove`);
        const afterGrown = idsAt(settled(grownNext), grownView);
        assert.ok(!afterGrown.flat().includes(removed.id), `${label}: the original hose is gone`);
        assert.ok(afterGrown.flat().includes(added), `${label}: the added hose stays`);
        for (const [d, ids] of afterGrown.entries()) {
          const expected = d === at.depth ? [added, ...before[d]].toSpliced(at.offset + 1, 1) : before[d];
          assert.deepEqual(ids, expected, `${label}: grown segment ${d}`);
        }
        assert.deepEqual(branchIds(grownNext), topology, `${label}: grown topology`);
        cases++;
      }
    }
  }
  assert.ok(cases > 0);
});

test("editLine splits a hose in its own segment and keeps the upstream id", () => {
  let cases = 0;
  for (const { file, scenario } of branched()) {
    const topology = branchIds(scenario);
    for (const path of branch.leafPaths(scenario)) {
      const view = lineTo(scenario, path);
      assertProjected(view, `${file} ${path.join(">") || "root"}`);
      const before = view.segments.map((segment) => segment.sectionIds);
      const known = before.flat();
      for (let i = 0; i < view.line.sections.length; i++) {
        const label = `${file} ${path.join(">") || "root"} at ${i}`;
        const edited = edit.splitSection(view.line, i);
        if (edited === view.line) continue;
        const next = editLine(scenario, view, edited, anchorAt(view, i));
        assertRebuilt(next, view, edited, `${label}: split`);
        const after = idsAt(settled(next), view);
        const added = after.flat().filter((id) => !known.includes(id));
        const at = locate(view, i);
        assert.equal(added.length, 1, `${label}: one new half`);
        for (const [d, ids] of after.entries()) {
          assert.deepEqual(
            ids,
            d === at.depth ? before[d].toSpliced(at.offset + 1, 0, added[0]) : before[d],
            `${label}: segment ${d}`,
          );
        }
        assert.deepEqual(branchIds(next), topology, `${label}: topology`);
        cases++;
      }
    }
  }
  assert.ok(cases > 10);
});

test("editLine keeps every id in place when a hose changes length, height or size", () => {
  let cases = 0;
  for (const { file, scenario } of branched()) {
    for (const path of branch.leafPaths(scenario)) {
      const view = lineTo(scenario, path);
      assertProjected(view, `${file} ${path.join(">") || "root"}`);
      const before = view.segments.map((segment) => segment.sectionIds);
      for (let i = 0; i < view.line.sections.length; i++) {
        const label = `${file} ${path.join(">") || "root"} at ${i}`;
        const hose = view.line.sections[i];
        const start = i === 0 ? 0 : view.line.sections[i - 1].endElevationM;
        const rise = hose.endElevationM - start;

        const longerEdit = edit.setSectionLength(view.line, i, 45);
        const longer = editLine(scenario, view, longerEdit, anchorAt(view, i));
        assertRebuilt(longer, view, longerEdit, `${label}: length`);
        assert.deepEqual(idsAt(settled(longer), view), before, `${label}: length keeps ids`);
        assert.equal(sectionById(longer, hose.id).lengthM, Math.max(45, Math.ceil(Math.abs(rise) * 2) / 2), `${label}: length`);

        const higherEdit = edit.setEndElevation(view.line, i, 6);
        const higher = editLine(scenario, view, higherEdit, anchorAt(view, i));
        assertRebuilt(higher, view, higherEdit, `${label}: height`);
        assert.deepEqual(idsAt(settled(higher), view), before, `${label}: height keeps ids`);
        assert.equal(sectionById(higher, hose.id).endElevationM, 6, `${label}: height`);

        const widerEdit = edit.setSectionHose(view.line, i, "2-1/2");
        const wider = editLine(scenario, view, widerEdit, anchorAt(view, i));
        assertRebuilt(wider, view, widerEdit, `${label}: size`);
        assert.deepEqual(idsAt(settled(wider), view), before, `${label}: size keeps ids`);
        const resized = sectionById(wider, hose.id);
        assert.equal(resized.hoseSizeId, "2-1/2", `${label}: catalog id`);
        assert.equal(resized.diameterIn, 2.5, `${label}: diameter`);
        assert.equal(resized.frictionCoefficient, 2, `${label}: friction`);
        cases++;
      }
    }
  }
  assert.ok(cases > 10);
});

test("editLine merges at a joint only when the downstream segment keeps a hose", () => {
  let cases = 0;
  for (const { file, scenario } of branched()) {
    const topology = branchIds(scenario);
    for (const path of branch.leafPaths(scenario)) {
      const view = lineTo(scenario, path);
      assertProjected(view, `${file} ${path.join(">") || "root"}`);
      const before = view.segments.map((segment) => segment.sectionIds);
      const n = view.line.sections.length;
      for (let i = 1; i < n; i++) {
        const label = `${file} ${path.join(">") || "root"} at ${i}`;
        const at = locate(view, i);
        const merged = view.line.sections[i - 1];
        const dropped = view.line.sections[i];
        const edited = edit.mergeAtJoint(view.line, i);
        const next = editLine(scenario, view, edited, anchorAt(view, i));
        assertRebuilt(next, view, next === scenario ? view.line : edited, `${label}: merge`);
        if (edited === view.line || before[at.depth].length === 1) {
          assert.equal(next, scenario, `${label}: refused, it would empty segment ${at.depth}`);
        } else {
          const after = idsAt(settled(next), view);
          assert.ok(after.flat().includes(merged.id), `${label}: the merged hose keeps the upstream id`);
          assert.ok(!after.flat().includes(dropped.id), `${label}: the downstream hose is gone`);
          for (const [d, ids] of after.entries()) {
            assert.deepEqual(ids, d === at.depth ? before[d].toSpliced(at.offset, 1) : before[d], `${label}: segment ${d}`);
          }
          assert.deepEqual(branchIds(next), topology, `${label}: topology`);
          cases++;
        }

        // Grow the downstream segment first: the merge takes the added hose,
        // so the original hoses and their ids stay exactly as they were.
        const grownEdit = edit.insertSection(view.line, i);
        const grown = settled(editLine(scenario, view, grownEdit, anchorAt(view, i)));
        const grownView = lineTo(grown, path);
        assertProjected(grownView, `${label}: grown`);
        const added = grownView.segments[at.depth].sectionIds[at.offset];
        const grownMergeEdit = edit.mergeAtJoint(grownView.line, i);
        const grownNext = editLine(grown, grownView, grownMergeEdit, anchorAt(grownView, i));
        assertRebuilt(grownNext, grownView, grownNext === grown ? grownView.line : grownMergeEdit, `${label}: grown merge`);
        const afterGrown = idsAt(settled(grownNext), grownView);
        assert.deepEqual(afterGrown, before, `${label}: the grown merge restores the original hoses`);
        assert.ok(!afterGrown.flat().includes(added), `${label}: the added hose is gone`);
        assert.deepEqual(branchIds(grownNext), topology, `${label}: grown topology`);
        cases++;
      }
    }
  }
  assert.ok(cases > 0);
});

test("editLine toggles the nozzle without touching hoses or branches", () => {
  let cases = 0;
  for (const { file, scenario } of branched()) {
    for (const path of branch.leafPaths(scenario)) {
      const view = lineTo(scenario, path);
      const label = `${file} ${path.join(">") || "root"}`;
      assertProjected(view, label);
      const edited = edit.setNozzleOpen(view.line, !view.line.nozzle.open);
      const next = editLine(scenario, view, edited);
      assertRebuilt(next, view, edited, `${label}: nozzle`);
      assert.deepEqual(idsAt(next, view), view.segments.map((segment) => segment.sectionIds), `${label}: hoses`);
      const nozzle = segmentAt(next, path).nozzle;
      assert.equal(nozzle.id, view.nozzleId, `${label}: nozzle id`);
      assert.equal(nozzle.open, !view.line.nozzle.open, `${label}: open`);
      assert.deepEqual(branchIds(next), branchIds(scenario), `${label}: topology`);
      cases++;
    }
  }
  assert.ok(cases > 0);
});

test("editLine moves a wye's coupling and carries its other outlets", () => {
  let moves = 0;
  for (const { file, scenario } of branched()) {
    const topology = branchIds(scenario);
    for (const path of branch.leafPaths(scenario)) {
      const view = lineTo(scenario, path);
      const before = view.segments.map((segment) => segment.sectionIds);
      for (const junction of view.junctions) {
        if (junction.pump) continue;
        const i = junction.joint - 1;
        const section = view.line.sections[i];
        if (!section) continue;
        const wanted = Math.min(300, Math.max(-100, section.endElevationM + 0.5));
        const edited = edit.moveCoupling(view.line, i, { runM: section.runM ?? 1, elevationM: wanted });
        const next = editLine(scenario, view, edited);
        assert.deepEqual(idsAt(next, view), before, `${file}: wye move keeps ids`);
        const moved = sectionById(next, section.id);
        const start = i === 0 ? 0 : view.line.sections[i - 1].endElevationM;
        const expected = section.lengthFree ? wanted : start + Math.min(Math.max(wanted - start, -section.lengthM), section.lengthM);
        assert.equal(moved.endElevationM, expected, `${file} ${path.join(">")}: moved coupling`);
        const delta = moved.endElevationM - section.endElevationM;
        for (const outlet of junction.outlets) {
          if (outlet.active || outlet.empty) continue;
          const was = segmentAt(scenario, outlet.path).sections;
          const now = segmentAt(next, outlet.path).sections;
          assert.deepEqual(
            now.map((part) => part.endElevationM),
            was.map((part) => part.endElevationM + delta),
            `${file} ${path.join(">")}: outlet ${outlet.id} follows`,
          );
        }
        assert.deepEqual(branchIds(next), topology, `${file}: wye move topology`);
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
  const withoutFeed = { ...view.line, sections: view.line.sections.filter((s) => !feed.sectionIds.includes(s.id)) };
  assert.equal(editLine(scenario, view, withoutFeed), scenario, "emptying the feed is refused");
  const swapped = { ...view.line, sections: [...view.line.sections].reverse() };
  assert.equal(editLine(scenario, view, swapped), scenario, "a branch hose before a feed hose is refused");
});

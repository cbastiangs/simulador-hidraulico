import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { parseScenario, withElementIds } from "../src/hydraulics/scenario.ts";
import { ACTIONS, actionIndex } from "../src/model/commands/actions.ts";
import { toggleGate } from "../src/model/commands/branch.ts";
import { place, spotsFor } from "../src/model/commands/pieces.ts";
import { editLine, lineTo, segmentAt } from "../src/model/line.ts";

const preset = (name) =>
  parseScenario(JSON.parse(readFileSync(new URL(`./fixtures/v1/presets/${name}`, import.meta.url), "utf8")));

function action(id) {
  const found = ACTIONS.find((candidate) => candidate.id === id);
  assert.ok(found, id);
  return found;
}

function context(scenario, view, target, requiredPsi = null) {
  return { scenario: view.line, tree: scenario, view, target, requiredPsi };
}

function sectionIds(scenario, path) {
  return segmentAt(scenario, path).sections.map((section) => section.id);
}

test("N4: apply required pressure is blocked with a reason on a branched and a multi-discharge lay", () => {
  const apply = action("pump.apply-required");
  for (const [file, path] of [
    ["bifurcada.json", ["line-1"]],
    ["segunda-descarga.json", ["outlet-1"]],
  ]) {
    const scenario = preset(file);
    const view = lineTo(scenario, path);
    const blocked = context(scenario, view, { kind: "pump" }, null);
    assert.equal(actionIndex(blocked), 0, `${file}: the pump is the first position`);
    assert.equal(apply.blocked(blocked), "required-pressure-unavailable", file);
    assert.equal(apply.blocked({ ...blocked, requiredPsi: 142.3 }), null, `${file}: it runs with a required pressure`);
  }
});

test("a stale target is blocked as unknown and its action is a no-op", () => {
  const scenario = preset("bifurcada.json");
  const view = lineTo(scenario, ["line-1"]);
  const targets = [
    [{ kind: "section", id: "gone" }, ["hose.insert-before", "hose.insert-after", "hose.split", "hose.join-next", "hose.lock", "hose.remove"]],
    [{ kind: "joint", id: "gone" }, ["joint.insert", "joint.join", "joint.wye", "joint.trifurca", "joint.hose-before", "joint.hose-after"]],
  ];
  for (const [target, ids] of targets) {
    for (const id of ids) {
      const chosen = action(id);
      const c = context(scenario, view, target);
      assert.equal(actionIndex(c), null, `${id}: the stale ${target.kind} has no position`);
      assert.equal(chosen.blocked(c), "unknown-target", `${id}: blocked on a stale ${target.kind}`);
      assert.deepEqual(chosen.run(c), {}, `${id}: nothing changes`);
    }
  }
});

test("ID-targeted split and insert on a branch keep every hose in its segment through editLine", () => {
  const scenario = preset("bifurcada.json");
  const view = lineTo(scenario, ["line-1"]);
  const [feed] = view.segments[0].sectionIds;
  const [branchHose] = view.segments[1].sectionIds;
  const otherBranch = sectionIds(scenario, ["line-2"]);

  const split = action("hose.split");
  const splitContext = context(scenario, view, { kind: "section", id: branchHose });
  assert.equal(split.blocked(splitContext), null);
  const splitOutcome = split.run(splitContext);
  assert.deepEqual(splitOutcome.select, { kind: "section", id: branchHose });
  const splitNext = withElementIds(editLine(scenario, view, splitOutcome.line, splitOutcome.anchor));
  const splitView = lineTo(splitNext, ["line-1"]);
  assert.deepEqual(splitView.segments[0].sectionIds, [feed], "the feed keeps its only hose");
  const splitBranch = splitView.segments[1].sectionIds;
  assert.equal(splitBranch.length, 2, "the branch gains one half");
  assert.equal(splitBranch[0], branchHose, "the upstream half keeps the target's id");
  const half = splitBranch[1];
  assert.notEqual(half, branchHose);
  assert.deepEqual(sectionIds(splitNext, ["line-1"]), splitBranch, "the branch segment owns both halves");
  assert.deepEqual(sectionIds(splitNext, ["line-2"]), otherBranch, "the other branch is untouched");

  const insert = action("hose.insert-after");
  const insertContext = context(splitNext, splitView, { kind: "section", id: branchHose });
  assert.equal(insert.blocked(insertContext), null);
  const insertOutcome = insert.run(insertContext);
  assert.deepEqual(insertOutcome.select, { kind: "section", id: half });
  const insertedNext = withElementIds(editLine(splitNext, splitView, insertOutcome.line, insertOutcome.anchor));
  const insertedView = lineTo(insertedNext, ["line-1"]);
  const branch = insertedView.segments[1].sectionIds;
  assert.equal(branch.length, 3, "the insert lands in the same branch");
  assert.equal(branch[0], branchHose);
  assert.equal(branch[2], half);
  const added = branch[1];
  assert.ok(![feed, branchHose, half].includes(added), "the inserted hose is a new part");
  assert.deepEqual(insertedView.segments[0].sectionIds, [feed], "the feed still holds one hose");
  assert.deepEqual(sectionIds(insertedNext, ["line-1"]), branch, "the branch segment owns the inserted hose");
  assert.deepEqual(sectionIds(insertedNext, ["line-2"]), otherBranch, "the other branch is still untouched");
});

test("palette wye insertion and removal keep the branch gate and the spare outlet shut", () => {
  const scenario = preset("bifurcada.json");
  const gated = toggleGate(scenario, ["line-1"]);
  const view = lineTo(gated, ["line-1"]);
  const spots = spotsFor("wye", view, gated);
  assert.deepEqual(spots.map((choice) => choice.spot), [{ kind: "joint", index: 2 }], "only the branch end can take the wye");
  assert.equal(spots[0].blocked, null);
  assert.deepEqual(spots[0].label, { kind: "add-device", device: "wye", position: { at: "line-end" } });

  const placed = place("wye", spots[0].spot, view, gated);
  assert.deepEqual(placed.select, { kind: "joint", id: "h2" });
  const branched = placed.tree.tree;
  const line = branched.wye.branches.find((branch) => branch.id === "line-1");
  assert.equal(line.open, false, "the shut branch gate is preserved");
  assert.deepEqual(line.sections.map((section) => section.id), ["h2"], "the branch keeps its hose");
  const [first, spare] = line.wye.branches;
  assert.equal(first.open, true, "the continuing outlet stays open");
  assert.equal(first.nozzle.id, "n2", "the live nozzle moves to the first outlet");
  assert.equal(spare.open, false, "the new outlet starts with its gate shut");
  assert.deepEqual(spare.sections, []);
  assert.equal(spare.nozzle.design, "open-end");
  assert.deepEqual(placed.tree.path, ["line-1", first.id]);

  const tree = withElementIds(branched);
  const drawn = lineTo(tree, placed.tree.path);
  assert.deepEqual(drawn.segments.map((segment) => segment.sectionIds.length), [1, 1, 1]);
  const eraseWye = spotsFor("eraser", drawn, tree).find((choice) => choice.spot.kind === "joint" && choice.spot.index === 2);
  assert.deepEqual(eraseWye.label, { kind: "remove-wye", device: "wye", connected: 1 });
  assert.equal(eraseWye.blocked, null);
  const removed = place("eraser", eraseWye.spot, drawn, tree);
  assert.deepEqual(removed.tree.path, ["line-1"], "the line rejoins its branch");
  const rejoined = withElementIds(removed.tree.tree);
  const lineAfter = rejoined.wye.branches.find((branch) => branch.id === "line-1");
  assert.equal(lineAfter.wye, undefined, "the inner wye is gone");
  assert.equal(lineAfter.open, false, "the branch gate is still shut");
  assert.equal(lineAfter.sections.length, 2, "the rejoined line keeps both hoses");
  assert.equal(lineAfter.sections[0].id, "h2");
  assert.equal(lineAfter.nozzle.id, "n2");
  assert.deepEqual(sectionIds(rejoined, ["line-2"]), ["h3"], "the other branch is untouched");
});

test("joint.join and joint.hose-after are blocked at the nozzle coupling", () => {
  const scenario = preset("linea-basica.json");
  const view = lineTo(scenario, []);
  const lastId = view.line.sections.at(-1).id;
  const c = context(scenario, view, { kind: "joint", id: lastId });
  assert.equal(actionIndex(c), view.line.sections.length);
  assert.equal(action("joint.join").blocked(c), "last-section");
  assert.equal(action("joint.hose-after").blocked(c), "last-section");
});

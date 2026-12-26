import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { parseScenario } from "../src/hydraulics/scenario.ts";
import { parseDocument } from "../src/model/document.ts";
import { ApparatusParseError, apparatusProblem, parseApparatus } from "../src/model/commands/apparatus.ts";
import * as edit from "../src/model/commands/edit.ts";
import { runExerciseIntent } from "../src/model/commands/exercise.ts";
import { lineTo } from "../src/model/line.ts";
import { spotsFor } from "../src/model/commands/pieces.ts";
import { intentKey, runIntent } from "../src/model/commands/intents.ts";

const preset = (name) =>
  parseScenario(JSON.parse(readFileSync(new URL(`./fixtures/v1/presets/${name}`, import.meta.url), "utf8")));

const ok = (outcome) => {
  assert.equal(outcome.ok, true, outcome.ok ? "" : outcome.reason);
  return outcome;
};

test("document intents change only the named value", () => {
  const scenario = preset("linea-basica.json");
  assert.equal(ok(runIntent(scenario, { kind: "set-name", name: "Nueva" })).scenario.name, "Nueva");
  assert.equal(ok(runIntent(scenario, { kind: "set-method", methodId: "physical" })).scenario.methodId, "physical");
  assert.equal(ok(runIntent(scenario, { kind: "set-floor", floorHeightM: 3.2 })).scenario.floorHeightM, 3.2);
  assert.equal(ok(runIntent(scenario, { kind: "set-auto-fittings", on: false })).scenario.autoFittings, false);
});

test("line intents resolve a stable hose id and preserve every other id", () => {
  const scenario = preset("linea-basica.json");
  const before = scenario.sections.map((section) => section.id);
  const outcome = ok(runIntent(scenario, {
    kind: "set-section-length",
    line: [],
    sectionId: before[0],
    lengthM: 42,
  }));
  assert.equal(outcome.scenario.sections[0].lengthM, 42);
  assert.deepEqual(outcome.scenario.sections.map((section) => section.id), before);
});

test("a hose keeps the direction it was given, and only that hose", () => {
  const scenario = preset("linea-basica.json");
  const id = scenario.sections[0].id;
  const turn = (from, headingDeg) => ok(runIntent(from, { kind: "set-heading", line: [], sectionId: id, headingDeg })).scenario;
  const turned = turn(scenario, 190);
  assert.equal(turned.sections[0].headingDeg, -170, "past half a turn it is the other way round");
  assert.deepEqual({ ...turned.sections[0], headingDeg: undefined }, { ...scenario.sections[0], headingDeg: undefined });
  assert.equal("headingDeg" in turn(turned, null).sections[0], false, "back to automatic");

  const moved = ok(runIntent(turned, { kind: "move-coupling", line: [], sectionId: id, runM: 12, elevationM: 0 })).scenario;
  assert.equal(moved.sections[0].headingDeg, -170, "a move in the side view leaves the direction alone");
  const back = ok(runIntent(turned, { kind: "move-coupling", line: [], sectionId: id, runM: 5, elevationM: 0, headingDeg: null })).scenario;
  assert.equal("headingDeg" in back.sections[0], false, "a move can give the direction back to the drawing");
  const view = lineTo(moved, []);
  assert.deepEqual(edit.splitSection(view.line, 0).sections.map((s) => s.headingDeg), [-170, -170, ...view.line.sections.slice(1).map((s) => s.headingDeg)]);
  assert.equal(edit.insertSection(view.line, 0).sections[0].headingDeg, undefined, "a new hose has none of its own");
});

test("a line intent on a stale path fails with a reason", () => {
  const scenario = preset("linea-basica.json");
  const outcome = runIntent(scenario, { kind: "set-nozzle-open", line: ["missing"], open: false });
  assert.deepEqual(outcome, { ok: false, reason: "unknown-line" });
});

test("an action intent runs through the same command registry", () => {
  const scenario = preset("linea-basica.json");
  const view = lineTo(scenario, []);
  const hose = view.line.sections[0].id;
  const outcome = ok(runIntent(scenario, {
    kind: "action",
    id: "hose.split",
    target: { kind: "section", id: hose },
    line: [],
    requiredPsi: null,
  }));
  assert.equal(outcome.scenario.sections.length, scenario.sections.length + 1);
  assert.equal(outcome.scenario.sections[0].id, hose, "the upstream half keeps its id");
  assert.notEqual(outcome.scenario.sections[1].id, hose, "the new half gets its own id");
});

test("placing a piece is a typed command and reports the next selection", () => {
  const scenario = preset("linea-basica.json");
  const view = lineTo(scenario, []);
  const spot = spotsFor("hose-1-1/2", view, scenario).find((option) => option.blocked === null).spot;
  const outcome = ok(runIntent(scenario, { kind: "place", piece: "hose-1-1/2", spot, line: [] }));
  assert.equal(outcome.scenario.sections.length, scenario.sections.length + 1);
  assert.ok(outcome.select?.kind === "section" || outcome.select === undefined);
});

test("tree intents toggle a gate by branch id", () => {
  const scenario = preset("bifurcada.json");
  const path = [scenario.wye.branches[1].id];
  const outcome = ok(runIntent(scenario, { kind: "toggle-gate", path }));
  assert.equal(outcome.scenario.wye.branches.find((branch) => branch.id === path[0]).open, !scenario.wye.branches[1].open);
});

test("intent keys group one field but not separate actions", () => {
  const sectionId = "h1";
  assert.equal(
    intentKey({ kind: "set-section-length", line: [], sectionId, lengthM: 2 }),
    intentKey({ kind: "set-section-length", line: [], sectionId, lengthM: 3 }),
  );
  assert.equal(
    intentKey({ kind: "set-name", name: "a" }),
    intentKey({ kind: "set-name", name: "b" }),
  );
  // One press of the pointer is one step, and the next press on the same part is another.
  const drag = (id, runM) => intentKey({ kind: "move-coupling", line: [], sectionId, runM, elevationM: 0, drag: id });
  assert.equal(drag("1", 4), drag("1", 9));
  assert.notEqual(drag("1", 4), drag("2", 4));
  assert.equal(intentKey({ kind: "action", id: "hose.split", target: { kind: "section", id: sectionId }, line: [], requiredPsi: null }), "");
  // A tap is its own undo step: two quick gate taps must not merge into a no-op step.
  assert.equal(intentKey({ kind: "toggle-gate", path: ["a"] }), "");
  assert.equal(intentKey({ kind: "toggle-fitting", line: [], joint: { kind: "pump" }, fitting: "valve" }), "");
  assert.equal(intentKey({ kind: "set-nozzle-open", line: [], open: true }), "");
});


test("tank intents set capacity, level and refill, with closed failures", () => {
  const scenario = preset("linea-basica.json");
  const full = ok(runIntent(scenario, { kind: "set-tank", capacityGal: 500 })).scenario;
  assert.deepEqual(full.source.tank, { capacityGal: 500, remainingGal: 500 });
  const level = ok(runIntent(full, { kind: "set-tank-level", remainingGal: 125 })).scenario;
  assert.equal(level.source.tank.remainingGal, 125);
  assert.equal(ok(runIntent(full, { kind: "set-tank-level", remainingGal: 9999 })).scenario.source.tank.remainingGal, 500);
  assert.deepEqual(ok(runIntent(level, { kind: "set-tank", capacityGal: 1000 })).scenario.source.tank,
    { capacityGal: 1000, remainingGal: 125 }, "resizing keeps the water");
  assert.equal(ok(runIntent(level, { kind: "set-tank", capacityGal: 100 })).scenario.source.tank.remainingGal, 100);
  const refilled = ok(runIntent(level, { kind: "refill-tank" })).scenario;
  assert.equal(refilled.source.tank.remainingGal, 500);
  assert.deepEqual(runIntent(scenario, { kind: "refill-tank" }), { ok: false, reason: "no-tank" });
  assert.deepEqual(runIntent(scenario, { kind: "set-tank", capacityGal: 0 }), { ok: false, reason: "invalid-tank-capacity" });
});

test("pump intents install, remove and clamp speed, with closed failures", () => {
  const scenario = preset("waterous-cx.json");
  const pump = scenario.source.pump;
  assert.ok(pump);
  assert.equal(ok(runIntent(scenario, { kind: "set-pump-mode", mode: "rpm" })).scenario.source.pump.mode, "rpm");
  assert.equal(ok(runIntent(scenario, { kind: "set-pump-speed", speedRpm: 1 })).scenario.source.pump.speedRpm, pump.curve.minRpm);
  assert.equal(ok(runIntent(scenario, { kind: "set-pump-speed", speedRpm: 99999 })).scenario.source.pump.speedRpm, pump.curve.maxRpm);
  assert.equal(ok(runIntent(scenario, { kind: "set-pump-installed", installed: false })).scenario.source.pump, undefined);
  assert.deepEqual(runIntent(preset("linea-basica.json"), { kind: "set-pump-mode", mode: "rpm" }), { ok: false, reason: "no-pump" });
});

test("water-source intents choose hydrant and pool, clamp their fields and fail when absent", () => {
  const base = preset("linea-basica.json");
  const hydrant = ok(runIntent(base, { kind: "set-water-source", source: "hydrant" })).scenario;
  assert.equal(hydrant.source.hydrant.layout, "single");
  assert.equal(hydrant.source.pump.mode, "rpm");
  const changed = ok(runIntent(hydrant, {
    kind: "set-hydrant",
    changes: { testFlowGpm: 99999, intakeRefPsi: 999 },
  })).scenario;
  assert.equal(changed.source.hydrant.testFlowGpm, 1500);
  assert.equal(changed.source.hydrant.intakeRefPsi, 10);
  const pool = ok(runIntent(changed, { kind: "set-water-source", source: "pool" })).scenario;
  assert.equal(pool.source.pool.liftM, 1.5);
  assert.equal(pool.source.hydrant, undefined);
  assert.equal(ok(runIntent(pool, { kind: "set-pool", changes: { liftM: 99 } })).scenario.source.pool.liftM, 3);
  assert.deepEqual(runIntent(base, { kind: "set-hydrant", changes: { layout: "single" } }), { ok: false, reason: "no-hydrant" });
  assert.deepEqual(runIntent(base, { kind: "set-pool", changes: { liftM: 1 } }), { ok: false, reason: "no-pool" });
});

test("apparatus intent applies a profile and reports a blocked whole-outlet removal", () => {
  const profile = parseApparatus({
    schema: "simulador-hidraulico/apparatus", version: 1, id: "test", name: "Test",
    outlets: [{ name: "Una", sizeIn: 2.5 }],
  });
  const connected = preset("segunda-descarga.json");
  assert.equal(apparatusProblem(connected, profile), "disconnect-removed-outlets-first");
  assert.deepEqual(runIntent(connected, { kind: "apply-apparatus", apparatus: profile }),
    { ok: false, reason: "disconnect-removed-outlets-first" });
  const applied = ok(runIntent(preset("linea-basica.json"), { kind: "apply-apparatus", apparatus: profile }));
  assert.equal(applied.scenario.apparatusName, "Test");
  assert.equal(applied.scenario.discharges.length, 1);
  assert.equal(applied.refit, true);
  assert.throws(
    () => parseApparatus({ ...profile, name: "   " }),
    (error) => error instanceof ApparatusParseError && error.code === "invalid-apparatus",
  );
});

test("exercise intents add, clamp, assign and remove, with closed failures", () => {
  const source = preset("linea-basica.json");
  const base = parseDocument(source);
  assert.deepEqual(runExerciseIntent(base, { kind: "set-exercise-size", field: "lengthM", value: 2 }), { ok: false, reason: "no-exercise" });
  const added = runExerciseIntent(base, { kind: "add-exercise" });
  assert.equal(added.ok, true);
  assert.equal(added.doc.exercise.lengthM, 40 * 0.3048);
  const sized = runExerciseIntent(added.doc, { kind: "set-exercise-size", field: "lengthM", value: 5000 });
  assert.equal(sized.doc.exercise.lengthM, 1000);
  const fraction = runExerciseIntent(sized.doc, { kind: "set-involved-fraction", fraction: -1 });
  assert.equal(fraction.doc.exercise.involvedFraction, 0);
  const nozzleId = sized.doc.scenario.nozzle.id;
  const assigned = runExerciseIntent(fraction.doc, { kind: "set-assignments", assignments: [{ nozzleId, role: "attack" }] });
  assert.equal(assigned.doc.exercise.assignments[0].nozzleId, nozzleId);
  assert.deepEqual(runExerciseIntent(assigned.doc, { kind: "set-assignments", assignments: [{ nozzleId: "missing", role: "attack" }] }),
    { ok: false, reason: "unknown-nozzle" });
  const removed = runExerciseIntent(assigned.doc, { kind: "remove-exercise" });
  assert.equal(removed.doc.exercise, undefined);
});

test("no edit leaves more than the 100 hoses a lay may have", () => {
  // Such a lay is refused by the parser, so it could be neither saved nor opened again.
  const one = preset("linea-basica.json");
  const hose = one.sections[0];
  const full = parseScenario({ ...one, sections: Array.from({ length: 100 }, (_, i) => ({ ...hose, id: `h${i}`, hoseSizeId: hose.hoseSizeId })) });
  const at = (id, target) => runIntent(full, { kind: "action", id, target, line: [], requiredPsi: null });
  const section = { kind: "section", id: "h40" };
  for (const [id, target] of [
    ["hose.insert-before", section], ["hose.insert-after", section], ["hose.split", section],
    ["joint.insert", { kind: "joint", id: "h40" }], ["pump.insert-at-outlet", { kind: "pump" }],
  ]) assert.deepEqual(at(id, target), { ok: false, reason: "section-limit" }, id);
  // Taking one out still works, and leaves room for another.
  const less = ok(at("hose.join-next", section)).scenario;
  assert.equal(ok(runIntent(less, { kind: "action", id: "hose.split", target: section, line: [], requiredPsi: null })).scenario.sections.length, 100);
});

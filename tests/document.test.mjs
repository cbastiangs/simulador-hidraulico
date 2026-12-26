import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { DOCUMENT_VERSION, layKey, parseDocument, pathKey, portableDocument, terminals, withScenario } from "../src/model/document.ts";
import * as branch from "../src/model/commands/branch.ts";
import * as edit from "../src/model/commands/edit.ts";
import { jointIndex, sectionIndex, selectionExists, selectionIndex } from "../src/model/selection.ts";
import { solveScenario, solveScenarioTree } from "../src/hydraulics/solve.ts";
import { branchesOf, NewerVersionError, parseScenario, ScenarioError, withElementIds } from "../src/hydraulics/scenario.ts";

// ARCHITECTURE.md §5.2: documents migrate before validation, and every part of
// a lay has a stable id. tests/fixtures/v<n>/ freezes documents as they were
// written at version n; they must keep opening (add real links and saved
// copies there as they turn up).

const FIXTURES = new URL("./fixtures/", import.meta.url);
// Every document fixture of every version: presets/ and exercises/ (links/ and
// saved/ are covered through their codecs by fixtures.test.mjs).
const fixtures = readdirSync(FIXTURES).flatMap((version) => ["presets", "exercises"].flatMap((kind) =>
  readdirSync(new URL(`${version}/${kind}/`, FIXTURES)).filter((f) => f.endsWith(".json"))
    .map((file) => ({ name: `${version}/${kind}/${file}`, raw: JSON.parse(readFileSync(new URL(`${version}/${kind}/${file}`, FIXTURES), "utf8")) }))));

/** Every element id in tree order: [kind, id], branches included. */
function elementIds(scenario) {
  const out = [];
  const visit = (segment) => {
    for (const s of segment.sections) out.push(["hose", s.id]);
    out.push(["nozzle", segment.nozzle.id]);
    if (segment.wye) out.push(["wye", segment.wye.id]);
    for (const b of branchesOf(segment)) { out.push(["branch", b.id]); visit(b); }
  };
  visit(scenario);
  return out;
}

test("every fixture opens, and every element gets a unique id", () => {
  assert.ok(fixtures.length >= 16, "the v1 corpus is missing");
  for (const { name, raw } of fixtures) {
    const ids = elementIds(parseDocument(raw).scenario);
    for (const [kind, id] of ids) assert.ok(typeof id === "string" && id.length > 0, `${name}: ${kind} without id`);
    assert.equal(new Set(ids.map(([, id]) => id)).size, ids.length, `${name}: duplicate ids`);
  }
});

test("ids are the same on every parse and survive saving", () => {
  for (const { name, raw } of fixtures) {
    const first = parseDocument(raw);
    assert.deepEqual(parseDocument(structuredClone(raw)), first, name);
    assert.deepEqual(parseDocument(JSON.parse(JSON.stringify(first))), first, name);
  }
});

test("a document without ids gets them in tree order", () => {
  const scenario = parseScenario(fixtures.find((f) => f.name.endsWith("/bifurcada.json")).raw);
  assert.deepEqual(scenario.sections.map((s) => s.id), scenario.sections.map((_, i) => `h${i + 1}`));
  assert.equal(scenario.nozzle.id, "n1");
  assert.equal(scenario.wye.id, "w1");
});

test("stored ids are kept; a copied element gets a fresh one", () => {
  const scenario = parseScenario(fixtures.find((f) => f.name.endsWith("/linea-basica.json")).raw);
  const named = parseScenario({ ...scenario, sections: [{ ...scenario.sections[0], id: "ataque" }] });
  assert.equal(named.sections[0].id, "ataque");

  // An edit that splits a hose copies the object, id included.
  const copied = withElementIds({ ...named, sections: [named.sections[0], { ...named.sections[0] }] });
  assert.deepEqual(copied.sections.map((s) => s.id), ["ataque", "h1"]);
  assert.deepEqual(withElementIds(copied), copied, "running it twice changes nothing");

  // A hose inserted before a stored one never takes its id.
  const inserted = withElementIds({ ...scenario, sections: [{ ...scenario.sections[0], id: undefined }, ...scenario.sections] });
  assert.deepEqual(inserted.sections.map((s) => s.id), ["h2", "h1"]);
});

test("element ids never take a branch id", () => {
  const raw = fixtures.find((f) => f.name.endsWith("/bifurcada.json")).raw;
  const doc = structuredClone(raw.scenario ?? raw);
  doc.wye.branches[0].id = "h1";
  const ids = elementIds(parseScenario(doc)).map(([, id]) => id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.filter((id) => id === "h1").length, 1);
});

test("an id that is not a short nonempty string is invalid", () => {
  const raw = fixtures.find((f) => f.name.endsWith("/linea-basica.json")).raw;
  const doc = structuredClone(raw.scenario ?? raw);
  for (const id of ["", 7, "x".repeat(41)]) {
    doc.sections[0].id = id;
    assert.throws(() => parseScenario(doc), (e) => e instanceof ScenarioError && e.path === "sections[0].id");
  }
});

test("a newer version is reported as newer, not as invalid", () => {
  const raw = fixtures.find((f) => f.name.endsWith("/practica-nfa.json")).raw;
  const newerDocument = { ...raw, version: 99 };
  const newerScenario = { ...raw, scenario: { ...raw.scenario, version: 99 } };
  for (const doc of [newerDocument, newerScenario, newerScenario.scenario]) {
    assert.throws(() => parseDocument(doc), NewerVersionError);
  }
  for (const version of [0, "1", 1.5, undefined]) {
    assert.throws(() => parseDocument({ ...raw, version }), (e) => e instanceof ScenarioError && !(e instanceof NewerVersionError));
  }
});

test("edits keep each existing part's id; new parts get new ones", () => {
  const raw = fixtures.find((f) => f.name.endsWith("/linea-basica.json")).raw;
  const line = parseScenario(raw.scenario ?? raw);
  const [hose] = line.sections.map((s) => s.id);

  const before = withElementIds(edit.insertSection(line, 0));
  assert.equal(before.sections[1].id, hose, "a hose added at the pump");
  assert.notEqual(before.sections[0].id, hose);

  const split = withElementIds(edit.splitSection(line, 0));
  assert.equal(split.sections[0].id, hose, "the upstream half keeps the id");
  assert.notEqual(split.sections[1].id, hose);

  const wye = withElementIds(branch.addWye(line, []));
  assert.equal(wye.wye.branches[0].nozzle.id, line.nozzle.id, "the live nozzle keeps its id on the first outlet");
  assert.notEqual(wye.nozzle.id, line.nozzle.id);
  assert.equal(withElementIds(branch.removeWye(wye, [])).nozzle.id, line.nozzle.id, "and takes it back");
});


test("legacy defaults are resolved by the parser", () => {
  const fixture = fixtures.find((f) => f.name.endsWith("/bifurcada.json")).raw;
  const raw = structuredClone(fixture.scenario ?? fixture);
  delete raw.autoFittings;
  delete raw.floorHeightM;
  delete raw.wye.device;
  delete raw.nozzle.design;
  delete raw.nozzle.aimDeg;
  const scenario = parseScenario(raw);
  assert.equal(scenario.autoFittings, true);
  assert.equal(scenario.floorHeightM, 3);
  assert.equal(scenario.wye.device, "wye");
  assert.equal(scenario.nozzle.design, "fog");
  assert.equal(scenario.nozzle.aimDeg, 32);
});

test("a drawing annotation never changes a number", () => {
  const redrawn = (segment) => ({
    ...segment,
    sections: segment.sections.map((s, i) => ({ ...s, runM: s.lengthM / 3, headingDeg: 40 * i - 75, lengthFree: true })),
    nozzle: { ...segment.nozzle, aimDeg: 61, pattern: 0.4 },
    ...(segment.wye ? { wye: { ...segment.wye, branches: segment.wye.branches.map(redrawn) } } : {}),
    ...(segment.discharges ? { discharges: segment.discharges.map(redrawn) } : {}),
  });
  for (const { name, raw } of fixtures) {
    const { scenario } = parseDocument(raw);
    const other = parseScenario(JSON.parse(JSON.stringify({ ...redrawn(scenario), floorHeightM: 4 })));
    assert.equal(other.sections[0]?.headingDeg ?? -75, -75, name);
    assert.deepEqual(solveScenarioTree(other), solveScenarioTree(scenario), name);
  }
});

test("selection resolves by id, not by position", () => {
  const scenario = parseScenario(fixtures.find((f) => f.name.endsWith("/linea-basica.json")).raw);
  const hose = scenario.sections[0].id;
  assert.equal(sectionIndex(scenario, hose), 0);
  assert.equal(jointIndex(scenario, hose), 1);
  assert.equal(selectionIndex(scenario, { kind: "section", id: hose }), 0);
  assert.equal(selectionIndex(scenario, { kind: "joint", id: hose }), 1);
  assert.equal(selectionIndex(scenario, { kind: "nozzle", id: scenario.nozzle.id }), scenario.sections.length);
  assert.equal(selectionExists(scenario, { kind: "section", id: "missing" }), false);

  const inserted = withElementIds(edit.insertSection(scenario, 0));
  assert.equal(selectionIndex(inserted, { kind: "section", id: hose }), 1);
  assert.equal(selectionExists(inserted, { kind: "section", id: hose }), true);
  const removed = withElementIds(edit.removeSection(inserted, 0));
  assert.equal(selectionIndex(removed, { kind: "section", id: hose }), 0);
});

test("a slash inside a branch id remains a distinct line key", () => {
  assert.notEqual(pathKey(["line/1"]), pathKey(["line", "1"]));
  const fixture = fixtures.find((f) => f.name.endsWith("/bifurcada.json")).raw;
  const scenario = structuredClone(fixture.scenario ?? fixture);
  scenario.wye.branches[0].id = "line/1";
  const document = parseDocument({
    schema: "simulador-hidraulico/document",
    version: 1,
    scenario,
    exercise: {
      lengthM: 10,
      widthM: 10,
      involvedFraction: 0.5,
      assignments: [{ path: ["line/1"], role: "attack" }],
    },
  });
  assert.deepEqual(terminals(document.scenario).map((terminal) => pathKey(terminal.path)), [pathKey(["line/1"]), pathKey(["line-2"])]);
  // Version 1 named the line by path; version 2 names its nozzle.
  assert.equal(document.exercise.assignments[0].nozzleId, terminals(document.scenario)[0].nozzle.id);
});

test("a branch id containing '/' never collides with a deeper line", async () => {
  const { leafColor } = await import("../src/lib/line-colors.ts");
  const raw = fixtures.find((f) => f.name.endsWith("/bifurcada.json")).raw;
  let scenario = parseScenario(raw.scenario ?? raw);
  const [first, second] = scenario.wye.branches.map((b) => b.id);
  // Outlet "a" gets its own wye with outlets "b" and "c"; its sibling is "a/b".
  scenario = branch.addWye(scenario, [first]);
  const rename = (s, from, to) => JSON.parse(JSON.stringify(s).replaceAll(`"id":"${from}"`, `"id":"${to}"`));
  const [b, c] = branch.segmentAt(scenario, [first]).wye.branches.map((x) => x.id);
  scenario = parseScenario(rename(rename(rename(rename(scenario, b, "b"), c, "c"), first, "a"), second, "a/b"));

  const lines = branch.leafPaths(scenario);
  assert.ok(lines.some((p) => p.join() === ["a", "b"].join()) && lines.some((p) => p.join() === "a/b"));
  assert.equal(new Set(lines.map(pathKey)).size, lines.length, "every line has its own key");
  assert.notEqual(leafColor(scenario, ["a", "b"]), leafColor(scenario, ["a/b"]));
});

test("v1 → v2: every fixture's assignments move to the same nozzles, and v2 round-trips", () => {
  let moved = 0;
  for (const { name, raw } of fixtures) {
    if (!raw.exercise?.assignments?.length || raw.version !== 1) continue;
    const document = parseDocument(raw);
    assert.equal(document.version, DOCUMENT_VERSION, name);
    const byPath = new Map(terminals(document.scenario).map((t) => [pathKey(t.path), t.nozzle.id]));
    assert.deepEqual(document.exercise.assignments,
      raw.exercise.assignments.map(({ path, role }) => ({ nozzleId: byPath.get(pathKey(path)), role })), name);
    assert.deepEqual(parseDocument(JSON.parse(JSON.stringify(document))), document, `${name}: v2 round trip`);
    moved += raw.exercise.assignments.length;
  }
  assert.ok(moved > 0, "no fixture has assignments");
});

test("a v1 assignment to a line that does not exist is still invalid", () => {
  const raw = structuredClone(fixtures.find((f) => f.raw.exercise?.assignments?.length).raw);
  raw.exercise.assignments[0].path = ["no-such-line"];
  assert.throws(() => parseDocument(raw), (e) => e instanceof ScenarioError && e.path.startsWith("exercise.assignments.0"));
});

test("an assignment follows its nozzle when a wye is added after it", () => {
  const raw = fixtures.find((f) => f.raw.exercise?.assignments?.length && !(f.raw.scenario.wye || f.raw.scenario.discharges));
  if (!raw) return;
  const document = parseDocument(raw.raw);
  const scenario = withElementIds(branch.addWye(document.scenario, []));
  const next = withScenario(document, scenario);
  assert.deepEqual(next.exercise.assignments, document.exercise.assignments);
});

// UX.md "Guided scenarios": the guide is document content, version 3.
const guided = () => structuredClone(fixtures.find((f) => f.name === "v3/exercises/practica-descargas.json").raw);

test("v2 → v3 → v4 only stamp the version; a guide survives parse, round trip, edits and export", () => {
  const v2 = { ...guided(), version: 2 };
  delete v2.guide;
  const migrated = parseDocument(v2);
  assert.equal(migrated.version, DOCUMENT_VERSION);
  assert.equal(migrated.guide, undefined);
  assert.deepEqual(migrated.exercise, parseDocument(guided()).exercise);

  const document = parseDocument(guided());
  assert.equal(document.guide.steps.length, 3);
  assert.deepEqual(parseDocument(JSON.parse(JSON.stringify(document))), document);
  assert.deepEqual(withScenario(document, document.scenario).guide, document.guide);
  // A guided lay without an exercise still exports as a document, not a bare scenario.
  const { exercise, ...plain } = document;
  assert.deepEqual(portableDocument(plain).guide, document.guide);
});

test("a malformed guide makes the document invalid, at the guide's path", () => {
  const cases = [
    [(g) => { g.purpose = ""; }, "guide.purpose"],
    [(g) => { g.steps = []; }, "guide.steps"],
    [(g) => { g.steps = Array(7).fill("Paso"); }, "guide.steps"],
    [(g) => { g.steps[1] = "Abre {x:3} descargas"; }, "guide.steps.1"],
    [(g) => { g.steps[0] = "Sube a {p:} psi"; }, "guide.steps.0"],
    [(g) => { g.expect = "x".repeat(301); }, "guide.expect"],
    [(g) => { g.predict = { question: "¿?", choices: ["Una"], answer: 0 }; }, "guide.predict.choices"],
    [(g) => { g.predict = { question: "¿?", choices: ["Una", "Otra"], answer: 2 }; }, "guide.predict.answer"],
    [(g) => { g.predict = { question: "", choices: ["Una", "Otra"], answer: 0 }; }, "guide.predict.question"],
  ];
  for (const [change, path] of cases) {
    const raw = guided();
    change(raw.guide);
    assert.throws(() => parseDocument(raw), (e) => e instanceof ScenarioError && e.path === path, path);
  }
});


// UX.md "Predict first": the marked choice must be what the solver gives
// when the person makes the practice's change.
test("each practice's marked prediction matches the solved change", () => {
  const load = (file) => parseDocument(JSON.parse(readFileSync(new URL(`../data/exercises/${file}`, import.meta.url), "utf8")));
  const flow = (scenario) => solveScenario(scenario).flowGpm;
  const cases = [
    // 1½″ → 2½″, same length, pump and nozzle: "Sube entre 20 y 60 %".
    ["practica-diametro.json", (s) => Object.assign(s.sections[0], { hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2 }), (r) => r >= 1.2 && r <= 1.6, 1],
    // Ring 60 → 125 gpm, same pump and hose: "Sube cerca del doble".
    ["practica-piton.json", (s) => { s.nozzle.ratedFlowGpm = 125; }, (r) => r >= 1.8 && r <= 2.2, 1],
  ];
  for (const [file, change, inAnswer, answer] of cases) {
    const document = load(file);
    assert.equal(document.guide.predict?.answer, answer, `${file}: marked choice`);
    const after = structuredClone(document.scenario);
    change(after);
    const ratio = flow(after) / flow(document.scenario);
    assert.ok(inAnswer(ratio), `${file}: flow ratio ${ratio.toFixed(2)} is outside the marked choice`);
  }
});

test("one lay has one key, whatever the order its fields were written in", () => {
  const doc = parseDocument(guided());
  const turned = (v) => (Array.isArray(v) ? v.map(turned) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, turned(x)])) : v);
  assert.notEqual(JSON.stringify(turned(doc)), JSON.stringify(doc));
  assert.equal(layKey(turned(doc)), layKey(doc));
  assert.notEqual(layKey({ ...doc, scenario: { ...doc.scenario, name: "Otra" } }), layKey(doc));
});

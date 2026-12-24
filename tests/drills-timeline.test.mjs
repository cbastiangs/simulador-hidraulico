import assert from "node:assert/strict";
import test from "node:test";

import { solveScenarioTree } from "../src/hydraulics/solve.ts";
import { runIntent } from "../src/model/commands/intents.ts";
import { DRILLS, drillById } from "../src/model/drills.ts";
import {
  appendFrame,
  dueEvents,
  frameFromSolve,
  quickEventsFor,
  startTimeline,
} from "../src/model/timeline.ts";

function applyAll(scenario, intents) {
  let cur = scenario;
  for (const intent of intents) {
    const out = runIntent(cur, intent);
    assert.equal(out.ok, true, `Intent failed: ${JSON.stringify(intent)} -> ${out.ok ? "" : out.reason}`);
    cur = out.scenario ?? cur;
  }
  return cur;
}

/** What a person sees after each step of a drill: pump, intake, flow and each line. */
function look(id, ...intents) {
  const drill = drillById(id);
  const scenario = applyAll(drill.buildScenario(), intents);
  const solution = solveScenarioTree(scenario);
  const { pump, nozzlePressurePsi } = solution.root.result;
  const line = (name) => solution.root.branches.find((b) => b.id === name);
  return { solved: drill.evaluate(scenario, solution).solved, scenario, pump, line, flow: solution.totalFlowGpm, nozzlePsi: nozzlePressurePsi, terms: solution.root.result.terms };
}
const near = (value, said, within = 0.6) => assert.ok(Math.abs(value - said) <= within, `the text says ${said}, the engine ${value}`);
const pressure = (pressurePsi) => ({ kind: "set-source-pressure", pressurePsi });
const gate = (id, opening) => ({ kind: "set-gate-opening", path: [id], opening });
const wider = (id) => drillById(id).buildScenario().sections.map(({ id: sectionId }) => ({ kind: "set-section-hose", line: [], sectionId, hoseSizeId: "2-1/2" }));
const events = (id) => drillById(id).buildEvents().map((e) => e.intent);

test("every drill starts unsolved", () => {
  for (const { id } of DRILLS) assert.equal(look(id).solved, false, id);
});

test("a drill's title does not give its cause away", () => {
  for (const { title, buildScenario } of DRILLS) {
    assert.doesNotMatch(title, /autom|v[áa]lvula|compuerta|abierta|fricci/i);
    assert.equal(buildScenario().name, title);
  }
});

test("Chorro firme que no enfría: either fix of its hint works, and its figures are the engine's", () => {
  const id = "fault-auto-trap";
  near(look(id).flow, 62);
  near(look(id).nozzlePsi, 100);
  assert.equal(look(id, pressure(165)).solved, true);
  assert.equal(look(id, ...wider(id)).solved, true);
});

test("Una línea floja y la otra bien: the valve holds back what the text says", () => {
  const id = "fault-gated-valve";
  const crosslay = look(id).line("crosslay-1");
  near(crosslay.result.terms.find((t) => t.lawId === "valve.partial").valuePsi, 157);
  near(crosslay.outletPressurePsi, 13);
  const fixed = look(id, gate("crosslay-1", 1));
  assert.equal(fixed.solved, true);
  near(fixed.line("piloto-1").flowGpm, look(id).line("piloto-1").flowGpm);
});

test("La bomba no llega a lo que le pido: the open outlet takes what the text says", () => {
  const id = "fault-governor-wall";
  assert.equal(look(id).pump.pressurePsi, null);
  near(look(id, pressure(100)).line("descarga-libre").flowGpm, 1679);
  near(look(id, pressure(100)).flow, 1985);
  const fixed = look(id, gate("descarga-libre", 0));
  assert.equal(fixed.solved, true);
  near(fixed.flow, 455);
  near(fixed.pump.pressurePsi, 220);
});

test("Aspirando de piscina, sin lectura: a line less and fewer turns bring the reading back; a wider suction alone does not", () => {
  const id = "fault-pool-envelope";
  assert.equal(look(id).pump.pressurePsi, null);
  const fixed = look(id, gate("ldh", 0), { kind: "set-pump-speed", speedRpm: 3600 });
  assert.equal(fixed.solved, true);
  near(fixed.flow, 887);
  near(fixed.pump.pressurePsi, 157);
  assert.equal(look(id, { kind: "set-pool", changes: { diameterIn: 6, liftM: 1.5 } }).pump.pressurePsi, null);
});

test("Quinto piso sin presión: both fixes of its hint work, and the losses are the engine's", () => {
  const id = "fault-high-point";
  const { terms, nozzlePsi } = look(id);
  const lost = (law) => terms.filter((t) => t.lawId === law).reduce((sum, t) => sum + t.valuePsi, 0);
  near(lost("elevation"), 17);
  near(lost("hose.friction"), 26);
  near(nozzlePsi, 62);
  assert.equal(look(id, pressure(160)).solved, true);
  assert.equal(look(id, ...wider(id), pressure(120)).solved, true);
});

test("Entra la segunda línea: the tank's time, the jump at fixed rpm and the governor's hold", () => {
  const id = "live-second-line";
  const [open, shut] = events(id);
  const hydrant = { kind: "set-water-source", source: "hydrant" };
  const governor = [{ kind: "set-pump-mode", mode: "pressure" }, pressure(145)];
  near(look(id).flow, 109);
  near(look(id, open).flow, 400, 5);
  near(look(id, open, hydrant, shut).pump.pressurePsi - look(id, open, hydrant).pump.pressurePsi, 24);
  assert.equal(look(id, open, hydrant).solved, false);
  assert.equal(look(id, open, hydrant, ...governor).solved, true);
  const resting = look(id, open, hydrant, ...governor, shut);
  assert.equal(resting.solved, true);
  near(resting.pump.pressurePsi, 145);
});

test("El hidrante se queda corto: the intake falls and comes back as the text says", () => {
  const id = "live-hydrant-drop";
  const [drop] = events(id);
  near(look(id).pump.intakePsi, 13);
  near(look(id, drop).pump.intakePsi, 2);
  assert.equal(look(id, drop).solved, false);
  const fixed = look(id, drop, { kind: "set-hydrant", changes: { layout: "separate" } });
  assert.equal(fixed.solved, true);
  near(fixed.pump.intakePsi, 36);
});

test("timeline records capped black-box frames, fires due scripted events in order, and builds runnable quick events", () => {
  const drill = drillById("live-second-line");
  const start = drill.buildScenario();
  const events = drill.buildEvents();
  const frame0 = frameFromSolve(0, start, solveScenarioTree(start), 500);
  let tl = startTimeline(frame0, events, 1000);

  assert.equal(dueEvents(tl, 5.9).length, 0);
  assert.deepEqual(dueEvents(tl, 6.0).map((e) => e.id), ["ev-open-piloto-1"]);
  assert.deepEqual(dueEvents(tl, 60.0).map((e) => e.id), [
    "ev-open-piloto-1",
    "ev-shut-crosslay-1",
    "ev-reopen-crosslay-1",
  ]);

  let frames = [frame0];
  for (let i = 1; i <= 10; i++) {
    frames = appendFrame(frames, { ...frame0, tSec: i }, 5);
  }
  assert.equal(frames.length, 5);
  assert.equal(frames[0].tSec, 6);
  assert.equal(frames[4].tSec, 10);

  const quick = quickEventsFor(start);
  assert.ok(quick.length >= 2);
  for (const q of quick) {
    const out = runIntent(start, q.intent);
    assert.equal(out.ok, true, `Quick event ${q.id} must be valid`);
  }
});

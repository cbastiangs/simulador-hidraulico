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

test("every built-in drill parses, solves, starts unsolved, and solves cleanly via real operator intents", () => {
  for (const drill of DRILLS) {
    const start = drill.buildScenario();
    const sol = solveScenarioTree(start);
    const eval0 = drill.evaluate(start, sol, start.source.tank);
    assert.equal(eval0.solved, false, `${drill.id} must start unsolved`);
    assert.ok(eval0.checks.length >= 2, `${drill.id} should report concrete checks`);
  }

  // 1. fault-auto-trap: bump pump pressure to 165 psi -> automatic opens baffle and delivers >115 gpm @ 100 psi
  {
    const d = drillById("fault-auto-trap");
    const fixed = applyAll(d.buildScenario(), [{ kind: "set-source-pressure", pressurePsi: 165 }]);
    assert.equal(d.evaluate(fixed, solveScenarioTree(fixed)).solved, true);
  }

  // 2. fault-gated-valve: open Crosslay 1 gate from 20% to 100%
  {
    const d = drillById("fault-gated-valve");
    const fixed = applyAll(d.buildScenario(), [{ kind: "set-gate-opening", path: ["crosslay-1"], opening: 1 }]);
    assert.equal(d.evaluate(fixed, solveScenarioTree(fixed)).solved, true);
  }

  // 3. fault-governor-wall: shut open empty discharge Copiloto
  {
    const d = drillById("fault-governor-wall");
    const fixed = applyAll(d.buildScenario(), [{ kind: "set-gate-opening", path: ["descarga-libre"], opening: 0 }]);
    assert.equal(d.evaluate(fixed, solveScenarioTree(fixed)).solved, true);
  }

  // 4. fault-pool-envelope: switch to 6" suction & lower RPM to 3600 + close one excess line -> inside pool band
  {
    const d = drillById("fault-pool-envelope");
    const fixed = applyAll(d.buildScenario(), [
      { kind: "set-pool", changes: { diameterIn: 6, liftM: 1.5 } },
      { kind: "set-gate-opening", path: ["ldh"], opening: 0 },
      { kind: "set-gate-opening", path: ["copiloto"], opening: 0 },
      { kind: "set-pump-speed", speedRpm: 3600 },
    ]);
    assert.equal(d.evaluate(fixed, solveScenarioTree(fixed)).solved, true);
  }

  // 5. fault-high-point: raise pump pressure to 170 psi -> 4th floor nozzle recovers >= 95 psi & >= 90 gpm
  {
    const d = drillById("fault-high-point");
    const fixed = applyAll(d.buildScenario(), [{ kind: "set-source-pressure", pressurePsi: 170 }]);
    assert.equal(d.evaluate(fixed, solveScenarioTree(fixed)).solved, true);
  }

  // 6. live-second-line: open Piloto 1 (scripted), switch to governor 150 psi + hydrant
  {
    const d = drillById("live-second-line");
    const fixed = applyAll(d.buildScenario(), [
      { kind: "set-gate-opening", path: ["piloto-1"], opening: 1 },
      { kind: "set-pump-mode", mode: "pressure" },
      { kind: "set-source-pressure", pressurePsi: 150 },
      { kind: "set-water-source", source: "hydrant" },
    ]);
    assert.equal(d.evaluate(fixed, solveScenarioTree(fixed)).solved, true);
  }

  // 7. live-hydrant-drop: apply scripted hydrant drop + switch to separate dual supply lines
  {
    const d = drillById("live-hydrant-drop");
    const start = d.buildScenario();
    const events = d.buildEvents(start);
    const fixed = applyAll(start, [
      events[0].intent,
      { kind: "set-hydrant", changes: { layout: "separate" } },
      { kind: "set-source-pressure", pressurePsi: 120 },
    ]);
    assert.equal(d.evaluate(fixed, solveScenarioTree(fixed)).solved, true);
  }
});

test("timeline records capped black-box frames, fires due scripted events in order, and builds runnable quick events", () => {
  const drill = drillById("live-second-line");
  const start = drill.buildScenario();
  const events = drill.buildEvents(start);
  const frame0 = frameFromSolve(0, start, solveScenarioTree(start), 500);
  let tl = startTimeline(frame0, events, 1000);

  assert.equal(dueEvents(tl, 5.9).length, 0);
  assert.deepEqual(dueEvents(tl, 6.0).map((e) => e.id), ["ev-open-piloto-1"]);
  assert.deepEqual(dueEvents(tl, 25.0).map((e) => e.id), [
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

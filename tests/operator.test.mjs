import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseScenario, withElementIds } from "../src/hydraulics/scenario.ts";
import { solveScenarioTree } from "../src/hydraulics/solve.ts";
import { act, coldRig, ENGINE, feedOf, GEAR_RATIO, layFromPanel, primeBlock, readPanel, rigOf, staticLiftPsi, tickLevels } from "../src/model/operator.ts";
import { advanceEvolution, dueEvent, evolutionById, startEvolution, EVOLUTIONS } from "../src/model/evolutions.ts";

const rig = rigOf(withElementIds(parseScenario(JSON.parse(readFileSync(new URL("../data/operator/standard-truck.json", import.meta.url), "utf8")))));
const near = (actual, expected, tolerance, what = "") => assert.ok(Math.abs(actual - expected) <= tolerance, `${what} ${actual} is not ${expected} ± ${tolerance}`);
const [one, , three, four] = rig.lay.discharges.map((d) => d.id);

/** An operator at the panel, with the clock. */
function sit(start = coldRig(rig), evolution = null) {
  let { controls, levels } = start;
  let run = evolution && startEvolution(evolution);
  const read = () => readPanel(rig, controls, levels.tankGal > 0, levels.prime >= 1);
  return {
    get c() { return controls; }, get levels() { return levels; }, get r() { return read(); }, get run() { return run; },
    do(action) { const next = act(controls, action, read()); if (typeof next !== "string") controls = next; return next; },
    prime(on) { levels = { ...levels, priming: on }; },
    wait(seconds, until) {
      for (let t = 0; t < seconds - 1e-9; t += 0.2) {
        const event = evolution && dueEvent(evolution, run, levels.elapsedSec);
        if (event) { controls = event.apply(controls, rig); run = { ...run, fired: run.fired + 1 }; }
        const r = read();
        levels = tickLevels(rig, controls, levels, r, 0.2);
        if (evolution) run = advanceEvolution(evolution, run, { c: controls, levels, r, rig }, 0.2);
        if (until?.()) return;
      }
    },
  };
}

test("the engine turns the CX by its ratio and the governor finds the speed for its set point", () => {
  const s = sit();
  assert.equal(s.do({ kind: "rpm", engineRpm: 1500 }), "out-of-gear");
  s.do({ kind: "gear", on: true });
  assert.equal(s.r.dischargePsi, 0, "no water, no pressure");
  s.do({ kind: "tank-valve", open: true });
  // Affinity by hand: 224 · (700 · 2.27 / 4000)².
  near(s.r.dischargePsi, 224 * ((700 * 2.27) / 4000) ** 2, 0.01);
  assert.equal(s.do({ kind: "gear", on: false }).inGear, false);
  s.do({ kind: "gear", on: true });
  s.do({ kind: "set-psi", psi: 150 });
  near(s.r.dischargePsi, 150, 1e-6);
  near(s.r.engineRpm, (4000 * Math.sqrt(150 / 224)) / GEAR_RATIO, 0.01);
  assert.equal(s.do({ kind: "gear", on: false }), "engine-up");
  // Back on the throttle, the pressure stays where the governor had it.
  s.do({ kind: "mode", mode: "rpm" });
  near(s.r.dischargePsi, 150, 1.5);
  s.do({ kind: "set-psi", psi: 30 });
  near(s.r.engineRpm, ENGINE.idleRpm, 1e-9, "a governor cannot go under idle");
});

test("the same lay reads the same here and in Tendida", () => {
  const s = sit();
  s.do({ kind: "gear", on: true });
  s.do({ kind: "tank-valve", open: true });
  s.do({ kind: "gate", id: one, opening: 1 });
  s.do({ kind: "gate", id: four, opening: 0.4 });
  s.do({ kind: "set-psi", psi: 140 });
  const there = solveScenarioTree(parseScenario(layFromPanel(rig, s.c, s.levels, s.r)));
  near(there.totalFlowGpm, s.r.flowGpm, 1e-4);
  // 45 m of 1½″ to a 95 gpm nozzle: 100 + 24 · 0.95² · 1.476 = 132 psi asked for.
  s.do({ kind: "gate", id: four, opening: 0 });
  s.do({ kind: "set-psi", psi: 132 });
  near(s.r.outlets[0].flowGpm, 95, 0.1);
});

test("out of gear, a hydrant's own pressure goes through; the tank gives nothing", () => {
  const s = sit();
  s.do({ kind: "tank-valve", open: true });
  s.do({ kind: "gate", id: one, opening: 1 });
  assert.equal(s.r.flowGpm, 0);
  s.do({ kind: "intake", open: true });
  assert.equal(s.r.feed, "hydrant");
  near(s.r.dischargePsi, s.r.intakePsi, 1e-4);
  assert.ok(s.r.flowGpm > 50 && s.r.dischargePsi < 65);
  assert.equal(s.do({ kind: "supply", supply: "pool" }), "intake-open");
});

test("the tank drains by what leaves it and fills by what comes back", () => {
  const s = sit();
  s.do({ kind: "gear", on: true });
  s.do({ kind: "tank-valve", open: true });
  s.do({ kind: "set-psi", psi: 100 });
  s.do({ kind: "fill", opening: 1 });
  near(s.r.fillGpm, 29.84 * 0.9 * Math.sqrt(100), 0.01);
  s.wait(30);
  near(s.levels.tankGal, 500, 1e-6, "recirculating loses nothing");
  s.do({ kind: "gate", id: one, opening: 1 });
  s.wait(60);
  near(s.levels.tankGal, 500 - s.r.outlets[0].flowGpm, 0.1);
});

test("drafting needs a shut truck, then holds the static lift", () => {
  const s = sit({ ...coldRig(rig), controls: { ...coldRig(rig).controls, supply: "pool", inGear: true } });
  assert.equal(primeBlock(s.c), "intake-shut");
  s.do({ kind: "intake", open: true });
  s.do({ kind: "gate", id: one, opening: 1 });
  assert.equal(primeBlock(s.c), "outlet-open");
  s.do({ kind: "gate", id: one, opening: 0 });
  s.prime(true);
  s.wait(9);
  assert.equal(s.r.feed, null);
  s.wait(1.4);
  assert.equal(s.r.feed, "pool");
  near(s.r.intakePsi, staticLiftPsi(rig.pool), 1e-9);
  // One 1½″ line is under the table's first flow and still reads.
  s.do({ kind: "gate", id: one, opening: 1 });
  s.do({ kind: "set-psi", psi: 135 });
  near(s.r.outlets[0].flowGpm, 96, 1);
});

/** One way through each practice; they also show it can be done with no fault. */
const HANDS = {
  "tank-line": (s) => { s.do({ kind: "gear", on: true }); s.do({ kind: "tank-valve", open: true }); s.do({ kind: "gate", id: one, opening: 1 }); s.do({ kind: "set-psi", psi: 132 }); s.wait(6); },
  "to-hydrant": (s) => { s.wait(3); s.do({ kind: "intake", open: true }); s.do({ kind: "tank-valve", open: false }); s.do({ kind: "fill", opening: 0.5 }); s.wait(180, () => s.run.step >= 3); s.do({ kind: "fill", opening: 0 }); s.wait(6); },
  "two-lines": (s) => {
    s.do({ kind: "gate", id: one, opening: 1 }); s.do({ kind: "set-psi", psi: 132 }); s.wait(1);
    const opening = [0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5].find((v) => { s.do({ kind: "gate", id: four, opening: v }); return s.r.outlets[3].stream === "good"; });
    assert.ok(opening, "a step of the lever gives line 4 its pressure");
    s.wait(6);
  },
  "second-line": (s) => { s.wait(3); s.do({ kind: "mode", mode: "pressure" }); s.wait(25); },
  draft: (s) => { s.do({ kind: "gear", on: true }); s.do({ kind: "intake", open: true }); s.prime(true); s.wait(11); s.do({ kind: "set-psi", psi: 80 }); s.do({ kind: "gate", id: three, opening: 1 }); s.do({ kind: "set-psi", psi: 125 }); s.wait(6); },
};
for (const evolution of EVOLUTIONS) {
  test(`practice ${evolution.id} can be done without a fault`, () => {
    const s = sit(evolution.start(rig), evolution);
    assert.equal(s.run.doneSec, null);
    HANDS[evolution.id](s);
    assert.equal(s.run.step, evolution.steps.length, `stopped at ${evolution.steps[s.run.step]?.id}: ${JSON.stringify(s.r.outlets.map((o) => [o.stream, o.nozzlePsi]))}`);
    assert.deepEqual(s.run.faults, []);
  });
}

test("a throttle left alone fails the crew when the second line opens; a dry tank counts once", () => {
  const e = evolutionById("second-line");
  const s = sit(e.start(rig), e);
  assert.equal(s.r.outlets[0].stream, "good");
  s.wait(25);
  assert.deepEqual(s.run.faults, ["weak"]);
  assert.equal(s.run.doneSec, null);
  const t = sit({ ...EVOLUTIONS[0].start(rig), levels: { ...coldRig(rig).levels, tankGal: 6 } }, EVOLUTIONS[0]);
  t.do({ kind: "gear", on: true }); t.do({ kind: "tank-valve", open: true }); t.do({ kind: "gate", id: one, opening: 1 }); t.do({ kind: "set-psi", psi: 132 });
  t.wait(1);
  assert.equal(feedOf(t.c, t.levels.tankGal > 0, false), "tank");
  t.wait(30);
  assert.equal(t.r.limit, "no-water");
  assert.deepEqual(t.run.faults, ["dry"]);
});

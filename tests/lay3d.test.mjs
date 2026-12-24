import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { layOut, padUnder } from "../src/lib/geometry/lay3d.ts";
import { onPad, pathLength } from "../src/lib/geometry/hose3d.ts";
import { withElementIds } from "../src/hydraulics/scenario.ts";
import { leafPaths } from "../src/model/commands/branch.ts";
import { runIntent } from "../src/model/commands/intents.ts";
import { parseDocument } from "../src/model/document.ts";
import { lineTo, runsOf } from "../src/model/line.ts";

// The 3D street is the side view folded onto the ground (docs/UX.md §11): a
// reading taken from it is only true if runs, heights and lengths survive.

const folder = (name) => new URL(`../data/${name}/`, import.meta.url);
const LAYS = ["presets", "exercises"].flatMap((name) => readdirSync(folder(name)).filter((f) => f.endsWith(".json"))
  .map((f) => ({ name: f, scenario: parseDocument(JSON.parse(readFileSync(new URL(f, folder(name)), "utf8"))).scenario })));
const lay = (name) => structuredClone(LAYS.find((l) => l.name === `${name}.json`).scenario);
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} ≠ ${b}`);

/** The same walk on every run. */
function dice(seed) {
  const next = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  return { pick: (list) => list[Math.floor(next() * list.length)], between: (a, b) => a + (b - a) * next() };
}

function check(scenario, what) {
  const drawn = layOut(scenario);
  const hose = new Map(drawn.hoses.map((h) => [h.id, h]));
  for (const path of leafPaths(scenario)) {
    const view = lineTo(scenario, path);
    const runs = runsOf(view.line.sections);
    view.line.sections.forEach((s, i) => {
      const h = hose.get(s.id);
      const label = `${what}, ${s.id}`;
      const [dx, dz] = [h.to.x - h.from.x, h.to.z - h.from.z];
      near(Math.hypot(dx, dz), runs[i], 1e-6, `${label} run`);
      near(h.to.y, s.endElevationM, 1e-9, `${label} height`);
      if (s.headingDeg !== undefined && runs[i] > 0.1) near(Math.cos((h.headingDeg - s.headingDeg) * Math.PI / 180), 1, 1e-9, `${label} direction`);
      if (runs[i] > 0.1) near((dx * Math.cos(h.headingDeg * Math.PI / 180) + dz * Math.sin(h.headingDeg * Math.PI / 180)) / runs[i], 1, 1e-9, `${label} heading`);
      if (i > 0) assert.deepEqual(h.from, hose.get(view.line.sections[i - 1].id).to, `${label} starts where the last one ends`);
      for (const p of h.path) for (const v of Object.values(p)) assert.ok(Number.isFinite(v), `${label} path`);
      if (Math.abs(h.to.y) > 0.05) assert.ok(padUnder(drawn.pads, h.to), `${label} stands on nothing at ${h.to.y} m`);
    });
  }
  return drawn;
}

test("every preset and exercise keeps its runs, heights and ids in space, with a roof under each crew", () => {
  for (const { name, scenario } of LAYS) check(scenario, name);
});

test("whatever is edited or turned, the lay in space is still the document's", () => {
  const { pick, between } = dice(11);
  let edits = 0;
  for (let walk = 0; walk < 40; walk++) {
    let scenario = structuredClone(pick(LAYS).scenario);
    for (let step = 0; step < 14; step++) {
      const line = pick(leafPaths(scenario)) ?? [];
      const sectionId = pick(lineTo(scenario, line).line.sections)?.id ?? "none";
      const outcome = runIntent(scenario, pick([
        { kind: "move-coupling", line, sectionId, runM: between(0, 70), elevationM: pick([0, 0, 3, 6, 27, -3, between(-9, 40)]) },
        { kind: "move-coupling", line, sectionId, runM: between(0, 70), elevationM: pick([0, 6]), headingDeg: between(-180, 180) },
        { kind: "set-heading", line, sectionId, headingDeg: pick([null, 0, 90, -90, 180, between(-180, 180)]) },
        { kind: "set-section-length", line, sectionId, lengthM: pick([3, 15, 30, 100]) },
        { kind: "action", id: "hose.add-after", target: { kind: "section", id: sectionId }, line, requiredPsi: null },
      ]));
      if (!outcome.ok || !outcome.scenario) continue;
      scenario = withElementIds(outcome.scenario);
      check(scenario, `walk ${walk} step ${step}`);
      edits++;
    }
  }
  assert.ok(edits > 300, `${edits} edits`);
});

test("a hose with length to spare is drawn at its real length", () => {
  let seen = 0;
  for (const run of [0, 0.4, 3, 8, 14, 22]) {
    const scenario = lay("alcance-turbojet");
    scenario.sections[0].runM = run;
    const [hose] = check(scenario, `run ${run}`).hoses;
    near(pathLength(hose.path), 30, 0.3, `a 30 m hose over ${run} m`);
    seen++;
  }
  assert.equal(seen, 6);
});

test("a line that climbs goes to the houses, and one on the ground stays on the road", () => {
  const { hoses, pads, nozzles } = check(lay("bifurcada"), "bifurcada");
  const ground = nozzles.find((n) => n.at.y === 0);
  const up = nozzles.find((n) => n.at.y > 3);
  assert.equal(ground.at.z, 0, "along the street, as in the side view");
  assert.ok(up.at.z < -5 && pads.some((p) => p.topM === up.at.y && onPad(p, up.at, 0.5)));
  // It climbs in front of the wall: no part of it is inside the house.
  const house = pads.find((p) => p.topM === up.at.y);
  for (const p of hoses.find((h) => h.to === up.at).path) assert.ok(!onPad(house, p, 0.05) || p.y >= house.topM - 0.01, `inside the house at ${p.x}, ${p.y}, ${p.z}`);
});

test("two crews on different floors never stand in or behind each other's walls", () => {
  const scenario = lay("pitones-gforce-75-100");
  scenario.wye.branches[1].sections[0].endElevationM = 9;
  scenario.wye.branches[1].sections[0].runM = 9;
  const { nozzles, pads } = check(scenario, "6 m and 9 m");
  for (const n of nozzles) for (const p of pads) assert.ok(p.topM <= n.at.y || !onPad(p, n.at), `${n.id} is inside a ${p.topM} m house`);
});

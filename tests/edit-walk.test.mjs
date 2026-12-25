import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { NOZZLE_SPECS } from "../src/hydraulics/catalog.ts";
import { HOSE_SIZES } from "../src/hydraulics/references.ts";
import { branchesOf, withElementIds } from "../src/hydraulics/scenario.ts";
import { ACTIONS } from "../src/model/commands/actions.ts";
import { connectOutlet, insertWyeAtJoint, leafPaths as branchedPaths } from "../src/model/commands/branch.ts";
import { runIntent } from "../src/model/commands/intents.ts";
import { removalFor, spotsFor } from "../src/model/commands/pieces.ts";
import { parseDocument, portableDocument, withScenario } from "../src/model/document.ts";
import { lineTo } from "../src/model/line.ts";
import { solveScenarioTree } from "../src/hydraulics/solve.ts";

// What is typed, tapped or dragged in any order must leave a lay that opens
// again (it is what autosave and links keep) and that can be read.

const read = (path) => JSON.parse(readFileSync(new URL(`../data/${path}`, import.meta.url), "utf8"));
const json = (folder) => readdirSync(new URL(`../data/${folder}`, import.meta.url)).filter((f) => f.endsWith(".json")).map((f) => read(`${folder}/${f}`));
const LAYS = [...json("presets"), ...json("exercises")];
const APPARATUS = json("apparatus");

/** The same walk on every run. */
function dice(seed) {
  const next = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  return { next, pick: (list) => list[Math.floor(next() * list.length)], between: (a, b) => a + (b - a) * next() };
}

/** Every line's path; for a truck with no hose, each of its outlets. */
const leafPaths = (scenario) => {
  const paths = branchedPaths(scenario);
  return paths.length ? paths : outlets(scenario);
};

const outlets = (scenario) => {
  const paths = [];
  const walk = (segment, path) => branchesOf(segment).forEach((b) => { paths.push([...path, b.id]); walk(b, [...path, b.id]); });
  walk(scenario, []);
  return paths.length ? paths : [[]];
};

function anyEdit(scenario, { next, pick, between }) {
  const line = pick(leafPaths(scenario));
  const view = lineTo(scenario, line);
  const id = pick(view.line.sections)?.id ?? "none";
  const target = pick([{ kind: "pump" }, { kind: "nozzle", id: view.line.nozzle.id }, { kind: "section", id }, { kind: "joint", id }]);
  const place = (piece, options) => {
    const free = options.filter((option) => option?.spot && !option.blocked);
    return free.length ? { kind: "place", piece, spot: pick(free).spot, line } : null;
  };
  const piece = pick(["hose-1-1/2", "hose-2-1/2", "wye", "trifurca", "fog", "smooth-bore", "eraser"]);
  const path = pick(outlets(scenario));
  return pick([
    () => ({ kind: "action", id: pick(ACTIONS).id, target, line, requiredPsi: pick([null, between(20, 300)]) }),
    () => place(piece, spotsFor(piece, view, scenario)),
    () => place("eraser", [removalFor(target, view, scenario)]),
    () => ({ kind: "move-coupling", line, sectionId: id, runM: between(-20, 400), elevationM: between(-30, 120), ...(next() < 0.5 ? { headingDeg: between(-700, 700) } : {}) }),
    () => ({ kind: "set-heading", line, sectionId: id, headingDeg: pick([null, NaN, -180, 540, between(-90, 90)]) }),
    () => ({ kind: "set-section-length", line, sectionId: id, lengthM: pick([-3, 0, 0.1, 30, 1e5]) }),
    () => ({ kind: "set-end-elevation", line, sectionId: id, endElevationM: pick([-20, 0, 60, 1e4]) }),
    () => ({ kind: "set-section-hose", line, sectionId: id, hoseSizeId: pick(HOSE_SIZES).id }),
    () => ({ kind: "set-section-c", line, sectionId: id, frictionCoefficient: pick([-1, 0, 2, 24, 1000]) }),
    () => ({ kind: "toggle-length-lock", line, sectionId: id }),
    () => ({ kind: "toggle-fitting", line, joint: pick([{ kind: "pump" }, { kind: "section", id }]), fitting: pick(["valve", "adapter"]) }),
    () => ({ kind: "toggle-nozzle", line }),
    () => ({ kind: "set-nozzle-spec", line, specId: pick(NOZZLE_SPECS).id }),
    () => ({ kind: "set-nozzle-rating", line, ratedFlowGpm: pick([undefined, 0, 95, 5000]), ratedPressurePsi: pick([undefined, 0, 50, 900]) }),
    () => ({ kind: "set-nozzle-aim", line, aimDeg: between(-120, 120) }),
    () => ({ kind: "set-tank", capacityGal: pick([null, -5, 0, 1, 500, 1e6]) }),
    () => ({ kind: "set-pump-installed", installed: next() < 0.7 }),
    () => ({ kind: "set-pump-mode", mode: pick(["pressure", "rpm"]) }),
    () => ({ kind: "set-water-source", source: pick(["tank", "hydrant", "pool"]) }),
    () => ({ kind: "apply-apparatus", apparatus: pick(APPARATUS) }),
    () => ({ kind: "set-method", methodId: pick(["physical", "cgbvp-2019"]) }),
    () => ({ kind: "set-floor", floorHeightM: pick([0, 3, 50]) }),
    () => ({ kind: "set-auto-fittings", on: next() < 0.5 }),
    () => ({ kind: "set-source-pressure", pressurePsi: pick([-1, 0, 50, 125, 400, 1e5]) }),
    () => ({ kind: "set-pump-speed", speedRpm: pick([0, 3200, 1e5]) }),
    () => ({ kind: "set-gate-opening", path, opening: pick([-1, 0, 0.05, 0.5, 1, 2]) }),
    () => ({ kind: "set-device", path, device: pick(["wye", "trifurca"]) }),
    () => ({ kind: "connect-outlet", path, hoseSizeId: pick([undefined, "4", "no such hose"]) }),
    () => ({ kind: "disconnect-outlet", path }),
  ])();
}

test("whatever is edited, in any order, the lay opens again as it was and can be read", () => {
  const roll = dice(7);
  let edits = 0;
  for (let walk = 0; walk < 60; walk++) {
    let doc = parseDocument(structuredClone(roll.pick(LAYS)));
    for (let step = 0; step < 50; step++) {
      const intent = anyEdit(doc.scenario, roll);
      const outcome = intent && runIntent(doc.scenario, intent);
      if (!outcome?.ok || !outcome.scenario) continue;
      const next = withScenario(doc, withElementIds(outcome.scenario));
      const kept = JSON.parse(JSON.stringify(portableDocument(next)));
      assert.deepEqual(parseDocument(kept).scenario, JSON.parse(JSON.stringify(next.scenario)), JSON.stringify(intent));
      solveScenarioTree(next.scenario);
      doc = next;
      edits++;
    }
  }
  assert.ok(edits > 1500, `${edits} edits`);
});

test("four wyes one after another, on a line that collapses, are read at once", () => {
  let scenario = parseDocument(read("presets/reduccion-un-piso.json")).scenario;
  for (let i = 0; i < 4; i++) {
    const view = lineTo(scenario, leafPaths(scenario)[0]);
    const { tree } = insertWyeAtJoint(scenario, view, view.line.sections.length);
    scenario = withElementIds(tree);
  }
  const last = leafPaths(scenario)[0];
  scenario = withElementIds(connectOutlet(scenario, last));
  const id = lineTo(scenario, last).line.sections.at(-1).id;
  const down = runIntent(scenario, { kind: "set-end-elevation", line: last, sectionId: id, endElevationM: -29 });
  const started = performance.now();
  solveScenarioTree(withElementIds(down.scenario));
  assert.ok(performance.now() - started < 1000);
});

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { NOZZLE_SPECS } from "../src/hydraulics/catalog.ts";
import { HOSE_SIZES, SOURCES } from "../src/hydraulics/references.ts";
import { parseDocument } from "../src/model/document.ts";
import { parseScenario, ScenarioError, toSeriesLine, joints } from "../src/hydraulics/scenario.ts";
import { solveScenario, solveScenarioTree } from "../src/hydraulics/solve.ts";

const PRESETS = new URL("./fixtures/v1/presets/", import.meta.url);
const EXERCISES = new URL("../data/exercises/", import.meta.url);
const preset = (name) => JSON.parse(readFileSync(new URL(name, PRESETS), "utf8"));

function near(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${expected} ± ${tolerance}, got ${actual}`);
}

test("every preset and exercise parses, survives a JSON round trip, and solves", () => {
  for (const directory of [PRESETS, EXERCISES]) {
    const files = readdirSync(directory).filter((f) => f.endsWith(".json"));
    assert.ok(files.length > 0, directory.pathname);
    for (const file of files) {
      const document = parseDocument(JSON.parse(readFileSync(new URL(file, directory), "utf8")));
      assert.deepEqual(parseDocument(JSON.parse(JSON.stringify(document))), document, file);
      assert.equal(solveScenario(document.scenario).state, "flowing", file);
    }
  }
});

test("solveScenario routes a wye to the tree solver", () => {
  const scenario = parseScenario(preset("bifurcada.json"));
  const tree = solveScenarioTree(scenario);
  const series = solveScenario(scenario);
  assert.equal(series.flowGpm, tree.totalFlowGpm);
  assert.equal(tree.totalFlowGpm, tree.root.result.flowGpm);
});

test("preset linea-basica: 30 m of 1-1/2\" to a 95 gpm Turbojet", () => {
  // 30 m = 98.425 ft. Required: 100 + 24 × 0.95² × 0.98425 = 121.32 psi.
  // At 125 psi: Q = √(125 / (100/95² + 0.0024 × 0.98425)) = 96.43 gpm.
  const scenario = parseScenario(preset("linea-basica.json"));
  const result = solveScenario(scenario);
  near(result.requiredPumpPressurePsi, 121.32, 0.01);
  near(result.flowGpm, 96.43, 0.01);
});

test("preset reduccion-un-piso: physical vs the CGBVP reference", () => {
  // Friction at 95 gpm: (2 + 24) × 0.95² × 0.98425 = 23.095 psi; nozzle 100; rise 3 m.
  // Physical: 3 m = 9.8425 ft × 0.434 = 4.27 → 127.37 (the 2-1/2" → 1-1/2" reducer: no data, 0).
  // CGBVP: 3 m × 1.5 = 4.5, plus the reducer's fixed 5 psi (p. 45) → 100 + 23.095 + 4.5 + 5 = 132.595.
  const scenario = parseScenario(preset("reduccion-un-piso.json"));
  near(solveScenario(scenario).requiredPumpPressurePsi, 127.37, 0.01);
  near(solveScenario(scenario, "cgbvp-2019").requiredPumpPressurePsi, 132.60, 0.01);
  // Pressure drops at each coupling: pump 135 → after the 2-1/2" and the climb → nozzle.
  const pressures = solveScenario(scenario).nodes.map((n) => n.pressurePsi);
  assert.ok(pressures[0] > pressures[1] && pressures[1] > pressures[2]);

  // The same CGBVP 5 psi allowance is discontinuous at zero flow. On level
  // ground, 2 or 5 psi cannot sustain any positive flow; at 6 psi exactly
  // 1 psi remains for the two hoses and nozzle: Q² = 1 / (0.0026·98.425/100 + 100/95²).
  const level = { ...scenario, sections: scenario.sections.map((s) => ({ ...s, endElevationM: 0 })) };
  for (const pressurePsi of [2, 5, 6]) {
    const input = { ...level, source: { ...level.source, pressurePsi } };
    for (const r of [solveScenario(input, "cgbvp-2019"), solveScenarioTree(input, "cgbvp-2019").root.result]) {
      if (pressurePsi <= 5) {
        assert.equal(r.state, "unbalanced");
        assert.equal(r.flowGpm, 0);
        assert.equal(r.nozzlePressurePsi, null);
        assert.equal(r.issues[0].code, "allowance-gap");
        near(r.issues[0].residualPsi, pressurePsi, 1e-7);
      } else {
        assert.equal(r.state, "flowing");
        near(r.flowGpm, Math.sqrt(1 / (0.0026 * (30 / 0.3048 / 100) + 100 / 95 ** 2)), 1e-6);
        near(r.terms.reduce((sum, term) => sum + term.valuePsi, 0), 6, 1e-7);
      }
    }
  }
});

test("preset ataque-tercer-piso: the main-screen design's lay", () => {
  // Combination nozzle on 95 gpm at 100 psi; 30 m = 0.98425 × 100 ft.
  // 2-1/2": 2 × 0.95² × 0.98425 = 1.777; 1-1/2": 24 × 0.95² × 0.98425 = 21.319;
  // 6 m × 0.434/0.3048 = 8.543. Required: 100 + 1.777 + 21.319 + 8.543 = 131.64 psi.
  const scenario = parseScenario(preset("ataque-tercer-piso.json"));
  near(solveScenario(scenario).requiredPumpPressurePsi, 131.64, 0.01);
});

test("the document carries values; the catalog id is provenance only", () => {
  const doc = preset("linea-basica.json");
  doc.sections[0].frictionCoefficient = 12; // an edited C, as from a flow test
  doc.sections[0].hoseSizeId = "retired-size"; // a row the catalog no longer has
  const line = toSeriesLine(parseScenario(doc));
  assert.equal(line.sections[0].hose.frictionCoefficient, 12);
  // A stored inlet overrides catalog data and survives even if the model is retired.
  doc.methodId = "cgbvp-2019";
  doc.nozzle.inletIn = 2.5; // 1½″ hose → adapter → 2½″ inlet: manual allowance 5 psi
  for (const specId of ["fog-100", "retired-nozzle"]) {
    doc.nozzle.specId = specId;
    const parsed = parseScenario(JSON.parse(JSON.stringify(doc)));
    assert.equal(joints(parsed).at(-1).downIn, 2.5);
    // 100 + 12 × 0.95² × (30/0.3048/100) + 5 = 115.659 psi.
    near(solveScenario(parsed).requiredPumpPressurePsi, 115.659, 0.001);
  }
});

test("a bad document is rejected with the path of the first bad field", () => {
  const cases = [
    [(d) => (d.schema = "other"), "schema"],
    [(d) => (d.version = 2), "version"],
    [(d) => (d.methodId = "magic"), "methodId"],
    [(d) => (d.source.pressurePsi = -5), "source.pressurePsi"],
    [(d) => (d.sections = []), "sections"],
    [(d) => (d.sections[0].lengthM = "30"), "sections[0].lengthM"],
    [(d) => (d.sections[0].endElevationM = null), "sections[0].endElevationM"],
    [(d) => (d.nozzle.ratedFlowGpm = 0), "nozzle.ratedFlowGpm"],
    [(d) => (d.nozzle.open = "yes"), "nozzle.open"],
    [(d) => (d.nozzle.kind = "magic"), "nozzle.kind"],
    [(d) => ((d.nozzle.kind = "automatic"), (d.nozzle.settingsGpm = []), (d.nozzle.minFlowGpm = 150), (d.nozzle.maxFlowGpm = 100)), "nozzle.minFlowGpm"],
    [(d) => ((d.nozzle.kind = "selectable"), (d.nozzle.settingsGpm = [30, 60])), "nozzle.settingsGpm"],
    [(d) => (d.nozzle.pattern = 2), "nozzle.pattern"],
    [(d) => (d.sections[0].runM = -1), "sections[0].runM"],
    // Sizes past any lay: a file or a link must not draw or solve without end.
    [(d) => (d.floorHeightM = 1e-9), "floorHeightM"],
    [(d) => (d.sections[0].lengthM = 1e308), "sections[0].lengthM"],
    [(d) => (d.sections[0].runM = 1e308), "sections[0].runM"],
    [(d) => (d.sections[0].endElevationM = -1e6), "sections[0].endElevationM"],
    [(d) => (d.sections[0].diameterIn = 1e3), "sections[0].diameterIn"],
    [(d) => (d.source.pressurePsi = 1e308), "source.pressurePsi"],
    [(d) => (d.sections[0].headingDeg = "90"), "sections[0].headingDeg"],
    [(d) => (d.sections[0].headingDeg = 181), "sections[0].headingDeg"],
    // Wyes (MODEL.md §2): one branch per outlet, an empty outlet is an open end, one outlet has a hose.
    [(d) => (d.wye = { device: "trifurca", branches: [outlet(d, "a"), outlet(d, "b")] }), "wye.branches"],
    [(d) => (d.wye = { branches: [outlet(d, "a"), { ...outlet(d, "b"), sections: [] }] }), "wye.branches[1].nozzle.design"],
    [(d) => (d.wye = { branches: [empty(d, "a"), empty(d, "b")] }), "wye.branches"],
  ];
  const outlet = (d, id) => ({ id, name: id, open: true, sections: d.sections, nozzle: { ...d.nozzle } });
  const empty = (d, id) => ({ ...outlet(d, id), sections: [], nozzle: { ...d.nozzle, design: "open-end" } });
  for (const [spoil, path] of cases) {
    const doc = preset("linea-basica.json");
    spoil(doc);
    assert.throws(() => parseScenario(doc), (e) => e instanceof ScenarioError && e.path === path, path);
  }
  assert.throws(() => parseScenario(null), ScenarioError);
  assert.throws(() => parseScenario([]), ScenarioError);
});

test("parsing copies only known fields", () => {
  const doc = { ...preset("linea-basica.json"), injected: "<script>" };
  assert.equal("injected" in parseScenario(doc), false);
});

test("every built-in value names a published source or says it is generic", () => {
  for (const hose of HOSE_SIZES) {
    assert.ok(hose.sources.length > 0, hose.id);
    for (const id of hose.sources) assert.ok(id in SOURCES, `${hose.id}: ${id}`);
  }
  for (const spec of NOZZLE_SPECS) {
    for (const [field, provenance] of Object.entries(spec.provenance)) {
      assert.ok(provenance.note.length > 0, `${spec.id}.${field} needs a note`);
      for (const id of provenance.sources) assert.ok(id in SOURCES, `${spec.id}.${field}: ${id}`);
    }
  }
});

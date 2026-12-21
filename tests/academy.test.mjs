import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parseDocument } from "../src/model/document.ts";
import { formatPumpChartCsv, generateStationPumpChart } from "../src/model/pump-chart.ts";
import { createStationPack, parseStationPack, serializeStationPack } from "../src/model/station-pack.ts";

test("station pump chart computes physical vs. CGBVP 2019 side-by-side and tracks elevation", () => {
  const ground = generateStationPumpChart({ elevationM: 0 });
  const floor4 = generateStationPumpChart({ elevationM: 9 });
  assert.ok(ground.length >= 6);

  const basic15 = ground.find((r) => r.id === "m-15-30-95");
  assert.ok(basic15);
  assert.ok(basic15.physical.pdpPsi > 115 && basic15.physical.pdpPsi < 130);
  // CGBVP 2019 uses higher C (24 vs 24/23.something) and different elevation factor (0.5 vs 0.4335 psi/ft)
  assert.ok(Number.isFinite(basic15.cgbvp2019.pdpPsi));
  assert.ok(Math.abs(basic15.deltaPsi - (basic15.cgbvp2019.pdpPsi - basic15.physical.pdpPsi)) < 1e-6);

  // At +9 m (~29.5 ft): physical adds ~12.8 psi while CGBVP adds ~14.8 psi (+2 psi divergence)
  const basic15Floor4 = floor4.find((r) => r.id === "m-15-30-95");
  assert.ok(basic15Floor4.physical.pdpPsi - basic15.physical.pdpPsi > 12);
  assert.ok(basic15Floor4.cgbvp2019.pdpPsi - basic15.cgbvp2019.pdpPsi > basic15Floor4.physical.pdpPsi - basic15.physical.pdpPsi);

  const csv = formatPumpChartCsv(ground);
  assert.ok(csv.includes("PDP Modelo base (psi)"));
  assert.ok(csv.includes("PDP CGBVP 2019 (psi)"));

  // RFC 4180 escaping: hose sizes contain ASCII `"` (e.g. `1 1/2"`), which must be doubled to `""`.
  const csvWithQuotes = formatPumpChartCsv([
    {
      ...basic15,
      label: 'Línea "A"',
      hoseSummary: '30 m de 1 1/2"',
      nozzleSummary: 'Liso 15/16" @ 50 psi',
    },
  ]);
  const dataLine = csvWithQuotes.split("\n")[1];
  assert.ok(dataLine.startsWith('"Línea ""A""","30 m de 1 1/2""","Liso 15/16"" @ 50 psi",'), `got ${dataLine}`);

  // Smooth-bore active line must use resolved tip flow (~185 gpm for 15/16" @ 50 psi), not stale ratedFlowGpm.
  const smoothChart = generateStationPumpChart({
    elevationM: 0,
    activeLine: {
      name: "Punta lisa",
      methodId: "physical",
      source: { kind: "fixed-pressure", pressurePsi: 120 },
      sections: [
        { id: "s1", hoseSizeId: "1-3/4", diameterIn: 1.75, frictionCoefficient: 15.5, lengthM: 30, endElevationM: 0 },
      ],
      nozzle: {
        id: "n1",
        kind: "fixed-orifice",
        specId: null,
        settingsGpm: [],
        ratedFlowGpm: 95,
        ratedPressurePsi: 50,
        pattern: 0,
        open: true,
        design: "smooth-bore",
        tipIn: 15 / 16,
      },
    },
  });
  const activeRow = smoothChart.find((r) => r.id === "active-lay");
  assert.ok(activeRow);
  assert.ok(activeRow.targetFlowGpm > 180 && activeRow.targetFlowGpm < 190, `got ${activeRow.targetFlowGpm}`);
});

test("station equipment pack round-trips real documents and rejects malformed or future versions", () => {
  const rawPreset = JSON.parse(readFileSync(new URL("../data/presets/alcance-turbojet.json", import.meta.url), "utf8"));
  const doc = parseDocument(rawPreset);
  const pack = createStationPack({
    stationName: "B-11 Cosmopolita",
    notes: "Maniobras oficiales de práctica",
    lays: [doc],
    exportedAt: "2026-12-18",
  });
  const text = serializeStationPack(pack);
  const parsed = parseStationPack(text);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.pack.stationName, "B-11 Cosmopolita");
    assert.equal(parsed.pack.lays.length, 1);
    assert.equal(parsed.pack.lays[0].scenario.name, doc.scenario.name);
  }

  const badSchema = parseStationPack(JSON.stringify({ schema: "other", version: 1, stationName: "X", lays: [doc] }));
  assert.equal(badSchema.ok, false);
  assert.equal(badSchema.reason, "wrong-schema");

  const future = parseStationPack(JSON.stringify({ ...pack, version: 99 }));
  assert.equal(future.ok, false);
  assert.equal(future.reason, "newer-version");

  const badLay = parseStationPack(JSON.stringify({ ...pack, lays: [{ broken: true }] }));
  assert.equal(badLay.ok, false);
  assert.equal(badLay.reason, "invalid-lay");
});

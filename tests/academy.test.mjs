import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parseDocument } from "../src/model/document.ts";
import { WATEROUS_CX } from "../src/hydraulics/pump.ts";
import { pumpChart } from "../src/model/pump-chart.ts";
import { createStationPack, parseStationPack, serializeStationPack } from "../src/model/station-pack.ts";

test("the pump table adds nozzle, friction and floors by hand arithmetic, under either method", () => {
  // 1½″, 30 m, 95 gpm: 100 + 24 × 0.95² × 0.98425 = 121.32 psi on the street.
  const row = (methodId, pump) => pumpChart({ methodId, floorHeightM: 3, pump }).find((r) => r.id === "m-15-30-95").floors;
  const base = row("physical"), manual = row("cgbvp-2019");
  assert.equal(base.length, 4);
  assert.ok(Math.abs(base[0].pumpPsi - 121.32) < 0.01);
  assert.ok(Math.abs(manual[0].pumpPsi - 121.32) < 0.01);
  // Piso 4 is 9 m up: 9 × 1.424 psi/m of water, and the manual's 1.5 psi/m.
  assert.ok(Math.abs(base[3].pumpPsi - (121.32 + 9 * 1.424)) < 0.05, `got ${base[3].pumpPsi}`);
  assert.ok(Math.abs(manual[3].pumpPsi - (121.32 + 9 * 1.5)) < 0.05, `got ${manual[3].pumpPsi}`);
  // A pump that cannot reach it says so.
  assert.ok(base.every((f) => f.withinPump));
  const weak = { curve: { ...WATEROUS_CX, maxRpm: WATEROUS_CX.maxRpm / 3 }, mode: "pressure", speedRpm: 1000 };
  assert.ok(row("physical", weak).every((f) => !f.withinPump));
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

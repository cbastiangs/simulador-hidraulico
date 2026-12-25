import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { DOCUMENT_VERSION } from "../src/model/document.ts";
import { changeLibrary } from "../src/lib/library.ts";
import { parseLibraryRows, serializeLibraryRows } from "../src/model/library.ts";
import {
  STORAGE_KEYS,
  StorageError,
  readJson,
  readText,
  readWorking,
  saveWorking,
  writeJson,
  writeText,
} from "../src/state/storage.ts";

const SAVED = new URL("./fixtures/v1/saved/", import.meta.url);
const fixture = (name) => {
  const text = readFileSync(new URL(name, SAVED), "utf8");
  return { text, value: JSON.parse(text) };
};
const working = fixture("working.json");
const library = fixture("library.json");

function memory(entries = {}) {
  const data = new Map(Object.entries(entries));
  return {
    data,
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, String(value)); },
  };
}

test("storage keys keep the names older app versions wrote", () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(STORAGE_KEYS).map(([name, entry]) => [name, entry.key])),
    {
      working: "simulador.working.v1",
      library: "simulador.library.v1",
      apparatus: "simulador.apparatus.v1",
      units: "view.units.v1",
      controls: "view.controls",
      compare: "view.compare",
      gauges: "view.gauges",
      hoseScale: "view.hose-scale",
      theme: "view.theme",
      releasesSeen: "novedades.seen.v1",
      tourSeen: "tour.seen",
    },
  );
});

test("a v1 saved working document is read through the old key and migrates on save", () => {
  const storage = memory({ "simulador.working.v1": working.text });
  const document = readWorking(storage);
  assert.equal(document.version, DOCUMENT_VERSION);
  assert.equal(document.scenario.name, working.value.scenario.name);
  assert.deepEqual(document.exercise.assignments, [
    { nozzleId: document.scenario.nozzle.id, role: "attack" },
  ]);

  saveWorking(document, storage);
  const saved = JSON.parse(storage.data.get(STORAGE_KEYS.working.key));
  assert.equal(saved.version, DOCUMENT_VERSION);
  assert.equal(saved.scenario.name, working.value.scenario.name);
  assert.deepEqual(saved.exercise.assignments, [
    { nozzleId: document.scenario.nozzle.id, role: "attack" },
  ]);
  assert.ok(saved.exercise.assignments.every((assignment) => !("path" in assignment)));
});

test("saving keeps the tank capacity and starting level", () => {
  const legacy = structuredClone(working.value);
  legacy.scenario.source.tank = { capacityGal: 750, remainingGal: 500 };
  const storage = memory({
    [STORAGE_KEYS.working.key]: JSON.stringify(legacy),
  });

  const document = readWorking(storage);
  assert.deepEqual(document.scenario.source.tank, { capacityGal: 750, remainingGal: 500 });
  saveWorking(document, storage);

  const saved = JSON.parse(storage.data.get(STORAGE_KEYS.working.key));
  assert.equal(saved.version, DOCUMENT_VERSION);
  assert.deepEqual(saved.scenario.source.tank, { capacityGal: 750, remainingGal: 500 });
});

test("v1 saved library rows pass through the old key unchanged", () => {
  const storage = memory({ [STORAGE_KEYS.library.key]: library.text });
  assert.deepEqual(readJson("library", storage), library.value);

  writeJson("library", library.value, storage);
  assert.deepEqual(
    JSON.parse(storage.data.get(STORAGE_KEYS.library.key)),
    library.value,
  );
});

test("text preferences are written verbatim rather than JSON-wrapped", () => {
  const storage = memory();
  const values = {
    controls: "plain",
    compare: "none",
    gauges: "off",
    hoseScale: "true",
    theme: "dark",
    releasesSeen: "2026.11.26",
    tourSeen: "1",
  };
  for (const [name, value] of Object.entries(values)) {
    writeText(name, value, storage);
    assert.equal(storage.data.get(STORAGE_KEYS[name].key), value, name);
    assert.equal(readText(name, storage), value, name);
  }
});

test("storage access failures are typed StorageError access errors under the old key", () => {
  const reads = memory();
  reads.getItem = () => { throw new Error("denied"); };
  assert.throws(
    () => readWorking(reads),
    (error) => {
      assert.ok(error instanceof StorageError);
      assert.equal(error.name, "StorageError");
      assert.equal(error.code, "access");
      assert.equal(error.key, "working");
      assert.match(error.message, /simulador\.working\.v1/);
      assert.equal(error.cause?.message, "denied");
      return true;
    },
  );

  const writes = memory();
  writes.setItem = () => { throw new Error("quota"); };
  assert.throws(
    () => writeText("controls", "plain", writes),
    (error) => {
      assert.ok(error instanceof StorageError);
      assert.equal(error.code, "access");
      assert.equal(error.key, "controls");
      assert.match(error.message, /view\.controls/);
      assert.equal(error.cause?.message, "quota");
      return true;
    },
  );
});

test("corrupt saved data is a typed decode error that names the old key", () => {
  const storage = memory({
    [STORAGE_KEYS.working.key]: "{not json",
    [STORAGE_KEYS.library.key]: "[not json",
  });

  assert.throws(
    () => readWorking(storage),
    (error) => {
      assert.ok(error instanceof StorageError);
      assert.equal(error.code, "decode");
      assert.equal(error.key, "working");
      assert.match(error.message, /simulador\.working\.v1/);
      assert.ok(error.cause instanceof SyntaxError);
      return true;
    },
  );

  assert.throws(
    () => readJson("library", storage),
    (error) => {
      assert.ok(error instanceof StorageError);
      assert.equal(error.code, "decode");
      assert.equal(error.key, "library");
      assert.match(error.message, /simulador\.library\.v1/);
      assert.ok(error.cause instanceof SyntaxError);
      return true;
    },
  );
});

test("parseLibraryRows quarantines bad rows while keeping valid lays and preserving quarantined raw entries on save", () => {
  const badRow = { id: "bad-1", name: "Futura", updatedAt: "2026-12-20T00:00:00Z", scenario: { version: 999 } };
  const brokenMeta = { broken: true };
  const mixed = [library.value[0], badRow, brokenMeta];

  const snap = parseLibraryRows(mixed);
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.rows[0].id, library.value[0].id);
  assert.equal(snap.quarantined.length, 2);
  assert.equal(snap.quarantined[0].label, "Futura");
  assert.deepEqual(snap.quarantined[0].raw, badRow);
  assert.deepEqual(snap.quarantined[1].raw, brokenMeta);

  // Saving valid rows preserves quarantined entries untouched
  const out = serializeLibraryRows(snap.rows, snap.quarantined);
  assert.equal(out.length, 3);
  assert.deepEqual(out[1], badRow);
  assert.deepEqual(out[2], brokenMeta);

  // Non-array container still throws so callers refuse to overwrite
  assert.throws(() => parseLibraryRows({ not: "an array" }));
});

test("a saved lay is added to the list as it is stored, so two tabs keep each other's", () => {
  const store = memory();
  const lay = (name) => ({ id: name, name, updatedAt: "2026-12-25T00:00:00Z", scenario: working.value });
  const add = (name) => changeLibrary((list) => ({ ...list, rows: [lay(name), ...list.rows] }), store);
  const names = () => JSON.parse(store.getItem(STORAGE_KEYS.library.key)).map((row) => row.name);
  add("A");
  add("B");
  assert.deepEqual(names(), ["B", "A"]);
  store.setItem(STORAGE_KEYS.library.key, "[not json");
  assert.throws(() => add("C"), StorageError);
  assert.equal(store.getItem(STORAGE_KEYS.library.key), "[not json");
});

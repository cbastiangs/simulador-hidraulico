import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { NOZZLE_SPECS } from "../src/hydraulics/catalog.ts";
import { labelOfSpec, NOZZLE_LABELS } from "../src/lib/format/nozzles.ts";
import { CONTENT_CATALOG, ContentCatalogError, DEFAULT_SCENARIO_ID } from "../src/model/content/catalog.ts";
import { loadContentLibrary } from "../src/model/content/library.ts";

const DATA = new URL("../data/", import.meta.url);
const SCENARIO_ENTRIES = CONTENT_CATALOG.filter((entry) => entry.kind === "scenario");

function diskFiles() {
  const files = {};
  for (const directory of ["presets", "exercises"]) {
    for (const name of readdirSync(new URL(`${directory}/`, DATA))) {
      if (!name.endsWith(".json")) continue;
      const path = `/data/${directory}/${name}`;
      files[path] = JSON.parse(readFileSync(new URL(`${directory}/${name}`, DATA), "utf8"));
    }
  }
  return files;
}

test("every on-disk preset and exercise is loaded in catalog order", () => {
  const files = diskFiles();
  const library = loadContentLibrary(files);

  assert.deepEqual(
    Object.keys(files).sort(),
    SCENARIO_ENTRIES.map((entry) => entry.path).sort(),
  );
  assert.equal(library.scenarios.length, SCENARIO_ENTRIES.length);
  assert.deepEqual(
    library.scenarios.map((entry) => entry.path),
    SCENARIO_ENTRIES.map((entry) => entry.path),
  );
});

test("the default preset and the practice order are preserved", () => {
  const library = loadContentLibrary(diskFiles());

  assert.equal(library.defaultEntry.id, DEFAULT_SCENARIO_ID);
  assert.equal(library.defaultEntry, library.scenarios[0]);
  assert.equal(library.scenarios.filter((entry) => entry.default === true).length, 1);

  const practiceIds = (entries) => entries.filter((entry) => entry.group === "practices").map((entry) => entry.id);
  assert.deepEqual(practiceIds(library.scenarios), practiceIds(SCENARIO_ENTRIES));
});

test("a missing catalog file is rejected", () => {
  for (const entry of SCENARIO_ENTRIES) {
    const files = diskFiles();
    delete files[entry.path];
    assert.throws(
      () => loadContentLibrary(files),
      (error) => error instanceof ContentCatalogError
        && error.path === entry.path
        && error.message.endsWith("file listed in the content catalog is missing"),
      entry.path,
    );
  }
});

test("an unexpected file is rejected", () => {
  const valid = JSON.parse(readFileSync(new URL("presets/alcance-turbojet.json", DATA), "utf8"));
  for (const path of ["/data/presets/not-in-catalog.json", "/data/exercises/not-in-catalog.json"]) {
    const files = diskFiles();
    files[path] = valid;
    assert.throws(
      () => loadContentLibrary(files),
      (error) => error instanceof ContentCatalogError
        && error.path === path
        && error.message.endsWith("file is not listed in the content catalog"),
      path,
    );
  }
});

test("every engine nozzle id has exactly one display label", () => {
  const ids = NOZZLE_SPECS.map((spec) => spec.id);
  const labelIds = Object.keys(NOZZLE_LABELS);

  assert.equal(new Set(ids).size, ids.length, "duplicate engine nozzle id");
  assert.equal(labelIds.length, ids.length, "label count does not match the engine catalog");
  assert.deepEqual([...labelIds].sort(), [...ids].sort());

  for (const id of ids) {
    const label = labelOfSpec(id);
    assert.equal(typeof label, "string", id);
    assert.ok(label.trim().length > 0, id);
    assert.equal(label, NOZZLE_LABELS[id], id);
  }
});

test("an unknown nozzle id has no label", () => {
  for (const id of ["not-a-nozzle", "", "toString", "constructor", "__proto__"]) {
    assert.equal(labelOfSpec(id), undefined, id);
  }
});

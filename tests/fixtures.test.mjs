import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import test from "node:test";

import { solveScenario } from "../src/hydraulics/solve.ts";
import { parseDocument } from "../src/model/document.ts";
import * as share from "../src/lib/share.ts";

const ROOT = new URL("./fixtures/v1/", import.meta.url);
const json = (relative) => JSON.parse(readFileSync(new URL(relative, ROOT), "utf8"));
const text = (relative) => readFileSync(new URL(relative, ROOT), "utf8");

for (const directory of ["presets", "exercises"]) {
  test(`v1 ${directory} fixtures parse, round-trip and solve`, () => {
    const files = readdirSync(new URL(`${directory}/`, ROOT)).filter((name) => name.endsWith(".json"));
    assert.ok(files.length > 0, directory);
    for (const file of files) {
      const document = parseDocument(json(`${directory}/${file}`));
      assert.deepEqual(parseDocument(JSON.parse(JSON.stringify(document))), document, file);
      assert.equal(solveScenario(document.scenario).state, "flowing", file);
    }
  });
}

test("v1 link fixtures open through the share codec", async () => {
  const files = readdirSync(new URL("links/", ROOT)).filter((name) => name.endsWith(".txt"));
  assert.ok(files.length > 0);
  for (const file of files) {
    const document = await share.fromText(text(`links/${file}`));
    assert.ok(document.scenario.name, file);
    assert.equal(solveScenario(document.scenario).state, "flowing", file);
  }
});

test("v1 saved copies parse", () => {
  const working = parseDocument(json("saved/working.json"));
  assert.equal(solveScenario(working.scenario).state, "flowing");

  const rows = json("saved/library.json");
  assert.ok(Array.isArray(rows) && rows.length > 0);
  for (const row of rows) {
    assert.equal(typeof row.id, "string");
    assert.equal(typeof row.name, "string");
    assert.equal(typeof row.updatedAt, "string");
    const document = parseDocument(row.scenario);
    assert.ok(document.scenario.name.length > 0);
    assert.equal(solveScenario(document.scenario).state, "flowing");
  }
});

test("link and paste input size is capped", async () => {
  const oversized = Buffer.alloc(share.MAX_DOCUMENT_BYTES + 1, 65);
  await assert.rejects(() => share.fromText("x".repeat(share.MAX_TEXT_CHARS + 1)), share.ShareError);
  await assert.rejects(
    () => share.fromFragment("#e=" + "A".repeat(share.MAX_FRAGMENT_CHARS + 1)),
    share.ShareError,
  );
  await assert.rejects(
    () => share.fromFragment(`#j=${oversized.toString("base64url")}`),
    share.ShareError,
  );
  await assert.rejects(
    () => share.fromFragment(`#e=${deflateRawSync(oversized).toString("base64url")}`),
    share.ShareError,
  );
});

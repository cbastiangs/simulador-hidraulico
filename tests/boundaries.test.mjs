import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// AGENTS.md: src/hydraulics/ imports only its own files, so it can become a
// package (or run in any host) unchanged. fd-app enforced this with ESLint;
// this repo has no linter, so the rule lives here.

const ENGINE = new URL("../src/hydraulics/", import.meta.url);
const EXTINGUISHMENT = new URL("../src/extinguishment/", import.meta.url);
const MODEL = new URL("../src/model/", import.meta.url);
const STATE = new URL("../src/state/", import.meta.url);
const ENGINE_ROOT = resolve(fileURLToPath(ENGINE));
const EXTINGUISHMENT_ROOT = resolve(fileURLToPath(EXTINGUISHMENT));
const MODEL_ROOT = resolve(fileURLToPath(MODEL));
const STATE_ROOT = resolve(fileURLToPath(STATE));
const SPECIFIER = /\b(?:import|export)\b[^'"]*?\bfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm;

const inside = (path, root) => path === root || path.startsWith(`${root}${sep}`);

async function filesIn(root, extensions) {
  return (await readdir(root, { recursive: true }))
    .filter((name) => extensions.some((extension) => name.endsWith(extension)));
}

test("the engine imports only sibling files inside src/hydraulics/", async () => {
  const files = (await readdir(ENGINE)).filter((name) => name.endsWith(".ts"));
  assert.ok(files.length > 0, "no engine files found");
  for (const name of files) {
    const source = await readFile(new URL(name, ENGINE), "utf8");
    for (const match of source.matchAll(SPECIFIER)) {
      const specifier = match[1] ?? match[2] ?? match[3];
      assert.match(
        specifier,
        /^\.\/[\w.-]+\.ts$/,
        `${name} imports "${specifier}"; the engine may import only ./<file>.ts`,
      );
    }
  }
});

// AGENTS.md: src/extinguishment/ is its own folder, never imported by the
// hydraulics, and it imports the app's nothing. It may use its own siblings
// and the one conversion table the engine keeps (hydraulics/units.ts); it
// never reaches into another hydraulics file.
test("the extinguishment module imports only its siblings or ../hydraulics/units.ts", async () => {
  const files = (await readdir(EXTINGUISHMENT)).filter((name) => name.endsWith(".ts"));
  assert.ok(files.length > 0, "no extinguishment files found");
  for (const name of files) {
    const source = await readFile(new URL(name, EXTINGUISHMENT), "utf8");
    for (const match of source.matchAll(SPECIFIER)) {
      const specifier = match[1] ?? match[2] ?? match[3];
      assert.match(
        specifier,
        /^(?:\.\/[\w.-]+\.ts|\.\.\/hydraulics\/units\.ts)$/,
        `${name} imports "${specifier}"; the extinguishment module may import only ./<file>.ts or ../hydraulics/units.ts`,
      );
    }
  }
});

test("src/model imports only the engine or the model, with no Svelte or alias", async () => {
  const files = await filesIn(MODEL, [".ts", ".svelte", ".svelte.ts"]);
  assert.ok(files.length > 0, "no model files found");
  assert.equal(files.filter((name) => name.endsWith(".svelte") || name.endsWith(".svelte.ts")).length, 0,
    "src/model must not contain Svelte files");
  for (const name of files) {
    const file = fileURLToPath(new URL(name, MODEL));
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(SPECIFIER)) {
      const specifier = match[1] ?? match[2] ?? match[3];
      assert.doesNotMatch(specifier, /\.svelte(?:\.ts)?$/, `${name} imports the Svelte file "${specifier}"`);
      assert.doesNotMatch(specifier, /^\$/, `${name} imports the alias "${specifier}"; src/model must use relative paths`);
      assert.ok(inside(resolve(dirname(file), specifier), ENGINE_ROOT)
        || inside(resolve(dirname(file), specifier), EXTINGUISHMENT_ROOT)
        || inside(resolve(dirname(file), specifier), MODEL_ROOT),
        `${name} imports "${specifier}"; src/model may import only engine, extinguishment or model files`);
    }
  }
});

test("src/state imports only engine, model or state, with no Svelte or alias", async () => {
  const files = await filesIn(STATE, [".ts", ".svelte.ts"]);
  assert.ok(files.length > 0, "no state files found");
  for (const name of files) {
    const file = fileURLToPath(new URL(name, STATE));
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(SPECIFIER)) {
      const specifier = match[1] ?? match[2] ?? match[3];
      assert.doesNotMatch(specifier, /\.svelte$/, `${name} imports the Svelte file "${specifier}"`);
      assert.doesNotMatch(specifier, /^\$/, `${name} imports the alias "${specifier}"; src/state must use relative paths`);
      assert.ok(inside(resolve(dirname(file), specifier), ENGINE_ROOT)
        || inside(resolve(dirname(file), specifier), EXTINGUISHMENT_ROOT)
        || inside(resolve(dirname(file), specifier), MODEL_ROOT)
        || inside(resolve(dirname(file), specifier), STATE_ROOT),
        `${name} imports "${specifier}"; src/state may import only engine, model or state files`);
    }
  }
});

test("the compatibility facades are gone", async () => {
  for (const name of ["edit.ts", "actions.ts", "pieces.ts", "branch-edit.ts", "document.ts", "selection.ts", "prefs.svelte.ts"]) {
    await assert.rejects(
      () => readFile(new URL(`../src/lib/${name}`, import.meta.url)),
      { code: "ENOENT" },
      `src/lib/${name} must not return`,
    );
  }
});

test("components do not take whole-scenario callbacks", async () => {
  const components = new URL("../src/lib/components/", import.meta.url);
  for (const name of (await readdir(components)).filter((file) => file.endsWith(".svelte"))) {
    const source = await readFile(new URL(name, components), "utf8");
    assert.doesNotMatch(
      source,
      /\(\s*\w+\s*:\s*Scenario\s*\)\s*=>\s*void/,
      `${name} exposes a callback that takes a whole Scenario; emit a typed intent instead`,
    );
  }
});

// ARCHITECTURE.md D10: the 3D renderer is as heavy as half the app. It stays in
// its own folder, and only a lazily loaded component may lead to it.
test("three.js is imported only under src/lib/street3d/, and nothing opens it at the start", async () => {
  const root = new URL("../src/", import.meta.url);
  for (const name of await filesIn(root, [".ts", ".svelte"])) {
    const source = await readFile(new URL(name, root), "utf8");
    const drawer = name.startsWith(`lib${sep}street3d${sep}`);
    for (const match of source.matchAll(SPECIFIER)) {
      const specifier = match[1] ?? match[2] ?? match[3];
      if (/^three(?:\/|$)/.test(specifier)) assert.ok(drawer, `${name} imports three.js; draw through src/lib/street3d/`);
      const lazily = match[2] !== undefined;
      if (name.startsWith("routes") && /Street3D\.svelte$|\/street3d\//.test(specifier)) assert.ok(lazily, `${name} loads the 3D street with the page`);
    }
  }
});

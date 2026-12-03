# Architecture retrospective: baseline `b72f8ba` → current `e272bc5`

**Date:** 2026-12-03
**Baseline:** `b72f8ba`
**Reviewed HEAD:** `e272bc5` on `architecture-steps-0-2`
**Status at review time:** the branch was clean and on `origin`; this review file was added afterward.
**Kind:** a retrospective on a planned migration, not an incident postmortem: no defect reached users. It supersedes `ARCHITECTURE-REVIEW-2026-11-29.md`.

**Scope.** This review covers the full migration history, not just the last commit: the baseline architecture, the plan at `f187e6f`, the implementation commits `e11cfcb`, `e653743`, `aa69dac`, `c57ef28`, `4366a7c`, and the final intent migration `e272bc5`.

At current HEAD:

- `pnpm test`: **155 tests, 155 pass**
- `pnpm typecheck`: **0 errors, 0 warnings**
- `pnpm build`: **passes**

The short answer to the underlying question is: **the repository did contain real bugs, but many of the most important problems were architectural rather than local defects.** Some criticized patterns were reasonable early choices for a smaller app—the single-line `Scenario`, the tree-only solver, layout data in the document—but they became dangerous as the app grew branching, persistence, migration and multiple edit surfaces. The migration correctly treated them as structural issues.

---

## 1. Baseline: what was actually wrong

### 1.1 At a glance

The baseline at `b72f8ba` was not a pile of unrelated bugs. It had five reinforcing weaknesses:

1. **No identity for most parts.** Only branches had ids; hoses, nozzles and wyes were addressed by list position.
2. **One `Scenario` type played several roles.** It was the document, a root segment, a pump manifold and a single line.
3. **The solver read the document directly.** There was no compile boundary; parsing happened inside solving, and the engine fabricated `Scenario` projections.
4. **Run state lived in the document.** The tank clock wrote the saved document.
5. **State ownership was concentrated in the page.** Document, history, practice session, autosave, view state and the clock all lived in `+page.svelte`.

The canvas, the `WeakMap` edit bridge, the three solve paths and the path-key collisions were consequences of those five.

### 1.2 The wye trap

The clearest numerical bug was in `b72f8ba:src/hydraulics/scenario.ts`:

```ts
export function solveScenario(scenario: Scenario, ...): SeriesResult {
  if (scenario.discharges) {
    return solveScenarioTree(scenario, methodId).root.result;
  }
  // ...
  const line = toSeriesLine(scenario);
  const result = solveSeriesLine(...);
}
```

A wye is not `discharges`. With a wye, `solveScenario` fell through and solved only the root line, ignoring the branches. The architecture document records **115.3 gpm from `solveScenario` versus 202.4 gpm from the tree solver** on `bifurcada`.

The page usually selected the tree path when a wye existed, so the exact screen path was often correct. That made the bug worse as an architectural problem: the API was a trap for every other caller and future code. The fix—one solver behind one compile boundary—removed the possibility of choosing the wrong public function.

### 1.3 Parsing inside the solver and fabricated scenarios

`solveScenarioTree` received a typed `Scenario`, then did this:

```ts
const scenario = resolveNozzles(parseScenario(input));
// ...
const projected: Scenario = {
  ...scenario, ...segment,
  source: { kind: "fixed-pressure", pressurePsi: 0 },
  discharges: undefined,
  wye: segment.wye,
};
```

There are three distinct problems here:

- **Boundary blur.** The parser is the trust boundary, but the solver re-parsed a value it had already been told was a scenario.
- **Performance.** Pump solving re-validated the document on every bisection iteration.
- **Type misuse.** `projected` type-checked as a complete `Scenario` even though it was a fragment with a fake source. That is exactly the sort of value the type system should prevent.

The rigs compounded this by using `line.ts`—the oracle—as a production solver.

### 1.4 Positional identity and the `WeakMap` bridge

At baseline, selection was positional:

```ts
type Selection =
  | { kind: "section"; index: number }
  | { kind: "joint"; index: number }
  | { kind: "nozzle"; reachFirst?: boolean }
  | { kind: "pump" };
```

A line was represented by a synthetic `Scenario`, with its relationship to the real tree hidden in `WeakMap`s:

```ts
const drawnFrom = new WeakMap<Scenario, { tree: Scenario; view: PathView }>();
const junctionJoints = new WeakMap<Scenario, Junction[]>();

export const treeOf = (line) => drawnFrom.get(line)?.tree ?? line;
```

`applyPathEdit` mapped an edit back with section counts and a positional “hint.” This had practical consequences:

- Inserting or removing a hose shifted every later handle.
- A selection could point at a different element after an earlier edit.
- Reconstructing the line object lost the identity bridge.
- A path key made with `join("/")` could collide with a branch id containing `/`.

The architecture review correctly treated this as a root cause, not a collection of unrelated off-by-one bugs.

### 1.5 Run state in the document

The tank clock wrote the document through `activeDocument`:

```ts
activeDocument = {
  ...activeDocument,
  scenario: {
    ...scenario,
    source: { ...scenario.source, tank: next },
  },
};
```

Starting the clock added an undo step; ticks changed `edited`, triggered autosave, and made reload/reset/share depend on timer timing. This is a classic **design versus run** error: the document is the user’s work, while the remaining tank volume is what happened during this sitting.

### 1.6 Scattered browser state

Ten keys lived in seven modules:

- `library.ts`: working lay and saved library
- `apparatus.ts`: saved profiles
- `display-units.svelte.ts`: units
- `prefs.svelte.ts`: control style
- `+page.svelte`: compare, gauges, hose scale
- `novedades.ts`: seen release
- `Tour.svelte`: seen tour

There was no single owner of decode/encode/version/failure policy. Corrupt data handling differed between modules, and the page directly accessed keys that were not part of its domain.

### 1.7 Large, overlapping shells

The page was **1,171 lines**; `Canvas.svelte` was **2,460 lines with 37 props**. They owned rendering, layout, camera, gestures, selection, action dispatch, tank timing, sharing, tour logic and practice state. This is not merely “too many lines”: it makes state ownership unclear and lets unrelated responsibilities leak into each other.

### 1.8 What was not wrong

The hydraulic laws and their series/tree oracles were already good. The migration deliberately did not rewrite the physics. That judgment was correct. The bugs were at the document/solver/editing/state seams, not in the friction or pump equations.

---

## 2. The plan: what changed architecturally

The revised plan in `f187e6f` proposed four tiers and five structural decisions:

```
engine   src/hydraulics/, src/extinguishment/   pure TypeScript
   ▲
model    src/model/                              engine + model
   ▲
state    src/state/                              Svelte runes, browser APIs
   ▲
view     src/lib/, src/routes/                   components, formatting, composition
```

### 2.1 Stable element IDs

Every hose, nozzle, wye and branch gets an id. Selection, results, commands and exercise assignments target ids, not positions.

**Why:** the product is a direct-manipulation editor. Any positional handle is invalid after a structural edit. Ids are the minimum stable contract between the canvas, inspector, saved document and solver.

**Alternative rejected:** a better positional hint or a more careful `WeakMap` bridge. That would keep the hidden identity problem and require compensating arithmetic forever.

### 2.2 Compile before solve

```
ParsedScenario ──compile──► Network ──solveNetwork──► solution
```

`compile` owns adapter derivation, nozzle resolution, method allowances and topology validation. The solver sees a prepared network.

**Why:** the document is an editable tree, while the solver needs a network with resolved laws. Conflating them led to re-parsing, fake `Scenario` fragments and the wye trap.

**Trade-off:** more model code and a new representation. The implementation kept the tree shape in `Network` because a general graph solver was not yet scheduled. That is a valid YAGNI decision, not a claim that the current `Network` is a general node/link graph.

### 2.3 One solver

All production solving goes through `solveNetwork`; `series.ts` and `line.ts` are test oracles.

**Why:** two implementations of the same hydraulic situation will eventually disagree—and they already did. One path eliminates the class of bug where a caller picks the wrong entry point.

**Trade-off:** compatibility wrappers still exist, but they are thin and all route through the same solver. The target’s literal “one public function” was not fully achieved.

### 2.4 The line is derived, not a document

A line is a list of branch ids plus a view of the values needed to draw and edit it. It is not a synthetic `Scenario`.

**Why:** a flattened line is a legitimate projection, but a complete `Scenario` is a document with a schema, version and topology. Giving the projection the same type as the document is how invalid states spread.

### 2.5 State held by lifetime and owner

Document, history, session, run, view, preferences and derived values are separate. Run state never writes the document.

**Why:** the tank clock was already demonstrating what happens when a timer owns persisted work. Undo, autosave, reset and sharing all need a clear document boundary.

### 2.6 What the plan did not do

The plan deliberately did not:

- build a general graph solver before siamese/relay work;
- add a state library;
- add a backend;
- create interfaces/ports for single implementations;
- move every remaining module at once.

Those were good constraints. The plan’s weakness was not over-ambition; it was allowing important acceptance criteria—typed intents, facade removal, full tier enforcement—to remain open while the documents began speaking in terms of “done.”

---

## 3. Implementation history: how the scope evolved

The history matters because the final architecture is not the product of one clean pass.

| Commit | Role |
|---|---|
| `f187e6f` | Replaced the plan with IDs, compile/solve, workspace and tiers |
| `e11cfcb` | Guardrails, ids, migrations, compile step, one solver |
| `e653743` | Hydrant/pool rigs moved onto the one solver |
| `aa69dac` | Nozzle-id assignments and the first `LineView`/`editLine` |
| `c57ef28` | Commands, workspace, storage, canvas split; typed intents still open |
| `4366a7c` | Tank clock removed from the saved lay and undo history |
| `e272bc5` | Typed intents for every edit, facades removed, source/tank/pump/truck/exercise intents, D7/D8 accepted |

The significant scope changes after the original plan were:

- **Parsed-scenario typing** was added, not merely optional ids.
- **Source, tank, pump, truck-profile and NFA exercise edits** became typed intents after the first typed-intent pass.
- **Truck-profile application moved into the model**, with a closed refusal reason.
- **`replaceScenario`/`apply`/`applyTree` were removed** once equipment edits became intents.
- **The canvas pixel question was resolved as raster-only**, not as an exact byte-for-byte match.
- **D7 and D8 were accepted** by the owner, so they are no longer open questions.
- **`QUALITY.md`** was added late as a separate engineering backlog; it is not part of the hydraulic plan. It was stale at review time (148 tests, “47 dirty files”) and was corrected with this review.

This is a legitimate iterative history, but it explains why earlier reviews said the refactor was unfinished: at the time they were accurate. The final commit closed the central gap.

---

## 4. Stable IDs, migrations and parsed types

### Before

- Sections, nozzles and wyes had no ids.
- Exercise assignments named a line by branch-path strings.
- The document effectively accepted only version 1.
- Inserting a hose shifted every positional selection and every path-keyed mapping.

### Solution

The parser:

```ts
export function parseScenario(value: unknown): ParsedScenario {
  const raw = record(value, "scenario");
  const doc = migrate(raw, SCENARIO_VERSION, SCENARIO_MIGRATIONS);
  return withElementIds(parseTree(doc));
}
```

`withElementIds` reserves stored ids, keeps valid ones, and assigns deterministic `h<n>` / `n<n>` / `w<n>` ids to missing or duplicated elements. The document migration chain moved exercise assignments from branch paths to nozzle ids:

```ts
const DOCUMENT_MIGRATIONS = {
  1: (raw) => {
    const scenario = parseScenario(raw.scenario);
    const byPath = new Map(
      terminals(scenario).map(t => [pathKey(t.path), t.nozzle.id!]),
    );
    // { path, role } → { nozzleId, role }
  },
};
```

The current tree also adds a parsed type:

```ts
export type ParsedScenario = Scenario & {
  sections: ParsedSection[];
  nozzle: ParsedNozzle;
  wye?: ParsedWye;
  discharges?: ParsedDischarge[];
};
```

`AppDocument.scenario` uses `ParsedScenario`, so the application boundary knows that parsed documents have ids.

### After

- Old presets, exercises, links and saved copies open and receive stable ids.
- A hose, nozzle or wye keeps its id through edits; a copied element gets a fresh one.
- Exercise assignments survive topology changes that keep the nozzle.
- `withElementIds` is deterministic and idempotent.
- The v1 fixture corpus and the document tests guard migration and id stability.

### Assessment

This is a genuine architectural improvement. The root cause—positional addressability—is solved at the document boundary.

Remaining weaknesses:

1. **The parsed type is not propagated through the core interfaces.** `compile`, `lineTo`, `editLine` and `runIntent` still accept `Scenario`, not `ParsedScenario`. The assertions and optional-id fallbacks remain in those signatures. `parseScenario` guarantees ids at runtime, but the engine/model API does not require that guarantee everywhere.
2. **The v1→v2 migration parses the scenario inside the migration.** The migration contract says to transform raw data and let validation happen afterward; this step calls `parseScenario` before document validation. It is defensible because deterministic ids are needed for mapping, but it couples migration to the parser and can surface a `scenario.*` error while migrating a document.
3. **The stored shape still has optional ids.** That is correct for backward compatibility. The issue is not optionality in the stored type; it is that the parsed type is not carried far enough.

---

## 5. Compile boundary and one solver

### Before

```
page ─┬─ solveScenario ──► toSeriesLine ──► series.ts
      │                    └ pump/tank wrappers rebuild Scenario
      └─ solveScenarioTree ─► parseScenario(input)
                              └ prepare() fabricates Scenario per segment

/hidrante, /piscina ──────► line.ts solveAttackLine
```

The practical consequences were:

- A wye could be solved as a root line.
- The pump loop re-parsed the document.
- The rigs used the oracle as a production solver.
- No single place knew how to compile a scenario into hydraulic laws.

### Solution

`compile` is now the document-shape boundary:

```ts
export function compile(scenario: Scenario, methodId = scenario.methodId): Network {
  // resolve method, joints, automatic adapters, nozzle ratings
  return {
    methodId,
    method,
    source: { pressurePsi, ...(pump && { pump }) },
    root: segment(scenario, 0, null),
  };
}
```

Each segment carries element ids:

```ts
return {
  id,
  sectionIds: s.sections.map(x => x.id!),
  nozzleId: s.nozzle.id!,
  ...(s.wye ? { wyeId: s.wye.id!, wye: { device: s.wye.device } } : {}),
  sections: ...,
  nozzle: ...,
  resistance,
  fittings,
  fixed,
  step,
  children,
};
```

The public solver is a thin facade:

```ts
export function solveScenarioTree(scenario, methodId = scenario.methodId) {
  return solveNetwork(compile(scenario, methodId));
}
```

`solveNetwork` is the one tree solver. `series.ts` and `line.ts` are now test oracles. `pathResult` reports unknown lines explicitly instead of silently shortening a path. `readingsById` maps hoses and nozzles by document id.

### After

- Every production lay, including `/hidrante` and `/piscina`, goes through `compile` → `solveNetwork`.
- `solveScenario` no longer contains a wye branch; there is no root-only shortcut.
- Pump solving no longer re-parses; the migration notes a 2.5–4× speedup.
- Rig outputs are frozen in `tests/fixtures/v1/rigs.json` and reproduced through the one solver.
- `tests/equivalence.test.mjs` compares every field of the one solver against `series.ts` over presets × methods × pressures × heights × variants, with 1e-6 tolerance and more than 1,000 cases.

### Assessment

This is the strongest part of the migration. It removes the wrong-path bug class, preserves the laws, and creates a real seam for future network work.

Residual issues:

- **The target’s “one public entry point” is not literal.** `solveScenario`, `solveScenarioTree`, `solveScenarioTreeWithTank` and `pathResult` remain. They are compatibility/selectors, not duplicate solvers, but the API surface is wider than planned.
- **`Network` is still a segment tree**, not a general node/link network. That is correct for the current roadmap, but should not be mistaken for the final network model.
- **`compile` accepts `Scenario`, not `ParsedScenario`**, so the parsed id invariant is not enforced by the type of the main engine entry point.
- **`readingsById` still lives in `hydraulics/solve.ts`**, not in the planned `model/selectors/`; it is an engine selector relevant to the app, not a hydraulic law.

---

## 6. Lines, selection and commands

### Before

A drawn line was a synthetic `Scenario`; the bridge to the real tree lived in `WeakMap`s. `applyPathEdit` used section counts and a positional hint. Selection used list indices.

### Solution

`src/model/line.ts` introduced:

```ts
export type LineView = {
  path: BranchPath;
  nozzleId: string;
  segments: { path: BranchPath; sectionIds: string[] }[];
  junctions: Junction[];
  line: LineData;
};

export function lineTo(scenario, wanted): LineView;
export function editLine(scenario, view, edited, anchor?): Scenario;
```

`editLine` maps hoses by id:

```ts
const owner = new Map<string, number>();
view.segments.forEach((segment, depth) =>
  segment.sectionIds.forEach(id => owner.set(id, depth)),
);

for (const section of edited.sections) {
  const d = section.id !== undefined && owner.has(section.id)
    ? owner.get(section.id)!
    : fallback;
  if (d < depth) return scenario; // refuse interleaving
  slices[d].push(section);
}
```

Selection now uses ids:

```ts
type Selection =
  | { kind: "section"; id: string }
  | { kind: "joint"; id: string }
  | { kind: "nozzle"; id: string; reachFirst?: boolean }
  | { kind: "pump" };
```

The old `pathView`, `applyPathEdit`, `WeakMap`s, `treeOf`, `drawnPathOf` and positional hint are gone. `pathKey` is JSON-based, so branch ids containing `/` cannot collide.

### After

- The line is a derived value, not a document.
- A hose stays with the segment that owns its id; a new hose joins its anchor’s segment.
- An edit that would empty or interleave segments is refused.
- Tests cover insert, remove, split, merge, length, height, size and nozzle edits at every position of every branched fixture.
- Exercise assignments and line colors key on ids.

### Assessment

This is a large improvement and the core of the direct-manipulation safety story.

But the seam is not perfect:

1. **`lineTo` still takes a branch path, not a nozzle id.** The target described `lineTo(doc, nozzleId)`. `leafPath` silently falls back to another open/first line when a path entry is missing. `pathResult` has a typed unknown-line result; the view path does not expose the same explicit failure.
2. **The innermost edit helpers still use indices.** `edit.insertSection(view.line, at)`, `setSectionHose(..., i, ...)` and `actionIndex` are positional. Typed intents convert ids to indices at the command boundary; this works, but the underlying API remains positional and relies on `anchor` to map new hoses back.
3. **`editLine` returns the original tree when it refuses an edit**, without a reason. The intent layer then reports `edit-refused`, but direct callers cannot distinguish “stale target” from “would empty a segment” from “would interleave.”
4. **`LineData` is still a flattened line value.** It is much safer than a synthetic `Scenario`, but the single-line helper layer still works on a projection; the comment “until they target ids” remains accurate in spirit.

The command/action split is also important: `model/commands/actions.ts` owns applicability and `run`, `lib/format/actions.ts` owns labels, and the action registry is shared by the toolbar, context menu and inspector. That is a real consistency improvement.

---

## 7. Typed intents: the final and most important seam

### Before the final pass

Even after IDs and `LineView` existed, two editing styles coexisted:

- Canvas emitted value callbacks such as `onHoseSize(i, id)` and `onLength(i, m)`.
- Inspector, Settings, PumpPanel, JunctionPanel and DischargesPanel built new `Scenario`/line values themselves.
- Source, tank, pump, truck and exercise edits built whole documents or scenarios and sent them through the page’s generic `apply`/`replaceScenario`.
- Compatibility facades kept the old imports alive.

This was the most dangerous residual issue because **the old pattern was still legitimate**. A future AI or human contributor could copy whichever edit style was nearest, and the ID safety would be bypassed at the next screen.

### Solution

The final implementation introduces `src/model/commands/intents.ts`:

```ts
export type Intent =
  | { kind: "action"; id; target; line; requiredPsi }
  | { kind: "place"; piece; spot; line }
  | { kind: "set-section-length"; line; sectionId; lengthM }
  | { kind: "set-nozzle-open"; line; open }
  | { kind: "set-tank"; capacityGal }
  | { kind: "set-tank-level"; remainingGal }
  | { kind: "refill-tank" }
  | { kind: "set-pump-installed"; installed }
  | { kind: "set-pump-mode"; mode }
  | { kind: "set-water-source"; source }
  | { kind: "set-hydrant"; changes }
  | { kind: "set-pool"; changes }
  | { kind: "apply-apparatus"; apparatus }
  | ...;
```

`runIntent` resolves ids, applies the existing command helpers and returns either a new scenario with the next selection/path or a closed reason. `Workspace.dispatch` is now the only lay/source edit path:

```ts
dispatch(intent: Intent): DispatchResult {
  const outcome = runIntent(this.active.scenario, intent);
  if (!outcome.ok || outcome.scenario === undefined) {
    return { outcome, removed: 0, changed: false };
  }
  const next = withScenario(this.active, withElementIds(outcome.scenario));
  const before = this.active.exercise?.assignments.length ?? 0;
  const after = next.exercise?.assignments.length ?? 0;
  this.replace(next, intentKey(intent));
  return { outcome, removed: Math.max(0, before - after), changed: true };
}
```

The page routes every panel through `runIntent`; the source/tank/pump/truck panels no longer build a `Scenario`, source, tank or apparatus object. Exercise edits have their own runner and workspace method:

```ts
dispatchExercise(intent: ExerciseIntent): ExerciseOutcome {
  const outcome = runExerciseIntent(this.active, intent);
  if (!outcome.ok) return outcome;
  this.replace(outcome.doc, exerciseIntentKey(intent));
  return outcome;
}
```

Apparatus application moved to `src/model/commands/apparatus.ts`:

```ts
export function apparatusProblem(scenario, apparatus): ApparatusReason | null;
export function applyApparatus(scenario, value): ApparatusOutcome;
```

The old thrown Spanish error became a closed reason:

```ts
return { ok: false, reason: "disconnect-removed-outlets-first" };
```

The page’s `apply`, `applyTree`, `changeTank`, `changeExercise` and `addExercise` were deleted, and `Workspace.replaceScenario` was removed. `applyDocument` and `Workspace.load` remain for real document loads.

`intentKey` groups continuous input only:

```ts
export function intentKey(intent: Intent): string {
  switch (intent.kind) {
    case "set-tank":
    case "refill-tank":
    case "set-pump-installed":
    case "set-pump-mode":
    case "set-water-source":
    case "apply-apparatus":
      return "";
    case "set-tank-level":
      return "set-tank-level";
    case "set-hydrant": {
      const fields = Object.keys(intent.changes).sort();
      if (fields.length === 1 && (fields[0] === "layout" || fields[0] === "outlet")) return "";
      return `set-hydrant:${fields.join(",")}`;
    }
    // ...
  }
}
```

### After

- Every screen edit is a typed intent.
- No component declares `onchange: (s: Scenario) => void`.
- `Workspace.dispatch` / `dispatchExercise` own all edits and undo grouping.
- Source and tank operations preserve the old clock behavior: tank/source/apparatus actions pause the clock; tank/apparatus actions reset the run after a successful edit.
- A failed intent shows its Spanish reason.
- A new boundary test rejects whole-`Scenario` callbacks in components.

### Assessment

This resolves the most important remaining architectural risk. The old pattern is no longer legitimate, and the type/command boundary is consistent.

The trade-offs and residual issues are now concentrated in the intent layer itself:

1. **The `Intent` union is large and grows with every feature.** This is not necessarily bad—closed unions are preferable to stringly-typed commands—but it means adding a feature touches a central file. The separate `ExerciseIntent` is a reasonable split because exercise state is document-level but not hydraulic.
2. **`runIntent` still accepts `Scenario`, not `ParsedScenario`.** The parser’s id guarantee is not carried into the command runner’s type. The id assertions and fallback paths remain.
3. **Failure reasons are not sufficiently granular.** A stale section id often becomes `edit-refused` rather than `unknown-target`; a failed `editLine` can mean several different things. The UI shows a useful sentence, but programmatic callers cannot always distinguish the cause.
4. **The page contains intent-kind policy.** Clock pause/reset behavior is keyed on `intent.kind` in `runIntent`. This is view-level sequencing because it needs the current flow, but it couples the composition root to the meaning of each command. A command metadata field or a workspace-level clock policy would make new intents harder to forget.
5. **`set-tank` keeps the pre-migration behaviour.** The migration brief said a capacity change fills the tank; that is right for “Usar tanque” but not for resizing an existing tank, which before the migration kept its water capped at the new capacity (`Math.min(v, design.remainingGal)` in the old `TankPanel`). The first implementation followed the brief and refilled on resize; review caught it and restored the old behaviour, with a test. `set-tank-level` was added beyond the brief because the existing “Agua inicial” field needed it.
6. **Review caught regressions that typecheck and tests did not.** In the first typed-intent pass, before `e272bc5` was committed: shutting the drawn line's gate handed the drawing to another outlet (the page now keeps the drawn path for every intent except `place`); a selection could outlive the element an edit removed (`keepSelection` runs again); every refused intent showed one generic message (reasons now have Spanish text in `lib/format/intents.ts`); and taps shared undo keys, so two quick gate taps merged into one step that changed nothing (only continuous input has a key now). The gate regression was confirmed in a browser before and after the fix. All four passed `pnpm test` and `pnpm typecheck`.
7. **Malformed apparatus profiles still throw a Spanish `Error` from the model parser.** The blocked removal message moved to `format/`, but the parser message remains in the model, which is a small formatting-at-the-edge violation.

---

## 8. Workspace, storage and run state

### Before

The page owned:

- document and baseline
- past/future history and burst grouping
- practice session and guesses
- autosave
- tank clock and last tick
- sheet, selection and view state

The tank clock wrote the document. `workspaceReturn` copied the session across routes.

### Solution

`state/workspace.svelte.ts` owns document, history, session, practice and run state. `state/storage.ts` owns all ten keys:

```ts
export const STORAGE_KEYS = {
  working: { key: "simulador.working.v1", format: "json" },
  library: { key: "simulador.library.v1", format: "json" },
  apparatus: { key: "simulador.apparatus.v1", format: "json" },
  units: { key: "view.units.v1", format: "json" },
  controls: { key: "view.controls", format: "text" },
  compare: { key: "view.compare", format: "text" },
  gauges: { key: "view.gauges", format: "text" },
  hoseScale: { key: "view.hose-scale", format: "text" },
  releasesSeen: { key: "novedades.seen.v1", format: "text" },
  tourSeen: { key: "tour.seen", format: "text" },
} as const;
```

`model/run.ts` turns elapsed time into a pure run-state transition:

```ts
export function advanceRun(run, tank, flowGpm, nowMs): TankRun {
  // integrate flow, never write the document
}
```

### After

- Clock ticks update run state only.
- Undo/redo, reset and refill do not make the timer an editor.
- Reload and shared links start from the document’s starting tank level.
- A corrupt working payload suspends autosave rather than overwriting it.
- The workspace survives route changes; `workspaceReturn` is gone.
- The page no longer owns document/history/session/autosave.

### Assessment

This is a major improvement and D2 is implemented correctly. The document/run separation is now real in the code and browser behavior, not just documented.

Remaining weaknesses:

- **The workspace state machine has no fast automated test.** `model/run.ts` and `storage.ts` are tested, but `Workspace` uses Svelte runes and is verified through browser checks rather than `node --test`.
- **`Workspace` remains a singleton created by `getWorkspace`.** That is appropriate for a single-document client app, but makes isolated tests awkward.
- **`replace` is still a broad document swap**, used by real document loads (`applyDocument`, `load`). That is legitimate, but it means “all edits go through dispatch” is true only for edits, not for composition/loads.
- **Clock sequencing lives in the page**, as noted above.
- **Storage key ownership is centralized, but codecs for library, apparatus and novedades still live in their feature modules.** The key registry is centralized; the plan’s broader “storage owns encoding/version/failure” is only partially true.

---

## 9. Canvas and drawing

### Before

`Canvas.svelte` was 2,460 lines with 37 props; layout, camera, gestures, hit-testing, overlays, actions and editor callbacks were mixed together.

### Solution

The canvas split into:

- `src/lib/canvas/layout.ts` — pure bounds, ticks, hose/fitting geometry, overlays.
- `camera.svelte.ts` — camera, fit, zoom, lock, glide.
- `gestures.svelte.ts` — pan, pinch, tap.
- `CanvasHose.svelte` — shared hose rendering.

`Canvas` now emits intents and no longer imports an edit helper.

### After

`Canvas.svelte` is **2,113 lines** (down from 2,460); the page is **1,053** (down from 1,171). The pixel question was investigated with reduced motion:

- all `data-tour` bounding boxes matched
- all 106 SVG path `d` values matched
- all SVG text attributes matched
- remaining differences were 30/61 subpixel antialiasing pixels, max channel delta 22/255

That is a rasterization difference, not a layout change.

### Assessment

The extraction is real and useful, especially the pure layout module. It is not a complete renderer/view-model split: `Canvas` still owns the SVG, hit-testing, overlays and the composition of controls. The pixel acceptance criterion was technically “identical drawing,” and the evidence supports “no drawing change” rather than byte-identical screenshots; the documentation now says this explicitly. That is an honest resolution, but it is a criterion refinement, not a literal pass of the original wording.

---

## 10. Presentation, content and boot cost

### Before

- Display units were imported as a singleton in logic.
- Spanish nozzle labels lived in the engine catalog.
- Preset/practice order and descriptions were in page code.
- Nozzle art was eager.
- `/boquillas` was part of the production route graph.

### Solution

- Formatters take explicit unit preferences.
- `src/model/content/` owns scenario/practice catalog metadata.
- `src/lib/format/` owns Spanish labels and reason wording.
- Nozzle artwork is loaded on demand.
- `/boquillas` is a Vite development-only page; production returns 404.

### After

- The engine is free of Spanish display labels.
- Content files and catalog entries are validated together.
- The production build excludes the contact sheet.
- Lazy art reduces the initial page chunk; emitted chunks are still precached for offline use.

### Assessment

These are good boundary improvements. The remaining issue is that the move is incomplete: `lib/share.ts`, `lib/readings.ts`, `lib/fire-flow.ts` and model selectors remain where they were. That is not a correctness problem today, but it means the “view tier” is still a mixture of view and domain logic. Treating those as follow-ups when touched is reasonable; moving them solely for symmetry would add little user value.

---

## 11. Tests, boundaries and documentation

### Before

79 tests, none importing `src/lib`, no CI and no migrated fixture corpus.

### Solution/After

Current coverage includes:

- solver equivalence against `series.ts` over >1,000 cases
- frozen rig outputs (144 hydrant cases, 11 pool lifts)
- v1 presets, exercises, links and saved copies
- id determinism and v1→v2 migration
- `lineTo`/`editLine` against every line/edit position
- command blocked reasons and stale targets
- runtime tank integration
- storage keys, corruption and codecs
- content catalog and nozzle labels
- typed intents for lay/source/tank/pump/apparatus/exercise
- tier imports, facade removal, and no whole-`Scenario` component callbacks

`pnpm test`, `pnpm typecheck` and `pnpm build` pass. CI exists.

### Assessment

The numerical and document-level testing is strong. The equivalence and frozen-rig tests are exactly the right kind of guard for a simulator where a wrong number can look plausible.

The remaining test gaps are deliberate or structural:

- The workspace machine and most UI behavior are browser-checked, not unit-tested.
- The boundary test catches imports, facades and the specific `Scenario` callback pattern; it does not prove every state edit uses `dispatch`.
- `QUALITY.md` was stale relative to the code (148 tests, 47 dirty files, a local-only branch); it was corrected with this review.

---

## 12. Plan versus final implementation

| Objective | Status | Assessment |
|---|---|---|
| Stable element ids | Implemented | Runtime invariant and fixture-tested; parsed type added but not propagated into all core signatures |
| Document migration chain | Implemented | v1→v2 exercise assignments; scenario migrations map still empty |
| One compile step | Implemented | Clear engine boundary; `Network` is still a segment tree, not a general graph |
| One production solver | Implemented in path, not literally in public API | All wrappers route through `solveNetwork`; several compatibility entry points remain |
| One line representation | Implemented | `LineView`/`LineData`; no synthetic `Scenario`; inner helpers still positional |
| Typed intent edits | Implemented | All element/source/tank/pump/truck/exercise edits; large union and page-level clock policy |
| Facade removal | Implemented | Four facades plus document/selection/prefs shims removed |
| Full tier enforcement | Implemented | Model/state import and Svelte checks; callback guard added |
| Run state separated | Implemented | Tank clock does not write document or autosave |
| Storage key ownership | Mostly implemented | Central key registry; some codecs remain feature-local |
| Canvas split | Partially implemented | Layout/camera/gestures extracted; Canvas still large |
| Canvas exact pixel parity | Reframed/closed | Geometry and SVG paths identical; only antialiasing differs |
| Model selectors/share | Not implemented | Follow-ups; code still in `lib`/engine |
| Page/canvas size | Partially addressed | Page 1,053; Canvas 2,113; still large |
| General node/link document and solver | Not implemented | Step 7 deliberately deferred until siamese/relay work |
| D7 drawing annotations | Accepted | Owner decision recorded |
| D8 practice guesses | Accepted | Owner decision recorded |

### Deviations introduced during implementation

- **`set-tank-level` was not in the migration brief.** It was necessary because the existing Tank panel has an “Agua inicial” field; losing that edit path would have been a regression.
- **The brief was wrong about resizing a tank.** It said a capacity change fills the tank; the pre-migration behaviour keeps the water, capped at the new capacity. The code follows the old behaviour, not the brief.
- **The intent plan split into `Intent` and `ExerciseIntent`.** Exercise state is document-level but not hydraulic; separation is reasonable, but it means “one intent API” is really two.
- **The final intent work arrived after the main migration commit.** Earlier reviews correctly described typed intents/facades as unfinished; the final commit closed them. The documentation history should be read with that timing in mind.
- **The exact pixel criterion became a raster-only criterion.** The evidence is strong—geometry and SVG paths are identical—but it is not the same as byte-identical screenshots.
- **The solver target remains tree-specific.** The compile boundary makes future graph work easier, but no general solver exists.

---

## 13. Is the architecture sound?

### Yes, at the core

The four load-bearing decisions are correct and now materially real:

1. **Stable IDs** remove the fundamental direct-manipulation ambiguity.
2. **Compile before solve** creates a boundary between the document and hydraulic analysis and eliminates the wye trap.
3. **One production solver** removes the “which solve path?” class of defect and enables strong equivalence testing.
4. **Document/run/state separation** fixes the most dangerous persistence bug.

The implementation also shows restraint. It did not introduce a state library, a backend, premature graph solving, ports for single implementations, or a rewrite of the hydraulic laws. The use of test oracles, fixture corpora, migration chains and a built static app is appropriate to the product.

### No, not at the target’s full ambition

The target architecture is not literally complete:

- `model/selectors/` and `model/share.ts` do not exist.
- The solver still exposes several public wrappers.
- The document remains a tree and the general network solver remains deferred.
- Page and Canvas are still large.
- Parsed IDs are not propagated through all core interfaces.
- Some failure reasons are coarse.

These are not equally important. The missing selector/share moves are largely organizational. Step 7 is explicit deferred scope. The parsed-type propagation and intent/clock-policy coupling are the more meaningful residual technical debts.

---

## 14. Lessons from the migration

1. **Root-cause work pays.** The wye trap disappeared not because every caller was fixed, but because the API that allowed a root-only solve was removed. Stable IDs similarly eliminate a whole class of stale-position bugs rather than patching each consumer.

2. **Compatibility seams need an exit criterion.** The facades were reasonable during the incremental migration, but they survived long enough that the old pattern remained legitimate. Deferring a seam without a scheduled removal makes “temporary” ambiguous.

3. **Acceptance criteria matter more than step labels.** The plan’s step statuses initially said “done except…” while the document read as complete. A migration plan should distinguish “shipped” from “accepted” and should not call a step done while its own acceptance test fails.

4. **Type-level guarantees must reach the boundary that uses them.** `ParsedScenario` is a good idea, but if `compile`, `lineTo` and `runIntent` still accept `Scenario`, the guarantee is partial. A parsed type is most valuable when it is the required argument type of the functions that rely on ids.

5. **Commands should own policy that every caller must remember.** The page-level clock switch is a small example: every new source/tank intent must remember whether to pause/reset. Command metadata or a state-layer policy would make this less fragile.

6. **Typed models do not replace review and browser verification.** The four regressions in §7 item 6 all typechecked and passed the suite; a code review against the old behaviour found them, and a browser check confirmed the visible one. A migration brief can also be wrong (the tank resize): review against the old code, not only against the brief.

7. **A good documentation culture needs maintenance.** `ARCHITECTURE.md` is unusually honest and useful. `QUALITY.md` went stale within days; one stale document can undermine trust in the others. Historical reviews should be clearly marked as historical and not treated as current status (the 2026-11-29 review now points here).

8. **The hydraulic core was the right thing to leave alone.** The migration improved boundaries and state ownership without changing the laws. That is a strong sign the original engine/testing foundation was sound.

---

## 15. Next actions

In priority order. None blocks merging the branch.

| # | Action | Why | Priority |
|---|---|---|---|
| 1 | `compile`, `lineTo`, `editLine` and `runIntent` take `ParsedScenario` | The id guarantee lives in the types, so the `!` assertions and id fallbacks can go | High |
| 2 | Move the clock pause/reset policy from the page's `runIntent` into intent metadata or the workspace | A new source or tank intent cannot forget it | Medium |
| 3 | Split `edit-refused` into specific reasons (stale id, would empty a segment, would interleave); give `editLine` a reason | Callers and messages can tell the causes apart | Medium |
| 4 | Move `parseApparatus`'s Spanish error text into `lib/format/` | Formatting at the edge | Low |
| 5 | Selector and share moves (`model/selectors/`, `model/share.ts`) | Organizational; do them when that code is touched | Low |
| 6 | A `node --test` harness for `Workspace` (dispatch, burst grouping, undo/redo) | Undo grouping is now only tested through `intentKey` | Low |

## 16. Bottom line

The work fixed the five root causes identified in the plan. The repository is materially safer, more testable and easier to extend than the baseline. The wye trap, hidden `WeakMap` identity, parse-inside-solve, timer-written document, scattered storage and coexistence of two editing styles are all addressed.

It is still not a fully realized version of the target architecture. The remaining gaps are mostly deliberate: selectors/share, the general graph solver, and the size of the page/canvas. The less deliberate gaps are the partial propagation of `ParsedScenario`, the coarse failure taxonomy and the page-level clock policy (§15).

The correct conclusion is not “the plan is complete” in an absolute sense. It is: **the core architectural migration is complete and successful; the remaining work is either explicitly deferred, organizational cleanup, or targeted hardening rather than repair of a broken foundation.**

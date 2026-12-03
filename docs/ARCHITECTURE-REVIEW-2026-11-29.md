# Technical review: `b72f8ba` → `4366a7c`

**Date:** 2026-11-29
**Baseline:** `b72f8ba`
**Reviewed HEAD:** `4366a7c` on `architecture-steps-0-2`
**Verification recorded at current HEAD:** 140 tests pass, `pnpm typecheck` passes, `pnpm build` passes. This review did not modify application code.

> **Superseded** by `ARCHITECTURE-REVIEW-2026-12-03.md`, which reviews the finished migration (`e272bc5`).
>
> **Historical note:** after this review, the typed intent API, parsed-scenario types, facade removal, full tier test and the canvas geometry check landed. See `ARCHITECTURE.md` §7 for the current status; this file records the review as written before those changes.

**Short verdict.** The core architecture is materially better and the hydraulic model remains sound. The migration is a successful first pass, not a finished refactor: stable IDs, compile-before-solve, one production solve path and run/document separation are real; typed intents, complete ID-based commands, strict tier enforcement and canvas parity are not.

---

## 1. Baseline: what was actually wrong

The baseline was not a collection of random bugs. It had four structural problems, and most smaller defects followed from them.

### 1.1 Three solve paths and a solver that read the document

```
+page.svelte ─┬─ single line ──► solveScenario ──► toSeriesLine ──► series.ts
              │                    └─ tank/pump wrappers rebuild a Scenario
              └─ wye/discharges ─► solveScenarioTree ──► parseScenario(input)
                                     └─ prepare() fabricates a Scenario per segment

/hidrante, /piscina ─────────────► line.ts solveAttackLine
```

The most dangerous part was `solveScenario` in `b72f8ba:src/hydraulics/scenario.ts:517`:

```ts
export function solveScenario(scenario: Scenario, ...): SeriesResult {
  if (scenario.discharges) return solveScenarioTree(scenario, methodId).root.result;
  // ...
  const line = toSeriesLine(scenario);
  // ...
  const result = solveSeriesLine(...);
}
```

A wye is not `discharges`, so `solveScenario` fell through to the root line and ignored every branch. The architecture document records the measured failure on `bifurcada`: **115.3 gpm from `solveScenario` vs 202.4 gpm from the tree solver**. The page usually chose the tree path when a wye existed, but the public API was a trap for any other caller.

`solveScenarioTree` also parsed inside the solve:

```ts
const scenario = resolveNozzles(parseScenario(input));
// ...
const projected: Scenario = { ...scenario, ...segment, /* fake source */ };
```

That meant the solver boundary was blurred, pump bisection re-validated the document repeatedly, and the engine fabricated `Scenario` objects that were not documents at all.

### 1.2 Parts had no identity

Only branches had IDs. Sections, nozzles and wyes were addressed by list position:

```ts
type Selection =
  | { kind: "section"; index: number }
  | { kind: "joint"; index: number }
  | { kind: "nozzle"; reachFirst?: boolean }
  | { kind: "pump" };
```

The drawn line was a synthetic `Scenario`, and the relationship between that object and the real tree lived in two `WeakMap`s:

```ts
const junctionJoints = new WeakMap<Scenario, Junction[]>();
const drawnFrom = new WeakMap<Scenario, { tree: Scenario; view: PathView }>();

export const treeOf = (line) => drawnFrom.get(line)?.tree ?? line;
```

`applyPathEdit` mapped a flattened edit back using section counts and a positional hint. Any edit that inserted or removed a hose rested on arithmetic rather than identity. Exercise assignments used branch-ID paths, and paths were keyed both with `JSON.stringify` and with `join("/")`; a branch ID containing `/` could collide with a deeper path.

### 1.3 Time-varying state lived in the document

The tank clock wrote the document:

```ts
activeDocument = {
  ...activeDocument,
  scenario: { ...scenario, source: { ...scenario.source, tank: next } },
};
```

Starting the clock also created an undo step. A timer therefore marked the lay edited, triggered autosave, and put run state into the persisted design. This was the clearest violation of “document is the design; run is what is happening now.”

### 1.4 Storage and application state were scattered

Ten browser keys lived in seven modules and the page:

- `library.ts`: `simulador.working.v1`, `simulador.library.v1`
- `apparatus.ts`: `simulador.apparatus.v1`
- `display-units.svelte.ts`: `view.units.v1`
- `prefs.svelte.ts`: `view.controls`
- `+page.svelte`: `view.compare`, `view.gauges`, `view.hose-scale`
- `novedades.ts`: `novedades.seen.v1`
- `Tour.svelte`: `tour.seen`

Failure behaviour differed between modules. The page also owned document, history, session, autosave, tour, sheet, selection, practice and the clock. `Canvas.svelte` was 2,460 lines and took 37 props; the page was 1,171 lines.

### Assessment of the baseline

The hydraulic laws and their tests were good. The defects were at the **document/solver boundary**, the **identity model**, and **state ownership**. That is exactly what the migration targeted.

---

## 2. The chosen architecture

The target is a four-tier dependency rule:

```
engine   src/hydraulics/, src/extinguishment/   pure TypeScript
   ▲
model    src/model/                              engine + model only
   ▲
state    src/state/                              Svelte runes + browser APIs
   ▲
view     src/lib/, src/routes/                   components and composition
```

The load-bearing design decisions are:

1. **Stable element IDs** for every hose, nozzle and wye.
2. **Document → compile → network → one solver**.
3. **A line is derived from IDs**, never a synthetic document.
4. **Document/history/session/run have separate owners**.
5. **Formatting and Spanish labels at the view edge**.

This is the right shape for the product. The app is a direct-manipulation editor over a small steady-state solver, with shareable documents and future topology growth. Stable IDs and a compile boundary are not speculative abstraction; they are the minimum needed to stop positional editing from corrupting results. The plan also avoided over-engineering: no state library, no backend, no general graph before siamese/relay work, and no interface layer for single implementations.

The accepted decisions D1–D5 are reflected in code and docs. D7 and D8 were accepted by the owner on 2026-12-03.

---

## 3. Stable IDs and document migration

### Before

- Sections, nozzles and wyes had no IDs.
- `version` was effectively fixed at 1.
- Exercise assignments named a line by branch-ID path.
- Inserting a part shifted every positional handle downstream.

### Solution

The parser now normalizes and assigns identity:

```ts
export function parseScenario(value: unknown): Scenario {
  const raw = record(value, "scenario");
  if (raw.schema !== SCENARIO_SCHEMA) throw new ScenarioError(...);
  const doc = migrate(raw, SCENARIO_VERSION, SCENARIO_MIGRATIONS);
  return withElementIds(parseTree(doc));
}
```

`withElementIds` reserves stored IDs first, then assigns the lowest free `h<n>` / `n<n>` / `w<n>` to missing or duplicate IDs. It is deterministic and idempotent. IDs never encode a path, so the `/` collision disappears.

The document gained a real migration chain and version 2 for exercises:

```ts
const DOCUMENT_MIGRATIONS = {
  1: (raw) => {
    const scenario = parseScenario(raw.scenario);
    const byPath = new Map(
      terminals(scenario).map(t => [pathKey(t.path), t.nozzle.id!]),
    );
    // assignments: { path, role } → { nozzleId, role }
  },
};
```

A newer version is a distinct `NewerVersionError`, not an invalid document. Bare scenario documents still open by wrapping them as the current document version.

### After

- Old presets, exercises, links and saved copies open and receive stable IDs.
- Every element keeps its ID through edits; copied elements get fresh IDs.
- Exercise assignments follow the nozzle, not the path. Adding a wye after an assigned line no longer drops the assignment.
- The fixture corpus under `tests/fixtures/v1/` is the compatibility guard. Tests cover migration, uniqueness, deterministic IDs and v2 round-trips.

### Assessment

This is a strong implementation of the identity decision. The runtime invariant is sound and well tested.

Two caveats remain:

1. **IDs are optional in the stored TypeScript type.** `ScenarioSection.id?: string` is correct for the stored shape, but there is no separate “parsed scenario with required IDs” type. Consequently the app and engine use non-null assertions:

   ```ts
   sectionIds: s.sections.map(x => x.id!),
   nozzleId: s.nozzle.id!,
   ```

   The parser guarantees these at runtime, but the compiler does not. A `ParsedScenario` type, or a branded ID type, would turn that guarantee into a type-level one and remove a class of future mistakes.

2. **The v1→v2 migration parses the scenario inside the migration.** The migration contract says it operates on raw data and the parser checks the result. Here it calls `parseScenario(raw.scenario)` before document validation. That is defensible because the deterministic IDs are needed for the mapping, and the tests cover it, but it couples the migration to the parser and can report a `scenario.*` path while migrating a document.

The scenario itself remains version 1 with an empty migration map. That is not a failure; there has not yet been a scenario meaning change. D7 (drawing annotations stay in the document) was accepted on 2026-12-03.

---

## 4. Compile boundary and one solver

### Before

- The tree solver parsed its input.
- `prepare()` fabricated `Scenario` projections per segment.
- Pump/tank wrappers were duplicated between `solveScenario` and `solveScenarioTree`.
- The rigs used the series/line oracle as production solvers.
- The wye trap existed because callers could choose the wrong entry point.

### Solution

`src/hydraulics/network.ts` now owns document-shape knowledge:

```ts
export function compile(scenario: Scenario, methodId = scenario.methodId): Network {
  // resolve method, joints, automatic adapters, nozzle ratings
  return {
    methodId,
    method,
    source: { pressurePsi, ...(pump && { pump }), ...(tank && { tank }) },
    root: segment(scenario, 0, null),
  };
}
```

Each `NetworkSegment` carries element IDs and derived hydraulic facts:

```ts
return {
  id,
  sectionIds: s.sections.map(x => x.id!),
  nozzleId: s.nozzle.id!,
  ...(s.wye ? { wyeId: s.wye.id!, wye: { device: s.wye.device } } : {}),
  sections: ...,
  nozzle: { ratedFlowGpm, ratedPressurePsi, open },
  resistance,
  fittings,
  fixed,
  step,
  children,
};
```

The public solver file is now a thin facade over one path:

```ts
export function solveScenarioTree(scenario, methodId = scenario.methodId) {
  return solveNetwork(compile(scenario, methodId));
}

export function solveScenarioTreeWithTank(scenario, tankRemainingGal, methodId) {
  return solveNetwork(compile(scenario, methodId), tankRemainingGal);
}
```

Nothing in `solve.ts` parses, and `solveNetwork` is the only tree solver. A single line is a tree with one leaf. `pathResult` now returns a typed result:

```ts
export type PathResult =
  | { ok: true; result: SeriesResult }
  | { ok: false; reason: "unknown-line"; missingId: string };
```

`readingsById` gives hoses and nozzles readings keyed by document ID, so the UI can stop relying on path offsets for ordinary readings.

### After

- Every production lay, including the hydrant and pool rigs, goes through `compile` → `solveNetwork`.
- `solveScenario(bifurcada)` no longer returns the root-only trap result.
- The pump loop no longer re-parses; the architecture notes report pump lays solving 2.5–4× faster.
- The old rig solvers (`hydraulics/hydrant.ts`, `hydraulics/drafting.ts`) are gone. Their outputs are frozen in `tests/fixtures/v1/rigs.json` and reproduced through the main engine.
- The equivalence test compares every field of the one solver against the `series.ts` oracle over presets × methods × pressures × heights × variants, with a 1e-6 tolerance and more than 1,000 cases.

### Assessment

This is the strongest part of the migration. It removes the wye trap, establishes a real boundary, preserves the laws, and adds unusually strong numerical regression tests.

The remaining deviations are deliberate compatibility layers rather than duplicate solvers:

- The target describes one public entry point, `solve(doc, method, run)`. The implementation still exposes `solveScenario`, `solveScenarioTree`, `solveScenarioTreeWithTank` and `pathResult`. All are thin and all route through `solveNetwork`, so there is one solve path even though the API is not yet singular.
- `Network` is still a **segment tree**, not a general node/link network. Step 7 remains deferred until siamese, relay or multiple-source work is scheduled. Calling it “Network” is reasonable, but it should not be read as the general graph target.
- The non-null ID assertions in `compile` are the type-level gap described above.

The solver change is good architecture, not just a cleanup.

---

## 5. Lines, selection and editing by identity

### Before

The app converted the selected line into a synthetic `Scenario` and stored the relationship in `WeakMap`s. Selecting another line or reconstructing the object could lose the identity bridge. Editing used section counts and a hint:

```ts
export function applyPathEdit(scenario, view, edited, hint?: number) {
  const counts = [...view.counts];
  // ...
  const editedPath = pathView(scenario, ...);
}
```

### Solution

`src/model/line.ts` makes the line a derived value:

```ts
export type LineView = {
  path: BranchPath;
  nozzleId: string;
  segments: { path: BranchPath; sectionIds: string[] }[];
  junctions: Junction[];
  line: LineData;
};

export function lineTo(scenario: Scenario, wanted: readonly string[]): LineView;
export function editLine(scenario, view, edited, anchor?: string): Scenario;
```

`editLine` maps hoses back by ID:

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

It refuses an edit that would empty a segment or interleave segments. `LineView.line` is `LineData`, not a `Scenario`: it contains the line’s values but no schema, version, wye or discharges. Selection is now ID-based:

```ts
export type Selection =
  | { kind: "section"; id: string }
  | { kind: "joint"; id: string }
  | { kind: "nozzle"; id: string; reachFirst?: boolean }
  | { kind: "pump" };
```

### After

- The `WeakMap`s, `pathView`, `applyPathEdit`, `treeOf`, `drawnPathOf` and the positional edit hint are gone.
- `lineTo` + `editLine` are covered against every line of every branched fixture for insert, remove, split, merge, length, height, size and nozzle edits, and for wye movement.
- Line colors and result keys use JSON path keys, so IDs containing `/` are safe.
- Exercise assignments are by nozzle ID and survive topology changes that keep the nozzle.

### Assessment

The core identity problem is solved for selection, results, exercises and line reconstruction. This is a real architectural improvement, not a cosmetic refactor.

But the ID-based command seam is incomplete:

1. **`lineTo` still takes a branch path, not a nozzle ID.** `leafPath` silently falls back to the first open or first line when a path entry is missing. `pathResult` has an explicit “unknown-line” result, but the view layer can still silently draw a different line for a stale path. A stale selection is partly handled by `pathReading`, but not by `lineTo`.

2. **The inner command helpers still use indices.** `edit.insertSection(view.line, at)`, `edit.setSectionHose(scenario, i, ...)`, `actionIndex`, and the flattened `LineData` helpers are positional. IDs stop at `Selection` and `editLine`; then positions resume inside the command layer. The `anchor` is the bridge that makes this safe today, but it is not the target typed intent API.

3. **`editLine` refuses an invalid edit by returning the unchanged tree**, with no reason. The UI normally prevents invalid actions through `blocked`, but a direct caller gets no diagnostic. That is acceptable inside a tested command pipeline; it is weaker as a public command API.

So the line model is correct and much safer, but the edit API is only halfway to “commands target IDs.”

---

## 6. Workspace, storage and run state

### Before

The page owned document, baseline, history, future, practice session, autosave, sheet, selection and the tank clock. `applyDocument` advanced the clock; `toggleClock` created history; the timer wrote the document.

### Solution

`src/state/workspace.svelte.ts` owns the app-lifetime document, history, session, practice state and run state. The page reads derived projections. `src/state/storage.ts` is the only place that touches `localStorage`, and it owns all ten keys:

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

`src/model/run.ts` makes the tank clock a pure state transition:

```ts
export function advanceRun(run, tank, flowGpm, nowMs): TankRun {
  // integrate the current flow; never write the document
}
```

The workspace consumes it:

```ts
dispatch(nextScenario: Scenario, key = ""): number {
  const next = withScenario(this.active, withElementIds(nextScenario));
  // ...
  this.replace(next, key);
  // ...
}

tick(flowGpm, nowMs = performance.now()): void {
  this.runState = advanceRun(
    this.runState,
    this.active.scenario.source.tank,
    external ? null : flowGpm,
    nowMs,
  );
}
```

### After

- The document is the only persisted user work; preferences persist separately.
- Undo/redo, reset, autosave and route return are owned by the workspace.
- The tank clock updates run state only.
- Clock ticks do not dirty the document or create undo entries.
- A reload or shared link starts from the document’s starting tank level.
- Corrupt working storage suspends autosave rather than overwriting the user’s data.
- Browser checks covered depletion, reload, reset, undo/redo of refill, link loading, and route return with history intact.

### Assessment

This is a major improvement in state ownership. The most dangerous cross-cutting behaviour, the timer writing saved work, is fixed, and the ten keys are centralized.

Remaining issues:

- **The typed intent API is still absent.** `dispatch` accepts a whole `Scenario`; the page, `Inspector`, `Settings`, `PumpPanel`, `JunctionPanel` and `DischargesPanel` still call model helpers or compatibility facades; `Canvas` emits value callbacks. The target was `dispatch(intent)`, with one command pipeline.
- **Compatibility facades remain**: `lib/edit.ts`, `lib/actions.ts`, `lib/pieces.ts`, `lib/branch-edit.ts` and `lib/document.ts`. They are mostly thin re-exports, and four of them still carry formatting. They preserve old imports, but they also hide whether callers have actually moved to the model tier.
- **The workspace itself has no fast unit test.** `model/run.ts` and `storage.ts` are tested, and the browser checks are documented, but the history/autosave/session machine is not exercised by `node --test` because it uses Svelte runes.
- **The page still orchestrates edits.** It is smaller, but it still wires actions, selection, practice, clock calls and line edits. This is acceptable for an incremental migration; it is not “the page is now only a composition root.”
- The solver receives the run tank level only at the empty edge (`tankEmpty ? 0 : null`), which matches the current tank model. It is not yet a general `solve(network, run)` input. If hydrostatic head from the tank ever matters, this interface will need to carry the actual level.

---

## 7. Canvas and presentation

### Before

`Canvas.svelte` was 2,460 lines with 37 props. Layout, camera, gestures, hit-testing, overlays and editing callbacks were mixed in the component. `/hidrante` and `/piscina` solved through the line oracle. Nozzle labels lived in the engine catalog, and nozzle art loaded eagerly.

### Solution

The canvas was split into:

- `src/lib/canvas/layout.ts` — pure bounds, ruler ticks, hose and fitting geometry, overlay placement.
- `src/lib/canvas/camera.svelte.ts` — camera position, fit, zoom, lock and glide.
- `src/lib/canvas/gestures.svelte.ts` — pan, pinch, tap handling.
- `src/lib/canvas/CanvasHose.svelte` — shared hose strokes.

`Canvas.svelte` no longer imports `lib/edit.ts`; it emits callbacks and intents to the page. It takes readings by ID instead of reconstructing them from path offsets.

Presentation was moved outward:

- Display units are passed into formatters.
- Preset/exercise ordering and descriptions live in `src/model/content/`.
- Spanish nozzle and action labels live in `src/lib/format/`.
- Nozzle artwork is imported on demand.
- `/boquillas` is a Vite dev-only page; it is absent from the production build and returns 404 under `vite preview`.

### After

`Canvas.svelte` is 2,141 lines (down from 2,460); the page is 1,107 (down from 1,171). Layout math is testable and much easier to reason about. Production screenshots at 390 and 1024 px were compared for `linea-basica`, `bifurcada` and `segunda-descarga`. Four pairs were pixel-identical; the two `bifurcada` pairs differ by **4 and 5 pixels**, and the cause is not yet explained.

### Assessment

The extraction is a genuine improvement, especially the pure layout module. Camera and gestures are better isolated, though their factories still receive many dependencies from the component.

It is not complete:

- The canvas still owns the SVG, hit-testing, overlays and editor callbacks. This is a partial extraction, not a renderer/view-model separation.
- The Step 5 acceptance criterion was “identical drawing at 390 and 1024 px.” That criterion is **not met** because of the unexplained 4/5 px delta. The docs are honest about this; the review should not call the step fully done.
- “Lazy” nozzle art reduces the initial page chunk, but emitted art chunks are still included in the offline precache. That is a good offline trade-off, not a full download reduction.
- `lib/share.ts`, `lib/readings.ts` and `lib/fire-flow.ts` remain outside the planned model locations. `model/selectors/` and `model/share.ts` are not built.

---

## 8. Tests and guardrails

### Before

79 tests, none importing `src/lib`, no CI job, and no characterization corpus for branched edits. The solver’s oracle existed but was not used as a production-vs-oracle equivalence test.

### Solution

Current coverage includes:

- `equivalence.test.mjs`: one solver vs `series.ts` across every single-line preset × method × pressure × height × variants, with per-field comparison.
- `fixtures.test.mjs`: v1 presets, exercises, links and saved copies keep parsing and solving.
- `document.test.mjs`: IDs, duplicates, deterministic assignment, legacy defaults, v1→v2 migration, assignment survival, slash paths.
- `line.test.mjs` / `path-edit.test.mjs`: `lineTo`/`editLine` against every line and edit position.
- `commands.test.mjs`: blocked reasons, stale targets, placement and removal.
- `run.test.mjs`: deterministic tank integration, no document mutation, empty-tank solver edge.
- `storage.test.mjs`: key formats, corruption handling and codecs.
- `content-catalog.test.mjs`: all content files and nozzle labels.
- `boundaries.test.mjs`: engine sibling imports, extinguishment boundary, model no-Svelte/no-alias.
- CI now runs tests, typecheck and build.

### Assessment

The numerical and document-boundary testing is strong and proportionate. The equivalence test is exactly the right kind of guard for “a wrong number that looks right.” Freezing the rig outputs before moving them onto the main engine was also the right compatibility move.

The guardrails are incomplete in three ways:

1. **The tier test is partial.** It does not reject relative upward imports from `src/model/` into `../state/` or `../lib/`, and it has no check for `src/state/` importing upward. The architecture document explicitly records this.
2. **Tests still import compatibility facades.** `tests/document.test.mjs`, `tests/line.test.mjs` and `tests/path-edit.test.mjs` use `src/lib/document.ts`, `src/lib/edit.ts` or `src/lib/branch-edit.ts`. That keeps the facades alive and does not prove the model API is sufficient.
3. **UI parity is manual.** There is no automated screenshot diff, so the 4/5 px difference is only as reliable as the manual comparison. That is consistent with the project’s test budget, but it means the canvas acceptance remains partly a human check.

---

## 9. Plan vs. implementation

| Objective | Evidence | Status | Consequence |
|---|---|---|---|
| Stable element IDs | `withElementIds`, ID keyed selection/results/commands | **Runtime complete** | Old documents open deterministically; IDs drive edits |
| Document migration chain | `migrate`, `NewerVersionError`, document v1→v2 | **Complete for current change** | Old links and future changes have a path |
| Parsed-vs-stored types | IDs still optional in `Scenario` | **Partial** | Parser guarantees IDs, compiler does not |
| Compile boundary | `compile(scenario) → Network` | **Complete** | No document-shape logic in solver |
| One production solver | `solveNetwork`; wrappers all route to it | **Complete in path, not in public API** | No divergent solve path; several compatibility entry points |
| General node/link solver | Step 7 deferred | **Not implemented** | Correct until siamese/relay is scheduled |
| ID-based line derivation | `lineTo`, `LineView`, `editLine` | **Mostly complete** | No WeakMaps or positional tree recovery |
| ID-based commands | Selection by ID, inner commands by index | **Partial** | `anchor` bridge works, typed intent missing |
| Typed intent API | `dispatch(nextScenario)` remains | **Not implemented** | UI still builds whole scenarios |
| Workspace/state ownership | document, history, session, run in workspace | **Complete** | Page no longer owns the clock/document |
| Storage registry | `state/storage.ts`, ten keys | **Complete** | One direct `localStorage` location |
| Formatting at UI edge | `lib/format/`, units passed in | **Mostly complete** | Some formatting remains in `lib/readings.ts` |
| Canvas split | layout, camera, gestures, hose renderer | **Partial** | Canvas is smaller but still a large shell |
| Canvas parity | 4 pairs identical, 2 pairs differ 4/5 px | **Not met** | Step 5 cannot be called fully done |
| Model selectors/share | not built | **Pending** | Low urgency; boundary is still understandable |
| Tier enforcement | boundary test partial | **Partial** | Future upward imports can slip in silently |

---

## 10. Is the architecture sound?

**Yes, as a direction and as a core.** The four structural decisions are correct and are now real in the production path:

1. **Stable IDs** make direct manipulation and branch editing tractable.
2. **Compile before solve** separates the editable document from the solver and removes the wye trap.
3. **One solver** eliminates duplicated pump/tank wrappers and makes the oracles test-only.
4. **Run state separate from the document** fixes the most dangerous persistence bug.

The implementation also shows restraint: no state library, no backend, no premature graph model, no interfaces for adapters with one implementation. The hydraulic laws were left intact, which is exactly right. The docs are honest about the baseline, the target and the remaining work; that is a significant asset.

**But the architecture is not finished at its most important user-facing seam.** The remaining weaknesses are concentrated in the edit boundary:

- IDs are used for selection and results, then converted back to indices inside command helpers.
- The workspace accepts whole scenarios rather than typed intents.
- Compatibility facades remain, so the old import surface is still a legitimate path.
- `ParsedScenario` does not exist, so stable IDs are guaranteed by tests and parser flow rather than by types.
- The tier rule is only partially enforced.
- Canvas parity is not proven.

### Highest risks

1. **Identity leakage through the command layer.** A future edit or new panel can easily use an index or call a flattened helper directly, reintroducing stale-target bugs that the ID work was meant to eliminate.
2. **Type-level guarantees lag runtime guarantees.** Optional IDs and broad `Scenario` shapes mean a future refactor can bypass the parser guarantee without a compile error.
3. **Silent architectural erosion.** Without a full tier test, `model` can start importing `lib` or `state`, and the layers become decorative.
4. **Canvas and page size.** They are smaller but still large enough to keep coordination logic expensive.
5. **Deferred topology work.** Step 7 is correctly deferred; the risk is only if someone mistakes the current tree `Network` for a general network and builds siamese/relay features on it prematurely.

### Recommended order

1. **Finish the typed edit seam.** Introduce `Intent`/`Outcome` and a parsed scenario type with required IDs; make `Workspace.dispatch(intent)` the only edit entry point.
2. **Move callers and tests off the compatibility facades**, then delete them. This is what proves the model API is complete.
3. **Strengthen the boundary test** to reject all upward imports, including relative `model` → `lib/state` and `state` → `lib`.
4. **Resolve or explicitly close the 4/5 px canvas difference** before claiming exact parity.
5. **Leave Step 7 and the general graph solver deferred** until siamese, relay or multiple-source work is actually scheduled.
6. **Move selectors/share only when touched**, not as an isolated cleanup; they are not blocking correctness today.

### Bottom line

This is a successful **first migration of the architecture**, with excellent hydraulic regression coverage and a correct core model. It is not yet a finished architecture: the document/solver core is strong, while the UI command seam and type-level guarantees remain partly legacy. If the next step is the typed intent boundary and facade removal, the architecture will be substantially complete. If work stops here, the app is still materially safer and more maintainable than the baseline, with the remaining risk concentrated in edit plumbing rather than hydraulic correctness.

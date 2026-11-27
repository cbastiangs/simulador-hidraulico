# Architecture: current state, target and migration

> **Revision, 2026-11-27.** Replaces the target and migration of the
> 2026-11-26 review. That review's findings are kept in §4.3, each with a
> verdict and the root cause it traces back to. Pass 1 of that review is in
> git (`5e76281`). Its second pass was never committed; its findings (N1–N6)
> are folded into §4.3.
>
> **Final plan, 2026-11-27.** Decisions D1–D5 accepted by the owner (§8).
> A second independent audit (opencode session `ses_de58cf8dcffeKD24aKdLJRhPFO`,
> same day) was compared against this one; its verified findings are folded
> in (§4.1 R3, R5; §4.4; §5).
>
> This document is the architectural direction. It changes no code. Line
> numbers drift; function and file names are the durable references.

**Contents**

1. [Read this first](#1-read-this-first)
2. [What kind of software this is](#2-what-kind-of-software-this-is)
3. [Current architecture](#3-current-architecture)
4. [Findings](#4-findings)
5. [Target architecture](#5-target-architecture)
6. [Where a change lands](#6-where-a-change-lands)
7. [Migration plan](#7-migration-plan)
8. [Decisions](#8-decisions)
9. [Method and limits](#9-method-and-limits)
10. [Appendices](#10-appendices)

---

## 1. Read this first

**The diagnosis.** The hydraulic laws and their tests are sound. The trouble
starts where the document meets the solver, and it then spreads into the app:

1. **The parts of a lay have no identity.** Hoses, couplings, fittings and
   nozzles are found by their position in a list. Only branches have ids.
2. **One `Scenario` type plays four roles.** It is the document, the root
   segment, the pump manifold and a single line, so it allows combinations
   that mean nothing.
3. **The solver reads the document directly.** With no compile step between
   them, the engine itself fabricates `Scenario`s, re-parses inside the solve,
   and the app has three solve paths.
4. **Time-varying state has no home.** The draining tank is written into the
   saved document by a timer.
5. **The document has no migration chain.** The parser rejects any version
   but 1, so the first change of meaning would break every link already sent.

The big page, the canvas that does everything, the `WeakMap` bridge, the
path-key collisions and the untested edit mapping are symptoms of these five.

**The direction.** A migration chain for the document. Stable element ids.
A compile step from document to solver network. One solver. Run state kept
apart from the design. Then a workspace store, and the page and canvas
shrink along the new seams. Modules are grouped in tiers by what they need in
order to run (§5.1), with no interface layers for adapters that have one
implementation.

**If you only do three things**

1. Give every part of a lay a stable id, and key selection, results,
   commands and exercise assignments on it.
2. Compile the document into a network and solve it with one solver. The
   other solvers stay only as test oracles.
3. Move the document, history, session and run state out of `+page.svelte`
   into one workspace store.

**What not to do.** Do not rewrite the laws. Do not add a state library, a
backend, packages, event sourcing, interface layers for adapters that have
one implementation, a feature-flag manifest or file-size budgets. Do not
replace SvelteKit, Svelte or SVG. Do not move to a general graph document
before siamese or relay work is scheduled (§5.3).

---

## 2. What kind of software this is

This is a **steady-state network solver behind a direct-manipulation
editor**, used to teach. The requirements that shape the architecture:

| Requirement | Consequence |
| --- | --- |
| Correct, explainable numbers. The pressure-budget terms *are* the product. | One path from document to numbers, tested against tables and oracles. A wrong number that looks right is the worst failure. |
| A portable, versioned document (links and files leave the app) | Parse at the boundary. Additive evolution. A migration for every change of meaning. |
| Hands-on editing on a phone (select, drag, place) | The editor needs stable handles on parts. Commands target parts, not positions. |
| Topology grows (`ROADMAP.md` §7.4b, §7.7, §8) | Siamese, relay, standpipe via FDC with two engines, ladder pipe: the solver must not be welded to the tree shape of the document. |
| Static files, offline, one user, one document | No server and no state library. Storage is one browser module. |
| Maintained by the owner with AI help | Few seams, each named; the rules are enforced by tests. |

Engineers who build tools like this (EPANET, process simulators, circuit
editors) converge on four things: **stable ids for every part**, **a
compile step** from the editable document to a solver network, **one
solver** plus oracles that check it, and **the design kept apart from the
running state**. This codebase has none of the four yet. It does have
something many lack: a carefully tested core of laws.

---

## 3. Current architecture

### 3.1 At a glance

```
routes/+page.svelte (1,171 lines, 47 $state, 33 $derived, 9 $effect)
   presets · document · history · autosave · share · tour · tank clock
   selection · sheet · practice · compare · layout · solve ×(1–4) · others
routes/hidrante, routes/piscina      own state; solve through line.ts
lib/components (41 files)            Canvas.svelte 2,460 lines, 37 props
lib/*.ts                             edit · branch-edit · actions · pieces
                                     readings · document · share · library …
hydraulics/ (20 files)               laws · catalog · scenario (types, parse,
                                     joints, nozzle, facade) · series · tree
                                     pump · supply · tank · pool · reach …
extinguishment/ (3 files)            NFA laws
data/                                presets · exercises · apparatus · catalog
```

### 3.2 How a solve happens today

```
Scenario ──┬─ no wye/discharges ─► solveScenario ─► series.ts (bisection on Q)
           │                         └ pump/tank: rebuild Scenario, recurse
           └─ wye/discharges ─────► solveScenarioTree ─► parseScenario (again)
                                     └ prepare(): fabricate a Scenario per segment
                                     └ pump/tank: rebuild Scenario, recurse
/hidrante, /piscina ──────────────► line.ts solveAttackLine (the oracle)
```

The page then derives the drawn line with `branch.pathView`, a synthetic
`Scenario` remembered in two `WeakMap`s. It derives every other line the
same way, and maps edits back with `applyPathEdit`, using section counts
and a positional hint.

### 3.3 State ownership today

| Kind | Examples | Owner | Persisted |
| --- | --- | --- | --- |
| Document | `scenario`, `exercise` | `activeDocument` in page | `simulador.working.v1` |
| Baseline | `base`, `presetId` | page | no |
| History | `past`, `future`, `burst` | page | no |
| Practice session | reveal key, epoch, discharge baseline (page); guesses, exploring (`FireFlowPractice`) | split | no |
| Run | tank clock, last tick | page, **writing the document** | via the document |
| View | selection, selected path, sheet, dialogs, camera | page + Canvas | no |
| Preferences | units, control style, gauges, true scale, compare | 2 singletons + page | 5 keys |
| Derived | `network`, `result`, `others`, `budgetLines`, layout | page + Canvas | no |
| Hidden identity | path ↔ tree, junction lists | `WeakMap`s in `branch-edit.ts` | no |
| Cross-route | document/session snapshot | module-level `workspaceReturn` | no |

### 3.4 Browser storage today

Ten keys in seven modules: `simulador.working.v1` and `simulador.library.v1`
(`library.ts`), `simulador.apparatus.v1` (`apparatus.ts`), `view.units.v1`
(`display-units.svelte.ts`), `view.controls` (`prefs.svelte.ts`),
`view.compare`, `view.gauges` and `view.hose-scale` (`+page.svelte`),
`novedades.seen.v1` (`novedades.ts`), and `tour.seen` (`Tour.svelte`).
Versioning and failure handling differ between modules.

### 3.5 Measurements (2026-11-27, HEAD `b72f8ba`)

| Measure | Value |
| --- | --- |
| Source (`src/`, `.ts` + `.svelte`) | ~18,000 lines |
| Tests | 79 passing; none import `src/lib` |
| Solve time per call, presets | 0.008–0.05 ms without a pump; 0.6–1.3 ms with a pump |
| `solveScenario` vs `solveScenarioTree` on single lines | 480 cases (every single-line preset and exercise × every method × 6 pressures × 4 heights): **0 disagreements** in state, flow or nozzle pressure (tolerance 0.5) |
| Workspace client chunk | ~400 KB (nozzle art loads with it) |

---

## 4. Findings

Classified as **root causes** (domain representation), **technology**,
**implementation** and **incidental debt**.

### 4.1 Root causes

**R1 · Parts are addressed by position.**
`Selection` is `{ kind: "section", index }`. Results come back as
`sectionIndex` and `joint` numbers, which `pathResult` re-offsets along each
path. `applyPathEdit` needs a hint index and section counts per segment to
put an edit back in the right place. `keepSelection` checks indexes against
current lengths. Exercise assignments refer to a nozzle by its branch-id
path, and those paths are keyed in two ways: `JSON.stringify` in
`document.ts`, and `join("/")` in about ten other places, which can collide
when an id contains `/`. Insert a hose and every handle after it shifts;
each consumer repairs that with its own arithmetic.

**R2 · The `Scenario` type allows states that make no sense.**
- The root carries `sections`, `nozzle`, an optional `wye` and optional
  `discharges`. "Root sections must be empty with discharges" is enforced
  only by the parser.
- A segment with a wye still carries a nozzle that is never used.
- `source.pressurePsi` means a fixed pressure, or the governor's requested
  pressure when a pump is present.
- `hydrant`, `pool` and `tank` are mutually exclusive only by parser checks.

Because the helpers (`joints`, `fittingsOf`, `missingAdapters`) take a whole
`Scenario`, anyone who wants per-segment facts has to **fabricate a
`Scenario`**. The engine does this itself (`tree.ts` `prepare()` builds a
`projected` scenario; the pump and tank wrappers rebuild the source); the
app's `pathView` copies the pattern. A projection that type-checks as a
`Scenario` can be solved as if it were the whole lay. `DiameterComparison`
does exactly that with the drawn line. Today it is safe only because the page
shows it on single lines (`!network`): a guard far from the code it protects.

**R3 · The solver reads the document directly; there are three solve paths.**
- `solveScenarioTree` calls `parseScenario` inside the solve. With a pump,
  it re-validates the document on every iteration of the pump's bisection.
- The pump and tank wrappers are written twice (`solveScenario` and
  `solveScenarioTree`).
- `/hidrante` and `/piscina` solve through `line.ts` `solveAttackLine`: the
  closed-form oracle used as a production solver.
- **`solveScenario` gives a wrong number on a wye lay.** It hands only
  `discharges` to the tree solver and ignores `wye`: on `bifurcada.json` it
  returns 115.3 gpm, the tree total is 202.4 gpm. The page avoids it by
  choosing `solveScenarioTree` itself; any other caller would not.
- `pathResult` silently stops at an unknown branch id instead of reporting
  that the line does not exist.

The 480-case check (§3.5) found no disagreement between the two scenario
solvers, so this is a maintenance and extension risk, not a current bug.
Nothing keeps them in agreement, and every new element law or source would
have to be added in two or three places.

**R4 · Run state has no model.**
The tank's remaining volume is the integral of flow over time, and the flow
changes with every edit. `advanceClock` assigns `activeDocument` every
500 ms. `applyDocument` carries the drained tank into the next edit,
autosave fires on ticks, and `edited` becomes true just from running the
clock. Undo, reset, autosave and share links all depend on tick timing. Any
future time-varying behaviour (pump speed changes, relay start-up) would hit
the same gap.

**R5 · The document has no migration chain.**
`parseDocument` and `parseScenario` reject any version but 1. `ROADMAP.md` §4
and `PATTERNS.md` §3.1 promise "a change of meaning bumps `version` and adds
one migration", but no migration code exists. Links, pasted text, exported
files and saved copies are long-lived. The plan needs at least one change of
meaning (exercise assignments move from branch paths to nozzle ids, §5.2), and
the graph document later (§5.3). Without a chain and a corpus of old
documents to test it against, each such change breaks shared work.

### 4.2 Technology

| Choice | Verdict |
| --- | --- |
| TypeScript, `node --test` | **Keep.** The solve is sub-millisecond; WASM or a worker buys nothing (§3.5). |
| Svelte 5 runes | **Keep.** Fine-grained updates suit gauges and drags; runes are enough for one document. |
| SvelteKit + `adapter-static`, `ssr = false` | **Keep.** A little more than five client-only routes need, but cheap, and it provides the service worker and paths. |
| SVG drawing | **Keep.** Right for a few hundred parts that must be accessible and sharp. Canvas2D or WebGL would buy nothing. |
| No state library, no backend | **Keep.** |

### 4.3 The 2026-11-26 review's findings, re-assessed

| Finding | Verdict | Root cause |
| --- | --- | --- |
| F1 The page is the application layer | Confirmed; a symptom | R1, R4 + no store |
| F2 State kinds are mixed | Confirmed | R4 + no store |
| F3 Two lay representations joined by `WeakMap`s | Confirmed; the proposed fix (`LinePath` + `LineView`) is **replaced** by ids, which remove the positional arithmetic as well as the bridge | R1, R2 |
| F4 Display units inside logic | Confirmed; incidental | — |
| F5 Storage scattered | Confirmed; incidental. One module with a key registry is enough; no port interface | — |
| F6 The canvas is five components in one | Confirmed; much of its size is index mapping and junction lookups | R1 |
| F7 `scenario.ts` overloaded, engine cycle | Confirmed and **promoted**: it is the compile-step gap. Do it early, not last | R2, R3 |
| F8 Content scattered | Confirmed; incidental | — |
| F9 Rigs use a module-level session snapshot | Confirmed. The fault is copying a snapshot out and restoring it, not module scope: in a client-only app a module-level rune store is the right owner | — |
| F10 Glue untested, no typed errors | Confirmed. Ids make most of the glue disappear rather than need tests | R1 |
| F11 Presentation oversized | Confirmed; incidental | — |
| N1 Tank clock writes the document | Confirmed; generalized to R4 | R4 |
| N2 Path keys can collide | Confirmed; disappears with ids | R1 |
| N3 Practice session split between page and dialog | Confirmed; goes into the workspace session | — |
| N4 "Apply required pressure" silently blocked on a branched lay | Confirmed; the command returns a reason | — |
| N5 `/boquillas` ships | Confirmed; incidental | — |
| N6 Hidden per-line work in derived state | Confirmed (not a measured cost) | R1, R2 |
| Four layers, ports, repositories, slices manifest, fifth outcome, file budgets | **Not adopted.** Ceremony for one-implementation adapters; §5.1 keeps the arrow with three tiers | — |

### 4.4 Incidental debt

Ten storage keys; display units imported by `actions.ts`, `readings.ts`,
`lessons.ts`, `exercise-lessons.ts`; content order and descriptions split
between the page, the picker and lesson files; `/boquillas` is built into
production; nozzle art loads with the main bundle; the engine's `catalog.ts`
holds Spanish labels. Each is real, low-risk and fixable whenever convenient.

**Drawing annotations in the document.** `runM`, `lengthFree`,
`floorHeightM`, `pattern` and `aimDeg` are stored in the `Scenario`, while
`ROADMAP.md` §4 says layout is stored separately and the `scenario.ts` header
says "No layout". The code is right and the prose is stale: these are
per-element drawing annotations that travel with the lay (D7, §8). `compile`
ignores them, and a test proves they never change a number.

---

## 5. Target architecture

### 5.1 Tiers and the one rule

Tiers are sorted by **what a module needs in order to run**:

```
engine      src/hydraulics/, src/extinguishment/   pure TS; imports only itself
   ▲
model       src/model/                              pure TS; imports engine + model
   ▲                                                runs under node --test
state       src/state/                              Svelte runes, browser APIs
   ▲
view        src/lib/ (components, canvas, geometry, art, format), src/routes/
```

- **A lower tier never imports a higher one.** `tests/boundaries.test.mjs`
  enforces it.
- `engine` and `model` import no Svelte file, no `.svelte.ts`, no DOM and no
  `localStorage`. Everything in them is testable with `node --test`.
- `engine` and `model` use **relative imports with the `.ts` extension**, as
  the engine already does. Plain Node cannot resolve the `$lib` and
  `$hydraulics` aliases (41 such imports in `src/lib/*.ts` today), so a module
  that keeps them cannot be tested.
- `state` is the only tier that holds `$state` shared across components, and
  the only one that touches `localStorage`.
- `view` renders, formats and emits intents. It never solves and never edits
  the document directly; read-only engine helpers for drawing are fine.
- `src/lib/` becomes the view tier. Modules that are not view code (`edit`,
  `branch-edit`, `actions` logic, `document`, `fire-flow`, `share`, `library`,
  `apparatus`) leave it as they are touched.

No interface layer stands between `state` and the browser. A module that
needs storage takes a `Storage`-shaped argument, so a test can pass a
`Map`-backed object.

### 5.2 Element ids (decided 2026-11-27, §8)

Every part of a lay has a stable id, unique in the document: each hose
section, nozzle, wye and discharge (branches already have one). A joint
needs no id of its own: it is "the pump outlet of discharge *d*" or "the
downstream coupling of hose *h*", and its fittings belong to it.

- **Migration chain first.** `parseDocument(raw)` runs `migrate(raw)` up to
  the current version, then validates. A version newer than the app knows is
  its own outcome ("made by a newer version"), not "invalid". A corpus of
  documents from every version (presets, exercises, and real links and
  saved copies) is kept in `tests/fixtures/` and must keep opening.
- **Additive.** `id` is optional in the stored document. When absent, the
  parser assigns ids deterministically from position, so an old link opens
  to the same ids every time. From then on, the ids are saved with the
  document.
- **Unique and stable.** `withElementIds` (engine) reserves every stored id
  at its first occurrence, then gives the lowest free `h<n>`/`n<n>`/`w<n>`
  to elements without one and to later repeats. The parser runs it, and so
  does the page's edit funnel (`apply`). Edits that create a part create it
  without an id; an edit that moves a part keeps its id (the live nozzle
  moves to a new wye's first outlet with its id, and back on `removeWye`).
  Ids never encode a path, so the `/` collision cannot happen. Duplicate
  nozzle ids become invalid once assignments refer to them (version 2).
- **Everything keys on ids.** Selection (`{ kind: "hose", id }`), results,
  commands, exercise assignments (the nozzle's id), line colours, `{#each}`
  keys and budget rows.
- **A line is derived.** `lineTo(doc, nozzleId)` returns the ids from the
  source to that nozzle. It is a read-only list, never a `Scenario`. An
  unknown id is an explicit "no such line", never a silently shorter line.
- **Exercise assignments refer to the nozzle id.** That is a change of
  meaning, so it is the first use of the migration chain: document version 2,
  with v1 paths mapped to nozzle ids.
- **Defaults are resolved by the parser.** A parsed document has one
  interpretation (`design`, `device`, `autoFittings`, `floorHeightM` filled
  in); the stored form may still omit them.

### 5.3 Document → network → solution

```
AppDocument ──parse/migrate──► Scenario (with ids)
                                   │ compile(scenario, method)
                                   ▼
                               Network   nodes: source, couplings, wye inlets, nozzle
                                         links: hose, fitting, wye, nozzle
                                         each link: element law + document id
                                   │ solve(network, run)
                                   ▼
                               Solution  flow per link, pressure per node,
                                         budget terms, issues: all keyed by id
```

- `compile` is the only place that knows the document's shape. It derives
  automatic adapters, resolves nozzle ratings, applies the method's
  allowances and checks that the topology is supported. It ignores drawing
  annotations. It runs once per document revision and method, on an
  already-parsed document: nothing in the solve parses.
- **One public entry point**, `solve(doc, method, run)`, replaces
  `solveScenario`, `solveScenarioTree` and `pathResult`. The wye trap (§4.1
  R3) disappears because there is no second entry point to pick wrongly.
- **The engine holds laws and reference data only.** Spanish labels leave
  `catalog.ts` for `lib/format/`. The rigs' fixed hose, pump and nozzle become
  two content scenarios (D3), so `drafting.ts` and the rig part of
  `hydrant.ts` disappear from the engine.
- **One solver.** Today's tree solver (nested bisection with safeguarded
  Newton) reads the `Network`. A single line is a tree with one leaf. The
  pump and tank wrappers exist once. `series.ts` and `line.ts` become test
  oracles only. `/hidrante` and `/piscina` move to this path (§8, D3); their
  numbers already reproduce through `solveScenario` (§9).
- **The document stays a tree for now.** When siamese, relay or several
  sources are scheduled (`ROADMAP.md` §7.4b level 4, §7.7), the document gets
  a node/link form (version 2 + migration), `compile` produces a network with
  loops or several sources, and a general solver (GGA) joins the tree solver.
  The compile step keeps that change in the engine; the app is untouched.
- **Type the document so illegal states cannot be written.** A source is a
  union (`fixed` | `pump` + supply). A segment ends in a nozzle *or* a wye,
  never both. The root is a manifold of discharges, and a single line is one
  discharge. The parser keeps accepting v1 shapes and normalizes them.

### 5.4 Commands and selectors

```ts
type Intent =
  | { kind: "insert-hose"; after: ElementId; size: HoseSizeId }
  | { kind: "set-length"; hose: ElementId; lengthM: number }
  | { kind: "toggle-fitting"; joint: JointRef; fitting: FittingKind }
  | … ;

type Outcome =
  | { doc: AppDocument; select?: ElementRef }
  | { blocked: Reason };          // closed union, no Spanish

function run(doc: AppDocument, intent: Intent): Outcome;
```

- Commands live in `model/commands/`. They target ids, clamp to what the
  parser accepts, and prune exercise assignments whose nozzle disappeared.
- Selectors live in `model/selectors/`: `lineTo`, line readings from a
  `Solution`, budget rows, exercise readings, pump limits. Values only.
- `view/format` turns values and `Reason`s into Spanish text with the unit
  preference passed in; there is no singleton import in logic.
- `actions.ts` splits into the command registry (model: applicability,
  `blocked`, `run`) and labels and grouping (view).

### 5.5 State holders

One workspace store and one preferences store, module-level runes, living
for the app's lifetime (client-only, `ssr = false`).

| Holder | Lives in | Contents | Persisted |
| --- | --- | --- | --- |
| **Document** | `state/workspace` | `AppDocument`, revision | yes, debounced autosave |
| **History** | `state/workspace` | document mementos + the session context of a scenario switch | no |
| **Session** | `state/workspace` | baseline, preset id, practice (reveal, baseline, guesses, exploring), load/save status | no |
| **Run** | `state/workspace` | tank drained so far, clock running, last tick | no (§8, D2: a reload or link starts from the document's starting level) |
| **Preferences** | `state/prefs` | units, control style, gauges, true scale, compare method, seen flags | yes, through `state/storage` |
| **View** | components | selection (an id), sheet, dialogs, camera, gesture state | no |
| **Derived** | `$derived` | network, solution, line, readings, layout | never |

- The workspace exposes `dispatch(intent)`, `undo`, `redo`, `load(doc,
  origin)`, `tick(dt)`. Edits go nowhere else.
- `solve(network, run)` reads the run state as an input. The document keeps
  the tank's capacity and starting level; the draining never writes it.
- Because the store outlives routes, `workspaceReturn` disappears. Visiting
  `/hidrante` and coming back finds the same workspace.
- `state/storage.ts` holds the key registry, JSON encoding, version per key,
  migrations, and typed failures that are shown, never swallowed.

### 5.6 View

- **The page** wires the workspace, preferences and components. It holds
  layout measurements and nothing else.
- **The canvas** splits into a pure layout model (lines from ids + solution
  → positions and overlay boxes, in `lib/geometry/`), a camera module, a
  gesture state machine, and small renderers. It emits intents; it does not
  import `edit`.
- **Content** (presets, exercises, order, descriptions, lessons) is one
  catalog in `model/content`, validated once, iterated by the tests.

### 5.7 Errors

Four outcomes stay distinct: **invalid document** (parser), **blocked
action** (command `Reason`), **unavailable solve** (solution issue at the
element), **platform failure** (storage, clipboard, download: one visible
message with a recovery action). Thrown errors are for programmer bugs only.

### 5.8 Tests

Keep the budget: tests catch wrong numbers that look right. Add only:

| Test | Proves |
| --- | --- |
| Solver equivalence | The one solver matches `series.ts` and `line.ts` on every single-line preset × method × pressure × height, and matches the rig comparison of §9 |
| Old documents | Every fixture of every version migrates, parses and solves; a newer version is reported as such |
| Annotations | Changing `runM`, `lengthFree`, `floorHeightM`, `pattern` or `aimDeg` never changes the solution |
| Every preset and exercise | Parses, round-trips, compiles, solves; ids are stable across parses |
| Id migration | A v1 document without ids gets the same ids every time; assignments map to the same nozzles |
| Commands | Each intent on a single line, a wye, nested wyes and discharges; blocked reasons; assignment pruning |
| Storage and share codecs | Round trips, corrupt input, migrations |
| Boundaries | The tier rule in §5.1 |

---

## 6. Where a change lands

| Change | Today | Target |
| --- | --- | --- |
| A new element law (PRV, automatic nozzle) | `series.ts` + `tree.ts` (+ `line.ts` for rigs) | `MODEL.md`, then one link type in `compile` + the solver |
| Siamese or relay | Not expressible | Document v2 (node/link) + `compile` + general solver; app unchanged |
| A new piece on the palette | `pieces` + `edit` + `branch-edit` + `actions` + Canvas + Inspector | One intent + one renderer + labels |
| A new reading | Page derived + Canvas + `readings` | One selector + one format function |
| A new saved field | `Scenario` type + parser + edit helper + UI | Schema (optional field) + command + view |
| A preference | Page `localStorage` + `$state` | `state/prefs` key |
| A practice | `data/` + page order + picker + lesson map | `data/` + one catalog entry |
| A time-varying behaviour | Timer writing the document | Run state + `advance` in `model/run` |

---

## 7. Migration plan

Each step ships on its own, keeps links and saved work opening, and changes
no hydraulic number. Verify with `pnpm test`, `pnpm typecheck`, `pnpm build`,
and 390/1024 px screenshots when the screen changes.

**Step 0 · Guardrails (≈1–2 days, low risk).**
Add the solver-equivalence and rig tests (§5.8). Include `data/exercises` in
the preset test. Add characterization tests of `applyPathEdit` on every
branched preset (add/remove a hose at each segment, move a wye). Freeze a v1
fixture corpus (presets, exercises, a few real links and saved copies). Make
the public `solveScenario` route a wye to the tree solver, so the trap closes
now. Extend the boundary test: `src/model/`
imports no Svelte file and no alias. Add a CI job running `pnpm test`,
`pnpm typecheck` and `pnpm build`.
*Acceptance:* 79 + new tests pass; `solveScenario(bifurcada)` equals the tree
total. (Link and paste input were already capped by `share.ts`
`MAX_FRAGMENT_CHARS`, `MAX_TEXT_CHARS` and `MAX_DOCUMENT_BYTES`; both audits
missed it. `tests/fixtures.test.mjs` now proves the caps.)

*Status 2026-11-27: done.* Fixture corpus in `tests/fixtures/v1/`
(presets, exercises, links, saved copies); test alias hook
`tests/alias-hooks.mjs`; CI in `.github/workflows/ci.yml`.

**Step 1 · Migration chain and element ids (≈3–4 days, medium).**
`migrate(raw)` before validation, with the "newer version" outcome. Optional
`id` on sections, nozzles and wyes; deterministic assignment in the parser;
defaults resolved at parse. `Selection`, line colours, `BudgetBar` and
`{#each}` keys use ids. One `pathKey` until step 3 removes paths.
*Acceptance:* the fixture corpus opens unchanged; every preset and exercise
gets the same ids on every parse.

*Status 2026-11-27: done.* `migrate()`, `Migration` and `NewerVersionError`
in `scenario.ts`, with empty `SCENARIO_MIGRATIONS` and
`DOCUMENT_MIGRATIONS`; `share.ts` asks the person to update the page for a
newer version. `id` on sections, nozzles and wyes via `withElementIds`;
defaults (`design`, `device`, `autoFittings`, `floorHeightM`) filled by the
parser and required in the type; `Selection` names ids (`selection.ts`);
every line key is `pathKey`; `{#each}` keys use ids. Tests in
`tests/document.test.mjs`, including a branch id containing `/`.

**Step 2 · Compile step and one solver (≈4–6 days, high).**
`compile()` → `Network`; the tree solver reads it; results keyed by id;
parsing taken out of the solve; one pump/tank wrapper; `solveScenario` and
`pathResult` become thin selectors over the solution. The rigs move to it
(D3), and their comparison (§9) becomes a test.
*Acceptance:* the step-0 tests are unchanged; no preset number moves.

*Status 2026-11-27: done.*

- `src/hydraulics/network.ts`: `compile(scenario, method)` → `Network`, with
  segment-level joints (`jointsOf`, `fittingsAt` in `scenario.ts`); no
  fabricated `Scenario`, no parsing. Each segment carries its element ids.
- `src/hydraulics/tree.ts`: `solveNetwork` is the one solver, with one
  pump/tank wrapper. It now also gives a single line's step-gap `unsatisfied`
  and a missing adapter's static readings up to the break, as `series.ts`
  did; on a branched lay a missing adapter now shows those readings too,
  where it used to blank the whole outlet. `TreeSegmentResult` carries
  `sectionIds`, `nozzleId` and `wyeId`.
- `src/hydraulics/solve.ts`: the public `solveScenario`, `solveScenarioTree`,
  `pathResult` and `readingsById`. `scenario.ts` no longer imports the
  solver: the `scenario ↔ tree` cycle is gone.
- Tests: `tests/equivalence.test.mjs` compares every field of the one
  solver with the `series.ts` oracle over every single-line preset × method
  × pressure × height × {plain, closed, manual, high point}, plus the step
  gap; each carried-over behaviour was checked to fail the test when
  removed. Tests that handed the solver unparsed literals now parse them.
- Measured: pump lays solve 2.5–4× faster (re-parsing left the pump loop);
  `waterous-cx` 1.29 → 0.49 ms.

Completed after the baseline:

1. **Rigs onto the one solver (D3).** `/hidrante` and `/piscina` build a
   parsed rig scenario and call `solveScenario`; the supply breakdown is read
   with `supplyAtFlow` / `poolIntakePsi` at the solved flow. The fixed hose,
   nozzle and CX setting live in `src/lib/rigs.ts`; `solveHydrantSupply`,
   `solvePoolDraft`, `hydraulics/hydrant.ts` and `hydraulics/drafting.ts` are
   gone. Their pre-compile outputs are frozen in `tests/fixtures/v1/rigs.json`
   (144 hydrant cases, 11 pool lifts) and compared by the rig tests. Both
   pages look unchanged at 390 and 1024 px.
2. **Readings by id.** `readingsById(result)` in `solve.ts` maps hose ids to
   flow, inlet/outlet pressure and section friction, and nozzle ids to flow
   and pressure (an inactive nozzle is zero-flow with unknown pressure).
   Tested on `bifurcada` and `segunda-descarga`.
3. **`pathResult` on an unknown id** returns the typed
   `{ ok: false, reason: "unknown-line", missingId }`; consumers and tests
   handle it, and a test covers both a missing first id and a missing deeper
   id.

**Step 3 · Commands by id (≈4–6 days, high).**
Intents target ids; `edit.ts`, `pieces.ts` and the `actions` logic move to
`model/commands`. Delete `pathView`, `applyPathEdit`, the `WeakMap`s,
`treeOf`, `drawnPathOf` and the synthetic `others`. Exercise assignments refer
to nozzle ids: document version 2, with the v1 → v2 migration and its
fixtures. N4 becomes a blocked reason. The canvas emits intents.
*Acceptance:* the step-0 characterization tests pass against the new
commands; every interaction on single, branched and multi-discharge lays
matches at 390 and 1024 px.

*Status 2026-11-27: baseline done.*

- **Document version 2.** An exercise assignment names its nozzle
  (`{ nozzleId, role }`). The `1 → 2` migration in `src/lib/document.ts`
  maps each v1 path to that terminal's nozzle id (the ids are deterministic,
  so the stored scenario gets the same ones) and leaves an unknown path as it
  was, so validation still rejects it. Assignments now follow their nozzle:
  adding a wye after an assigned line keeps the assignment, where v1 dropped
  it. A v2 document with an exercise does not open in a build older than
  this one (it says "version must be 1"); the service worker updates such
  builds. Tests: every fixture migrates to the same nozzles and round-trips;
  an unknown v1 path is still invalid. The v1 NFA link fixture opens in the
  browser with its assignment and autosaves as v2.
- **`src/model/line.ts`**: `lineTo(scenario, path)` → `LineView` (path,
  nozzle id, segments with their hose ids, junctions, and the flattened line
  for the single-line helpers) and `editLine(scenario, view, edited, anchor)`.
  No `WeakMap`, no counts, no positional hint: a hose stays in the segment
  that owns its id, a new hose joins its anchor's segment, and an edit that
  would empty or interleave segments is refused. `anchorAt(view, index)`
  turns an old hint into an anchor. The shared helpers (`segmentAt`,
  `leafPath`, `shiftBranch`, …) moved here; `branch-edit.ts` re-exports them.
  `tests/line.test.mjs` proves `lineTo`/`editLine` give exactly what
  `pathView`/`applyPathEdit` give for insert, remove, split, merge, length,
  height, size and nozzle at every position of every line of every branched
  fixture, and for every wye move.
- **N4.** The page's early return for "apply required pressure" on a
  branched lay is gone. The action's own `blocked` already gives the reason
  ("La presión ideal para varias salidas aún no se calcula") because a
  branched line has no required pressure, and every surface shows it.

*Remaining (for whoever picks it up), in this order:*

1. **Switch the callers.** In `+page.svelte`, `view` comes from `lineTo`,
   `others` from `lineTo` per leaf path, and `applyLine` calls
   `editLine(scenario, view, next, anchor)`. Callers that pass a hint pass
   an id: `runAction` already has the target's id (`selection.ts`), and
   `pieces.place` should return the id of the hose it acted at instead of
   `hint` (or `anchorAt(view, hint)` as a stopgap). Code that recovers
   context from the line through `WeakMap`s (`junctionsOf`, `junctionAt`,
   `treeOf`, `drawnPathOf` in `Canvas`, `Inspector`, `actions.ts`,
   `pieces.ts`, `names.ts`) receives the `LineView` (or its `junctions`
   and the tree) explicitly instead: a prop for components, an argument for
   `ActionContext` and `pieces`. Then delete `pathView`, `applyPathEdit`,
   `locate`, both `WeakMap`s, `treeOf`, `drawnPathOf`, `junctionsOf` and
   `junctionAt`. Before deleting, point `tests/path-edit.test.mjs` at
   `lineTo`/`editLine` and turn `tests/line.test.mjs` into a test of
   `editLine` alone (its oracle disappears with `applyPathEdit`).
   Acceptance: 390 and 1024 px, single line, `bifurcada` and
   `segunda-descarga`: select, add, split, remove and merge hoses, drag a
   wye's coupling, add and remove a wye, open and shut a gate.
2. **The canvas emits intents.** `Canvas.svelte` stops importing
   `$lib/edit.ts`; its toolbar and nozzle controls call a callback with
   what was asked (an action id and target, or a value) and the page runs
   it. Same acceptance.
3. **Commands into `src/model/commands/`.** `edit.ts`, the logic of
   `pieces.ts` and of `actions.ts` (applicability, `blocked`, `run`) move;
   labels and Spanish reasons go to `src/lib/format/`, keyed by a closed
   `Reason` union. Two dependencies must move first: `edit.ts` uses
   `runsOf`/`tautRunM` from `lib/geometry/world.ts` (pure line geometry:
   move them to `src/model/line.ts`), and `actions.ts` formats with the
   `u` units singleton (labels only: they go to `lib/format`). Then
   `actions` can get a node test for its blocked reasons, N4's included.


**Step 4 · Workspace store and run state (≈3–4 days, medium).**
`state/workspace.svelte.ts` takes the document, history, session (including
the practice guesses) and run state. The tank's draining moves to run state.
`state/storage.ts` takes all ten keys. `workspaceReturn` goes. A thin version
can start alongside steps 1–2, as long as its command API waits for step 3.
*Acceptance:* undo, reset, autosave and link load behave as before; the
clock no longer marks the lay edited or triggers autosave.

**Step 5 · Canvas split (≈3–5 days, medium).**
Layout model, camera, gesture machine and renderers.
*Acceptance:* identical drawing at 390 and 1024 px; no `edit` import.

**Step 6 · Whenever convenient (low).**
Units passed into formatting; the content catalog; `/boquillas` out of the
production build (D4); Spanish labels out of `catalog.ts`; nozzle art loaded
lazily.

**Step 7 · When `ROADMAP.md` §7.7 is scheduled.**
Node/link document (next version) through the migration chain; `compile` for networks; the general
solver. Only the engine and the parser change.

---

## 8. Decisions

| # | Decision | Status |
| --- | --- | --- |
| D1 | Stable element ids in the document (§5.2) | **Accepted by the owner, 2026-11-27** |
| D2 | The tank's remaining volume is **run state**. The document keeps capacity and starting level; a reload or a shared link starts from the starting level; draining never writes the document, autosave or undo | **Accepted by the owner, 2026-11-27** |
| D3 | `/hidrante` and `/piscina` compute through the main engine (a scenario with a pump at reference speed, the hydrant or pool supply, and the rig's fixed line). Their own pages stay; how they look is a UX question | **Accepted by the owner, 2026-11-27.** Numbers verified to reproduce (§9) |
| D4 | `/boquillas` is excluded from the production build; it stays a development page | **Accepted by the owner, 2026-11-27** |
| D5 | The compare method stays a per-browser preference, never part of the document | **Accepted by the owner, 2026-11-27** |
| D6 | When the document becomes a node/link graph | When siamese, relay or several sources are scheduled; not before |
| D7 | Drawing annotations (`runM`, `lengthFree`, `floorHeightM`, `pattern`, `aimDeg`) stay in the document as per-element annotations that `compile` ignores, rather than a separate layout section | **Open.** Recommended; then update `ROADMAP.md` §4 and `PATTERNS.md` §3.1 wording |
| D8 | Practice guesses (area and flow estimates): kept when the dialog closes, cleared on a scenario switch or a change of floor dimensions (today's behaviour, now owned by the session) | **Open.** Recommended: keep today's rule, tested |

---

## 9. Method and limits

Read `AGENTS.md`, `ROADMAP.md` (§1–§4, §7, §9), the 2026-11-26 review (both
passes), `PATTERNS.md`, and the engine (`scenario.ts`, `tree.ts`,
`series.ts`, `pump.ts`, `jet-draft.ts`, `rigs.ts`), `+page.svelte`,
`branch-edit.ts`, `edit.ts`, `document.ts` and the Canvas imports. Four checks
were run outside the repository against HEAD `b72f8ba`:

- solve timing per preset;
- the 480-case equivalence between `solveScenario` and `solveScenarioTree`;
- the rigs against the main engine. `solveHydrantSupply` vs `solveScenario`
  with `source.hydrant`: 144 cases (every layout × outlet × capacities 400,
  500, 800, 1500 gpm × loss references 0, 5, 10 psi). `solvePoolDraft` vs
  `solveScenario` with `source.pool`: 11 lifts from 0.5 to 3 m. The scenario
  used the CX curve in rpm mode at reference speed, one 30 m section with
  C = 2, and `SUPPLY_RIG_NOZZLE`. Flow differed by at most 0.0000 gpm and
  discharge pressure by less than 0.5 psi.
- the wye trap: `solveScenario` vs `solveScenarioTree` on `bifurcada.json`
  (115.3 vs 202.4 gpm).

The second audit's other claims used here (no migration code, `key.split`
in `BudgetBar`, labels in `catalog.ts`, 41 alias imports, no CI) were checked
against the source. No profiler and no browser session were run.

---

## 10. Appendices

### A · Module inventory (current → target)

| Current | Target |
| --- | --- |
| `hydraulics/units`, `references`, `catalog`, `laws`, `nozzle`, `pump`, `supply`, `tank`, `pool`, `reach`, `power`, `velocity` | engine, unchanged |
| `hydraulics/scenario.ts` | engine: `scenario.ts` (types, parse, migrate) + `network.ts` (compile) + `solve.ts` (facade) |
| `hydraulics/tree.ts` | engine: the one solver, reading `Network` |
| `hydraulics/series.ts`, `line.ts` | engine: oracles for tests |
| `hydraulics/jet-draft.ts` | engine: assisted-draft law |
| `lib/rigs.ts` | app content: fixed hydrant/pool rig scenarios and readings |
| `extinguishment/*` | engine, unchanged |
| `lib/document.ts` | `model/document.ts` |
| `lib/edit.ts`, `branch-edit.ts` (edits), `pieces.ts` (placement), `actions.ts` (logic), `apparatus.ts` (apply) | `model/commands/` |
| `lib/branch-edit.ts` (`pathView`, `applyPathEdit`, `WeakMap`s) | removed |
| `lib/readings.ts` (values), `fire-flow.ts` | `model/selectors/` |
| `lib/readings.ts` (text), `actions.ts` (labels), `names.ts`, `methods.ts`, `lessons.ts`, `exercise-lessons.ts` | `lib/format/` |
| `lib/share.ts` | `model/share.ts` (pure codec) |
| `lib/library.ts`, `apparatus.ts` (storage), `novedades.ts` (storage), `prefs.svelte.ts`, `display-units.svelte.ts`, page keys, `Tour` key | `state/storage.ts` + `state/prefs.svelte.ts` |
| page document/history/session/clock | `state/workspace.svelte.ts` + `model/run.ts` |
| `lib/geometry/*`, `nozzle-art/*`, `nozzle-anatomy.ts`, `water-motion.ts`, components | view (`lib/`) |
| `Canvas.svelte` | `lib/canvas/` (camera, gestures, renderers) + `lib/geometry/` (layout) |

### B · Glossary

| Term | Meaning |
| --- | --- |
| **Escenario** | The whole scenario document. |
| **Tendida** | The working lay: all discharges, hoses, wyes and nozzles. |
| **Línea** | One source-to-nozzle path. Derived from ids; never a document. |
| **Tramo / paño** | One hose section; has an id. |
| **Network** | What `compile` produces: nodes and links with laws, keyed back to document ids. |
| **Solution** | What the solver returns: flows, pressures, terms and issues by id. |
| **Run state** | What changes with time in a sitting (tank drained). Not the design. |
| **Sesión** | Baseline, history, practice reveal and guesses. Not shared. |
| **Preferencia** | Per-browser view choice. Never changes a number. |

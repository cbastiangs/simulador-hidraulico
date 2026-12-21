# Correctness, Performance & Accessibility Audit — 2026-12-20

**Scope.** Validation of a proposed Sprint 1–4 defect report against
`v2026.12.19` (`5f2f015`, plus the uncommitted `TARGET-PLAN.md` edits). This
was a static source review; no browser/acceptance pass or test run was part of
the validation, and line references are from this revision. Recording this
audit changes no code.

**Classification rule.** **Straightforward** means the expected result is
mechanically determined by the existing behaviour, contracts and tests.
**Taste** means the fix needs a product, visual, interaction, schema or physics
decision before implementation. **Roadmap** means a larger architecture task or
new feature rather than a defect.

Per `AGENTS.md`, engine behaviour changes extend the existing law tests within
the test budget; a new hydraulic law, constant, schema field, browser key or
screen contract enters its design document first. Reports here that propose a
new law or persisted field are therefore taste/roadmap items, not drive-by
fixes.

---

## 1. Verdict on the source report

The report's core findings are mostly valid, but its "Confirmed Bugs" heading
overstates several items:

- Sprint 1 contains both mechanical defects and modelling/UX limitations.
- Sprint 2 mixes correctness/performance fixes with hardening ideas.
- Sprint 3 is mostly valid accessibility/UX work, with some items being
  design preferences rather than failures.
- Sprint 4 is a product roadmap, not a defect list; two proposals conflict with
  repo policy or already exist in part.

The corrections to specific claims are recorded in §4.

---

## 2. Straightforward fixes (mechanical)

### 2.1 Engine and model defects

- [x] **`src/state/workspace.svelte.ts` — drill autosave guard (reclassified from §3, done 2026-12-20).**
  Flushes any pending pre-drill dirty save in `startDrill()` before loading the
  drill doc, and guards `scheduleSave()`/`persist()` while
  `activeDrillId !== null` so drills never overwrite `simulador.working.v1`.
  Drill undo semantics remain in §3.

- [x] **`src/hydraulics/power.ts` — count automatic nozzles as streams (done 2026-12-20).**
  `powerSplit()` routes only `nozzle.fixed-orifice` into `streamsHp` and
  `streams[]` (`power.ts:57-61`); `nozzle.automatic` falls into
  `fittingsHp`. Replaced with an exhaustive `switch (t.lawId)` and added
  single-line and branched automatic-nozzle assertions in `tests/power.test.mjs`.

- [x] **`src/hydraulics/gga.ts` — governor below-inlet pass-through (documented in `MODEL.md` §3.9, done 2026-12-20).**
  Rather than absorbing head when upstream head exceeds `hSet`, `solveGraphGga`
  transitions the governor pump to zero-boost steady-state pass-through
  (`pumpStatus: "below-inlet"`, issue `pump-below-inlet:<id>`) and
  `NetworksLab.svelte` surfaces a warning explaining both the steady-state
  lower bound and real-world idle pressure / supply-surge spikes. Also lowered
  `DEFAULT_RELAY.engine1Rpm` from `3600` to `3000` after the fix exposed that
  the default relay had been overfeeding Engine 2.

- [x] **`src/model/pump-chart.ts` — CSV escaping and resolved nozzle rating (done 2026-12-20).**
  Escapes `label`, `hoseSummary`, and `nozzleSummary` via RFC 4180 quoting;
  uses `resolvedNozzle(activeLine.sections, activeLine.nozzle)` for active
  smooth-bore lays; extended `tests/academy.test.mjs`.

- [x] **`src/model/selectors/xray.ts` — use the step term's own flow (done 2026-12-20).**
  Reads `appliance.step` term's `inputs.flowGpm` (shared feed flow on branched
  lays) for approaching `step-350` cliffs, and checks `pumpResult.unsatisfied`
  and `allowance-gap` issues for active cliffs; extended `tests/xray.test.mjs`.

- [x] **`src/model/plt11.ts` — conservative band lookup and JSDoc (done 2026-12-20).**
  Switched `findAngleBand()` from `Math.round()` to `Math.floor()` and updated
  the stale `<= 15°` JSDoc to `<= 10°`; added boundary tests in
  `tests/plt11.test.mjs`.

- [x] **`src/extinguishment/compartment.ts` — expose both cooling values (done 2026-12-20).**
  Added `declaredWaterCoolingKw` and `effectiveWaterCoolingKw` on
  `CompartmentSample` (retaining `waterCoolingKw` as alias until UI KPI
  foregrounding is decided in §3); extended `tests/compartment-fire.test.mjs`.

- [x] **`src/hydraulics/transient.ts` — input and truncation guards (done 2026-12-20).**
  Throws `RangeError` for non-positive/non-finite `nozzleRatedFlowGpm` or
  `nozzleRatedPsi`, and returns `truncated` + `simulatedDurationSec` when the
  `20_000`-step cap hits; extended `tests/transient.test.mjs`.

- [~] **`src/state/workspace.svelte.ts` — skip redundant live solve (skipped 2026-12-20).**
  Dropped as speculative micro-optimization pending a real profile.

- [~] **`src/lib/water-motion.ts` — avoid rebuilding keyframes (skipped 2026-12-20).**
  Dropped as speculative micro-optimization pending a real profile.

- [x] **`src/lib/canvas/camera.svelte.ts` — merge fit effects (done 2026-12-20).**
  Merged the two `fitSignal` watchers into one effect preserving `manualZoom = null`,
  `showAll = true`, and `home()`.

### 2.2 Mechanical UI, I/O and accessibility fixes

- [x] **`src/lib/components/Canvas.svelte` — light-mode canvas text and constrained handle (done 2026-12-20).**
  Added `color: var(--ink)` to `.drawing` and zoom-aware
  `calc(3px * var(--k))` to `.handle.constrained`.

- [x] **Hardcoded UI units (done 2026-12-20).**
  Converted direct hardcoded labels in `FireLab.svelte` and `NetworksLab.svelte`
  to `u.*` while keeping published source-formula labels intact.

- [x] **`src/lib/components/AcademyDialog.svelte` — straightforward I/O failures (done 2026-12-20).**
  Catches `writeLibrary()` errors in `importPack()` with visible error state,
  and derives the QR drill count from `DRILLS.length`.

- [x] **`src/lib/canvas/gestures.svelte.ts` — zero-distance guard (done 2026-12-20).**
  Guarded `gesture.distance <= 0` before computing the pinch ratio.

- [x] **`src/lib/components/Gauge.svelte` — reduced motion (done 2026-12-20).**
  Honours `prefers-reduced-motion` on the needle `Tween`.

- [x] **Numeric inputs and touch targets (done 2026-12-20).**
  Added `inputmode="decimal"` to all direct `<input type="number">` inputs
  (`FireFlowPractice`, `HoseCalibrator`, `TruckPanel`, `TargetFlowPlanner`,
  `SpatialPlanLab`, `SupplyPanel`, `TankPanel`) and raised interactive touch
  targets to 44 px across `JunctionPanel`, `JointControls`, `Actions`,
  `Canvas` (`.chips button`, `.bar-close`, `.bar-remove`), `AcademyDialog`,
  `Settings`, `TargetFlowPlanner`, `SpatialPlanLab`, `TelemetryStrip`,
  `CompareBar`, and `+page.svelte` (`.pump-tabs button`).

- [x] **`src/lib/components/CompareBar.svelte` — reaction units (done 2026-12-20).**
  Displays `kgf` alongside `lbf` using `KILOGRAMS_PER_POUND` from `units.ts`.

---

## 3. Needs taste, policy or design decisions

These are real observations, but implementation should wait for an explicit
decision (and, where noted, a doc update first).

- [x] **Drill/live undo semantics (decided & implemented 2026-12-20).**
  Drills keep isolated undo/redo inside the drill while preserving and
  restoring the user's pre-drill `past`/`future` stacks on `exitDrill()`;
  drills never write `simulador.working.v1`.

- [x] **Printable pump chart (done 2026-12-20).**
  Added `@media print` styling for `.print-area` (black-on-white table,
  repeated `thead`, hidden dialog chrome) and an explicit `Desnivel` column in
  `AcademyDialog.svelte`.

- [x] **`exportPack()` deduplication (done 2026-12-20).**
  Deduplicates the active document against saved lays by exact JSON equality in
  `AcademyDialog.svelte`.

- [x] **Target-flow planning semantics (documented in `MODEL.md`, done 2026-12-20).**
  `planTargetFlow()` now exposes `gravityOverPressure` / `gravityExcessPsi`
  for downhill excess, evaluates connected hydrant (`supplyAtFlow`,
  `testFlowGpm`, `intake-zero`) and primed-pool (`poolIntakePsi`,
  `pool-envelope`) intake into `pumpCeilingPsi = P_net(maxRpm) + P_intake`,
  and flags `belowInlet` when positive hydrant intake exceeds
  `requiredPumpPsi`; surfaced in `TargetFlowPlanner.svelte` and covered in
  `tests/planning.test.mjs`.

- [~] **PLT-11 monitor modelling (parked 2026-12-20 pending OEM evidence).**
  Keeps fog reaction law and conservative `<= 10°` parallel cutoff until OEM
  aerial monitor/tip specifications arrive.

- [~] **`SpatialWall.floorZ` and Z-aware wall collisions (parked 2026-12-20 for `AppDocument` v5).**
  Deferred to `TARGET-PLAN.md` Priority 4 so spatial schema, multi-floor
  routing, and 3D cutaway evolve together.

- [x] **Corrupt saved-library policy (done 2026-12-20).**
  Added pure row-by-row `parseLibraryRows` / `serializeLibraryRows` in
  `src/model/library.ts` (tested in `tests/storage.test.mjs`). Valid rows stay
  accessible, quarantined raw rows are preserved verbatim on write (including
  in `AcademyDialog.importPack()`), excluded from `.pack.json` export, and
  downloadable/discardable explicitly from `SavedLays.svelte`. Container-level
  JSON corruption still refuses to overwrite.

- [x] **Transient honesty note vs. cavity physics (note added 2026-12-20).**
  `WaterHammerLab.svelte` now displays an explicit caveat when
  `sim.cavitationDetected` is true explaining the `−10 m` vapor-head clamp and
  omitted cavity-collapse re-pressurization spikes. Modelling collapse physics
  remains a future `MODEL.md` law if ever scheduled.

- [x] **Service-worker navigation fallback (done 2026-12-20).**
  `src/service-worker.ts` normalizes trailing slashes, checks `.html` and
  `/index.html` cache candidates, and falls back to cached `/` on offline
  navigation misses while preserving cache-version cleanup.

- [x] **Gauge above 300 psi presentation (decided & implemented 2026-12-20).**
  Keeps the authentic 0–300 psi dial face, pins the needle at 300, and applies
  warn-red overpressure styling (`▲` reading prefix + `+300`/`+21` dial tag).

- [x] **Theme system, palette and fonts (documented in `UX.md`, done 2026-12-20).**
  Added dark overrides for `--equipment-edge`, `--equipment-rubber`,
  `--equipment-seam`, `--friction`, `--elevation`, and `--fitting` in
  `app.css`; added manual **Auto / Claro / Oscuro** preference under
  `Ajustes → Vista` persisted via `view.theme` in `src/state/storage.ts`
  (matched on splash pre-paint in `app.html`); removed unloaded
  `Inter` / `JetBrains Mono` names from `app.css`.

- [~] **Colour-blind line indices (skipped 2026-12-20).**
  Line names already accompany `.line-dot` across the UI; skipped as low
  urgency.

- [x] **Touch threshold and double-tap timing (decided & implemented 2026-12-20).**
  Raised `TOUCH_TAP_PX = 12` for `pointerType === "touch"` (keeping `6 px` for
  mouse) while keeping single empty-canvas tap deselect instant.

- [x] **Inspector empty-tank recovery and lock badges (done 2026-12-20).**
  Added a 44 px one-tap `Rellenar tanque` (`refill-tank`) button next to the
  empty-tank warning and replaced `🔓`/`🔒` with an inline SVG lock icon
  matching `Canvas.svelte`.

- [x] **Declared vs. effective cooling UI (decided & implemented 2026-12-20).**
  `FireLab.svelte` now foregrounds `effectiveWaterCoolingKw` as the primary KPI
  and curve, showing nominal full-vaporization capacity underneath when below
  the 105 °C boiling transition.

---

## 4. Corrections and clarifications to the source report

- **`powerSplit` single-line visibility:** engine returns 0% efficiency for an
  automatic-only single line, but `PowerSplit.svelte` is only rendered for
  branched lays (`+page.svelte:836`); the visible bug is on automatic branches
  of a branched lay.
- **CSV escaping:** current `nozzleSummary` literals use `″` (U+2033), not
  ASCII `"`, so the concrete corruption today is in `hoseSummary` values from
  `HOSE_SIZES`; escaping both is still the correct general fix.
- **QR hash:** verified in code that `#simulacro=` is handled on initial load
  and `hashchange` (`+page.svelte:545-560,599-601`); no defect found there.
- **Camera effects:** the two `fitSignal` effects are redundant watchers, not
  identical duplicates; one calls `home()`, the other resets
  `manualZoom`/`showAll`. Merge, don't delete one.
- **PLT-11 15°:** the cited handoff documents only parallel (2,000 gpm) vs.
  90° (1,500 gpm) and forbids interpolation; `15°` is stale JSDoc, not a
  sourced requirement.
- **Touch/inputmode attribution:** `JunctionPanel` and `JointControls` contain
  no numeric inputs; the inputmode fixes belong to `FireFlowPractice` and
  `HoseCalibrator`. The sub-44 px controls named here are in `JunctionPanel`
  and `JointControls` (plus other files if audited).
- **Station pump hardcoding:** `WATEROUS_CX` is hardcoded in
  `src/model/networks.ts:141-145,321-322`, not in `NetworksLab.svelte` itself;
  `pump-chart.ts:123` supplies a default pump only. No multi-pump library or
  NFPA 1911 importer exists.
- **`/acerca-de` labels:** the splash/gate and current build use prerendered
  files `acerca-de.html`; no trailing-slash alias is shipped in the service
  worker asset paths.
- **Cross-solver tests already exist in part:** `tests/gga.test.mjs:18-47`
  already compares `solveScenarioTree` against
  `compileScenarioToGraph` + `solveGraphGga` across every preset/exercise
  except external-supply presets (total flow and manifold pressure), with a
  separate automatic/gated test. Missing coverage is drills, per-node/nozzle
  values and energy residuals; use `compileScenarioToGraph` for scenarios
  (or `compileNetworkToGraph` for an already-compiled `Network`). A
  `powerSplit` residual check alone would not catch the automatic-nozzle
  classification bug because misclassified work still sums into `wholeHp`.
- **Playwright visual-regression CI:** absent, but `AGENTS.md` explicitly sets
  the test budget as no UI tests and uses screenshots as acceptance. Adding
  automated visual regression is a policy change requiring owner approval.
- **Blind-spot contradiction:** the report lists `src/routes/+page.svelte` as
  not yet inspected, yet makes claims about its size, hash handling and
  extraction. Treat the blind-spot list as stale; the file is 84 KB / 1,574
  lines at this revision.

---

## 5. Roadmap / not defects

- **`+page.svelte` decomposition** — architecture task; already tracked in
  `ARCHITECTURE.md` §7 and `TARGET-PLAN.md` Priority 6.
- **Expanded cross-solver invariant suite** — test-design work; extend the
  existing GGA comparison rather than building a second suite.
- **Playwright visual regression in Light + Dark** — policy/CI decision
  (conflicts with current `AGENTS.md` test budget).
- **Two-stage pump and realistic changeover** — new pump configuration/laws
  (series/parallel transfer valve, tank-to-pump/fill, churn overheat) need
  `MODEL.md` and source data first; `PumpConfig` currently has only curve,
  mode and RPM.
- **Expanded live fault injection** (burst hose, kink, plugged strainer) —
  new scenario/intent/model cases; `quickEventsFor()` currently covers nozzle
  bale/ring, second discharge, hydrant drop and pool lift only
  (`timeline.ts:134-205`).
- **Station-owned pump curves / multi-pump library / NFPA 1911 importer** —
  feature plus sourced data; default CX is still hardcoded in
  `src/model/networks.ts` and `pump-chart.ts`.
- **Foam eductor and rural water-shuttle/tender calculators** — feature;
  eductor data exists only as reference material in `MODEL.md`.
- **Academy Exam mode, timed/scored drills, CSV training records** — feature;
  `AcademyDialog` currently holds QR, chart and pack tools only.
- **Optional Web Audio feedback** — feature; no audio code exists.
- **First-run three-path onboarding and ES/EN bilingual UI** — product and
  design-doc decision; current UI is Spanish-only by `AGENTS.md`, and
  `src/lib/format/` contains formatters, not an i18n catalogue.

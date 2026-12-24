# Target Plan & Open Backlog Reconciliation

> **Date:** 2026-12-17 → **Completed 2026-12-18** (`v2026.12.18` + post-release Vercel PWA & 2D polish at `4d41b36`).
> **Status:** ✅ All milestones (Track 0, Act I.1–I.5, Act II.1–II.4, Act III.1a–III.3) implemented, tested (198/198), released, and deployed to Vercel. Remaining items live in §4–§5 as the Phase 2 backlog.
> **Purpose:** Reconcile every open backlog item across the repository with an
> ambitious product target so work proceeds in a deliberate, organized sequence.
>
> **Authority boundaries:** This document is a master plan and backlog map. It
> does **not** override `MODEL.md` (hydraulic laws and sources), `UX.md` (screen
> contracts), `ARCHITECTURE.md` (tiers and state ownership), or `PATTERNS.md`.
> Before implementing any new law, document schema version, browser key, or new
> screen, update the corresponding authoritative doc first (`AGENTS.md`).

---

## 1. North Star: Why & Where We Are Aiming

The December architecture migration (`compile → solveNetwork`, stable element
IDs, typed `Intent` commands, separated run state, 155 numerical/boundary tests)
proved the engineering foundation. Yet on screen the app still reads as a
static, single-truck 2D line calculator—close enough in surface shape to a
one-shot web applet that its invisible physical rigor goes under-appreciated.

**Target identity:** Make `simulador-hidraulico` the **CircuitJS + Kerbal Space
Program of fireground hydraulics**—an offline-first, physically honest,
instrument-grade fireground sandbox and pump-operator laboratory for
firefighters, *maquinistas*, and instructors.

Four design commitments govern the push:

1. **Keep the foundation; elevate the UI/UX boldly.** The `engine → model → state`
   tiers hold up today. The `view` tier (`src/lib/`, `src/routes/`) needs a
   deliberate jump from generic form chrome (`UX-08`) to a **precision
   instrument workspace**—do not bolt new flagship features into the old cramped
   tab stack.
2. **Physics stays honest and sourced.** Every new law enters `MODEL.md` with
   provenance before code. Flow remains a solved output, never a typed input.
3. **Make invisible physics visible.** Replace wall-of-text explanations with
   direct visual physics (Hydraulic Grade Line, A/B ghost overlays, operating
   cliffs, live pump-panel behavior).
4. **Zero-backend, phone-to-projector utility.** Everything works offline on a
   390 px phone and a station projector, with portable documents and share links.

---

## 2. Complete Open Backlog Audit

Every currently open, deferred, or hidden item found across `QUALITY.md`,
`docs/ROADMAP.md`, `docs/MODEL.md`, `docs/UX.md`, `docs/UX-AUDIT.md`,
`docs/ARCHITECTURE.md`, `docs/ARCHITECTURE-REVIEW-2026-12-03.md`, and
`docs/PLAN-fire-flow-training.md`—with its disposition in this plan.

### 2.1 Repository, Release & Quality (`QUALITY.md`, `ROADMAP.md` §11)

| Item | Source | Status | Disposition |
| --- | --- | --- | --- |
| Missing root `README.md` (overview, screenshots, run/test, what is/isn't modeled) | `QUALITY.md` P0/P1 | Done (2026-12-17) | **Track 0 ✅** |
| Licence vs repo visibility ("all rights reserved") | `QUALITY.md` P0 · `ROADMAP.md` §11.4 | Resolved (2026-12-17: repo is private) | **Resolved ✅** |
| Automated browser E2E & accessibility checks in CI | `QUALITY.md` P1 | Open | **Track 0 / Act I** (as new UI shell ships) |
| Preview static deploy decision (GitHub Pages / Vercel / Netlify) | `QUALITY.md` P1 | Open (owner decision) | **Track 0 (Decision)** |
| Component tests for highest-risk UI (pump controls, wye, nozzle) | `QUALITY.md` P2 | Open | **Act I** (after UI shell stabilizes; stay within `AGENTS.md` test budget) |
| Cloud saves / accounts (planned paid tier) & `fd-app` integration | `ROADMAP.md` §11.9–11 · `PLAN-simulador.md` §5 | Deferred | **Parked** (outside static offline simulator scope) |
| Real-phone station walkthrough checklist | `docs/PHONE-WALKTHROUGH.md` · `ROADMAP.md` §10i | Deferred | **Run at Act I milestone** (non-blocking until then) |
| Service Worker one-tap update banner ("Hay una versión nueva · Actualizar" via `postMessage` + `skipWaiting`) | Owner (2026-12-18) · `src/service-worker.ts` | Done (2026-12-18) | **Act III.3 ✅** (`UpdateBanner.svelte` + `SKIP_WAITING` handler) |

### 2.2 Open UX, Navigation & Visual Craft (`UX-AUDIT.md`, `UX.md`, `ROADMAP.md` §10e)

| Item | Source | Status | Disposition |
| --- | --- | --- | --- |
| Controls read like generic forms rather than precision equipment (`UX-08`) | `UX.md` §10.7 | Open | **Act I.1** (core driver of the Instrument UI overhaul) |
| Mismatch recovery: `Accesorios automáticos` off tells users to use `Piezas`, which has no adapter piece | `UX-AUDIT.md` High | Done (2026-12-17) | **Track 0 ✅** |
| Saved work ("Mis líneas") hidden in `Opciones` instead of `Cambiar escenario`; autosave vs saved copy unclear | `UX-AUDIT.md` High | Done (2026-12-17) | **Track 0 ✅** |
| Practice picker mixes editor lays with standalone `/hidrante` & `/piscina` routes | `UX-AUDIT.md` Medium | Clarified (2026-12-17); unify in Act I.3 | **Track 0 ✅ / Act I.3** |
| Multiple simultaneous `gpm` numbers without clear scope (pump total vs nozzle rating vs delivery vs budget) | `UX-AUDIT.md` Medium | Open | **Act I.1** (scoped instrument readouts) |
| Phone bottom-sheet discoverability (`Partes` and formulas hidden behind budget bar) | `UX-AUDIT.md` Medium | Open | **Act I.1** (new phone layout / instrument dock) |
| Switching water source silently keeps newly installed CX pump on switch-back | `UX-AUDIT.md` Medium | Open | **Track 0 / Act I.3** (explicit supply-change preview) |
| Hidden NFA area/flow practice (`NFA_PRACTICE = false`; "ux is awful for it") | `UX.md` (2026-12-03) · `ROADMAP.md` | Hidden | **Act III.1** (reborn inside the 2D spatial building canvas—never as a modal over a schematic) |
| `UX-05` (1024 px toolbar clip / empty band) & `UX-06` (budget contrast) | `UX.md` §10.7 · `ROADMAP.md` §10e.8 | Partly addressed | **Act I.1** (verify & close in new shell) |
| Before/after deltas ("+12 gpm · −8 psi fricción") | `ROADMAP.md` §10e.3 | Backlog | **Act I.2** (absorbed & upgraded into **A/B Ghost Overlay**) |
| Physical M11-5 / apparatus visual pump-panel layout | `ROADMAP.md` (2026-11-12) | Deferred | **Act I.3** (revived as **Interactive Pump Panel**) |
| Leader lines for lifted gauges on crowded phone views | `ROADMAP.md` §10e.7 | Backlog | **Act I.2** (with HGL & canvas declutter) |
| Desktop keyboard polish (arrow nudge coupling, Tab stepping) | `ROADMAP.md` §10e.4 | Partial | **Act I.1** |
| Dragging pieces from `Piezas` strip & hover/tap feedback (`UX.md` §8.1b) | `ROADMAP.md` §10e.0b · `UX.md` | Deferred | **Act I.1** (opportunistic polish) |
| Pending nozzle artwork (M-RS1000-NJ, SM-1250, CSW-LB, 5160, 2069, POK 150/300) | `UX.md` §3.1 | Pending | **Act I.3 / Act II** (as automatic & master-stream laws land) |
| Parked top-down connection diagram (`backlog/top-down-view`) | `ROADMAP.md` §5 | Parked | **Superseded by Act III.1** (2D spatial fireground) |

### 2.3 Open Hydraulic Model, Equipment & Domain Backlog (`MODEL.md`, `ROADMAP.md`)

| Item | Law / Area | Source | Status | Disposition |
| --- | --- | --- | --- | --- |
| Partial valve opening (discharge gates, nozzle bale) | `valve.partial` | `ROADMAP.md` §10c, §10g · `MODEL.md` §2 | Deferred (needs sourced/labelled Cv curve) | **Act I.3** (essential for real pump operation) |
| Automatic nozzles (constant-pressure fog & under-pumped trap) | `nozzle.automatic` | `ROADMAP.md` §7.2, §10f · `MODEL.md` §9 | Deferred (needs limit curves) | **Act I.3** (headline learning & fault-diagnosis case) |
| `us-training` (Colorado DFPC 2020) runtime profile + cloneable custom methods | Methods | `MODEL.md` §4 · `ROADMAP.md` §11.3, §11.7 | Planned (only `physical` & `cgbvp-2019` run) | **Act I.5** |
| Arbitrary target-flow planning mode (`P_required(Q_target)` alongside delivered Q) | Planning | `MODEL.md` §2 · `ROADMAP.md` §7.1 | Planned | **Act I.5** |
| Primary IFSTA citation check for 350 gpm rule & C table | Citation | `MODEL.md` §9 (2026-12-03) | Open | **Act I.5** (research pass) |
| Physically valid lay rules blocked by parser (wye straight on pump outlet, all-empty wye) | Topology rules | `ROADMAP.md` §10e.0b | Open | **Act I.3** (write rule in `MODEL.md` first) |
| Relief valve mode (alongside governor & RPM) | `pump.relief` | `ROADMAP.md` §6 | Deferred (needs law in `MODEL.md`) | **Act I.4 / Act II** |
| General network solver (EPANET-guided GGA) for loops, siamese & multi-pump relays | `solve.gga` | `MODEL.md` §2 · `ROADMAP.md` §7.1, §7.7 | Planned (Step 7) | **Act II.1** |
| Measured appliance ΔP–Q curves (Elkhart B-100 wye, Humat siamese, monitors, eductors) | `appliance.k` | `MODEL.md` §9 · `ROADMAP.md` §7.4 | Planned (M4) | **Act II.2** |
| Standpipes: outlet preset (L1), Hazen–Williams steel riser (L2), `valve.prv` (L3), dual-engine FDC (L4) | `pipe.hazen-williams`, `valve.prv` | `ROADMAP.md` §7.4b · `MODEL.md` §9 | Planned (M2/M4) | **Act II.2** (L1 preset can ship in Act I) |
| Full NFPA 291 hydrant curve & suction/cavitation/priming boundaries | `supply.hydrant`, drafting | `ROADMAP.md` §7.3a, §10d · `MODEL.md` §9 | Partial (pool F-2093 + basic hydrant exist) | **Act I.3** (unified intake & cavitation cliff) + **Act II** (priming time once primer spec sourced) |
| 1D water-hammer / transient teaching mode (Method of Characteristics) | `transient.moc` | `PLAN-simulador.md` §6 · `MODEL.md` §6 | Out of scope today | **Act II.3** (explicit separate lab, documented in `MODEL.md` first) |
| Aerial / PLT-11 module (overturning/restoring moment + load chart + waterway reaction) | `src/aerial/` | `ROADMAP.md` §8 | Reference data imported; awaiting OEM geometry/manual | **Act II.4** |
| Heat-balance extinguishment UI (explicit user-chosen η + sourced NIST HRR references; no default η) | `extinguish.absorption` | `ROADMAP.md` §7.6 · `MODEL.md` §9 | Engine math built; UI deferred | **Act III.1** (alongside spatial building & NFA) |
| 2D spatial building, obstacle-aware finite-length hose routing, stairs/hoists, synced 3D view | Spatial / 3D | `PLAN-fire-flow-training.md` · `ROADMAP.md` §5 | Drafted & deferred | **Act III.1–III.2** |
| Station-calibrated apparatus (M11-5 curve, M11-1 plate, hose/nozzle loads, PLT-11 OEM specs) | Field data | `ROADMAP.md` §6, §8, §11 | Waiting on real station evidence | **Ongoing data track** (never blocks generic/approximate models) |

### 2.4 Open Architecture & Code-Health Debt (`ARCHITECTURE.md` §7, `ARCHITECTURE-REVIEW-2026-12-03.md`)

| Item | Source | Status | Disposition |
| --- | --- | --- | --- |
| Propagate `ParsedScenario` type into `compile`, `lineTo`, `editLine`, `runIntent` | Arch Review §4, §5, §7 | Open | **Opportunistic (Track 0 / Act I)** |
| Granular intent refusal reasons (`unknown-target`, `empty-segment`, `interleave`) | Arch Review §6, §7 | Open | **Opportunistic (Act I)** |
| Move clock/run policy from `+page.svelte` into `Workspace` | Arch Review §7, §8 | Open | **Act I.4** (naturally done when generalizing `TankRun` → `SimulationRun`) |
| Move `readingsById`, line selectors, `fire-flow` aggregation to `src/model/selectors/` and pure share codec to `src/model/share.ts` | `ARCHITECTURE.md` §7 | Open | **Opportunistic** (move as touched) |
| Remove Spanish error string from model apparatus parser (formatting at edge) | Arch Review §7.7 | Done (2026-12-17) | **Track 0 ✅** |
| Shrink `+page.svelte` (1,058 lines) and `Canvas.svelte` (2,113 lines) | `ARCHITECTURE.md` §7 | Open | **Act I.1** (decompose via sibling instrument components; do not keep adding to them) |
| Step 7: node/link `Network` + general solver | `ARCHITECTURE.md` §7 | Deferred until §7.7 | **Act II.1** |

---

## 3. The Target Plan: Organized Roadmap

Work proceeds in **Track 0 + Three Acts**. Each milestone is independently
shippable, verified with `pnpm test`, `pnpm typecheck`, `pnpm build`, and
browser screenshots at 390 px and 1024 px.

### Track 0 — Cleanup & High-Priority UX Paper Cuts (Foundation Polish)

*Goal: Clear obvious blockers and paper cuts before building the new instrument shell.*

- [x] **0.1 Repo clarity & decisions (2026-12-17):** Root `README.md` added (overview, what is/isn't modeled, run/test commands, architecture, licence). Repo confirmed private, resolving the `QUALITY.md` licence/visibility contradiction.
- [x] **0.2 `UX-AUDIT.md` high-priority fixes (2026-12-17):**
  - Direct recovery action on a coupling size mismatch when `Accesorios automáticos` is off (updated Settings copy, fixed nozzle-coupling subtitle, and wired the canvas warning button straight to the mismatched coupling / pump discharges tab).
  - Surfaced saved lays (`Mis líneas`) inside `Cambiar escenario` alongside examples/practices, with clear autosave vs saved-copy copy and explicit export labels.
  - Added consequence subtitles and `Abre banco aparte ↗` cues for standalone `/hidrante` and `/piscina` entries until Act I.3 unifies them.
  - Replaced the Spanish error string in `src/model/commands/apparatus.ts` with typed `ApparatusParseError`, formatted at the UI edge.

---

### Act I — Instrument-Grade UI/UX, X-Ray Physics & The Live Pump Operator

*Goal: Transform the app from a 2D line calculator into an unmistakable, tactile
fireground hydraulics instrument and live pump-operator lab—built directly on
today's solid `engine → model → state` foundation.*

#### Milestone I.1 — Precision Instrument UI Shell & Visual System ✅ (2026-12-17)
- [x] Establish a deliberate industrial-instrument design system in `src/lib/styles/app.css` (typography hierarchy, technical monospace readouts, high-contrast gauge/meter tokens, universal focus outlines, zero generic-form clutter — closes `UX-08`, `UX-06`).
- [x] Elevate the workspace shell around framed instrument surfaces and add [TelemetryStrip.svelte](../src/lib/components/TelemetryStrip.svelte) with explicitly scoped readings (*Bomba · total* vs *Pitón / Esta línea* vs *Fricción* vs *Reacción / Tanque*).
- [x] Upgrade phone bottom-sheet discoverability (`Partes y detalles ▴` cue) and segmented pump tabs without adding bloat to `Canvas.svelte`.
- [x] Add desktop keyboard part-stepping (`[` / `]` across pump, hoses, couplings, and nozzle).

#### Milestone I.2 — X-Ray Physics & A/B Ghost Overlay ✅ (2026-12-17)
- [x] **Live Hydraulic Grade Line (HGL):** Toggleable energy/pressure grade line ([XRayOverlay.svelte](../src/lib/components/XRayOverlay.svelte), [xray.ts](../src/model/selectors/xray.ts)) drawn over the elevation canvas with static pump-head reference, shaded amber friction-loss wedge, vertical pressure stems, and low-pressure collapse marker.
- [x] **Live A/B Ghost Compare:** One-click **Fijar A** pins a derived operating snapshot; subsequent edits render **Ghost A's stream arc**, **Ghost A's HGL**, signed deltas in [CompareBar.svelte](../src/lib/components/CompareBar.svelte), and the **A → B operating-point vector** on [PumpCurvePanel.svelte](../src/lib/components/PumpCurvePanel.svelte) (closes `ROADMAP.md` M2 A/B compare & §10e.3).
- [x] **Operating-Cliff Indicators:** Clickable active/approaching cliff pills for governor ceiling, hydrant zero-intake margin, pool draft envelope, 350 gpm step, high-point collapse, under-pumped nozzle, and low/empty tank.
- Leader lines for crowded phone gauges (`ROADMAP.md` §10e.7) remain opportunistic follow-up polish.

#### Milestone I.3 — Tactile Pump Panel, Partial Gating & Automatic Nozzles ✅ (2026-12-17)
- [x] *Model first (`MODEL.md`):*
  - Specified and implemented `valve.partial` (explicitly labelled illustrative quadratic partial-gating law `R(x, d) = (1 - x²) / (30 · d² · x²)²` with additive `branch.opening`, compiled in `network.ts`, solved in `tree.ts`, with `set-gate-opening` intent and energy-conservation tests in `tests/valve-automatic.test.mjs`).
  - Specified and implemented `nozzle.automatic` (piecewise constant-pressure baffle with exact 3-regime analytical leaf solve and derivative, 3 generic specs `fog-auto-100`, `fog-auto-75`, `fog-auto-250`, Inspector regime & under-pumped warning, `BudgetBar`/`Breakdown` terms, and `automatic-under-pumped` operating cliff in `xray.ts`).
- [x] **Interactive Pump Panel View (`OperatorDeck.svelte`, Generic & M11-5):** Dedicated `Tendida` | `Panel de bomba` toggleable operator panel with compound intake gauge (live vacuum `inHg` / residual `psi`), master discharge & Governor/RPM selector, tactile `Tape` throttle, unified 3-way `Tanque` / `Hidrante` / `Piscina` changeover bay with LED tank indicator & clock controls, individually gateable `0–100 %` discharge cards with live downstream line pressure and `−ΔP válvula` loss badges, and collapsible Waterous CX pump curve.
- [ ] *Optional follow-ups (deferred to Act I.5 / content pass):* allow wye directly on pump outlet & all-empty wye (`ROADMAP.md` §10e.0b), Level-1 standpipe showcase preset (`ROADMAP.md` §7.4b.1), and OEM top-view artwork for automatic models (`UX.md` §3.1).

#### Milestone I.4 — Live Fireground Events, Replay Scrubbing & Fault-Diagnosis Drills ✅ (2026-12-17)
- [x] **Generalize Run State (`src/model/timeline.ts` + `Workspace`):** Added immutable in-memory `LiveTimeline` / `BlackBoxFrame` ring buffer (240 frames) and moved live clock/event policy into `Workspace` (`tickLive`, `startLive`, `toggleLive`, `pauseLive`, `scrubTo`, `triggerQuickEvent`, `startDrill`, `exitDrill`), keeping `TankRun` untouched and live runs completely isolated from saved documents and undo history (`AppDocument` stays at v4).
- [x] **"Operar en vivo" (Live Crew Event Timeline):** Added 2 scripted multi-event fireground missions (*Segunda línea y cambio a hidrante*, *Caída de hidrante · 2.º camión*) plus context-aware one-tap manual crew events (`quickEventsFor`) runnable on any lay.
- [x] **Black-Box Timeline Scrubbing (`LiveRunBar.svelte`):** Pausing unlocks a read-only `Caja negra` range scrubber with event markers; dragging replays the exact solved scenario, HGL, gauges, and tank state at any recorded second without mutating the document, with one-tap **Volver a en vivo**.
- [x] **"¿Qué está fallando?" (Live Fault-Diagnosis Mode, `src/model/drills.ts` + `DrillsDialog.svelte`):** Built 5 real-equipment troubleshooting drills (*Pitón automático engañando*, *Compuerta cerrada a medias*, *Bomba contra el tope del gobernador*, *Aspiración fuera de rango*, *Colapso en cuarto piso*) with radio symptoms, live hydraulic verification checklists, optional hints, and physical debriefs—all proven in `tests/drills-timeline.test.mjs`.

#### Milestone I.5 — Station Hose Calibration, Target-Flow Planning & Standpipe Showcase ✅ (2026-12-18)
- [x] **Station Hose Flow-Test Calibrator (`src/model/selectors/planning.ts`, `HoseCalibrator.svelte`, `set-section-c`):** Computes real measured hose `C` from station flow-test readings (`P_bomba`, `P_pitón`, `Q`, `L`, `desnivel`), shows `%` delta vs. generic table, and applies custom `C` directly to any section while keeping diameter/couplings intact.
- [x] **Arbitrary Target-Flow & Capacity Planner (`planTargetFlow`, `TargetFlowPlanner.svelte`):** Evaluates exact required pump pressure `P_requerida(Q_objetivo)` for any target flow across fixed, smooth-bore, and automatic nozzles, checking Waterous CX curve ceiling, intermediate high points, and working-pressure advisories, with one-tap apply.
- [x] **High-Rise Standpipe Outlet Showcase Preset (`data/presets/columna-humeda.json`):** Guided 100 psi floor-valve preset (45 m of 1¾″ + `15/16″` smooth bore @ 50 psi) designed for **Fijar A** + **Rayos X** comparison against 75 psi and 100 psi fog nozzles.
- [ ] *Deferred (`us-training` / Colorado DFPC runtime profile):* Skipped as a headline runtime method per owner discussion (2026-12-18); the Colorado chart is an intentionally rounded US mental-math shortcut (`0.5 psi/ft`) rather than better physics. Can be exposed later if NFPA 1002 exam comparison is requested.

---

### Act II — The Whole Fireground Network (Engine Moat)

*Goal: Unlock multi-source, looped, vertical, transient, and aerial fireground
hydraulics that lightweight tools cannot model.*

#### Milestone II.1 — Pure-TS General Node/Link Graph & GGA Solver (`ARCHITECTURE.md` Step 7) ✅ (2026-12-18)
- [x] Implemented our own zero-dependency pure-TypeScript Global Gradient Algorithm solver ([gga.ts](../src/hydraulics/gga.ts)) supporting arbitrary node/link graphs: hoses, partial gate valves, fixed/step/K appliances, NFPA 13/14 Hazen–Williams steel risers (`pipe-hw`), fixed-RPM and governor pumps with automatic check-valve backflow closure and ceiling clamping, fixed-orifice and automatic constant-pressure nozzles, and BFS isolation detection.
- [x] Implemented [graph-compile.ts](../src/hydraulics/graph-compile.ts) compiling every existing tree `Scenario` / `Network` to `HydraulicGraph` while keeping `AppDocument` v4 untouched until II.2 introduces relay/siamese UI.
- [x] Proven in [gga.test.mjs](../tests/gga.test.mjs): matches `solveScenarioTree` across every on-disk preset and exercise, plus analytical benchmarks for equal/unequal siamese parallel hoses, Wheatstone looped rings (KCL & KVL < 1e-4), 2-engine Waterous CX relay pumping over 300 m of 5″ LDH, and dual-engine FDC standpipe feeds (both symmetric load-sharing and check-valve closure).

#### Milestone II.2 — Interactive Relays, Siamese & High-Rise Standpipes Lab ✅ (2026-12-18)
- [x] *Model first (`MODEL.md`):* documented and implemented `pipe.hazen-williams` (NFPA 13/14 steel risers, wet $C=120$ / dry $C=100$), `valve.prv` active-set pressure-reducing valve in `gga.ts`, and Humat Rural Hitch siamese $K$ models (`ideal`, `humat-straight`, `humat-clapper`).
- [x] Built pure [networks.ts](../src/model/networks.ts) + [NetworksLab.svelte](../src/lib/components/NetworksLab.svelte) wired into the `Tendida` | `Panel de bomba` | `Redes` workspace switcher:
  - **Relevo de bombas:** 2 Waterous CX engines in series over single or twin parallel 4″/5″ LDH with elevation, governor/RPM control, and live low-intake (< 20 psi) / collapse (< 0 psi) alerts.
  - **Siamesa y líneas paralelas:** Dual independent hoses merging through ideal/Humat siamese into a 500–1000 gpm monitor with exact asymmetric `%` split.
  - **Columna húmeda · FDC:** Dual Waterous CX engines → FDC → Hazen–Williams steel riser (floors 2–25) → active PRV (`100–175 psi`) → fire-floor attack lines, demonstrating check-valve backflow closure and PRV regulation.
- [x] Proven in [networks-lab.test.mjs](../tests/networks-lab.test.mjs).

#### Milestone II.3 — 1D Water-Hammer Transient Teaching Lab ✅ (2026-12-18)
- [x] *Model first (`MODEL.md` §9):* documented 1D Method of Characteristics (`transient.moc`, Wylie & Streeter 1993) with Courant-exact grid ($\Delta t = \Delta x / a$), Joukowsky equation ($\Delta P = \rho a \Delta v$), critical closure time $T_c = 2L/a$, vapor-pressure cavitation floor, and explicit illustrative fire-hose wave speed ($200\text{–}450\text{ m/s}$ vs. rigid steel pipe $1100\text{ m/s}$).
- [x] Implemented pure-TS [transient.ts](../src/hydraulics/transient.ts) + analytical Joukowsky & slow-closure verification in [transient.test.mjs](../tests/transient.test.mjs).
- [x] Built interactive [WaterHammerLab.svelte](../src/lib/components/WaterHammerLab.svelte) inside the **Redes** workspace (`Golpe de ariete` tab) with 1-tap `Cierre brusco (0,2 s)` vs `Cierre controlado (3,0 s)`, animated spatial travelling pressure wave $P(x, t)$, nozzle oscilloscope $P_{\text{pitón}}(t)$ with 3.0 s comparison ghost trace, time scrubber, and adjustable hose elasticity / steel pipe wave speed.

#### Milestone II.4 — Evidence-Only Aerial / PLT-11 Water-Tower Module ✅ (2026-12-18)
- [x] *Model first (`MODEL.md` §9 `aerial.plt11`):* documented PLT-11 (Simon-Duplex / Simon-LTI **HT3S-85**, 85 ft class) strictly from on-unit placard photographs (`docs/reference/vehicles/plt11/handoff-v3/`) without fabricating unknown OEM geometry, outrigger spans, overturning moments, waterway friction curves, or monitor model numbers.
- [x] Implemented pure-TS [plt11.ts](../src/model/plt11.ts) + verbatim CSV verification in [plt11.test.mjs](../tests/plt11.test.mjs): all 48 `plt11_load_chart.csv` rows (preserving the conservative `250 lb` water-tower platform limit on `−4..50°` and `conflictFlag: true`), all 4 `plt11_pump_rating_points.csv` points, envelope height/reach (`86.4 ft` / `80.7 ft` from `9.6 ft` heel pin), exact hydrostatic `EP` (`0.4335 psi/ft`), monitor parallel (`2000 gpm`) vs. 90° side-sweep (`1500 gpm`) structural limits, `< 30°` no-upward-nozzle interlock, and axial/lateral nozzle reaction decomposition.
- [x] Built interactive [Plt11Lab.svelte](../src/lib/components/Plt11Lab.svelte) mounted as the **`PLT-11 · Torre`** tab inside **Redes**, featuring a live 2D side-elevation envelope SVG, 4 quick operational presets, highlighted verbatim 6-band load chart, on-unit pump rating plate table, and an explicit *Datos OEM pendientes* boundary register.

---

### Act III — The Spatial Fireground & Academy Platform

*Goal: Connect hydraulics to real physical buildings, spatial deployment, fire
demand, and station-wide classroom instruction—still 100% static and offline.*

#### Milestone III.1a — Two-Zone + Flow-Path Compartment Fire & Extinguishment Lab ✅ (2026-12-18)
- [x] *Model first (`MODEL.md` §3.12b):* documented NIST CFAST-style two-zone compartment ODE (`fire.two-zone`), NFPA 92 $t^2$ growth (`fire.t2-growth`), Kawagoe/Huggett ventilation-limited burning ceiling (`fire.ventilation-limit`), MQH (1981) upper-layer temperature & Thomas/MQH flashover thresholds (`fire.mqh-flashover`), Bernoulli hydrostatic vent flow, and explicit-$\eta$ water cooling with sensible-only taper below 100 °C.
- [x] Implemented pure-TS [compartment.ts](../src/extinguishment/compartment.ts) + benchmark & conservation tests in [compartment-fire.test.mjs](../tests/compartment-fire.test.mjs) (matching MQH 1981, Kawagoe, Thomas, Bernoulli mass balance, door-control choking / flow-path surge, and tank-depletion thermal rebound).
- [x] Built interactive [FireLab.svelte](../src/lib/components/FireLab.svelte) in the main `Tendida | Panel de bomba | Redes | Fuego` switcher, live-coupled to the active lay's solved flow, nozzle pattern, and onboard tank—with animated two-zone cross-section + flow-path arrows, HRR vs. cooling band & $T_u(t)$ vs. flashover oscilloscopes, explicit-$\eta$ $Q\text{ vs }\eta$ sensitivity map (including NIST Design Fires), and room-coupled NFA fire-flow reference.

#### Milestone III.1b — 2D Spatial Fireground & Obstacle-Aware Hose Routing ✅ (2026-12-18)
- [x] Built pure-TS `(x, y, z)` spatial geometry & obstacle-aware routing engine ([spatial.ts](../src/model/spatial.ts), tested in [spatial-routing.test.mjs](../tests/spatial-routing.test.mjs)): exact wall/doorway barrier splitting, intact-wall vs. closed-door crossing detection, finite-length slack vs. shortage polyline splitting, 3D stairwell climb length & elevation tracking, stream-reach raycasting, and direct fire-room vent extraction for `simulateCompartmentFire`.
- [x] Built interactive [SpatialPlanLab.svelte](../src/lib/components/SpatialPlanLab.svelte) mounted behind a live **`Perfil` | `Planta 2D`** switcher inside the `Tendida` workspace—featuring 3 multi-room presets (*Casa 1 piso*, *Comercio · pasillos*, *Edificio 2.º piso +3 m*), draggable hose waypoints, clickable open/closed doors & windows, live stream cone, one-tap `+ 15 m / + 30 m` / `1½″ ↔ 2½″` / elevation sync intents into the active hydraulic lay, embedded **NFA estimate → reveal → adjust** practice, and an offline scaled **real-district pre-plan image underlay**.
- *Note:* `AppDocument` stays at v4 until Act III.2 / unified graph+spatial serialization schedules the v5 schema migration.

#### Milestone III.2 — Synced 3D Inspection View ✅ (2026-12-18)
- *Replaced on 2026-12-24 (`feat/greenfield-3d-view`):* the view now uses the 3D street's renderer ([UX.md](UX.md) §11, "The building"), and `camera3d.ts` is gone.
- [x] Built zero-dependency 3D perspective orbit engine (`camera3d.ts`) and interactive architectural cutaway canvas ([Spatial3DView.svelte](../src/lib/components/Spatial3DView.svelte)), mounted directly alongside **`Perfil` | `Planta 2D` | `Corte 3D`** with zero added npm dependencies and instant offline rendering.
- [x] Reads the exact same `(x, y, z)` rooms, translucent cutaway walls with real door/window cutouts, ascending 3D stairwell steps (`0 → +3 m`), spotted 3D fire truck & hydrant, live 3D elevated hose + red shortage gap, 3D parabolic water stream arc, and volumetric two-zone smoke layer prism at exact height $z_i(t)$ and temperature $T_u(t)$.

#### Milestone III.3 — Station & Academy Operating System (Zero-Backend) ✅ (2026-12-18)
- [x] **Projector + Phone QR Drill Mode (`src/lib/qr.ts`, `AcademyDialog.svelte`):** Zero-dependency ISO/IEC 18004 QR code encoder (Versions 1–10, Level L) projecting scannable classroom QR codes for any of the 5 blind fault-diagnosis drills (`#simulacro=<id>` deep-link launch on student phones) or the active lay.
- [x] **Honest Station Pump-Chart Generator (`src/model/pump-chart.ts`):** Side-by-side `physical` (Modelo base) vs. `cgbvp-2019` (Manual CGBVP 2019) station reference table across elevations (`0–15 m`) including the user's active lay, showing exact signed divergence (`Δ Manual`), Waterous CX limits, printable card, and CSV export.
- [x] **Portable Station Equipment Packs (`src/model/station-pack.ts`):** Single-file offline `.pack.json` bundle codec validated strictly through `parseDocument` at the boundary for company-wide lay distribution into `Mis líneas` (zero new browser keys).
- [x] **One-Tap Service Worker Update Banner (`UpdateBanner.svelte`, `src/service-worker.ts`):** Detects newly cached builds and lets mobile/desktop users activate and reload in one tap without clearing site data.

---

## 4. Open Decisions & External Blockers (Stop-and-Ask Register)

Items resolved during Phase 1 (`v2026.12.18`–`2026-12-21`):
- Static hosting is live on **Vercel** with custom URLs, `vercel.json` PWA cache headers (`2991683`), and code-split lazy views (−30% initial client JS).
- All Phase 1 laws (`valve.partial`, `nozzle.automatic`, `pipe.hazen-williams`, `valve.prv`, `appliance.k`, `transient.moc`, `aerial.plt11` evidence-only, and `fire.two-zone` / `t2-growth` / `ventilation-limit` / `mqh-flashover`) are documented in `MODEL.md` and covered by 202 unit/boundary tests.
- **Unified Views Architecture (2026-12-21):** Main workspace consolidated into 3 live-coupled views (`Tendida` pure 1:1 `Perfil` · `Panel de bomba` · `Escena y Fuego` unifying `Planta 2D` / `Corte 3D` / `Curvas de fuego` via `src/state/session.svelte.ts`), `Golpe de ariete` elevated to an active-line oscilloscope overlay (`WaterHammerDialog.svelte`), and multi-truck `Redes` + `PLT-11` moved into `Cambiar escenario → Redes y torre` with truthful header naming and `← Volver a mi tendida`.

Items still open for Phase 2 (require owner approval or external evidence):

1. **Repo licence (`QUALITY.md` P0):** Resolve the `"all rights reserved"` notice if sharing the public repo broadly.
2. **Document schema v5 (`AppDocument`):** Additive optional `spatial` block (custom `Planta 2D`/`Corte 3D` waypoints, door/window open states, NFA involvement %) + optional saved `events`/`fault` or multi-truck `networks` setups, with clean `4 → 5` migration.
3. **Deferred Act I.3 items:** Allow placing a wye directly on a pump outlet and an all-empty wye (`ROADMAP.md` §10e.0b); optional OEM artwork for automatic nozzle models.
4. **New candidate Phase 2 laws (`MODEL.md` first):** Illustrative hose kink constriction (`hose.kink`) coupled to sharp `Planta 2D`/`Corte 3D` bends and `Simulacros` faults; optional `us-training` (Colorado DFPC) runtime profile; PLT-11 overturning stability & waterway ΔP–Q once OEM data arrives.
5. **Station field data (non-blocking for generic/approximate models, required for calibrated station twins):**
   - M11-5 acceptance curve & confirmed speed/gear basis (`docs/reference/vehicles/m11-5/CALIBRATION.md`).
   - M11-1 pump plate & port layout.
   - Station hose `C` / coupling inventory (lona vs nitrilo, 3″ couplings).
   - PLT-11 OEM aerial manual, section/outrigger geometry, waterway bore, and monitor model/tip.

---

## 5. Completed Milestones & Phase 2 Queue

Phase 1 (`TARGET-PLAN.md`) closed out at `v2026.12.18` + `2991683` (Vercel PWA cache headers + −30% code-splitting) + `4d41b36`.

**Phase 2 completed so far (2026-12-19, `cc1258f` + `4f24d28`, published as `v2026.12.19`):**
- ✅ **2D `Perfil` Visual & Dark CAD Overhaul:** Unified `Tendida → Perfil` onto the dark precision CAD stage matching `Panel de bomba`, `Planta 2D`, and `Corte 3D`—full-viewport blueprint grid, architectural building cutaway behind elevated lays, side-elevation fire apparatus with flush discharge manifold and proportional zoom scaling, slimmer `~7×` hoses with `0.55 m` serpentine ground drape, dark-bezel double-ring gauges with vertical leader stems, curved feathered mist plume with zero-collision reach pills, labelled `V×2` vertical exaggeration toggle, compact zero-truncation telemetry, 72 px dark `Piezas` rail, 43 px single-row desktop toolbar, and +64% taller drawing viewport at `1024×768` (`UX.md` §"2D profile visual overhaul" & §"Canvas-first Dark CAD `Perfil` stage").

**Recommended Phase 2 Queue:**

| Priority | Scope | Goal / Deliverable |
| --- | --- | --- |
| **1** | **Real-Phone Field-Test Polish Pass** | Test live `v2026.12.19` Vercel deploy on station phones/tablets (daylight readability on dark CAD stage, touch drag, `V×2`, offline PWA update banner, classroom QR drills) and fix any friction surfaced. On phones, only what breaks one of the three phone jobs (`ROADMAP.md` §1 "Phone scope", 2026-12-22). |
| **2** | **Pump Panel Clarity, In-App Field Manual & Contextual Help** | Split into focused sub-chunks **2A / 2B / 2C** below: `Panel de bomba` water-flow order, explicit pump/supply transitions and inline `?` help (2A); structured in-app **Manual de uso** + stale-copy cleanup (2B); cross-lab micro-UX fixes (2C). |
| **3** | **Seamlessness & Cross-View Cohesion Pass** | Close the seams grouped by root cause in `UX.md` ("Tracked seamlessness & cohesion backlog", regrouped 2026-12-22), in impact order: wrong or contradictory information (3A, done), `Planta 2D` pixel-sized markers and labels (3B), duplicated controls and `Tendida` density (3C), the three phone jobs (3D), vocabulary and tour (3E), canvas off-screen cue (3F, owner decision), then `FireLab`↔plan coupling, legacy `/hidrante` & `/piscina`, and unified theming (3G). |
| **4** | **`AppDocument` v5 (Spatial Persistence) + Wye-on-Outlet** | Additive `v4 → v5` migration persisting `Planta 2D` / `Corte 3D` waypoints, open/closed doors & windows, and NFA `%` across Undo, `Mis líneas`, share links, and `.pack.json`; plus `ROADMAP.md` §10e.0b (wye directly on pump outlet & all-empty wye, `MODEL.md` first). |
| **5** | **Phase 2 Physics & Station Twins** | Calibrate real company profiles (M11-5 acceptance curve, M11-1 pump plate, measured station hose `C`, PLT-11 OEM specs) as evidence arrives; optionally add illustrative `hose.kink` in `MODEL.md` coupled to `Planta 2D` bends & `Simulacros`. |
| **6** | **Code Health & Automated UI Smoke CI** | Decompose `Canvas.svelte` (~2,400 lines) and `+page.svelte` (~1,570 lines) (`ARCHITECTURE.md` §7), propagate `ParsedScenario` types, and add headless Playwright smoke/overflow checks to CI (`QUALITY.md` P1). |

### Priority 2 detail — Pump Panel Clarity, In-App Field Manual & Contextual Help

- [x] **Chunk 2A — `Panel de bomba` Clarity & Mental-Model Fixes** *(completed 2026-12-20)*
  - Reordered master cluster left-to-right with water flow: **1 · Abastecimiento → 2 · Admisión → 3 · Descarga maestra → Descargas**, headed by a 1-line guided operating strip.
  - Made `Bomba ideal ↔ Curva CX` and `Tanque / Hidrante / Piscina` transitions explicit with inline notices and visible disabled-apparatus hints.
  - Added compact 44 px tap-friendly **`?` help popovers** for `Gobernador vs. RPM fijas`, `Admisión compuesta (VAC / residual)`, `Cebado y piscina`, `Bomba ideal vs. Waterous CX`, and `Siamesa / Red`.
- [x] **Chunk 2B — In-App Field Manual (`? Ayuda → Manual de uso`)** *(completed 2026-12-20)*
  - Added tabbed, searchable `FieldManualDialog.svelte` with plain-Spanish guides per module and a **Glosario** contrasting hose `C` vs. Hazen–Williams `C`, `η`, `HRR`, `zᵢ`, `PRV`, `FDC`, `VAC/inHg`, and `Modelo base` vs. `CGBVP 2019`.
  - Added contextual `? Manual` buttons in `Panel de bomba`, `Planta 2D / Corte 3D`, `Redes`, and `Fuego`.
  - *(Stale-copy cleanup in `Tour.svelte`, `Settings.svelte`, and `/acerca-de` remains in Chunk 2C below.)*
- [x] **Chunk 2C — High-Signal Micro-UX Fixes Across Labs** *(completed 2026-12-20)*
  - Added the `"Laboratorio independiente · no modifica tu tendida"` pill in `NetworksLab.svelte`, fixed `bar`-mode `PSI` labels in `OperatorDeck.svelte` and `NetworksLab.svelte`, hardened `LiveRunBar.svelte` marker `pointer-events`, fixed the `QR` count (`DRILLS.length`), and updated the stale water-hammer copy in `/acerca-de`.

### Priority 3 detail — Seamlessness & Cross-View Cohesion Pass *(tracked 2026-12-21, regrouped 2026-12-22)*

Groups and their sources are in `UX.md` ("Tracked seamlessness & cohesion backlog"). Order is by user impact.

- [x] **3A — Wrong or contradictory information** *(2026-12-22)*: one NFA base (`fireFloor()` in `src/model/spatial.ts`) for `Planta 2D` and `Curvas de fuego`; `Planta 2D` no longer suggests lowering an elevated lay; stale "Tendida anterior" notice cleared on load; water-hammer warning wording. *Open:* `Detener` label on `Tendida` (owner call).
- [ ] **3B — `Planta 2D` pixel-sized markers:** door/window badges, waypoint hit areas and labels sized in screen pixels (44 px targets), room labels clear of the route. Tablet and larger only (`ROADMAP.md` §1 "Phone scope").
- [ ] **3C — One thing in two places:** hose `hose-bar` vs. `Inspector`, duplicate apparatus choice in `Panel de bomba`, repeated pump readings, duplicate scenario name, and `Tendida` chrome density at `1024×768`.
- [ ] **3D — The three phone jobs** *(rescoped 2026-12-22, `ROADMAP.md` §1 "Phone scope")*: the drills' texts and mission clock are fixed (2026-12-24); left: on a phone, a drill's result and its control on the same screen. Network, tower, water hammer and fire views get no more phone work.
- [ ] **3E — Vocabulary and tour:** canvas toolbar labels and 32 px targets, `Curvas de fuego` wording, `Tour.svelte` refresh for 1:1 scale and unified views.
- [ ] **3F — Canvas off-screen cue** *(owner decision first)*: cue that the lay continues off-screen, floor pills only where a lay reaches, `Nav` named as the legibility aid.
- [ ] **3G — Carried over:** `FireLab` presets vs. drawn plan and building-by-elevation, retire/absorb `/hidrante` & `/piscina`, unified surface theming (cosmetic, last).
- *(Persisting `Escena y Fuego` in share links and `Mis líneas` is tracked under **Priority 4: `AppDocument` v5**, pending schema sign-off.)*

### Cross-cutting correctness & accessibility audit (2026-12-20)

Validated source report: [QUALITY-AUDIT-2026-12-20.md](QUALITY-AUDIT-2026-12-20.md).

- **Completed (2026-12-20):** drill autosave guard (working storage never
  overwritten during drills), `powerSplit` automatic nozzles, GGA governor
  below-inlet pass-through (`MODEL.md` §3.9 + `NetworksLab` warning),
  pump-chart CSV escaping and smooth-bore resolved nozzle rating, X-ray
  step-term feed flow, PLT-11 conservative angle floor and JSDoc, compartment
  declared vs. effective cooling fields, transient input/truncation guards,
  merged camera `fitSignal` effect, Canvas light-mode ink and constrained-ring
  scale, `FireLab`/`NetworksLab` unit conversions, `AcademyDialog` pack-import
  error catch and `DRILLS.length` count, `Gauge` reduced motion, pinch zero
  guard, `CompareBar` `kgf` display, repo-wide `inputmode="decimal"` +
  44 px touch-target sweep, saved-library row quarantine (`src/model/library.ts`),
  target-flow downhill gravity excess + hydrant/pool intake semantics
  (`MODEL.md` + `planning.ts`), dark semantic tokens + `view.theme` switcher
  (`Auto / Claro / Oscuro`), Pump Panel 2A, Field Manual 2B, printable pump
  chart + `exportPack()` dedupe, `WaterHammerLab` cavitation caveat,
  `Inspector` SVG lock icon + `refill-tank` action, `service-worker.ts`
  navigation/trailing-slash fallback, Chunk 2C micro-UX cleanup, drill undo
  isolation, `Gauge` >300 psi overpressure state, `FireLab` effective cooling
  KPI, `12 px` touch tap slop, and true **1:1 physical canvas default** with
  opt-in `Nav` scaling (`UX.md`). Skipped/parked: 2 speculative perf items,
  colour-blind line indices, PLT-11 OEM monitor modelling (pending OEM data),
  and `SpatialWall.floorZ` (deferred to `AppDocument` v5 / Priority 4).
- **Remaining open audit items:** none (all §2 and §3 items resolved or
  explicitly parked).
- **Roadmap / features (not defects):** `+page.svelte` decomposition, expanded
  cross-solver invariants, visual-regression CI (conflicts with current
  `AGENTS.md` test budget), two-stage pump/changeover, expanded fault
  injection, station pump-curve library, foam/shuttle calculators, Exam mode,
  Web Audio, and bilingual onboarding/i18n.

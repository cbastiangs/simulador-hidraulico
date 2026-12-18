# Simulador hidráulico

Interactive fireground hydraulics sandbox and learning tool for CGBVP-style hose lays, pump operation, and water supply. Built as an offline-capable static web application (SvelteKit + pure TypeScript engine) with no backend or login.

> **Status & visibility:** Private repository. All rights reserved on original code, tests, and documentation (see [Licence & sources](#licence--sources)). Not an operational pump chart, certification tool, or game.

---

## What it does

- **Direct-manipulation hose lay editor:** Build single-line, multi-discharge, and branched (`bifurco` / `trifurco`) lays in a real-scale side elevation view. Drag couplings to change height and horizontal run, see hose slack, and operate nozzles directly.
- **Flow is solved, never typed in:** Set source pressure or pump throttle; the solver computes delivered flow, per-coupling pressures, pressure budget (`PDP = NP + FL + EP + AL`), whole-lay power split, nozzle reaction, and fitted straight-stream reach.
- **Realistic pump & water supply:** Waterous CX family pump curve (pressure governor vs fixed-RPM throttle), independent discharge gates, finite tank with a live teaching clock (separated from the saved scenario), pressurized hydrant feeds, and primed-pool drafting with 6″ jet-assist comparison.
- **Sourced equipment & calculation methods:** Built-in manufacturer nozzle catalog (Akron, TFT, Protek) plus generic smooth-bore/fog/open-end nozzles; switch or compare **Modelo base** (`physical`) against **Manual de Hidráulica CGBVP 2019** (`cgbvp-2019`), with every displayed number traceable to its source.
- **Guided practices & portable scenarios:** Predict-first guided lays, independent hydrant and pool comparison rigs (`/hidrante`, `/piscina`), browser autosave, named local copies (*Mis líneas*), JSON import/export, and compressed URL share links (`#e=`).

---

## What is modeled — and what is not

| Modeled (within documented scope in `docs/MODEL.md`) | Not modeled (out of scope or planned) |
| --- | --- |
| Steady-state, incompressible pressure-dependent conservation in diverging trees (`compile` → `solveNetwork`) | General looped networks, siamese dual-engine feeds, and multi-pump relays (planned: GGA solver) |
| Empirical hose friction `FL = C·(Q/100)²·(L/100)`, hydrostatic/CGBVP elevation, fixed/stepped fitting allowances, flexible-hose high-point collapse check | Kinks, hose burst/collapse physics beyond the high-point rule, water-hammer transients |
| Smooth-bore, fixed-orifice, selectable fog, and open-end nozzles; nozzle reaction; table-fitted straight-stream reach in still air | Automatic (constant-pressure) nozzles, partial valve gating (`valve.partial`), wind drift, droplet size, time to knockdown |
| Waterous CX family pump curve, governor/RPM modes, finite tank endurance, schematic hydrant feed, F-2093 primed-pool suction | Unit-calibrated M11-5 / M11-1 pump curves (M11-5 profile uses an explicitly labelled approximate CX family curve), priming evacuation time, cavitation transients |
| NFA area-based fire-flow math and reference water-vaporization cooling math (`src/extinguishment/`, UI currently hidden/deferred) | Fire growth, compartment fire dynamics, tactical pass/fail grading, certified operational pump charts |

---

## Quick start

Requires **Node.js >= 22.18** and **pnpm**.

```bash
pnpm install
pnpm dev
```

Open `http://localhost:5173`. In development, `/boquillas` serves the equipment artwork contact sheet (excluded from production builds).

### Verification commands

| Command | Purpose |
| --- | --- |
| `pnpm test` | Runs the `node --test` suite (hydraulic laws against published tables, solver equivalence, document migrations, commands, storage, and import-boundary checks) |
| `pnpm typecheck` | Runs `svelte-kit sync && svelte-check` across engine and app |
| `pnpm build` | Builds the static offline PWA bundle into `build/` |
| `pnpm shot URL FILE` | Captures a Playwright screenshot of the running dev/preview app |

---

## Architecture & documentation

The codebase enforces a strict one-way four-tier boundary (`tests/boundaries.test.mjs`):

```text
engine   src/hydraulics/, src/extinguishment/   Pure TypeScript, zero framework imports
   ▲
model    src/model/                              Documents, migrations, commands, typed intents, run state
   ▲
state    src/state/                              Svelte 5 rune workspace store & centralized browser storage
   ▲
view     src/lib/, src/routes/                   Svelte 5 components, SVG canvas, formatting & units at the edge
```

Key design documents:

- [docs/ROADMAP.md](docs/ROADMAP.md) — product direction, milestones, and recorded owner decisions
- [docs/TARGET-PLAN.md](docs/TARGET-PLAN.md) — master target roadmap and open backlog reconciliation
- [docs/MODEL.md](docs/MODEL.md) — every hydraulic law, constant, unit convention, and primary source
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) & [docs/PATTERNS.md](docs/PATTERNS.md) — tiers, element IDs, state ownership, and coding patterns
- [docs/UX.md](docs/UX.md) & [docs/UX-AUDIT.md](docs/UX-AUDIT.md) — screen behavior, mobile rules, and workflow findings
- [AGENTS.md](AGENTS.md) — repository rules and working conventions for contributors and AI agents

---

## Licence & sources

- **Original code, tests, and documentation:** All rights reserved (private repository).
- **Hydraulic laws & reference data:** Compiled from cited sources (Colorado DFPC Driver/Operator Pumper Chart 2020, CGBVP 2019 Hydraulics Manual, Waterous F-2093 / F-2115 / CX curve data, Task Force Tips, Akron Brass, Protek, NIST, NFA), which remain the property of their respective authors. Every formula in the app names its source and scope.

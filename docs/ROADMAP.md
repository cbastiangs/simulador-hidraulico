# Roadmap

> 2026-10-14. Sets what the simulator is, how it is built, and the order of
> work. `MODEL.md` is the authority on the hydraulic model, constants and
> sources; `PLAN-simulador.md` stays the historical record (its §2–§4, §6
> are now `MODEL.md`). Its sequencing (§9) and fd-app plumbing (§1, §5, §8)
> are superseded here wherever the two disagree.

## 1. What it is

**A playground for fireground lays.** You pick a truck, lay hose from its
outlets, add couplings, wyes and nozzles, set heights, open and close
things, and watch pressure and flow respond. It is a tool and a demo, not a
game: a simplified but physically honest overview of a maneuver, never an
immersive scene.

**A sandbox, not a controller** (owner, 2026-10-18). You build the lay by
handling pieces on the drawing, not by driving it from forms and buttons.
The simulator refuses only what can't physically be put together. Anything
else that is a bad idea is allowed, and its result shows: an open empty
outlet flows, a weak pump starves its lines. Panels hold an item's settings
(length, height, gate, tip), not its structure. The one standing exception
is **Accesorios automáticos** (decision 6), which stays, on by default:
fitting reducers by hand at every size change is chores, not
understanding. Turned off, a size change is a mismatch that you fix with
an adapter piece.

- **Who:** firefighters and instructors at the station; maintained by the
  owner with AI help.
- **Where:** any browser, from a projector to an older phone. Static files,
  works offline, no login. Can be embedded in fd-app (iframe or web
  component) without sharing its stack.
- **Hidden until polished** (owner, 2026-12-24). The app offers `Tendida` and `Panel de
  bomba` and, since 2026-12-30, the operator's panel and the fault drills. Timed missions, water hammer, the fire and building views, and `Redes y torre` are
  hidden, not deleted (`UX.md` §6, "Two screens for now"), and come back one at a time.
- **Phone scope** (owner, 2026-12-22). A phone has to do three jobs well:
  open a lay from a link or QR code; change the pressure, a hose, a nozzle or
  a valve and see the effect; and, once they return, do a drill. Building a lay from scratch,
  placing hoses on the plan or in 3D, `Redes y torre`, water hammer and the
  fire views belong to bigger screens: what already works on a phone stays,
  with no more phone polish. A phone problem is urgent only when it breaks one
  of the three jobs. The simplified phone view is the same `Tendida` with less
  around it, never a separate mode. Why phones count at all: in Peru 90.2 % of
  internet users go online by phone, 18.9 % by laptop, and 36.4 % of homes
  have a computer ([INEI, April to June 2026](https://www.inei.gob.pe/media/MenuRecursivo/boletines/boletin-tic-iit2026.pdf)).
- **Later, same app:** an aerial (ladder/platform) module (§8).

## 2. What it must make easy to show

These are the playground's acceptance tests, not a lesson list. Each must be
demonstrable in a few taps from a preset.

| Idea | How the playground shows it |
|---|---|
| Flow vs pressure | Turn up the pump: the gauges rise, the particles speed up, and gpm rises by √, not linearly. |
| Friction loss | Add paños or raise flow: the pressure budget's friction slice grows (∝ Q², ∝ L). |
| Elevation | Drag the nozzle up in the side view: elevation loss appears even with the nozzle closed. |
| Diameter and couplings | Hoses are drawn to diameter. Swap 1-1/2" for 2-1/2" and friction falls ~12× (published C, ≈ d⁵). 3" with 2-1/2" couplings: +18 % friction. |
| Smooth bore vs fog | A/B compare: flow law, nozzle pressure, reaction per gpm. An under-pumped automatic nozzle shows a good pressure while flowing too little. |
| Selectable nozzle | A rating is a point, not a state: turn the ring down at a fixed pump and the nozzle pressure rises while the flow falls (MODEL §3.5). Pressure, flow and speed are three different things (§3.13): the 30 gpm jet is faster and thinner. |
| Pump capacity | Open a second outlet: the operating point slides down the pump's capacity envelope and every line feels it. |
| GPM extinguishes | An optional view: delivered gpm × heat absorbed per gpm against a fire's heat release (§7.6). |

## 3. What exists and what changes

**Keep:**

- **Flow is solved, never typed in** (PLAN §2; `MODEL.md` §1–§2). The solver
  returns the **delivered** flow; a **target** flow used for planning rides
  the same pressure budget and never becomes an input to the forward solve.
  It is the core of the flow-vs-pressure idea.
- **Element laws solved together**; the pressure budget (PDP = NP + FL + EP
  + appliances) is a main visual.
- **Methods are selectable, sourced profiles** (plus user-defined ones):
  one to calculate with, optionally one to compare against; built-ins are
  read-only and cloned to edit (`MODEL.md` §4).
- **Pure TypeScript engine, tested against published tables.**
- **Station units inside** (m, in, psi, gpm; laws convert their own published
  constants), other display units at the screen's edge.

**Change:**

| What | Why | Now |
|---|---|---|
| Ideal pressure-source pump | Pump capacity can't be shown | Trucks as data, with a capacity envelope, outlets and a governor (§6) |
| One generic nozzle | Smooth bore vs fog needs real types | Nozzle kinds and reaction (§7.2) |
| `line.ts` hard-codes one topology | Every new element breaks the closed form | Element laws + a generic solver; the closed form becomes a test oracle (§7.1) |
| Wye as the next milestone, lessons as the structure | The product is a playground of lays | Playground first; branching comes with trucks (§10) |
| No screen in this repo | The V0 screen stayed in fd-app behind a login | Standalone static app here (§9) |
| fd-app references in PLAN | Those files aren't here; the import rule was unenforced | `tests/boundaries.test.mjs` enforces it |

## 4. Product shape: the scenario document

Everything on screen is one **scenario document**: plain JSON with a schema
version, naming the truck, the elements, their connections, valve and nozzle
settings, heights, and the method. The solver reads it; the views draw it;
nothing else holds state that matters.

That one decision gives:

- **Presets** ("start from 1410 bifurcada") instead of a blank canvas.
- **A/B compare:** duplicate, change one thing, show both.
- **Share links:** the document encoded in the URL.
- **Undo:** edits are commands on the document.
- **Lessons, if ever wanted:** a preset plus a few lines of text. No separate
  system.

The document stores hydraulic facts (lengths, diameters, heights) plus a
few per-element drawing annotations (`runM`, `headingDeg`, `lengthFree`,
`floorHeightM`, nozzle `pattern` and `aimDeg`) that travel with the lay and that
`compile` ignores (ARCHITECTURE.md D7). Moving something on screen never changes the
hydraulics.

**Evolving the format.** Strict on purpose, because documents leave the app
(links, files). Additions are new optional fields with defaults, so old
documents parse unchanged; a change of meaning bumps `version` and adds one
migration function from the previous version, so old links keep opening.
Documents are shared since 2026-10-18 (links, copied text): from then on
a change of meaning needs its migration, so links already sent keep
opening.
Data-collection CSV templates (`data/templates/`) and sourced equipment
reference CSVs (`data/catalog/`) are not this schema: their columns can be
added at any time. Catalog rows retain their manufacturer source and may be
incomplete where a published spec is missing; they are reference material,
not imported directly at runtime. A verified subset of nozzle rows is
compiled into the engine catalog (MODEL §3.5); incomplete rows stay reference-only.

**Element ids (owner, 2026-11-27):** every part of a lay (hose section,
nozzle, wye, discharge) carries a stable id, unique in the document. The
field is optional: a document without ids gets them from the parser,
deterministically from position, so an old link always opens to the same
ids. Selection, results, edits and exercise assignments refer to parts by
id (`ARCHITECTURE.md` §5.2).

**Tank level is not a document fact (owner, 2026-11-27):** the document
keeps the tank's capacity and starting level. The level while the clock runs
is the sitting's run state: it never writes the document, autosave or undo,
and a reload or shared link starts from the starting level
(`ARCHITECTURE.md` §5.5, D2).

Reach is kept separately in `data/catalog/nozzle-reach.csv` (2026-10-22):
one row per published flow/angle/condition measurement, with blank fields
where the source does not state them. Do not infer a missing angle from
another row. The use case came on 2026-11-02 (owner: draw the stream): a
fit to the 100 psi straight-stream rows, MODEL §3.14; other rows stay
reference.


**Floor height (2026-10-16):** optional `floorHeightM` (absent: 3 m), the
building's floor-to-floor height: the canvas's floor lines, snapping and
"piso n" labels. Drawing only; the hydraulics use heights in metres.
## 5. Views and drawing rules

**Floor numbering (owner, 2026-10-19):** the street floor is **piso 1** and
the floor *h* metres up is piso *h* / `floorHeightM` + 1 — the Chilean usage,
not the European "planta baja" with "piso n" above it. The canvas's height
axis, the drag labels and the inspector's Altura note all follow it; the
hydraulics keep elevations in metres (the "Floor height" field, §4).
**Not a setting** (owner, 2026-10-19): it is the station's vocabulary, like
metres and gpm. The labels add 1 to the stored floors-above-street count, so
if the app is ever used where "planta baja" is the ground floor, that becomes
an Ajustes › Vista display option (remembered per browser, like units), not
geometry.

- **Side view = the editor, every line (owner, 2026-10-17).** Distance
  along the hose horizontal, height vertical; dragging the nozzle up writes
  its height. A branched lay draws all its lines: one edited line on top,
  the others in lanes from their wyes (`UX.md` §2).
- **Top-down view: backlog, bottom (owner, 2026-10-17).** Connections, not
  geography (hose length a number on the hose). With every line in the side
  view it adds little until lays grow large (many lines, nested wyes). A
  working version is parked on the `backlog/top-down-view` branch.
- **3D is a long-term goal (owner, 2026-10-27),** superseding the earlier
  blanket exclusion. A top-down plan remains a 2D view; adding it does not
  require a 3D renderer. Views must share the scenario's physical dimensions
  and elevations rather than deriving hydraulic inputs from screen pixels.
  2D and 3D should eventually coexist, both drawn from the same engine
  results and the same lay (owner, 2026-12-22). A lay in 3D also needs a
  left/right position for each hose: the optional `headingDeg` (ARCHITECTURE.md
  D9), which the 3D view fills in itself when the document has none. The 3D
  street is `UX.md` §11, merged on 2026-12-25 beside the side view, which
  stays (owner).
  The owner wants spatial exercises that help firefighters internalize
  required flow from affected area and reason about choosing 2½″ or larger
  hose. This gives a floor-plan view a new purpose beyond the parked
  connection diagram; its scope and implementation order remain open.

Drawing rules:

- **Hose thickness = diameter.** Physical size, so it's honest.
- **Pressure = gauges** (needles, psi), at the pump outlets, the nozzles and
  anywhere tapped.
- **Flow = moving water** (particle speed and density, gpm). Flow and
  pressure never share an encoding.
- **Pressure budget** bar for the selected path.
- **Pump × system curve** chart: the operating point where the pump's
  capacity meets the lay's demand. One picture for flow, friction,
  elevation, nozzle type and capacity.
- **Geometry in plain TypeScript.** Positions, scales and paths are pure
  functions in `src/lib/geometry/`; components only render their output.
  This keeps the logic testable under `node --test` and a framework switch
  limited to the components.
- **Performance:** SVG for the lay (tens of elements, crisp, touchable,
  accessible); particles and stream drops are dashed SVG paths animated by
  the Web Animations API outside the framework (`water-motion.ts`), a few
  elements whatever the flow. They are off under `prefers-reduced-motion`.

## 6. Trucks

A truck is a data file (`data/apparatus/*.json`), not code:

**Profile workflow (owner approved, 2026-10-26):** choose a generic built-in,
clone it, and save named local profiles with 1–8 outlet names and diameters,
the existing ideal or Waterous CX family pump model, and optional tank
capacity. Applying copies equipment values and the name into the scenario;
later profile edits never change that snapshot. Existing lines stay attached
by outlet position; removing an occupied outlet is blocked. Applying keeps
requested pressure, starts new outlets closed, pauses the clock and fills a
configured tank. Unknown capacity removes finite-volume tracking. M11-5
calibration remains separate; this adds no hydraulic law.

- **Pump:** rating points (NFPA: 100 % flow at 150 psi, 70 % at 200, 50 % at
  250; review §11 [E10]) defining a capacity envelope; maximum pressure.
- **Outlets:** size, preconnect or not, each with a discharge valve that can
  be partly closed ("gated").
- **Intakes and supply:** tank volume, tank-to-pump line flow limit; later
  hydrant and open-water drafting (§7.3a).
- **Control:** pressure governor (holds a set-point until the envelope) or
  RPM mode (pressure moves with flow).

What it shows: one pump gives one pressure, so lower-pressure lines are gated
down; opening an outlet makes the pump pressure sag in RPM mode, or the
governor hold it until capacity runs out; the tank empties at the current
flow.

**On screen (owner, 2026-10-16):** the truck lives in the pump's detail, the
panel body shown when the truck is selected (UX.md §4: one panel, the pump
header always above it), in this order: **Camión** (pick a truck
file; built-in trucks are read-only and "Clonar" makes an editable copy, the
same rule as methods), **Bomba** (the header's pressure, apply required and flow,
plus its share of the pump's capacity and the pump × line chart), **Control**
(pressure governor or RPM mode only, for now: no relief valve, which would
need its own law in `MODEL.md` first), **Descargas** (each outlet: size,
fittings, valve open or shut, which line it feeds), **Abastecimiento** (tank,
time left). The panel's structure ships with the polish (Bomba and one
discharge, with what the engine has today); each M3 section joins it when
its engine work lands, never shown greyed out before.

M11-5's pump plate is now known (Waterous CXVC22C, 1500 gpm; see below).
M11-1's pump plate is still wanted. The initial generic 1000 gpm proposal
was superseded by the sourced Waterous CX family model (§10f). The current
three-outlet arrangement is explicitly generic, not a station truck file.

**The owner's truck (owner, 2026-10-16, from memory).** A Spartan Metro
Star pumper of the CGBVP fleet: 70 units (56, then 14) built by Spartan ERV
around 2013–2014. **Pump: Darley, 1250 gpm**, model not stated (Gestión,
2013, "Empresa Spartan ERV dotará a bomberos peruanos 70 autobombas"; a
press article, not a spec sheet). Its NFPA 1901 points follow from the
rating: 1250 gpm at 150 psi, 875 at 200, 625 at 250. Not found in any
source (2026-10-16 search, English and Spanish; Spartan's Peru brochure is
generic marketing): the tank size, the deck gun, and the intake and
discharge layout, so the table below stays the owner's memory. Not to be
confused with the 2021 Pierce pumper for Peru (Navistar, Waterous 1250 gpm,
1000 gal, foam), a different apparatus. Next sources: the SEACE
procurement for the 70 units, or the unit's own pump plate.

| | As remembered |
|---|---|
| Intakes | 2 × 6″ and 2 × 2½″, one of each per side |
| Side discharges | 2 × 2½″ per side (4) |
| Preconnects | 2 × 1½″, on top |
| Deck gun | 1, on top; 2½″ remembered, may be larger |
| Rear discharge | 1 × 2½″ |
| Tank | 1000 US gal |

This was the proposed first built-in truck file and pump close-up layout
(UX.md §10.6): 8 discharges, 4 intakes. Its unverified details remain
reference-only; the current generic outlet arrangement makes no such claim.

**M11-5 (owner handoff, 2026-10-24).** Distinct from the remembered
Spartan/Darley record above, which is not evidence for this unit. Pump:
**Waterous CXVC22C**, nominal **1500 gpm**, gear ratio **1:2.27**, governor
**2400 rpm**. Plate points (engine rpm): **1526 gpm @ 150 psi, 1657**;
**1050 @ 200, 1807**; **752 @ 250, 1920**. They are separate operating
points at different engine speeds, not one fixed-RPM curve. Ports (owner correction, 2026-11-06): **front bumper 1 × 1½″ discharge;
2 × 1½″ crosslays; pilot side 2 × 2½″ discharges plus 6″ and 2½″ intakes;
copilot side 1 × 2½″ and 1 × 4″ LDH discharge plus a 6″ intake**.
Total: **7 discharges, 3 intakes**, superseding the earlier eight-discharge
layout and unresolved LDH size. Tank:
**500 US gal** (owner confirmation, 2026-10-30). Still wanted for pump calibration: acceptance test or unit-specific Waterous
curve and clarification of speed/pressure definitions. Chassis and
hose/nozzle loads are outside the current pump-and-ports scope. Reference: `docs/reference/vehicles/m11-5/`.

## 7. Engine work, in order

### 7.1 Element laws + solver

Each element reports Δp(Q) (hose, coupling, appliance, nozzle, valve) or
p(Q) (pump). The equations are the steady-state, pressure-dependent,
conservation-based hydraulics of EPA's EPANET manual (`MODEL.md` §2); the
algorithm is separate. For a supported law the residual is continuous and,
in the supported regime, strictly monotone, so a **sign-changing bracket**
gives a unique root — the condition bisection needs (`MODEL.md` §2).
**Default lane:** a single path is solved by bisection on Q; a tree from one
pump by nested bisection. `solveAttackLine` stays as a wrapper and its
closed form as the test oracle. A one-source **diverging tree** (a wye,
independently gated branches, nested wyes) **is implemented** in the runtime
(`src/hydraulics/tree.ts`; `MODEL.md` §2). The future EPANET-style **Global
Gradient Algorithm (GGA)** is planned **only** for general networks (loops,
reconverging feeds, siamese feeds) and is **not implemented now**
(`MODEL.md` §2).

The **target-flow planning direction** (`MODEL.md` §2) is planned
on the same equations: evaluate `P_required(Q_target)` from the same budget
and, once pump limits exist (M3), solve the actual delivered flow the source
sustains — flow stays the output. Before the stepped `us-training` forward
solve ships, the solver must handle its no-root gap as an unsatisfied balance
rather than returning an exact root (`MODEL.md` §2, §3.10).

### 7.2 Nozzles

- Smooth bore by tip size (Freeman: Q = 29.7·d²·√NP).
- Fixed-gallonage fog (today's nozzle).
- Automatic fog (holds its set pressure over a flow range).
- Reaction: 1.57·d²·NP for smooth bore and 0.0505·Q·√NP for fog (TFT;
  review §8).

### 7.3 Pump and truck (§6)

Envelope, outlets, discharge valves, governor modes, tank.

### 7.3a Pump supply from open water (owner, 2026-11-22)

Future supply work includes drafting from a pool or other open water source.
A proposed first exercise uses one primed pump, one hard-suction line with a
strainer, and an existing discharge lay. Vary the lift from the water surface
to the pump and the length or diameter of the suction line. Show the resulting
intake pressure, discharge pressure, and delivered flow. The intake model can
also support a pressurized supply, such as a hydrant, once its source curve is
adopted.

Use a steady-state solve for the first exercise. Before adding laws to
`MODEL.md`, verify the pump curve's pressure basis, suction-line loss data,
and the supported drafting envelope for the selected equipment. The CX family
curve alone does not establish M11-5 drafting performance. See the
[drafting and cavitation review](manual-summaries/hydraulics/cgbvp-hydraulics-review.md#10-priming-drafting-suction-height-and-cavitation)
and [Waterous pump guidance](https://www.waterousco.com/news/pump-specification-guide/).

### 7.4 Branching

Wyes, siamese, reducers and couplings. The default (`physical`) uses the
actual device's ΔP–Q curve when one is adopted, else the Colorado
allowances, labelled (owner, 2026-10-15; `MODEL.md` §3.10). `cgbvp-2019` (fixed losses, p. 45: 5/10/25/40 psi) and `us-training`
(the Colorado chart's stepped rule, `MODEL.md` §3.10) are training
**conventions**. The stepped rule is a discontinuity: a forward-flow
simulation must report a gap where no root exists rather than silently
returning one (`MODEL.md` §2, §3.10). **In-line fittings (reducer, adapter,
valve) come first, before branching** (§11, decision 5): they are a series
loss and need no tree solver.

### 7.4b Standpipes

Fit the series and tree solvers in levels:

1. **Outlet as the source** (with M2): the fire-floor outlet is a
   fixed-pressure source; heights are measured from it. Needs nothing new.
   Showcase preset: **high-rise, smooth bore vs fog** — at the outlet
   pressure a standpipe gives, a 50 psi smooth bore reaches its flow and a
   100 psi fog nozzle falls short of its rating; turning a selectable fog
   down trades away the flow. Include low-pressure fog (50/75 psi) so the
   comparison is fair. Stream reach and coherence: manufacturer data or a
   labelled qualitative comparison, never a ballistic claim (review §14).
2. **Whole system** (with M4): engine → supply → FDC (appliance loss) →
   riser (a section with a large rise and a steel-pipe law, Hazen–Williams,
   as NFPA 13/14 use) → outlet → hose → nozzle.
3. **Pressure-reducing valves** (with M4): downstream pressure =
   min(set-point, incoming − loss). Depends on upstream pressure, so the
   solver walks the line forward; still monotone in Q, so bisection holds.
4. **Several sources** (with §7.7): two engines on the FDC, a building
   fire pump boosted by an engine.

Outlet design pressures (NFPA 14, by edition) and any fire-service
standpipe allowances are cited before they are used, never from memory.

### 7.5 Kinks: out of scope

Dropped (owner, 2026-10-14): no published source gives a kink's loss.

### 7.6 Extinguishment

Its own folder (`src/extinguishment/`), never imported by the hydraulics.

**Current priority (owner, 2026-10-29, status assessment):** pursue flow and
hose-choice learning together with correctness, equipment fidelity and
usability of the existing simulator. These are the confirmed goals for the
next assessment and recommendation. Obstacle-aware deployment is not the
selected immediate priority. This supersedes the obstacle-first proposal as
the assessment direction; a specific feature implementation sequence remains
to be agreed. The real-phone walkthrough remains deferred.

**Learning goal (owner, 2026-10-27):** help firefighters memorize and
internalize the area-based required-flow convention and develop judgment
about moving to 2½″ or larger hose. Eventually support spatial/3D views
(§5). This is a learning goal, not adoption of a universal area-to-diameter
threshold or a new extinction law. The existing NFA scope and distinction
between reference demand and solved delivered flow still apply.

**Draft implementation plan (2026-10-29):**
[Floor area, required flow and hose selection](PLAN-fire-flow-training.md)
proposes a rectangular plan, estimate/reveal practice and assigned-line flow
comparison first, followed by spatial routing and eventual 3D. It is a draft,
not a replacement for the current delivery sequence.

**Deferred (owner, 2026-10-29):** area/flow training, spatial routing and 3D
wait behind the hydraulic quality pass and station walkthrough. Start with
particle motion and flow-state readability, then verify representative lays
and equipment limits. Quality means trustworthy behaviour within supported
scope; implementing every future hydraulic law is not the entry requirement.

**Quality pass completed within supported scope (2026-10-29):** particle
timing/state checks followed by [24 numerical scenarios and browser operating
checks](HYDRAULIC-QUALITY-PASS.md). Corrected local-flow captions, derived
smooth-bore rating displays, mobile downhill credit and short tank endurance.
No hydraulic laws changed. **Subsequent owner decision (2026-10-29):** defer
the actual station-phone walkthrough; preserve its checklist but remove it
as a prerequisite for further development. The area/flow training draft can
now be considered as the next feature; implementation is not yet requested.
3D remains later work.

**Reassessment proposal (2026-10-29):** following the owner's question about
physical obstacles, the [training draft](PLAN-fire-flow-training.md#1-outcome-and-first-release)
now proposes a shared spatial document and a minimal one-floor wall/doorway
routing slice before area/flow practice. Current geometry supports hose
length, straight-line reach, slack and elevation, not obstacle-aware routing.
The proposal distinguishes route length from installed hose length and
geometric corners from hydraulic fittings. It is not yet implementation
authorization; the phone walkthrough remains deferred.

- Water heated 20→100 °C and boiled absorbs ~2.6 MJ/kg, so ~160 kW per gpm
  at full vaporisation. No measured fireground application efficiency has
  been verified; the common 0.2 is Särdqvist 1996 pp. 55–56, an assumption
  on a 10.8 MJ/kg (3.6 × 3) flame-extinction capacity, not the 2002 book and
  not a 20% evaporation/contact fraction. Any η must be an explicit scenario
  assumption or a narrowly matched measurement, **never a default**
  ([audit](../reports/Water%20application%20efficiency%20audit.md)).
- **Engine built (2026-10-23, math only).** `referenceCoolingCapacityKw`
  returns the full-vaporization reference; `compareHeatReference` requires an
  explicit assumed or sourced η with provenance and compares powers only. No
  screen wiring, fire presets or extinguishing verdict.
- The message: flow sets the cooling capacity; pressure moves the flow and
  shapes the stream.

**Feasibility (2026-10-15; engine built 2026-10-23):** cheap. It needs only
the nozzle flow Q that `solveScenario` already returns, nothing from M2–M4:
one engine file, one test against hand arithmetic, one card ("Extinción")
with a fire-size picker and a bar *capacidad de enfriamiento vs calor del
fuego*. Paired with the selectable nozzle (ring down: pressure up, flow down)
it shows the message with today's line. What blocked it was sources, not code;
the η/fire-load selection and the screen remain.

Options for the law, not exclusive (a method bundle can pick one):

| | Law | Needs before shipping | Fits |
|---|---|---|---|
| A. Heat balance | cooling = Q × 163 kW/gpm × η vs a fire's heat release (MW) | explicit η with no default (no measured fireground value; Särdqvist 1996 pp. 55–56 assumption, Barnett/Grimwood design factors); sourced HRR for each fire preset | `physical` |
| B. Fire-flow convention | required gpm from fire size: NFA (area ft² / 3 × fraction involved); Iowa (volume ft³ / 100) not planned | NFA verified against its publication (2026-10-16: NFA *Initial Company Operations* SM, SM2-28–30); no η | `us-training` / a training label; a "caudal requerido" mark on the flow gauge |

Out of scope either way: time to knockdown, fire dynamics, quantified reach
or droplet size (qualitative labels only). Never present pressure as
irrelevant.

**Decided (owner, 2026-10-15; §11 decision 8):** B first, NFA only; A
later beside it; right after §10c's polish, ahead of M2–M4.
**Engine only now (owner, 2026-10-16):** the NFA fire-flow law and its
delivered-vs-required comparison ship in `src/extinguishment/` on their own,
with the screen's visuals (the "caudal requerido" gauge mark, the fire-size
picker) **deferred**. No UI or scenario wiring yet.

### 7.7 Two pumps

Relay and a siamese fed by two engines. This needs the general network
solver (PLAN §6, global gradient algorithm).

## 8. Aerial module (later)

A second engine (`src/aerial/`), same rules: plain TypeScript, tested, every
constant sourced.

- **Shows:** overturning moment (boom weight, tip load, nozzle reaction,
  wind) against restoring moment about the outrigger line, as angle,
  extension, load and spread change.
- **Authority:** the manufacturer's load chart, drawn as the real limit.
  Structural limits usually govern before tipping, so a simplified tipping
  point is **never** presented as an operational answer. Labelled as a
  teaching model.
- **Link to hydraulics:** the ladder pipe's nozzle reaction comes from the
  hydraulics engine.
- **Reference evidence (imported 2026-10-24):** PLT-11 handoff v3 is in
  `docs/reference/vehicles/plt11/`: Simon-LTI **HT3S-85**, 85 ft nominal,
  86.4 ft maximum platform elevation, 80.7 ft maximum horizontal reach,
  −4° to +75°, a transcribed load chart (with the wet-platform 250/500 lb
  conflict preserved), and the four pump-plate points. Still needed: the OEM
  aerial manual, exact section/turntable/stabilizer dimensions, the
  pump-to-waterway plumbing and bore, and the monitor model/tip.

## 9. Stack and layout

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript | Browsers run it natively; the solver needs microseconds, so WebAssembly languages add size and buy nothing. Keeps the tested engine as is. Most AI-assist examples. |
| UI | Svelte 5 (runes) + SvelteKit, `adapter-static` | Fine-grained updates and built-in motion suit gauges and sliders; less code than React. Risk: AI writing Svelte 4 syntax. Mitigation: the AGENTS.md rule, and Svelte's `llms.txt` docs. |
| Drawing | SVG for the lay and its moving water (Web Animations) | §5 |
| Offline | Installable web app (PWA) | Home-screen install on tablets; no app stores |
| Hosting | Any static host (e.g. GitHub Pages) | Public hosting brings back PLAN §1's licence question |
| Tests | `node --test` for engines; a test per preset that it solves to the numbers its notes claim | |
| Not now | Workspace/packages, React, XYFlow, chart libraries, WASM | Add only when a second consumer or a measured limit needs one |

```
src/
  hydraulics/      engine (existing); imports only itself
  extinguishment/  later; imports nothing from the app
  aerial/          later
  lib/             Svelte: views (TopDown, SideView), parts (Hose, Nozzle,
                   Gauge), canvas particles, scenario store, units display
  routes/          SvelteKit pages
data/
  catalog/         sourced nozzle and monitor reference CSVs
  apparatus/       truck files
  presets/         scenario documents
tests/
docs/
```

**[Architecture: current state, target and migration](ARCHITECTURE.md)**
(revised 2026-11-27): element ids, the document → network → solution
pipeline, where each kind of state belongs, and the migration order. This
section fixes the stack; that document fixes the tiers and module boundaries.
The source tree sketched above predates it.

Language: code and docs in English, UI in Spanish, with CGBVP terms (pitón,
paño, bifurco, desnivel).

## 10. Milestones

| | Delivers | Shows |
|---|---|---|
| **M0** ✅ | Roadmap; import-boundary test; Node pin | — |
| **M1 Foundation** | SvelteKit static app; scenario document v1; element laws + solver (7.1); one truck outlet → hose → nozzle; top-down and side views; gauges; particles; pressure budget; units; share link. | Flow vs pressure, friction, elevation |
| **M2 Nozzles** | Nozzle kinds and reaction; A/B compare | Smooth bore vs fog |
| **M3 Trucks** | Truck files, capacity envelope, several outlets with valves, governor, tank; pump × system chart | Pump capacity |
| **M4 Branching** | Wyes, appliances, couplings; presets from station maniobras | Diameter and couplings in real lays |
| **M5 Extinguishment** | §7.6: NFA fire flow first (after §10c, ahead of M2), heat balance with an explicit η basis and no default | GPM extinguishes |
| **M6 Aerial** | §8 | Tipping margin vs load chart |
| Later | Two pumps (7.7), hydrant and drafting, station data from fd-app, lessons as annotated presets | |

## 10b. Course correction (owner, 2026-10-15)

The first side view was a viewer of a fixed scenario; the owner's test
found it barebones (fiddly drag, no typed pressure, a checkbox for the
nozzle, nothing to add). M1 now leads with **editing**: an inspector for
the tapped element with typed fields and ± steps, add/remove sections,
hose size and length, nozzle model and rating, heights by floor, a pump
panel, and the nozzle's bale worked by tapping it. Deferred, additive
later: **routes** (stairs, window hoist; hydraulically only height and
length matter, so a route is drawing data plus the length it implies),
dragging pieces from a toolbar, and a visual-only **line-charging**
animation (a water front at the solved velocity; not a transient model).

## 10c. Polish before new laws (owner, 2026-10-16)

Next work polishes the app around the laws already implemented (hose
friction, elevation, fixed-orifice and selectable nozzles). Deferred until
then: partial valve openings (nozzle bale part-open, pump push-pull
discharge valves; a new law `valve.partial`, Q = Cv·f(x)·√ΔP, generic curves
labelled illustrative unless a manufacturer source is found), pump capacity
and automatic nozzles. **Branching is pulled forward (owner, 2026-10-16).**
Against the deferral above, the owner asked for wyes, independently gated
branches and nested wyes now, not at M4: a one-source diverging-tree solver
covers them (`src/hydraulics/tree.ts`; `MODEL.md` §2), so decision 5's
"in-line fittings first, before branching" ordering no longer holds the work
back. The M4 milestone row keeps the rest of branching (siamese feeds,
station-maniobra presets).

## 10d. Reactions and the open hose end, then trucks (owner, 2026-10-17)

Next, ahead of the rest of M2: **every nozzle's reaction**, smooth-bore tips,
and an **open hose end** (the nozzle removed; the line flows through its
coupling). All three are fixed orifices to the solver; the new laws are in
`MODEL.md` §3.4, §3.4d and §3.6. Then **M3**, with two choices made:

- **Water use:** a readout (total flow, time left in the tank at this flow)
  **and an optional running clock** that drains the tank at the current flow;
  at empty the pump runs dry and the lines stop. A teaching clock, not a
  transient model: each instant is the steady solve.
- **Supply:** the **tank first; the hydrant after**, once its curve is
  checked (the form is now printed by [E16], `MODEL.md` §3.9).

## 10e. Backlog (owner, 2026-10-17)

Agreed, in this order; each is usable on its own. Before M3 unless noted.

0. ✅ **A sandbox feel for wyes** (owner, 2026-10-17, ahead of item 2): place a
   **bifurco or trifurco at any coupling** ("Bifurco aquí", "Trifurco aquí"),
   the hoses after it becoming one outlet and the others left **empty**;
   empty outlets are connected later. An empty outlet's gate opened **flows**
   through the port, an open end (owner: "It flows"), a mistake made visible.
   The three-way split is a **device** (bifurco 2 outlets, trifurco 3), not a
   free number of outlets (owner). Removing a wye with one connected outlet
   rejoins that line. MODEL.md §2 "Devices and empty outlets".

0b. ✅ **The "Piezas" strip** (owner, 2026-10-18: "Cant find the toolbox";
   the "Añadir … al final" buttons felt wrong): a strip on the canvas's left
   edge, a tray on the phone; pick a piece, tap a lit spot (UX.md §2
   "Pieces", `src/model/commands/pieces.ts`). Hoses, wyes, nozzles and an eraser.
   Adding and removing left the panel (owner: buttons there "feel really
   awkward"). **Deferred:** dragging a piece from the strip (it would reuse
   the same spots; tap-then-tap is the phone's way anyway) and fittings as
   pieces. Accesorios automáticos stays, on by default (owner, 2026-10-18);
   an adapter piece is for when it is off. Spots on every drawn line, not
   only the edited one: ✅ (owner, 2026-10-18, §1 "A sandbox").
   **Next, the blocks that are rules rather than physics.** The engine
   refuses these, so each enters MODEL.md first: a wye straight on the pump
   outlet, a pump with no hose (an open discharge), and a wye whose outlets
   are all empty.

0c. ✅ **Ajustes: settings, not buttons** (owner, 2026-10-18). Choices about
   the whole simulation leave the panels for a ⚙ dialog (UX.md §4):
   Escenario (Método, floor height, Accesorios automáticos) is saved with
   the lay, and Vista (Comparar con, gauges, true thickness) is kept per
   browser. The Línea panel keeps only the name. The floating toolbar no
   longer adds or removes pieces; the context menu still does.
   "Ajustar" became **"Presión ideal"** (owner, 2026-10-18): a reading
   that turns green when the pump is there, with a tick on the dial; a
   tap still sets it (UX.md §2 "Pump header").

1. ✅ **Power split for the whole lay** ("¿En qué se gasta lo que entrega la
   bomba?"): where the pump's work goes, adding across lines (`MODEL.md`
   §3.8, `power.split`). The per-line pressure split can't be totalled; this
   can. Shown as percentages first, with power explained in plain words
   (flow × pressure) and the hp / kW figure secondary, since the station's
   course teaches pressure, not power (owner, 2026-10-17). Its stream share
   is the lay's efficiency. Built: branched lays only; a single line's split
   equals its pressure split, so Conceptos gives the pump's power instead.
2. ✅ **Copy / paste a scenario, then share links** (M1's last feature): the
   scenario JSON to the clipboard and back through `parseScenario`, then the
   same document encoded in the URL. Bug reports carry the exact lay.
   Built 2026-10-18 in the Escenario menu (UX.md §4). A link carries only
   the lay, not the viewer's Vista settings (owner). The fragment is
   `#e=` (deflate-raw, base64url; about 600 characters for a three-way lay)
   or `#j=` where the browser can't compress.
3. **Before / after deltas — backlog (owner, 2026-10-24)**: after a change, "+12 gpm · −8 psi fricción"
   for a moment, or a result pinned as "antes" to compare against.
4. **Desktop keyboard**: Delete removes the selection (✅ 2026-10-18, with
   removing in place, UX.md §2 "Pieces"), arrows nudge a
   coupling, Tab steps through the parts (Ctrl+Z / Ctrl+Y exist).
5. ✅ **"Mis líneas"** (2026-10-26): named local copies, rename/duplicate/delete
   with deletion undo, autosave, and JSON file export/import beside presets.
6. **Display units — built 2026-10-27**: bar, L/min, ft at the screen's edge (M1), including controls, canvas labels and chart axes (§10i).
7. **Leader lines** from a lifted gauge to its coupling (crowded phone
   views).
8. **UX-05 and UX-06** (`UX.md` §10.7): the toolbar past the canvas edge
   at 1024 px; the pressure bar's faint labels.
9. ✅ **Welcome tour** (`UX.md` §8.4; built 2026-10-18; a new one, done by hand and without Driver.js, 2026-12-26).
10. ✅ **Pressure split back in view** (owner, 2026-12-23): built as the bar that closes the
    street, always visible and on trial, instead of the option below (`UX.md` §6, "The
    results"). What was asked first: an overlay you can switch on. The bar
    `¿En qué se gasta la presión de la bomba?` left `Tendida` with the drawer, whose
    list shows the same losses as numbers. The owner misses the proportion at a
    glance: bring it back as an option in `Vista`, off by default. The old one is
    `BudgetBar.svelte` in commit `a912ea9`. Not before `Panel de bomba` is finished.
11. **What to take from `feat/greenfield-upgrade`** (reviewed 2026-12-23, not approved):
    fixes first, then browser tests, then its redrawn screens one at a time
    (`GREENFIELD-REVIEW.md`).
12. **The operator's panel: built** (`/operador`, 2026-12-30; UX.md §12). Learn to operate,
    where `Panel de bomba` is to understand. The owner left the choice of controls open
    ("whatever you consider standard or vanilla pump controls"), so it has what nearly
    every midship pumper has: pump shift, tank to pump, gated intake, primer, governor with
    RPM and pressure, idle, tank fill and one lever and gauge per outlet. It shows only
    what a real panel shows, and the crews answer by radio. The controls with no model are
    left out, the relief valve among them: a governor does its job. It is a window on the
    same simulation as the other tabs (owner, 2026-12-30: "each screen should be just a way
    to interface with the underlying simulation"), never a copy. Five practices check
    themselves. To verify with an
    operator: the idle speed, the priming time and the wording.

Then M3 as decided in §10d (truck, envelope, tank with its clock, several
discharges with a flowmeter readout each, the pump × system chart; the
hydrant after). Further back: the rest of M2 (automatic nozzles, the A/B
compare), routes and obstacles (§10b), the top-down view (§5, parked).

**Where it stands (2026-12-27).** The redesign is finished and public. Next is a test with
people; the order after it is a proposal, and what the test finds can change it.

1. **Test with 3 to 5 firefighters**, about 15 minutes each, on their own phones, with
   someone who watches and does not help, at https://hidraulica.ninuapp.com (saved lays stay
   with the address they were made on). Four tasks: open it for the first time; build a
   lay they use and find its pump pressure; get the nozzle's pressure back on the fourth
   floor; open a second outlet and explain what happened to the first line. The sheet is
   `docs/testing/hoja-de-prueba.html`: print it from a browser, one page per person.
2. **Fix what the test finds.**
3. **Release notes.** The site has the redesign, but `Novedades` does not tell it yet.
4. **The operator's panel** (item 12): built 2026-12-30. An operator still has to check it.

**Next, small** (owner, 2026-12-30: "add to main branch backlog"; not built).

1. **The demo video, published.** The vertical one is made (26 s, Spanish, captions and, since
   the owner asked on 2026-12-30, a voice): a second line opens, the first loses its stream,
   and the governor brings it back. `tools/demo-video/` makes it again from the local build:
   `script.json` is what it says, `voice.py` speaks it with an open voice on this computer,
   `record.mjs` drives the real app and films it. Only the voice is synthetic; the picture is
   never generated, which would invent gauges and numbers. A few seconds of a real crew at a
   real panel would open it best, with the company's permission. If people share it, a
   horizontal one of 60 to 75 seconds for YouTube follows, then English with `/en/pump-panel`.
2. **`/hidrante` and `/piscina` on the one simulation.** They still solve a fixed rig of their
   own. They start from the open lay's hydrant or pool, if it has one, and `Usar en mi
   tendida` puts it back as one step that can be undone.
3. **To decide:** whether the other AI training crawlers stay out (decision 4 in §11). Letting them in
   would make the simulator better known to assistants; what they take cannot be taken back.

**Your own truck, and Ninu** (owner, 2026-12-28; not built, after the test). The simulator
is one of a suite. A person signed in to Ninu sees their station's trucks here with no extra
step; everybody else has generic equipment, and it all still works without an account or a
signal. The suite's side is in Ninu's `PLAN-plataforma.md` §8. Here, in this order:

1. **`De tu camión`**: `Agregar pieza` shows first what the chosen truck carries, and a QR
   opens the simulator with a truck. Arriving with a truck asks `Tendida nueva` or `Usar en
   la tendida abierta`, so it never erases work. M11-5 is the first.
2. **The pump's plate** of any truck. Its law enters `MODEL.md` first.
3. **Deck guns** as a piece, with their loss.
4. **The trucks from Ninu**, when Ninu has their data. The lay keeps a copy of the values, as
   today. A nozzle whose model Ninu does not know says so and asks; it is never guessed.

**Comments** (owner, 2026-12-28). `Ayuda › Enviar comentario` (`UX.md` §6) sends to
`app.ninuapp.com/api/public/comentarios`, one inbox for every simulator; Ninu tells the owner
and lists them. Built here and in Ninu, and off (`availability.ts`, `comments`) until Ninu's
part is published: first Ninu's migration, then its app, then this switch.

Loose ends in `3D`: on a 568 px phone on its side the signs overlap, some shadows can stay
as they were after a part changes, and spare hose folds too tightly.

## 10f. Next delivery sequence (owner, 2026-10-24)

This sequence supersedes §10e's immediate ordering. The next deliverable is
one smooth workflow: **build a branched lay → operate it → understand the
result**. Improve the existing app directly, with no mock-ups or general
redesign; verify remaining friction against the fixes recorded in UX §10.9.

1. **Focused UX and flow readability.** Check adding and connecting pieces,
   selecting equipment, operating the bale/ring and adjusting pump pressure.
   Fix camera/panel interference and keep the selected equipment and its
   readings visible on the phone. Include particle improvements here, before
   equipment integration: communicate water movement and closed/dry states,
   keep pressure on gauges and volume flow in the gpm readout, and do not
   equate particle speed with volume flow across different diameters. Check
   the full workflow in a browser at 390 and 1024 px and capture screenshots.
2. **Real fixed/selectable nozzles — first set built 2026-10-24.** Integrate a small sourced subset of
   the reference catalog using existing supported laws, with matching art,
   actual settings, ratings and inlet sizes. Distinguish nominal settings
   from delivered flow, label off-rating approximations, and retain the
   equipment values in shared scenarios. Add comparison presets. Built:
   TFT GF3C2S/GF3D2S, Akron 17204001/48634028, source-linked ratings,
   stored inlet sizes, and the equal-length/equal-height G-Force preset.
3. **M3 trucks — CX family pump slice built 2026-10-25.** Capacity envelope, multiple discharge outlets, governor,
   tank/readout and optional clock, and pump × system chart. Preserve the
   distinction between pump plate operating points and a fixed-RPM curve;
   keep unknown equipment details explicit. Tank first, hydrant later.
   The owner selected a sourced CX family model ahead of a generic curve.
   Built: source selection, pressure governor/RPM controls, bounded curve
   solve for series and trees, operating-point chart and demonstration preset.
   Curve digitization and affinity limits are in MODEL §3.8. It is not an
   M11-5 calibration. Generic independent discharges and tank endurance/clock
   followed on 2026-10-26 (§10g). Verified truck-specific files remain next.

Before/after comparison is backlog (owner, 2026-10-24): existing branches
already support useful simultaneous comparisons; pinning a previous result
is not a prerequisite for real equipment. Personal saved lays ("Mis líneas")
are built (§10g). Automatic nozzles await verified operating behavior. Stream reach is drawn
from a fit to published data where it holds (MODEL §3.14, 2026-11-02). Neither blocks the sequence above.

## 10g. Operating and keeping a lay (built 2026-10-26)

- Independent pump discharges on a common manifold, with individual gates,
  pressure/flow readings, and hoses placed with Piezas. A generic three-port
  configuration preserves the existing lay on its first outlet; all outlets
  can be empty and reconnected on the pump-only drawing. No artificial wye
  loss is added. Numeric outlet settings travel with shared scenarios.
- Explicit tank capacity and remaining water, endurance from total delivery,
  a running teaching clock, pause/refill and empty-supply behavior. Clock
  pauses on hiding/loading and never restarts from a saved document.
- Named browser-local lays and autosave; rename, duplicate, delete/undo,
  file export/import. Links take precedence over the previous working lay.
- Four question/action presets for a second discharge, diameter, elevation
  and the selectable ring, plus explanations of pump operating limits.
- Install manifest/icons and a versioned service-worker cache of the static
  app, including lazy nozzle artwork. Personal lays can reopen offline.
- Exact dependency pins, including TypeScript and Node type definitions.

Truck configuration follows in §10h. Remaining M3 work is verified truck files and actual internal
plumbing/supply limits. M11-5's LDH bore is confirmed at 4″ (2026-11-06); its 500 US gal tank
was confirmed by the owner on 2026-10-30. Partial valves need their own
sourced law. Display-unit options and the other
remaining §10e items stay in the backlog; automatic nozzles, measured reach
and the aerial module are not prerequisites for this delivery.

## 10h. Configurable truck profiles (built 2026-10-26)

The pump's **Camión** tab chooses a generic built-in or a locally saved
clone. Profiles define 1–8 named outlet diameters, ideal/CX family pump and
optional tank capacity. Save and apply are separate; applying preserves
attached lines by position and refuses to remove occupied outlets. The
scenario carries numeric equipment snapshots and `apparatusName`, including
in exports, shared links and autosave. Old version-1 scenarios remain valid.
The generic definition lives in `data/apparatus/generic.json`; local copies
use `simulador.apparatus.v1`. Unreadable stored profiles are not overwritten.

Verified at 390 and 1024 px: clone/edit/save/apply/reload, profile edits
independent of the scenario, one-outlet conversion, line/gate preservation,
occupied-outlet protection and scenario export. M11-5 calibration, intake
plumbing and partial-valve laws remain open. Display units follow in §10i,
then a walkthrough on the actual station phone.

## 10i. Display units (2026-10-27)

Ajustes › Vista now saves independent psi/bar, US gpm/L/min and m/ft
preferences in `view.units.v1`. One app-side conversion layer uses the
engine's existing exact unit helpers. Numeric controls convert edits back
to station units; changing preferences never mutates a scenario or creates
an undo entry. Floor-height input no longer quantizes converted feet to
tenths of a metre. Readings, gauges, pressure budgets, curve axes, nozzle
choices, tank-flow readouts and canvas labels follow the selected units.

Source formulas keep their original units, explicitly labelled, with
pressure results also shown in the selected unit. Engraved equipment scales
stay in their original units; the adjacent operating readouts convert.
Diameters stay in inches, tank volumes in US gal, velocities in m/s, and
stored/shared scenarios remain in m/in/psi/US gpm. Hydraulic laws are unchanged.

Verified at 390 and 1024 px: switching units preserves the scenario exactly;
10 bar, 50 ft, 10 ft floor height and 400 L/min edits store their converted
station values; preferences survive reload. Production-build checks cover
multi-outlet readings against the engine, curve axes, tank-flow labels and
the selectable nozzle (227 L/min still selects the original 60 gpm setting).
The numerical tests, type-check and static build pass.

Deferred by owner (2026-10-29): the [real-phone walkthrough](PHONE-WALKTHROUGH.md), a manual checklist
with an owner feedback template (requested 2026-10-27), not new automated
tests or a replacement for the in-app tour. Separately collect the missing
M11-5 pump-curve evidence for calibration (LDH confirmed at 4″ on 2026-11-06); the tank is
confirmed at 500 US gal (2026-10-30).

## 11. Decisions (owner, 2026-10-14)

**Next release approved (2026-10-25).** Complete multiple independently
operated pump discharges, explicit tank endurance and an optional teaching
clock; add local autosave and named personal lays with file import/export;
give presets a question and action, clarify pump limitations, and support
installation and offline reopening. Follow §10f's existing UX and equipment
work. Generic outlet arrangements and user-entered tank capacity must not
claim M11-5 calibration. Existing share documents remain compatible.
Automatic nozzles, reach and the aerial module remain later work.

1. **Kinks:** out of scope (§7.5).
2. **Equipment:** built-in default specs (generic truck, hoses, nozzles),
   editable in the app; a user's edits live in the scenario document. Linking
   to fd-app's station data comes later. Every built-in names its source, or
   says "generic" when it has none.
3. **Method:** the default is the simulator model (`physical`, legacy id), a
   source-based descriptive default ("Modelo base"; `MODEL.md` §4).
   Selectable: `physical`, `cgbvp-2019`, `us-training` (Colorado DFPC 2020)
   and user-defined methods — **planned design**, not runtime state (only
   `physical` and `cgbvp-2019` are implemented). A second, optional slot
   compares against any other method; built-ins are read-only and cloned to
   edit (owner, 2026-10-15; replaces "CGBVP always the reference, never
   selectable").
   **Every number the app shows can name its source** (`references.ts`
   SOURCES; a "Fuentes" panel in the app).
4. **Hosting and licence:** deferred. Until a PLAN §1 trigger fires the repo
   stays private and all rights reserved: a `LICENSE` notice names the holder
   and a contact, granting nothing (2026-10-19). `robots.txt` and a `noai`
   meta disallow AI-training crawlers; both are advisory, and stop neither
   scraping nor reverse engineering. The crawlers that only answer a search
   (OpenAI's and Perplexity's) are let in since 2026-12-30 ("Being found"), and
   `Google-Extended` since 2026-12-31 (owner): without it the Gemini app cannot look the
   site up, and Google may train on the public pages in exchange. A public noncommercial grant was
   rejected while acquisition or public-sector adoption stays possible: once
   published it cannot be revoked, and it can fail a public body's
   procurement rules. Free use is granted case by case, privately, instead.
   The notice claims only the original code, tests and docs; it disclaims
   ownership of the hydraulic laws and of the sources the model compiles,
   which stay with their authors — credit for the compilation, not the
   material. Sources must be described accurately: the Colorado DFPC chart,
   TFT and Temecula material are openly online, but the CGBVP 2019 manual
   is a training document, not openly published, and IFSTA was never
   inspected and is not used.

### Fittings and methods (owner, 2026-10-15)

5. **Fittings are objects at joints.** A reducer or adapter sits at a joint,
   moves with its coupling, and costs its loss (MODEL.md §3.10). No
   free-floating pieces: an item outside the chain has no hydraulic meaning.
   Adding one is a tap on the joint and a small menu (the hose toolbar's
   pattern), or with the Piezas strip by tap-then-tap (owner, 2026-10-18,
   §10e item 0b, reversing the 2026-10-15 deferral of a toolbox); dragging
   pieces from it stays deferred.
6. **Autofit is a per-scenario mode, on by default** ("Accesorios
   automáticos", stored as `autoFittings`). On: a size mismatch gets a
   visible adapter, derived, not removable while on. Off: adapters are placed
   by hand; a mismatch without one is flagged and no water flows until you
   place it. Presets and first load
   use on; an off-by-default challenge mode may come later.
7. **US training profile, `us-training`: adopted** (owner, 2026-10-15). The
   US teaching model, `published` to the **Colorado DFPC Driver/Operator
   Pumper Chart, January 2020, p. 1** — the primary chart, not a secondary
   summary or a generic "certified IFSTA" model (`MODEL.md` §3.10, §4;
   [E15]). Its clauses: elevation 0.5 psi/ft; generic appliances 0 psi up to
   350 gpm then 10 psi (strictly `> 350`); master stream and aerial waterway
   25 psi each; **standpipe a whole-system allowance of 25 psi**, independent
   of floors (elevation separate). The 10 psi is a training allowance, not a
   universal physical loss, and the profile covers only the components §3.10
   lists. Selectable and comparable like any method (decision 3). Measured data is thin and
   device-specific (monitors, eductors, and one wildland wye test;
   `MODEL.md` §9). The default `physical` uses the same allowances, labelled,
   until a device's measured curve replaces them (owner, 2026-10-15: a
   fireground tool calculates with what crews are taught; `MODEL.md` §3.10). A
   user may clone and edit any profile, including its per-component supported
   rules or values, with the versioned full configuration saved in the
   scenario document. This is planned design; only `physical` and
   `cgbvp-2019` are implemented.

### Extinguishment (owner, 2026-10-15)

**Order (owner, 2026-12-22): hydraulics first.** Fire and extinguishing work,
including fire load against flow, waits until the regular hydraulics
simulator is as good as it can be. Whether the fire views already built stay
visible meanwhile is still open.

8. **Fire flow first, heat balance later** (§7.6). Needs only the solved
   nozzle flow. **Engine first (2026-10-16):** the law and the comparison are
   built in `src/extinguishment/`; the screen's visuals are deferred
   (see §7.6).
   - **First: NFA formula only** (`extinguish.fire-flow`): a "caudal
     requerido" mark on the flow gauge, from a preset's floor area and
     fraction involved. Says the message in the firefighter's units and
     needs no η. Labelled a training convention. **Verified** 2026-10-16
     against the NFA *Strategy and Tactics for Initial Company Operations*
     student manual, SM2-28–30 (MODEL.md §3.12, §9); no caps and no
     automatic halving.
   - **Iowa: not planned.** Volume-based, built for confined spaces; a
     second number that disagrees without teaching more. Revisit only if
     the station teaches it.
   - **Later: heat balance (A)** beside it, as `physical` sits beside
     `cgbvp-2019`: the convention says what you need, the physics says why
     (each gpm absorbs a fixed heat; pressure absorbs none). **Engine built
     2026-10-23, math only:** `referenceCoolingCapacityKw` and
     `compareHeatReference` require an explicit η with provenance. The screen
     and fire presets wait for a scenario-specific η with a declared basis
     (or a narrowly matched measurement) and selected HRRs; **no default η is
     adopted**; shown alone it would be a confident number on a weak basis
     ([audit](../reports/Water%20application%20efficiency%20audit.md)).

Still wanted: M11-1's pump plate; M11-5's acceptance curve; the nozzles carried; hose sizes and couplings; PLT-11's
OEM aerial manual and exact geometry/plumbing (its load chart and pump plate
are imported in `docs/reference/vehicles/plt11/`).

### Saving and sharing (owner, 2026-10-15)

8. **Share link: built** (2026-10-18, §10e item 2). A link carries the
   whole scenario document; opening it rebuilds that lay (top task 9,
   UX.md §9).
9. **Cloud saves and permanent lays are the planned paid feature.** The
   share link stays free beside them. Accounts, storage and pricing are not
   designed yet, and they bring back PLAN §1's licence and hosting question.

### Being found (owner, 2026-12-30)

The simulator should come up when a firefighter searches for a pump simulator or
fireground hydraulics. Spanish first, where little else answers; the English searches
have pages of their own.

- **One address:** `https://hidraulica.ninuapp.com`. Every page names it as canonical,
  because the same build also answers at `simulador-hidraulico.vercel.app`.
- **One list of public pages:** `src/lib/seo.ts` holds each title and description.
  `src/hooks.server.ts` writes them into the built HTML, and the sitemap is made from
  them. A new public page adds its row there.
- **Say only what the app does today.** A hidden feature is not advertised.
- **AI:** search crawlers in, training crawlers out (decision 4). Google's AI Overviews go by
  its search crawler, which is let in, and by `Search generative AI` in Search Console; the Gemini app goes by `Google-Extended`, which covers
  both training and looking a page up, and is let in too (owner, 2026-12-31).
- **Name and icon in results:** the home page declares the site's name (`WebSite`) and its
  icon as `favicon.ico`, PNG and SVG. Google takes days or weeks to show a change.
- **Link preview:** `static/og.png`, 1200 × 630, a capture of `Tendida` under the title.
  Retake it when `Tendida` changes its look.
- **Every page can be read without scripts**, as most AI crawlers read. The pages that
  explain, `/hidrante` and `/piscina` are built as HTML; the home page, which is a screen,
  tells in its `noscript` what it is, what it does and where each page is.
- **Pages that answer one search each** (owner, 2026-12-30: "go with the full plan"):
  `/calculadora`, `/perdida-por-friccion`, `/presion-de-bomba`, `/reaccion-del-piton` and
  `/abastecimiento` (UX.md §13). Their tables come from the engine when the site is built,
  and each leads to a lay or a practice.
- **Both languages** (owner, 2026-12-30: "if possible do both Spanish and English"). Every
  page that answers a search has its twin: `/en`, `/en/calculator`, `/en/pump-panel`,
  `/en/pump-discharge-pressure`, `/en/friction-loss`, `/en/nozzle-reaction` and
  `/en/water-supply`, in feet and pounds. Each names the other (`hreflang`), so a search
  shows the reader's own. A new page of this kind is written in both. If only one can get
  attention, it is Spanish. The hose lay simulator itself stays in Spanish, and `/en` says so. Translating it all is a project of its own, not decided.
- **Left for later:** relay pumping (built, hidden), an instructor who changes a student's
  run (it needs a server, which the simulator does not have), and foam.

### Novedades and versions (owner, 2026-11-02)

Users are told what changed, in the app (UX.md §8.6), going forward only.
The simulator copies fd-app's release workflow rather than adopting a
release tool: fd-app's review (`fd-app/reports/Release tooling review.md`,
2026-10-27) found that release-it, release-please, Changesets, git-cliff and
semantic-release produce changelogs, tags and package versions, not an
in-app announcement with read state. Same catalog shape and calendar
versions (`2026.11.02` → package `2026.11.2`), so the two apps announce
alike and a later merge needs no conversion. Dropped from fd-app: per-account
read state (no accounts here; the browser remembers) and the public flag.
Versions are dates, not SemVer; a deploy without user-visible changes needs
no release.

### Stack and embedding (2026-10-16)

10. **UI framework: Svelte 5 stays; React only on a committed native
    integration.** A read-only audit measured the framework-dependent code
    (2,626 lines; the year's largest files are `Canvas.svelte` and
    `+page.svelte`) and confirmed that `src/hydraulics/`, the geometry and
    the 37 tests are framework-free, so they move untouched. It found no
    size, performance or WebGL reason to migrate: the build is ≈71 kB
    gzipped, the canvas handles tens of elements on SVG, and a WebGL layer
    can be driven from either framework. A rewrite is estimated at 6–10
    person-days but would re-open the canvas gestures, sheet, fit and
    mobile behaviour that `AGENTS.md` deliberately covers with **no UI
    tests**, so it would be re-verified by hand. **Trigger:** the owner
    approves the simulator sharing fd-app's components, auth context and
    station data **in-process**. **Not triggers:** embedding alone (11), or
    eventual WebGL.
11. **Embedding in fd-app, in preference order** (analysis recorded, not
    yet chosen): (a) **iframe** with a small `postMessage` bridge — the
    roadmap's "iframe or web component" (§1), CSS isolated, at the cost of
    a bridge and a correctly-sized frame; (b) a **Svelte widget inside a
    React wrapper** — JS properties and callbacks, no frame, two runtimes;
    (c) **native React** (10's trigger). The equipment→scenario adapter,
    save/load and the state crossing are needed under all three, so React
    removes the bridge boilerplate, not the domain work. The licence
    question (PLAN §1) is still the open one, not the stack.

## Current delivery: area/flow practice (2026-10-29)

After the verified quality checkpoint, the owner requested the next step:
implement the first estimate/reveal/selected-delivery exercise, including
compatible saving/sharing. This selects learning plus simulator quality ahead
of the earlier obstacle-first proposal. The first UI uses a dimensioned floor
in a practice dialog alongside the existing lay editor (UX.md); routing,
3D, dimension dragging and a larger exercise catalog remain later work.

**Built:** `data/exercises/practica-nfa.json` combines the published 40×30 ft
floor at 25% involvement (100 gpm reference) with the generic diameter lay:
30 m of 1½″, C=24, 125 psi ideal source and a generic fixed 100 gpm @ 100 psi
nozzle. Delivery is 100.5558 gpm; changing to 2½″ gives 110.7190 gpm with the
same nozzle and source. Full involvement changes reference demand to 400 gpm,
not equipment delivery. These are teaching inputs, not station calibration.

The app-owned `simulador-hidraulico/document` version 1 contains the existing
hydraulic scenario plus optional exercise dimensions, involvement and unique
terminal-path/role assignments. Bare hydraulic documents migrate on read;
exports without an exercise retain the old format. Inputs allow floor sides
0.1–1000 m and fraction 0–1 (editor bounds, not applicability limits). The
same undo history carries both parts. No new hydraulic or NFA law was added.
Verification is recorded in [NFA-EXERCISE-REVIEW.md](NFA-EXERCISE-REVIEW.md).

## Live learning while operating (2026-11-06)

Owner approved a live practice summary and three focused exercises. This
connects reference demand to delivered flow during ordinary equipment edits.
The summary follows the practice dialog's session reveal/reset rules. New
exercise prompts survive saving/sharing via optional exercise.lessonId;
existing documents remain valid. Exercise equipment and numerical comparisons
are recorded with the verification results; source laws remain unchanged.

## Next goal: one station-representative scenario (2026-11-06)

Owner approved progressing toward one real truck training scenario after the
generic practice delivery. The owner subsequently narrowed scope to **pump
and ports only**, confirming M11-5’s seven discharges and three intakes
(§6). Hose/nozzle loads are deferred and do not block this scope. First
reconcile its recorded
pump speeds and pressure definitions; do not relabel the CX family model as
unit calibration. The [readiness review](reference/vehicles/m11-5/CALIBRATION.md)
records known equipment, the conditional plate comparison, missing evidence
and validation criteria. Instructor feedback remains outstanding; this
approval does not imply that it has been collected.

**Approximate profile approved and built (2026-11-06):** M11-5 now appears
in Camión with the confirmed seven discharges, 4″ LDH and 500 US gal tank.
It uses the existing CX family curve, explicitly labelled approximate in
the profile/snapshot name, with a teaching default of pressure control at
4000 pump-shaft rpm. This is not an interpretation of the uncertain 2400 rpm
governor reading. The three intakes are listed as reference equipment only;
inlet hydraulics and unit-specific pump calibration remain pending.

## Current checkpoint and deferred pump-panel proposal (2026-11-12)

Owner requested holding off on the proposed visual M11-5 pump-panel layout.
Grouping ports by front bumper, crosslays, pilot side and copilot side is
**proposed and deferred**, not approved for implementation. The existing
truck profile and discharge controls remain the delivered UI. No visual
pump-panel implementation was started.

Current delivered state (through `a8279cb`):

- Live NFA comparison and the three focused diameter, nozzle-capacity and
  second-discharge exercises are implemented; instructor feedback is pending.
- Camión includes **M11-5 · bomba CX aproximada**. Its seven discharges are
  front bumper 1½″, two 1½″ crosslays, two pilot-side 2½″ outlets, and
  copilot-side 2½″ plus 4″ LDH outlets. Tank capacity is 500 US gal.
- Three intakes are reference-only: pilot-side 6″ and 2½″, copilot-side 6″.
  Intake supply hydraulics and internal plumbing losses are not modelled.
- The pump uses the existing Waterous CX family curve in pressure mode,
  initially at 4000 pump-shaft rpm, explicitly a simulation default.
  The reported 2400 rpm is probably a governor display reading; its speed
  basis and whether it represents a limit are unconfirmed.
- Unit-specific calibration remains pending: exact curve/acceptance evidence,
  speed/gear definitions and intake-pressure conditions. The family curve
  must not be represented as calibrated M11-5 performance. See the
  [calibration review](reference/vehicles/m11-5/CALIBRATION.md).
- Applying the profile preserves existing lines by outlet order, closes new
  outlets and fills the tank. Clone/save and shared snapshots are supported.
  Hose/nozzle inventory remains outside the approved pump-and-ports scope.

Last implementation verification recorded tests, typecheck and static build
passing, with local browser checks and inspected screenshots at 390 and
1024 px. This documentation checkpoint introduces no runtime change and
does not claim fresh physical calibration or instructor validation.

**Owner confirmation (2026-11-12):** passenger/copilot side has exactly one
4″ LDH discharge, one 2½″ discharge and one 6″ intake only. This confirms
the existing inventory; no additional passenger-side intake is implied.
Next review focuses on the existing diameter and second-discharge exercises;
the visual pump panel remains deferred.

**Capacity-dependent practice (2026-11-13):** the second-discharge exercise
now compares repeatable generic CX pressure-control cases at 3200 and 4000
pump-shaft rpm ceilings. Its live explanation distinguishes maintaining
pressure from reaching the ceiling; opening another discharge does not
necessarily reduce first-line flow. This remains separate from M11-5
calibration and uses the existing solver and family curve.

**Rear-facing schematic source approved (2026-11-13):** following the visual
review, the owner approved a rear-facing truck symbol with separated,
numbered discharge indicators. The hose/elevation editor stays a side view;
connections are explicitly schematic, preserving equipment and hydraulic
coordinates. This small visual change does not resume the deferred physical
M11-5 pump-panel project. See UX.md, “Rear-facing schematic truck”.

**Practice layout polish (2026-11-13):** compact reference/delivery and
baseline-change summaries keep the operating canvas visible. Full discharge
comparison and repeat-case explanations open separately. Phone discharge
controls precede teaching content, and desktop drawing height accounts for
the practice header. Existing reveal/reset and baseline semantics remain.
Verified phone/desktop screenshots are in `reports/practice-layout-2026-11-13/`;
see UX.md for checks and small-screen behavior.

**Optional phone landscape (2026-11-21):** compact landscape uses a drawing
and scrollable inspector side by side; portrait keeps the bottom sheet.
Short screens move practice details behind an explicit entry, and the sheet
tracks the visual viewport for keyboard access. Rotation preserves edits and
practice comparisons; orientation is never forced. See UX.md and
`reports/mobile-layout-2026-11-21/` for verification and screenshots.

**Compact pressure labels (2026-11-21):** the operating bar now has a
wrapping name/value legend for touch users, including small elevation and
accessory terms. The desktop workspace reserves the measured dock height.
Downhill and zero-flow explanations remain explicit. This addresses visual
review finding 5; camera framing and scenario-menu organization remain open.

**Documented starting nozzle (owner approved, 2026-11-21):** fresh sessions
start with a single line and Akron Turbojet 1720 at the simulator's 95 gpm
setting, straight stream, inside its published reach envelope. Retain generic
nozzles and Bifurcada as examples, and never replace restored/shared work.
Reach is visible by default and opens the nozzle details. This is a supported
starting point, not a claim of a complete measured nozzle model.

**Reach-ready examples and horizontal ruler (owner approved, 2026-11-21):**
use documented reach-capable nozzles across general examples and focused
lessons where compatible: Turbojet 1720 for 60/95 gpm settings, Turbojet
1723P for 150 gpm, and Protek 368 for 250 gpm with the existing 2½″ inlet.
The explicit G-Force 75/100 psi comparison retains its named nozzles; open
outlets remain open. Preserve pump-case demand and exercise assignments.
A horizontal ruler follows world distance and zoom, with zero at the pump
outlet; equipment icons remain schematic. Existing saved/shared work is not
migrated. Reach still requires the engine's supported operating envelope.

**Pool drafting exercise (2026-11-23).** The first fixed-RPM pool practice
is available under guided practices. One lift control operates a generic
primed CX, a direct 5″ suction and one level 2½″ discharge line. The engine
uses the bounded F-2093 suction table and 810304 net pump curve (MODEL §3.8).

**Hydrant before relay (2026-11-24).** Guided practices now compare one 2½″
feed, two equal feeds to separate 2½″ intakes, and two feeds through a siamese
to one 2½″ intake. The teaching truck is generic. Characterization of actual
intake and siamese losses is pending. See MODEL §3.9.

**Sandbox hydrant.** The working series or branched lay can now use the
hydrant configurations from the guided comparison. Feed lines remain
schematic, level 30 m runs. Pump control and discharge edits share an
operating point with the supply. Pool drafting remains a guided exercise.

**Intake pressure before priming.** Prioritize the steady-state interaction
between available supply pressure, intake losses, pump head and discharge
demand. Verify the signed intake pressure balance for a primed draft and
a pressurized feed. Treat the hydrant model's zero-gauge boundary separately
from cavitation and prime loss. Quantitative priming time comes later, with
a specific primer's evacuation performance, air volume and lift.

The sandbox now shares the primed pool intake law with the fixed exercise.
Switch between hydrant and pool on the same lay before adding timed priming.

The 6-inch pool rig now includes a fixed-RPM jet-assist comparison. It
reports the intake pressure needed to preserve attack flow and accepts an
observed intake pressure to compare delivered flow on the same lay.

**Guided scenarios and a realistic pump (owner, 2026-12-03).** Built-in lays
use the CX family curve, never an ideal source and never a ceiling lowered to
stage a limit. The governor's ceiling is the pump's own maximum (the curve's
5000 shaft rpm; owner, 2026-12-07, MODEL §3.8), fixed unless the pump is customized; `speedRpm` is the
RPM-mode throttle only. The NFA practice is hidden until it is redesigned;
practices 1–3 load as guided lays. The three overlapping 3200 rpm cases become one fixed-throttle
discharge practice. Teaching text moves into the document as an optional
`guide` (document version 3), shown in one card and kept by reloads and
links. Supersedes "Capacity-dependent practice (2026-11-13)". See UX.md.


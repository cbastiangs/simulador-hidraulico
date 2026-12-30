# Hydraulic model

> 2026-10-14. The single reference for every law the simulator uses, now or
> planned through M5. Code, tests and the formulas shown on screen follow
> this document. Replaces the model and sources sections of
> `PLAN-simulador.md` (§2–§3). The guardrail in
> `manual-summaries/hydraulics/compatibility-vs-physics.md` still applies: the
> CGBVP manual is a reference, not physical truth.

## 0. How to read this

Each law has an **id** (e.g. `hose.friction`). The engine registry, the
solver's breakdown and the on-screen formula all use the same id.

**Status:** ✅ implemented · ⏳ planned (milestone) · ❌ out of scope.

**Basis tag** for every constant:

- **`published`**: cited, and the source is in this repo
  (`references.ts` SOURCES, or the review's [E1]–[E15]).
- **`physics`**: follows from standard physics; the derivation is given here.
- **`convention`**: a fire-service or manual rule, kept as a method or a
  default, never as a law of nature.
- **`verify`**: the law is chosen, but the number or the exact form must be
  checked against its source **before** the law is implemented (§9).

## 1. Conventions

- **Steady state.** Flow is constant in time. Water is incompressible.
  Transients (water hammer) are ❌.
- **Gauge pressure** (psi above atmosphere), except where suction is
  modelled, which is ❌ for now.
- **Units, internal:** metres (length, height), inches (diameters), psi, US
  gpm. A constant published in feet is converted inside its law, with
  factors from `units.ts` (exact by definition: 1 ft = 0.3048 m,
  1 US gal = 3.785411784 L, 1 psi = 6.894757 kPa).
- **Height** h is measured upward from the source (pump discharge or
  standpipe outlet); negative is below it.
- **Flow is the solution, never an input.** The source sets a pressure; the
  elements decide the **delivered** flow (§2). A **target** flow named for
  planning is a request, not a prescribed hydraulic demand: it never enters
  the forward solve as an input, and what the app reports is the flow the
  line actually delivers.

## 2. The line equation and how it is solved

For a line from a source to one nozzle, the source pressure is spent along
the way:

**P_source = NP + Σ FL + EP + Σ AL**

| Term | Meaning | Law |
|---|---|---|
| NP | nozzle pressure | §3.3–§3.5 |
| FL | friction loss in each hose section | §3.1 |
| EP | elevation pressure, source to nozzle | §3.2 |
| AL | appliance losses (wye, reducer, FDC…) | §3.10 (✅ in-line fittings and gated wyes) |

For continuous component relationships, the residual
**R(Q) = P_available(Q) − [NP(Q) + ΣFL(Q) + EP + ΣAL(Q)]** is continuous. In
a regime where required pressure strictly increases and available pressure
does not increase with Q, R is strictly decreasing. Continuity and opposite
signs at finite bracket endpoints guarantee a root; strict monotonicity
makes it unique ([E13]). **`solve.bisection`** ✅ finds that Q: start from
[0, 1], double the upper bound until it brackets the root, then halve to
floating-point precision. Subject to continuity and the valid bracket,
non-quadratic relationships can use the same scalar search; device operating
states such as a PRV still need explicit handling.

The guarantee is **conditional**, and meeting the conditions is the solver's
job, not an automatic property of the relationships. Two other cases are
distinct: closed-nozzle and insufficient-source cases are separate zero-flow
states, and a discontinuity with no balanced root must be reported as an
**unsatisfied-model case** — it is not an exact operating point. Today's
`solve.bisection` checks the positive-flow limit at zero, establishes finite
endpoints with opposite residual signs, and rechecks the returned pressure
residual (absolute tolerance 10⁻⁷ psi, shared with the tree solver). A fixed
allowance that consumes all available head has no positive-flow root: report
zero delivery and `allowance-gap`, not an infinitesimal flow with negative
nozzle pressure. The same holds at a wye: when the head less its fixed losses
opens none of its lines, the water stands there and the rest of the lay is
solved with that line at zero (2026-12-23; before, such a line was reported as
collapsed, and a lay that balances without it could be missed). An unbracketed
or non-finite solve reports `pressure-balance`.
The code has no closed-source object.

**Jumps past a wye are found once (2026-12-23).** The junction pressure at which a
line collapses or a loss steps up depends only on what is past the wye, so
`tree.ts` keeps it for the whole solve. It is kept only
when the search closed fully onto the jump. Searched again for every head, four
nested wyes with a falling last line took 2.3 s; they take 0.1 s (2026-12-24).
Lays that balanced before give the same flow (7,500 random lays).

**Built for the 350 gpm step (2026-10-16).** `solveSeriesLine` checks the
step before searching: at the step's flow Qs it takes the pressure left
over without the allowance (Q ≤ Qs counts none), `spare`. If
0 < spare ≤ the allowance (10 psi × the fittings), no flow balances: the
result keeps `state: "flowing"`, reports `flowGpm = Qs` **as the step, not
a root**, and sets `unsatisfied` to { stepGpm, sparePsi, stepPsi, lowPsi,
highPsi }, the pump-pressure band that lands in the step. The gauges are
walked without the allowance, so the leftover shows at the nozzle; the
terms then do not add up to the pump pressure, and the screen says so
("sin caudal exacto", the band, and the pressures that leave it). Outside
the band the residual is continuous on its side of the step and bisection
finds the root as before. Tested against hand arithmetic
(`tests/series.test.mjs`).

The stepped `us-training` appliance rule (§3.10) is exactly such a gap: for a
pump pressure that falls **inside** the 10 psi step, no balanced positive
root exists, so the forward model must report an **unsatisfied balance**
rather than claiming the exact 350 gpm root or silently smoothing the step
away. Handling that gap is an **explicit prerequisite for shipping the
`us-training` forward solve**, not an optional refinement. The target
direction is different: for a **valid** target within the active profile's
and equipment's admissible flow range and open-flow configuration,
`P_required(Q_target)` is well defined, including at exactly 350 gpm. No new
smoothing curve or fallback number is introduced, and the default
bisection/GGA decision is unchanged.

**Default solver lane** ([E2]). The equations and the numerical algorithm
are separate choices. Our equations are the steady-state,
pressure-dependent, conservation-based hydraulics of EPA's EPANET manual
[E2]: at every node mass is conserved (node continuity, eq. 12.4), around
every link energy is conserved (link energy, eq. 12.3), and flow through an
opening follows its own pressure–flow law — an emitter `q = C·p^γ`, γ ≈ 0.5
for an open nozzle
([E2] §3.1) — so **nozzle flow is pressure-dependent, not a prescribed
demand**. The algorithm is not fixed by the equations. Default lane
(2026-11-27): **one solver for every lay**. The document is compiled into a
network (`network.ts`) and solved by the tree solver (`tree.ts`): a leaf by
its analytical quadratic, each junction's head by safeguarded Newton inside
a bisection bracket. A single line is a tree with one leaf. `series.ts`
(bisection on Q, above) and `line.ts` (closed form) are kept as oracles: the
one solver must read every single line exactly as they do, including the
step's `unsatisfied` band and a missing adapter's static readings
(`tests/equivalence.test.mjs`).
When general networks (loops, reconverging feeds, siamese, multi-pump relays)
are needed, the solver is our own pure-TypeScript Global Gradient Algorithm
(GGA, Todini & Pilati 1988, `src/hydraulics/gga.ts`) over the exact same
node-continuity and link-energy equations (zero external dependencies; not an
EPANET binary or certification). Both `tree.ts` (for legacy tree scenarios) and
`gga.ts` (for arbitrary node/link graphs, verified equivalent on every tree
preset via `graph-compile.ts`) solve the same physical laws.

**Gated diverging trees (2026-10-16).** A fixed-pressure source supplies a
common hose and a wye with two or more independently gated branches. A
branch may end in another wye. At each junction **Q_common = ΣQ_branch**;
all open outlets share the pressure after the common appliance allowance.
Every hose spends friction at its own flow, so closing one outlet reduces
common-feed friction and changes the delivery of the remaining outlets.
No flow is prescribed and a split is never assumed equal. These are the
continuity and energy equations above ([E2] §§3.1, 3.3, 12.1, rechecked
2026-10-16), with the same nozzle and hose laws already adopted here.

The solver nests bounded pressure searches at junctions, using the local
pressure derivative for safeguarded Newton steps inside the bracket.
Analytical quadratic leaves avoid another nested search. The final result
checks energy and continuity residuals; an allowance discontinuity exposes
an unsatisfied balance instead of an exact operating point. Colorado's
strict 350 gpm threshold applies to the **sum through the wye**, even if no
individual branch exceeds it. The CGBVP wye allowance is 5 psi while flowing.
Each wye is counted once; its fully open outlet gates do not incur additional
valve charges. Separately placed in-line valves remain separate components.
Partial gate opening requires a sourced valve law and is not modelled.

Closing a **nozzle** leaves its connected hose at the junction's static
pressure minus elevation, with zero friction. Closing a **wye gate**
disconnects the entire downstream subtree: flow is zero and downstream
pressure is unknown, because trapped water/drainage history is absent from
the steady scenario. Nozzle pressure is therefore not fabricated from the
pump behind a shut gate. A dry high point blocks its downstream subtree;
a candidate flow that would require negative pressure at a hose coupling is
not accepted as a siphon. Such activation boundaries can also leave no
steady solution under this flexible-hose assumption; the solver marks the
unbalanced case and reports zero delivery in the dry subtree.

The series solver applies the same check **after friction and fittings** at
every coupling, including the downstream side of a fitting. Static reach
alone does not establish a valid flowing solution. This remains the chosen
flexible-hose constraint, not a new universal vacuum/collapse law
(`compatibility-vs-physics.md`). Both solvers expose issues with a pressure
residual; unavailable pressures are `null`, never NaN or a fabricated static
reading. Isolated lines are distinct from connected, closed nozzles. A tree
path's required pump pressure is also `null`: planning for all outlets is
not implemented. Its connected closed nozzle reads the solved junction head
minus elevation, including losses in any common feed still carrying water.

Scenario version 1 gains optional recursive `wye.branches`; absent means
the existing series line. Each branch stores a stable id, name, open gate,
hose sections and nozzle, and may itself have a wye. All elevations stay
absolute relative to the original source. A segment's stored nozzle is
inactive while its wye is present. Generic wye ports match their attached
hose couplings: no unrecorded inlet/outlet diameter or automatic reducer
is inferred from the difference between the common and branch hoses.
**Devices and empty outlets (owner, 2026-10-17: "a more sandboxy feel").**
A junction is a device with a fixed number of outlets: a **bifurco** (wye,
2) or a **trifurco** (3), `wye.device` (absent = bifurco). Both charge the
method's wye allowance once, on the common-port flow. No published
trifurco figure was found (CGBVP 2019, the Colorado chart, 2026-10-17
search), so it takes the wye's (CGBVP 5 psi): `convention` by analogy,
`verify`. An outlet may have **nothing attached** (a branch with no
sections, at the junction's height): gate shut, it is a capped port; gate
open, water leaves through the port by the open-end law (§3.4d) with d =
the device's outlet bore, **1½″** for both (a 2½″ × 2 × 1½″ wye, a
2½″ × 3 × 1½″ trifurco; `modelling choice`, `verify` against the station's
devices). An empty port stores an open-end nozzle and takes no wye; every
wye keeps at least one outlet with a hose, so a pump-to-nozzle line always
exists to draw.
Root-to-leaf planning with simultaneous rated branch flows is deferred;
a segment's required pressure is local and is not an instruction to set the
pump for the entire tree.

`line.ts` keeps the closed form for the all-quadratic case,
Q = √((P − EP) / (r_hose + r_nozzle)), as the **oracle** the solver is
tested against.

**Operating directions (two, one equation set).** Every solve uses the same
pressure budget and the same selected method and equipment data; the
direction only chooses what is known and what is solved.

- **Forward (pressure → flow), current.** The source is a set pressure and
  the solver returns the **delivered** flow Q where
  P_required(Q) = NP(Q) + ΣFL(Q) + EP + ΣAL(Q) meets the available pressure.
  This interactive pressure-driven mode is what the app runs. The engine also
  already evaluates the **inverse at the nozzle's rated flow**
  (`requiredPumpPressurePsi`, `series.ts`): the pump pressure that gives the
  rated flow at the rated nozzle pressure.
- **Target-flow planning (flow → pressure), built (`planning.ts`, updated 2026-12-20).** The caller names an
  **arbitrary target** Q_target and `planTargetFlow()` evaluates
  `P_required(Q_target) = max(NP(Q) + ΣFL(Q) + EP + ΣAL(Q), highPointFloor)`
  from the same budget — no new law.
  - **Downhill gravity excess:** when downhill static credit exceeds nozzle
    demand plus friction/fittings (`P_required_raw < 0`), `requiredPumpPsi`
    stays at `0` while `gravityOverPressure = true` and
    `gravityExcessPsi = −P_required_raw` flag that gravity alone already
    drives more flow than requested unless throttled.
  - **Source intake & discharge ceiling:** when a pump curve is installed,
    the discharge ceiling is evaluated as
    `P_ceiling(Q) = P_net(Q, maxRpm) + P_intake(Q)` using the connected
    hydrant (`supplyAtFlow`, bounded by `testFlowGpm` and `intakePsi ≥ 0`)
    or primed pool (`poolIntakePsi`, bounded by the F-2093 250–1000 gpm
    table), or `P_intake = 0` for tank/ideal supply. When a hydrant's
    positive intake exceeds `requiredPumpPsi`, `belowInlet = true` flags
    that the target lies below inlet pressure.
  - A target flow passed to `planTargetFlow()` is a feasibility check,
    **not** a prescribed hydraulic demand — flow stays the output of the
    forward solve.

**`solve.high-point`** ✅ (`physics` + hose behaviour): if the source can't
lift water to the line's highest coupling, nothing flows, even to a lower
nozzle. A soft hose collapses rather than siphon. Pressure at every coupling
is reported, so the screen can show it. This is **our flexible-hose
assumption**, additional to the pressurized-network equations.

## 3. Laws by element

### 3.1 Hose friction: `hose.friction` ✅

**FL = C · (Q/100)² · (L/100)**, FL in psi, Q in gpm, L in **feet** (the
engine converts metres: L_ft = L_m / 0.3048). This empirical `FL = C·Q²·L`
form is the fire-service convention printed by the Colorado chart ([E15]
p. 2) and stated explicitly by the USDA Forest Service ([E11] Appendix C
p. 11), where C depends on hose type, condition and flow. The C table below
is the current Colorado DFPC **generic** table; a C measured for a specific
hose can override the generic value in the scenario document. Multi-point
equipment-curve support is planned, not part of the current schema.

| Size | C | Basis |
|---|---|---|
| 1-1/2" | 24 | `published`: CGBVP p. 39 = Colorado DFPC p. 2 (IFSTA convention; handbook not inspected) |
| 1-3/4" | 15.5 | same |
| 2-1/2" | 2 | same |
| 3" with 2-1/2" couplings | 0.8 | same |
| 3" with 3" couplings | 0.677 | `published`: Colorado DFPC only |
| 4" | 0.2 | `published`: CGBVP, Colorado |
| 5" | 0.08 | `published`: Colorado only |

**Provenance (2026-12-03).** As with the appliance rule (§3.10), the Colorado
chart is the openly published copy of the US driver/operator (IFSTA) table,
read; the IFSTA handbook is not (§9). Agreement between CGBVP and Colorado
shows what both programs teach, not what a given hose loses. The "Acerca de"
methods text calls it a generic training table and says a C measured on the
station's hose is better evidence.

- **Why Q²:** friction in turbulent flow grows with the square of velocity.
  Doubling the flow costs four times the friction.
- **Why C ≈ 1/d⁵:** Darcy–Weisbach with a fixed friction factor gives
  FL ∝ Q²/d⁵. The table follows it closely (1-1/2"→2-1/2": C ratio 12.0,
  d⁵ ratio 12.9), except 1-3/4" (its C is empirical; it usually has 1-1/2"
  couplings). That is why C stays a published table and is never derived
  from diameter. Darcy–Weisbach explains this dependence but is not selected
  as the **default fire-hose law**. A separate pipe relationship can be
  supported when its input data are known; replacing C with guessed diameter
  or roughness is not an accuracy improvement (§3.11 remains a planned
  Hazen–Williams riser).
- **Valid** for the hose sizes above in normal fireground condition. A C
  measured by flow-testing a specific hose replaces the table value in the
  scenario document; the catalog is not changed.
- **CGBVP table convention** (30 m read as 100 ft) is **not** reproduced: we
  convert exactly, about 1.6 % less friction (VC-02).

### 3.2 Elevation: `elevation` ✅

**EP = k · h**, EP in psi, h in metres.

| Method | k (psi/m) | Basis |
|---|---|---|
| `physical` (default) | 0.434 / 0.3048 = **1.424** | `physics`: ρg = 62.4 lb/ft³ ÷ 144 in²/ft² = 0.433 psi/ft, published as 0.434 |
| `cgbvp-2019` (reference) | **1.5** | `convention`: CGBVP p. 44 (same page also mentions 1.4) |
| `us-training` | 0.5 / 0.3048 = **1.640** | `convention`: Colorado DFPC pumper chart, "Elevation +/- 5 for every 10'" (0.5 psi/ft; 15 % above the physical value, the usual field round-up) |

Applies whether or not water flows: a closed nozzle 10 m up still reads
14.2 psi less than the pump (VC-04).

### 3.3 Fixed-orifice nozzle: `nozzle.fixed-orifice` ✅

**NP = NP_r · (Q / Q_r)²**, or equivalently **Q = Q_r · √(NP / NP_r)**.

- Q_r, NP_r: rated flow and pressure.
- `physics`: an orifice of fixed area passes Q ∝ √ΔP (Torricelli/Bernoulli;
  EPANET's emitter with exponent 0.5 [E2]).
- Covers a smooth bore and a fog nozzle left at one gallonage setting.
- From 50 to 80 psi the flow rises √(80/50) = **+26.5 %**, not the manual's
  printed +22 % (VC-06).

### 3.4 Smooth bore: `nozzle.smooth-bore` ✅ (owner, 2026-10-17: ahead of the rest of M2)

**Q = 29.7 · d² · √NP** (Freeman), Q in gpm, d tip diameter in inches, NP in
psi.

- `physics` check: ideal jet Q = A·v with v = 12.18·√NP ft/s (§3.7) gives
  29.82·d²·√NP; 29.7 corresponds to a discharge coefficient of about 0.996.
- Basis: 29.7 is the factor the Colorado DFPC pumper chart prints, as
  **GPM = 29.7·d²·√NP** ([E15] p. 2); the constant is now sourced. The
  implementation is still M2, and IFSTA's handbook itself has not been
  directly inspected.
- It is a fixed orifice (§3.3) whose rating comes from the tip size: 15/16"
  at 50 psi → 185 gpm; 7/8" → 161 gpm.
- Default NP: 50 psi handline, 80 psi master stream (`convention`, CGBVP
  p. 72).
- **As built:** the tip is the nozzle's data (`tipIn`); its rating is
  derived, never typed: Q_r = 29.7·d²·√NP_r at NP_r = 50 psi, and the solver
  uses `nozzle.fixed-orifice` with that rating. Handline tips only for now:
  **7/8″ (161 gpm), 15/16″ (185), 1″ (210), 1⅛″ (266)** at 50 psi, generic
  common sizes, labelled generic. Inlet (`convention`, generic like the fog
  rows, §3.4c): 1½″ shutoff for 7/8″ and 15/16″, 2½″ for 1″ and 1⅛″. Master
  tips wait for monitors (M4). A smooth bore has a bale (shutoff) and no
  pattern.

### 3.4d Open hose end: `nozzle.open-end` ✅ (owner, 2026-10-17)

The nozzle taken off: the line ends in its coupling and flows through it.

**Q = 29.84 · c · d² · √p** (gpm, in, psi): the outlet-discharge formula of
NFPA 291 for a hydrant outlet read with a pitot, as printed by the Temecula
Fire Prevention Bureau's *Calculations for Fire Flow with Examples* [E16]
(c = 0.90 for a 2½″ outlet; 2½″ at 23 psi pitot = 804 gpm).

- d: the **coupling's bore** (`couplingIn` of the last hose, §3.4c), the
  narrowest waterway at the end: a 1¾″ hose on 1½″ couplings flows through
  1½″.
- p: the pressure at the last coupling, read as the pressure that drives
  the jet. `physics`: the jet's velocity pressure, Torricelli's
  v = 12.18·√p ft/s (§3.7); 29.84 is that ideal orifice constant, and c the
  outlet's discharge coefficient.
- **c = 0.90: modelling choice, `verify`.** It is NFPA 291's coefficient for a
  smooth, round hydrant outlet, the closest published analogue; no published
  coefficient for an open hose butt was found (2026-10-17 search). Labelled
  on screen.
- In the solver it is a fixed orifice (§3.3) with a reference point, not a
  rating: Q_ref = 29.84·c·d²·√50 at 50 psi. **No shutoff**: an open end
  flows whenever the line is charged; the flow is stopped at the pump.
- Teaching point: with nothing at the end, the hose itself is the limit.
  30 m of 1½″ (C = 24) from 150 psi on level ground flows about 238 gpm with
  only ~16 psi at the end (hand arithmetic: 150 = 24·(Q/100)²·0.984 +
  (Q/60.4)²). A large flow, a weak, ragged stream, and a reaction the crew
  cannot hold (§3.6): an uncontrolled line whips. Qualitative; no whip model.

### 3.4b Two independent properties of a nozzle

A nozzle has a **design** and a **flow control**, chosen independently:

- **Design (stream):** smooth bore (solid stream, no pattern) or
  combination/fog (pattern from straight stream to wide fog). It decides
  stream shape, reach and reaction (§3.6), not the pressure–flow law.
- **Flow control:** single gallonage (one rating), selectable gallonage (a
  ring of settings, each a fixed orifice) or automatic (holds a pressure
  across a flow range). It decides the pressure–flow law.

A combination nozzle can have any of the three flow controls; a smooth bore
is single per tip.

**Scope (owner, 2026-10-16):** professional combination nozzles (adjustable
pattern) and smooth bores only. Fixed-pattern fog nozzles (fog tips,
piercing applicators, cellar and booster nozzles) are out of scope.

**Master streams are in scope** (owner, 2026-10-16): a master stream is a
nozzle (same laws as handlines, larger ratings; CGBVP default 80 psi for
master smooth bore, p. 72) on a **monitor**, which is an appliance whose
waterway loss grows with flow (§3.10: CGBVP fixed 10–25 psi; physical needs
the manufacturer's loss curve). A deck gun (fed by the pump's own piping) and
a single-inlet portable (floor/ground) monitor fed by one line both fit the
single-line model once appliance losses exist (M4); a portable monitor fed
by two or more lines through a siamese inlet needs branching (M4). Reaction
(§3.6) matters for portable monitors' stability. Data templates:
`data/templates/nozzles-template.csv` (`use` = handline | master) and
`data/templates/monitors-template.csv`. The scenario's `nozzle.kind` is the flow control; the
design is a separate attribute (catalog and data template:
`data/templates/nozzles-template.csv`).

### 3.4c Couplings limit what connects, not how much flows

A coupling has no maximum flow of its own: flow through it is limited by the
pressure available against the line's losses (§2), and friction already
grows with Q². What a coupling does limit is **what can be connected**
(owner, 2026-10-14: a 250 gpm nozzle on a 1½″ line must not just work):

- A nozzle has an **inlet size** (`inlet_size_in` in the data template). It
  goes on a hose whose coupling matches, or through an **adapter** that is
  drawn and named; adapter loss is not modelled until fittings exist
  (§3.10).
- **The inlet is data, not a function of gpm** (owner, 2026-10-14): the
  inlet size is read from the datasheet or plate and constrains the flow
  class, never the other way. The built-in generic nozzles declare it
  explicitly (1½″ up to 150 gpm, 2½″ for 250 gpm, marked generic); a real
  catalog row (`inlet_size_in`) overrides it. The picker groups by fit
  (UX.md §6).
- A hose's coupling size is its diameter, except 1¾″ (1½″ couplings) and 3″
  (2½″ or 3″, already two rows in §3.1). Basis: `convention`, `verify`
  against the station's hose; `couplingIn` on each `HOSE_SIZES` row. **Confirmed by
  the owner (2026-10-14):** most stations run 1¾″ hose on 1½″ couplings and
  3″ hose on 2½″ couplings.
- **Effect on the friction law:** none of its own. The coupling is already
  inside C: the 1¾″ row (15.5) is empirical for 1½″ couplings, and the two
  3″ rows (0.8 vs 0.677) differ only by coupling. So the hose row *is* the
  distinction; picking a hose picks its coupling and its C together. What a
  mismatch adds is an adapter, a separate loss not modelled until §3.10.
- A "maximum practical flow" per hose size is a training rule of thumb, not
  a law; it enters only with a published source (§9).

The smooth-bore piece uses the Akron 439 with the 15/16″ orifice exposed on
a 1½″ inlet and the Akron 2393 with the 1⅛″ orifice exposed on a 2½″ inlet.
Akron specifies the hardware dimensions. The simulator uses the 50 psi
handline reference and Freeman flow calculation above. The 439 uses its
own two published reach points (§3.14).
[Akron 439](https://www.akronbrass.com/dual-stacked-tips),
[Akron 2393](https://www.akronbrass.com/axial-playpipe-with-stacked-tips).

### 3.5 Fog nozzles

**Fixed gallonage:** `nozzle.fixed-orifice` (§3.3), default NP 100 psi
(`convention`, CGBVP p. 72). Low-pressure models (50/75 psi) are presets, not
a different law.

**Selectable gallonage:** `nozzle.selectable` ✅. A list of settings, each a
fixed orifice (Q_r at NP_r); the solver uses `nozzle.fixed-orifice` with the
selected setting. Turning the setting down reduces the flow, and with it the
cooling capacity (§3.12).

**Pattern** (straight stream ↔ wide fog) is stored and drawn but does not
enter the solution: on constant-gallonage combination nozzles the flow is
taken as independent of pattern. Basis: `verify` against manufacturer data
before the app states it as fact (§9).

**Automatic:** `nozzle.automatic` ✅ (Act I.3, 2026-12-17). Idealised
constant-pressure baffle law (`convention` / teaching model until a specific
manufacturer curve is digitized):

- Below `Q_min` (baffle on its minimum stop): fixed orifice at `(Q_min, NP_set)`,
  **NP = NP_set · (Q / Q_min)²**.
- Inside `[Q_min, Q_max]` (baffle modulating): **NP = NP_set** (constant).
- Above `Q_max` (baffle on its maximum stop): fixed orifice at `(Q_max, NP_set)`,
  **NP = NP_set · (Q / Q_max)²**.

Continuous and non-decreasing in Q, so each leaf still solves in closed form
and nested junction bisection/Newton holds. Generic built-in specs: `fog-auto-100`
(60–150 gpm @ 100 psi, 1½″), `fog-auto-75` (60–150 gpm @ 75 psi, 1½″), and
`fog-auto-250` (70–250 gpm @ 100 psi, 2½″), labelled generic. Teaching point: an
under-pumped automatic nozzle holds a firm `NP_set` (e.g. 100 psi) while flow
drops deep into the bottom of its band—a stiff hose and crisp stream with far
less water than expected.

### 3.5b Partial gate / discharge valve: `valve.partial` ✅ (Act I.3, 2026-12-17)

When a pump discharge valve or branch gate is partially closed (`opening = x`
in `(0, 1)`), it throttles flow via a quadratic local head loss at the segment
inlet:

**ΔP_valve = R_valve(x, d) · Q²**, with
**R_valve(x, d) = (1 − x²) / (30 · d² · x²)²** (psi / gpm²),

where `d` is the outlet bore in inches (or 1½″ on a wye branch port) and `x` is
the fractional opening (`0` = shut/isolated; `1` = fully open, `R_valve = 0`).

- **Basis:** `convention` / illustrative teaching model (no manufacturer valve
  Cv table adopted yet; explicitly labelled illustrative on screen and in
  breakdowns). Chosen because it is strictly quadratic in Q, vanishes smoothly
  as `x → 1⁻` (exact parity with open valves), approaches ∞ as `x → 0⁺`, and
  produces realistic fireground gating drops (e.g. ~8 psi at 50 % / 150 gpm and
  ~68 psi at 25 % / 100 gpm on a 2½″ outlet).
- **Downstream pressure:** The valve drop occurs at the discharge/branch inlet,
  so the discharge line gauge reads `P_pump − ΔP_valve` while the pump manifold
  remains at `P_pump`. Reported separately as `valve.partial`, never folded into
  hose friction.

**A rating is a point, not a state** (owner's question, 2026-10-15). A
selectable nozzle's ring picks one of several fixed openings. Each is rated
as a pair, "Q_r gpm at NP_r psi" (TFT QuadraFog 30/60/95/125 gpm at 100 psi),
sized so that opening passes Q_r when the pressure at its inlet is NP_r. The
rated pressure is the same for every setting of that nozzle; the nozzle
pressure you actually get is not. It is whatever the line leaves at the
solved flow: NP = NP_r · (Q/Q_r)². Same pump, same hose, only the ring
turned (30 m of 1½″, C = 24, pump 125 psi, level, hand arithmetic from §3.1
and §3.3):

| Ring | Flow Q | NP at the inlet | Friction | Hose speed | Tip speed | Pump psi for NP = 100 |
|---|---|---|---|---|---|---|
| shut | 0 | 125 (static) | 0 | 0 | 0 | |
| 125 | 119 gpm | 91 psi | 34 | 6.6 m/s | 35 m/s | 137 |
| 95 | 96 gpm | 103 | 22 | 5.3 m/s | 38 m/s | 121 |
| 60 | 64 gpm | 115 | 10 | 3.6 m/s | 40 m/s | 109 |
| 30 | 33 gpm | 122 | 3 | 1.8 m/s | 41 m/s | 102 |

Lowering the ring makes a smaller opening, which raises the pressure behind
it **for a given pump pressure**; that is not what the rating states. The
rating only says which opening each position is. Over-pumping a 30 setting at
the 125 setting's pump pressure (137 psi) gives NP 134 (+34 %) and Q 35 gpm
(+16 %): mild, because Q ∝ √NP. A selectable nozzle does not hold NP; only an
automatic one does (below).

**Law versus claim.** Law (`physics`): Q = k·√NP for one fixed opening;
continuity; v = √(2gh). Claim (`published`, `verify`): that each ring position
has its own k such that it gives its labelled gpm at the rated pressure, and
that it keeps following Q ∝ √NP away from the rating. The manufacturer's
sheets give the rating pair; the ones consulted give no flow-versus-pressure
table off the rating, and none says where the rating pressure is measured
(§3.13: taken as the flowing pressure at the nozzle inlet, `convention`).
The rating pressure is per nozzle: TFT GF3D2S is rated at 75 psi, Akron
Turbojet 1720 lists 100 and 75. The app labels rating values as the
manufacturer's and results as calculated.

**First runtime manufacturer subset (2026-10-24).** Existing fixed-orifice
and selectable laws, no new law. Product pages rechecked on this date:

| Catalog id | Settings / fixed flow (US gpm) | Rated psi | Inlet | Source |
|---|---|---|---|---|
| TFT-GF3C2S | 30 / 60 / 95 / 125 / 150 | 100 | 1½″ | [TFT GF3C2S](https://tft.com/product/gf3c2s/) |
| TFT-GF3D2S | 30 / 60 / 95 / 125 / 150 | 75 | 1½″ | [TFT GF3D2S](https://tft.com/product/gf3d2s/) |
| AKR-17204001 | 30 / 60 / 95 / 125 | 100 | 1½″ | [Akron Turbojet 1720](https://www.akronbrass.com/turbojet-nozzle-100psi) |
| AKR-48634028 | 175 fixed | 50 | 1½″ | [Akron Assault 48634028](https://www.akronbrass.com/mid-range-assault-nozzle-175gpm-50psi) |
| AKR-1723P | 95 / 125 / 150 / 200 | 100 | 1½″ | [Akron Mid-Range Turbojet 1723P](https://www.akronbrass.com/mid-range-turbojetr-nozzle-with-pistol-grip) |
| PRO-368 | 95 / 125 / 150 / 200 / 250 | 100 | 2½″ | [Protek 368](https://www.protekfire.com.tw/handline-nozzles/selectable-gallonage-nozzles/105-368) |
| MAF-SS402 | 30 / 60 / 95 / 125 / 150 | 100 | 1½″ | [MAFCO SS series](https://www.mafco-fire.com/product/ss-series-handline-nozzles/) |

The last three are the station's truck nozzles (inventory 2026-10-19), added
2026-11-03 at the owner's request so their performance can be seen. Their
ratings are the researched rows of `data/catalog/nozzles.csv` (read
2026-10-21). A nozzle stays a catalog option whether or not reach data exist
for it (owner, 2026-11-03): reach decides only whether the stream states a
distance (§3.14).

Selectable models start at 95 gpm as a simulator choice, not a manufacturer
factory setting. Only the rating/settings/inlet are adopted; off-rating
Q ∝ √NP remains a model approximation, pattern remains drawing-only, and
reaction remains the existing method's estimate. No automatic regulation,
thread compatibility, stream reach or certification claim is added.

New equipment selections store optional `nozzle.inletIn` alongside the
rating and settings. Parsing and solving use that stored value even for an
unknown catalog id. Absent values retain the legacy catalog lookup (unknown
ids: unspecified inlet), so old documents keep their behavior. Custom rating
edits retain a stored inlet but clear the manufacturer id and artwork.

### 3.6 Nozzle reaction: `nozzle.reaction` ✅ (owner, 2026-10-17: ahead of the rest of M2)

| Nozzle | Law | Basis |
|---|---|---|
| Smooth bore | **NR = 1.57 · d² · NP** (lbf, in, psi) | `physics`: momentum of an ideal jet, F = 2·A·NP = 2·(π/4)·d²·NP; `published` TFT [E4] |
| Fog | **NR = 0.0505 · Q · √NP** (lbf, gpm, psi) | `published` TFT [E4]; the ideal momentum value is 0.0526. TFT notes it uses the inlet pressure and may overestimate |
| Open hose end | **NR = 1.57 · c · d² · p** (lbf, in, psi) | `physics`: F = ρ·Q·v with the jet's area c·A, so 2·c·A·p; c and d as in §3.4d |
| CGBVP shortcut | kg ≈ 0.24 · gpm at 100 psi | `convention`, p. 46: the `cgbvp-2019` method's fog reaction (§4), labelled "a 100 psi" (VC-05: ~4.8 % high) |

- Computed from the **solved** flow and nozzle pressure, never the rating:
  an under-pumped nozzle pushes back less. A shut nozzle: 0.
- Shown in lbf and kgf (1 lbf = 0.45359237 kgf, exact; `units.ts`). The
  design (§3.4b) picks the row; the method picks only the fog row.
- No pass/fail line: "one firefighter can hold about 70 lbf" (TFT's FAQ) is
  guidance, shown as such if at all.

Teaching point: at the same flow, a smooth bore at 50 psi pushes back less
than a fog nozzle at 100 psi (185 gpm: 69 vs 93 lbf).

### 3.7 Velocity: `flow.velocity` ✅ hose (drawing)

- **In a hose:** v = 0.4085 · Q / d² (ft/s, gpm, in). `physics`:
  Q = A·v, with 1 gpm = 0.002228 ft³/s.
- **At a nozzle exit:** v = √(2·g·h_p) = 12.18 · √NP ft/s, where h_p =
  2.307 ft of water per psi. `physics`.
- **Use:** particle speed in the drawing is the local velocity (scaled), and
  particles enter at a rate ∝ Q. A narrower hose shows faster, more spread-out
  particles carrying the same flow: **continuity**, A₁v₁ = A₂v₂, as the
  manual teaches (pp. 33–34).
- **As built** (`velocity.ts`, canvas): real time, unscaled; one particle
  per 1.25 gal, so the spacing is 1.25 gal / A and doesn't depend on Q
  (≈ 1.5 m in 2½″, 4.2 m in 1½″). Nozzle-exit velocity (`nozzleExitVelocityMps`) is shown in the Conceptos card and, since
  2026-11-02, drawn: drops along the stream's arc (§3.14) move at it, one
  per 0.125 gal (a tenth of a hose particle, so a handline's arc carries a
  dozen or more), constant speed along the arc (drag's slowing not drawn).

### 3.8 Pump: `pump.*` ✅ CX family curve/control and independent discharges; truck files pending

**CX family implementation basis (2026-10-25).** Adopt Waterous 810304,
rev 2020-06-04, impellers 71888/71896; the original and digitized 4000 shaft
rpm points are in `docs/reference/pumps/waterous-cx/`. Use piecewise-linear
interpolation, approximately ±3 psi read-off accuracy, and affinity scaling
P(Q,N) = (N/4000)² P_ref(Q/(N/4000)). Reference points (gpm, psi):
(0,224), (250,222), (500,218), (750,212), (1000,202), (1250,184),
(1500,154), (1600,140). This supersedes a generic rating-point envelope for
the first M3 implementation. F-2115's two 4000 rpm points cross-check within
5 psi; do not replace the graph with those different published values.

In the lay editor, source intake pressure defaults to zero. Hydrant supply follows §3.9. The model permits 2600–5000
**pump-shaft** rpm, plus zero for stopped. **Ceiling basis (owner,
2026-12-07):** every speed other than 4000 rpm is already an affinity
estimate, so the ceiling is not set where the data ends but where the
estimate meets the publication's pressure rating: the zero-flow head is
224 · (5000/4000)² = 350 psi, exactly the 350 psi maximum. The publication's
5200 rpm maximum would estimate 379 psi, beyond that rating, so it is not
used. The screen says the curve is an estimate at any speed but 4000 rpm;
there is no separate label for the top of the range. Speed scaling is an
approximation, not a claim that the other published curves have been
digitized. Engine power is not modelled, so at the ceiling and high flow the
curve may show a pressure a given truck's engine cannot deliver. Suction
capacity, tank plumbing and transients remain unmodelled.

**Primed pool practice (2026-11-23).** For this fixed exercise use the
4000 shaft-rpm 810304 curve directly as net pressure. The atmosphere is at
sea level, the water cool, and one clean 5″ × 20 ft hard suction with a
strainer connects directly to the pump. Waterous F-2093 fig. 3 gives combined
entrance and friction losses of 0.5 and 1.0 ft of water at 250 and 350 US gpm.
Interpolate linearly between those points. Following its gauge convention,
P_intake = −(lift in feet + tabulated loss in feet)/2.31, and
P_discharge = P_net + P_intake. The tabulated loss enters once.
[Waterous F-2093](https://www.waterousco.com/media/pdfs/f2093.pdf)

Balance discharge against the existing level, 30 m, C=2, 2½″ attack line
with the fixed 250 gpm at 100 psi nozzle opening from the second-discharge
exercise. Solve only within the two suction data points. The exercise limits
lift to 0.5–3 m. F-2115 p. 3 lists the CXN/CXR/CXV at 1000 gpm and 150 psi
net with one 5″ × 20 ft intake and 14 ft maximum sea-level lift. That row
bounds the choice of teaching conditions. It supplies neither a measured
exercise result nor an NPSH curve. Priming, cavitation and unit-specific
performance remain outside this exercise.
[Waterous F-2115](https://www.waterousco.com/media/pdfs/f2115.pdf)

**Drafting under the table's first flow (2026-12-30).** F-2093 starts at 250 gpm, so
a single 1½″ line from the pool had no reading. Below 250 gpm the suction loss is
now loss(250) · (Q/250)², the square law every other hose here follows, which meets
the static lift at Q = 0 and the table at 250. It is a **modelling choice**: the whole
band is worth at most 0.5 ft, 0.2 psi, so it cannot mislead a reading. Over 1000 gpm
there is still no reading.

**The operator's panel (`src/model/operator.ts`, 2026-12-30; owner: "whatever you
consider standard pump controls").** The open lay, its own curve and the one solver, with
the truck's state added. A truck in gear, with its own water open and nothing else moved,
reads exactly as the lay alone. What it adds:

- **Engine speed.** Shaft rpm = engine rpm × 2.27, the ratio on M11-5's plate. Idle is
  700 engine rpm (**assumption**, a usual diesel idle) and the top is 2200, which is
  4994 shaft rpm, under the 5000 ceiling above. Idle turns the shaft at 1589 rpm, below
  the 2600 the lay editor offers; affinity gives 35 psi there with no flow. Like every
  speed but 4000 it is an estimate.
- **Governor.** It holds the set pressure by turning the shaft at the speed where the
  curve gives P_set − P_intake at the solved flow (`shaftRpmFor`, affinity inverted). It
  cannot go under idle: a lower request gives what idle gives. Without water it returns
  the engine to idle.
- **Pump out of gear.** It adds nothing: a hydrant's water goes through at
  P_discharge = P_intake(Q). The loss through a stopped impeller is omitted.
- **Which water feeds it.** An open intake with a hydrant wins over the tank, whose check
  valve closes. The tank wins over a draft. Tank-to-pump losses stay omitted (§3.9).
- **Tank fill and recirculation.** One valve from the discharge to the tank, solved as one
  more open outlet (§3.4d) with a 1″ bore behind `valve.partial`. The bore is an
  **assumption**: 268 gpm at 100 psi. What it takes returns to the tank.
- **Priming.** The primer pulls the static lift, −h/2.31 psi, in a time that is an
  **assumption**: 10 s. NFPA 1911 allows a 1500 gpm pump 45 s (`verify`). An open
  discharge or an open tank valve lets air or water in, and there is no vacuum.
- **Not modelled, so not on the panel:** relief valve, engine and pump temperature, oil
  pressure, foam, cavitation. A pump that turns 30 s with no flow only gets a warning.

Pressure control uses P_source(Q) = min(requested psi, P_curve(Q,N_limit)),
where N_limit is the pump's own ceiling, the curve snapshot's `maxRpm`
(owner, 2026-12-03: fixed unless the pump is customized); a zero request
stops it. RPM control uses P_curve(Q,N) with N = `speedRpm`, the fixed
throttle; `speedRpm` has no effect in pressure mode. Solve the existing lay at trial discharge
pressure and bracket P_curve(Q_lay(P)) − P. Check both pump and lay balance;
a discontinuity is not an exact operating point. Beyond the last scaled
flow point, report no supported operating point; never extrapolate or clamp
flow. A shut lay uses zero-flow head (or the pressure set-point if lower).
Chart samples are engine results, with no hydraulic calculation in the UI.
Leave gaps at unsupported or unbalanced samples; do not connect across them.

The optional `source.pump` contains a numeric curve snapshot and operating
mode/speed; absent retains every existing fixed-pressure scenario. The
legacy `kind: fixed-pressure` field stays: without a pump it is an ideal
source, with a pump its `pressurePsi` is the governor request. Actual
pressure is solved separately and drives gauges, budgets and power.

- **`pump.envelope`.** The most net pressure the pump can give at a flow,
  through the rating points: **100 % of rated flow at 150 psi, 70 % at 200,
  50 % at 250** (net pump pressure; `published` NFPA 1911 [E10]). Between the
  points: piecewise linear (our **modelling choice**, stated on screen as
  such). Below 50 % flow: capped at the pump's maximum pressure. Above 100 %:
  `verify` against a real pump curve (Hale [E9]) before extrapolating.
  - **M11-5 plate data (owner handoff 2026-10-24).** Waterous CXVC22C,
    nominal 1500 gpm, gear ratio 1:2.27, governor 2400 rpm; plate points
    `1526 gpm @ 150 psi @ 1657 engine rpm`, `1050 @ 200 @ 1807`,
    `752 @ 250 @ 1920`. They are separate engine-speed points, not one
    fixed-RPM curve; the Waterous CX family curve (810304) is family-level
    and not yet calibrated to this unit. Reference:
    `docs/reference/vehicles/m11-5/`.
- **`pump.governor`.** Pressure mode: the discharge holds the set point
  until the envelope is reached, then follows it. RPM mode: the curve at a
  fixed speed; pressure moves with flow (§ affinity below).
  **Network/relay lower bound (`gga.ts`, 2026-12-20):** in the steady-state
  network solver, if upstream intake head exceeds the governor's discharge
  setpoint (`H_in > H_set`), a centrifugal pump cannot absorb head to reduce
  discharge pressure below intake. The solver transitions the pump to
  zero-boost pass-through (`H_to ≈ H_from`, `pumpStatus = "below-inlet"`,
  issue `pump-below-inlet:<id>`). This is a steady-state lower bound: in
  real operation, idle impeller rotation still adds residual pressure, and
  abrupt drops/returns in positive supply can produce transient pressure
  spikes before the governor reacts (requiring an intake relief valve or
  manual discharge gating). Single-truck hydrant lays (`pump.ts`) continue
  to report `unbalanced` / `below-inlet` below.
- **`pump.affinity`** (`physics`, [Hydraulic Institute pump curves](https://datatool.pumps.org/pump-fundamentals/pump-curves), constant efficiency assumed): Q ∝ N,
  H ∝ N², power ∝ N³. Used to scale the curve with engine speed in RPM mode.
- **`pump.discharge`:** P_discharge = P_intake + P_net. Tank-fed: P_intake ≈
  0 (the tank's head is ignored, a few psi at most).
- **`pump.power`:** water horsepower = Q · P / 1714 (hp, gpm, psi;
  `physics`, from 1 hp = 33 000 ft·lbf/min and 231 in³/gal). A 1000 gpm pump:
  87.5 hp at 150 psi, 82 at 200, 73 at 250.
- **`power.split`** ✅ `src/hydraulics/power.ts`, `tests/power.test.mjs`
  (owner, 2026-10-17: the whole lay's split, backlog ROADMAP §10e).
  Pressures along different paths don't add, but power does:
  every element uses W = Q·ΔP/1714 at the flow through it, so the shared feed
  counts at the total flow and each branch at its own. Σ over the lay = the
  pump's Q_total·P_pump/1714 (energy conservation, `physics`; elevation is
  stored as potential energy, not lost). Grouped as streams (nozzles: the
  useful part), friction, height and fittings; a downhill gain is a credit,
  as in the pressure split. Height is counted per line, pump to nozzle
  (Σ Q·k·Δh over the segments telescopes to it), so a feed that climbs and a
  branch that drops net out per line. 1714 is 33 000 × 12 / 231 = 1714.29
  (`units.ts`). Hand checks: one line, CGBVP, 150 ft of 1½″ up 4 m to a
  95 gpm @ 100 nozzle, 138.49 psi = 7.675 hp, split as its pressure split;
  an uneven wye (100 and 150 gpm nozzles) where the lay's efficiency, 63.9 %,
  matches neither line's pressure split (71.9 %, 58.0 %).
  - **What power is, as the screen must explain it** (owner, 2026-10-17:
    "barely heard about it in hydraulics class"). Power is the rate at which
    the pump works on the water: how much water it moves per minute times the
    pressure it moves it against, **potencia = caudal × presión**. Pressure
    alone is how hard the pump pushes; flow alone is how much water moves;
    power is both. Every psi the pressure split shows as spent is energy
    taken out of each gallon; power is that, per gallon, times the gallons
    per minute. Fireground hydraulics is taught in pressure because that is
    what the operator sets and reads; power belongs to pump and apparatus
    specs (the NFPA test points trade flow for pressure at roughly constant
    power: 100 % at 150 psi, 70 % at 200, 50 % at 250). The app uses it for
    one thing only: **it is the one quantity that adds up across the whole
    lay**, which no pressure does.
  - **Presentation** (owner, 2026-10-17: "useful when properly explained").
    Lead with **percentages**: "De todo lo que entrega la bomba: 45 % llega a
    los chorros, 40 % se pierde en fricción, 12 % sube el agua, 3 % en
    accesorios", with the stream share named as the lay's efficiency. The
    absolute figure (hp, and kW at 1 hp = 0.7457 kW, `units.ts`) is
    secondary, with the explanation above one tap away; never a bare "hp"
    with no words.

### 3.9 Supply: `supply.*`

**Multiple discharges and tank endurance (2026-10-25).** Optional root
`discharges` are independent open/shut outlets on the same pump manifold.
Each has a stored bore and its own hose tree. All pump outlets may be empty;
the pump-only drawing provides connection targets without a dummy hose. The root has no hose or wye;
continuity gives Q_pump = ΣQ_outlet at one common pressure (§2). No generic
wye allowance is charged at the manifold, and no unverified internal truck
plumbing loss is invented. Outlet adapters retain §3.10's selected method.
A shut gate isolates its downstream readings; an open empty discharge uses
§3.4d with its stored bore. Existing scenarios without discharges retain
their single outlet. These are optional version-1 additions with no change
of meaning for existing fields.

`source.tank` stores capacity and remaining volume in US gallons, explicitly
entered for the scenario; no M11-5 capacity is assumed. Conservation of
volume (`physics`) gives t_minutes = V_gal / Q_gpm and
V_next = max(0, V − Q·elapsed_seconds/60). Q is the total solved pump flow,
including open empty outlets. Zero flow means no consumption and no finite
emptying time; unavailable/unbalanced delivery has no endurance estimate.
The optional teaching clock integrates successive steady solutions and
pauses when the page is hidden or a scenario is loaded. Running state is
local, never shared or restored. At empty, supply is disconnected: all
flows stop and downstream pressure is unavailable (trapped water history
is not modelled). Refill is an explicit action. Tank head, suction limits
and tank-to-pump plumbing remain unmodelled and are stated on screen.

- **`supply.fixed-pressure`** ✅: the source is a set pressure. It models a
  pump at a set discharge and a **standpipe outlet** on the fire floor.
- **`supply.tank`** ✅ volume/endurance/teaching clock (2026-10-26), as
  defined above. ⏳ Tank-to-pump line capacity and suction losses require
  apparatus data; no arbitrary maximum gpm is imposed.
- **`supply.hydrant`** ✅ fixed comparison exercise: static/residual curve,
  Q₂ = Q₁ · ((P_s − P₂)/(P_s − P₁))^0.54 (`published` NFPA 291 [E8];
  the same form is printed, with a worked example, by [E16]; `verify`
  against NFPA 291 itself).

**Hydrant comparison (2026-11-24).** Use the USFA chapter 3 diagram 3-1
example (65 psi static, 30 psi residual at 500 gpm), treating the residual
hydrant as the teaching supply node. Hydrant barrel and individual outlet
losses are omitted. Invert the published 0.54 flow-test relation to obtain
P(Q) = 65 − 35 (Q/500)^(1/0.54) over 0–500 gpm.
[USFA, p. 62](https://www.usfa.dhs.gov/downloads/pdf/publications/Water_Supply_Systems_Volume_II.pdf)
and [Stillwater, projection equation](https://stillwaterok.gov/DocumentCenter/View/585/Hydrant-Flow-Test-Example-PDF).

One or two equal 30 m runs of 2½″ (C=2) feed a generic CX at 4000 shaft rpm
and the level 30 m, 250 gpm at 100 psi discharge lay. Each parallel line
carries Q/2. Each path incurs one hose loss. A separate intake carries its
own branch flow, while a siamese outlet and its single intake carry total Q.
Unknown intake plumbing and siamese losses default to zero for a hose-only
upper bound. Optional sensitivity inputs apply the existing quadratic
appliance law (§3.10) as Δp_ref (q/350)^2, once per traversed component.
For the siamese the reference is for both branches flowing equally.
The 0–10 psi controls are exercise choices. Actual device-specific curves
for this 2½″ combination are outstanding. No numerical ranking of separate
versus merged intakes follows from nominal diameter alone.

**Adjustable hydrant.** Hold upstream static/residual pressures at 65/30 psi.
Vary the flow at 30 psi from 400–1500 US gpm, with 500 reproducing the
published teaching example. Other settings are hypothetical supply curves.
The range brackets the fixed rig operating points. For the Kennedy Guardian
K81-D use Δp=(Q_total/Cv)² for water. Published Cv for one and two 2½″ outlets
is 379 and 488 respectively. For the single 4″ and 4½″ pumper outlets use
583 and 600 from the 1000 gpm rows. Applying constant Cv at exercise flow is
an approximation. The coefficient includes the hydrant body. Count it once
downstream of the network curve. A large outlet has an ideal reducer or
splitter feeding the same 2½″ hoses. Legacy links retain ideal outlet losses.
[Kennedy Guardian, flow analysis](https://www.kennedyvalve.com/upl/downloads/kenn/products/documents/product-brochure-5-1-4-kennedy-guardian-hydrant-models-k81d.pdf)

**Sandbox hydrant.** Optional version-1 source.hydrant stores the connection,
outlet, capacity and two reference losses above. For each trial discharge,
use total delivered flow across all open paths to solve
P_discharge = P_intake(Q) + P_net(Q, rpm). The ideal governor can hold a
positive requested discharge between intake and available discharge. Requests
below inlet pressure require regulation outside this model. The supported
range ends at the tested supply flow, zero residual intake or the end of
the pump curve, whichever comes first. Beyond it, report unavailable.
Stopped means the discharge is isolated. A connected hydrant takes over
supply while the tank retains its stored water. Connecting an ideal-source
lay selects the CX family's reference RPM so it has a net pressure curve.

### 3.10 Branching and appliances ⏳ M4

- **`junction.continuity`** (`physics`): at a wye, flow in = Σ flows out, and
  one pressure at the junction. A tree from one source has one unknown per
  junction, solved by nested bisection.
- **`appliance.fixed`** (`convention`) ✅ for in-line fittings (adapter,
  valve) under `cgbvp-2019` and `physical`; ⏳ `us-training`, wyes (M4).
  A fitting at a joint adds a loss AL(kind, Q) to the series sum (§2). Each
  method carries its own table (§4). Wyes wait for branching (M4); adapters
  and valves do not, since a fixed loss is monotone in Q and `series.ts` can
  take it. As built: the loss is spent only while water flows (none at
  Q = 0); a coupling's gauge reads upstream of the fittings at its joint, and
  at the nozzle joint the fittings sit between the hose end and the nozzle;
  "sin dato" counts 0 and is labelled. An adapter belongs wherever the
  **coupling** sizes differ (1¾″ on 1½″ couplings meets 1½″ hose directly),
  read from the hose row's `couplingIn`, the pump's outlet size and the
  nozzle spec's inlet.

  | Fitting | `cgbvp-2019` | `us-training` | `physical` |
  |---|---|---|---|
  | Reducer, adapter, valve | 5 psi (p. 45) | generic "appliance" rule (training mapping) | same as `us-training` |
  | Wye | 5 psi | generic rule, on common-port flow | same as `us-training`, or the device's curve |
  | Trifurco | 5 psi (the wye's, by analogy; `verify`) | as the wye | as the wye |
  | Siamese | ~10 psi | generic rule, on common-port flow | same as `us-training`, or the device's curve |
  | Master stream device | monitor 10–25 psi | 25 psi | 25 psi, or the device's curve |
  | Aerial waterway | — | 25 psi | 25 psi |
  | Standpipe (whole system) | none (floor shortcut only) | 25 psi | n/a |
  | Eductor | 40 psi | none: manufacturer data only | "sin dato" |

  **`us-training` appliance rule (adopted, planned runtime).** The chart's
  clauses are adopted as this profile's appliance model (`published`,
  Colorado DFPC pumper chart Jan 2020, [E15] p. 1, read 2026-10-15;
  `coloradoPumperChart` in `references.ts`):

  **Provenance (2026-12-03).** The 0/10 psi at 350 gpm, 25 psi master
  stream and 25 psi aerial figures are the US driver/operator training
  convention taught from the IFSTA *Pumping and Aerial Apparatus
  Driver/Operator Handbook*. The Colorado chart is a state proctor card for
  that exam: a downstream copy, cited because it is openly published and was
  read, not because it is the origin. Instructor lessons, department sheets
  and IFSTA study sets found 2026-12-03 repeat the same numbers. They are
  secondary and share one origin, so they corroborate what is taught, not
  that the numbers are physically right. The IFSTA handbook itself has not
  been inspected (§9). The "Acerca de" methods text and the formula
  breakdown name the IFSTA convention and cite Colorado as the source read.

  - **Generic training appliance:** AL = 0 for 0 ≤ Q ≤ 350 gpm, AL = 10 psi
    for Q > 350 gpm. The threshold is strictly ">"; at exactly 350 gpm there
    is no allowance. The chart prints "Appliances + 10 psi > 350 gpm" and
    names "appliances" only generically.
  - **Master stream device:** 25 psi. **Aerial waterway:** 25 psi.
  - **Standpipe:** a **whole-system** allowance of 25 psi, independent of the
    number of floors (elevation stays separate, §3.2).

  Every allowance counts only for a **flowing** operation, so none is added
  at Q = 0, and each is evaluated at the flow **through the appliance** — for
  a wye or siamese, the total/common-port flow, not the per-branch flow.
  (The tree solver carries each wye's common-port flow; siamese feeds remain
  planned.) Each is
  counted **once per represented component or system**.

  **Scope and accounting.** The 10 psi is **not** claimed as a universal
  physical loss; it is a training allowance inside this profile's scope, and
  the profile does not claim to cover every appliance or fitting.
  Classifying a reducer, adapter or in-line valve as the generic "Appliances"
  category is an explicit **simulator training mapping** — our convention,
  not measured device data and not primary IFSTA verification. The profile
  never adds **any** training allowance (10 or 25 psi) **and** a detailed
  loss curve for the same device or system. A **standpipe outlet used as the
  source** (only the downstream hose is modelled, §3.11) gets **no** upstream
  standpipe allowance: that allowance stands for the unresolved internal
  system loss, is **not** a charge on every valve or floor, and is **not**
  summed with a full detailed riser loss for the same representation. A master stream and an aerial
  waterway are separate actual represented elements, each charged when both
  are present — there is no blanket "always add both". **Eductors** still
  need manufacturer operating data at the actual conditions; there is no
  universal 40/25 psi fallback.

  The rule is a step in Q: the residual never increases, but a monotone step
  does **not** guarantee an exact root — at the step there can be pump
  pressures with no solution. The screen labels the rule ("regla de 350
  gpm") rather than hiding it, and the no-root gap is handled as an
  unsatisfied balance (§2), built 2026-10-16 for the generic appliance;
  no arbitrary fallback number is used.

  All of these are **training conventions, not measurements.** None of the
  training sources found cites a test; the CGBVP and US figures disagree
  with each other (5 flat vs 0/10 stepped), and departments disagree too —
  several call wye, reducer and siamese losses negligible and do not
  calculate them. The one measured counter-example is narrow: the US Forest
  Service measured 1½″ appliance losses at 50 gpm in a **wildland hose-lay**
  test — **0.46 psi** (wye valve), **0.05 psi** (hose-line tee) and
  **0.77 psi** (tee with valve) — and concludes that omitting appliance loss
  is more accurate than assigning the flat 5 psi **for that wildland lay**
  (`published` [E11], read 2026-10-15). That is not universal structural
  flow or generic valve data, and it is not a Q-curve. Measured manufacturer
  data exists for monitors, eductors and now wyes (see §9).
- **`appliance.k`** (`physical`): ΔP = K · ρv²/2, or a manufacturer ΔP–Q
  curve. Elkhart publishes a per-port ΔP–Q chart for the B-100 / B-100-A /
  B-100-N wye (2.5″ inlet × two 1.5″ outlets), one-port and both-ports,
  reported as **total static pressure drop** and friction loss ([E5], read
  2026-10-15; the PDFs are now reachable). A K or curve is used only for the
  actual equipment, valve state and flow range it documents; a static-drop
  curve and a friction-loss curve for the same device are **not added
  together**, and the velocity-pressure change is not counted twice
  (Elkhart's method note: static drop = friction loss + velocity-pressure
  change [E5]). A K also needs its **reference velocity and diameter**
  documented, and a generic pipe-fitting K is not transplanted to a
  different fire appliance — the geometry, valve state and valid range must
  match. No curve is adopted yet.

  **Default appliance rule** (owner, 2026-10-15: "we are doing a fireground
  tool"; replaces "sin dato" under `physical`). Without a curve for the
  actual device, `physical` uses the Colorado allowances (the `us-training`
  rule above: 0 / 10 psi above 350 gpm, 25 psi master stream, aerial
  waterway and whole standpipe system), **labelled as a training
  allowance**, not a measurement. A device curve, once adopted, replaces the
  allowance for that device and says so; the two are never added.
  **Built (2026-10-16, owner: "show that they only count at 350 gpm +"):**
  `physical` (Modelo base) has `fittingStep` { 350 gpm, 10 psi, Colorado }
  in `references.ts`, applied to every reducer, adapter and in-line valve as
  the law `appliance.step`; the 25 psi master-stream, aerial and standpipe
  allowances wait for those elements. The coupling panel says "0 psi hasta
  350 gpm; 10 psi por encima" and whether it counts at the current flow,
  never "sin dato".

### 3.11 Standpipes ⏳ M2 (outlet), M4 (system)

- **Outlet as the source:** `supply.fixed-pressure` (§3.9). Outlet design
  pressure: `verify` NFPA 14 by edition before using a number.
- **`pipe.hazen-williams`** (riser): p = 4.52 · Q^1.85 / (C^1.85 · d^4.87)
  psi per foot (gpm, in), C ≈ 120 for steel. `verify` the form and C against
  NFPA 13/14.
- **`valve.prv`:** P_out = min(P_set, P_in − ΔP_valve). Depends on upstream
  pressure, so the solver walks the line forward; still monotone in Q.
  Set points: `verify`.

### 3.12 Extinguishment: `extinguish.fire-flow` ✅, `extinguish.absorption` ✅ (reference math, no default η)

- **Sourced reference thermodynamics (2026-10-19; built 2026-10-23).**
  Liquid water at 20 °C to vapor at 100 °C, both at **101.325 kPa absolute**:
  Δh = 2675.583 − 84.00730 = **2591.5757 kJ/kg**. Inlet density
  998.2072 kg/m³ gives 0.06297709 kg/s per US gpm and **163.21 kW/US gpm**
  (`physics`; numerical properties from [NIST WebBook](https://webbook.nist.gov/cgi/fluid.cgi?Action=Data&Wide=on&ID=C7732185&Type=IsoBar&Digits=7&P=0.101325&THigh=100&TLow=20&TInc=80&RefState=DEF&TUnit=C&PUnit=MPa&DUnit=kg%2Fm3&HUnit=kJ%2Fkg&WUnit=m%2Fs&VisUnit=uPa*s&STUnit=N%2Fm),
  formulation reference IAPWS [E6]). The earlier 4.18 × 80 + 2257 ≈
  2591 kJ/kg and 163 kW/gpm are reasonable rounded descriptions.
- This is **full-vaporization reference capacity**, an upper bound within
  those specified endpoints, not measured effectiveness or an absolute
  maximum for hotter steam. At this pressure saturation is 99.97430 °C.
- Built adjusted comparison: capacity = applied solved Q ×
  163.21 kW/gpm × `etaHeat`. **Heat-absorption effectiveness is not evaporated
  fraction**: unevaporated water can accept sensible heat. **No transferable
  measured fireground η was found (2026-10-22 audit).** The commonly cited 0.2
  is Särdqvist 1996 pp. 55–56, a planning assumption applied to a
  10.8 MJ/kg flame-extinction capacity (3.6 × 3), not the 2002 book and not a
  20% evaporation or contact fraction; the 2002 book gives no numeric water
  efficiency and says `c_w` has no data. 0.32/0.50/0.75 are design
  assumptions/calibrations (Barnett 1992, TP 2004/1, Grimwood); 0.385 L/s/MW
  is a flow factor; the 20% contact figure is an unverified Särdqvist &
  Holmstedt 2001 claim. The only controlled dataset, NISTIR 4625's four
  small-room tests, yields Särdqvist-derived 0.11/0.24/0.29 against an
  extinction capacity already assuming ~30–35% of fire heat removed; ~0.3 is
  his stated upper limit, not a general efficiency. FSRI's no-fire water
  mapping remains distribution evidence, not thermal η. The built API requires
  an explicitly assumed or narrowly matched sourced η, **with no default**;
  no coefficient is adopted here.
  Sources, pages and access limits:
  [audit](../reports/Water%20application%20efficiency%20audit.md).
- **API (built 2026-10-23, math only).** `referenceCoolingCapacityKw(Q)`
  returns Q × 163.2098917 kW for the applied flow, with no effectiveness
  factor. `compareHeatReference({ deliveredAppliedFlowGpm, referenceHrrKw,
  etaHeat })` requires an explicit assumed or sourced η object (value in
  [0,1], plus its rationale or source fields), rejects a missing or
  undocumented η, and returns reference capacity, adjusted capacity, the
  signed power difference and the thermal ratio. It has no default η, no
  residual-HRR prediction, no safe/extinguished state and no time to
  knockdown; equality is a power comparison, not an extinction criterion.
  No screen or scenario wiring.
- Available named **measured peak** HRRs from NIST's *Design Fires –
  Residential and Office Items*: [Test017](https://www.nist.gov/el/fcd/design-fires-residential-and-office-items/test017)
  conference chair B **0.447 MW**; [Test016](https://www.nist.gov/el/fcd/design-fires-residential-and-office-items/test016)
  stackable chair A **0.621 MW**; [Test027](https://www.nist.gov/el/fcd/design-fires-residential-and-office-items/test027)
  large armchair H **1.733 MW**; [Test029](https://www.nist.gov/el/fcd/design-fires-residential-and-office-items/test029)
  modified loveseat + two pillows **1.984 MW**; [Test034](https://www.nist.gov/el/fcd/design-fires-residential-and-office-items/test034)
  used sofa C + two pillows **4.021 MW**; [Test038](https://www.nist.gov/el/fcd/design-fires-residential-and-office-items/test038)
  Mattress C + bedding + two pillows **4.563 MW**. These are open, fully
  ventilated specimen/assembly experiments, not generic fires, sustained
  loads or measured required flows; no product presets are selected.
  Uncertainty, conditions, source-version discrepancies, access gaps and the
  API contract are in the
  [research report](../reports/Extinguishment%20heat%20balance%20foundations.md).
  A power difference or ratio supplies no extinction criterion, predicted
  HRR reduction, fire dynamics or time-to-extinction claim.
- The message the model must support: **flow sets the cooling capacity;
  pressure moves the flow and shapes the stream.**
- Its own folder (`src/extinguishment/`), never imported by the hydraulics.
- **Convention, `extinguish.fire-flow` ✅ first** (ROADMAP §11 decision 8).
  Required flow **Q = A_ft² / 3 × f**, Q in US gpm, A_ft² the **one fully
  involved floor's** area in square feet, f the fraction involved (0–1).
  The scenario gives area in m²; ft² is converted inside the law
  (`units.ts`). 40 ft × 30 ft = 111.483648 m² gives 400 gpm at f = 1 and
  100 gpm at f = 0.25. Source: NFA *Strategy and Tactics for Initial Company
  Operations*, Student Manual 3rd ed (2016), SM2-28 (PDF p. 102); the
  40 × 30 ft = 400 gpm example is SM2-29 (p. 103), where that flow is named
  for the **confinement, extinguishment and backup lines together**, and
  SM2-30 (p. 103) scales 1000 gpm to 500 at 50 % and 250 at 25 % involved.
  A **training convention, not physics**. Iowa (volume ft³ / 100) is not
  planned.
  - **Scope.** One building, **one fully involved floor**, f the fraction of
    that floor's area involved. Exposures and extension to further floors
    (SM2-31–SM2-35) are **out of scope** for this law.
  - **Limits are context, not caps.** This is a fire-service rule, not a
    heat-release model. Ed Hartin (commandcompetence.com) records that its
    original development assumed **≤ 50 % involvement**, and that it grows
    **increasingly inaccurate above 50 % or 1000 gpm** and for ceilings over
    10 ft. The engine therefore applies **no hard cap and no automatic
    halving**; it returns the number the convention computes. Independent
    cross-check: JIBC FIRE-1114 ch. 5 gives the same 40 × 30 ft at 25 % =
    100 gpm ([`extinguishment-research.md`](extinguishment-research.md)).

### 3.12b Compartment fire dynamics & flow path: `fire.two-zone` ✅ (CFAST-style teaching ODE)

Extends `src/extinguishment/` from static peak comparisons into a real-time
single-compartment **two-zone + flow-path** simulation (`src/extinguishment/compartment.ts`)
coupled to the live hydraulic lay's solved flow and onboard tank endurance.
Every sub-law is published fire-protection engineering; **no default $\eta$ is
adopted** and **no extinction or safety verdict is claimed**.

- **Standard $t^2$ fire growth (`fire.t2-growth`, `physics` / design-fire standard):**
  $\dot{Q}_{\text{fuel}}(t) = \min(\dot{Q}_{\text{peak}}, \alpha\,t^2)$ (kW),
  with NFPA 92 (Annex B) / SFPE Handbook (5th ed., Ch. 26) growth coefficients
  $\alpha = 0.00293$ (Slow), $0.0117$ (Medium), $0.0469$ (Fast), and
  $0.1876\text{ kW/s}^2$ (Ultrafast) (reaching $1055\text{ kW}$ at 600, 300, 150,
  and 75 s respectively).
- **Ventilation-limited burning ceiling (`fire.ventilation-limit`, `physics`):**
  Across open vertical vents $i$ (area $A_{o,i}$, height $H_{o,i}$), ventilation
  factor $V_f = \sum A_{o,i}\sqrt{H_{o,i}}$ ($\text{m}^{5/2}$). From Kawagoe
  (1958) / Rockett (1976) ($\dot{m}_{\text{air,max}} \approx 0.5\,V_f$ kg/s) and
  Huggett (1980) ($\Delta H_{O_2} = 13.1\text{ MJ/kg }O_2$, $Y_{O_2,\infty} = 0.232$):
  $$\dot{Q}_{\text{vent,max}} = 0.5 \cdot 0.232 \cdot 13100 \cdot V_f \approx 1519.6\,V_f \text{ kW}$$
  When vents are closed ($V_f = 0$), actual HRR is bounded by remaining
  compartment oxygen above the extinction floor ($Y_{O_2,\text{min}} = 0.13$,
  SFPE Handbook), reproducing **ventilation-limited choking** on door closure
  and **flow-path HRR surge** when a door or window is opened.
- **MQH upper-layer correlation & flashover thresholds (`fire.mqh-flashover`, `physics`):**
  McCaffrey, Quintiere & Harkleroad (1981, *Fire Technology* 17:98–119)
  $\Delta T_{\text{MQH}} = 6.85\,(\dot{Q}^2 / (V_f\,h_k\,A_T))^{1/3}$ with
  conduction-limited boundary conductance $h_k(t) = \max(\sqrt{k\rho c / t}, k/\delta)$
  (gypsum board $k = 0.17\text{ W/(m·K)}$, $\rho = 930\text{ kg/m}^3$,
  $c = 1090\text{ J/(kg·K)}$, $\delta = 0.016\text{ m}$; concrete $k = 1.6$,
  $\rho = 2400$, $c = 750$, $\delta = 0.15$). Flashover reference thresholds:
  Thomas (1981) $\dot{Q}_{\text{fo}} = 7.8\,A_T + 378\,V_f$ (kW) and MQH
  ($\Delta T = 500\text{ K}$) $\dot{Q}_{\text{fo}} = 610\,(h_k\,A_T\,V_f)^{1/2}$ (kW).
- **Two-zone ODE & Bernoulli vent flow (`fire.two-zone`, `physics`):**
  Following NIST CFAST (TN 1889v1) and Karlsson & Quintiere (2000, Ch. 4–6):
  tracks upper-layer mass $m_u$, temperature $T_u$ (ideal gas $\rho_u = \rho_\infty T_\infty / T_u$,
  $c_p = 1.005\text{ kJ/(kg·K)}$, ambient $T_\infty = 293.15\text{ K}$),
  smoke interface height $z_i = H - m_u / (\rho_u A_{\text{floor}})$, and oxygen
  fraction $Y_{O_2}$.
  - Plume entrainment (Zukoski et al., 1981): $\dot{m}_p = 0.071\,\dot{Q}_c^{1/3}\,z_i^{5/3}$
    with convective fraction $\dot{Q}_c = (1 - \chi_r)\dot{Q}_{\text{actual}}$ ($\chi_r = 0.30$).
  - Vertical vent flow ($C_d = 0.68$): integrates hydrostatic Bernoulli pressure
    difference $\Delta P(z)$ across each open door/window, solving floor pressure
    offset $\Delta P_0$ for quasi-steady mass balance to obtain per-vent neutral
    plane $z_n$, hot exhaust $\dot{m}_{\text{out}}$, and cool intake $\dot{m}_{\text{in}}$.
  - Upper-layer energy balance:
    $m_u c_p\,\mathrm{d}T_u/\mathrm{d}t = \dot{Q}_c - \dot{m}_p c_p (T_u - T_\infty) - h_k(t) A_{\text{wall,u}}(T_u - T_\infty) - \dot{Q}_{\text{water,gas}}$,
    where $\dot{Q}_{\text{water,gas}} = Q_{\text{applied}} \cdot 163.21\text{ kW/gpm} \cdot \eta_{\text{user}}$
    above $100\text{ °C}$ (requiring an explicit user-supplied `EtaHeat`, never a
    hidden default), tapering to liquid sensible heating ($4.184\text{ kJ/(kg·K)}$)
    below $100\text{ °C}$ where water does not vaporize.
  - **Honesty contract:** Water cooling lowers $T_u(t)$ and shows the live
    thermal ratio $\dot{Q}_{\text{water}} / \dot{Q}_{\text{actual}}$ across an
    explicit $\eta$ band alongside onboard tank depletion. It does **not**
    claim certified extinguishment, safe entry, or exact post-flashover CFD.

### 3.13 Pressures and speed: vocabulary

Three quantities that are often confused: **pressure** (psi), **flow**
(gpm, a volume per minute) and **speed** (m/s). A teaching aid and a rule for
labels on screen; no new law.

| Term (screen) | Meaning | Where in the model |
|---|---|---|
| **Presión estática** | pressure in a connected line with its nozzle shut: solved inlet pressure minus height; equals pump pressure minus height only when the whole path has no flow | §3.2; use the closed nozzle's solved reading, unavailable behind a closed gate or dry high point |
| **Presión de flujo / residual** | pressure at a point while water flows: static minus the friction so far | each coupling's gauge |
| **Presión en el pitón (NP)** | the flowing pressure at the nozzle **inlet**, behind the opening ("backpressure"). Ratings and the laws of §3.3–§3.5 use it. `convention`, `verify` where each manufacturer measures it | last node of the solver |
| **Presión a la salida** | the jet leaves into the air: **atmospheric**, 0 psi gauge, for every setting. The pressure has become speed | not modelled; nothing to show |
| **Caudal (gpm)** | volume per minute, Q = A·v; the **delivered** flow, a solved output, never typed in. A **target** flow is a requested value used for planning, not the delivered output (§2) | solver |
| **Velocidad** | in a hose v = 0.4085·Q/d² (§3.7); at the tip v = 12.18·√NP ft/s, which depends on NP only | §3.7 (both drawn) |
| **Reacción** | force on the hands (§3.6) | ✅ |

Rules that follow:
- At low flow friction falls to nothing, so **flowing pressure approaches
  static pressure**: a healthy gauge says little about how much water arrives.
- A lower ring setting gives a **faster, thinner** jet (tip speed ∝ √NP) that
  carries less water: speed is not flow.
- "Required pressure" in the app (`requiredPumpPressurePsi`) is the **pump**
  discharge pressure at which the nozzle gets its rated flow at its rated
  pressure: rated NP + friction at the rated flow + height. It is not the
  nozzle's rating.

### 3.14 Stream reach: `stream.reach` ✅ fitted per nozzle (owner, 2026-11-02; per nozzle 2026-11-03)

Use case (owner, 2026-11-02): show the water leaving the nozzle, the stream
drawn in world metres, landing where a real stream would. This is the
"defined use case" ROADMAP §4 waited for before reach data was used.

**A curve per catalog nozzle, not a catch-all one** (owner, 2026-11-03).
Each nozzle with a published reach table has its own fit to that table:

**R = c · Q^a · (NP/100)^b** m, "overall" reach (farthest droplets), Q the
actual flow (gpm), NP the nozzle pressure (psi), straight stream. The Akron
and Protek tables specify 32° in still air. Overall distance extends to where
the last droplets land. The drawing assumes a return to nozzle height.
`published` fits, least squares in log space to the "overall" rows of
`data/catalog/nozzle-reach.csv` (sources in
`docs/reference/nozzles/SOURCES.md`). Test: `tests/nozzle.test.mjs`, each
curve within 6 % of every row of its own table.

| Catalog id | c | a | b | Table (stated inside it) | Points, max error |
|---|---|---|---|---|---|
| AKR-17204001 (Akron Turbojet 1720) | 9.83 | 0.328 | 0.076 | 75–125 psi, 26–140 gpm | 12 (4 settings × 3 pressures), 4.1 % |
| AKR-1723P (Akron Mid-Range Turbojet) | 10.90 | 0.308 | 0.184 | 75–125 psi, 82–224 gpm | 12, 4.1 % |
| PRO-368 (Protek 368) | 13.16 | 0.263 | 0.167 | 75–125 psi, 82–280 gpm | 15, 5.2 % |
| smooth-bore-7-8 (generic 7/8″ tip) | 56.69 | 0 | 0.3014 | 50–80 psi | 2 (Akron style 1430 7/8″ tip), <0.01%; one tip, so NP alone |
| AKR-439-15-16 (also used by the generic 15/16″ tip) | 61.48 | 0 | 0.4185 | 50–80 psi | 2 (Akron style 439 15/16″ tip), <0.01%; one tip, so NP alone |

- **Stated** as “Alcance total” at the test angle in Directo (pattern = 0).
  For a selectable nozzle the rating and ring position must identify a tested
  setting. For a smooth bore the exposed tip must match. Use the inclusive
  tested nozzle-pressure interval for that setting or tip. The formula takes
  solved flow. Rounded flows printed in the table describe the measurements.
  The nearest measured pressure for that setting supplies a separate example
  of effective and overall reach, with its actual test pressure and flow.
  At an equal distance between rows show the lower pressure. Beyond the
  tested pressure interval, continue the curve with the physical ceiling
  below and label its drawn span “Dibujo ilustrativo”. Below it, the pressure law
  under “Pressure, on its own” replaces the curve.
- **Every other nozzle** (TFT G-Force, Akron Assault 48634028, MAFCO SS402,
  generic fog, the other smooth-bore tips, open end) draws an illustrative
  stream from the cross-maker curve **R = 7.1 · Q^0.37** m at 100 psi (`published`
  fit to the 31 "overall" fog rows at 100 psi, 30–250 gpm, each of 8 nozzles counting the
  same: Akron 1720/1723P, Protek 368, Elkhart 4000-10, SFL, SFM and two Chief XD; 17 %
  short to 27 % long, rms 14 %: makers differ that much. Until 2026-12-24 it was
  14.3 · Q^0.25, from 11 rows of the longest-reaching nozzles at 95 gpm and up, 15 % long
  for the 1720's 30 gpm ring and 40 % for the SFL's 125),
  with the ruler labelled as illustrative. No matching reach curve exists for those nozzles (SOURCES.md records
  where we looked); the generic 1″ and 1⅛″ tips also use the illustrative curve. Protek publishes
  1″ measurements for its own multi-purpose handline.
- **Pressure, on its own** (owner, 2026-12-24: a wider ring must not lengthen the
  stream when it costs the nozzle its pressure). Opening the ring does two opposite
  things: a thicker stream carries further, and the lower nozzle pressure that comes
  with more friction carries less. The hose decides which wins. For one opening,
  reach follows a `published` share of the pressure, S(NP), whose exponent grows as
  the pressure falls:

  | NP | S(NP) | Basis |
  |---|---|---|
  | 75 psi and up | (NP/100)^0.30 | Elkhart, 17 ring settings, 75–125 psi (0.15 to 0.48) |
  | 40–75 psi | S(75) · (NP/75)^0.42 | the same settings at 40, 50 and 75 psi (0.19 to 0.48) |
  | under 40 psi | S(40) · (NP/40)^0.63 | Freeman, solid tips 1″ to 1¼″ at 20 and 40 psi (0.57 to 0.67) |

  - **Inside a nozzle's own table** nothing changes: its curve rules.
  - **Below its table:** R(NP) = R(P₀) · S(NP) / S(P₀), P₀ the lowest tested
    pressure and R(P₀) the nozzle's own curve there, at the flow the same opening
    gives. No jump at P₀.
  - **Without a table:** R = 7.1 · Q₁₀₀^0.37 · S(NP), Q₁₀₀ = Q · √(100/NP).
  - *Fit:* the curve is within 4 % of 16 of the 17 Elkhart settings at 40 and
    50 psi; Chief XD at 95 gpm loses less and is up to 13 % off. Within 3 points of
    Freeman at 20 and 30 psi.
  - *Limits:* one maker's drop is applied to another's nozzle, and solid tips stand
    in for fog nozzles under 40 psi. Freeman's distances are effective work in a
    moderate wind, not the last drops, so only their ratios are used. The result
    is always labelled “Dibujo ilustrativo”.
  - *Worked:* Turbojet 1720, 1½″, pump at 125 psi, ring 95 → 125. With 30 m the
    nozzle goes 103 → 91 psi and the reach 44 → 47 m. With 200 m, 52 → 36 psi and
    34.9 → 32.2 m; before this it read 37.4 → 37.5 m.
  - *Makers differ in the normal range.* On that 30 m line, Elkhart's own curves for
    the same two rings give 34.1 → 33.4, 33.8 → 33.1, 33.8 → 33.6 and 36.7 → 42.1 m.
    “More gpm reaches further” holds for the 1720, not for every nozzle.
  - *History:* until 2026-11-06 the drawing's length was Q / rated Q, which is √(NP /
    rated NP): right about pressure, blind to the ring, and in pixels. From then to
    2026-12-24 the curves carried pressure almost only through the flow.
- **A nozzle short of pressure looks weak** (owner, 2026-12-24): the drawn core breaks
  into pieces, thinner and further apart, from 95 % of its rated pressure down to 40 %,
  where only the first fifth is whole. `convention`, illustrative: reach says how far
  water lands, not how good the stream is, and no source here measures that. It changes
  no figure. An open end has no rating and never looks weak.
- **Pattern** × (1 − 0.7 · pattern), fog only: `convention`, illustrative;
  a wide fog carries a fraction of a straight stream.
- **The shape of a pattern** (owner, 2026-12-25; drawing only, it changes no figure).
  A fog pattern is a cone that opens at the tip and breaks into drops, not a thin arc:

  | Pattern | Cone, whole angle | Basis |
  |---|---|---|
  | `Directo` (0) | none: a solid core that frays | straight stream |
  | `Medio` (0.5) | 30° | `convention`: the sources name a narrow fog but give no angle for it |
  | `Neblina` (1) | 100° | `published`: NFPA 1964 (2018) §4.2.1, straight stream to at least 100°; Akron lists 120° for its Turbojets |

  Angles between are linear. Drops slow in the air, so the cone stops opening: its
  half-width is R·(1 − e^(−s·tan(angle/2)/R)) at s metres, R = 2 m + 1.5 m · pattern
  (`convention`), and it fades towards its end. That the stream breaks up more and more
  from straight to narrow to wide fog is `published` (UL FSRI, *Impact of Fire Attack… Air Entrainment*).
- Effective reach runs ~3 m shorter (cross-maker fit 13.7 · Q^0.25, 10
  rows; 1720 alone 8.27 · Q^0.349 · (NP/100)^0.112, 4.5 %). The TFT rows
  (no reach kind stated) and the EN 15182 G-Force rows at 87 psi are not in the fit.
- Data not used: the Akromatic 5160 (automatic, not a catalog option until `nozzle.automatic`,
  ⏳ M2), and the TFT handline charts beyond their headline points (images).
- Q^0.26 to Q^0.37: doubling the flow adds 20–29 % reach. Drag-limited, so
  not the ballistic R = v²·sin 2θ / g (37 m/s at 100 psi would give 125 m
  at 32°; manual pp. 76–77).
- Each nozzle stores an optional aim above horizontal (0–90°, default 32°).
  At other angles the same-height arc is illustrative. For drawing only,
  scale its horizontal span by sin(2θ)/sin(64°) and its vertical control
  offsets by sin²(θ)/sin²(32°). This preserves the existing curve at 32°,
  aligns its initial tangent with the nozzle, and gives a finite vertical
  stream at 90°. At 0° the same-height arc vanishes and the tip spray remains.
  Bound the illustrative span by the equal-height vacuum range
  v²·sin(2θ)/g, using §3.7's Bernoulli exit speed and standard gravity
  9.80665 m/s² (CGPM 1901). Scale the vertical control offsets by the same
  factor. This is an upper limit for drawing weak streams, derived from
  projectile motion in the manual (pp. 76–77). It supplies no field estimate.
  With a documented reference angle, straight stream and a supported operating point, the interface may give the geometry's horizontal distance as an
  explicitly unvalidated projection. Its field error is unknown. The 0° and
  90° endpoints give zero same-height span in this construction. The redesigned
  `Tendida` does not show that distance (owner, 2026-12-23; `UX.md` §6): the
  sin(2θ) scaling makes 45° reach farther than the tested 32°, and no table
  here backs that.
- **Below nozzle height the stream falls to the ground** (`convention`, drawing
  only; owner, 2026-12-23; ✅ `drawnStream` in `src/lib/canvas/stream.ts`, sized by
  `levelSpanM` from `reach.ts`). The arc ends back at nozzle height. From there, continue the same curve with its own slope
  and bend at that point:

  **drop(d) = 1.25 · tan θ · d + k · d²**, **k = 35 · sin 64° / (24 · R · cos² θ)**
  = 1.311 / (R · cos² θ)

  d = metres beyond the arc's end, R = the span in metres at 32° (after the
  vacuum ceiling above, when it applies), θ = the aim. For a nozzle h metres
  above the ground it lands at d = (−s + √(s² + 4·k·h)) / (2·k), s = 1.25 · tan θ.
  At 90° the water comes down at the nozzle; with h ≤ 0 there is no fall.
  *Basis:* the arc is the cubic (0, 0), (0.4 R, 0.4 H), (0.8 R, 0.25 H), (R, 0)
  with H = R · tan θ. At its end its slope is −1.25 · tan θ and half its second
  derivative is −(35/12) · tan θ / R. Putting in the sin(2θ)/sin(64°) span gives
  k. This is the arc's second-order continuation, so it adds no constant and has
  no kink. The 1/cos² θ is also how a projectile's path bends.
  *Worked:* R = 43.8 m at 32°, nozzle 7.25 m up: k = 0.0416, d = 6.8 m. At 0°:
  15.6 m; at 60°: 2.9 m. Checked against the cubic's numeric derivatives at 0,
  10, 32, 45, 60 and 85°.
  *Limits:* reach is still measured at nozzle height, as above. The landing point
  is never given in metres and never called reach. Drag beyond the arc's end,
  break-up and wind are not modelled, and nothing was measured. The approved
  drawing used k = 0.04 at every angle, 0.1 m off at 32° from the 3rd floor.
  The percentages in the table above are the maximum absolute relative
  deviations of the shipped coefficients from the tabulated overall distances,
  rounded to one decimal. The two-point fits have no spare points to assess
  predictive error. Field uncertainty has not been quantified for these fits.
  Wind speed, direction and drift are outside this model.
  The table fit can still be shown separately as a straight-stream reference
  at its reported angle (or with the angle explicitly unspecified).
  `src/hydraulics/reach.ts`.

## 4. Methods and the default model

A method selects the supported component loss **relationships and their
parameters** — the friction form and its coefficients, the elevation factor,
the appliance rule, the fog reaction — plus data tables read by those laws.
It is not a bundle of constants only: which relationship is supported is
itself a choice. **Equipment-specific coefficients and curves stay
separate** from the method, in the equipment and scenario data (a method
reads them, it does not carry them), and separate again from the numerical
algorithm (§2). Units are exact and fixed (§1): there is no approximate
"30 m = 100 ft" axis, and no method changes a conversion factor.

A method is a **named selection of independent choices**, not a black box.
The engine reads the choices, never the method id, so a preset and a
**user-defined method** are the same kind of object: a preset just fills the
choices with someone else's values. Custom profiles **clone and version** a
full configuration and are saved in the scenario document. Built-in
defaults, user measurements and explicit assumptions retain their
provenance. (Owner, 2026-10-15: methods must be swappable and
user-definable.)

**Default model.** The default UI name is **"Modelo base"** (owner,
2026-10-15; not "Física": friction is an empirical table and appliances are
training allowances, so it is a chosen basis, not physics alone); its
internal id stays `physical` for now (legacy), and it is a **source-based
descriptive default** — a chosen basis, not a claim that every value is
measured or complete. Component by component:

| Component | Default relationship | Source / status |
|---|---|---|
| Conservation (mass + energy) | steady-state, pressure-dependent; emitter `q = C·p^γ`, γ ≈ 0.5 for open nozzles | EPA EPANET manual [E2] §3.1, §3.3, §12.1 |
| Hose friction | `FL = C·(Q/100)²·(L/100)` | Colorado DFPC generic C table [E15] p. 2; form supported by USDA [E11] App. C p. 11; a measured C can override the generic value now (multi-point curves are a planned future law) |
| Elevation | `EP = (0.434/0.3048)·h_m psi` (hydrostatics) | `physics`; 0.434 psi/ft is the usual published approximation, not an exact constant |
| Appliances | the actual device's ΔP–Q curve when adopted; else the Colorado allowances, labelled | [E15] p. 1; owner 2026-10-15; curves not yet adopted (§3.10) |
| Source | fixed pressure or the sourced **CX family** curve (§3.8) | certification/test points are not a measured full curve |

**Runtime status.** Only the existing `physical` and `cgbvp-2019` profile
parameter sets are implemented; `us-training`, user methods, the read-only
picker requirement below, and the **arbitrary target-flow planning mode**
(§2) — beyond today's rated-flow inverse — are **planned for the next
refactor**, not shipped behavior. Nothing in §3.10's adopted `us-training`
rule or §9's mapping runs today.

**Selecting and comparing** (owner, 2026-10-15; replaces "`cgbvp-2019` is a
read-only reference, never a preset"). No method is privileged. Two slots:

- **Método:** the one the app calculates with; default "Modelo base".
- **Comparar con:** any other method, or none. When set, the same scenario
  is solved again under it and the difference shown beside each number.
  It is a toggle so the second solve can be switched off when solving gets
  heavier (trees, networks).

**Built (2026-10-16):** both slots, in the Línea section, over the two
methods that run today (`physical` as "Modelo base", `cgbvp-2019`).
"Método" is stored in the scenario (`methodId`); "Comparar con" is a view
choice remembered per browser, off when it names the same method. A
"Fuentes" card lists what each term rests on under the chosen method.

**Naming (owner, 2026-10-17):** `cgbvp-2019` is shown as **"Manual de
Hidráulica CGBVP 2019"**, never bare "CGBVP 2019", so the method reads as the
manual it is (*Curso de Hidráulica aplicada a la lucha contra incendios*, the
title `SOURCES.cgbvpManual2019` carries). The same string labels the manual in
the breakdown and inspector citations; the Fuentes card keeps the official
title.
Clone, `us-training` and the user's own methods are not built.

Every method can go in either slot: `physical`, `cgbvp-2019`,
`us-training` and the user's own. **Built-ins are read-only,** so a number
labelled "CGBVP 2019" or "Colorado" always matches its source; **"Clonar"**
makes an editable, selectable copy (e.g. an instructor's version of the
CGBVP manual).

`us-training` is the US fire-service teaching model, labelled specifically
as the **Colorado DFPC pumper chart (Jan 2020)** and the rules of thumb that
go with it — not a generic "certified IFSTA" model. It is **adopted** for
planned implementation (owner, 2026-10-15): the 10 psi and 25 psi allowances
are verified from the Colorado chart (§3.10, [E15] p. 1), so direct IFSTA
verification is unnecessary to implement this specifically labelled Colorado
profile. The profile is **complete within its stated scope** — it
supplies the components §3.10 lists and makes no claim to cover every
appliance or fitting. The default borrows its appliance rule (§3.10) and
differs from it in elevation (0.434 vs 0.5 psi/ft); an allowance is always
labelled, and a measured device curve replaces it rather than adding to it.
Nozzle pressures it teaches (50 psi smooth bore handline, 100 psi fog, 80
psi master stream) are nozzle data, not method constants.

| Constant | `physical` (default) | `cgbvp-2019` (reference) | `us-training` (owner, 2026-10-15) |
|---|---|---|---|
| Elevation k | 1.424 psi/m | 1.5 psi/m | 1.640 psi/m (0.5 psi/ft) |
| Appliance losses | Colorado allowances, labelled; a device curve replaces them | fixed, p. 45 | 0 / 10 psi > 350 gpm; 25 psi master stream, aerial and whole-system standpipe (§3.10) |
| Fog reaction | 0.0505·Q·√NP | 0.24 kg per gpm at 100 psi | same as `physical` |
| Hose friction | same C table | same C table | same C table (it is the Colorado chart's) |

**Prior art — public calculator only.** A public Pump Forge PDP calculator
page (pump-forge.com, [E14], read 2026-10-15) is a **comparison**: it takes a
**target gpm and returns a required PDP** (the planning direction). Its
inline JavaScript shows a `us-training`-style model:
`FL = C·(gpm/100)²·(len_ft/100)`; elevation 0.434 psi/ft (its default); wye
and siamese each +10 psi when `gpm >= 350`; standpipe and aerial/deck gun
each +25 psi; the total PDP rounded. Two differences from our `us-training`
method: elevation is 0.434 psi/ft (ours: 0.5), and its wye/siamese gate fires
at exactly 350 gpm while the Colorado chart is strictly `> 350`. We neither
blend the two profiles nor claim they are identical, and **no automatic Pump
Forge preset is adopted** — a user can reproduce its numbers through a custom
profile. This is evidence about a **public calculator page** only; it does
not verify the site's separate private simulator, and no proprietary formula
is adopted.

## 5. Manual errors never encoded

From the review (§17.6) and `validation-cases.md`:

- Density in the volumetric-flow equation (p. 18).
- 10 m of water = 14.7 psi (p. 31; it is 14.2).
- Bernoulli missing ρ (p. 35).
- +22 % for 50→80 psi on a fixed orifice (p. 71; it is +26.5 %).
- Relay friction figures contradicting the manual's own C (p. 82).
- A universal 7 psi minimum intake as a cavitation criterion (p. 51).

## 6. Out of scope

| Topic | Why | Instead |
|---|---|---|
| Kinks | No published loss data (owner decision) | — |
| Stream reach beyond §3.14's fit | Jet breakup and drag; a ballistic arc overstates reach (manual p. 76–77 says so) | §3.14: a fit to manufacturer reach data where it holds, a labelled illustrative arc elsewhere; wind, aim and fog reach need their own data |
| Water hammer | Transient; needs its own model | Qualitative note |
| Drafting, NPSH, cavitation | Absolute pressure and pump data | Later, with real pump data |
| Hose collapse beyond the high-point rule | Structural data | — |
| Water temperature, density changes | Negligible at fireground ranges | — |

## 7. Formulas on screen

- Every element's breakdown names its law id, its inputs (in the screen's
  units and in the law's units when they differ) and its result, e.g.
  **FL = 24 × (100/100)² × (98.4 ft / 100) = 23.6 psi** · *Fuente: Manual
  CGBVP 2019, p. 39*.
- **The numbers come from the engine's breakdown**, never recomputed by the
  UI.
- Rendering: MathML (native in current browsers), plain HTML as fallback.
- Formula text and variable names: Spanish on screen; ids and code in
  English.

## 8. Tests

One test per law per source: against published tables or hand arithmetic,
written in the source's units and converted at the call. No tests for UI,
geometry or crashes (see AGENTS.md).

## 9. To verify before implementing

| Item | Law | Milestone | Where to check |
|---|---|---|---|
| Freeman constant 29.7 | `nozzle.smooth-bore` | built 2026-10-17 | verified: Colorado DFPC chart p. 2 prints `GPM = 29.7·d²·√NP` [E15]; IFSTA handbook not directly inspected |
| Discharge coefficient of an open hose butt | `nozzle.open-end` | built 2026-10-17 | c = 0.90 borrowed from NFPA 291's smooth round hydrant outlet ([E16]); a flow test of an open 1½″ and 2½″ butt, or a published butt coefficient |
| Trifurco allowance and outlet bores of the station's wye and trifurco | `appliance.fixed` (trifurca), `nozzle.open-end` (empty port) | built 2026-10-17 | the wye's 5 psi applied by analogy; 1½″ outlets assumed for both; the station's devices (or the CGBVP equipment list) and a manufacturer sheet |
| Flow independent of pattern on combination nozzles | `nozzle.selectable` (pattern) | M2 | TFT / Akron / Elkhart [E5] |
| Where each manufacturer measures the rated pressure (inlet while flowing?) | `nozzle.fixed-orifice` | M2 | TFT / Akron / Elkhart test notes [E5]; NFPA 1964 |
| Selectable nozzle off its rating: does each ring position follow Q ∝ √NP? | `nozzle.selectable` | M2 | Flow-versus-pressure curves from the manufacturer, or a flow test |
| Automatic nozzle behaviour at its limits | `nozzle.automatic` | built 2026-12-17 (idealised generic model) | Idealised piecewise constant-pressure law built; verify against specific TFT / Akron / Elkhart [E5] curves before adding manufacturer automatic models |
| Standpipe outlet design pressure | `supply.fixed-pressure` presets | M2 | NFPA 14, by edition |
| Envelope above rated flow | `pump.envelope` | M3 | A real pump curve (Hale [E9]; M11-1/M11-5 plates) |
| Hazen–Williams form and C for steel | `pipe.hazen-williams` | built 2026-12-18 (`gga.ts`) | NFPA 13/14 standard: `FL = 4.52 · Q^1.852 / (C^1.852 · d^4.87) · L_ft`, wet Schedule-40 steel `C = 120`, dry `C = 100` |
| PRV set points | `valve.prv` | built 2026-12-18 (`gga.ts`) | Idealised constant downstream pressure regulator (`H_to = P_set + k·z_to` when `P_from > P_set`, open pass-through below `P_set`, check-closed on reverse head); NFPA 14 Class I typical 100–175 psi |
| 1D water-hammer transient (`transient.moc`) | `transient.moc` | built 2026-12-18 (`transient.ts`) | Method of Characteristics (Wylie & Streeter 1993) with Courant-exact grid ($\Delta t = \Delta x / a$), Joukowsky limit $\Delta P = \rho a \Delta v$, critical closure time $T_c = 2L/a$, and linear valve closure $\tau(t)$. Wave speed $a$ in fire hose (`200–450 m/s`, default `300 m/s`) is explicitly labelled as an illustrative teaching parameter alongside rigid steel pipe (`1100 m/s`). Separate teaching lab, never mixed into steady-state solves |
| Appliance K or curves | `appliance.k` | M4 | Elkhart B-100 wye ΔP–Q chart, both ports / one port (2.5″ × 1.5″) [E5]; read as **total static pressure drop** (ΔP_S = H_F + ΔP_V), not friction loss alone |
| Wildland 1½″ appliance measurements at 50 gpm | `appliance.k` / `appliance.fixed` | M4 | USDA FS SDTDC wildland-hose-lay test: 1½″ wye valve 0.46 / tee 0.05 / tee+valve 0.77 psi at 50 gpm ([E11]; specific to that lay, not universal structural flow or generic valve loss) |
| Siamese loss is flow- and waterway-dependent | `appliance.k` | M4 | Humat Rural Hitch field test ([E12], 2021-12-10): straight box waterway (Qgpm, psi) = (504,4)/(873,6)/(1158,13); clapper (582,14)/(840,39)/(1158,45). The report's +40 psi above 750 gpm is an operational allowance, not a measured difference |
| Generic training "Appliances" mapping (reducers, adapters, in-line valves → 0/10 psi) | `appliance.step` | built 2026-10-16 | Adopted simulator mapping (§3.10); numeric allowance from Colorado [E15] p. 1. The 350 gpm boundary and the no-root gap are tested |
| Primary source of the 350 gpm appliance rule and the hose C table | `appliance.step`, `hose.friction` | open (2026-12-03) | IFSTA *Pumping and Aerial Apparatus Driver/Operator Handbook*, theoretical pressure calculations chapter: record edition and page; check strict "> 350" (Colorado, our rule) against "350 or more" (some IFSTA study sets); check whether it names reducers/increasers as appliances; check the C table against Colorado p. 2 (including 3″/3″ 0.677 and 5″ 0.08). Then cite IFSTA alongside [E15] |
| Monitor loss: use Elkhart's *total static pressure drop*, not friction loss alone (Python 299-11, friction only: 11/18/24 psi at 750/1000/1250 gpm) | `appliance.fixed` / monitor | M2–M4 | Elkhart catalog f9 05-43 and Python pressure-drop chart (read 2026-10-15) |
| Eductor: Elkhart 240 water bypass 2/6/11 psig at 60/95/125 gpm; foam mode needs 200 psi in, ≤ 130 psi out (≥ 70 psi drop, inferred), not CGBVP's flat 40 | `appliance.fixed` / eductor | M4 | Elkhart manual 98069000 Rev A, pp. 2–3 (read 2026-10-15) |
| Hydrant curve form | `supply.hydrant` | later | NFPA 291 [E8] |
| Reference water enthalpy and capacity | `extinguish.absorption` | M5 (reference math built) | Sourced 2026-10-19, built 2026-10-23: NIST water states, 20 °C liquid → 100 °C vapor at 101.325 kPa absolute; Δh 2591.5757 kJ/kg, 163.21 kW/US gpm (§3.12; [report](../reports/Extinguishment%20heat%20balance%20foundations.md)). Reference capacity, not measured effectiveness |
| Heat-absorption effectiveness η (not evaporated fraction) | `extinguish.absorption` | M5 (required input; no default) | **Audited 2026-10-22; no default adopted.** The cited 0.2 is Särdqvist 1996 pp. 55–56, applied to a 10.8 MJ/kg flame-extinction capacity (3.6 × 3), not the 2002 book and not a 20% evaporation/contact fraction. The 2002 book gives no numeric water efficiency and says `c_w` has no data. 0.32/0.50/0.75 are design assumptions/calibrations (Barnett 1992, TP 2004/1, Grimwood); 0.385 L/s/MW is a flow factor; the 20% contact figure is an unverified Särdqvist & Holmstedt 2001 claim. NISTIR 4625's four small-room tests give Särdqvist-derived 0.11/0.24/0.29 against an extinction capacity already assuming ~30–35% of fire heat removed; ~0.3 is an upper limit, not general efficiency. Future adjusted capacity requires an explicit assumption or narrowly matched measurement ([audit](../reports/Water%20application%20efficiency%20audit.md)) |
| Specific measured peak HRR references (not generic fire presets) | `extinguish.absorption` | M5 (reference math built; no presets) | NIST Design Fires specimen/assembly Tests017/016/027/029/034/038: 0.447/0.621/1.733/1.984/4.021/4.563 MW (§3.12 links; [report](../reports/Extinguishment%20heat%20balance%20foundations.md) retains uncertainty/conditions). No sustained-load or product-preset selection; no extinguishing-flow/η evidence |
| NFA fire-flow formula | `extinguish.fire-flow` | M5 (first) | verified 2026-10-16: NFA *Strategy and Tactics for Initial Company Operations* Student Manual 3rd ed (2016), SM2-28–30 (PDF pp. 102–103), Q = area_ft² / 3, 40 × 30 ft = 400 gpm; JIBC FIRE-1114 ch. 5 cross-check (same area at 25 % = 100 gpm) |
| Two-zone compartment fire, flow path, $t^2$ growth & MQH flashover | `fire.two-zone`, `fire.t2-growth`, `fire.ventilation-limit`, `fire.mqh-flashover` | Act III.1 (2026-12-18) | NFPA 92 Annex B ($t^2$ $\alpha$); Kawagoe (1958) & Huggett (1980) $\Delta H_{O_2}=13.1$ MJ/kg; McCaffrey, Quintiere & Harkleroad (1981) *Fire Tech.* 17:98–119; Thomas (1981) *Fire Safety J.* 3:205; Zukoski et al. (1981); NIST CFAST TN 1889v1 & Karlsson & Quintiere (2000). Explicit `EtaHeat` required for water cooling; no extinction verdict (§3.12b) |
| PLT-11 aerial envelope, load chart & monitor structural limits | `aerial.plt11` | Act II.4 (2026-12-18) | Evidence-only transcription from PLT-11 on-unit photos (`docs/reference/vehicles/plt11/handoff-v3/`): Simon-LTI HT3S-85 envelope (86.4 ft max platform elevation, 80.7 ft max reach, −4°..+75°, 9.6 ft heel pin), 48-row load chart (`plt11_load_chart.csv`, retaining conservative 250 lb water-tower platform conflict warning on −4..50°), single-stage pump plate (1504 @ 150/165, 1051 @ 200, 750 @ 250), monitor limits (2000 gpm parallel / 1500 gpm at 90°, nozzle ≤ 0° below 30° boom elevation), exact hydrostatic EP and nozzle reaction. Outrigger/tipping geometry and waterway ΔP–Q remain explicitly unknown |

**Primed pool in the sandbox.** The pool surface is at atmospheric pressure.
For the direct 5-inch, 20-foot suction with strainer, interpolate the Waterous
F-2093 figure 3 head losses between published flows from 250 through 1000 US
gpm. At zero flow friction vanishes. Between zero and 250 gpm or above 1000
gpm, report an unavailable operating point. Subtract (static lift in feet +
loss in feet) / 2.31 from net pump psi to obtain discharge gauge pressure.
The 0.5–3 m lift control assumes cool water near sea level. The 1000 gpm cap
uses the single 5-inch CX configuration in F-2115 p.3 as a teaching bound.
Prime, air leakage and cavitation transients are outside this steady model.
[Waterous F-2093](https://www.waterousco.com/media/pdfs/f2093.pdf) ·
[Waterous F-2115](https://www.waterousco.com/media/pdfs/f2115.pdf)

**Jet-assisted draft comparison.** For an unassisted 6-inch, 20-foot suction,
use the corresponding single-hose column of Waterous F-2093 figure 3, over
the same sandbox range. Existing scenarios default to 5 inches. For the
6-inch rig, TFT LIA-450 §5.2 describes a 1½-inch jet feed with a 1-inch
nozzle. Its figure 5.2B measures tank transfer with no pump suction applied.
Direct draft pressure recovery still needs a device curve or pump-connected
measurements. The sandbox therefore calculates a break-even condition.
At an assumed differential across the jet nozzle, estimate its flow by the
smooth-bore law (§3.4). At fixed shaft RPM and the same attack demand Q,
the pump must pass Q + Qjet. Required intake gauge pressure is the original
discharge gauge pressure minus the net head at Q + Qjet. This pressure is
downstream of all suction losses. Computing the actual assisted flow also
requires the intake pressure achieved by the device. The jet nozzle
differential is a sensitivity input independent of the discharge gauge.
[Waterous F-2093](https://www.waterousco.com/media/pdfs/f2093.pdf) ·
[TFT LIA-450](https://webdataapi.tft.com/documents/lia-450_07.pdf)

An optional assisted intake gauge reading closes the steady-state balance at
one operating point. Hold that reading and the assumed nozzle differential
fixed. Solve Pdis = Pintake + Hnet(Qattack + Qjet, RPM) against the same
attack lay, within the intersection of the pump and pool flow domains.
Each new operating condition needs its own readings for a measured comparison.

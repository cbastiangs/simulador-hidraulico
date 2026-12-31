# UX and visual design

> 2026-10-15. How the app should behave and look. Every screen follows this
> document; a change to it is a design decision, recorded here first. Written
> after the owner's tests of the first two screens (ROADMAP §10b).

## 1. Principles

**Display units (owner approved, 2026-10-26):** Ajustes › Vista offers
independent pressure (psi/bar), flow (US gpm/L/min), and distance (m/ft)
preferences, saved in this browser. Readings, editable values, gauges,
chart axes and canvas distance labels follow them. Switching units never
edits a scenario or adds an undo step. Typed values convert back at the
screen boundary; rounding is display-only. Small steps use the displayed
unit (bar controls step by 0.1 and 1 bar); physical large steps (hose lengths and floors) keep their size and
show the converted label. Diameters remain inches, tanks US gal and speed
m/s. Published formulas and engraved equipment scales keep their original
units with an explicit explanation. Old links and files retain m/in/psi/gpm.

1. **Operate equipment like equipment.** A nozzle has a bale you flick, a
   gallonage ring you turn, a pattern collar. A pump has a panel. Never a
   checkbox for an equipment state. **The drawn equipment is optional
   (owner, 2026-10-17):** the plain controls (fields, ± buttons, chips) stay,
   and both ways are fully functional — every state reachable in one is
   reachable in the other (§10.1 Operate). **In the redesign the plain
   controls are the default (owner, 2026-12-22),** with a ring's settings
   shown in the order it turns. The drawn nozzle returns as an option, or
   with the 3D view, to teach the twist, the pattern order and the gallonage.
2. **Every number three ways:** type it, step it (± buttons), or drag it
   on the canvas where that makes sense. Typed values are exact; drags snap.
   On `Tendida`, dragging is for where things are; settings live in the
   drawer (owner, 2026-12-23, §6).
3. **The canvas never moves on its own.** Scales are fixed; only the person
   pans or zooms (§2).
4. **Mobile first.** Works from 360 px wide; touch targets at least 44 px;
   no hover-only information; one-finger pan, pinch to zoom.
5. **Immediate feedback.** Every edit re-solves and redraws within a frame.
   Gauges and streams ease to new values (about 250 ms); nothing jumps.
6. **Honest picture.** Exaggerations are fixed and labelled (§2). Anything
   illustrative rather than computed says so.
7. **Spanish UI**, CGBVP terms (pitón, tramo, paño, bifurco, desnivel).

**Spatial learning direction (owner, 2026-10-27):** eventually support
spatial/3D presentation and exercises that connect affected floor area to
required flow and hose-size judgment, including 2½″ and larger. A top-down
floor plan is useful independently of 3D; the parked connection diagram
does not yet define this experience. Exercise interactions and delivery
order are still to be designed. Keep the NFA reference visibly distinct
from actual solved delivery and from a prediction of extinguishment.

The [fire-flow training draft](PLAN-fire-flow-training.md) (2026-10-29)
proposes the estimate/choose/reveal/adjust interaction and its mobile checks;
these remain planned behaviour, not implemented screens.

**Priority (owner, 2026-10-29):** defer that training view behind the hydraulic
quality pass, beginning with particles. Changes in solved flow must change
particle speed without resetting their phase. Consecutive hoses in the same
hydraulic segment share a clock, including when selection redraws a branch;
different branches use their own solved flow. Retain fixed volume per particle,
engine-derived velocity, zero-flow hiding and reduced-motion hiding. This is
steady-flow visualization, not water-front travel or hose-filling simulation.

## 2. The canvas

- **World coordinates in metres.** Horizontal is real horizontal distance;
  vertical is height. A hose is drawn at its true length: a section spans
  its horizontal run and its rise, and if the hose is longer than the
  straight line between its couplings, the slack is drawn as a sag
  (owner, 2026-10-16; replaces "horizontal = distance along the hose").
- **One uniform scale, no exaggeration.** 14 px per metre at zoom 1 in both
  directions, so lengths look like lengths.
- **The canvas fits the lay** (owner, 2026-10-16; replaces "the
  scale never changes on its own" and "bounds grow, never shrink"). The
  world is the lay plus margins, recomputed on every edit; the zoom fits
  its width (or its height, if that is smaller). Auto-fit goes down to 12 % so a long lay always fits without
  a scrollbar; − / + range 10 %–300 % (owner, 2026-10-14: zooming out must
  be possible).
  The canvas takes the height the window has (owner, 2026-10-14: "height was
  my gripe"; replaces sizing it to the lay): the window height minus about
  240 px of page above it when side by side, 55 % of the window on a phone, 260 px
  at least. The lay sits on the ground at the bottom. At street level, draw
  three floor guides above it. For an elevated lay, extend the guides to the
  hose bounds of the highest branch, including the margin above its couplings.
  Leave the sky above those guides clear. Dragging a coupling into that space
  reveals higher guides during the gesture. Floor labels
  name every 1st, 2nd, 5th, 10th… floor above the street, whichever keeps
  two labels at least 22 px apart (owner, 2026-10-16; replaces hiding them
  all under 20 px, which left a phone with none); "Piso 1" is always named.
  **The labels are a height axis** (owner, 2026-10-16: gauges and labels
  fought for the same spot): pinned to the view's left edge so they stay
  while panning, never hidden for a gauge, drawn over the drawing with a
  halo. **Gauges float above them**, lifted by a shadow, their reading
  haloed, and above everything else drawn, the spray included (owner,
  2026-10-17); a dial takes no pointer, so the bale under it still works.
- **Slack is always visible.** A hose in the air sags; slack on the floor
  (it cannot hang) is drawn piled in arches along the chord, taller when the
  chord is short. Drawing only; the hose's panel says "holgura x m".
  During a drag the world and zoom are frozen (refitting under the pointer
  would move the target) and refit on release. − / + set a manual zoom;
  "Ver todo" shows the whole lay.
- **Use the screen.** The page grows to 2000 px wide (the canvas takes the
  width the side column leaves); the fit zoom goes up to 220 %; the world is
  the lay plus margins (12 m before the truck, 16 m after the nozzle for its
  stream), 50 m wide at least. The first fit is measured on mount, not
  assumed.
- **Constant-size overlays.** Labels, handles and the nozzle keep their
  screen size at any zoom; hoses and the engine scale with the world.
  Gauges shrink with the zoom below 80 %, down to 75 % of their size (owner,
  2026-10-15: at a fitted phone zoom full-size gauges covered the truck).
  **Nozzles shrink the same way, down to 45 %** (owner, 2026-10-17: they
  were "comically big" zoomed out); their drag handles keep full size.
- **Labels stay with what they name** (2026-12-22, `src/lib/canvas/labels.ts`).
  A hose's caption reads length, size and the psi its friction takes,
  `30.0 m · 2½″ · −8 psi` (owner, 2026-12-22; it replaces the slack, which the
  hose's panel shows). It is the panel's "Fricción en este tramo", so a line's
  captions add up to the `Fricción` of its pressure bar; what a climb costs is
  `Desnivel` there, not on the hose. Under 0.5 psi, or with no flow, the psi is
  left out. A caption stays over its own hose and off the gauges: it shortens,
  then goes, rather than sit on another hose or under a dial.
  Reach labels are placed together, so none covers a gauge, another line's
  nozzle or stream, another label or the canvas's edge. The highest stream
  carries its label above its arc, the others inside their own arch, and on
  their own water as a last resort. They keep off the floor names when there
  is room, and take a shorter wording that keeps the caveat
  (`Ilustrativo · 37.4 m`, `≈ 43.2 m · sin validar`) before giving up. One
  with no place is not drawn: the reach button and the nozzle's panel have it.
- **Each nozzle shows its flow** (owner, 2026-10-17): "95 gpm" under it, or
  "cerrado", on every line. The header's gpm is what leaves the pump: on a
  single line the same number, on a branched lay the total of the lines.
- **Controls below the drawing,** never over it: zoom readout,
  − / + / Presión ideal.
- **Tap vs drag.** A press that moves less than 6 px is a tap: it selects
  (on the nozzle it also works the bale, open/shut; on a coupling it opens
  that joint's fittings; the hose itself opens the hose toolbar). More is a
  drag.
- *(The toolbars in the next three items go away with the approved `Tendida`, §6.)*
- **On-canvas editing.** Tapping a hose shows a small toolbar on the canvas
  with the hose sizes and −15 / +15 m. Tapping the engine selects the pump:
  its discharge outlet size (1½, 2½, 3″ or "same as the hose"); a different
  outlet size needs an adapter (MODEL.md §3.10; ROADMAP §11, decisions 5–6).
- **Nozzle toolbar (owner, 2026-10-17).** Selecting the nozzle opens a
  toolbar on the canvas like the hose's (desktop; the phone uses the sheet):
  the bale (Cerrado / Abierto), the gallonage ring's settings, the pattern
  at three stops (Directo / Medio / Neblina; the panel's slider sets anything
  between), "Quitar pitón" / "Poner pitón". An open
  end shows its flow and "Poner pitón"; a smooth bore has no ring or pattern.
- **Fittings (owner 2026-10-15).** Tapping a coupling (or the small ring at
  the pump outlet) opens a toolbar on the canvas, mirrored in the inspector,
  with that joint's adapter (named reducción/ampliación by direction, with
  the sizes). **No in-line valve toggle** (owner, 2026-10-16): an
  always-open valve only adds loss, and a valve is a kind of coupling, to be
  chosen as one when a coupling picker exists; a document that already has
  one can still remove it, and the engine keeps the fitting. **A coupling is
  named by what it is** (owner, 2026-10-16) — "Reducción 2½″ → 1½″",
  "Ampliación …", "Válvula 2½″", or a plain "Acople 2½″" — in the parts
  list, the panel, the menu, the gauge readings and the calculation
  (`src/lib/names.ts`). **Its loss is stated, never "sin dato"** (owner,
  2026-10-16): under Modelo base "0 psi hasta 350 gpm; 10 psi por encima
  (regla de 350 gpm, Colorado)" and whether it counts at the current flow;
  under CGBVP "5 psi fija". Inside the step, where no flow balances
  (MODEL.md §2), the pump's state says "En el escalón de 350 gpm · sin
  caudal exacto" and gives the pressures that leave it. The nozzle joint is edited in the nozzle's
  inspector panel. Fittings are drawn
  at the joint in their own colour and move with it. An adapter is only
  offered where coupling sizes differ. No loose items: a piece is always
  placed on the chain (the Piezas strip, below). **Accesorios automáticos** (a switch in Ajustes › Escenario, §4; on by default):
  on, every mismatch gets an adapter, drawn dashed and not removable while the
  switch is on; off, adapters are placed by hand (turning it off keeps the
  ones it had derived throughout the tree, including nested branches), and a mismatch without one shows a red "!" at the
  joint, a "Falta adaptador" button under the canvas, and "Línea sin
  conectar" on the pump header: no water flows until it is placed. Fitting
  losses get their own segment and legend line in the pressure split, with
  the CGBVP value beside "sin dato". Under `us-training` the 350 gpm step will
  be labelled.
- **Selecting and deselecting (owner, 2026-10-16).** The app opens with
  nothing selected. A tap selects; tapping what is already selected keeps
  it. Nothing selected again: tap or click empty canvas, Esc, or the **×**
  on the selection panel and on the floating toolbars. On a phone,
  deselecting also closes the sheet. With nothing selected the panel's
  body shows Línea and "Partes", the line's parts (pump, each hose and
  coupling, nozzle) as buttons, for discovery and the keyboard.
- **Pieces (owner, 2026-10-18).** A **"Piezas" strip** on the canvas's left
  edge (wider than a phone; a column, 78 px) holds what can be added: a
  hose of 1½″ or 2½″, Bifurco, Trifurco, a combination ("Neblina") or
  smooth-bore ("Liso") nozzle, and **Quitar**, the eraser. On a phone a
  "+ Piezas" button by the zoom controls opens it as a row of seven above
  the toolbar. **Tap a piece, then tap a spot**: picking one lights where
  it can go on **every drawn line** (`src/model/commands/pieces.ts`; owner,
  2026-10-18: a sandbox, not a line to switch to first) — a hose at every
  coupling, the pump outlet, the line's end, before a wye and on an empty
  outlet (which connects a line there); a wye at a coupling or the end; a
  nozzle on the nozzle; for Quitar, every hose, wye, hand-placed fitting
  and the nozzle. A spot that can't take it now is drawn dimmed and a tap
  says why (the parser's limits, "Una línea necesita al menos un tramo").
  A spot on another line places the piece there and makes that line the
  edited one. Each line owns the spots past the wye where it leaves the
  edited line. An empty outlet's spot comes with the line that draws its
  wye. On a branched lay a spot's ring is its line's colour. Where lines
  lie together, the later line's spot steps down, with a leader back to
  the point.
  A banner names the picked piece with "Cancelar"; a tap beside the spots,
  Esc, or selecting something puts it back. A piece goes back after one
  placement and what it made is selected; **Quitar stays picked** until
  "Listo", for clearing several things. Each placement is one undo step
  and says what it did. If no spot is in view when a piece is picked, the
  view shows the whole lay. Erasing a line's only hose after a wye
  disconnects that line; erasing a wye with one connected line rejoins it.
  **Adding and removing happen here, not in the panel** (owner,
  2026-10-18: "having any button control on the panel doing that feels
  really awkward"): the panel edits what a thing is, the canvas what is
  there. **Adding** happens only from the strip; the right-click /
  long-press menu keeps it for the selected thing, so the keyboard and
  screen readers can still build. **Removing what is selected happens
  where it is** (owner, 2026-10-18: "we should be able to remove stuff
  while there"): a red "Quitar" at the foot of its floating toolbar
  (desktop; just "Quitar", since the selection is highlighted beside it,
  or "Quitar con sus 2 líneas" when a wye takes its lines), a red × just above it on the drawing (phone, which has no
  floating toolbar), and Delete or Backspace. **Everything selectable
  offers it** (owner, 2026-10-18), a wye and the pump in a small bar of
  their own. What can't go shows it dimmed and says why: the pump, the
  pump's outlet, an open end, the last hose. Removing a plain coupling
  joins its two hoses, only when they are one size (otherwise one would
  quietly change size); a hand-placed adapter or valve goes from its
  coupling. The rules are Quitar's (`removalFor` in `src/model/commands/pieces.ts`),
  so the strip's eraser and the selection's button can't disagree. The
  coupling toolbar's "Unir tramos" is gone, since Quitar does it; the menu
  keeps "Unir los dos tramos". The phone's × ignores the click of the tap that made
  it appear.
  **Dragging a piece from the strip is deferred** (ROADMAP §10e):
  tap-then-tap is the phone's way anyway, and a drag would reuse the same
  spots.
- **Building the line (owner, 2026-10-15).** Hoses are added, split, joined
  and removed on the canvas; nothing needs the inspector:
  - **Context menu:** right click, or a press held still for 0.5 s on touch,
    on a hose (insert before / after, split in two, join with the next, lock
    or unlock its length, remove), a coupling (insert a hose here, join the
    two hoses, a wye or trifurco here), the nozzle (open/shut, take it off),
    the engine or pump outlet (insert at the outlet, apply the required
    pressure), or empty canvas (fit the view). The press that opens it already
    selects, so no entry only selects. The press is not also a tap.
  - **Every menu entry is in the selection panel too** (§10.5), since nobody
    discovers a long press, **except adding and removing pieces**, which the
    Piezas strip has (above); the common ones that remain (split, join)
    are also on the floating toolbar. A hint under the canvas names the
    menu.
  - **Edits keep the drawing still:** an inserted hose copies its neighbour,
    level and taut, so nothing else moves; a split meets halfway up the rise;
    a join takes the upstream hose's size and the combined length; a removed
    hose closes the gap (everything downstream drops by its rise). The
    nozzle keeps its fittings through all of them.
  - **Undo / redo** in the header ("↶ Deshacer", "↷ Rehacer"; Ctrl+Z,
    Ctrl+Shift+Z or Ctrl+Y). A drag or a burst of typing in one field is one
    step. Loading a preset is one undo step. Undoing a switch restores the
    previous lay, its reset point and earlier edits. Redo reopens the new lay.
  - **The engine solves one line or a gated tree.** A line is hoses,
    fittings and a nozzle; a wye splits it into branches, each with its own
    gate, hoses and nozzle, and a branch may hold another wye (nested wyes).
    **Branched lays are drawn in the same side view as a single line,
    every line at once** (owner, 2026-10-17: the separate top-down
    schematic lost the floors and the pressure split; "the same feel of the
    horizontal view"; "why can't we render both lines"). One line is **the
    edited line**: drawn on top, at scale, with its handles, gauges, hose
    labels and floating toolbars, and it is the line the pressure split and
    "Ver cálculo" describe. **Every line sits at its true height and
    lines overlap** (owner, 2026-10-17: hoses on one floor lie together;
    "allow overlap"), the edited line in front; hose labels carry a halo
    where hoses cross. Each other line shows its hoses with moving water
    at their own flow, couplings, its nozzle with bale and stream, and
    **its gauges — none hidden, each tagged with its line's name** above
    the dial; gauges that would overlap **sit side by side in a row**, not
    stacked in a column (owner, 2026-10-17): the slot left of the coupling
    first, then right, never past the lay's farthest nozzle and never over a
    nozzle's body. A gauge may also **join the row of a gauge just above
    it**, beside that gauge, and does so exactly rather than sitting a few
    pixels off (owner, 2026-10-17: two nozzles a floor apart, the lower one
    a little ahead, read as one row). A nozzle's gauge counts before it is
    placed, so the row is the same whichever line is edited. Dials stay
    inside the "Ver todo" frame; when no slot fits (a crowded phone view)
    a gauge goes up a row rather than drifting away from its coupling. The edited line's gauges past
    the first wye are tagged too. **Each line has a colour** (owner,
    2026-10-17), shown as a dot before its name: on its gauge tags, the
    hover tag, the "Reparto de" line, the wye panel and the per-line
    results, and as a band at each nozzle's inlet, like tape on a coupling,
    so a nozzle matches its gauges. Hoses stay hose-red; the colour follows the line's place in
    outlet order (`src/lib/line-colors.ts`, tokens `--line-1…6`), so it
    doesn't change with the line being edited, and the name tells apart
    lines that share a colour past the sixth. **Its couplings and nozzle drag straight
    away** (owner, 2026-10-17): pressing one makes that line the edited one
    and the same press moves it, no tap to pick the line first; a tap still
    only selects. A nozzle drags from anywhere on its body, not only its
    coupling end; the bale keeps its tap. Picking is needed only where lines overlap and the edited
    line's handle is on top. **Reaching what is behind:** on desktop,
    hovering an overlap brings the line behind forward with a tag
    ("Línea 2 · clic para editarla") and a click edits it; on any device a
    second tap on the same overlap (the same hoses, wherever the drawing
    has moved) edits the next line there in outlet order, with a toast
    ("2 líneas aquí · toca de nuevo para la siguiente"); right-click or
    long-press lists "Editar Línea n" for every line under the pointer;
    where line ends coincide a "×n" badge picks the next line's nozzle.
    Hover is only a preview, never the only way. **The wye in the side
    view** (owner, 2026-10-17: "side view doesn't need much detail"):
    the lugged inlet swivel, a round casting (not the reducer's taper:
    owner, 2026-10-17), the outlets leaving it one behind the other (the
    far one shaded and a little higher), and on top each outlet's
    quarter-turn ball-valve handle straight on the casting (owner,
    2026-10-17: a turn handle, no bonnet), staggered along it. The handle
    turns about its stem, animated — open, a bar along the
    hose; shut, turned across it toward the eye (its red end) — tapped to
    open or close. **Its close-up is drawn from above**: selecting the wye
    opens its panel with the gated wye seen from above — inlet swivel with
    rocker lugs, the Y casting, and on each arm a ball valve whose lever
    lies along the arm when open and across it when shut; each arm ends in
    its line's name and flow. It follows the Operate / Close-up
    preference: with plain controls each outlet has Abierta / Cerrada
    buttons instead. Below, each outlet with its flow and nozzle
    pressure and "Editar esta línea"; a note points to Piezas for
    connecting, disconnecting and removing. The edited line's hoses and nozzle use the ordinary
    canvas and inspector; an edit maps back to the segment it belongs to
    (`model/line.ts` `editLine`), hoses never merge across a wye and
    each line keeps a hose. **Wyes are placed, then built out** (owner,
    2026-10-17, ROADMAP §10e item 0): the Bifurco or Trifurco piece, or
    "Bifurco aquí" and "Trifurco aquí" (menu), on any
    coupling or the line's end put the device there; the hoses after it go
    on through its first outlet and the others start **empty**, gate shut.
    The wye's panel switches Bifurco ↔ Trifurco (a new outlet starts
    empty; going back needs an empty outlet). A hose piece on an empty
    outlet connects a line there (a 30 m hose of that size and the nozzle,
    shut, and that line is drawn); Quitar on an outlet line's only hose
    disconnects it (the gate shuts; not the last connected outlet). An empty outlet is a dashed card,
    "Salida vacía · boca de 1½″"; on the canvas a capped far spout. **Opened,
    it flows** (MODEL.md §2): the spout spills with its gpm in the warning
    colour, the panel says "⚠ Abierta sin manguera: N gpm al suelo", the
    results list "⚠ al suelo". Quitar on the wye rejoins the line when one
    outlet is connected, else takes every line with it. Empty outlets are
    not lines: no colour, no lane, no row in the pressure split. A feed hose's particles move at the feed's flow.
    (The rest of this item was replaced 2026-12-23 by "The results" in §6.)
    **The pressure split names the line it shows** ("· ● Línea 2", in the
    full bar and the floating one) and, on a branched lay, **starts with a
    row per line** — its dot, name, flow and a thin split bar — the edited
    one marked; tapping a row edits that line (owner, 2026-10-17). There is
    no "total" split: every line spends the whole pump pressure on its own
    path, so the bars don't add up, and the bar says so. **What does add up
    is power**: under the pressure split, a branched lay shows "¿En qué se
    gasta lo que entrega la bomba? · Toda la tendida" (MODEL.md §3.8
    `power.split`, owner, 2026-10-17): one bar in the pressure split's
    colours with percentages (streams, friction, fittings, height), a
    sentence ("De todo lo que entrega la bomba, 41 % llega a los chorros,
    46 % se pierde en fricción y 13 % sube el agua"), "Eficiencia de la
    tendida" (the stream share; the "Comparar con" method's beside it), each
    line's share of the streams by its dot, and, folded under "Ver en
    potencia", hp and kW per part with what power is and the formula with
    the pump's numbers. **Never a bare "hp"**: percentages lead, the
    absolute figure stays one tap away with its explanation. A downhill gain
    is a sentence, not a slice; "≈" in the 350 gpm rule's gap. A single line
    shows no such card (its split is the pressure split's): the Conceptos
    card gives the pump's power and says so. Under the power split, a
    read-only list gives every line's flow and pressures at once
    (ROADMAP §10c; MODEL.md §2). **Every gate is fully open or
    fully shut, independently**: a shut gate isolates its whole downstream
    subtree, whose flow reads 0 and whose downstream pressure is **unknown**
    (trapped water with no drainage history), never fabricated from the pump
    behind it. The source stays a **fixed pressure** — the ideal-pressure
    pump holds its outlet at the set value, capacity and curve still to come
    (§3, M3). No piece is offered that the solver can't compute.
- **Length lock, per hose** (owner, 2026-10-14; replaces the global
  "Largo fijo / Libre" toggle under the canvas). Each hose has its own lock,
  a button on its on-canvas toolbar, with a 🔒/🔓 on its label. Locked is the
  default (scenario `lengthFree` absent) and is stored with the hose. Dragging
  a coupling applies the lock of the hose that ends at it:
  - **Locked (tether):** the hose length is fixed. The coupling moves within
    the hose's reach and the hose sags if there is slack; dragged beyond
    reach it stops at the tether; a rise can't exceed the hose length. A taut
    hose stays taut when its height is edited (it slides along its reach).
  - **Unlocked (free):** the coupling goes where it's dragged and the hose
    resizes to span the gap, taut (length rounded up to 0.5 m).
  Either way, everything downstream moves with the dragged coupling (later
  sections keep their own run and rise). Snaps: run 0.5 m, height 0.5 m,
  magnetic to floor lines. A live label shows the values while dragging;
  **While dragging the nozzle the label leads with the floor/height only; the
  hose length is a small secondary note to the right of the nozzle** (owner,
  2026-10-17). Couplings keep "length · floor" in one label. Do not put the
  length back into the nozzle's main label.
  Drags start only on handles; dragging empty canvas pans. The horizontal
  run is drawing data only: the hydraulics use length and height (MODEL.md
  §3.2).
- **The pressure split follows you.** (Replaced 2026-12-23 by "The results" in §6.) The canvas fills the window, which pushes
  the "¿En qué se gasta la presión de la bomba?" bar below the fold. While that
  bar is less than half in view, a slim copy floats at the bottom of the window
  (pump pressure, the split bar); the full bar with its legend stays below.
- **Floors** are bands labelled "Piso 1, 2…" with their height in metres.
  Floor height defaults to 3 m and is editable.

## 3. Equipment and controls

- **Hose:** thickness proportional to diameter; couplings drawn as rings at
  each joint; an adapter at a joint where the coupling size changes (a
  fitting object, see §2 "Fittings"); length and size labelled on the hose.
- **Gauges:** real dials: ticks every 50 psi, numbers, needle, and the
  reading below. Same component everywhere (pump, couplings, nozzle).
- **Nozzle:** drawn as the model's own anatomy (§3.1): the shutoff it really
  has, its grip, rings, collar and teeth, with its working controls on the
  drawing and mirrored in the inspector:
  - **Shutoff:** the model's bale lever, slide valve or ball valve. Flick,
    slide, turn or tap it between shut and open. Partial opening is not
    modelled until a valve law with a source exists (MODEL.md).
  - **Gallonage ring** (selectable nozzles): the actual settings as
    segments. Where a model indexes its flow on the slide valve (POK), the
    index marks are drawn on the valve instead.
  - **Pressure ring:** a dual-pressure model's selection ring (POK
    50/100 psi) is drawn as part of the model; it is not worked until the
    rating story for dual-pressure automatics is decided.
  - **Pattern collar:** straight stream ↔ wide fog. Drawn on the stream.
  - **Stream:** grows and collapses with the flow; shape follows the
    pattern.
- **Pump header:** discharge gauge, pressure (a tape to slide, preset
  pressures to tap, and the typed field with ±1; "Pump control: tape and
  presets", 2026-12-09), **"Presión
  ideal"**, **"Ralentí"** and the flow, large, always in view (§4). The
  ideal pressure is what the pump needs for the nozzle to get its rated
  pressure (nozzle + friction + elevation + fittings, under the chosen
  method). **A reading first, a shortcut second** (owner, 2026-10-18,
  replacing "Ajustar", which solved the task for you): the chip reads
  "Ideal 132", turns green with ✓ when the pump is there, and a tap sets
  it; a tick on the pump's dial marks it. Single line with a nozzle only:
  an open end has no rating, and a branched lay has no single ideal yet. "Ralentí"
  (owner, 2026-10-16) is the kill: red, undoable, 0 psi today because the
  pump is an ideal pressure source; with the governor's RPM mode (M3) it
  sets the lowest RPM and the pump curve gives the pressure. On a phone the
  strip is a summary (pressure ±, Ideal, flow); selecting the pump opens
  its whole control in the sheet (large gauge, ±1 and ±10, Presión ideal,
  Ralentí, flow) above its detail.
  The outlets are the pump's detail; truck, governor and tank join it with
  M3 (ROADMAP §6).
- **Controls:** no unstyled browser defaults in the main UI. Segmented
  controls for small choice sets, ± steppers for numbers, sheets or side
  panels for inspectors.

### 3.1 Nozzle anatomy (owner, 2026-10-19)

The in-canvas nozzle and the close-up are drawn from one map of the model's
controls and their stations, `src/lib/nozzle-anatomy.ts`, with one entry per
researched row of `data/catalog/nozzles.csv` (columns `ctrl_*`). Stations,
hose to tip: **valve** (the shutoff body), **grip** (pistol, under the
valve), **barrel**, **flow** (gallonage or pressure ring), **pattern** (the
collar), **tip** (teeth, or a smooth bore's stack). A control sits at another
station when its model puts it there: POK indexes the flow on the slide valve
itself. A generic or hand-entered nozzle draws the shape from before
2026-10-19 (bale, ring when selectable, collar); a smooth bore draws its
shutoff and stacked tip; an open end nothing.

Control locations differ between models and may need tuning: `verify` in the
map and `ctrl_source` in the CSV say what still needs the model's plate,
photo or manual. What the drawings show today:

| Model | Shutoff | Flow | Pattern | Grip | Teeth | Checked |
|---|---|---|---|---|---|---|
| TFT Mid-Matic HM-VPGI | bale | — (auto) | collar | pistol | rubber | page |
| TFT Handline H-2VPGI | bale | — (auto) | collar | pistol | rubber | series |
| TFT G-Force GF3D2S | bale | ring | collar | pistol | metal | series |
| TFT G-Force GF3C2S | bale | ring | collar | pistol | metal | page |
| TFT QuadraFog FQS125F | bale | ring | collar | — | metal | page |
| TFT ThunderFog FTS200PS | bale | ring | collar | pistol | metal | page |
| TFT ThunderFog JTS250PS | bale | ring | collar | pistol | metal | note |
| TFT Handline H-VPGI | bale | — (auto) | collar | pistol | rubber | page |
| TFT Ultimatic BGH-125 | bale | — (auto) | collar | pistol | rubber | note |
| TFT Master Stream M-RS1000-NJ | — | ring | collar | — | metal | pending |
| Elkhart Chief XD mid/high tip | bale | — | collar | — | metal | series |
| Elkhart Phantom XD mid/high | bale | ring | collar | — | metal | page |
| Elkhart Select-O-Matic XD mid/high | bale | — (auto) | collar | — | metal | series |
| Elkhart X-Stream SM-1250 | — | — (auto) | collar | — | metal | pending |
| Elkhart Select-O-Flow CSW-LB | — | ring | collar | — | metal | pending |
| MAFCO SS Series S402 | bale | ring | collar | pistol | metal | series |
| Protek 368 | bale | ring | collar | pistol | metal | photo |
| Akron Turbojet 1720 | bale | ring | collar | pistol | metal | page |
| Akron Mid-Range Turbojet 1723P | bale | ring | collar | pistol | metal | page |
| Akron Mid-Range Assault 48634028 | bale | — | collar | pistol | — | series |
| Akron Akromatic 1250 5160 | — | — (auto) | collar | — | metal | pending |
| Akron 4AN Navy 2069 | bale | — | collar | — | — | pending |
| POK Slide-O-Matic 150/300 | bale | index (valve) | collar | — | — | pending |
| Viper VB9520 + Akron 1420 | bale | — | — | pistol | — | photo |
| Smooth bores (TFT FSS10-IF, Elkhart XD, Akron 1499) | bale | — | — | — | — | tip only |

- **Master streams draw without a shutoff:** the monitor's valve shuts them,
  not the nozzle. Their silhouette gets its own pass when monitors arrive
  (M6); until then the map is a placeholder.
- **POK's 50/100 psi ring is drawn, not worked.** Switching it would change
  `ratedPressurePsi`, and what an automatic regulates at each pressure is an
  engine question (MODEL.md §3.5), not a drawing one.
- **The researched catalog is not runtime yet** (ROADMAP §3): only linked or
  hand-edited documents carry a researched `specId`, and they already draw
  with its entry. When the catalog becomes runtime this map moves into it.
- **Each researched row draws its own art (owner, 2026-10-19).** The
  silhouette of both views lives per model in `src/lib/nozzle-art/`, drawn
  from that model's reference photos in `docs/reference/nozzles/`; `types.ts`
  is the contract. The full scrape/PDFs sit in that folder's gitignored
  `raw/` cache, with source URLs in `SOURCES.md`. The side
  view compresses length (a schematic) but keeps true diameters; the top
  view is true-scale, 14 units per inch; every diameter in the side view is 0.7 of the same part's in the top view, so the two agree on proportions (owner, 2026-10-22; master streams and the 4AN keep their own scale for now), and a plan projection: parts that
  hang below the axis (a pistol grip) are hidden by the body and not drawn,
  a bale is a U from above — an arm along each flank of the body, a pivot pin on each, the crossbar joining the arms at their free end — never its side profile (owner, 2026-10-21; a catalog's "slide valve" or "ball valve" names the valve inside, never the handle: every pistol-grip handline here — TFT, MAFCO, POK, Protek, Akron, Viper — works it with a bale loop; from the truck photos in `docs/reference/nozzles/photos/truck/`: every unit in the station inventory, the MAFCO SS402 included, has a bale handle), and a control
  mounted on the body's top face (slide rail and knob, flow index, ball
  lever) is drawn on the centreline — never at its side-view height (owner,
  2026-10-19). The bale's arms and pins share one offset (±`offset` from the axis); the
  side-view loop is never part of the top shell. Rubber teeth are drawn on
  the tip face, not as lobes around the bumper's outline. The ring's numbers are printed round the ring, as on the unit: each one faces the person holding the nozzle (behind it, tip ahead): tops toward the tip, baseline running across the axis (circumferentially, ascending values toward the holder's right, i.e. down the screen), squashed by cos θ as the ring turns it away, and they are never straightened for readability (owner, 2026-10-22; a tooltip will carry the readable value later) The selected flow is
  read from the horizontal readout in the close-up's top corner instead
  (owner, 2026-10-19). The art holds only the static shell; every working part —
  bale, slide, ball, ring numbers, collar ribs, stream — stays the
  component's, so it keeps moving. A row without art keeps the generic
  drawing; adding art is a file plus its `index.ts` entry.

## 4. Layout

| Width | Pump header | Canvas | Panel body (selection, Línea) | Results and formulas |
|---|---|---|---|---|
| ≥ 1024 px | atop the right panel, stuck while it scrolls | left, the rest of the width | right panel, 360 px | below canvas, collapsible |
| < 1024 px | one-row strip (pressure ±, Req., flow); tapping the flow selects the pump | full width, the rest of the screen; the page does not scroll (§8) | bottom sheet that slides up on selection (§8.2) | in the sheet, collapsible |

**Loading (owner, 2026-10-18).** The page is not server-rendered: built
without a screen, it laid out at the wrong size (no canvas width, neither
phone nor wide) and snapped into place seconds later on a phone, once the
scripts ran. `app.html` shows a splash (title, a bar, "Cargando…") until
the app mounts; the first layout drawn is the measured one.
On the home page the splash also says in one sentence what the simulator is (2026-12-30):
it is what a slow phone and a search engine read first (`ROADMAP.md` §11, "Being found").
The browser tab names the simulator while the starting lay is as it came, and the lay
once it is edited or another is opened.
A file that does not arrive is said, never left as "Cargando…" (2026-12-25): the splash
offers `Volver a cargar`, also after 12 s without the app; a page that fails later has
`+error.svelte`, and `error.html` stands in when not even that loads. A style of a part
that opens later does not stop the app: the part fetches it again.
**A lost style never closes a page (2026-12-31).** The styles of the first load come inside
each page (`inlineStyleThreshold`). They were files, one lost file kept the page closed, and
Google indexed that error as the home page. The error's words are written by the script when
something fails, so nobody reads them in a page that is well.

**One panel (owner, 2026-10-16).** The matrix in §10 is the screen's
schema: every row has **one home** in the panel, and every other place a
control appears (floating toolbar, context menu) is a shortcut to that home
(§10.5). Two panels, a fold and a floating pump card were tried the same day
and dropped: the pump was edited in two places and line settings in three.

- **One side panel, on the right**, the convention for a properties panel
  (Figma, CAD, EPANET) and closest to the hoses being edited. Left is a
  one-line grid change; the walkthrough and the tests with firefighters
  ask which side they look to.
- **Header: the pump**, always in view, because discharge pressure is the
  control a lay is set with. Gauge, pressure, "Presión ideal", "Ralentí",
  flow and the state. Tablets put it above the canvas, phones as the strip;
  the body goes below the canvas or in the sheet.
- **Body: what is selected.** Nothing: **Línea** (its name) and the
  parts list. The truck or the pump outlet: the pump's detail (Descargas: outlet
  size, fittings; Camión, Control and Abastecimiento with M3). A hose, a
  coupling, the nozzle: its editor, with × back to Línea.
- **Under the canvas:** view only (zoom, Ver todo, Cámara, Enfocar).
  **Header of the page:** undo and redo, **Escenario**, **Ayuda (?)**, and **Ajustes (⚙)**.
- The active scenario name is the page heading. **Cambiar escenario** opens
  the chooser directly, with tabs for examples and guided practices. The
  adjacent **Opciones del escenario** menu offers a blank lay, saved lays
  and link copying. On portrait phones the title and chooser get their own row.
  Practices are ordered 1–2–3, with the reserve case immediately after
  exercise 3. Group practices that load into the editor under “Practicar en el
  editor”. Group the hydrant and pool pages under “Prácticas independientes”.
  Their return link restores the working session. File import and export,
  text exchange, and reset sit under "Archivos, texto y reinicio". Loading an
  example or editor practice, creating a blank lay, resetting and pasting
  are undo steps.
- New lays and newly fitted nozzles use manufacturer models. The fog piece
  starts with an Akron Turbojet 1720 on a small coupling or a Protek 368 on
  a large coupling. The smooth-bore piece uses the corresponding Akron tip
  (§3.4 of MODEL.md). Generic models remain explicit equipment choices.
- **Ayuda (?)** is available at every width. It opens methods and sources,
  the tour, release notes, and installation and offline information.
- **The "Bifurcada" example** (the starting lay from 2026-10-18 until the
  Turbojet reach example replaced it on 2026-11-21). Its hoses keep
  their 30 m but are laid short and snaked on the ground (`runM`, drawing
  only). Branched lays open like every other lay, close enough to read and tap
  (owner, 2026-12-22; they opened in overview so both streams fit, and on a
  phone none of 15 taps along this lay's hoses opened one; 7 of 15 do now).
  **Ver todo** shows where the streams land. Group each flowing
  nozzle’s flow with its named gauge above the stream. The truck, wye and both
  nozzles fit the start view at 390 and 1024 px. Línea 2 goes up to the 2nd floor: the two nozzles never
  share a spot, and the two lines differ, which the welcome tour uses
  (§8.4). Coiled hoses caption in lanes below the ground, shortening the
  caption before two overlap.
- **Copy, paste, links (owner, 2026-10-18; ROADMAP §10e item 2).** Only
  the scenario travels (the lay, method, floor height, fittings mode),
  never Ajustes › Vista. A link carries the document in the URL's
  fragment (`src/lib/share.ts`), so it reaches no server and works
  offline. Opening one is one undo step over the lay that was open, says so in a
  notice, and clears the address, which would go stale with the first
  edit. "Pegar escenario…" opens a box that takes the copied text or a
  link, and says in Spanish why it won't open. Where the browser keeps
  the clipboard closed (an http address on the station's network), copying
  shows the text to copy by hand. What comes in passes `parseScenario`,
  like the presets; "Reiniciar" returns to the last thing loaded.
- **Settings, not buttons (owner, 2026-10-18).** A choice about the whole
  simulation rather than a piece goes in **Ajustes**, a dialog from the
  header's ⚙ (full width on a phone), never as a button in a panel.
  **Escenario**, saved with the lay, each change an undo step: Método de
  cálculo, Altura de piso, Accesorios automáticos. **Vista**, remembered
  per browser, changes no number: Comparar con, Manómetros, Grosor real de
  la manguera; display units go here when they come (ROADMAP decision 6).
  What a firefighter does on the fireground stays a control on the item:
  pump pressure, Ralentí, Presión ideal, gates and the bale, the nozzle's ring
  and pattern, a hose's size, length and lock.
- The panel is never hidden, so selecting does not resize and refit the
  canvas; it stays in view while the results scroll.
- Layout follows media queries, not `innerWidth`: a phone can report its
  980 px layout width while loading and never send a resize.

## 5. Visual style

**The street style (owner approved and built, 2026-12-23: §6).** `Tendida` is the
street; `Panel de bomba` is the same truck up close, in the look of sketch 4
(`design/style-sketches.png`): a painted steel panel, big gauges, levers and plates.
The other views keep the older style below until they are moved over.

| Role | Day (`Claro`) | Night (`Oscuro`) |
|---|---|---|
| Sky | `#DCE3E6` | `#26334C` |
| Signs, drawer | `#FFFFFF` | `#0F1B31` |
| Text, outlines, selected | `#10213F` | `#F3F6F9` |
| Hose, truck | `#C8281D` | `#E2382B` |
| Water | `#1C7BC0` | `#6CBDF5` |
| Road | `#59626A` | `#2B343F` |
| Warning | `#F8A91C` | `#FFB62B` |
| Steel panel | `--steel`, `--steel-line`, `--steel-dark` | the same tokens, darker |
| Gauge face, rim and engraved plates | `--gauge-face`, `--gauge-black` | cream dims, black stays |

`Auto` follows the device. In `Claro` the street is by day, which ends the
always-dark stage of 2026-12-19 on `Tendida`.

1. **Square signs show or select; round buttons change something.** Filled means on
   or selected.
2. **Full colour is for hose, truck, crew and water.** The city stays pale, so the
   readings win.
3. **Amber only means something is wrong,** always with a triangle and one line of
   text at the part. The button that fixes it is amber too. Red is never a warning
   here: it is the hose and the truck.
4. **One scale for everything, and the road is the ruler** (1:1, as since
   2026-12-20). Changing a value does not move the view.
5. **Every hose has a thin outline.** Plain red on the day road has a contrast of
   1.1, so someone who does not see red well would lose it.
6. **The street is Lima:** low houses, open third floors, water tanks, the hill with
   its cross. It is background, never information.

**Lettering:** National Park, one family in five sizes: 14, 17, 21, 26 and 41 px.
SIL Open Font License 1.1. Ship the Latin file with the app, so it works offline, with
its licence text beside it; no request to Google Fonts. Its digits have different
widths and `tabular-nums` does nothing, so give every digit of a changing number a
fixed-width cell. Fall back to the system font.

**Older style, still in use in the other views:**

- Design tokens on `:root` (colour, radius, spacing, type), light and dark.
- Palette: neutral greys; water blue for water and flow; fire-red for the
  pump and hose; a single accent for selection; red only for warnings.
- Typography: system UI font; tabular figures for every number.
- Diagrams are flat and technical, not skeuomorphic: clean shapes, a few
  well-chosen details (coupling rings, bale lever), no gradients or textures.

**Equipment illustrations (owner approved, 2026-11-24).** Use a fire-service field
guide as the common visual reference. On the canvas, draw a clear silhouette
with one dark outer line and a lighter internal seam. Show the detail that
identifies each piece at phone size, such as a nozzle's bale, a wye's fork or
a truck's hose bed. In equipment close-ups, use the extra space for working
parts such as the selector ring and its markings. Use warm reds for painted
apparatus, canvas tan for folded hose and cool grey for bare metal. Keep
the water path blue and draw readings on plain, high-contrast instrument
faces. Carry the same silhouettes and materials into the piece picker and
guided practices. Product-specific nozzle plates keep their documented shapes
and finishes. On dark backgrounds, lighten the plate or metal rim enough to
keep black rubber parts and instrument pointers visible.

## 6. Approved design

**`Tendida`, approved by the owner 2026-12-23 and built in two steps that day:** the
street (drawing, colours, lettering, signs, falling stream, grip, start view), then the
drawer, the ☰ menu and `Vista`. It replaces the 2026-10-15 main screen below. Where §2,
§3, §4 or §8 still describes dials on the lay, the floor axis on the left edge, the
distance ruler on top, floating toolbars, the pieces strip, the side panel, the pump
header or the phone's bottom sheet, this section replaces them.

Signs never overlap. When there is no room side by side one stands on a taller post
(`src/lib/canvas/signs.ts`). A wye too small to tap is drawn as a ring, unless an
open outlet is spilling.

| Picture | Shows |
|---|---|
| `design/tendida-desktop.png`, `design/tendida-phone.png` | the normal screen, day |
| `design/tendida-night.png` | the same at night |
| `design/tendida-angle-and-move.png` | the nozzle at 60°, and being moved from floor 3 to floor 4 |
| `design/tendida-checks.png` | pump too low, two lines, tenth floor |
| `design/drawer-desktop.png`, `design/drawer-phone.png` | the drawer with nothing, the pump, a hose, a coupling or a bifurco open, and with a reducer missing |
| `design/menu-and-view.png` | the ☰ menu and `Vista` |
| `design/before-after-desktop.png`, `design/before-after-phone.png` | beside the app of 2026-12-22 |

Sources: `design/tendida-street.html` and `design/tendida-street-night.html`. Their
numbers come from the engine.

**The rule: place things on the street, set them in the drawer.** The street is
the drawing; the drawer is the route list, on the right on a computer and under the
street on a phone. The drawer always has every control, so nobody has to drag.

| On the street | In the drawer |
|---|---|
| Tap a hose, coupling, nozzle or the pump to open it | Every setting of the open part |
| Drag a coupling or the nozzle to another floor or distance | The same height and length: − / +, or tap the number to type it |
| Tap the lit spot where a new piece goes | `Agregar pieza`, to choose the piece |
| See pressures, warnings and the stream change | The loss of each part |
| Move and zoom the view | `Vista` |

- **No toolbars over the drawing.** They repeated the drawer. This ends the on-canvas
  toolbars of §2 and §8.3 (2026-10-15 and 2026-10-17).
- **The four cards** stay on top: Bomba, Pitón, Fricción, Reacción.
- **The route list** runs from the pump to the nozzle, with each hose's loss and each
  climb. The open part shows its settings in place. A branched lay shows the other
  line as a side stop under the bifurco; tapping it switches lines. It has no single
  `Ideal`.
- **A coupling without the piece it needs says which**, on every line and in both views
  (`Falta reducción`, `Falta ampliación`).
- **Pressures stand on the hose as signs.** The open part's sign is filled.
- **The grip.** The open part's dot becomes a round grip with four arrows, when that
  part can move. It looks smaller than 44 px, so its touch area must be 44 px. While
  it is held, a filled sign gives floor and height (`Piso 4, a 9 m`), a small one gives
  the hose length on a computer, a dashed line shows where the hose was, and the view
  stays still. The arrow keys move it too, as today. One drag is one undo step, however
  long it takes, and Esc while it is held puts the part back.
- **Angle.** The last row of the nozzle: −, a quarter circle with the nozzle at its
  tilt and a mark at the tested angle, the number, +. Steps go to the next multiple of
  5° and always stop at the tested angle. It replaces both sliders. It is not dragged
  on the street, where dragging the nozzle means moving it. At the tested angle the
  note reads `Solo cambia el alcance`; elsewhere `Volver a 32°` appears. A nozzle with
  no tested angle has no mark and no `Volver`, and starts at 32°.
- **Reach.** Metres only when the engine says the figure is supported (`fitted`) at the
  tested angle: `Alcance ≈ 44 m`. Any other angle reads `Dibujo ilustrativo a 60°`, and
  an unsupported pressure or nozzle `Dibujo ilustrativo`, both without metres. This
  replaces `Proyección ≈ X m · sin validar` and `Dibujo ilustrativo · X m`. The stream
  falls to the ground (MODEL.md §3.14).
- **One warning for a nozzle short of pressure** (owner, 2026-12-24):
  `72 psi, necesita 100. Da 106 gpm, no 125`. It replaces a line that said what turning the
  ring did to the reach: beside this warning it could say the stream reached further and
  lost reach at once. The panel praises no setting for its reach.
- **Where today's other controls go** (owner, 2026-12-22):

| Control | New place |
|---|---|
| `Detener` | `Panel de bomba` |
| Truck profile, pump curve, tank size and level, supply tests | `Panel de bomba` |
| `Caudal objetivo` | removed 2026-12-24: it could mark a pressure as right while the nozzle's ring asked for another. `Ideal` gives the pressure a line needs |
| `Simulacros` | ☰, `Practicar y calcular` |
| `Golpe de ariete`, `Escena y Fuego` | hidden until polished ("Two screens for now") |
| `Rayos X`, `Fijar A`, `Nav`, `V×2`, zoom | `Vista` |
| Pressure breakdown bar, `Ver cálculo`, power split, table of lines, sources, concepts | the results, under the street on a computer and at the end of the drawer on a phone ("The results") |
| Guide of a lay, comparisons, near limits | the strip joined under the cards; at the top of the drawer on a phone ("The strip and brief messages") |
| Live run bar | between the cards and the street, in its older look; at the top of the drawer on a phone |
| Tank, hydrant or pool readings | the `Agua` row under the pump, which opens `Agua` in `Panel de bomba`; with a tank the fourth card is `Tanque`, as before |

- **Start view.** The truck and the nozzle, at one scale with the road as the ruler; on
  a computer the landing point too. When the lay is too long to read that way, today's
  start rule applies (§8.1).
- **Phone.** The street stays put and the drawer scrolls under it, with a thin scroll
  bar. This replaces the bottom sheet (§8.2) on `Tendida`.

**The second card is `Pitón`** (owner, 2026-12-24), on both screens: it reads at the
nozzle, while the panel's outlet of the same name reads at the pump. Under it goes whose
nozzle it is, `92 gpm, Línea 1`; a phone puts the number by the name, `Pitón 1`. The street
always keeps the followed line's nozzle sign in view. On a phone, a lay with several lines
drops the words of a low nozzle's sign and keeps its amber and triangle, so every sign
fits; the card and the list give the flow.

**Nothing is cut** (2026-12-27), from a phone 320 px wide, upright or on its side, in psi
and in bar. When there is less room:

- **A card** lays itself out by its own width. What goes with the figure stands beside it,
  or under it where both do not fit; on the narrowest phones every unit goes under its
  figure too. Words break only after a comma or a percentage.
- **The pump's row** puts the pressure under the name when `Ideal` leaves it no room.
- **The signs** of a phone drop their words, then a coupling between goes without its
  sign, and the pump last: the list and the cards say both. A nozzle too high for a post
  has its sign beside it.
- **A guide's first text** has the whole width, and its button goes under it.
- **`Rehacer`** is in the menu only where the header has no button for it.

**States.** *Nothing open:* the list shows the route and its losses. *Pump too low:*
the nozzle's card and sign turn amber with a triangle and one line (`Da 77 gpm, no
95`), and so does the `Ideal` button that fixes it. *Slightly off ideal:* `Ideal` is an
outline, not amber. *Closed nozzle, stopped pump, dry high point, unsolved lay:*
today's wording and dashes, on the sign and the card. *Blocked action:* the reason in
one line beside the control. *Undo:* every edit, as today.

**What each part shows when it is open** (owner, 2026-12-23):

- **The rail** down the left is the hose: 16 px for 2½″ and larger, 10 px for less. A
  stop is filled when its part is open; an open hose gets a dark edge, the
  same mark it has on the street. A soft red glow with a tinted section was drawn and
  turned down (owner, 2026-12-23): seen together, the dark edge ties both. A missing
  reducer is an amber stop with a gap in the rail after it.
- **Pump.** Always there: −, the number, +, and `Ideal N` on a single line. Open, it adds
  a scale from 0 to 400 psi with a tick at the ideal, `Boca de salida`, and
  `Camión, agua y curva`, which goes to `Panel de bomba`. A pump with several outlets
  lists each outlet that has a hose, with its own `Abierta`; the empty ones stay in
  `Panel de bomba`, unless one is open and spilling, which is a warning.
- **Hose.** `Diámetro` (three stops, and `Otro` for the rest), `Largo` with the slack it
  has (`sobran 2.3 m`), `Al moverla` (`Largo fijo` or `Se ajusta`), `Fricción C` with where
  the value comes from, `Dividir en dos`, `Quitar`. Height belongs to the coupling.
- **Coupling.** Its sizes, `Altura`, `Distancia` from the pump, `Pérdida`, and
  `Unir los dos tramos`.
- **Bifurco.** One row for each outlet with its floor, flow and pressure and its own
  `Abierta`. A line whose nozzle gets too little has a triangle and `Da 88 gpm, no 95`
  there too, so it is seen while another line is followed; tapping the other line's name
  follows that line. `Salidas` 2 or 3, `Altura`, `Distancia`, `Quitar`.
- **Something missing.** Said at the part with an amber triangle and an amber `Poner`.
  What comes after it reads `— psi`.
- **Nozzle.** As drawn on 2026-12-23. The pattern has only three stops; a saved value
  in between is kept until someone changes it. `Cómo se calcula` under the angle opens
  the basis of the reach and reaction figures and the maker's sheet.

**☰** opens over the drawer on a computer and fills the screen on a phone, where it
also holds `Rehacer`. It has seven entries in two groups (owner, 2026-12-24):

- **`Tendida`:** `Tendida nueva`, `Abrir o guardar`, `Compartir`, `Cambiar nombre`.
- **`La app`:** `Tabla de bomba`, `Ajustes`, `Ayuda`.
- `Compartir` opens a page: `Enviar` (link, text, file, every lay in one file), `Abrir`
  (pasted text, or a file: one lay or a company's) and
  `Reiniciar esta tendida`. `Pegar tendida` is a page after it, and so is the text to copy
  by hand when the browser refuses to copy. `Ayuda` has the tour, the manual, `Novedades`,
  `Enviar comentario` and the sources.

**`Enviar comentario`** is a page of `Ayuda` (owner, 2026-12-28; hidden until Ninu's side is
published). One question is required, `¿Qué pasó o qué falta?`; how to answer is optional, and
the lay on screen goes along unless it is unticked. A line says what else goes: version,
browser and screen size. It says `Enviado` only when the other side answered. Without a
connection, or when it fails, the text stays, with `Volver a enviar` and `Copiar texto`, and
closing the menu does not lose it. Nothing is sent before `Enviar`, and the app measures no use.

**`Tabla de bomba`** is a page of the menu (owner, 2026-12-24, from a drawing): the pump
pressure of seven usual lays on floors 1 to 4, one number each, with the lay on the street
first, under its own floor (or with its height, between floors). It follows the lay's method, floor height and pump, so its first row
is always the pump's `Ideal`; a lay with several lines has no row. A pressure the pump cannot
give has a triangle under it. It has no column for the other method: on these lays the two
differ by about 1 psi at most, and `Comparar métodos` compares them on the lay itself. Print
gives only the table, black on white; copying puts tabs between the cells. The company packs
that were its second tab are in `Compartir`, without a company name or notes.

**`Ajustes`** is a page of the menu, in the same place, so the street stays in view on a
computer (owner, 2026-12-24, from a drawing). It has the calculation (method, `Comparar
métodos`, automatic fittings, floor height), the units and the theme, with the drawer's own
controls and no scrolling at 390 and 1024 px. What only changes the drawing is in `Vista`:
`Letreros de presión` (was `Manómetros`) and `Equipo grande` (was also `Escala real 1:1`
here). The rights and the version are in `Métodos y fuentes`.

**`Manual`** is a page of `Ayuda`, in the same place (owner, 2026-12-24, from a drawing;
`FieldManual.svelte`): a search box and one list of topics in three groups, each opening
where it is, two or three plain sentences long. Searching ignores accents and shows only the
topics that match, opened. It explains the amber triangle and `Ideal`. The topics of hidden
features stay in the code and come back with them; a screen's own help opens the manual at
its section.

**`Fricción C`** opens in the hose (owner, 2026-12-25, from a drawing;
`HoseCalibrator.svelte`): the value with − and +, what the table says and `Volver a 24`
when it was changed, then `Con una prueba en tu estación`. The two pressures and the flow
start empty and no result shows until they are filled in: the old one opened with invented
readings and offered to apply them. Length and height start from the hose. The result has
three figures, which is all a station's gauges give, and that is the value applied.

**Abbreviations are the CGBVP manual's** (owner, 2026-12-24): `PB` pump, `PP` nozzle, `PF`
friction, `PE` height, `PS` fittings (manual p. 31, `PB = PP + PF ± PE + PS`), in every formula
on screen. The ones from courses in English (PDP, NP, FL, EP, AL) appear only in the
manual's `Siglas`, in parentheses. Where there is room the screen says the word instead:
`Fricción: 12.0 psi`, and `Bomba · 100 psi` on `Rayos X` (was `HGL`). Units keep their usual
names. Code, tests and `MODEL.md` keep the English ones.

**One name for each thing** (owner, 2026-12-24). `Tendida` is the whole lay: truck, hoses and
nozzles. `Línea` is one run to one nozzle. `Escenario` is not used on screen; the code and
the file format keep `scenario`. Older sections of this document keep the old names.

On the other tabs, undo, redo and ☰ sit at the
right end of the header. An entry that cannot run now is greyed, with its reason.

**`Vista`** opens above its button on a computer and under the street on a phone, so
the drawing stays in view while it changes. It is not modal; Esc closes it.

**`Agregar pieza`** opens the list of pieces in the same place. Choosing one closes the
list and lights the spots on the street. There is no eraser: every part has its own
`Quitar`, and `Supr` still removes the open part.

**1024 px and landscape phones** keep the drawer on the right, scrolling. A landscape
phone shows the same three lines in each card, in less height; under 700 px wide the lay's
name has a row of its own. **Three or more lines** are listed one under
another, with no special layout yet.

### Two screens for now (owner, 2026-12-24)

`Tendida` and `Panel de bomba` are the app until the rest is as good as they are. `3D` is a
third tab but not a third screen: it is `Tendida` drawn in space (§11). `Tendida` stays, and
is what opens (owner, 2026-12-25). `street-3d` in `availability.ts` takes the tab away.
`Simulacros` came back on 2026-12-30 with its five faults: a list in ☰ and one card over the
lay or the panel with what the radio says, what counts as fixed, `Pista` and, once solved, why
it happened. Its missions with a clock stay hidden, because the operator's panel (§12) has
timed practices that are closer to the job.
Those missions, `Golpe de ariete`, `Escena y Fuego` and `Redes y torre` have no tab, menu
entry, manual page or picker tab. `Simulacros por QR` goes with the missions: its small
code holds a drill's link, never a lay's, which is several times too long. Nothing is deleted: `src/lib/availability.ts` lists them,
and one word there brings one back. An old link or QR code to a drill opens the
simulator and says `Ese simulacro no está disponible por ahora.`

### Choosing a lay (owner, 2026-12-23)

Approved from drawings and built that day. It replaces the `Cambiar escenario` dialog and
the separate `Mis líneas` window (§5 of the 2026-10-15 layout and §10.13).

| Picture | Shows |
|---|---|
| `design/picker-computer.png`, `design/picker-phone.png` | examples and `Mis líneas` |

- **Where it opens.** Under the lay's name, over the street, with the drawer dimmed
  beside it; the arrow by the name points up. A phone gets the whole screen, titled
  `Tendidas`. Esc, ✕, the name or the dimmed drawer close it, and focus returns to the
  name. ☰ `Abrir o guardar` opens it at `Mis tendidas`.
- **Three square tabs:** `Ejemplos`, `Prácticas guiadas`, `Mis tendidas` (`Redes y torre` is
  hidden for now). It opens at the tab of what is on screen.
- **A row** is a small picture, the name and one line. The picture is made from the lay's
  own hoses, floors and lines (`src/lib/lay-picture.ts`), with heights exaggerated so a
  floor shows; a closed line has no stream. Networks, the platform, the hydrant and the
  pool have fixed pictures. The open lay is filled and says `Abierta ahora`, until it is
  edited. Two columns, or one when the street is narrow.
- **An example's name on the street is its name in the list.**
- **`Mis tendidas`** (`Mis líneas` until 2026-12-24) saves the lay on screen with a name, and lists the copies. A tap opens
  one; ⋯ opens `Cambiar nombre`, `Duplicar`, `Exportar` and `Eliminar` under it. Deleting
  leaves `Deshacer` in the row's place until the tab closes. A file of several lays adds only
  the ones that are not there yet with the same name.
- **States.** *Empty:* one line on how to save. *A copy that cannot be read:* an amber
  line, with `Descargar respaldo` and `Descartar`; the rest still open. *The list cannot be
  read:* saving is off and nothing is overwritten. *No room to save:* an amber line, and
  the list stays as it was.

### The strip and brief messages (owner, 2026-12-23)

Pictures: `design/strip-computer.png`, `design/strip-phone.png`.

What there is to say about the lay shares one strip, a row each, on `Tendida` and on
`Panel de bomba`. On a computer it closes the cards' board from below. On a phone it is
the top of the drawer. With nothing to say it is not there.

- **Guide.** The first page says what the lay is for, with `Empezar` and ✕. Then one step
  at a time, `Paso 1 de 3`, with round ‹ and ›, and last what you should see. On a phone a
  step stays at the top while the list scrolls. Editing and changing screen keep the step;
  opening a lay or `Reiniciar` starts over. `Panel de bomba` shows only a guide under way.
- **Question first.** With `predict` the question and its choices come before the steps:
  the chosen one is filled and `Probarlo` waits for a choice. The last page says
  "Acertaste" or gives the right answer, and from then on the choice is fixed.
- **Comparison.** Each card carries its own change in a small filled tag: pump, nozzle,
  friction and reaction. The pump gives its flow while its pressure stays the same. The
  strip says how much farther or nearer the stream lands, or that nothing changed, with
  `Guardar de nuevo` and `Quitar`. On another lay it names the saved one.
- **Limits.** One plain line for a limit that is close, with a link to the part that shows
  it. It is not amber: nothing is wrong yet. What is already wrong is amber at its part in
  the list and is not repeated here; the strip says it, in amber, only when the list does
  not.
- **Práctica 3** has its own row to save the readings and see the table.
- **Brief messages** are a filled sign at the bottom, clear of the header, the tabs and a
  computer's drawer. They stay longer when the text is long or there is a button; with a
  button, a tap anywhere else puts them away. The text stays short enough for the button
  to fit at 390 px: a link's notice doesn't repeat the lay's name, which the header shows.

### The results (owner, 2026-12-23)

Pictures: `design/results-computer.png`, `design/results-phone.png`.

What the street and the list don't say, in three parts. It replaces the pressure split,
the power card, the list of lines and the three folds of §2.

- **The bar.** With one line, where the pump's pressure goes: nozzle, friction, height,
  fittings. With several, where its *work* goes, in percent, because the pressures of
  separate lines don't add up and work does (MODEL.md §3.8). Names and figures sit beside
  the bar, so a thin part still has its number. Blue is water that reaches a nozzle, red
  the hose, greys height and fittings, amber water running onto the ground. What a
  descent gives back is a sentence, not a part. With no reading, one line says why.
- **It stays in the first screen on a computer**, closing the street from below, which
  also shows that there is more to scroll to. This brings the pressure split back
  (`ROADMAP.md` §10e item 10), always visible instead of an option in `Vista`. It is a
  trial: with one line it mostly repeats the cards, so it may leave if it feels redundant.
- **Every line**, only with two or more: flow, pressure where the line starts and at its
  nozzle, share of the work (not on a phone), and the pump's total. Closed empty outlets
  are left out; an open one is named, with how much it spills. Read-only: a line is opened
  from the list or the street.
- **`Cómo se calcula`** is one fold. The laws come in the order the water meets them, as in
  the list, in the units of their source, with the result in the person's units too. Beside
  them, the same lay under the other rules ("Comparar con"), and three more folds: what
  each number means, the work in hp and kW (several lines), and the sources.

### The end of `Tendida` (owner, 2026-12-31)

Under the results, the last thing on the page: the simulator's name, one sentence on what it
does and links to the other pages (`SiteNote.svelte`). A search engine reads the drawn page,
and until then `Tendida` showed it numbers and a lay's name. The simulator stays first: on a
computer it is below the first screen, on a phone it closes the list. Two or three lines of
text, never a landing page.

### Panel de bomba (owner, 2026-12-23)

Approved from drawings and built that day. It replaces `OperatorDeck`, `SupplyPanel`,
`TankPanel` and the sliding tape.

| Picture | Shows |
|---|---|
| `design/panel-computer.png`, `design/panel-phone.png` | the panel and its list |
| `design/panel-other.png` | tank, pool and warnings |
| `design/panel-simple.png` | a lay without a truck |

**The task.** Feed the pump, set its pressure and share it among the outlets. The
drawing follows the water: source, `Admisión`, `Descarga`, then each outlet with its
gauge, lever and plate. The list beside it has the same parts in the same order and
every control, so nobody has to drag a lever.

- **On the steel.** A gauge opens its part in the list and changes nothing. Only a
  lever changes something: up is open, in steps of 5 %, by drag, tap or arrow keys.
  `Admisión` reads vacuum in inHg left of zero and pressure right of it.
- **The source picture** (tank with its level, hydrant, or pool with its lift) is on
  computers only. On a phone the `Agua` row says it.
- **`Agua`** is the first row. Open, it picks `Tanque`, `Hidrante` or `Piscina` and
  shows only that source's settings. Assumed losses, the starting water and the 1½″ jet
  comparison are behind `Más ajustes`. Choosing hydrant or pool on an ideal pump
  turns on the CX and says so in the row.
- **`Bomba`**: −, the number, +, `Ideal N` on a single line. Open: the scale, `Control`
  (`Gobernador` or `RPM fijas`), what it adds over the intake, `Curva y límite` and
  `Detener`, which becomes `Volver a N`.
- **Outlets**: number, name, flow and pressure after the valve, and a button with the
  valve's state. Open: the valve's scale, what it takes, what reaches the nozzle, and
  `Ver la línea`. Shut outlets without hose fold into one row.
- **`Camión`** and **`Curva y límite`** are pages over the list; the back button or Esc
  closes them.
- **The cards.** `Bomba`, the line's outlet and `Tanque` open here. `Fricción` and
  `Reacción` go to that part in `Tendida`.

**States.** *Source cannot keep up or tank empty:* the `Agua` stop and the `Admisión` plate
turn amber with one line; an empty tank offers an amber `Llenar`. *A half-shut valve
starves its nozzle:* its button turns amber, `Da 61 gpm, no 95. Abre más la válvula.`, and
tapping it opens the valve. *Open without a hose:* amber, `Bota agua al suelo`. *Not
solved:* dashes, never a number. *No truck:* the two gauges and one outlet, no levers.
*Undo:* every edit.

**Phone.** The steel stays put and the list scrolls under it. Where that would leave the
list under 220 px, both go in one scroll (2026-12-27); there, taking a lever does not open
its outlet, so the list never moves it from under the finger. Levers carry only the
outlet's number; the names are in the list. A landscape phone has the list on the right,
and its steel scrolls when it is taller than the window. On steel that scrolls, a finger
beside a lever's handle scrolls and a tap sets the valve.

**Colours of the lines** (owner, 2026-12-27). An outlet has the dots of the lines it
feeds, on its plate and in the list, and its lever fills with the colour when it feeds only
one. They are the street's (`src/lib/line-colors.ts`).

**One place for each control** (owner, 2026-12-27). The steel shows readings and has the
outlets' levers; the rest is in the list. A version closer to a real panel, with the
governor, the rpm and the truck also on the steel, was tried on
`feature/pump-panel-reimagine` and set aside: it split the controls. Its better home is the
operator's panel in the backlog (`ROADMAP.md` §10e).

**Main screen, approved by the owner 2026-10-15 (history):**
`design/main-screen.html` (static mock-up, open in a browser) and its
renders `design/main-screen-desktop.png`, `design/main-screen-phone.png`.
The app is built to it; departures need a revised, approved mock-up. Its
nozzle settings (30/60/95/125 gpm) are generic placeholders.

**Awaiting approval (2026-10-14):** `design/nozzle-stream-menu.html` and
its renders: nozzle panel with a model card and a picker list (no
drop-down) grouped by coupling fit; an aimable stream drawn in metres with
a labelled illustrative reach; the context menu it proposed is built
(owner, 2026-10-15; §2 "Building the line").

**Built without a mock-up (owner, 2026-10-15):** a "Conceptos" card below the
results (static pressure, flowing pressure, exit pressure, flow, hose speed,
jet speed, the manufacturer's rating, "presión requerida"), each with this
line's own numbers (MODEL §3.13). A settings comparison table and chart are
not built yet.

Unavailable readings show **—**, never NaN. Static nozzle pressure is shown
only for a connected, closed nozzle, using the engine's solved reading;
another outlet may still cause losses in the common feed. An isolated line
does not inherit the pump's pressure. Branched paths omit the ideal-pressure
shortcut until whole-tree planning exists. A failed pressure balance or a
dry high point is labelled in the pump status and pressure breakdown, rather
than displayed as a normally flowing line. An open nozzle with zero delivery
reads "sin caudal" on the canvas; "cerrado" means the nozzle is actually shut.

When the pump cannot resolve delivery, its dial shows a dash and each open
outlet shows the cause or a dash. The header and pressure breakdown name the
limiting condition. For a stepped wye loss, show the combined-flow threshold
and explain the pressure jump. A stopped pump or an empty tank shows zero flow.

## 7. Process

- **No mock-ups unless the owner asks for one** (owner, 2026-10-15): build
  directly and show the result.
- **Before handing back UI work:** check it in a browser at 390 px and
  1024 px wide, and send a screenshot.

## 8. Actions and how each is reached (owner, 2026-10-15)

The owner's phone test (2026-10-15) found mobile unusable: holding to drag
scrolled the page, the canvas could not be navigated, and the pump gauge was
hidden. Measured at 390 px: the page was 2032 px tall and the canvas let the
browser scroll it (`touch-action: auto`); auto-fit drew the lay at 29 % in
the bottom of a 422 px canvas, with the pump gauge over the truck and clipped
by the canvas edge. The cause is structural, so this section fixes the rules
first and lists every action against them. Owner's choices: on a phone the
page does not scroll and a bottom sheet holds everything but the pump strip
and the canvas; the sheet replaces the floating toolbars on phones; the
welcome tour is interactive.

### 8.1 Gesture rules

| Gesture | Desktop | Phone / tablet |
|---|---|---|
| Pan | drag empty canvas or a hose; trackpad swipe; Shift + wheel | one finger on empty canvas or a hose; two fingers |
| Zoom | mouse wheel (around the pointer), pinch on trackpad, − / + | pinch (two fingers pan and zoom together), − / + |
| Whole lay | "Ver todo" | "Ver todo", double tap on empty canvas |
| Select | click | tap (moves < 6 px) |
| Move a coupling or the nozzle | drag its handle | drag its handle, at once (no hold) |
| Open / shut the bale | click the lever | tap the lever when drawn at 70 % size or more; smaller, a tap selects the nozzle and Manija is in the sheet (owner, 2026-10-18) |
| More actions | right click | hold 0.5 s without moving |

- **Two fingers are the street's, whatever they land on** (2026-12-25). The street is some
  200 px tall on a phone and a part's target 44, so a pinch often starts on a part: the part
  is let go, unless it is already on its way. For the same reason another line's part is
  followed when the press moves or is lifted, not before.
- **On a phone the canvas owns every touch inside it.** The page never
  scrolls from the canvas; pan and pinch are the canvas's own (pointer
  events, `touch-action: none`), not the browser's scroll.
- **On a phone the page does not scroll at all** (§4's layout, now
  required): the pump strip at the top, the canvas filling the rest, and a
  bottom sheet over it. Everything else lives in the sheet.
- **The start view names every floor** (owner, 2026-10-16; replaces "fit
  shows the whole lay", which opened a phone at 29 %, a floor 18 px tall):
  the automatic zoom is the whole-lay fit or the zoom at which floors are
  24 px apart, whichever is closer. Branched lays follow it too (owner,
  2026-12-22); only the starting example, which is about reach, opens on the
  whole lay. It opens at the truck with the ground at the foot; the rest of a
  long lay is a pan away. **"Ver todo"** (and a
  double tap) shows the whole lay, truck and nozzle included, however small;
  the badge says "todo". A canvas taller than the lay adds sky above
  only, so the ground stays at the foot (owner, 2026-10-16: the floor line
  sat in the middle of the screen; replaces "equal parts").
- **Free movement and a lockable camera** (owner, 2026-10-16). No native
  scrolling and no scroll bars: the canvas is a camera over the world. Drag
  empty canvas (or a hose), a trackpad swipe or Shift + wheel to pan; the
  mouse wheel zooms around the pointer, like a map (owner, 2026-10-16), and
  so does a pinch. A trackpad is told from a wheel by sideways motion or
  fine steps. **The camera stays inside the world** (owner, 2026-10-16:
  zooming out showed empty space above and left of the truck; replaces "may
  leave the world, 48 px stays"): the world always fills the view, so the
  truck's edge is the left limit, the ground the bottom, and a zoom or a
  resize pulls the camera back in. **Lock** (button, or Y) keeps the camera on the selection,
  or on the truck when nothing is selected, like a game's locked camera;
  any manual pan unlocks. A new lay returns to the start view; "Ver todo"
  and a double tap to the whole lay.
- **Gauges never cover the equipment.** The pump's gauge sits above the
  truck; the pump's pressure also stays in the top strip.

### 8.2 The bottom sheet (phone)

Three heights: **closed** (a handle and one line: flow, nozzle pressure),
**peek** (the selected element's main controls), **full** (inspector,
pressure split, calculation, concepts). Tapping an element opens it at peek;
tapping empty canvas closes it and clears the selection (§2). On phones it replaces the floating
on-canvas toolbars, which cover a small canvas.

### 8.3 Every action

"Canvas" = on the drawing; "toolbar" = the floating bar by the element
(desktop and tablet) or the sheet at peek (phone); "menu" = §8.1's more
actions; "inspector" = the side column (desktop) or the sheet at full.

| Area | Action | Desktop | Phone |
|---|---|---|---|
| Navigate | pan, zoom, fit | §8.1 | §8.1 |
| Line | add or remove a hose, wye, nozzle | Piezas strip; menu | Piezas tray; menu |
| | split, join | hose / coupling toolbar, menu | sheet at peek, menu |
| | hose size, length (±15 m, typed) | hose toolbar; inspector | sheet at peek |
| | length lock | hose toolbar, menu | sheet at peek |
| | move a coupling (run, height) | drag; arrow keys; typed in inspector | drag; typed in sheet |
| Fittings | adapter at a joint | coupling toolbar | sheet at peek |
| | Accesorios automáticos | Ajustes | Ajustes |
| Nozzle | open / shut the bale | tap the nozzle | tap the nozzle |
| | model, gallonage, pattern, typed rating | inspector | sheet at peek |
| Pump | pressure (typed, ±) | panel header | top strip |
| | ideal pressure (reading; tap sets it), idle ("Ralentí") | panel header | top strip: Ideal; sheet (pump selected): both |
| | discharge outlet size | tap the engine → panel body | tap the engine or the strip's flow → sheet |
| Scenario | load a preset | header | header menu |
| | undo, redo | header; Ctrl+Z, Ctrl+Shift+Z | header icons |
| Read | gauges, flow, pressure split | canvas, panel, floating bar | canvas, top strip, sheet |
| | calculation, concepts | below the canvas | sheet, full |
| Help | reference and welcome tour | Ayuda (?) | Ayuda (?) |

### 8.4 Welcome tour (owner, 2026-12-26; replaces the 2026-10-18 steps)

**What it is.** One short story done by hand, not a description of the
screen: the nozzle goes up, it runs short of pressure, the pump makes up for
it, and a wider hose wastes less. What each part of the screen is for is a
different need and gets its own entry in `Ayuda` (`Conoce la pantalla`, not
built): it points at things on the open lay, never appears by itself, and uses
the same card and ring.

**When.** First visit only, remembered per browser (a failed storage read
shows it again, never breaks the page), on the default example. It begins with
an invitation, which goes away by itself if the person starts changing the lay.
A shared link or a pasted lay never starts it: the notice offers `Ver
recorrido`, and the tour then runs on that lay. `Ayuda › Ver recorrido` starts
at the first step, with no invitation.

| # | Ring on | Card | Goes on when | `Siguiente` before that |
|---|---|---|---|---|
| 0 | nothing | "¿Primera vez aquí? Mueve un pitón, corrige la presión y cambia una manguera. Un minuto." | `Empezar` / `Ahora no` | — |
| 1 | the street | "Esta es tu tendida" | `Siguiente` | — |
| 2 | the nozzle's handle | "Sube el pitón. Arrástralo hacia arriba, hasta el piso 4." | it is a floor higher and the hand let go | raises it three floors |
| 3 | `Ideal` | "Le falta presión": what the nozzle had and has now | the pump gives what it needs | puts the ideal pressure |
| 4 | a 1½″ hose, then its diameter | "Ahora la manguera", then "Ponla de 1¾″" | a hose is wider | opens it, then changes it |
| 5 | the lay's name and ☰ | "Ya sabes lo principal": how much friction fell | `Listo` | — |

- **`Siguiente` is on every step.** Passed over undone, the app does the step,
  since the next card speaks of its result. These are ordinary edits, with
  their undo steps. × or Escape ends the tour and counts as seen; Escape closes
  an open part first.
- **Any lay.** A step rings a kind of thing, found by its `data-tour` mark. It
  is left out when the lay lacks it: no `Ideal` with several lines, no 1½″ hose
  with water in it, no nozzle. 1¾″ is the step up because it has the 1½″
  couplings, so it never asks for an adapter. The numbers are read from the lay.
- **Nothing is dimmed or locked,** so the numbers are seen changing. The card
  stays at the bottom left; on a phone it spans the bottom, or sits under the
  list when the phone is on its side, and the list ends above it.
- It waits, out of sight, while `3D`, `Panel de bomba` or the keyboard is over
  the street. Opening another lay ends it. The lay's own guide waits for it.

**Built** in `src/lib/components/Tour.svelte` (card and rings) and
`src/lib/tour-steps.ts` (what it says and when it goes on), without a library.

### 8.6 Novedades (owner, 2026-11-02)

**What.** A short list, in Spanish and written for crews, of what changed
in each published version: "Nuevo" or "Corregido" per line, a date and the
version id. It is not a developer changelog; commits stay in English.

**When** (owner, 2026-12-25; it was a dialog that opened by itself). The first time the
app opens on a build with releases the person has not read, the bar at the bottom says
`El simulador cambió.` with `Ver novedades`. It comes before `Abrimos tu tendida
anterior`, never over a shared link's message or the tour, and counts as read once shown;
`Ayuda` and `Novedades` in the menu say `nuevo` until the page is opened or the app is
closed. A first visit marks everything read and says nothing: a new user meets the app,
not its history. The About page also lists the published notes. Read state is one value in
this browser (`novedades.seen.v1`); a failed read or write only means the bar may show
again.

**The page** (owner, 2026-12-25, from a drawing) is in `Ayuda`. The newest version is
open: first its **highlights**, about five, each with its tag (`Nuevo` solid blue,
`Corregido` outlined), a short bold title, one sentence and, for up to three of them, a
picture; the rest are under `Más cambios`. Older versions are closed rows; their notes keep
their published text, with the tag at the start.

**Pictures** are for a screen whose look changed; most versions have none (owner,
2026-12-25). They are captures of the app made while preparing a release: 724 × 264 px `.webp`,
light theme, about 15 kB, in `static/novedades/`, so they work offline. `pnpm release
--publish` refuses a missing one, one over 40 kB or a fourth, and takes the pictures off
releases older than the newest three. Commit only the final ones: git keeps every version
of a file. A highlight is an item with a `title`; `image` is optional.

**A new version ready to use** is the same bar: `Hay una versión nueva.` with `Actualizar`
and a way to close it. It waits while another message is there.

**Going forward only.** The catalog starts empty on 2026-11-02; earlier work
is not announced.

**Source.** `data/releases.json`, the same shape and calendar ids as fd-app's
catalog (without its account read state and public flag), maintained by
`pnpm release` (AGENTS.md, Releases). Drafts are never shown. Built in
`src/lib/novedades.ts` and `src/lib/components/Novedades.svelte`; checked
at 390 and 1024 px.

### 8.1b Hover and tap feedback (owner, 2026-10-18: deferred)

Built, mouse only and never the only cue: a thin halo on the hovered hose
(`hovered` state, drawn from the hose's own path) and a CSS outline on handles,
the engine, gauges and badges. **Deferred until the network model is
settled** (siamese, two pumps, supply: `ROADMAP.md` §7.7): a single overlay
drawn from the layout for any `hovered` target, a brief flash of the pressed
target's hit area on tap and click, and merging the overlap peek into
`hovered`. They wait because the targets are keyed by index today and would be
keyed by id in a graph, and because the engine's truck has no geometry in the
layout yet.

### 8.5 Order of work

1. Phone layout without page scroll, canvas gestures, fit (§8.1).
2. Bottom sheet replacing the toolbars on phones (§8.2).
3. Welcome tour (§8.4).

## 9. Top tasks (owner, 2026-10-15)

What people come to do. Every screen decision is checked against these; the
object × action matrix and the phone walkthrough (next) are built from them.
A task whose law is not built yet waits for its milestone.

| # | Who | Task | Needs |
|---|---|---|---|
| 1 | Instructor | Show that a 1½″ line loses far more pressure than a 2½″ at the same flow | built |
| 2 | Instructor | Show that more flow costs pressure: turn the gallonage ring, watch friction | built |
| 3 | Pump operator | Find and apply the pump pressure for an attack line to the 3rd floor | built |
| 4 | Firefighter | Build a station maniobra from scratch: pump, 2 × 2½″, reducer, 1½″, nozzle | built |
| 5 | Instructor | Explain why the nozzle gets less than its rating when pump pressure is short | built |
| 6 | Anyone | Change one thing (a hose size, a length, a floor) and see its effect on flow | built |
| 7 | Instructor | Compare the physical result with the CGBVP 2019 figure and where they differ | method selector |
| 8 | Anyone | Fix a mistake: remove a hose, undo | built |
| 9 | Instructor | Send a lay to a student so they open exactly that line | share link (M1) |
| 10 | Firefighter | Same flow with a smooth bore vs a fog nozzle | M2 |
| 11 | Instructor | Swap smooth-bore tips (⅞″, 15/16″, 1″, 1⅛″) and see flow grow with the tip's square and the pump pressure each demands; tips worked like stacked tips, tapped to change | M2: `nozzle.smooth-bore` (Freeman) in MODEL.md first; smooth-bore rows in the catalog |

## 10. Patterns, objects and actions (owner, 2026-10-16: approved; the ◻ items are part of the polish)

Built from the top tasks (§9). Every action belongs to one pattern; a new
feature picks a pattern rather than inventing an interaction. §8 says where
each surface lives on desktop and phone. The reusable UI/UX rules and
anti-patterns are in `PATTERNS.md` §5–§7; this table remains the approved
screen-level pattern list.

### 10.1 Patterns

| Pattern | What it is | Rule |
|---|---|---|
| **Select** | tap / click an element | shows its controls; never changes the line |
| **Direct manipulation** | drag a coupling or the nozzle; flick the bale | for geometry and equipment states only; snaps; typed value always available too |
| **Quick actions** | the selected element's common edits: floating toolbar (desktop, tablet), sheet at peek (phone) | at most one row of choices plus one of actions |
| **More actions** | right-click / long-press menu | a shortcut, never the only way to an action |
| **Inspect** | read-only detail of something solved (flow, a gauge, a hose's loss) | never offers an edit for a solved quantity; says why |
| **View** | how the canvas looks: zoom, fit, gauges shown, hose scale | changes no number; remembered per browser |
| **Global** | header: preset, undo / redo, help | the same everywhere |

**Proposed additions (2026-10-16, for the owner to confirm).** The owner's
target features — a realistic pump panel with animated push-pull discharges,
an enlarged nozzle panel with an animated gallonage ring and pattern collar,
a full truck-specs editor, and preset trucks with pump and discharge
diameters — are the patterns below applied to equipment, not new objects.
The gap they expose is **fidelity and motion**, not reach.

| Pattern | What it is | Rule |
|---|---|---|
| **Operate** (owner, 2026-10-17: approved, optional) | work a piece of equipment: the bale, a discharge's push-pull valve, the gallonage ring, the pattern collar, the governor | the piece is drawn as equipment, never a checkbox; the control's own motion confirms the actuation (≈150–250 ms); a typed/± value sits beside it. **Optional, both complete:** a View choice switches between the drawn equipment and the plain controls (fields, ±, chips), remembered per browser; each covers every action of that piece, so neither is a fallback and no state is reachable only one way |
| **Close-up** (owner, 2026-10-17: approved, optional) | an enlarged, realistic view of one piece (the nozzle, the pump) where its Operating controls live | entered from the element; draws the real thing large; one piece at a time; returns to the canvas (a sheet on a phone, the side panel when wide). **Optional, by preference:** the same View choice as Operate — with plain controls the element opens its form in the same place; both complete. Pump close-up draws Descarga 1 only until the engine has more discharges (M3). The nozzle close-up draws a combination nozzle; a smooth bore shows its bale as plain controls (no ring, no pattern) until it has a drawing of its own, and an open end has nothing to operate (2026-10-17) |
| **Configure** | edit a data definition: a truck's pump, discharges and diameters; a cloned method; a catalog row | built-ins are read-only, cloned to edit; saved as data (a truck file), not scenario state; never silently changes an open scenario |
| **Choose** | pick a named item: a truck, a preset, a nozzle model, a method | show its identity and the one fact that tells it apart (e.g. "3″ (2½″)"); the current choice is visible without opening the picker |
| **Compare** | two states side by side (A/B): a method, a nozzle kind, before/after | both sides draw the same document shape; differences are marked, not narrated |
| **Motion** | how a change is shown moving: needles, ring, stream, valve | motion confirms what a person changed; water is the one thing that may move on its own; off under `prefers-reduced-motion` |
| **Diagnose** | why the result is blocked or zero: a missing adapter, a pump that can't reach a height, a closed line | say what and where, at the element and in the result; never silently show zero or a bare error |

### 10.2 Matrix

✅ built · ◻ missing, polish (§10c) · ⏳ later, with its milestone · ✕ not
allowed, with the reason.

| Object | Create / add | Edit | Move | Remove | Inspect | Other |
|---|---|---|---|---|---|---|
| **Scenario** | preset ✅; blank line ✅ ("Línea en blanco", Escenario menu) | rename ✅ (Línea) | — | reset to preset ✅ (Escenario menu, undoable) | — | share link ✅, copy / paste ✅ (Escenario menu); cloud save ⏳ (paid) |
| **Method** | clone a built-in ⏳ | edit a clone ⏳; built-ins ✕ (read-only) | — | delete a clone ⏳ | sources ✅ ("Fuentes" card) | pick "Método" ✅; "Comparar con" ✅ (Ajustes; per browser, off when equal to Método) |
| **Pump** | ✕ (a line needs a source) | pressure ✅, apply required ✅, outlet size ✅; spec ⏳ M3 | ✕ | ✕ | flow, state ✅ | — |
| **Truck** | choose a profile ✅; clone a built-in ✅ | discharges open / shut, tank ✅; partial valves ⏳ (`valve.partial`); **specs editor** (pump, outlet names/count/diameters, tank capacity) ✅ | ✕ | ✕ | capacity ✅ | scenarios carry pump and discharge values ✅ |
| **Hose** | insert, split ✅ | size, length, lock ✅ | its couplings move it | remove, join ✅ | its friction loss ✅ (panel) | true-scale thickness ✅ (Ajustes › Vista; default exaggerated, badge "grosor ×11") |
| **Coupling** | with a hose ✅ | fittings ✅ | drag ✅; first-drag camera stability ✅ (§10.8) | join the two hoses ✅ | pressure here, lost before it ✅ (tap its gauge) | — |
| **Fitting** | adapter ✅; valve: engine only, no toggle (a coupling kind later) | ✕ (a kind has one loss) | moves with its coupling | ✅ | its loss and basis ✅ | auto fittings switch ✅ |
| **Nozzle** | put back ✅ ("Poner pitón": the one it came from) | bale ✅, model ✅ (chips grouped Combinado / Chorro sólido / Sin pitón), ring ✅, typed rating ✅ (fog only); smooth-bore tips ✅ (owner, 2026-10-17) | drag ✅ | remove ✅ ("Quitar pitón": an open end, MODEL.md §3.4d; owner, 2026-10-17) | rating vs actual ✅ (mark on its gauge, warning in its panel under 95 %; none for an open end); **reaction ✅** (lbf and kgf with the formula, its panel) | — |
| **Stream** | — | pattern and aim ✅ | — | — | jet speed ✅ (drops); reach ✅ (arc in metres, MODEL §3.14: a distance where fitted, "ilustrativo" elsewhere) | — |
| **Water flow** | — | ✕: flow is solved, the app's core lesson; "I want X gpm" is target planning ⏳ | — | — | flow ✅, hose speed ✅, where the pressure went ✅ | — |
| **Gauge** | — | — | — | hide ✅ (Ajustes › Vista) | tap: reading, loss before it ✅ | — |
| **Building** | — | floor height ✅ (Línea, 2–6 m) | — | — | — | obstacles, routes ⏳ (ROADMAP §10b) |
| **Fire** | ⏳ M5 | fire size ⏳ M5 | — | — | required vs delivered flow ⏳ M5 (NFA first) | — |
| **Canvas view** | — | pan, zoom, fit ✅; zoom to selection ✅ ("Enfocar") | — | — | — | — |
| **History** | — | undo, redo ✅ | — | — | — | — |
| **Help** | — | — | — | — | tour ✅ (§8.4; Ayuda › Ver recorrido) | — |

### Truck profiles (2026-10-26)

The pump detail includes **Camión**, before the operating tabs. It shows the
applied profile name as a snapshot. Choose a read-only built-in or clone it
to edit outlet names, count (1–8), diameters, pump model and optional tank
capacity. Save locally and apply are separate actions. Applying explains
that lines stay in outlet order, new gates start closed, and a configured
tank starts full; unknown capacity disables finite-volume tracking. An
occupied outlet cannot be removed by applying a smaller profile. Storage
errors are visible and must not overwrite unreadable local profiles.

**M11-5 (2026-11-06):** a read-only built-in with seven owner-confirmed
discharges and a 500 US gal tank. Its name explicitly says the CX pump is
approximate, so applied/shared snapshots retain that distinction. The truck
panel lists the three confirmed intakes as reference equipment only; they
are not additional outlets or simulated supplies. The built-in's source
card distinguishes confirmed port/tank data from the uncalibrated family
curve. Applying uses pressure control at 4000 pump-shaft rpm, a teaching
default, not the uncertain 2400 rpm governor reading. Existing lines remain
in outlet order; new outlets are closed. No hose/nozzle load is supplied.

### 10.3 Phone walkthrough of the built tasks

> **Historical (2026-10-16).** This walkthrough recorded the first pass over
> the built tasks and its fixes were applied (§10.4). It is kept as history.
> The latest review of the current build is §10.7.

Each task on a 390 px phone, against the current build. At every step: would
they know what to do, would they see how, would they understand the result?

| Task | Where it breaks | Fix |
|---|---|---|
| T1 1½″ vs 2½″ | Tapping a hose opens the sheet at peek, which can hide that hose; comparing means remembering the first number | ✅ The canvas scrolls the selection above the sheet (its stage grows by the covered height); A/B compare is M2 |
| T2 gallonage ring | **Tapping the nozzle to select it also works the bale**, so looking at the ring shuts the line (0 gpm) | ✅ Tapping the nozzle only selects; the bale lever is its own target, drawn above the handle |
| T3 3rd floor | At a fitted zoom floors are 12 px apart and their labels hide; the drag label says "9 m", not the floor | ✅ The drag label names the floor ("piso 4 · 9 m", "sobre piso 2 · 3.5 m"); the typed "± piso" stays |
| T4 build a maniobra | No blank line, so you start from a preset and edit; the nozzle model sits under "Ajustes avanzados" | "Línea en blanco" in the Escenario menu; model chips at the top of the nozzle's sheet |
| T5 nozzle under its rating | The rating vs the actual pressure is only in the Conceptos card (sheet, full) | A rated-pressure mark on the nozzle's gauge, and a one-line note when it falls short |
| T6 change one thing | Works; each change shows in the strip and the closed sheet's split bar | — |
| T7 vs CGBVP | Only the table in "Ver cálculo" (sheet, full); no method switch | "Método" / "Comparar con" (§10.2) |
| T8 remove, undo | Works: sheet "Quitar tramo" or long press; undo in the header | — |

### 10.4 Order (proposal)

1. ✅ T2 bale target, T3 floor in the drag label, selection kept above the
   sheet: the walkthrough's breaks (2026-10-16).
2. ✅ Missing ◻ in the matrix that the tasks need: method picker and compare
   toggle, blank line, nozzle model quick pick, gauge tap and hide, rated
   mark on the nozzle gauge (2026-10-16).
3. ✅ The rest of ◻: floor height, reset, rename, zoom to selection,
   true-scale toggle, Fuentes (2026-10-16). Left: the welcome tour (§8.4),
   after the polish.

**Where the new controls live (2026-10-16).** Global (the header's
Escenario menu since 2026-10-18, before that "⋯"): "Línea en blanco",
"Reiniciar este escenario". Línea section: name. Ajustes (⚙, since
2026-10-18; §4 "Settings, not buttons"): Método, floor height, automatic
fittings (with the lay); Comparar con, gauges on/off, true hose thickness
(per browser). Under the canvas, "Enfocar" zooms to the selection. Inspect: tap a gauge for its reading (pressure here,
the drop from the previous gauge, that hose's friction; the nozzle's rating),
× or a new selection closes it; the gauges sit under the nozzle so the bale
keeps its tap.
4. ✅ `src/model/commands/actions.ts` (2026-10-16, §10.5); labels in `src/lib/format/actions.ts`.

### 10.5 One list of actions (owner, 2026-10-16)

Every verb on screen is one entry in `src/model/commands/actions.ts` (the command
pattern): id, label, a shorter toolbar label, what it applies to (hose,
coupling, nozzle, pump, the whole line), whether it is on the toolbar or in
the menu, why it is blocked, and what it does (an edit, what to select
afterwards, or a view change). The menu, the floating toolbar (the sheet at
peek) and the selection panel draw from it; the page runs every action the
same way: one undo step, then the selection it names. Rules:

1. **Selecting never edits.** A tap selects; changing anything takes its
   own control (the bale, a button).
2. **One wording per action, everywhere.** The toolbar may shorten it
   ("+ Tramo" for "Insertar tramo después"), never rename it.
3. **The panel has everything but placing.** It draws every action for its
   target except those that add or remove a piece (`placed`), which are the
   canvas's (§2 "Pieces", owner, 2026-10-18); the menu and the toolbar are
   shortcuts. An action the panel already offers as
   a field (the bale lever, the length lock, "Aplicar requerida") is not
   repeated there as a button.
4. **The toolbar is short:** at most 4 actions per target (a dev-time check).
5. **Removing is red, last and undoable.**
6. **A blocked action stays visible,** disabled, with its reason: beside it
   in the panel, as a second line in the menu, as a tooltip on the toolbar.
7. **Fields are not actions.** Hose size, length, heights, pressure, nozzle
   ring and pattern stay controls drawn by their panel.

Joint 0 (the pump outlet) takes the pump's actions. A new feature adds
entries here rather than buttons in components.

### 10.6 Where the target features land (owner, 2026-10-16)

The owner's read: "we have most of it, but UX and aesthetics is where we are
falling short." The features named live in the proposed patterns (§10.1):

- **Realistic pump panel** (gauges, push-pull discharge valves, animated):
  **Close-up** + **Operate**, on the pump panel's `ROADMAP` §6 sections.
- **Nozzle panel as a modal** with the nozzle drawn as in real life, an
  animated gallonage ring, an animated pattern collar and open/close: a
  **Close-up** whose controls are **Operate**. The bale's own motion is the
  confirmation (the existing `Tween`s are the seed).
  **Built (2026-10-17)** in the nozzle's panel (side panel; the sheet on a
  phone), not a modal: the bale taps or pulls and snaps; the gallonage ring
  and the pattern collar turn with an up/down drag (numbers follow the
  finger); arrow keys work on each; a readout with ‹ › under each control
  covers every state too. A link above it ("Ver controles simples" / "Ver
  pitón dibujado") switches to the plain controls and is remembered per
  browser (`view.controls`). **Drawn from above (owner, 2026-10-17)**,
  modelled on a TFT combination nozzle, not from the side: hose and
  swivel on the left, tip and stream on the right, so the direction of
  the water is never in doubt. The bale is the U seen from above: pushed
  forward toward the tip it lies over the barrel (shut), pulled back
  toward the hose it is open, as on the real nozzle; a tap or a sideways
  drag works it. The canvas nozzle stays a side view (the lay is an
  elevation). The under-pressure warning sits after the
  controls, so it appearing mid-turn never moves them under the finger.
- **Full truck-specs editor** and **preset trucks** with pump and discharge
  diameters: **Configure** and **Choose** (`ROADMAP` §6, M3).
- **Left-click action menu: not added (owner, 2026-10-16).** It would
  duplicate the panel, which already carries every other action (§10.5 rule 3);
  right-click / long-press is the shortcut. A primary-button menu on an
  element would also collide with "Selecting never edits". Revisit only if a
  target's actions outgrow the panel.
- **Search / filter:** only when a list (trucks, catalog) is long; not yet.

**Principle recorded:** equipment realism and motion are first-class, not
decoration — but every motion must reflect a real state. An animated control
that implies a behaviour the model does not have is worse than a plain one
(the guardrail of `compatibility-vs-physics.md`, applied to the screen).

### 10.7 Current-build UX review (2026-10-16)

> **Status: review; the fixes below are proposed and not implemented, and the
> §10.1 additions remain unapproved.** Records what the current build does and
> what to change.

**Method.** A fresh external production build (with current uncommitted canvas/geometry
work) walked in Chromium 153 headless at 390×844 touch
emulation and 1024×768 desktop, plus 360×780 responsive, dark,
`prefers-reduced-motion` and keyboard checks. Not a real-phone study. Snapshot
app JS `_app/immutable/nodes/2.CgWPKC2r.js`; `pnpm test` 37 pass, `pnpm typecheck`
0 errors/warnings, `pnpm build` pass; product `src` matches the snapshot, no
UI/engine/test edits.

**Observed working.** T1 hose diameter changes updated friction/flow. T2
nozzle selection kept the open state; ring 125 gave 117.4 gpm/88.2 psi with a
clear under-rating warning; pattern changed spray without moving 95 gpm. T3
typed height 9 m + required 152.8 psi delivered 125 gpm; nozzle touch-drag
6→9 m worked (nozzle/typed success, distinct from the coupling-drag regression
UX-01). T4 built 3 sections (2×2½″ then 1½″) with 1 auto adapter. T7
comparison 95.1 vs 93.0 gpm, required 131.6 vs 137.1 psi, reachable. T8
remove+undo restored 2. Pan/pinch/fit and long-press worked; no page-scroll
escape; console error log empty.

| ID | Priority | Observed | Proposed polish |
|---|---|---|---|
| UX-01 | P1 | Fresh 390 preset *Ataque*: first coupling at 0 m moved up 12.2 px (~3 m at 0.29037 zoom) over 12 touchmove events; a 267.8 px camera jump at drag start; final height −3 m, opposite the intent. Canvas auto-centering runs after `onSelect` on drag start. | Suspend centering while pressing/dragging; keep world/zoom/camera stable through the gesture, refit after release; any explicit camera lock must be deliberate. First priority; not a law defect. |
| UX-02 | P1 | At 390 "+" ends x208.6, "Req." starts x199.7 (8.9 px overlap). At 360 the strip is 364.6 px in 344 px so flow clips; 95→117 gpm wraps the unit and grows the strip ~20 px, moving the canvas; 152.8 is not fully visible. | Reserve stable space for whole values, non-wrapping flow/unit, 44 px targets; constrain at 360/390 without shrinking targets. No extra controls. |
| UX-03 | P1 | At 390 the nozzle ring (y814–858) is partly below 844 and the pattern (y896–928) fully below; model picker and bale take the first screen; "Ver todo" at y1840, after inspector+results. | Operating controls (bale/ring/pattern) before model/configuration, visible at peek; expand/collapse in a persistent header; advanced settings/fittings/formulas secondary. Current laws; no partial-valve work. |
| UX-04 | P1 | At default fit the first ground coupling centre (y674.9) is only 11.9 px above the scroller bottom (686.8), so hose labels +22 px and the 22 px handle radius clip; "Bomba", "Planta baja" and hose text overlap. | Constant-screen overlay insets/layers; avoid collisions. Keep ground-at-foot and free camera, not a forced centered scene. |
| UX-05 | P2 | At 1024 the selected first-hose toolbar sits at x−21.6, width 427; first diameter chips clip at x12; selecting a low hose shifts the world and exposes a large empty rectangle. | Clamp the toolbar to the visible canvas; minimize auto-centering to real occlusion; keep background continuity on pan. Free manual camera stays allowed. |
| UX-06 | P2 | 12 px white text contrast: light-theme nozzle blue 4.20:1 / orange 2.48:1; dark-theme nozzle blue 2.48:1 / orange 2.48:1. Narrow segments clip labels and the elevation value. | Contrasting text/fills; place names/readouts outside slices too narrow, keeping proportional widths honest; small text target 4.5:1. |
| UX-07 | P2 | After closing the nozzle, the 95 px grip/summary clips in the 72 px closed sheet, cutting the zero-flow explanation; Tab from the grip focuses an invisible Nombre input at y840–884 on an 844 screen. | Fit the closed summary; hide/inert the closed body from focus/accessibility; Enter+Space on the grip, restore focus. Give camera-lock/flow-opening affordances visible purpose on touch (recommendation, not a missing-glyph bug: the headless font lacks emoji). |
| UX-08 | P2 | Most functionality exists but controls look like generic forms (design assessment, not breakage). | Group by operation with a flat technical nozzle graphic, ring ticks/setting, pattern glyphs and coherent selection states; distinguish "Ajuste nominal" from solved delivered flow; label "Req.", pump opening and camera lock. Truck editor/multi-discharge/partial valves stay M3; no new law or fake partial-valve animation. Detailed work follows stability/layout fixes. |

**Proposed order.** 1. Drag/camera (UX-01) and the stable pump strip
(UX-02). 2. Sheet operating hierarchy (UX-03), annotations/toolbars (UX-04/05),
closed-sheet focus (UX-07). 3. Legibility (UX-06), consistent equipment
graphics and nozzle motion (UX-08); then truck/nozzle modules.

**Manual acceptance (not new UI tests).** First coupling dragged up 3 m ends
at +3 m, no camera jump; step/typed pressure 132/152.8/399.9 and flows
0/95/117/125 fully readable without a header jump at 360/390;
bale/ring/pattern visible and reachable at peek, expand always discoverable;
annotations, toolbars and dock do not overlap controls at 390/1024; the
closed sheet cannot focus hidden fields; repeat T1–T8, keep the 37 numerical
tests unchanged.

**Secondary.** At 1024 the dock (y693) overlaps lower right-panel actions
(bottom y709–720); reserve dock clearance in the side scroller (fits UX-05).
Under reduced motion particles stop but the budget transition stays 250 ms;
the proposed common motion policy should cover gauges/stream/sheet/camera
(existing proposal, not new approval).

**Doc alignment follow-up.** Older sections keep stale nozzle-tap wording
(§2, §8.3, §8.4) and an absolute no-auto-camera principle §8.1 qualifies;
align later, don't rewrite now.

**Evidence.** Session screenshots are outside the repo at
`/tmp/opencode/hydraulics-ux-uiXnS6/`: `phone-initial.png`, `phone-nozzle.png`,
`phone-coupling-drag.png`, `phone-360.png`, `phone-closed-line.png`,
`desktop-hose.png`, `desktop-dock-overlap.png`, `desktop-dark.png`. Current-app
screenshots, no mock-ups; no binaries committed.

### 10.8 SVG behavior polish (2026-10-16)

> **Status: implemented and browser-verified.** The canvas/geometry work is in
> the working tree and was walked in a browser at 390×844 and 1024×768, with
> additional checks at 360 px, 300% zoom, dark and
> `prefers-reduced-motion`. The verified results below supersede the §10.7
> observations, which stand as the historical pre-polish review. New
> sheet hierarchy, budget contrast and focus findings (UX-03/06/07) are **not** marked
> fixed.

**Gesture stability over a coupling.** While a coupling (or the nozzle) is
pressed and dragged, the camera mapping, the drawing bounds and the zoom are
**frozen** for the whole gesture: no auto-centering or re-mapping mid-drag.
Pointer deltas map to the station's run and height. The freeze is of the
camera, not of the model — the gauges, results and stream keep reflecting the
live solve as the numbers change. The root cause was
`src/lib/components/Canvas.svelte`, which auto-centered after `onSelect` on
drag start — not `src/model/commands/actions.ts`. After release, fit/follow may resume,
deliberately.

**Verified result (UX-01 corrected).** First coupling dragged 0 → +3 m with a
stable camera at **both** widths; undo returns to 0. A coupling can be raised
24 m into the visible sky. A 30 m hose folded to zero horizontal run stays finite;
dragging it back 4 m recovers. The same drawn geometry drives the hose path,
the hit path, the highlight and the particles; the reducer face seam error is
**< 0.001 screen px**. At 300% a painted 5″→1½″ reducer is clickable beyond
its 44 px handle. `pointercancel` causes no accidental selection.

**One shared hose contour.** A single sampled, smoothed contour drives the
visible path, the pointer/hit path, the selection outline and the particles,
so they cannot disagree. The contour is trimmed by arc length at each end;
fitting faces are anchored explicitly with their tangents, removing seams.
Internal rigid joints bend on the bisector axis; pump and nozzle horizontal
ports keep their current orientation (the hose meets them horizontally).

**Locked-hose reach and slack.** A hose that cannot extend shows Spanish
`Límite de manguera`; the actively dragged coupling is drawn distinctly from
a merely selected one. Slack — sag and floor arches — is **drawing only**: it
adds no hydraulic law or loss, and real length/elevation edits still reach the
engine. Sag and floor arches blend continuously, with no hard switch at 0.5 m,
and endpoint geometry stays finite.

**Zero-run.** A zero-run hose that still stores hose draws compact schematic
coils (drawing radius capped at 0.75 m, up to 8 turns) — not a physical
bend-radius or loss model. Only truly zero-length degenerate geometry collapses
to a point; the finite guard is what prevents `NaN`.

**Touch, overlays and labels.** Touch targets are at least 44 px, and
overlapping handles resolve to the nearest coupling. Captions and default
toolbars fit the canvas (desktop toolbar 20…447 inside canvas 12…625); the
ground caption uses a fixed-screen bottom inset while the ground stays near
the foot. Gauge and readout boxes avoid contours and one another; crowded
hoses get compact labels. (Floor labels no longer yield to gauges: they are
the height axis, §2, and gauges float above them.)

**Water and reduced motion.** The stream's phase is aligned across sections on
one shared timeline (CSS `startTime` 0), cycle-normalized across diameters, so
a multi-section lay reads as one stream; velocity stays engine-derived. Under
`prefers-reduced-motion`, Canvas particles and the camera are reduced — the
claim is limited to Canvas, not every component tween.

**Prerequisite (UX-02), verified.** Stable pump-strip sizing holds: pressure
132 / 152.8 / 399.9 is fully readable at 360 and 390, the strip stays 60 px
and buttons stay 44 px, so flow changes no longer move the canvas.

**Checks.** `pnpm test` 39 pass, `pnpm typecheck` 0 errors/warnings, `pnpm
build` pass.

**Separate review items.** Equipment-like controls (UX-08) and the toolbar
over the lay at 1024 (UX-05's first half) remain open. §10.7 is
the historical pre-polish review; the verified results above supersede its
observations where they differ.

**Fixed before the welcome tour (2026-10-18).**
- **UX-06:** a pressure-bar slice shows its name and value, else the value,
  else nothing (its title keeps it), by its measured width, so no label is
  cut. Slice text is 4.5:1 or better in both themes (dark text on orange and
  on the dark theme's light blue; the light theme's water slice is one step
  darker, `--water-bar`). The bar's width transition stops under reduced
  motion.
- **Dock over the 1024 panel (UX-05, second half):** the panel's height
  leaves room for the header and the dock; the wide header stays one row
  (a long scenario name truncates), which was pushing the panel down.
- The diameter picker names hoses as the toolbar does (`2½″`,
  `3″ (acoples 2½″)`), from one helper in `names.ts`.

**Fixed after the review (2026-10-16).**
- **UX-03:** the nozzle panel puts its operating controls first (Manija,
  anillo, Patrón, grouped as "Operar el pitón"), then the model, height,
  advanced settings and fittings. At peek all three are on screen at 390 ×
  844 (pattern y764–796) and 360 × 740. Expand / shrink is a ▴ / ▾ button
  beside the sheet's grip, not after the results; the sheet's button is
  "Ampliar panel", since "Ver todo" now names the canvas's whole-lay view.
- **UX-07:** the closed sheet grows to its summary when it runs to two lines
  (the zero-flow explanation fits whole), never below 80 px (was 72, which
  clipped the bar by 4 px). The closed body is `inert`, so Tab cannot reach
  hidden fields; the grip opens on Enter and Space.
- The start view (§8.1) no longer fits a long lay, so the world extends half
  a view past the nozzle: centring on it never shows the world's edge.

**Evidence.** Screenshots of the current actual app (no mock-ups) under
`/tmp/opencode/hydraulics-ux-uiXnS6/`: `svg-final-390.png`,
`svg-final-1024.png`, `svg-final-coil.png`, `svg-final-slack.png`,
`svg-final-fitting-300.png`, `svg-final-360.png`, `svg-final-dark.png`.

### 10.9 Desktop and touch layout follow-up (2026-10-21)

Approved after the current-build review. Below 1024 px, use the compact
pump strip and bottom sheet so operating controls stay beside the drawing;
this supersedes §4's stacked tablet layout. Keep the equipment illustration
compact on tablets. Selection changes reset the sheet's content scroll,
including changes of branch, but ordinary value edits preserve it.

Frame the selected equipment together with its pressure gauge above the
peek sheet, moving the camera only enough to expose them. Keep gesture-time
camera freezing. Desktop shortcuts prefer nearby free space, avoiding
hoses, equipment, captions and gauges before falling back in a crowded view.
Pressure values and units never wrap; the compact budget can put its line
name on a separate row. Step controls and parts-list targets are at least
44 px. These changes affect presentation only, not the hydraulic model.

On touch layouts, the quick operating readouts precede the nozzle drawing.
The inspector heading stays visible while scrolling. The closed sheet reports
its measured summary height to the page so view controls remain uncovered.

Verified in Chromium at 360×740, 390×844, 768×900, 1024×768 and
1440×900: no horizontal overflow; touch layouts stay within one screen;
closed sheet clears the view controls; selecting from Partes resets scroll;
44×44 pattern steps and the selectable nozzle's operating readouts fit at
peek; close/open and undo work; closed content remains inert. Desktop
screenshots include dark mode with reduced motion. No real-device study.
Evidence: `/tmp/ux-improved/final-390.png`, `selector-390.png`,
`final-768.png`, `final-1024.png`, and `dark-1024.png`.

### 10.10 Flow readability follow-up (2026-10-24)

Apply the same flowing/stopped hose appearance to the edited line and all
other branches. A stopped hose is muted, not labelled empty: a closed nozzle
can retain static pressure. Keep nozzle flow labels explicit at zero flow
(closed nozzle, isolated line, or insufficient pressure) using solver state.
Particles use the existing engine-derived mean hose velocity and fixed volume
per particle; preserve their phase across consecutive hoses on every drawn
branch, including diameter changes. Any positive solved flow may animate;
reduced motion hides particles rather than freezing dots that look like flow.

Keep the existing piece-placement interaction. Its Cancel/Done control must
meet the same 44 px touch target as other controls. The camera-follow toggle
reads "Seguir" and identifies that it follows the selected part, including
for assistive technology; its pressed state indicates whether following is on.

Verified in Chromium at 390×844 and 1024×844: nozzle selection, close/open,
selectable ring, pump pressure, hose placement on another branch and undo;
closed and isolated branches leave the other branch flowing; zero pump
pressure removes particles and labels both nozzles with insufficient
pressure. No page errors or horizontal overflow in the walkthrough. Cancel
measures 44 px; reduced motion hides all particle paths. `pnpm test`,
`pnpm typecheck` (zero errors/warnings) and `pnpm build` pass. Screenshots:
`/tmp/sim-ux/closed-390.png`, `closed-1024.png`, `placement-390.png`,
`placement-1024.png`, `no-pressure-390.png`, `no-pressure-1024.png`, and
`reduced-1024.png`. Browser verification, not a real-device study.

### Particle quality pass (2026-10-29)

Found and fixed a timing defect: CSS animation duration was changed while
the animation remained anchored at the document's time origin. A pressure
or selector edit therefore reinterpreted all elapsed time at the new rate,
moving dots abruptly to a different phase.

`src/lib/water-motion.ts` now retains accumulated phase per hydraulic segment
and changes playback rate from that phase. Consecutive hoses share the
segment clock; newly drawn paths join it when the selected branch changes.
Each wye outlet starts its own spatial phase, since its flow can differ from
the feed. The renderer uses SVG paths and browser animations; one scheduled
frame applies each edit, with no application-side per-frame loop. Reduced
motion hides and pauses those animations. Hydraulic laws, fixed volume per
particle (1.25 US gal), spacing and engine-derived velocity are unchanged.

Browser verification at 390×844 and 1024×844:

- Reduction preset: both hoses carry 102.025 gpm, with equal particle arrival
  rates and matching clock phases. Gaps are 20.918 and 58.105 world pixels
  for 2½″ and 1½″ respectively. A live 135→60 psi edit changes speed without
  resetting phase; sampled animation frames retain continuity.
- Bifurcada: feed 210.521 gpm equals branches 106.902 + 103.619 gpm; each
  particle rate matches its own solver output. Closing one nozzle stops its
  particles and updates the surviving branch and feed. An isolated branch
  stops independently. Selecting another branch preserves each clock.
- Closed nozzle, zero supply pressure and empty tank show no particles and
  retain their distinct flow-state labels. Reopening restores motion.
- Reduced-motion toggling hides/pauses and resumes particles in step. Zoom
  preserves rates. A 30 gpm selector rating displays its solved ~33 gpm;
  a positive ~0.284 gpm flow still animates slowly rather than disappearing.
- No page errors or horizontal page overflow in either viewport.

Evidence: `/tmp/particle-pass/review.json`, `selection.json`,
`flow-1024.png`, `flow-390.png`, `branches-1024.png`, `branches-390.png`,
`closed-1024.png`, `closed-390.png`, `reduced-1024.png`, `reduced-390.png`.
`pnpm test`, `pnpm typecheck` (zero errors/warnings) and `pnpm build` pass.
This completes the particle timing/state slice, not the entire hydraulic
quality gate. The actual station-phone walkthrough, broader representative
lay review and equipment calibration remain separate work.

**End-to-end hydraulic quality pass (2026-10-29):** a selected hose's friction
caption and its fitting explanation must use the flow through that section,
including the sum carried by a shared feed. Never substitute the selected
terminal nozzle's flow. Nozzle classifications shown on screen must use the
engine's resolved rating (a smooth-bore tip determines its flow at the nominal
pressure), even if an imported document retains an older rating field. A
downhill pressure credit must remain visible in the compact mobile budget,
where the full legend is absent. These are presentation corrections, not
changes to the hydraulic laws.

Tank endurance below one minute is displayed in whole seconds, rounded up,
in both the strip and the tank panel. Do not show `0.0 min` while a positive
amount of time remains. Empty/unknown/no-consumption states keep their own
labels; this is formatting of the engine's endurance, not a new tank law.

**Particle visibility (2026-11-02).** The owner saw no particles, only the
static spray. They were moving, but each was a round dot 30 % of the hose
wide: about 1.3 px in a 1½″ and 1.9 px in a 2½″ at the fitted zoom, while in
a 5″ hose the dots were wider than their spacing and merged into a line.
Each particle is now a white streak 45 % of its spacing long (round caps
included), at most 60 % of the hose wide and at most 40 % of the spacing,
centred on its place in the stream so its phase still carries across a size
change. Volume per particle (1.25 US gal), spacing, speed and the segment
clocks are unchanged. The streak scales with the spacing, so it lengthens on
entering a narrower hose, as the water does. Measured at the fitted zoom
(63 %, 1024 px): 1½″ 16.6 × 2.3 px, 2½″ 6.0 × 3.8 px; a 5″ feed shows 1.3 px
dots 1.6 px apart.

**The stream out of the nozzle (owner, 2026-11-02).** The owner expected the
particle work to show the water leaving the nozzle; only the static cone did.
The stream is now an arc in world metres beyond the cone: each nozzle starts
at 32° and its arc
lands at the engine's reach (MODEL §3.14) at the nozzle's height. White
drops (one per 0.125 gal) run along it at the jet's exit speed, 12.18·√NP
ft/s, on the line's own water clock; they are hidden under reduced motion,
the arc stays. A nozzle with its own reach table (owner, 2026-11-03: a curve
per nozzle; MODEL §3.14 lists them), in straight stream inside that table,
reads "Alcance total ≈ N m" at the arc's end (display units). The drawn arc shape is illustrative.
In fog its endpoint and ruler show the illustrative span. The nozzle details
retain the separate Directo reference. The active line has a horizontal dimension line from its tip to the stream
endpoint. Its toolbar button and inspector report the current span to one
decimal place in the selected unit so a small pressure adjustment is visible.
An unsupported span is labelled “Dibujo ilustrativo” to identify what the
ruler measures. The details also give the closest published test on the chosen ring setting or tip, with its pressure, flow, overall and effective reach.
A label rides the visible part of its arc, whole or not at all (§2, "Labels
stay with what they name").
A nozzle short of its rated pressure draws a broken stream, more so the lower it is
(owner, 2026-12-24), so a long reach does not look like a good setting.
**Each pattern has its own shape** (owner, 2026-12-25; MODEL.md §3.14 has the angles).
`Directo` is a solid stream that frays, `Medio` a narrow cone of drops with no line inside,
`Neblina` a wide short cone of finer, slower drops that fades out. A stream leaves a
puddle; a fog only wets the ground under it. The label keeps off the cone. With reduced
motion the drops of a fog stay, still, because they are its shape. Text, strokes and drops
keep their screen size where the nozzle icon shrinks (from zoom 1.2 down).
The world reserves room past each line for its stream at the nozzle's
**rating**, so working the pump never refits the view; "Ver todo" shows the
landing. Checked at 390 and 1024 px, light and dark, reduced motion
(2026-11-02). Per-nozzle reach rechecked 2026-11-03 on the default
bifurcada, line 2 in straight stream (103 gpm at 108 psi): Akron 1723P reads
"alcance ≈ 47 m", Protek 368 "≈ 46 m", Akron 1720 "≈ 45 m", the generic
15/16″ tip (51 psi) "≈ 46 m"; MAFCO SS402 and fog patterns read
"ilustrativo".

Verified in Chromium at 390×844 and 1024×844, in light and dark themes and
at 1× and 2× pixel density. On the reduction preset, the particle rate gives
102.025 gpm and the measured speeds are 2.033 and 5.646 m/s, matching the
engine. The phase across the 2½″→1½″ joint agrees within 0.005 px. Reduced
motion hides and pauses the particles. No page errors.

### 10.11 Real nozzle selection (2026-10-24)

Before/after comparison moves to backlog; real equipment is next (ROADMAP
§10f). In the nozzle inspector, keep operating controls first and put a
labelled manufacturer-model select above the generic model chips. Name the
selected model in the heading; offer four verified configurations from MODEL
§3.5 with their existing side/top artwork. Group options by matching inlet
versus needing an adapter; inlet size does not imply thread compatibility.

Show the selected nominal setting/pressure and inlet separately from solved
delivered flow/pressure. Link the manufacturer's rating source and explain
that off-rating flow is a square-root approximation and pattern is visual.
The initial 95 gpm setting is labelled as a simulator choice. Generic models
remain available; changing nominal values makes a custom model, retaining
its stored inlet. Share links carry the numeric equipment values. Include
identical parallel branches with the two G-Force pressure ratings as a preset
for comparison at a shared pump pressure, not a before/after feature.

Verified at 390×844 (touch emulation) and 1024×844 in Chromium: all four
models select and operate; selectable rings update; manufacturer source links
resolve to their recorded product pages; compressed share links retain model,
settings, selected rating, pressure and inlet. A 2½″ hose requires an adapter
for these 1½″ inlets, with the existing missing-adapter warning in manual
mode. Editing nominal pressure clears the model id while retaining inlet
size. The G-Force preset solves at about 101 vs 90 gpm at 125 psi pump pressure.
No page errors or horizontal overflow in the walkthrough. Tests, typecheck
(zero errors/warnings), and static build pass. Screenshots:
`/tmp/sim-nozzles/rating-390.png`, `rating-1024.png`, `model-390.png`,
`model-1024.png`, `final-390.png`, `final-1024.png`. Touch emulation, not a
real-device study.

### 10.12 Waterous CX family pump (2026-10-25)

The first M3 delivery offers an ideal source or a Waterous CX family model
in the selected pump's panel. Label it family data, not M11-5. Pressure mode
edits a requested pressure; RPM mode edits pump-shaft rpm. Always distinguish
the requested pressure from solved discharge, especially on the phone strip.
The governor ceiling in pressure mode is the pump's own maximum, not the
selected speed (owner, 2026-12-03; see "Guided scenarios and a realistic
pump"). When flowing at that ceiling below the requested pressure, name the ceiling beside the actual
discharge in the desktop header and phone strip as pump-shaft rpm ("límite de
giro · 3200 rpm de eje"), never bare "rpm": crews read the engine tachometer.
The pump detail owns the shaft-speed adjustment (RPM mode only) and uses the
same name for the state. Built-in lays never lower the ceiling to stage a limit (see
"Guided scenarios and a realistic pump", 2026-12-03). Offer a pump ×
lay chart with engine-supplied points, the operating point and explicit
capacity-limited/outside-curve states. Outside the supported curve there is
no numeric delivery claim. Keep the manufacturer source and approximation
visible in the pump detail. No truck outlets or tank clock in this slice.

Verified in Chromium at 390×844 (touch emulation) and 1024×844: requested
pressure held at 100 psi; 200 psi request limited to approximately 137.9 psi
and 483.3 gpm in the Waterous two-line preset; RPM mode, stop, return to the
ideal source, and an out-of-curve lay with unavailable delivery readings.
No page errors or horizontal overflow. Numeric RPM fields fit all four
digits; desktop scrolling reserves space for the sticky pump header. Tests,
typecheck (zero errors/warnings) and static build pass. Screenshots:
`/tmp/sim-pump/chart-390.png`, `chart-1024.png`, `outside-390.png`, and
`outside-1024.png`. Browser emulation, not a real-device study.

### 10.13 Operating and keeping a lay (built 2026-10-26)

Pump discharges share the solved manifold pressure and show independent
open/shut controls, flow and downstream pressure. Empty ports are explicit;
connect hoses using the Piezas strip's lit outlet spots on the drawing.
A pump-only drawing also permits every port to be empty, with hose
placement targets and independent gate controls. Configuration chooses a
generic outlet arrangement; no unverified M11-5
layout or capacity is supplied. Selecting a connected discharge selects its
line. Keep the selected outlet's size/fittings in its inspector. Pump details
use Descargas / Tanque / Curva y control tabs below the existing pump header
so operating outlets does not require scrolling past the curve.

Abastecimiento accepts an explicit tank capacity, reports remaining gallons
and minutes at the current solved flow, and offers Start/Pause and Refill.
An empty tank stops delivery and says pressure is unknown. Pause on hidden
tabs, undo/redo and scenario changes; reopening never starts the clock.
The tank settings edit capacity and starting water. The clock changes the
live gauge for the current session only. Reset, reload and shared links
start at the scenario's starting level; clock ticks do not save or add undo
steps. Refilling also sets the scenario's starting level to capacity.

Escenario offers Mis líneas, autosave status and JSON file import/export.
Named local copies can be opened, renamed, duplicated and deleted; deletion
offers undo. A share link opens over the last working lay as one step that can be
undone, and its notice offers `Volver a la mía` (owner, 2026-12-26). The last
working lay stays the stored one until the link's is edited, so closing the page
loses nothing.

**Not being kept** (2026-12-26). While the open lay is not being saved, both
screens say so in the first row under the cards, with the way to keep it:
`Guardar en un archivo` when the browser refuses, `Descargarla` or `Olvidarla`
when the lay stored before cannot be read. The row goes once saving works, or
with its ×. No edit goes past the 100 hoses a lay may have: such a lay could not
be saved or opened.
Storage failure is visible and leaves file export available. These are
browser-local saves, not accounts or cloud storage. Teaching presets show
one question and one suggested action in the line panel (superseded
2026-12-03: the guide card, "Guided scenarios and a realistic pump"). Installation and
offline readiness are explained in the scenario menu after caching succeeds.
Cache activation waits for every app asset and prerendered page; updates
wait until old app windows close to avoid mixing versions. External source
links need a connection. A malformed local working document is preserved
rather than overwritten by a default lay; automatic saving stays suspended
for that visit, with named saves and file export available.

Verified 2026-10-26 in Chromium at 390×844 (touch emulation) and 1024×844:
conversion preserves the original bifurcada on discharge 1; Piezas connects
another discharge and its length can be edited independently. Empty pumps
render and reconnect; an ideal 100 psi source with one empty 2½″ port shows
1679 gpm (the adopted open-end approximation). The second-discharge preset
changes discharge 1 from 279.1 gpm at 140 psi to 275.7 gpm at 136.6 psi when
discharge 2 opens. Tank start/pause, depletion, refill, saved copies,
rename/duplicate/delete/undo and autosave reload work without page errors or
horizontal overflow. JSON files and compressed links retain outlets and tank.
A production Chromium profile was closed and restarted offline: its working
lay and remaining water survived, the clock stayed paused, named saves opened,
and `/boquillas` loaded from the cache. Tests, typecheck (zero errors/warnings)
and static build pass. No real-device or OS installation study.
Evidence: `/tmp/sim-release/discharges-390.png`, `discharges-1024.png`,
`tank-390.png`, `saved-390.png`, `empty-pump-390.png`, `offline-390.png`,
and `offline-1024.png`.
Final current-build captures: `/tmp/sim-release/final-390.png` (tank controls)
and `/tmp/sim-release/final-1024.png` (independent discharge controls).

**Baseline review (2026-10-29):** the pressure-budget accessory legend describes
the allowance using each accessory’s local flow. A selected nozzle’s flow
cannot describe all fittings on a branched path; detailed local numbers
remain in the fitting inspector and formula breakdown.

### NFA practice: first delivery (2026-10-29)

Owner approved continuing from the quality baseline to the area/flow exercise.
A header/menu entry opens **Práctica NFA**, a scrollable dialog with a
proportional, dimensioned rectangular floor and hatched involvement. Numeric
length, width and percentage controls are the first editing surface; spatial
routing and draggable plan handles remain later work. **Volver a la tendida**
closes it so the existing equipment controls remain the way to operate a lay.
Reopening preserves session guesses/reveal state; loading another document or
changing dimensions/involvement clears them. **Comprobar**, **Reintentar** and
**Explorar** provide estimate/reveal/retry and immediate comparison modes.

Assignments explicitly select terminal nozzles and attack/confinement/backup
roles. Empty outlets and open ends are excluded. Show closed lines as zero
and withhold aggregate comparison for unavailable selected results. NFA is a
one-floor training reference for the combined lines, never a tactical pass.
Keep its applicability context and source beside the worked calculation.
Area labels use m²/ft², and guesses convert at the display boundary.

A versioned app document wraps the hydraulic scenario and optional exercise.
Legacy bare scenarios migrate on read; documents without practice may still
export as bare scenarios. One undo history includes exercise facts and
assignment cleanup after equipment replacement/removal. Guesses, reveal mode
and dialog visibility are not saved. The published 40×30 ft example at 25%
is the first exercise preset, using the existing generic diameter lay.

### Live practice summary and focused exercises (2026-11-06)

Owner approved a compact NFA summary beside the operating canvas and three
prediction/action exercises: hose diameter, selectable nozzle capacity and
opening another discharge against pump capacity. The summary sits between
the pump strip and drawing on phones, and above the drawing on desktop.
It remains available while selecting equipment; it is absent without practice.

The dialog and summary share session-only reveal state. Until Comprobar or
Explorar, the summary shows an invitation to estimate with no reference,
margin or coverage values (including accessible text). Retry, loading a
scenario and editing floor dimensions/involvement hide the answer everywhere.
Equipment edits, selection, unit changes and assignment edits retain reveal.
Show reference, assigned delivery and shortfall/surplus after reveal; distinguish
no assigned nozzle, unavailable delivery and a valid zero. The header opens
the dialog for estimates and assignments. A collapsible question/action prompt
keeps instructions available without permanently consuming the phone canvas.

Exercise documents may carry a validated optional lessonId for the three
built-in prompts; reload and share retain it. Prompts ask for a prediction
and one controlled change, without promising a tactical outcome or requiring
new hydraulic laws. The nozzle exercise changes a selector on the same nozzle,
so its assignment remains valid. All assigned outlets in the pump exercise
are explicit, including the initially closed backup.

When the phone inspector expands fully over the drawing, a compact copy of
the summary sticks inside the inspector; the covered canvas summary becomes
inert and invisible without changing its layout space. Closing/shrinking the
inspector restores the canvas copy.

**Focused walkthrough (2026-11-12):** diameter and second-discharge prompts
ask users to record baseline readings, change one control, compare readings
and reverse the change. For the second discharge, explicitly compare total
flow with first-line flow and actual pressure. Keep these instructions in
the existing collapsible prompt; no new hydraulic law or exercise state.

**Diameter practice (2026-11-24).** After revealing the reference, the
learner can go directly to the hose diameter selector. For a single section
with one assigned nozzle, the inspector shows friction, nozzle delivery and
the floor reference together. After a diameter change, the adjacent 1½″
column uses the current pump, length, elevation, nozzle and method so the
two readings stay comparable during further edits. Retry hides the comparison.
Phone and desktop captures are in `reports/diameter-practice/`.

**Second-discharge comparison (2026-11-12):** after revealing the exercise,
users capture a session-only baseline with discharge 2 closed. A compact
Before / Now / Change table shows discharge 1 flow, total pump flow and
actual pump pressure. Both phone summary locations share the same baseline.
Unavailable readings show dashes, never a numeric delta. Reloading, changing
exercise dimensions or retrying clears the baseline; equipment edits retain
it, with an explicit reminder to change only discharge 2. Existing discharge
controls open/close the line. Keep the current teaching preset: one decimal
place makes its small capacity effect visible without exaggerating physics.

**Pump-dependent discharge lesson (2026-11-13; superseded 2026-12-03 by
"Guided scenarios and a realistic pump": one fixed-throttle case, no
3200/4000 rpm repeat cases):** show live control mode and
pump-shaft speed (ceiling in pressure mode). Explain holding/limited/RPM
states from the solver, not from the selected case's name. The repeat section
loads either the original 3200 rpm case or an identical 4000 rpm pressure-mode
case with capacity available. Loading restores the generic equipment and
closes discharge 2, clears the baseline, and is undoable. Clearly disclose
that reset and the CX family provenance. Source changes invalidate the
baseline so speed/control edits cannot masquerade as a discharge-only change.

### Rear-facing schematic truck (owner approved, 2026-11-13)

Use a compact rear-facing source symbol in the side-view editor and the
empty-pump canvas. Number discharge connections in scenario outlet order,
space them separately on the symbol, and highlight the outlet feeding the
edited path. Closed connections have capped markers and dashed leaders.
These are schematic indicators; tapping the truck opens the existing pump
controls. Full names, sizes and gates remain in Descargas. The source drawing
reserves screen space and keeps a readable size when zooming.

Mark the symbol “ESQUEMA”: M11-5's actual outlets are distributed around the
vehicle, not all on its rear. Leaders connect to the existing hydraulic
origin and do not represent hose length, internal piping or port elevation.
*(The “ESQUEMA” stamp itself was removed by the 2026-12-18 2D profile visual
overhaul; the schematic-leader rule stands.)*
Hoses retain the side-view metre/elevation geometry. This is not the deferred
realistic M11-5 pump-panel layout, nor a change to hydraulic inputs. Broader
practice-layout and camera changes from the visual review remain separate.

Verified at 390×844 and 1024×844: default branched lay, M11-5's seven
indicators, full-fit view, multiple connected discharges, connecting an empty
outlet through Piezas and undo, and the empty-pump view. Truck selection opens
the existing controls. Tests, typecheck (zero warnings) and static build pass.
Screenshots: `reports/rear-truck-2026-11-13/phone.png` and `desktop.png`.

### Practice workspace allocation (owner approved, 2026-11-13)

Keep the operating workspace compact: the live NFA reference/delivery/margin
stays visible, while the discharge comparison shows only the three changes
from its captured baseline. Capturing the baseline remains directly available.
The full Before/Now/Change table, pump explanation and repeat-case controls
open in a dismissible comparison dialog; they never expand the canvas header.
The existing exercise dialog retains the prediction/action prompt and setup.
Hidden/revealed answers, session-only baselines and source-change invalidation
retain their existing rules.

On desktop, subtract the measured practice header from the drawing's viewport
height so equipment stays in the first screen. On phone, the compact header
leaves the remaining space for the drawing. In the expanded inspector, show
selected equipment controls before practice details; practice content is no
longer sticky above controls. For practice pump discharges, put the discharge
list before the full pump card. The pressure-budget grip continues to show
actual pressure. This implements the practice-layout priority from the visual
audit; broader camera framing and menu organization remain separate work.

The compact NFA card labels its shared flow unit once in its heading to
avoid wrapped unit suffixes consuming phone height. At viewport heights up
to 760 px the redundant convention footnote is omitted from the compact
card; the NFA exercise keeps its full basis and assignments. Unavailable or
unassigned-result messages remain visible.

Verified at 390×844 and 1024×844: reveal/hide, baseline capture, opening the
second discharge, the full comparison dialog and Escape dismissal, undo,
repeat-case loading and reload. The 3200 rpm case retains −3.4 gpm on line 1,
+272.3 gpm total and −3.4 psi; the 4000 rpm case keeps first-line flow and
pressure unchanged. Unit switching preserves the baseline; retry hides the
answers and clears it. Phone drawing height after capture is about 283 px,
versus the previous thin strip. At 360×740 with bar/L/min it remains about
206 px. The second gate is visible without scrolling the expanded phone
panel. No page errors or horizontal overflow in the final walkthroughs.
Tests, typecheck (zero errors/warnings) and static build pass.
Screenshots: `reports/practice-layout-2026-11-13/`.

### Phone landscape and short viewports (owner approved, 2026-11-21)

Rotation is optional. Compact landscape windows (560–1023 px wide, wider
than tall and at most 600 px high) use the drawing on the left and a
scrollable inspector on the right, replacing the bottom sheet. Pump controls
stay at the top of that inspector; equipment controls precede practice and
calculation details. The canvas keeps touch gestures and a compact toolbar.
Selection, scenario edits, reveal state and captured comparison survive
rotation. Portrait retains the bottom sheet.

Use the visual viewport to keep the portrait sheet above the on-screen
keyboard. Focusing a text/number field in the sheet expands it, and viewport
changes bring the focused field into view. Preserve normal browser zoom;
never force orientation or disable scaling. Short portrait screens move
practice details into the sheet behind an explicit practice entry, leaving
space for the drawing. Controls keep 44 px targets and safe-area padding.

Verified at 390×844, 844×390, 667×375, 1024×844 and 390×480:
editing hose length, rotation, captured baseline preservation, comparison
Escape dismissal and short-screen practice access. Valve changes preserve
inspector scroll; dismissing a dialog preserves the underlying selection.
No page errors or page-level horizontal overflow. A simulated visual viewport
of 430 px keeps the focused field and sheet above the keyboard boundary;
physical-device keyboard behavior still needs a hardware check. Hydraulic
tests, typecheck (zero errors/warnings) and static build pass.
Screenshots: `reports/mobile-layout-2026-11-21/`.

### Compact canvas controls and inspector layout (2026-11-26)

On phones, keep **Piezas**, **Alcance** and **Ver todo** directly reachable.
**Vista** holds zoom, follow and focus. The aim slider sits beside the reach
reading in tall portrait and inside Vista in short portrait and compact
landscape. Opening Vista preserves the selection and camera position.
*(Replaced by the approved `Tendida`, §6: the angle becomes a row in the drawer.)*

In short portrait, the scenario title opens the chooser, and **Opciones**
includes undo and redo. Reserve space for the drawing and its controls.
The pump and practice readings can scroll within their row when they grow.
The shallow drawing uses one ruler row and a smaller margin below the hose
to keep the gauges in view.

Selecting the pump in portrait opens the equipment tabs at half height.
The strip still operates the pump. Expanding the sheet gives access to
the large gauge, coarse steps and stop control. In both side-panel layouts
the equipment heading and close button stick below the measured pump header,
including any supply readings.

### Compact pressure breakdown (2026-11-21)

*(The bar goes away with the approved `Tendida`, §6: the route list shows each loss.)*

The operating pressure bar includes a wrapping text legend beneath its slices,
so touch users can identify small losses without hover tooltips. Each entry
pairs a colored swatch with its name and current value; units are shared with
the pump-pressure heading. Show nozzle/end pressure, hose friction, installed
accessories (including zero or unknown loss), and positive elevation loss.
Keep downhill pressure credit as an explicit sentence and retain the existing
isolated, insufficient-pressure and closed-nozzle explanations. The full
results panel still supplies the teaching explanations. No hydraulic laws
or pressure proportions change.

The desktop canvas and inspector reserve the measured dock height rather
than assuming a fixed pressure-bar height, keeping camera controls clear of
wrapped legends and downhill explanations. Checked at 390×844, 1024×844,
390×480 and 667×375 with uphill, downhill and closed-nozzle cases; no page
errors or horizontal page overflow. Tests, typecheck and static build pass.
Screenshots: `reports/pressure-labels-2026-11-21/`.

### Reach discoverability and documented starting lay (2026-11-21)

*(The sliders, the reach button and the unvalidated projection go away with the
approved `Tendida`, §6. The starting lay stays.)*

The starting example is a single 30 m line with a named Akron Turbojet 1720,
95 gpm nominal at 100 psi, straight stream. Fit that example's initial view
to the lay and stream; manual pan/zoom and gesture-time camera freezing remain.
Existing examples, restored work and share links retain their own content.
A persistent reach button below the drawing opens the selected line's nozzle
inspector. Opening from this button shows reach and its basis first. Selecting
the nozzle in the drawing or parts list puts the handle, ring and pattern
first, including in the portrait sheet’s half-height view. The sliders beside
the canvas reach button and in the nozzle’s reach panel let the crew aim it
from 0° to 90° above horizontal. Show the selected angle and the angle in the
source table separately, with a shortcut back to a documented test angle.
Where the source omits its angle, label any tabulated distance as a separate
reference. Where no table exists, show that the drawing is illustrative.
For in-range straight streams at an untested aim, show the horizontal projection
only when the reference angle is known. Label it as unvalidated beside the number.
The reach panel gives the test-angle reference, the discrepancy against the
manufacturer’s table where applicable, and the limits of the estimate (unknown
field error and omitted wind). An unavailable or stopped stream has no projection. In fog,
a separately labelled straight-stream reference may be shown if supported.
Nominal rating and actual delivered pressure/flow remain distinct.

The portrait pump strip labels its action “Ver bomba” below the readings.
Reach opens the full inspector on portrait phones in one tap. The desktop
canvas reserves the measured toolbar height; the compact landscape inspector
has room for the single-line ideal-pressure shortcut and live flow. Verified
at 390×844, 1024×844, 844×390 and 667×375: the initial stream endpoint is
inside the drawing, the starting result is ~96.4 gpm / 103.0 psi / 44 m,
and the reach button opens the named nozzle and its explanation. Fog shows a
separate straight-stream reference, 400 psi supply yields an illustrative
out-of-range result, and a closed nozzle shows no stream. Shared generic
scenarios stay generic after reload and automatic restoration. No page
errors or horizontal page overflow. Tests, typecheck (zero errors/warnings)
and static build pass. Screenshots: `reports/reach-default-2026-11-21/`.

### Horizontal ruler and reach-ready examples (2026-11-21)

A separate ruler above the drawing uses the same horizontal world mapping as
hose endpoints. Label it as horizontal distance, with zero at the pump outlet.
Use readable 1/2/5-series intervals in the selected display unit (m or ft),
following pan and zoom; do not confuse horizontal run with deployed hose
length or the stream's reach measured from the nozzle tip. Reserve ruler
space rather than covering equipment or drawing annotations.
General 100 gpm examples now use Turbojet 1720 at its supported 95 gpm
setting; selector lessons use that model at their original 60/95 settings.
The diameter exercise retains 150 gpm using Turbojet 1723P, and pump lessons
retain 250 gpm / 2½″ inlets using Protek 368. Begin these in straight stream.
Keep the named G-Force pressure comparison and open outlets unchanged.
Do not adjust supply pressure just to obtain a numeric reach: an operating
point outside published data continues to show illustrative reach.

Verified 390×844, 1024×844, 667×375 and 390×480 in metres, plus 390×844
in feet. Ruler tick spacing matches the rendered world transform before and
after pan/zoom; the overview includes the stream endpoint. No page errors
or page-level horizontal overflow. All 16 preset/exercise documents parse
and solve. The 3200 rpm discharge exercise still changes by +272.334 gpm
total, −3.388 psi and −3.398 gpm on line 1; the 4000 rpm case keeps line 1
flow and pressure unchanged. Existing arithmetic checks now use the actual
95 gpm nozzle rating where the examples changed. Tests (10 files), typecheck
(zero errors/warnings) and static build pass. Screenshots:
`reports/horizontal-scale-2026-11-21/`.

### About and sources

Provide a shareable reference page at `/acerca-de`. Place the entry near the
top of the Ayuda menu and link to the method and reach sections from their
respective controls. Open with what the simulator does, linking to the lay, the hydrant
and the pool (2026-12-30). Include method conventions, reach ranges, model limits,
source documents and published release notes. Prerender the article for direct
visits and offline use. Returning in the same tab preserves the current lay,
its reset point, undo history and practice comparison. Persist the working
lay before leaving when local autosave is available.

Verified at 390×844 and 1024×844 with an edit, navigation to the reference
page, return, and undo. The nozzle link opens the reach section directly.
The landscape discharge exercise keeps its captured comparison after a
round trip. The reference page also loads with JavaScript disabled and
offline after the service worker has cached the build. Screenshots:
`reports/about-page/`.

The scenario chooser and Help menu were checked at 360×740, 390×844,
667×375 and 1024×844. The walkthrough covered opening the first guided
practice, switching the chooser to examples, saving a lay, copying its link,
file-action discovery, Escape dismissal, and About with a return to the same
lay. Screenshots: `reports/scenario-navigation/`.

### Truck and hard-suction artwork (2026-11-22)

Keep the rear body at a fixed screen size across truck profiles. A recessed
hose bed, stacked tail lights, reflective chevrons and a step bumper identify
the vehicle. Only the adjacent numbered discharge strip grows with port count.
Draw the truck like a plate in a printed fire-service manual. Use a dark
outer contour, flat vermilion and oxblood body panels, a cream cab roof and
folds of tan canvas. Let the roof, ladder and step break the silhouette.
Show the rear from slightly to the left. A visible cab window, side locker
and wheel give the body depth. Allow about 70 screen pixels for the body in
the editor, with enough of the cab side visible to distinguish its windows
and both wheels. Keep the numbered outlets at their usual size. Keep
the rear face square to the numbered outlet strip, with the “ESQUEMA”
plate on the tailboard beneath the chevrons.
*(Superseded 2026-12-18 by the 2D profile visual overhaul: the truck is now
drawn in the instrument shell's materials — crimson module, slate shutters,
diamond-plate step — with no “ESQUEMA” plate; the numbered-outlet geometry
contracts are unchanged.)*
For hard suction, use a gentle bend, conspicuous transverse ribs and metal
couplings at both ends. Review the artwork at `/boquillas?only=succion` in
development before integrating it with a supply scenario.

**Pool practice (2026-11-23).** Open the fixed drafting rig from Escenario ›
Prácticas guiadas. Returning to the editor restores the working lay and its
undo history. The lift slider moves the pool surface relative to the intake.
The intake and discharge gauge readings and nozzle flow stay together on
screen. The practice URL carries the lift in metres for repeat comparisons.

**Hydrant practice (2026-11-24).** Switch A/B/C above one schematic.
A common table shows flow per supply line, receiving pressure and nozzle
delivery for all cases. The source and discharge equipment stay fixed.
Show the hose-only assumption next to the comparison. Optional intake and
siamese loss inputs update all cases and travel with the layout in the URL.

Show the two-intake gain over the siamese at the selected source and loss
settings. The hydrant outlet and upstream flow at the stated residual pressure
are independent controls. Large pumper outlets split before the two hoses.
Both settings travel in the practice URL.

**Supply on the working lay.** Bomba › Abastecimiento switches between the
tank and a hydrant. The working discharge layout stays in place. Hydrant mode
shows intake and discharge together in the pump header. Existing pump controls
stay selected. A lay with an ideal source gets the generic CX at fixed reference
RPM on connection. Tank volume is retained and its clock pauses. The source
choice and settings participate in normal undo, storage and sharing.

With the sandbox hydrant connected, read four pressures in supply order:
hydrant outlet, pump intake, pressure added by the pump and discharge. Use
the solved discharge minus intake for the governor's actual contribution.
A stopped, isolated discharge shows zero boost and static intake. When an
operating point exceeds the available domain, leave its readings unknown
and identify the limiting boundary (zero gauge intake, hydrant flow-test
range, pump curve, or a discharge request below inlet pressure).

In Bomba › Abastecimiento, Piscina cebada preserves the discharge lay and
pump controls. Adjust lift and read signed intake, pump contribution and
discharge. Show the supported flow range when demand falls outside the table.

For the 6-inch pool suction, show a fixed-RPM comparison of the unassisted
lay and the intake pressure needed to maintain its attack flow with a
1½-inch jet feed. The scenario gauges show the unassisted operating point.
Entering an assisted intake gauge reading (measured or assumed) also shows
the conditional attack flow, total pump flow and discharge pressure.

### Guided scenarios and a realistic pump (owner, 2026-12-03)

**Why.** The owner found the built-in lays "all over the place, no context
nor feedback": a two-line Waterous case capped at 3200 shaft rpm could not
reach 200 psi, which a real CX does easily (M11-5's plate rates 1050 gpm at
200 psi at about 4100 shaft rpm, MODEL §3.8), and nothing said the cap was
staged. Its lesson lived in the line panel, keyed by preset id, so a reload
or a share link dropped it. The "Práctica NFA" button sat on every lay.

**Decisions.**

- **A realistic pump everywhere.** Every built-in lay uses the Waterous CX
  family curve, never the ideal source. "Límite de giro" therefore appears
  only when a lay really asks more than the pump gives.
- **The ceiling belongs to the pump (owner, 2026-12-03: "leave the ceiling
  fixed unless customizing the pump").** In pressure mode the governor runs
  up to the pump's own maximum, the curve snapshot's `maxRpm` (5000 shaft
  rpm, where the estimated zero-flow head meets the 350 psi rating, MODEL §3.8; M11-5's governor reaches about 5450). It is not an
  operator control: the pump detail states it as text and shows the shaft-rpm
  field only in RPM mode, where `speedRpm` is the fixed throttle. Switching
  modes never edits either value. Pressure mode stops at a zero request.
  Changing the ceiling means customizing the pump (its curve snapshot), which
  has no screen yet. No built-in lay lowers the ceiling to stage a
  limit; a drop in pressure or flow is shown where physics makes it.
- **One discharge practice.** "Waterous CX · límite", "Abre la segunda
  descarga" and the 4000 rpm variant are removed; their files become test
  fixtures. Práctica 3 runs at a **fixed throttle** (RPM mode, 3200 shaft rpm,
  about 1410 engine rpm, chosen to give about 140 psi on one line). Opening
  Descarga 2 lowers line 1 by about 4.5 gpm and the pump by about 4.5 psi:
  small, because a 1500 gpm pump's curve is flat at these flows. The guide then
  asks for Presión mode, where the governor holds 140 psi and line 1 does
  not change. Do not exaggerate the drop.
- **The guide lives in the document.** A document may carry `guide`: one
  purpose line, one to six steps, and an optional "what you should see".
  It survives reloads, autosave and share links (ARCHITECTURE §5.2,
  document version 3). Numbers in guide text are written as `{p:140}`,
  `{q:95}`, `{l:3}` (psi, US gpm, metres) and shown in the person's units.
  Code no longer keys lesson text by preset id.
- **One guide card.** (Its look and place were replaced 2026-12-23 by the strip in §6.) Desktop: above the drawing, below the toolbar.
  Phone: between the pump strip and the drawing. Closed, it is one line, the
  purpose, with "Pasos" (44 px) to open the steps and the expected
  result. "Ocultar" hides it for this sitting (view state); loading another
  lay shows it again. It sits above the practice summary when both exist.
  A lay without a guide shows no card and reserves no space.
- **NFA practice hidden (owner, 2026-12-03: "ux is awful for it, it needs
  to be hidden for now").** The area → reference-flow dialog, its auto-open on
  load, the "Práctica NFA · Falta X gpm" strip and the menu entry are hidden
  by one composition constant in the editor route (`NFA_PRACTICE`). Practices
  1–3 load as guided lays: guide card only; Práctica 3 keeps its discharge
  comparison without a reveal step. A document with an exercise still parses
  and opens; its NFA data is kept and ignored. The NFA file is a v3 test
  fixture. Before it returns it needs a redesign: a frame that fits only
  the NFA question (not every practice), no dialog over the lay on load,
  and rounded floor dimensions.
- **Feedback from the solver.** After the discharge baseline is captured
  and Descarga 2 is open, the comparison states the outcome in one sentence
  from the readings: the change in line 1 and pump pressure, and, by
  control mode, why (fixed throttle: the curve; pressure mode: the governor
  held it). Unavailable readings say so; no sentence without both readings.
- **A restored lay is named.** When the app reopens the last working lay,
  the header has its name, and a brief message says "Abrimos tu tendida anterior" and
  offers `Volver al ejemplo`.
- **One default.** The starting lay (30 m of 1½″, Turbojet 1720) is the
  default and its guide introduces reach and the pump. The duplicate
  "Línea básica" entry is removed.

**States.** No guide: no card. Guide present but the steps reference parts
the person removed: the card stays (it describes the original lay; "Ejemplo
inicial" and Reiniciar restore it). Hidden: nothing until another lay loads.
Invalid guide in a file or link: the document is invalid, like any other
field (the four outcomes stay distinct).

**Deferred.** The NFA practice's own structure (every practice currently wears the NFA
area/flow frame) is audited separately before any change.

### Predict first (owner, 2026-12-07)

**Why.** Practices 1 and 2 asked the same questions as the examples "Cambia
el diámetro" and "Gira el selector", so the person could only watch numbers
change. A practice now asks for a prediction before the steps; the two
look-alike examples leave the menu (their files stay as v3 test fixtures).

- **Data.** A guide may carry `predict`: one question, two to four choices,
  and the index of the right one (document version 4). Choices are ranges
  or outcomes the solve can decide, never trick wording. A test solves each
  practice before and after its change and checks the marked choice.
- **Flow.** (Its screens were replaced 2026-12-23 by the strip in §6.) Closed, the card's button reads "Predecir" instead of "Pasos".
  Open: the question and its choices (44 px buttons, one pressed). Picking a
  choice shows the steps; the person may change the pick until they press
  "Ver resultado", which shows "Acertaste" or "No era esa: <right choice>"
  and the expected result. The pick and the reveal are view state: loading
  a lay, Reiniciar or a reload start over. Selection on the drawing never
  answers.
- **States.** No `predict`: the card behaves as before. Hidden card: no
  prediction asked. A practice the person already changed before predicting
  still asks; the result names the solved numbers, so the pick is judged
  against the lay as loaded.

### Pump control: tape and presets (owner, 2026-12-09)

**Replaced 2026-12-23** by the scale in §6.

**Why.** The pump is the control a lay is set with, and it was a typed
number with ±1 psi: going from 50 to 150 psi took typing or 100 taps. The
"Mandos de bomba" bench compared turning a dial, pulling a lever and
sliding a tape. The tape won on a phone: 1 psi is 8 px of finger travel,
the finger never covers the number, and a vertical scroll over it changes
nothing. The owner chose it without a thumb test (2026-12-09).

- **Tape.** A horizontal scale slides under a fixed orange pointer; the
  value under the pointer is the request. Drag it sideways; a quick flick
  keeps it moving and slows to a stop (no momentum under reduced motion).
  Only sideways drags move it (`touch-action: pan-y`), so the page or sheet
  still scrolls through it. Units are the person's: psi (step 1, a label
  every 10), bar (step 0.1, a label every 1), or shaft rpm in fixed-throttle
  mode (step 50 over the curve's speed range, a label every 500). It is a
  slider for the keyboard: arrows step, Page Up/Down by ten steps.
  A slide is one undo step (the existing burst rule).
- **Presets.** One row of 44 px buttons for the coarse move: 50, 100, 150,
  200, 250 psi (4, 7, 10, 14, 17 bar; 3000 to 5000 rpm by 500). "Ideal"
  stays at the head of that row when the lay has one.
- **Typed field and ±1** stay, beside "Detener" (§1: type, step or drag).
  The ±10 stopgap is gone; the presets and the tape replace it.
- **Detener** keeps its place. Pressed, it reads "Volver a <value>" until
  the pump is changed another way: one tap restarts at the pressure it had.
  Undo still works as before. A lay loaded already stopped has nothing to
  return to: the button is disabled.
- **Where.** Desktop: the pump header, below the gauge and flow (tape,
  then presets, then field and Detener). Phone: the full pump sheet ("Ver
  bomba"); the strip keeps the field and ±1 so the drawing keeps its height.
- **States.** No pump curve (ideal source): the tape runs 0 to 400 psi.
  A stopped pump: the tape sits at 0 in pressure mode; in fixed-throttle
  mode it shows the curve's minimum speed and Detener reads "Volver a".

### Precision instrument shell & scoped telemetry (Act I.1, 2026-12-17)

**Why.** The pump header's dark bezel and sliding tape established an
instrument feel, while the surrounding header, canvas frame, inspector, and
phone sheet remained generic flat form chrome (`UX-08`). Meanwhile,
`UX-AUDIT.md` flagged two practical problems: multiple simultaneous `gpm`
numbers without explicit scope (pump total vs selected line/nozzle vs rating),
and phone users reading the closed bottom sheet's pressure bar as a static
label rather than an expandable panel containing **Partes** and formulas.

**Task & flow.** A firefighter or instructor opens a lay, reads the active
hydraulic state at a glance without hunting across tabs, edits equipment on
the canvas or in the operator deck, and traces every number back to what it
measures. Selection still never edits; undo/redo, cancel (Esc), empty/isolated,
blocked, and unavailable-solve states stay distinct.

- **Visual system (`app.css`).** Cool slate drafting backdrop, crisp framed
  surfaces with subtle hairline borders and elevation, a dedicated technical
  monospace stack (`--font-mono`) with `tabular-nums` for all numeric
  readouts/scales, cohesive dark pump-panel bezel tokens, and universal
  `:focus-visible` outlines. All transitions honour `prefers-reduced-motion`.
- **Command header.** One framed top instrument bar carrying the scenario title
  and **Cambiar escenario** (primary navigation), grouped Undo/Redo buttons,
  and compact `Opciones ▾`, `?`, and `⚙` controls.
- **Scoped telemetry strip (desktop, `TelemetryStrip.svelte`).** Sits directly
  above the canvas with up to four explicitly scoped cells:
  1. **Bomba · total** (or **Bomba** on a single line): total delivered flow
     and actual discharge pressure; tapping selects the pump.
  2. **Pitón** (or **Línea · <name>** on a branched lay): this nozzle's
     delivered flow and nozzle pressure (or explicit *Cerrado* / *Aislada* /
     *Sin caudal* state); tapping selects the nozzle.
  3. **Fricción · esta línea**: total hose friction loss on the edited path
     (and share of pump pressure when flowing); tapping selects the first hose.
  4. **Reacción** (or **Tanque** when finite tank tracking is active): nozzle
     reaction (`lbf` / `kgf`) or live tank remaining/endurance.
  When a solve is unavailable or the line is empty/isolated, cells show `—` and
  the explicit limiting state instead of fabricated zeros.
- **Phone (390 px).** Preserves canvas height: no extra bar above the drawing.
  The top dark pump strip scopes pump total (`Bomba total` on branched lays),
  while the closed bottom sheet grip adds an explicit **"Partes y detalles ▴"**
  affordance beside the compact pressure budget so touch users immediately see
  that the sheet opens.
- **Desktop keyboard stepping.** Pressing `[` or `]` (outside inputs/dialogs)
  steps selection across the edited line's parts (`pump` → hoses/couplings →
  `nozzle`), complementing `Esc` (deselect) and `Ctrl/Cmd+Z/Y`.

### X-Ray Physics (HGL), A/B Ghost Compare & Operating Cliffs (Act I.2, 2026-12-17)

**Why.** Numeric breakdowns explain friction, elevation, and pump limits only
after a user opens a table. Overlaying the **Hydraulic Grade Line (HGL)**,
a pinned **Ghost A** counterfactual, and **operating-cliff badges** directly on
the instrument workspace makes those laws immediately visible while operating.

**Task & flow.** A learner or instructor turns on **Rayos X (HGL)** to watch
the energy line slope across hoses and drop at fittings, or presses **Fijar A**
before changing one variable (diameter, length, elevation, nozzle ring, or a
second discharge) to see **A vs B** overlaid live on the drawing, delta bar,
and pump curve. Neither mode edits the scenario document, writes autosave, or
adds an undo entry (pure session/view state).

- **Hydraulic Grade Line (`XRayOverlay.svelte`, `src/model/selectors/xray.ts`).**
  Uses the active method's hydrostatic elevation factor (`psiPerMeterOfHeight`)
  to compute total piezometric head `H_i = z_i + P_i / k` at every coupling.
  Because fireground heads (~80–150 m) are taller than typical street lays, the
  vertical pressure-head band uses a bounded overhead scale explicitly labelled
  on-canvas (*"HGL · escala vertical de presión"*). Draws:
  1. Static pump-head horizontal reference line.
  2. Shaded amber friction/loss wedge between static pump head and the live HGL.
  3. Live HGL polyline with vertical pressure stems down to each coupling and a
     crimson collapse highlight when a coupling approaches or hits 0 psi.
  Toggled via **Rayos X** in the canvas toolbar (desktop) or **Vista** / toolbar
  (phone). Off by default so first-load drawings stay calm.
- **A/B Ghost Compare (`XRayOverlay.svelte` + `PumpCurvePanel.svelte`).** The bar was
  replaced 2026-12-23 by the strip and card tags in §6; `Fijar A` is `Guardar` in `Vista`.
  **Fijar A** pins a derived snapshot of the current lay in session state.
  While pinned:
  - A compact **CompareBar** shows signed deltas (`Δ caudal` + `%`, `Δ fricción`,
    `Δ pitón`, `Δ alcance`, `Δ reacción`) with **Actualizar A** and **Quitar A**.
  - The canvas draws **Ghost A's stream arc** (dashed violet + `A: <reach>`)
    and, when Rayos X is on, **Ghost A's HGL polyline** behind live B.
  - The **Curva y control** chart plots hollow Ghost Point A with a dashed
    connector to Live Point B.
  Switching presets or reloading clears the pin only when the user clicks
  **Quitar A** (letting instructors even compare two presets!).
- **Operating-Cliff Indicators (`operatingCliffs`).** The chips became the strip's limit
  line (§6).
  Surfaces active or approaching physical/model limits—governor RPM ceiling,
  hydrant zero-gauge intake margin, pool draft envelope, 350 gpm appliance
  step, high-point collapse margin, under-pumped rated nozzle, and low/empty
  tank—as clickable chips that select the relevant element without editing.
- **States.** Closed/isolated/unavailable solves render no fake HGL curve or
  fake numeric delta (`—` with explicit status). All animations/transitions
  honour `prefers-reduced-motion`; all controls meet 44 px touch targets.

### Interactive Pump Panel, Partial Gating & Automatic Nozzles (Act I.3, 2026-12-17)

**The panel's screen was replaced 2026-12-23** by `Panel de bomba` in §6.

**Why.** Real pump operation is managing a coupled manifold: setting master
pressure or throttle, watching intake pressure across tank/hydrant/pool
changeover, and **gating down** lower-pressure discharges while pumping a
high-pressure line. Previously, pump controls were split across four sidebar
tabs and valves were binary open/shut.

**Task & flow.** A pump operator switches the workspace view between
**Tendida** (the X-Ray elevation canvas) and **Panel de bomba** (a dedicated
dark-bezel apparatus pump panel), operates the master pump, switches water
supply in place, gates individual discharges from `0 %` to `100 %`, and jumps
straight to any line on the drawing. View mode is ephemeral view state; valve
openings (`opening` in `[0, 1]`) and automatic nozzle specs are persisted in
the scenario document and undoable via typed intents.

- **Workspace switch.** A compact two-way segmented toggle (`Tendida` |
  `Panel de bomba`) sits in the top command bar on both desktop (1024 px) and
  phone (390 px).
- **Panel de bomba (`OperatorDeck.svelte`).**
  1. **Master cluster:** Apparatus nameplate (with quick built-in profile apply
     for generic / M11-5), **compound intake gauge** (signed residual psi/bar
     on hydrant, vacuum inHg + psi on primed pool, 0 on tank), **master
     discharge gauge**, big monospace total flow, governor/RPM mode toggle,
     sliding pressure/RPM tape (`Tape.svelte`), presets, and Detener/Volver a.
  2. **Unified supply bay:** Inline 3-way switch (**Tanque** with level bar +
     play/pause teaching clock + refill | **Hidrante** | **Piscina cebada**).
  3. **Gated discharge bank:** One tactile card per discharge outlet showing
     outlet number/name/size, live **line discharge pressure** (downstream of
     the gate valve), live **line flowmeter**, `−ΔP válvula` drop badge when
     partially gated, a continuous `0–100 %` gate slider with quick stops
     (`Cerrada` / `50 %` / `100 %`), and a **Ver línea** button that switches
     back to **Tendida** focused on that discharge.
- **Automatic nozzles (`nozzle.automatic`).** Appear as their own group
  (*Automático · presión constante*) in the nozzle picker, showing their flow
  band (`Q_min–Q_max @ NP_set`), active regulating regime, and an explicit
  operating-cliff warning when regulating below 60 % of `Q_max` (the classic
  under-pumped automatic-nozzle illusion).
- **States.** Single-line lays without `discharges` show the master pump and
  supply controls plus a one-tap shortcut to apply a multi-discharge truck
  profile. Shut or empty discharges show isolated/open-end states clearly.

### Live Fireground Events, Black-Box Scrubbing & Fault-Diagnosis Drills (Act I.4, 2026-12-17)

**Why.** Real pump operation is dynamic: crews open and shut lines mid-attack,
hydrant residuals drop when a second engine connects, and diagnosing a bad stream
means reading instruments and correcting equipment—not picking a radio button.

**Task & flow.** From either **Tendida** or **Panel de bomba**, the operator can:
1. **Open "Simulacros y eventos" (`DrillsDrawer` / `LiveRunBar`):**
   - Start one of the built-in **"¿Qué está fallando?"** fault-diagnosis drills
     (starved automatic nozzle, half-closed discharge gate, governor RPM ceiling,
     out-of-envelope pool draft, high-point elevation collapse). A compact banner
     shows the crew's radio symptom, live pass/fail verification checklist, an
     optional **Pista** toggle, and a **Resuelto** confirmation with physical
     explanation once the operator actually fixes the hydraulics on the live lay
     or pump panel.
   - *Hidden since 2026-12-30 (`live-runs` in `availability.ts`), with the black box:* start
     a scripted **"Operar en vivo"** mission (e.g., second line opening
     mid-attack or hydrant residual dropping from a second engine), or run live
     recording on any lay and inject realistic manual crew events (shut/open
     nozzle, open extra discharge, hydrant drop).
2. **Black-box timeline scrubbing (`LiveRunBar`):**
   - While running, `Workspace` records immutable telemetry & scenario snapshots
     into an in-memory ring buffer (`SimulationRun`, never persisted to the
     document or undo history).
   - Pausing lets the operator drag the **Caja negra** scrubber backward across
     the run (with event markers on the track) to inspect exact gauges, X-Ray
     HGL, pump-curve trajectory, and tank level at any second, then tap
     **Volver a en vivo** to resume.
   - A mission's clock stops only when the user pauses it or leaves the page.
     Changing the water, refilling and undo stop the draining tank for a moment,
     never the mission; undo takes back the user's edits, never a crew's event.
- **States.** Scrubbing is strictly read-only (`Revisión · t = XX s` banner;
  edits automatically exit scrub mode or prompt return to live). Exiting a drill
  restores or keeps the lay cleanly without corrupting saved documents. All
  controls meet 44 px touch targets on 390 px and 1024 px viewports and honour
  `prefers-reduced-motion`.

### Station Hose Calibration, Target-Flow Planning & Standpipe Showcase (Act I.5, 2026-12-18)

- **Hose Flow-Test Calibrator (`HoseCalibrator.svelte`; its screen was replaced
  2026-12-25, §6 `Fricción C`):** Inside the hose
  section inspector, a collapsible calibrator takes a station's real flow-test
  readings (`P_bomba`, `P_pitón`, `Q`, `L`, `desnivel`), solves the hose's
  measured friction coefficient `C = FL / ((Q/100)² · (L_ft/100))`, reports its
  percentage delta against the generic table, and applies it via the typed
  `set-section-c` intent (`hoseSizeId: null`, keeping diameter/couplings).
- **Target-Flow Planner (`TargetFlowPlanner.svelte`):** On single-line lays, a
  collapsible side-panel card evaluates `P_bomba(Q_objetivo)` for any desired
  flow using the line's exact hose `C`, fittings, elevation, and nozzle law,
  flags pump-curve ceiling or working-pressure (>250 psi) warnings, and applies
  the planned pressure in one tap.
- **High-Rise Standpipe Outlet Preset (`columna-humeda.json`):** Guided 100 psi
  standpipe outlet showcase (45 m of 1¾″ + 15/16″ smooth bore @ 50 psi) built
  for side-by-side **Fijar A** + **Rayos X** comparisons against 75 psi and
  100 psi fog nozzles.

### Interactive Fireground Networks Lab: Relays, Siamese & Standpipes (Act II.2, 2026-12-18)

**Why.** Multi-pump relays, siamese parallel feeds, and dual-engine high-rise
standpipes cannot be represented as a single diverging tree.

**Task & flow.** A third top-level workspace view (**Redes**, beside **Tendida**
and **Panel de bomba**) opens `NetworksLab.svelte`, powered directly by the
pure-TS GGA solver (`src/hydraulics/gga.ts`) with three interactive fireground
labs:
1. **Relevo de bombas:** Source hydrant → Engine 1 (CX RPM) → long 4″/5″ LDH
   (single or parallel, with elevation) → Engine 2 (governor/RPM) → attack
   lines, with live relay-intake (< 20 psi) collapse warnings.
2. **Siamesa y líneas paralelas:** Pump → two independent hoses (any diameter/
   length, open/shut) → siamese appliance (ideal / Humat straight / Humat
   clapper) → master stream monitor, visualizing exact asymmetric flow split.
3. **Columna húmeda · FDC en edificio:** Dual Waterous CX engines → FDC →
   Hazen–Williams steel riser (floors 2–25) → optional floor PRV (`100–175 psi`)
   → fire-floor attack lines, showing symmetric engine sharing, automatic
   check-valve closure when one engine is under-throttled, and PRV regulation.
4. **Golpe de ariete (`WaterHammerLab.svelte`, Act II.3):** Dedicated 1D Method
   of Characteristics transient teaching lab inside **Redes**. Compares rapid
   slam-shut (`0.2 s < 2L/a`) vs controlled closure (`3.0 s >> 2L/a`) with an
   animated travelling pressure-wave profile $P(x, t)$, a nozzle oscilloscope
   trace $P_{\text{pitón}}(t)$, interactive time scrubber + Play/Pause, and
   Joukowsky surge ceiling ($\Delta P = \rho a \Delta v$).
- **States.** Live SVG schematic updates every node gauge, link flow arrow,
  pump status badge, and active alert without mutating the saved v4 lay
  document. Responsive at 390 px and 1024 px with 44 px targets.

### 2D profile visual overhaul (2026-12-18)

**Why.** The `4d41b36` polish pass left the main `Tendida` profile reading as
a sketch beside the new instrument shell: a spring-coil ground slack, a
cream-and-tan "ESQUEMA" truck clashing with the slate drafting backdrop and
the dark pump deck, faint dashed floor lines whose labels hid behind the
truck, a blunt straight-cut spray cone next to a bending reach arc, and label
collisions on branched lays (reach vs gauge flow readings). At 1024×768 the
wrapped two-row toolbar also squeezed the drawing until the Piezas column
clipped past "Neblina".

**Decisions** (drawing only: no hydraulic number, document field, law or
persistence changes):

- **Ground slack drapes, never bounces** (`world.ts` `buildContour`). The
  high-amplitude `sin²` arches are replaced by a low serpentine whose profile
  is capped at 0.9 m above the pavement: one fold per ~6 m of chord, more
  folds only as the remaining slack demands them, the folds' arc standing for
  the slack they show (`c + (π·A·N)²/c ≈ c + slack`). Slack stays visible and
  the hose's panel says "holgura" (its caption did until 2026-12-22, §2);
  extreme slack reads as closely folded hose, not a cartoon coil.
- **Tubular hose** (`CanvasHose.svelte`). A flat stroke gains a soft contact
  shadow, a shaded underside and an off-centre specular, keeping the crisp
  dark rim and the phase-locked water streaks.
- **Metal bevels on hardware** (`WyeDrawing.svelte`, Canvas fittings). Flat
  two-tone bevels (no gradients): milled top edges on adapters, coupling
  highlights, a brass inlet collar and ring accents on the wye, and a
  quarter-turn lever with a fixed dark bar + light stripe legible on both
  themes.
- **Modern technical apparatus** (`RearTruck.svelte`). Redrawn as a crisp
  side-elevation fire engine in the instrument shell's materials: continuous
  steel chassis, sloped cab windshield and LED lightbar, recessed canvas-tan
  hose bed with aluminum rail, brushed-aluminum roll-up compartment shutters,
  NFPA reflective stripe, lugged alloy wheels, diamond-plate rear step, and a
  flush dark-bezel discharge manifold panel matching `Panel de bomba` at the
  exact `rearOutletY` contract, connected to node 0 with smooth curved leaders.
  **Supersedes the 2026-11-22 truck artwork note and the 2026-11-13 "ESQUEMA"
  plate**: leaders remain schematic indicators, not hose length or port
  elevation.
- **Architectural elevation cues** (Canvas). Floor lines are solid over a thin
  slab band; the ground gains a curb face and a diagonal subsurface hatch
  strip. Compact mono elevation pills (`P2 · 3 m`, `P3 · 6 m`, …) pin cleanly
  to the visible right edge above `Piso 1 · 0 m`, forming one unified vertical
  ruler that never obscures the apparatus. The top horizontal ruler gains
  unlabelled minor ticks.
- **Lock pills, not emoji** (Canvas hose captions). The 🔓/🔒 emoji prefix
  becomes a snug inline SVG lock pill beside mono hose captions (open shackle
  in accent = free, closed = fixed length); the toolbar button reads "Largo
  libre / Largo fijo".
- **Precision gauges & curved stream** (`Gauge.svelte`, `NozzleDrawing.svelte`).
  Canvas gauges share `Panel de bomba`'s double bezel, major + minor ticks,
  red 200–300 psi overpressure arc, tapered needle, and crisp instrument face
  (clean light surface on light mode, dark bezel on dark mode). The near-tip
  plume follows the jet arc's own curved cubic with a feathered mist gradient
  (solid for smooth bores). Single-line reach pills (`Alcance ≈ 44.1 m`) ride
  above the falling shoulder clear of the nozzle and gauges; branched lays use
  compact colour-dotted pills (`● ≈ 44.8 m`), placing the upper stream's pill
  above its arc and the lower stream's pill tucked inside its own arch so
  neither crosses a stream or gauge on 390 px or 1024 px. *(Since 2026-12-22
  the canvas places them together: §2, "Labels stay with what they name".)*
- **X-Ray band note** (`XRayOverlay.svelte`). The static pump head and
  pump→nozzle −ΔP loss form one compact single-line pill (`HGL · 132 psi ·
  −23.2 psi`) pinned inside the visible sky clear of gauges and floor badges.
  The friction wedge carries a subtle diagonal hatch; pressure stems are solid.
- **Instrument-row toolbar and compact Piezas** (Canvas, `PieceStrip.svelte`).
  At ≥1024 px the canvas toolbar stays one 43 px instrument row with zero
  horizontal clipping (`Ángulo` slider flexes; test-angle hint moves to its
  tooltip; zoom badge shows percentage only; missing-adapter notice may wrap).
  The desktop Piezas column is a compact two-column grid (118 px, 44 px
  targets) so all seven pieces stay visible at 1024×768.

**Verification.** Visually inspected in Chromium Playwright screenshots at
1024×768 (light & dark: `Línea básica`, `Ataque al 3.º piso + Rayos X` fitted
and whole-lay, `Bifurcada` ± `Rayos X`) and 390×844 mobile (light & dark),
confirming 43 px single-row desktop toolbar with zero overflow/clipping, all 7
Piezas visible, zero label/gauge/arc overlaps, and zero horizontal overflow on
mobile. `pnpm test` (198/198), `pnpm typecheck` (0/0), and `pnpm build` pass.

### Canvas-first Dark CAD `Perfil` stage & elevation scale (2026-12-19)

*(On `Tendida`, replaced by the street of §5 and §6 once it is built.)*

**Why.** Even after the 2026-12-18 visual cleanup, `Perfil · elevación` still
felt cramped (~215 px tall at 1024×768 behind stacked chrome), visually
disconnected from the dark CAD/instrument language of `Panel de bomba`,
`Planta 2D`, and `Corte 3D`, showed an awkward cut-off floor grid over blank
sky, and compressed multi-floor climbs to ~30 px at whole-lay 1:1 zoom while
the constant-size truck towered over them.

**Decisions** (presentation only; zero hydraulic, schema, or persistence changes):

- **Unified Dark CAD stage** (`Canvas.svelte`, `PieceStrip.svelte`). `Perfil`
  now renders on the same deep navy drafting stage (`#0f1722`) and dark street
  plane (`#162130`) as `Panel de bomba`, `Planta 2D`, and `Corte 3D` across
  both light and dark OS themes, with dark-bezel canvas gauges (`Gauge dark`)
  grounded to their couplings by thin vertical leader stems.
- **Full-bleed infinite blueprint grid & building cutaway** (`Canvas.svelte`).
  The minor (1 m) and major (5 m / floor-interval) engineering grid and floor
  guides fill 100 % of the viewable viewport instead of stopping at
  `hoseBounds.maxY`. Elevated lays draw a subtle architectural building cutaway
  (`EDIFICIO · N PISOS`, structural floor slabs, window bays, roof parapet)
  behind the climbing sections while keeping the street open around the engine.
- **Proportional truck scale & labelled `V×2` vertical scale** (`world.ts`,
  `camera.svelte.ts`, `Canvas.svelte`, `XRayOverlay.svelte`). The fire engine
  scales gently down below 55 % zoom (`truckK`) so 100 m overviews stay
  proportional. An optional, explicitly labelled **`V×2`** toolbar toggle
  (mobile: `Vista → Escala vertical ×2`) doubles vertical elevation display
  scale (`vScale = 2`, default `1:1`) for multi-floor clarity without changing
  any hydraulic calculation or stored geometry.
- **Reclaimed canvas viewport (+64 % height at 1024×768)** (`TelemetryStrip`,
  `GuideCard`, `+page.svelte`, `Canvas.svelte`, `PieceStrip.svelte`). Compact
  40 px desktop telemetry cells with concise non-truncating sub-labels, a
  single-line collapsed desktop guide card, slimmer desktop projection tabs, a
  24 px integrated dark distance ruler, a unified dark-bezel desktop canvas
  toolbar (43 px, zero overflow even with `V×2` active), a 72 px single-column
  dark `Piezas` rail (all 7 pieces visible with 44 px targets, zero scroll),
  and a compact single-row editable `Línea` name field in the right panel so
  `Partes` surfaces above the fold.
- **Refined hose proportions** (`world.ts`, `Canvas.svelte`). Default visual
  hose thickness tightens from 11× to ~7× (`PX_PER_INCH = 2.5`, 0.75 px rim)
  and ground-slack drape caps at 0.55 m above pavement, keeping diameter ratios
  and water streaks legible without bulky tubes.

### Pump Panel 2A, Field Manual 2B & Theme System (2026-12-20)

**The panel's screen was replaced 2026-12-23** by `Panel de bomba` in §6.

- **Pump Panel water-flow order & inline help** (`OperatorDeck.svelte`). The
  master cluster reads left-to-right in physical water-flow order
  (**1 · Abastecimiento → 2 · Admisión → 3 · Descarga maestra**) above
  **Descargas y compuertas**, headed by a 1-line sequence strip. Source and
  curve transitions (`Tanque ↔ Hidrante/Piscina`, `Bomba ideal ↔ Waterous CX`)
  surface an explicit inline notice, disabled apparatus reasons render as
  visible muted text rather than hover-only tooltips, and 44 px tap-friendly
  `?` buttons open inline contextual cards (one open at a time) for
  `Bomba ideal vs. Waterous CX`, `Admisión compuesta`, `Gobernador vs. RPM`,
  `Cebado y piscina`, and `Siamesa / Red`.
- **In-app Field Manual & Glossary** (`FieldManualDialog.svelte`; replaced
  2026-12-24 by the `Manual` page in §6). Opened from
  `? Ayuda → Manual de uso y glosario` or via contextual `? Manual` buttons in
  `Panel de bomba`, `Planta 2D / Corte 3D`, `Redes`, and `Fuego`. Provides
  tabbed module guides, instant accent-insensitive search with empty state, and
  a glossary contrasting hose `C` vs. Hazen–Williams `C`, `η`, `HRR`, `zᵢ`,
  `PRV`, `FDC`, `VAC/inHg`, and `Modelo base` vs. `CGBVP 2019`.
- **Theme preference & dark semantic tokens** (`src/state/storage.ts` key
  `view.theme`, `src/state/prefs.svelte.ts`, `app.css`, `app.html`,
  `Settings.svelte`). Users can choose **Auto / Claro / Oscuro** under
  `Ajustes → Vista` (applied via `document.documentElement.dataset.theme` and
  matched on splash pre-paint). Dark mode defines full semantic overrides for
  `--friction`, `--elevation`, `--fitting`, `--equipment-edge`,
  `--equipment-rubber`, and `--equipment-seam`, and drops unloaded `Inter` /
  `JetBrains Mono` names from the font stack.
- **Saved-library row quarantine** (`src/model/library.ts`, `SavedLays.svelte`,
  `ScenarioPicker.svelte`, `AcademyDialog.svelte`). Persisted rows are parsed
  individually so one unreadable or future-version row never hides valid lays;
  quarantined raw entries are preserved on write until explicitly discarded and
  can be downloaded as JSON backup.

### True 1:1 Physical Scale Default & Audit Taste Decisions (2026-12-20)

- **1:1 physical canvas default + opt-in navigation scaling** (`Canvas.svelte`,
  `prefs.svelte.ts`, `Settings.svelte`). Rather than preemptively enlarging
  equipment proportions, `Perfil` now starts at true **1:1 physical scale in
  metres** (`view.hose-scale` defaults to `true`): the fire apparatus draws at
  constant world scale (~3.1 m tall, fitting below Floor 2), nozzles draw at
  compact physical scale (with a small screen-size marker dot when zoomed far
  out, and full 44 px screen hit targets), and hoses draw at true physical
  diameter with a thin diameter-ordered minimum screen hairline so lines never
  disappear at 100 m overview. An explicit **`Nav`** toolbar toggle (mobile:
  `Vista → Escala de navegación`; `Ajustes → Escala real 1:1`) switches on
  opt-in ease-of-navigation enlargement alongside `V×2`.
  **Wyes follow the nozzles' scale** (2026-12-22; owner: one "looked huge when
  zoomed out"). Left at a fixed screen size, a wye drew 15 m long on a phone,
  three times the truck. It never draws under 40 % of its screen size, so it
  still reads as a wye. Under 70 % its valve handles stop taking taps: a tap
  selects the wye, and its panel works the valves.
- **Gauge > 300 psi overpressure state** (`Gauge.svelte`). Preserves the
  authentic 0–300 psi dial face for normal readability, pins the needle at 300,
  and marks readings above 300 psi with warn-red bezel/pill styling, `▲`
  prefix, and `+300` (or `+21` in bar) over-scale label.
- **FireLab effective cooling primary KPI** (`FireLab.svelte`). Displays
  `effectiveWaterCoolingKw` (matching the ODE subtraction) as the primary KPI
  and curve, showing nominal full-vaporization capacity (`Nominal X,XX MW ·
  < 105 °C`) underneath whenever the compartment is below the boiling
  transition.
- **Drill undo isolation & touch tap slop** (`workspace.svelte.ts`,
  `gestures.svelte.ts`). Edits inside a drill remain undoable in an isolated
  drill history stack, and exiting a drill restores the pre-drill undo/redo
  stacks alongside the pre-drill document. Touch pointer slop is `12 px`
  (`TOUCH_TAP_PX`) while mouse stays `6 px`, keeping single-tap empty deselect
  instant.

### Unified Simulation Views & Scenario-Scoped Labs (2026-12-21)

- **Three coupled views of ONE simulation** (`+page.svelte`,
  `src/state/session.svelte.ts`). The top bar drops the disconnected `Redes`
  tab and renders three live-coupled lenses of the active single-truck lay:
  **`Tendida`** (pure 1:1 `Perfil` elevation canvas — the `Perfil | Planta 2D |
  Corte 3D` strip moves out of `Tendida`), **`Panel de bomba`** (operator deck
  on the same truck), and **`Escena y Fuego`** (unified **`Planta 2D`** ·
  **`Corte 3D`** · **`Curvas de fuego`** sub-tabs sharing one ephemeral
  fireground building/vent/waypoint/thermodynamics state in
  `src/state/session.svelte.ts` so openings, room dimensions, route, and
  scrubber position stay synced across switches without adding browser keys).
  `Curvas de fuego` includes a compact live lay strip (`Bomba −10 / +10`, quick
  hose `1½″ / 1¾″ / 2½″`) so the user can adjust hydraulics without leaving the
  fire curves.
- **Golpe de ariete as an active-line overlay** (`WaterHammerDialog.svelte`,
  `WaterHammerLab.svelte`, `Inspector.svelte`, `OperatorDeck.svelte`,
  `+page.svelte`). Water hammer is no longer buried inside `Redes` with a
  hardcoded 60 m line, nor distorted onto the 1:1 elevation canvas. It launches
  as a focused 1D MOC oscilloscope `<dialog>` directly from the active line
  (right-hand `Tendida` card, nozzle Inspector, or `Panel de bomba`),
  pre-seeded with the active line's hose diameter, total length, `C`, pump
  pressure, and nozzle rating, with an explicit equivalent-line note on
  multi-diameter or branched lays and a collapsible override panel.
- **Multi-truck networks & PLT-11 inside `Cambiar escenario → Redes y torre`**
  (`ScenarioPicker.svelte`, `NetworksLab.svelte`, `+page.svelte`). Relevo de
  bombas, Siamesa / líneas paralelas, Columna húmeda · FDC, and PLT-11 ·
  Plataforma aérea are selected as explicit scenarios under `Redes y torre`.
  While one is active, the header truthfully displays its scenario name (never
  claiming the single-truck lay is active), hides the single-truck-only tabs
  (`Tendida`, `Panel de bomba`, `Escena y Fuego`), and offers a one-tap
  **`← Volver a mi tendida`** escape hatch while preserving the user's lay.
- **Availability principle (owner, 2026-12-21; superseded 2026-12-24 by §6 "Two screens
  for now", which hides `Escena y Fuego`, `Golpe de ariete` and `Redes y torre`).** Start from physical honesty
  with opt-in aids (1:1 scale → `Nav` / `V×2`), and scope views to what is
  physically valid for the active scenario: hide single-truck views on
  multi-truck/aerial scenarios, while keeping always-valid active-lay tools
  (`Escena y Fuego`, `Golpe de ariete`) one tap away without setup gates.

#### Tracked seamlessness & cohesion backlog (2026-12-21, regrouped 2026-12-22)

A walk of the built app at 390 and 1024 px (2026-12-22) regrouped the backlog
by root cause. Order is by user impact: information that is wrong comes before
anything cosmetic.

**A. Wrong or contradictory information** *(fixed 2026-12-22 unless noted)*

- **One NFA base for every view.** `Planta 2D` and `Curvas de fuego` showed
  different NFA figures for the same line (whole floor vs. fire room). Both now
  read the area from `fireFloor()` in `src/model/spatial.ts`: the fire room's
  whole floor, as `MODEL.md` `extinguish.fire-flow` defines it. The hatched
  involved area in `Planta 2D` is drawn as that share of the floor. No view
  computes its own NFA area.
- **`Planta 2D` never suggests lowering the lay.** When the route climbs above
  the lay, raising the lay is the primary action. When the lay is already
  higher than the plan, the banner says the plan does not change the lay and
  offers lowering it as a secondary action only.
- **A notice never outlives the lay it names.** Loading another lay or a
  special scenario clears the "Abrimos tu tendida anterior" message.
- **Water-hammer warning** no longer says a closure is "faster than" a critical
  time that prints as the same value.
- *Settled (owner, 2026-12-22):* `Detener` leaves `Tendida` and lives in
  `Panel de bomba` (§6).

**B. `Planta 2D` markers sized in metres, not pixels.** The SVG `viewBox` is in
metres, so door/window badges, waypoint hit areas and labels shrink with the
drawing: badges are 11 px and hit areas 27 px at 390 px, and room labels
collide with each other and the hose at both widths. Size markers, hit areas
and labels in screen pixels (44 px targets), and place room labels clear of the
route. On tablets and larger only: placing a route is outside the phone scope
(`ROADMAP.md` §1, 2026-12-22).

**C. Camera and 1:1 scale: a cue, not a reversal.** Opening readable at the
truck (owner, 2026-10-16) and the 1:1 default (owner, 2026-12-21) stand. The
gaps: nothing says the lay continues off-screen (an elevated preset opens with
the nozzle clipped or hidden; since branched lays open closer, 2026-12-22,
`G-Force` on a phone starts with its second nozzle just past the right edge),
floor pills are drawn on ground-level lays up to
floors no lay reaches, and `Nav` does not say it is the legibility aid.
*Needs an owner decision before work.*

**D. One thing in two places** *(absorbs the former `Tendida` density item)*

*Closed for `Tendida` by the drawer (2026-12-23, §6): the floating bar, the repeated
readings, the `Línea` field and the stacked chrome are gone. Still open:*

- `Panel de bomba` offers the apparatus choice at the top and again under
  `Descargas y compuertas`.

**E. The three phone jobs** *(rescoped 2026-12-22, `ROADMAP.md` §1 "Phone
scope")*. Opening a shared lay and changing its pressure, a hose, a nozzle or a
valve work at 390 px. The drills' texts and mission clock were fixed on
2026-12-24. Still to do: on a phone, bring a drill's result and the control that
changes it onto the same screen. Dropped from the phone list:
`Relevo de bombas` (four full-width KPI cards, clipped diagram) and the other
network, tower, water hammer and fire views.

**F. Vocabulary and discoverability.** Engineer's vocabulary in `Curvas de fuego`
(`flow path`, `η`, `HRR`, `zᵢ` unframed). The toolbar labels and the tour were
redone with the drawer (2026-12-23).

**G. Carried over unchanged**

- **`FireLab` presets vs. the drawn plan.** Fire presets change compartment
  dimensions without matching `SpatialPlanLab`'s walls; bind them to real plans
  or distinguish *Acoplado al plano* from *Cuarto teórico libre*. Pick the
  building from the lay's elevation when an elevated preset loads.
- **Unified surface theming.** Light cards in `Tendida` / `Planta 2D` vs.
  always-dark `Panel de bomba`, `Curvas de fuego`, `Golpe de ariete`, `Redes`;
  move every view onto one surface language obeying `Auto / Claro / Oscuro`.
  Cosmetic, so last.
- **Retire or absorb `/hidrante` and `/piscina`** into guided `Panel de bomba`
  scenarios.
- **Persist `Escena y Fuego` in `AppDocument` v5** (schema sign-off): share
  links and `Mis líneas` save only the hydraulic lay, not the building, vents,
  route or `η`.

## 11. The street in 3D

*Built 2026-12-24. The owner tried it on a phone and approved merging it beside the 2D view
(2026-12-25).*

**What it is.** A second drawing of `Tendida`: the same lay, results, drawer, cards, signs
and selection, seen from a corner of the same Lima street. It computes nothing. The side
view stays the place to compare lengths and heights 1:1.

**The rule: the side view is the 3D street unrolled.** Runs, heights and hose lengths are
the document's and mean the same in both. 3D adds only the way each hose goes on the
ground (`headingDeg`, ARCHITECTURE.md D9).

**The person's task.** See where the lines of a lay go, which building each climbs, how
far apart the crews are and which way their streams point; then place a hose to the side,
which the side view cannot show.

| Step | What they see |
|---|---|
| 1. The app opens in `Tendida`, as always | `3D` in the header, between `Tendida` and `Panel de bomba` |
| 2. Tap `3D` | The street they had, seen from its corner, with the whole lay in view and the same part open |
| 3. Drag | The street turns; the signs stay on their couplings, upright and readable |
| 4. Tap a hose, coupling, nozzle or the pump | The same part opens in the drawer |
| 5. Drag the open part's grip | It moves over the ground: distance and direction. The arrow beside it changes the height |
| 6. Tap `Tendida` | The same lay from the side, with the same part open |

It is a tab in the header and not a pair of buttons on the street, because nothing floats
over the drawing (§6). A tab also says which of the three they are on.

**Where things go when nobody has said** (`lib/geometry/lay3d.ts`):

- The truck stands by the kerb on its right. A line on the ground runs along the street, so
  from the front it is the side view. Each further line on the ground takes the next lane
  towards the middle of the road.
- A line that climbs goes to the houses on the truck's right, up the front wall and onto the
  roof its crew works from. The roof is at the height the document says, to the centimetre.
  A line too short to reach the houses brings its house forward.
- Two crews at one height share a roof, the shorter line in front. A higher roof stands
  behind a lower one, so no crew is hidden.
- Below the street, the crew stands in an open pit, well back from its edge so it is seen.
- A hose that someone turned keeps its direction, and the automatic ones after it go on the
  same way. `Automática` in the drawer gives the choice back.
- Hose that is left over lies in folds on the ground, at its real length. The folds use the
  room there is beside it, so they cross no house and no other hose.
- A house in the way of the lay is not drawn there: its lot is empty, as in 2D.

**The camera.**

| Gesture | Mouse | Touch |
|---|---|---|
| Turn and tilt | drag | one finger |
| Move along the street | right button, or Shift and drag | two fingers |
| Closer, further | wheel (at the pointer) | pinch |
| Whole lay | `Ver todo`, double click on the street, `0` | `Ver todo`, double tap |
| Open a part | click | tap |
| Move a part | drag its dot; it opens | open it, then drag its grip |
| More actions | right click on the part | hold 0.5 s |

A mouse shows what it is on, so it takes any dot at once. A finger covers what it touches:
one that starts on a closed part turns the view, so nothing is edited by accident. Two
fingers always zoom, wherever they land.

`Tab` goes over the pump, couplings, nozzles and hoses, and Enter opens one. On the open
part ← → change its distance, ↑ ↓ its height, and Shift with ← → its direction. On the
street itself the arrows turn it and `+` and `−` zoom.

`Vista` has four places to look from, under `Mirar desde`: `La esquina`, `El frente` (the
side view's own place), `Arriba` and `El pitón`. The camera moves only when the person
moves it, asks for a place, or opens another lay. With reduced motion it changes at once.

**What is drawn.**

- **The street of the side view:** the same houses at the same metres, the same colours, day
  and night. The rows between the camera and the road are cut just over the ground, like a
  model: walls, rooms and doors, fainter the further they are from the road. The street is
  always in view.
- **The road is the ruler:** a mark every 5 m and a number every 10 m from the pump, in the
  person's units, readable from the side they look from.
- **Hoses** at their real width, and never thinner than on a phone's side view. Each has the
  thin outline of §5, and the open one the dark edge. Water moves in them at its real speed.
- **The stream** is the one of MODEL.md §3.14, turned to where the nozzle points.
- **Signs, marks, warnings and lit spots** are the side view's own, over the picture and
  always upright. While the view turns, each sign goes with its coupling; when it stops they
  make room for each other. Reach is written on its stream, and left out when no place is free.
- **What a house hides** of the lay shows through it, faint. The street hides nothing for good.
- Truck and crew at real size. From far away couplings, wyes and nozzles grow with the hose
  they are on, the nozzles up to 2.3 times, so they can be seen and tapped.

**In the drawer** a coupling, nozzle or bifurco gains `Dirección` under `Distancia`, only in
3D: ‹, the angle, ›, with the side under the name (`recto`, `a la derecha`, `a la izquierda`),
and `Automática` once it was changed. Steps of 5°. So nobody has to drag. `Vista` drops what
has no meaning in 3D (`Rayos X`, `Altura al doble`, `Equipo grande`).

**Primary and secondary.** Primary: the lay, its signs and the open part. Secondary: turning
the view and the four places. The city is background, never information.

**States.**

| State | What happens |
|---|---|
| Loading | The street's sky with `Abriendo la vista 3D…`; the drawer keeps working |
| No hoses | The truck with no hoses is the same screen in both, with its buttons to start |
| Blocked move (`Largo fijo` reached) | The hose stops at its length and the held sign says `Límite de manguera`, as in 2D |
| Cancel | Esc puts a dragged part back, disarms a piece, then closes the open part, in that order |
| Undo | One drag is one step. Turning the view is not an edit |
| The browser cannot draw 3D | `Este navegador no puede dibujar la vista 3D.` with `Volver a Tendida` |
| The graphics card is lost | It comes back by itself; after 5 s without it, `La vista 3D se detuvo.` with `Reintentar` and `Volver a Tendida` |
| The 3D part did not download | `No se pudo abrir la vista 3D.` with `Reintentar` and `Volver a Tendida` |
| Reduced motion | The water does not move (a fog keeps its drops, still), and the view changes place at once |

**Phone (390 px).** The street is taller than the side view's, and it opens looking more
along the road, from behind the truck, where a long lay fits a narrow picture. The followed
line's reach is in the corner, as in 2D. The drawer scrolls under it. **Computer (1024 px and
more):** from the corner, with the drawer on the right. A landscape phone too.

### The building (`Corte 3D`)

*Still hidden with the rest of `Escena y Fuego` (§6, "Two screens for now").* `Corte 3D` is
the sample building of `Planta 2D` in space. It uses the street's renderer, truck, crew,
hose, water, camera and gestures, so there is one 3D drawing to look after, and what is
learned in one view works in the other. It works out nothing: the route, what it crosses,
where the stream ends, the smoke and the fire come from `Planta 2D` and the fire room.

- **You see in.** Walls between the eye and the rooms are cut at 1 m, and which ones they
  are changes as the building turns. `Muros cortados` leaves them whole. The rest of the
  block is cut lower and fainter, and is empty where the building stands.
- **The hose goes the way it can:** in at the door, round each corner, up the stairs, on
  their steps. What a wall hides of it shows through, faint.
- **`P` and `V`** are the doors and windows, round because they change something and filled
  when shut. A tap opens or shuts one, the same as on the plan. `Tab` and Enter do it too.
- **What is wrong is said where it is,** in amber: `Puerta cerrada`, `Cruza un muro`,
  `Cruza una ventana`, or `Faltan 3.9 m` over a dashed line where the hose does not reach.
  With any of them no water flows, because no hose gets there that way.
- **Smoke** fills the fire room from the height the model gives up to the ceiling, redder
  as it gets hotter. Its sign says both numbers, and `Humo` takes it away. Flames are as
  tall as the fire is strong; under 20 kW there are none.
- **Places:** `La esquina`, `El frente`, `El fuego` and `Arriba`, then `+` and `−`.
- **States** are the street's: no 3D in this browser, a lost graphics card (`Reintentar`)
  and reduced motion. The way out is `Volver a Planta 2D`.

## 12. The operator's panel (`Operar`, `/operador`, owner 2026-12-30)

ROADMAP §10e item 12. The owner's brief: "create the pump with whatever you consider
standard or vanilla pump controls". `Panel de bomba` is to understand; this one is to
learn to operate. Its physics and what it leaves out are in `MODEL.md` §3.8.

**The task.** You are at the panel of a truck that has just arrived: engine at idle, pump
out of gear, every valve shut. Give each crew the pressure it needs, and keep the water
coming. **Starting point:** the `Operar` tab, or the page itself, which is public
and in the sitemap. With a lay already open it starts as that lay is, working; `Dejar la
bomba en reposo` takes it back to a truck that has just arrived. **Steps:** put the pump in gear, open the tank, open an outlet, raise
the engine, set the governor, listen to the crew.

**It shows only what a real panel shows.** No nozzle pressure, friction, flow or `Ideal`.
The tank is a column of four lights. The operator works the pressure out, and the crews
answer by radio: `Me llega flojo`, `Buen chorro`, `Muy fuerte`. `Ver los números` is the way
to check: each line's pressure at the nozzle and what it asks for. It is shut at the start
of each practice.

**The controls, and why these.** The ones nearly every midship pumper has:

| Control | Does |
|---|---|
| `Bomba` | puts the pump in gear; only at idle, as the interlock wants |
| `Tanque a bomba` | opens the tank to the pump |
| `Entrada` | opens the intake, where the crew has connected the hydrant or the suction |
| `Cebador` | held, pulls the vacuum of a draft |
| `Llenar tanque` | sends water from the pump back to the tank: to fill it, or to recirculate |
| Governor | `RPM` or `Presión`, −, +, and `Ralentí` |
| One lever and gauge per outlet | as in `Panel de bomba` |

A master intake gauge (vacuum left of zero) and a master discharge gauge are above them.
Nothing on it is a decoration: a control the simulator has no law for is not drawn.

**One simulation, several windows** (owner, 2026-12-30: "it must be a seamless transition
from either control; each screen should be just a way to interface with the underlying
simulation"). `Tendida`, `3D`, `Panel de bomba` and `Operar` are tabs over the same lay and
the same truck. Changing tab copies, resets and reloads nothing, and every number is the
same on all of them.

- **What the lay already has a word for** is edited in the lay from any window, with undo:
  outlet valves, nozzles, governor pressure or speed, and the water connected.
- **What only the truck has** is not saved and has no undo: pump shift, tank-to-pump and
  intake valves, primer, tank fill, an engine at idle, and the valve of a lay with a single
  hose. A lay opens working: in gear, with its own water open.
- **The other windows say it at the top** when one of those keeps the lay from flowing as it
  is set (`La bomba está desacoplada. Acoplar`), with one tap to have it so.
- **Water changed on another screen** comes in by its own open way. A valve the operator
  left shut stays shut.
- **Time** runs by itself in `Operar`, because a truck does not wait. It stops on the other
  tabs, whose tank has its own clock, and goes on from the same gallon.
- **A lay with no pump** says so there and offers to give it one.
- **At its own address** (`/operador`, `/en/pump-panel`) it opens the lay left here last
  time, or the standard truck at rest, and the way to the other windows is in its header.

**Practices** (`src/model/evolutions.ts`). Five, each with steps that check themselves and
the time it took. What a crew would complain about is counted, never punished: left
without water, nozzle too strong, stream lost, pump turning without moving water. A practice
brings its own truck and puts the open lay aside, as a drill does: leaving gives it back as
it was. The other tabs show the practice's lay meanwhile, to check the numbers.

**States.** *Blocked action:* the control does not move and one line says why (`Primero
acopla la bomba`). *No water, supply short, off the curve:* the same line in amber, and a
dash on a gauge with no number. *Done:* time and complaints, `Repetir` and `Siguiente`.
*Page hidden:* the clock stops.

**Phone (390 px).** The two master gauges, the tank's lights and the line that says what to
do stay at the top; the controls scroll under them, in the order they are used. **Computer
(1024 px):** the whole panel in one screen, with the practice at the right.

**English.** `/en/pump-panel` is the same screen with its words in English
(`src/lib/operator-text.ts`). The rest of the app is in Spanish only.

## 13. The calculator and the pages that explain (2026-12-30)

**Task.** Someone arrives from a search with one question: what pressure, how much friction,
how hard it pushes, how long the water lasts. They get the answer on the page, then
something to do with it. **Steps:** read or pick, see the sum, open that same line in the
simulator or go to the panel.

- **They are read as built HTML** (`ssr = true`), with the street's lettering and controls and
  nothing that needs the workspace. One column of 760 px, phone and computer alike.
- **No number is typed into the text.** Tables and examples call the engine
  (`src/lib/ready-lay.ts`), so they cannot disagree with the simulator.
- **The calculator** (`/calculadora`, `/en/calculator`) is one line of one hose, pump to
  nozzle: nozzle, hose, length and height, no typing. The answer is the pump pressure, large;
  under it what it is made of and the sum written out. It has no empty or invalid state,
  because every choice is a valid one. More than one hose is the simulator's job.
- **Primary:** `Abrir en el simulador`. It opens as any link does, with the way back to the
  lay that was open.
- **Length is counted in hoses:** 15 m each, or 50 ft when the unit is feet and in English.

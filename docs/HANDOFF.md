# Handoff, 2026-12-23

Temporary. Delete this file once the open points below have moved into `UX.md` or
`ROADMAP.md`.

## Start here

**The owner approved the new `Tendida` on 2026-12-23** and asked for its rules to be
written. They are in `UX.md` §5 (style) and §6 (screen, street and drawer, states,
what is not drawn yet), and the stream's fall is in `MODEL.md` §3.14. Building was
approved the same day, in two steps: first the street (drawing, colours, lettering,
falling water, grip) with today's side panel still beside it, then the drawer that
replaces the panel.

**Both steps are built.** Step 1 (the street) is `a912ea9`. Step 2 (the drawer, the ☰
menu, `Vista`, and the truck, water and curve tools inside `Panel de bomba`) was approved
from drawings, built, liked by the owner and committed on 2026-12-23.
`UX.md` §6 describes it and `design/drawer-*.png` and `menu-and-view.png` are what was
approved.

**`Panel de bomba` is built in the look of sketch 4** (2026-12-23), from approved drawings
(`design/panel-*.png`); `UX.md` §6 describes it. It lives in `src/lib/pump-panel.ts` (what
it reads) and `src/lib/components/panel/` (the steel, the list and the water settings).
It shares the drawer's frame, rows and scales with `Tendida`.

**Choosing a lay is built** (2026-12-23), from approved drawings: `ScenarioPicker`,
`SavedLays` (its last tab), `LayPicture` and `src/lib/lay-picture.ts`.

**The strip is built** (2026-12-23), from the same drawings: guide, comparison and near
limits joined to the cards, and brief messages at the bottom. It lives in
`src/lib/components/strip/`, `src/lib/guide-run.svelte.ts` and `src/lib/format/xray.ts`.

**The results are built** (2026-12-23), from approved drawings: the bar that closes the
first screen, one table of lines and one fold with the calculation. They live in
`src/lib/components/results/`; `src/model/selectors/calculation.ts` puts the engine's
terms in the water's order.

**`feat/greenfield-upgrade` is a test the owner has not audited** (2026-12-23). It lives in
its own worktree and has its own picker and strip. Take nothing from it before the audit.

Where step 2 lives: `src/lib/components/drawer/` (the list and one file per open part),
`ReadingCards`, `MainMenu`, `HeaderTools`, `src/lib/styles/street-ui.css`, and
`src/lib/canvas/tools.ts` (what the drawer asks of the street). The old side panel, pump
header, bottom sheet and pressure bar are deleted.

Still in the older look, on purpose: the live run bar, the practice 3 table, the dialogs other than the lay picker, a pump without hoses,
`Escena y Fuego` and the special scenarios.

It started as six sketches (`design/style-sketches.png`); the owner liked 1, 4 and 6.
The street comes from 6, the controls from 1, the lettering from 4, and
`Panel de bomba` took the look of 4.

Notes that are not in `UX.md`:

- **The big nozzle from 2 is out of the default** (owner, 2026-12-22). They wanted
  it to teach the twist, the usual pattern order and the gallonage, not to be the
  everyday control. It can return as an option or a tooltip, or inside the 3D view.
  `NozzleCloseUp` already lets you turn the ring and the collar, so nothing needs
  redrawing. Since step 2 only the `/boquillas` sheet shows it.
- **`Escena y Fuego` stays one tap away on a computer**, as a third tab. On the
  phone it moves into the menu. `Simulacros` is in the menu on both.
- **The street was the main risk, and it held.** The tenth floor fits without
  zooming out. A second line gets its own lane on the road and a branch in the
  list; tapping the branch would switch lines. More than two lines is not drawn.
- **On the phone** `Agregar pieza` and `Vista` sit a short scroll below the angle row,
  so a thin scroll bar shows there is more. With two lines the angle row is partly
  below as well, and the other nozzle's pressure moves from the
  street to its row in the list.
- **No reach figure outside the published table.** At 90 psi the engine marks the
  reach as not fitted, so the drawing says `Dibujo ilustrativo`, as the app does.
- **The street's code** is in `src/lib/canvas/`: `Street` and `scenery.ts` (background),
  `StreetTruck`, `Firefighter`, `StreetSign`, `signs.ts` (placement), `stream.ts` (arc
  and fall). The font and its licence are in `static/fonts/`.
- **Counts:** 35 controls at 1440×900 with the nozzle selected, against 72 today,
  counting the parts you can tap in the drawing. The phone has 33, and two lines
  on a computer 37. The street gets 64 % of the 1440×900 screen, against 41 %. On
  the phone it gets 20 %, against 38 %; what it loses is sky, because the width
  sets the scale.

**3D and three.js.** The owner expects 2D and 3D to coexist one day, as two
drawings of the same engine and state (2026-12-22, `ROADMAP.md` §5). Trying
three.js on one nozzle close-up is proposed, not approved: it is a new dependency.

- `Corte 3D` exists, drawn on a 2D canvas with no library, but it shows a sample
  building.
- Perspective loses the 1:1 comparison of reach and buildings the owner likes, so
  2D stays the place for that.
- A section stores length, end height and run, with no left or right. A 3D lay
  needs that in the document first, which is a schema change.
- three.js 0.188.0 is about 190 KB gzipped, against 380 KB for all the app's
  JavaScript today (measured from the build).
- `src/lib/geometry/world.ts` already works in metres, apart from the drawing,
  so a later 3D view can reuse its positions.

## How to work with the owner

- Propose in words, then wait for a yes before building anything bigger than a
  small fix. "Proposals" means words. This session started six mock-ups and a
  test page after "im all for proposals", and the owner stopped it.
- Fewer features, each one polished. No new modes, and no measuring hoses in
  the field: the published charts are enough.
- No commit, push or published page unless asked. Never suggest amend, reword
  or rebase.
- Headless browsers open only localhost or files you made, never an outside
  site (owner's security rule).

## Repo

- Branch `feature/readable-lay`, seven commits ahead of `master`, **not
  pushed**: `303cb79` (fixes), `ad97d76` (branched lays open on their hoses,
  hose labels), `99c51c0` and `4e5eb2f` (docs), then the
  street, the drawer and the pump panel.
- Checked 2026-12-23: 203 tests pass, typecheck is clean, the build works.
- `prototypes/` is untracked and not from this session. Leave it.

## Decided by the owner

- The four reading cards at the top of `Tendida` stay (2026-12-22). Take the
  repeated numbers out of the pump panel and the budget bar instead.
- The nozzle's default controls are sketch 1's; the drawn nozzle is an option for
  later (2026-12-22, `UX.md` principle 1).
- Hydraulics first. Fire waits until the hydraulics are as good as they can be
  (`ROADMAP.md`, "Order").
- A phone has three jobs (`ROADMAP.md` §1, "Phone scope").
- The pressure split bar is back under the street, always visible, on trial
  (2026-12-23, `UX.md` §6 "The results").
- The new `Tendida`, day and night (2026-12-23, `UX.md` §5 and §6). It replaces
  October's main screen. The 1:1 scale by default still stands.

## Open: ask, do not assume

1. **Push or merge the branch.**
2. **Hiding features while polishing:** the drills, `Escena y Fuego` and the
   four special scenarios (relay, siamese, standpipe, PLT-11). Proposed; the
   owner answered "okay…", which is not a clear yes. The combined drawing hides
   none of them: it only moves the drills, and on the phone `Escena y Fuego`,
   into the menu.
3. **Adding "wait for the owner's OK before building" to `AGENTS.md`.**
   Offered, not answered.

## The style choice

| # | Style | Look | How its controls work |
| --- | --- | --- | --- |
| 1 | Metro map | White, one thick line, couplings as stops, floors as zones | The route list is the panel: each loss and setting sits at its stop |
| 2 | October, updated | White, red hose, dark pump block | The pump card holds the pressure buttons; side panel for the tapped part |
| 3 | Cockpit | Black, green when flowing, red only at a limit | One fixed row of knobs |
| 4 | Control-room panel | Pale green steel, red strips, gauges on the line | Switches on a desk, under the part they move |
| 5 | Radio tuner | Light grey, one orange needle | One long pressure scale, with the flow read under the same needle |
| 6 | Lima street | Illustrated façades to scale | A balloon opens on the tapped part; the pump is a slider |

**The same control rules in all six:**

- The four cards stay on top.
- Pump pressure has four controls at most: −, +, `Ideal`, and a scale or knob.
  Today there are 11. The 50–250 buttons go, and `Detener` moves to
  `Panel de bomba`.
- A part's settings live in one place. Today the nozzle has 20 controls in two.
- One `Agregar pieza` button replaces the seven pieces, and one `Vista` button
  replaces the ten view tools.
- The header keeps the lay's name, the two screens, undo, redo and one menu. The
  sketches assume the hiding in "Open" point 2 is approved.
- Every button is at least 44 px. In 4 and 5 the labels around the round
  switches are smaller and would still need that room.

**A/B test.** Not live on the site: there is no server to count results. Show
the new screen and today's for five seconds each to two or three people from the station
and swap which goes first. Ask what the pump pressure was and which hose loses
more. The one they read correctly wins; taste breaks a tie.

**Same lay in both**, so only the design differs. Start from
`data/presets/reduccion-un-piso.json`:

```js
const s = structuredClone(preset.scenario);
s.source.pressurePsi = 131.6;
Object.assign(s.sections[0], { endElevationM: 0, runM: 28 }); // 30 m of 2½″
Object.assign(s.sections[1], { endElevationM: 6, runM: 27 }); // 30 m of 1½″, third floor
// In the app: localStorage "simulador.working.v1" =
//   { schema: "simulador-hidraulico/document", version: 4, scenario: s }
// In a script: run parseScenario(s) first; unparsed, it solves to 0 gpm.
```

Readings: pump 131.6 psi and 95 gpm; coupling 130 psi; nozzle 100 psi and
95 gpm. Friction 23.1 psi (1.8 in the 2½″, 21.3 in the 1½″), elevation 8.5 psi,
reaction 48 lbf. Floors at 0, 3 and 6 m.

Drawings to reuse, in `src/lib/components/`: `RearTruck`,
`NozzleDrawing`, `WyeDrawing`, `PieceStrip`.

## What the style has to fix in `Tendida`

Measured on the built app, 2026-12-22:

| | 1440×900 | 1024×768 | 390×844 |
| --- | --- | --- | --- |
| Controls visible on opening | 52 | 49 | 21 |
| Times the same four numbers appear | 16 | 16 | 12 |
| Share of the screen left for the drawing | 41 % | 28 % | 38 % |

- With the nozzle selected there are 70 controls at 1280×820, counting the parts
  you can tap in the drawing. The six sketches have 25 to 34, counted the same way.
- 30 text sizes and 63 hand-written colours outside the drawings. The pressure
  buttons are round in `Tendida` and square in `Panel de bomba`.
- The app ships no font, so its look changes from one computer to the next.

## After a style is approved

1. ~~Write it into `UX.md` §5 and §6, and the stream's fall into `MODEL.md` §3.14.~~
   Done 2026-12-23.
2. If hiding is confirmed, the ways in are, in `+page.svelte`, the header tabs, the `menu` entries and
   `openLink` (drill links); `AcademyDialog.svelte:214`;
   `FieldManualDialog.svelte:135`; and the `special` tab of `ScenarioPicker.svelte`. Drills
   shipped in 2026.12.18, so an old link or QR code should open the normal
   simulator with a short message. Update `ROADMAP.md` §1 and the availability principle in `UX.md`.
3. ~~Build `Tendida`, with before and after pictures at 390, 1024 and 1440 px.~~
   Done 2026-12-23.
4. ~~Then `Panel de bomba`.~~ Built 2026-12-23.

## Drills: what the walk found (parked)

All seven were walked to the end on 2026-12-22. `fault-auto-trap` and
`fault-gated-valve` work as written; five do not. Not approved to fix.
`UX.md` backlog E and `TARGET-PLAN.md:296` still list this walk as to do.

| Drill (`src/model/drills.ts`) | Problem |
| --- | --- |
| `live-second-line` | The mission clock stops when the water source changes or the tank is refilled: `runIntent` (`+page.svelte:256`) calls `pauseClock()`, which pauses the mission too. It should stop only the tank clock. The pressure drop is also only 3 psi. |
| `live-hydrant-drop` | Starts at 155 psi with no flow. Starting at 100 psi works. |
| `fault-pool-envelope` | The hint is wrong: four lines ask for more than 1,000 gpm, the table's limit. Close one line and run 2,900 to 4,040 rpm. |
| `fault-high-point` | The 2½″ alternative cannot work: it reaches 88 psi and needs 95. A pump pressure of 160 psi or more does solve it. |
| `fault-governor-wall` | The radio says 120–130 psi, but the panel shows no reading. |

- On a phone the result sits one to three screens above the control in the five
  panel drills, and the card leaves little or no drawing in the two `Tendida`
  drills.
- The titles of `fault-auto-trap` and `fault-gated-valve` give away the answer.
- The button says 7 `fallas`; there are five, plus two missions.
- `tests/drills-timeline.test.mjs` passes because it does not follow the steps
  in the hints.

## Do not start without a yes

Fixing the drills, merging or pushing the branch, a plan or 3D view of the real
lay (it changes the document schema), and the cue for a lay that continues off
screen (`UX.md` backlog, group C).

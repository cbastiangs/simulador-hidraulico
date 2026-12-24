# The 3D view: report for review

Branch `feat/greenfield-3d-view`, from `a042e06`, in its own worktree (2026-12-24).
`feat/greenfield-upgrade` and `-2` were taken. Work that was not committed in the main
folder is not in it. Nothing is pushed, and nothing here is approved yet.

## What there is now

- **`3D`, a third tab.** The same lay, results, drawer and selection as `Tendida`, seen from
  a corner of the same street. Turn it, open a part, and drag a hose to a side (`UX.md` §11).
- **`Corte 3D`, rebuilt** on the same renderer. Hose and flame no longer show in front of
  walls that hide them. It is still hidden: `scene: false` in `src/lib/availability.ts`.
- **In `Tendida` too:** a whole drag is one undo step, and Esc puts it back. The small signs
  (reach, floor) are as wide as their text, so a few sit in another spot. A length and its
  unit stay on one line.
- **In the manual:** an entry on the 3D view.
- **Not changed:** formulas, presets and exercises. Compared with `a042e06`, the signs in
  `Tendida` say the same in 104 of 105 cases; in the other, a reach sign that had no room on
  a phone now shows.

## Your decisions

1. **A third tab.** You decided on two screens for now. `3D` is `Tendida` drawn in space, but
   it is one more tab.
2. **A new optional field, `headingDeg`** (`ARCHITECTURE.md` D9): the way a hose goes on the
   ground. No version change; lays without it open as before, and an older app drops it.
3. **A new dependency, three.js 0.188.0** (D10, MIT). The licence page lists it by itself.

## Architecture

- **3D computes nothing.** Flows, reach and sign texts come from the functions `Tendida` uses.
- **Where things go is pure code** in `src/lib/geometry/` (`lay3d`, `hose3d`, `stream3d`,
  `orbit`, `building3d`). Only `src/lib/street3d/` imports three.js; a test enforces it.
- **One renderer for both 3D views:** `stage`, `parts`, `water`, `gear`, `picture`, `camera`
  and `turn` are shared; `scene` is the street and `section` the building.
- **Removed:** `camera3d.ts`, the old view's own canvas engine.

## Trade-offs

- **Size (gzip, from the builds).** 3D adds 184 KB to the app's 375 KB of JavaScript. The
  first download goes from 232 to 234 KB; the rest comes when 3D opens, or in the background
  for use offline.
- **Perspective loses the 1:1 comparison,** so `Tendida` stays the place for it.
- **The city is generic:** a house stands where a line climbs, at the document's height.

## Checked

- 229 tests, type check and build pass. The repo has no linter, so none was run.
- Looked at in pictures at 390, 1024 and 1440 px. Used by script at one size each: mouse,
  keyboard, undo and memory after switching views at 1440 px, touch at 390 px, no WebGL and a
  lost graphics card at 1024 px.
- After `Corte 3D` moved to the shared renderer (`b034812`), 34 of 36 fixed pictures of the
  street were identical. The other two, both of the basement lay, differ in 75 and 81 pixels,
  on purpose: spray off a wall now falls back along its stream. Not repeated after `fbcb05f`.

## Open

1. **3D did not open once, cause unknown.** In a test script on the development server, the
   picture did not appear within 30 s of reloading the page. A second run stopped without its
   message being kept. Repeats of both passed. On the production build, 3D opened in 25 reloads
   in a row and in 12 first visits (2026-12-25). Look at this before merging.
2. **No real phone or graphics card.** Everything ran on software drawing, so speed and touch
   are untested on a device.
3. **Shadows may be out of date** after adding a valve or changing the nozzle model: from
   reading `shade()` in `scene.ts`, not seen. Redoing them whenever something that casts one
   is rebuilt would settle it.
4. **Changing the nozzle model with 3D open** was not tested: the script's edit did nothing.
5. **Merging into `feature/readable-lay`** has one conflict today. That branch gained two commits
   (`f474a10`, `a3d51a3`) and replaced `FieldManualDialog.svelte` with `FieldManual.svelte`, so
   the entry «La tendida en 3D» has to move there.

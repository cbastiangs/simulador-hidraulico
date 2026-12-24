# What to take from `feat/greenfield-upgrade`

Reviewed 2026-12-23: `685d5ac` against `master` at `da12a99`. **These are
recommendations; the owner has not approved any of them yet.** Delete this file when
every row is taken or refused.

The branch started from `2695d14`, before our lay picker (`8c15bae`), strip (`b127095`)
and results (`da12a99`), and made its own versions of all three. It stays in its worktree,
`/home/cbas/dev/simulador-hidraulico-greenfield`. Its own account is
`AUTONOMOUS_REPORT.md` there.

**Do not merge it whole.** That conflicts in 16 files, most of them screens the owner has
approved here. Its health is not the reason: lint, types, 232 unit tests, the build and
118 browser tests pass.

"Confirmed" below means seen in our code or measured in this review. "Reported" means the
branch says so and nobody has checked.

## 1. Fixes to take first

| Problem in `master` | Evidence | Where the fix is |
| --- | --- | --- |
| Wyes one after another solve slowly | Confirmed. Four wyes with a falling last line, CGBVP method: 2.3 s, against 0.1 s. Total flow and balance matched on 3,000 random lays (up to a few wyes each). The 30 s worst case is reported | `6cd9d13`: `tree.ts`, `MODEL.md` |
| Some edits save a lay that does not reopen as it was | Confirmed with random edits, mostly on an outlet with no hose. Not confirmed that a screen offers them | `6cd9d13`: `src/model/commands/`, `tests/edit-walk.test.mjs` |
| Drills that do not do what their text says | Confirmed: a fix named in the hint fails in `fault-pool-envelope`, `fault-high-point` and `live-hydrant-drop`. `HANDOFF.md` lists two more faults, and titles that give the answer away | `e002677`: `src/model/drills.ts` and its test |
| The mission clock stops when the water source changes | Found in our walk (`HANDOFF.md`). The branch keeps two clocks; not tried here | `src/state/live-run.svelte.ts`, to be redone in our `Workspace` |
| The water hammer drawing can miss the peak it reports | Confirmed: up to 321 psi short, at 15 m, 1,100 m/s and a 0.03 s closure. No gap in the three closures tried on a 30 m hose at 300 m/s | `67eff3e`: `transient.ts` |
| The hose buttons in `Planta 2D` do nothing | Confirmed in the code: they send `"1.5"` and `"2.5"`; the catalog has `"1-1/2"` and `"2-1/2"` | Two ids in `SpatialPlanLab.svelte:719`; no port needed |

**Tried on a scratch copy of `master`:** the solver, edit, drill text and hammer changes
together. `6cd9d13` applies without conflicts and our existing tests pass. Two adjustments:

- `edit-walk.test.mjs` imports `readLay`, which we don't have. Call `solveScenarioTree`.
- `buildEvents()` no longer takes the scenario: drop the argument at
  `workspace.svelte.ts:357` and `:516`.

Take `tree.ts` with its `MODEL.md` text, in the same commit. Its new rule: at a wye whose
fixed losses open none of its lines, the water stands.

## 2. Safety net, next

| What | Notes |
| --- | --- |
| Browser tests (`e2e/`, `9f3e39c`) | One per task, plus every screen at two sizes for errors, sideways scroll and accessibility, by day and by night. About 2 minutes here. They open only the local preview. Ours needs its own steps for the picker, strip and results. Adds `axe-core` |
| Lint (`eb44687`, `3598b19`) | Includes the rule that only `storage.ts` touches `localStorage`. Adds five development packages |
| Recovery when the connection drops while loading (`715cf8f`) | Says so and offers a retry. Reported, with its own browser test. Conflicts in `app.html` |

New dependencies need the owner's yes (`AGENTS.md`, "Stop and ask").

## 3. Screens, one at a time, each shown to the owner first

They already have the street's look, so they could replace most of the restyling still to
do. "Conflicts" counts the screen's own commit against `master`; each one also expects
shared parts from earlier commits (`Readings.svelte`, `Modal`, `src/lib/canvas/`,
`src/lib/format/`), so a clean apply does not mean it runs.

| Screen | From | Before taking it |
| --- | --- | --- |
| Water hammer | `7b70e05` | Says in one sentence what the closing does. Conflicts in its dialog and in the side pages of the same commit |
| Relay, siamese, standpipe, PLT-11 | `3dfbf8f` | Drawn on the street with our trucks and signs. Reported: on a phone PLT-11's building is cut at the right |
| `Planta 2D`, `Corte 3D` | `7a74f21` | Larger drawing, readable names. Reported: in the cut, hose and flame are drawn over the walls in front of them |
| `Ajustes`, `Caudal objetivo`, `Simulacros` | `0e84a0c`, `7b70e05`, `e002677` | In `Ajustes` the name of the 2019 manual is cut off, on both sizes |
| Pump without hoses, truck, curve, tour | `8668248` | Not looked at in this review |
| `/hidrante`, `/piscina`, `/acerca-de` | `7b70e05` | Not looked at in this review |
| `Curvas de fuego` | `0f345d1` | **Needs a decision on its headline**, below |

**The headline of `Curvas de fuego`.** It opens with "Sí: tu agua le gana al fuego". That
compares the fire's heat with what the water could take at an assumed effectiveness of
20 %, and `MODEL.md` §3.12 says no measured value was found. In the default room it says
"Sí" while the readings show 1.09 MW of fire and 0.38 MW removed: the gas is already cool,
so the water has less to take. A line below says it does not promise the fire goes out, but
the headline does not name the assumption. Recommendation: don't show a plain yes; put the
assumption in the sentence.

## 4. Leave

| What | Why |
| --- | --- |
| Main page, lay picker, guide strip, results, pressure bar in `Vista` | Ours are newer and approved |
| `UX.md`, `ARCHITECTURE.md`, `ROADMAP.md` as rewritten | They describe its screens. Shorter documents with the old text in `docs/archive/` is an idea worth copying later |
| The split of `Canvas` and `+page`, and the new `App` and `Workspace` | Tidier, but a large change to working screens with nothing new for users. Look again when one of those files has to change anyway |
| Its `Novedad:` lines | Write new ones for what is taken |

## Order

The owner tests `Tendida` and `Panel de bomba` first; what they find comes before
anything here. Then group 1, group 2, and group 3 one screen at a time.

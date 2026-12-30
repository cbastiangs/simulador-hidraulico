import { act, CHURN_SECONDS, coldRig, readPanel, type Controls, type Levels, type PanelReading, type Rig, type Stream } from "./operator.ts";

/**
 * Practices on the operator's panel (UX.md §12): a truck in some state, steps
 * that check themselves, and what the crew would have complained about. The
 * words are in `src/lib/operator-text.ts`; the figures in
 * `tests/operator.test.mjs`, which carries each one out.
 */
export type EvolutionId = "tank-line" | "two-lines" | "to-hydrant" | "draft" | "second-line";
export type Fault = "dry" | "hard" | "weak" | "churn";
type Moment = { c: Controls; levels: Levels; r: PanelReading; rig: Rig };
type Step = { id: string; done: (m: Moment) => boolean; /** It has to last this long. */ holdSec?: number };
export type Evolution = {
  id: EvolutionId;
  start: (rig: Rig) => { controls: Controls; levels: Levels };
  steps: readonly Step[];
  /** What the crews do by themselves, once each. */
  events?: readonly { atSec: number; apply: (c: Controls, rig: Rig) => Controls }[];
  /** Outlets that must not lose their stream once they have it. */
  guards?: readonly number[];
};

/** How long a crew puts up with a bad stream before it counts, s. */
const PATIENCE_SEC = 4;
const id = (rig: Rig, i: number) => rig.lay.discharges[i].id!;
const stream = (m: Moment, i: number): Stream => m.r.outlets[i].stream;
const good = (...lines: number[]) => (m: Moment) => lines.every((i) => stream(m, i) === "good");

function flowing(rig: Rig, change: Partial<Controls>, gates: Record<number, number>, shut: number[] = []) {
  const { controls, levels } = coldRig(rig);
  return {
    levels,
    controls: {
      ...controls, inGear: true, tankValve: true, ...change,
      gates: { ...controls.gates, ...Object.fromEntries(Object.entries(gates).map(([i, v]) => [id(rig, Number(i)), v])) },
      nozzles: { ...controls.nozzles, ...Object.fromEntries(shut.map((i) => [id(rig, i), false])) },
    } satisfies Controls,
  };
}

export const EVOLUTIONS: readonly Evolution[] = [
  {
    id: "tank-line",
    start: coldRig,
    steps: [
      { id: "gear", done: ({ c }) => c.inGear },
      { id: "tank", done: ({ r }) => r.feed === "tank" },
      { id: "open-1", done: (m) => m.r.outlets[0].flowGpm > 0 },
      { id: "good-1", done: good(0), holdSec: 5 },
    ],
  },
  {
    id: "to-hydrant",
    start: (rig) => {
      const s = flowing(rig, { mode: "pressure", setPsi: 135, supply: "hydrant" }, { 0: 1 });
      return { ...s, levels: { ...s.levels, tankGal: rig.tankGal * 0.5 } };
    },
    steps: [
      { id: "intake", done: ({ r }) => r.feed === "hydrant" },
      { id: "tank-shut", done: ({ c, r }) => r.feed === "hydrant" && !c.tankValve },
      { id: "refill", done: ({ levels, rig }) => levels.tankGal > rig.tankGal * 0.75 },
      { id: "good-1", done: good(0), holdSec: 5 },
    ],
    guards: [0],
  },
  {
    id: "two-lines",
    start: (rig) => flowing(rig, { supply: "hydrant", intakeValve: true, tankValve: false }, {}),
    steps: [
      { id: "good-1", done: good(0) },
      { id: "open-4", done: (m) => m.r.outlets[3].flowGpm > 0 },
      { id: "good-1-4", done: good(0, 3), holdSec: 5 },
    ],
  },
  {
    id: "second-line",
    start: (rig) => {
      // On the throttle, at the speed that suits line 1 alone.
      const s = flowing(rig, { mode: "pressure", setPsi: 132, supply: "hydrant", intakeValve: true, tankValve: false }, { 0: 1, 2: 1 }, [2]);
      return { ...s, controls: act(s.controls, { kind: "mode", mode: "rpm" }, readPanel(rig, s.controls, true, false)) as Controls };
    },
    steps: [
      { id: "governor", done: ({ c }) => c.mode === "pressure" },
      { id: "event-3", done: (m) => m.r.outlets[2].flowGpm > 0 },
      { id: "good-1", done: good(0), holdSec: 5 },
    ],
    events: [{ atSec: 15, apply: (c, rig) => ({ ...c, nozzles: { ...c.nozzles, [id(rig, 2)]: true } }) }],
    guards: [0],
  },
  {
    id: "draft",
    start: (rig) => {
      const s = coldRig(rig);
      return { controls: { ...s.controls, supply: "pool" }, levels: { ...s.levels, tankGal: 0 } };
    },
    steps: [
      { id: "gear", done: ({ c }) => c.inGear },
      { id: "intake", done: ({ c }) => c.intakeValve },
      { id: "prime", done: ({ r }) => r.feed === "pool" },
      { id: "good-3", done: good(2), holdSec: 5 },
    ],
  },
];

export const evolutionById = (key: string | null): Evolution | null => EVOLUTIONS.find((e) => e.id === key) ?? null;

export type EvolutionRun = {
  id: EvolutionId;
  /** How many steps are done. */
  step: number;
  heldSec: number;
  fired: number;
  faults: Fault[];
  /** How long each bad thing has lasted; −1 once it has counted, until it stops. */
  bad: Partial<Record<string, number>>;
  /** The outlets that have had a good stream. */
  had: number[];
  doneSec: number | null;
};

export const startEvolution = (e: Evolution): EvolutionRun => ({ id: e.id, step: 0, heldSec: 0, fired: 0, faults: [], bad: {}, had: [], doneSec: null });

export function dueEvent(e: Evolution, run: EvolutionRun, elapsedSec: number) {
  const next = e.events?.[run.fired];
  return run.doneSec === null && next && elapsedSec >= next.atSec ? next : null;
}

export function advanceEvolution(e: Evolution, run: EvolutionRun, m: Moment, dtSec: number): EvolutionRun {
  if (run.doneSec !== null) return run;
  let { step, heldSec } = run;
  while (step < e.steps.length) {
    const s = e.steps[step];
    if (!s.done(m)) { heldSec = 0; break; }
    if (s.holdSec) {
      heldSec += dtSec;
      if (heldSec < s.holdSec) break;
    }
    step += 1;
    heldSec = 0;
    if (s.holdSec) break;
  }
  const had = [...new Set([...run.had, ...m.r.outlets.flatMap((o, i) => (o.stream === "good" ? [i] : []))])];
  const guarded = (i: number) => !!e.guards?.includes(i) && had.includes(i);
  const wrong: [string, Fault, number, boolean][] = [
    ["churn", "churn", CHURN_SECONDS, m.levels.churnSec > 0],
    ...m.r.outlets.flatMap((o, i): [string, Fault, number, boolean][] => [
      [`dry-${i}`, "dry", PATIENCE_SEC, o.stream === "dry" && o.opening > 0 && had.includes(i)],
      [`hard-${i}`, "hard", PATIENCE_SEC, o.stream === "hard"],
      [`weak-${i}`, "weak", PATIENCE_SEC, o.stream === "weak" && guarded(i)],
    ]),
  ];
  const bad: EvolutionRun["bad"] = {};
  const faults = [...run.faults];
  for (const [key, fault, limit, now] of wrong) {
    if (!now) continue;
    const before = run.bad[key] ?? 0;
    const lasted = before < 0 ? before : before + dtSec;
    if (lasted >= limit) faults.push(fault);
    bad[key] = lasted >= limit ? -1 : lasted;
  }
  return { ...run, step, heldSec, faults, bad, had, doneSec: step === e.steps.length ? m.levels.elapsedSec : null };
}

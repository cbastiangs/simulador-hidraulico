import { withElementIds, type ParsedScenario, type Scenario } from "../hydraulics/scenario.ts";
import { act, CHURN_SECONDS, COLD, controlsOf, edited, readPanel, solveTruck, STILL, write, type Controls, type Flux, type Machine, type PanelReading, type Stream } from "./operator.ts";

/**
 * Practices on the operator's panel (UX.md §12): a truck in some state, steps
 * that check themselves, and what the crew would have complained about. The
 * words are in `src/lib/operator-text.ts`; the figures in
 * `tests/operator.test.mjs`, which carries each one out.
 */
export type EvolutionId = "tank-line" | "two-lines" | "to-hydrant" | "draft" | "second-line";
export type Fault = "dry" | "hard" | "weak" | "churn";
type Moment = { c: Controls; r: PanelReading; churnSec: number; tankGal: number; capacityGal: number };
type Step = { id: string; done: (m: Moment) => boolean; /** It has to last this long. */ holdSec?: number };
export type Evolution = {
  id: EvolutionId;
  /** The controls as it finds them, from a cold truck. */
  start: (cold: Controls) => Controls;
  /** How much of the tank is left. */
  tank?: number;
  /** The engine is on its throttle, at the speed that gave this pressure. */
  onThrottle?: true;
  steps: readonly Step[];
  /** What the crews do by themselves, once each. */
  events?: readonly { atSec: number; apply: (c: Controls) => Controls }[];
  /** Outlets that must not lose their stream once they have it. */
  guards?: readonly number[];
};

/** How long a crew puts up with a bad stream before it counts, s. */
const PATIENCE_SEC = 4;
const stream = (m: Moment, i: number): Stream => m.r.outlets[i].stream;
const good = (...lines: number[]) => (m: Moment) => lines.every((i) => stream(m, i) === "good");
/** The same controls with some outlets set, by their place on the panel. */
const outlets = <T>(all: Readonly<Record<string, T>>, set: Record<number, T>) =>
  Object.fromEntries(Object.entries(all).map(([id, v], i) => [id, i in set ? set[i] : v]));
const working = (c: Controls, change: Partial<Controls>, gates: Record<number, number>, shut: number[] = []): Controls => ({
  ...c, inGear: true, tankValve: true, ...change,
  gates: outlets(c.gates, gates),
  nozzles: outlets(c.nozzles, Object.fromEntries(shut.map((i) => [i, false]))),
});

export const EVOLUTIONS: readonly Evolution[] = [
  {
    id: "tank-line",
    start: (c) => ({ ...c, supply: "hydrant" }),
    steps: [
      { id: "gear", done: ({ c }) => c.inGear },
      { id: "tank", done: ({ r }) => r.feed === "tank" },
      { id: "open-1", done: (m) => m.r.outlets[0].flowGpm > 0 },
      { id: "good-1", done: good(0), holdSec: 5 },
    ],
  },
  {
    id: "to-hydrant",
    start: (c) => working(c, { mode: "pressure", setPsi: 135, supply: "hydrant" }, { 0: 1 }),
    tank: 0.5,
    steps: [
      { id: "intake", done: ({ r }) => r.feed === "hydrant" },
      { id: "tank-shut", done: ({ c, r }) => r.feed === "hydrant" && !c.tankValve },
      { id: "refill", done: ({ tankGal, capacityGal }) => tankGal > capacityGal * 0.75 },
      { id: "good-1", done: good(0), holdSec: 5 },
    ],
    guards: [0],
  },
  {
    id: "two-lines",
    start: (c) => working(c, { supply: "hydrant", intakeValve: true, tankValve: false }, {}),
    steps: [
      { id: "good-1", done: good(0) },
      { id: "open-4", done: (m) => m.r.outlets[3].flowGpm > 0 },
      { id: "good-1-4", done: good(0, 3), holdSec: 5 },
    ],
  },
  {
    id: "second-line",
    start: (c) => working(c, { mode: "pressure", setPsi: 132, supply: "hydrant", intakeValve: true, tankValve: false }, { 0: 1, 2: 1 }, [2]),
    onThrottle: true,
    steps: [
      { id: "governor", done: ({ c }) => c.mode === "pressure" },
      { id: "event-3", done: (m) => m.r.outlets[2].flowGpm > 0 },
      { id: "good-1", done: good(0), holdSec: 5 },
    ],
    events: [{ atSec: 15, apply: (c) => ({ ...c, nozzles: outlets(c.nozzles, { 2: true }) }) }],
    guards: [0],
  },
  {
    id: "draft",
    start: (c) => ({ ...c, supply: "pool" }),
    tank: 0,
    steps: [
      { id: "gear", done: ({ c }) => c.inGear },
      { id: "intake", done: ({ c }) => c.intakeValve },
      { id: "prime", done: ({ r }) => r.feed === "pool" },
      { id: "good-3", done: good(2), holdSec: 5 },
    ],
  },
];

export const evolutionById = (key: string | null): Evolution | null => EVOLUTIONS.find((e) => e.id === key) ?? null;

/** The hydrant and the pool of the practices: enough for one line, and a second one shows on the intake gauge. */
const HYDRANT = { layout: "single", outlet: "2.5", testFlowGpm: 1000, intakeRefPsi: 0, siameseRefPsi: 0 } as const;
const POOL = { liftM: 2, diameterIn: 5 } as const;

/** Valves shut, nozzles in the crews' hands, engine at idle and the pump out of gear: a truck that has just arrived. */
export function coldStart(scenario: Scenario): { scenario: ParsedScenario; machine: Machine; flux: Flux } {
  const c = controlsOf(scenario, COLD);
  const every = <T>(all: Readonly<Record<string, unknown>>, v: T) => Object.fromEntries(Object.keys(all).map((id) => [id, v]));
  const { intents, machine } = write(scenario, COLD, { ...c, gates: every(c.gates, 0), nozzles: every(c.nozzles, true) });
  return { scenario: edited(scenario, intents), machine, flux: STILL };
}

/** The lay, the truck and the tank as a practice finds them. */
export function setUp(e: Evolution, truck: Scenario): { scenario: ParsedScenario; machine: Machine; flux: Flux; tankGal: number } {
  const cold = coldStart(truck);
  const wanted = e.start(controlsOf(cold.scenario, cold.machine));
  const first = write(cold.scenario, cold.machine, wanted);
  let machine = first.machine;
  let scenario: Scenario = edited(cold.scenario, first.intents);
  const { hydrant, pool } = scenario.source;
  scenario = { ...scenario, source: { ...scenario.source, ...(hydrant && { hydrant: HYDRANT }), ...(pool && { pool: POOL }) } };
  if (e.onThrottle) {
    const reading = readPanel(scenario, machine, solveTruck(scenario, machine, { wet: true, primed: false }));
    const next = write(scenario, machine, act(controlsOf(scenario, machine), { kind: "mode", mode: "rpm" }, reading) as Controls);
    scenario = edited(scenario, next.intents);
    machine = next.machine;
  }
  return { scenario: withElementIds(scenario), machine, flux: STILL, tankGal: (truck.source.tank?.capacityGal ?? 0) * (e.tank ?? 1) };
}

export type EvolutionRun = {
  id: EvolutionId;
  elapsedSec: number;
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

export const startEvolution = (e: Evolution): EvolutionRun => ({ id: e.id, elapsedSec: 0, step: 0, heldSec: 0, fired: 0, faults: [], bad: {}, had: [], doneSec: null });

export function dueEvent(e: Evolution, run: EvolutionRun) {
  const next = e.events?.[run.fired];
  return run.doneSec === null && next && run.elapsedSec >= next.atSec ? next : null;
}

export function advanceEvolution(e: Evolution, run: EvolutionRun, m: Moment, dtSec: number): EvolutionRun {
  if (run.doneSec !== null) return run;
  const elapsedSec = run.elapsedSec + dtSec;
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
    ["churn", "churn", CHURN_SECONDS, m.churnSec > 0],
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
  return { ...run, elapsedSec, step, heldSec, faults, bad, had, doneSec: step === e.steps.length ? elapsedSec : null };
}

import { WATEROUS_CX, shaftRpmFor, type PumpConfig, type PumpCurve } from "../hydraulics/pump.ts";
import { branchesOf, resolvedNozzle, type Scenario, type ScenarioBranch, type ScenarioDischarge } from "../hydraulics/scenario.ts";
import { solveScenarioTree } from "../hydraulics/solve.ts";
import type { HydrantSupply } from "../hydraulics/supply.ts";
import type { PoolSupply } from "../hydraulics/pool.ts";
import type { TreeSegmentResult } from "../hydraulics/tree.ts";
import { feetToMeters, SECONDS_PER_MINUTE } from "../hydraulics/units.ts";

/**
 * The operator's panel (UX.md §12, MODEL.md §3.8): a pump run from its engine,
 * its valves and its water, on a whole lay. A run is a sitting: it starts cold,
 * it is never stored and never writes the document (ARCHITECTURE.md §5.5).
 *
 * `Controls` is what a hand moves, `Levels` what the clock moves. `readPanel`
 * turns both into a scenario for the one solver and reads its answer.
 */

/** Shaft turns per engine turn, from M11-5's plate. */
export const GEAR_RATIO = 2.27;
export const ENGINE = { idleRpm: 700, maxRpm: 2200, stepRpm: 50 } as const;
export const SET_PSI = { min: 30, max: 300 } as const;
export const PRIME_SECONDS = 10;
/** A pump that turns this long without moving water gets a warning. */
export const CHURN_SECONDS = 30;
export const FILL_BORE_IN = 1;
const FILL_ID = "tank-fill";
const FT_OF_WATER_PER_PSI = 2.31;

export type SupplyKind = "none" | "hydrant" | "pool";
export type Controls = {
  inGear: boolean;
  mode: "rpm" | "pressure";
  engineRpm: number;
  setPsi: number;
  tankValve: boolean;
  /** What the crew has connected to the intake. */
  supply: SupplyKind;
  intakeValve: boolean;
  /** From the pump back to the tank, 0 to 1. */
  tankFill: number;
  /** Each outlet's valve, 0 to 1, by its id. */
  gates: Readonly<Record<string, number>>;
  /** The crew at the end of each outlet has its nozzle open. */
  nozzles: Readonly<Record<string, boolean>>;
};
export type Levels = {
  tankGal: number;
  /** 0 to 1: how much of the suction the primer has filled. */
  prime: number;
  priming: boolean;
  /** How long the pump has turned without moving water. */
  churnSec: number;
  elapsedSec: number;
};

/** A truck to operate: a lay with outlets and a pump. */
export type Rig = { lay: Scenario & { discharges: ScenarioDischarge[] }; curve: PumpCurve; tankGal: number; hydrant: HydrantSupply; pool: PoolSupply };

/** One 2½″ hose from a good hydrant: enough for one line, and a second one shows on the intake gauge. */
const RIG_HYDRANT: HydrantSupply = { layout: "single", outlet: "2.5", testFlowGpm: 1000, intakeRefPsi: 0, siameseRefPsi: 0 };
const RIG_POOL: PoolSupply = { liftM: 2, diameterIn: 5 };

/** Null when the lay has no outlets to operate: one hose on an ideal source is not a truck. */
export function rigOf(scenario: Scenario): Rig | null {
  if (!scenario.discharges?.some((d) => d.sections.length)) return null;
  return {
    lay: scenario as Rig["lay"],
    curve: scenario.source.pump?.curve ?? WATEROUS_CX,
    tankGal: scenario.source.tank?.capacityGal ?? 500,
    hydrant: scenario.source.hydrant ?? RIG_HYDRANT,
    pool: scenario.source.pool ?? RIG_POOL,
  };
}

/** The truck as it arrives: engine at idle, pump out of gear, everything shut, the nozzles in the crews' hands. */
export function coldRig(rig: Rig): { controls: Controls; levels: Levels } {
  const ids = rig.lay.discharges.map((d) => d.id!);
  return {
    controls: {
      inGear: false, mode: "rpm", engineRpm: ENGINE.idleRpm, setPsi: 100, tankValve: false,
      supply: rig.lay.source.pool ? "pool" : "hydrant", intakeValve: false, tankFill: 0,
      gates: Object.fromEntries(ids.map((id) => [id, 0])),
      nozzles: Object.fromEntries(ids.map((id) => [id, true])),
    },
    levels: { tankGal: rig.tankGal, prime: 0, priming: false, churnSec: 0, elapsedSec: 0 },
  };
}

// ── What a hand does ────────────────────────────────────────────────────────

export type Action =
  | { kind: "gear"; on: boolean }
  | { kind: "rpm"; engineRpm: number }
  | { kind: "set-psi"; psi: number }
  | { kind: "mode"; mode: "rpm" | "pressure" }
  | { kind: "idle" }
  | { kind: "tank-valve"; open: boolean }
  | { kind: "supply"; supply: SupplyKind }
  | { kind: "intake"; open: boolean }
  | { kind: "fill"; opening: number }
  | { kind: "gate"; id: string; opening: number }
  | { kind: "nozzle"; id: string; open: boolean };

/** Why the truck does not obey: the interlocks a real one has. */
export type Refusal = "out-of-gear" | "engine-up" | "intake-open";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function act(controls: Controls, action: Action, reading: PanelReading): Controls | Refusal {
  switch (action.kind) {
    case "gear":
      if (reading.engineRpm > ENGINE.idleRpm + 1 && controls.inGear !== action.on) return "engine-up";
      return { ...controls, inGear: action.on, mode: "rpm", engineRpm: ENGINE.idleRpm };
    case "rpm":
      if (!controls.inGear) return "out-of-gear";
      return { ...controls, mode: "rpm", engineRpm: clamp(Math.round(action.engineRpm / 10) * 10, ENGINE.idleRpm, ENGINE.maxRpm) };
    case "set-psi":
      if (!controls.inGear) return "out-of-gear";
      return { ...controls, mode: "pressure", setPsi: clamp(Math.round(action.psi), SET_PSI.min, SET_PSI.max) };
    // Either way the pump goes on as it was: the governor takes the pressure it finds, the throttle the speed.
    case "mode":
      if (!controls.inGear) return "out-of-gear";
      if (action.mode === controls.mode) return controls;
      return action.mode === "pressure"
        ? { ...controls, mode: "pressure", setPsi: clamp(Math.round(reading.dischargePsi ?? controls.setPsi), SET_PSI.min, SET_PSI.max) }
        : { ...controls, mode: "rpm", engineRpm: clamp(Math.round(reading.engineRpm / 10) * 10, ENGINE.idleRpm, ENGINE.maxRpm) };
    case "idle":
      return { ...controls, mode: "rpm", engineRpm: ENGINE.idleRpm };
    case "tank-valve":
      return { ...controls, tankValve: action.open };
    case "supply":
      if (controls.intakeValve && action.supply !== controls.supply) return "intake-open";
      return { ...controls, supply: action.supply };
    case "intake":
      return { ...controls, intakeValve: action.open };
    case "fill":
      return { ...controls, tankFill: clamp(action.opening, 0, 1) };
    case "gate":
      return { ...controls, gates: { ...controls.gates, [action.id]: clamp(action.opening, 0, 1) } };
    case "nozzle":
      return { ...controls, nozzles: { ...controls.nozzles, [action.id]: action.open } };
  }
}

/** What keeps the primer from pulling a vacuum. */
export type PrimeBlock = "no-draft" | "intake-shut" | "tank-open" | "outlet-open";
export function primeBlock(c: Controls): PrimeBlock | null {
  if (c.supply !== "pool") return "no-draft";
  if (!c.intakeValve) return "intake-shut";
  if (c.tankValve) return "tank-open";
  if (c.tankFill > 0 || Object.values(c.gates).some((v) => v > 0)) return "outlet-open";
  return null;
}

// ── What the gauges read ────────────────────────────────────────────────────

export type Feed = "tank" | "hydrant" | "pool" | null;
/** How the crew finds its stream. */
export type Stream = "shut" | "dry" | "weak" | "good" | "hard" | "spilling";
/** Off its rated pressure by more than this, the crew calls it: a modelling choice. */
export const STREAM = { weak: 0.9, hard: 1.15 } as const;

export type OutletReading = {
  id: string;
  name: string;
  sizeIn: number;
  opening: number;
  empty: boolean;
  nozzleOpen: boolean;
  /** After its valve. */
  psi: number | null;
  flowGpm: number;
  stream: Stream;
  /** Of its nozzle farthest from what it needs; null past a dry or shut line. */
  nozzlePsi: number | null;
  ratedPsi: number;
  ratedGpm: number;
};

export type PanelReading = {
  feed: Feed;
  engineRpm: number;
  shaftRpm: number;
  /** Null: past what the supply's or the pump's data covers. */
  intakePsi: number | null;
  dischargePsi: number | null;
  flowGpm: number;
  fillGpm: number;
  outlets: OutletReading[];
  /** Why the pump does not give what is asked of it. */
  limit: "no-water" | "speed" | "supply" | "curve" | null;
};

export const staticLiftPsi = (pool: PoolSupply) => -pool.liftM / feetToMeters(1) / FT_OF_WATER_PER_PSI;

/** `wet` and `primed`: the only two things a reading needs from the clock, so it is not solved again at each tick. */
export function feedOf(c: Controls, wet: boolean, primed: boolean): Feed {
  if (c.intakeValve && c.supply === "hydrant") return "hydrant";
  if (c.tankValve && wet) return "tank";
  if (c.intakeValve && c.supply === "pool" && primed) return "pool";
  return null;
}

/** Out of gear the impeller adds nothing: a flat curve at next to no pressure. */
const IDLE_IMPELLER: PumpConfig = {
  mode: "rpm", speedRpm: 1,
  curve: { id: "out-of-gear", referenceRpm: 1, minRpm: 1, maxRpm: 1, points: [{ flowGpm: 0, pressurePsi: 1e-6 }, { flowGpm: 5000, pressurePsi: 1e-6 }] },
};

const gateOf = (opening: number) => ({ open: opening > 0, opening: opening > 0 && opening < 1 ? opening : undefined });

function withNozzles<T extends ScenarioBranch>(branch: T, open: boolean): T {
  if (branch.wye) return { ...branch, wye: { ...branch.wye, branches: branch.wye.branches.map((b) => withNozzles(b, open)) } };
  return { ...branch, nozzle: { ...branch.nozzle, open: open && branch.nozzle.open } };
}

function layFor(rig: Rig, c: Controls, feed: Exclude<Feed, null>, pump: PumpConfig, pressurePsi: number): Scenario {
  const discharges = rig.lay.discharges.map((d): ScenarioDischarge => {
    const held = d.sections.length ? withNozzles(d, c.nozzles[d.id!] ?? true) : d;
    return { ...held, ...gateOf(c.gates[d.id!] ?? 0) };
  });
  if (c.tankFill > 0) {
    discharges.push({
      id: FILL_ID, name: FILL_ID, outletSizeIn: FILL_BORE_IN, sections: [], ...gateOf(c.tankFill),
      nozzle: { id: `${FILL_ID}-end`, design: "open-end", specId: "open-end", kind: "fixed-orifice", settingsGpm: [], ratedFlowGpm: 1, ratedPressurePsi: 50, open: true, pattern: 0, aimDeg: 0 },
    });
  }
  return {
    ...rig.lay, discharges,
    source: { kind: "fixed-pressure", pressurePsi, pump, ...(feed === "hydrant" ? { hydrant: rig.hydrant } : feed === "pool" ? { pool: rig.pool } : {}) },
  };
}

type Leaf = { psi: number | null; ratedPsi: number; ratedGpm: number };
function leavesOf(branch: ScenarioBranch, reading: TreeSegmentResult | undefined): Leaf[] {
  const next = branchesOf(branch);
  if (next.length) return next.flatMap((b) => leavesOf(b, reading?.branches.find((r) => r.id === b.id)));
  if (!branch.sections.length) return [];
  const rated = resolvedNozzle(branch.sections, branch.nozzle);
  return [{ psi: reading && reading.flowGpm > 0 ? reading.outletPressurePsi : null, ratedPsi: rated.ratedPressurePsi, ratedGpm: rated.ratedFlowGpm }];
}

function outletReading(d: ScenarioDischarge, c: Controls, reading: TreeSegmentResult | undefined): OutletReading {
  const opening = c.gates[d.id!] ?? 0;
  const nozzleOpen = c.nozzles[d.id!] ?? true;
  const empty = !d.sections.length;
  const flowGpm = reading?.flowGpm ?? 0;
  const leaves = leavesOf(d, reading);
  const off = (l: Leaf) => (l.psi === null ? 0 : Math.abs(l.psi / l.ratedPsi - 1));
  const worst = leaves.reduce<Leaf | undefined>((a, l) => (!a || off(l) > off(a) ? l : a), undefined);
  const ratio = worst?.psi == null ? 0 : worst.psi / worst.ratedPsi;
  const stream: Stream = empty ? (flowGpm > 0 ? "spilling" : "shut")
    : !nozzleOpen ? "shut"
    : flowGpm <= 0 || ratio <= 0 ? "dry"
    : ratio < STREAM.weak ? "weak" : ratio > STREAM.hard ? "hard" : "good";
  return {
    id: d.id!, name: d.name.replace(" · ", " "), sizeIn: d.outletSizeIn, opening, empty, nozzleOpen,
    psi: opening > 0 ? (reading?.inletPressurePsi ?? 0) : 0, flowGpm, stream,
    nozzlePsi: worst?.psi ?? null, ratedPsi: worst?.ratedPsi ?? 0, ratedGpm: leaves.reduce((sum, l) => sum + l.ratedGpm, 0),
  };
}

export function readPanel(rig: Rig, c: Controls, wet: boolean, primed: boolean): PanelReading {
  const feed = feedOf(c, wet, primed);
  const idleShaft = ENGINE.idleRpm * GEAR_RATIO;
  const shafts = { ...rig.curve, minRpm: Math.min(idleShaft, rig.curve.minRpm), maxRpm: Math.min(rig.curve.maxRpm, ENGINE.maxRpm * GEAR_RATIO) };
  const still = (engineRpm: number, limit: PanelReading["limit"]): PanelReading => ({
    feed, engineRpm, shaftRpm: c.inGear ? engineRpm * GEAR_RATIO : 0, intakePsi: 0, dischargePsi: 0, flowGpm: 0, fillGpm: 0,
    outlets: rig.lay.discharges.map((d) => outletReading(d, c, undefined)), limit,
  });
  // A governor that finds no water brings the engine back to idle; a throttle stays where it was left.
  if (!feed) return still(c.inGear && c.mode === "rpm" ? c.engineRpm : ENGINE.idleRpm, c.inGear ? "no-water" : null);
  if (!c.inGear && feed !== "hydrant") return still(ENGINE.idleRpm, null);

  const solve = (pump: PumpConfig, psi: number) => {
    const network = solveScenarioTree(layFor(rig, c, feed, pump, psi));
    return { network, op: network.root.result.pump! };
  };
  const atSpeed = (engineRpm: number) => ({ ...solve({ curve: shafts, mode: "rpm", speedRpm: engineRpm * GEAR_RATIO }, 0), engineRpm });
  const governed = () => {
    const held = solve({ curve: shafts, mode: "pressure", speedRpm: shafts.maxRpm }, c.setPsi);
    // The hydrant alone gives more than the set point: idle is the least the engine can do.
    if (held.op.hydrantLimit === "below-inlet") return atSpeed(ENGINE.idleRpm);
    if (held.op.pressurePsi === null || held.op.flowGpm === null) return { ...held, engineRpm: ENGINE.maxRpm };
    const shaft = shaftRpmFor(shafts, held.op.flowGpm, Math.max(0, held.op.pressurePsi - (held.op.intakePsi ?? 0)));
    if (shaft !== null && shaft < idleShaft) return atSpeed(ENGINE.idleRpm);
    return { ...held, engineRpm: (shaft ?? shafts.maxRpm) / GEAR_RATIO };
  };
  const { network, op, engineRpm } = !c.inGear ? { ...solve(IDLE_IMPELLER, 0), engineRpm: ENGINE.idleRpm }
    : c.mode === "rpm" ? atSpeed(c.engineRpm) : governed();

  const known = op.pressurePsi !== null;
  const branch = (id: string) => (known ? network.root.branches.find((b) => b.id === id) : undefined);
  return {
    feed, engineRpm, shaftRpm: c.inGear ? engineRpm * GEAR_RATIO : 0,
    intakePsi: known ? (feed === "tank" ? 0 : (op.intakePsi ?? null)) : null,
    dischargePsi: op.pressurePsi,
    flowGpm: known ? network.totalFlowGpm : 0,
    fillGpm: branch(FILL_ID)?.flowGpm ?? 0,
    outlets: rig.lay.discharges.map((d) => outletReading(d, c, branch(d.id!))),
    limit: known ? (op.status === "limited" ? "speed" : null) : op.poolLimit || op.hydrantLimit ? "supply" : "curve",
  };
}

/** The column of four lights: each is a quarter, and the last one goes out with the last gallon. */
export const tankLights = (rig: Rig, tankGal: number) => Math.ceil((4 * tankGal) / rig.tankGal - 1e-9);

// ── What the clock does ─────────────────────────────────────────────────────

export function tickLevels(rig: Rig, c: Controls, levels: Levels, reading: PanelReading, dtSec: number): Levels {
  const net = reading.fillGpm - (reading.feed === "tank" ? reading.flowGpm : 0);
  const blocked = primeBlock(c);
  // A draft holds while its intake is open; out of gear, an open outlet lets the air back in.
  const lost = c.supply !== "pool" || !c.intakeValve || (!c.inGear && blocked === "outlet-open");
  const primed = levels.prime >= 1;
  const prime = lost ? 0 : primed ? 1
    : levels.priming && !blocked ? Math.min(1, levels.prime + dtSec / PRIME_SECONDS)
    : Math.max(0, levels.prime - dtSec / PRIME_SECONDS);
  const churning = c.inGear && reading.feed !== null && reading.flowGpm < 1;
  return {
    tankGal: clamp(levels.tankGal + (net * dtSec) / SECONDS_PER_MINUTE, 0, rig.tankGal),
    prime,
    priming: levels.priming && prime < 1,
    churnSec: churning ? levels.churnSec + dtSec : 0,
    elapsedSec: levels.elapsedSec + dtSec,
  };
}

/** The lay as the operator left it, to look at in `Tendida`: a governor at the pressure they reached. */
export function layFromPanel(rig: Rig, c: Controls, levels: Levels, reading: PanelReading): Scenario {
  const feed = reading.feed;
  const lay = layFor(rig, { ...c, tankFill: 0 }, feed ?? "tank", { curve: rig.curve, mode: "pressure", speedRpm: rig.curve.referenceRpm }, Math.round(reading.dischargePsi ?? 0));
  return { ...lay, source: { ...lay.source, tank: { capacityGal: rig.tankGal, remainingGal: Math.round(levels.tankGal) } } };
}

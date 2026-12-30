import { shaftRpmFor, type PumpConfig } from "../hydraulics/pump.ts";
import { branchesOf, endBoreIn, resolvedNozzle, withElementIds, type ParsedScenario, type Scenario, type ScenarioBranch, type ScenarioDischarge } from "../hydraulics/scenario.ts";
import { solveScenarioTreeWithTank, type ScenarioTreeResult, type TreeSegmentResult } from "../hydraulics/solve.ts";
import type { MethodId } from "../hydraulics/references.ts";
import type { PoolSupply } from "../hydraulics/pool.ts";
import { feetToMeters, SECONDS_PER_MINUTE } from "../hydraulics/units.ts";
import { leafPaths } from "./commands/branch.ts";
import { runIntent, type Intent } from "./commands/intents.ts";

/**
 * The truck behind every screen (UX.md §12, MODEL.md §3.8, ARCHITECTURE.md
 * §5.5). The document says what the lay is and what the pump is set to: valves,
 * nozzles, water, pressure or speed. `Machine` is what it has no word for: the
 * pump in gear, the valves that let water in, an engine at idle, the tank fill.
 * `solveTruck` puts both in the one solver, and `Tendida`, `3D`, `Panel de
 * bomba` and `Operar` all read that answer. A machine that is simply running
 * changes nothing: the lay reads as it always did.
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
export type Machine = {
  inGear: boolean;
  tankValve: boolean;
  intakeValve: boolean;
  /** Engine rpm under what the lay's pump setting covers, idle included; null when that setting rules. */
  lowRpm: number | null;
  /** From the pump back to the tank, 0 to 1. */
  tankFill: number;
  /** The valve of a lay with a single hose, 0 to 1: the document gives valves to the outlets of a truck. */
  lineGate: number;
};
/** What the clock moves beside the tank's level. */
export type Flux = {
  /** 0 to 1: how much of the suction the primer has filled. */
  prime: number;
  priming: boolean;
  /** How long the pump has turned without moving water. */
  churnSec: number;
};

export const waterOf = ({ source }: Scenario): SupplyKind => (source.hydrant ? "hydrant" : source.pool ? "pool" : "none");
/** The way in for the lay's own water: an open tank, or an open intake. */
export const openWater = (scenario: Scenario) => ({ tankValve: waterOf(scenario) === "none", intakeValve: waterOf(scenario) !== "none" });
/** Working as the lay says: how a lay opens, and what the other screens take for granted. */
export const running = (scenario: Scenario): Machine => ({ inGear: true, ...openWater(scenario), lowRpm: null, tankFill: 0, lineGate: 1 });
export const flowing = (scenario: Scenario): Flux => ({ prime: scenario.source.pool ? 1 : 0, priming: false, churnSec: 0 });
export const COLD: Machine = { inGear: false, tankValve: false, intakeValve: false, lowRpm: ENGINE.idleRpm, tankFill: 0, lineGate: 0 };
export const STILL: Flux = { prime: 0, priming: false, churnSec: 0 };

/** The panel's view of both: a lens, written back by `write`. */
export type Controls = {
  inGear: boolean;
  mode: "rpm" | "pressure";
  engineRpm: number;
  setPsi: number;
  tankValve: boolean;
  /** What the crew has connected to the intake. */
  supply: SupplyKind;
  intakeValve: boolean;
  tankFill: number;
  /** Each outlet's valve, 0 to 1, by its id. */
  gates: Readonly<Record<string, number>>;
  /** The crew at the end of each outlet has its nozzle open. */
  nozzles: Readonly<Record<string, boolean>>;
};

/** The id of the one outlet of a lay with a single hose. */
export const ONLY_LINE = "line";
type Outlet = { id: string; name: string; sizeIn: number; branch: Scenario | ScenarioDischarge };
export const outletsOf = (scenario: Scenario): Outlet[] => scenario.discharges
  ? scenario.discharges.map((d) => ({ id: d.id!, name: d.name.replace(" · ", " "), sizeIn: d.outletSizeIn, branch: d }))
  : [{ id: ONLY_LINE, name: scenario.name, sizeIn: scenario.source.outletSizeIn ?? firstBoreIn(scenario), branch: scenario }];
const firstBoreIn = (scenario: Scenario) => endBoreIn(scenario.sections.slice(0, 1));
/** The nozzles an outlet's crews hold, as paths into the lay. */
const nozzlesOf = (scenario: Scenario, outlet: string) =>
  leafPaths(scenario).filter((path) => !scenario.discharges || path[0] === outlet).map((path) => {
    let at: Scenario | ScenarioBranch = scenario;
    for (const id of path) at = branchesOf(at).find((b) => b.id === id)!;
    return { path, open: at.nozzle.open, held: at.sections.length > 0 };
  }).filter((n) => n.held);

export function controlsOf(scenario: Scenario, machine: Machine): Controls {
  const pump = scenario.source.pump;
  const outlets = outletsOf(scenario);
  const { inGear, tankValve, intakeValve, tankFill, lowRpm } = machine;
  return {
    inGear, tankValve, intakeValve, tankFill,
    mode: lowRpm !== null || pump?.mode === "rpm" ? "rpm" : "pressure",
    engineRpm: lowRpm ?? Math.max(ENGINE.idleRpm, (pump?.speedRpm ?? 0) / GEAR_RATIO),
    setPsi: scenario.source.pressurePsi,
    supply: waterOf(scenario),
    gates: Object.fromEntries(outlets.map(({ id, branch }) => [id, "outletSizeIn" in branch ? (branch.open ? (branch.opening ?? 1) : 0) : machine.lineGate])),
    nozzles: Object.fromEntries(outlets.map(({ id }) => [id, nozzlesOf(scenario, id).some((n) => n.open)])),
  };
}

/** What moving the controls changes: edits of the lay, run like any other, and the rest of the truck. */
export function write(scenario: Scenario, machine: Machine, next: Controls): { intents: Intent[]; machine: Machine } {
  const now = controlsOf(scenario, machine);
  const intents: Intent[] = [];
  const { inGear, tankValve, intakeValve, tankFill } = next;
  const to: Machine = { ...machine, inGear, tankValve, intakeValve, tankFill };
  if (next.supply !== now.supply) intents.push({ kind: "set-water-source", source: next.supply === "none" ? "tank" : next.supply });
  const pump = scenario.source.pump;
  if (pump && (next.mode !== now.mode || next.setPsi !== now.setPsi || next.engineRpm !== now.engineRpm)) {
    const shaft = next.engineRpm * GEAR_RATIO;
    to.lowRpm = next.mode === "rpm" && shaft < pump.curve.minRpm ? next.engineRpm : null;
    if (to.lowRpm === null) {
      if (next.mode === "pressure" && next.setPsi !== now.setPsi) intents.push({ kind: "set-source-pressure", pressurePsi: next.setPsi });
      if (next.mode === "rpm" && shaft !== pump.speedRpm) intents.push({ kind: "set-pump-speed", speedRpm: shaft });
      if (next.mode !== pump.mode) intents.push({ kind: "set-pump-mode", mode: next.mode });
    }
  }
  for (const [id, opening] of Object.entries(next.gates)) if (opening !== now.gates[id]) {
    if (scenario.discharges) intents.push({ kind: "set-gate-opening", path: [id], opening });
    else to.lineGate = opening;
  }
  for (const [id, open] of Object.entries(next.nozzles)) if (open !== now.nozzles[id]) {
    for (const { path } of nozzlesOf(scenario, id)) intents.push({ kind: "set-nozzle-open", line: path, open });
  }
  return { intents, machine: to };
}

/** The lay after those edits; one that does not apply is left out. */
export const edited = (scenario: Scenario, intents: readonly Intent[]): ParsedScenario =>
  withElementIds(intents.reduce((lay, intent) => { const out = runIntent(lay, intent); return out.ok && out.scenario ? out.scenario : lay; }, scenario));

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
      if (controls.intakeValve && controls.supply !== "none" && action.supply !== controls.supply) return "intake-open";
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
  limit: "no-water" | "speed" | "idle" | "supply" | "curve" | null;
};

export const staticLiftPsi = (pool: PoolSupply) => -pool.liftM / feetToMeters(1) / FT_OF_WATER_PER_PSI;

/** Water in the tank, and in the suction: the only things a solution needs from the clock. */
export type Water = { wet: boolean; primed: boolean };
export function feedOf(scenario: Scenario, machine: Machine, { wet, primed }: Water): Feed {
  const connected = waterOf(scenario);
  if (machine.intakeValve && connected === "hydrant") return "hydrant";
  if (machine.tankValve && wet) return "tank";
  if (machine.intakeValve && connected === "pool" && primed) return "pool";
  return null;
}

/** Out of gear the impeller adds nothing: a flat curve at next to no pressure. */
const IDLE_IMPELLER: PumpConfig = {
  mode: "rpm", speedRpm: 1,
  curve: { id: "out-of-gear", referenceRpm: 1, minRpm: 1, maxRpm: 1, points: [{ flowGpm: 0, pressurePsi: 1e-6 }, { flowGpm: 5000, pressurePsi: 1e-6 }] },
};
const gateOf = (opening: number) => ({ open: opening > 0, opening: opening > 0 && opening < 1 ? opening : undefined });

export type Truck = {
  /** The lay's answer, as every screen reads it. */
  solution: ScenarioTreeResult;
  /** The lay with the water that is feeding it now. */
  scenario: Scenario;
  feed: Feed;
  engineRpm: number;
  fillGpm: number;
  /** The pump turns slower than it was asked to, or cannot be asked: idle is the least it does. */
  atIdle: boolean;
};

/** The valves the document has no place for, as outlets of the same solve. */
function withValves(scenario: Scenario, machine: Machine): { lay: Scenario; wrapped: boolean } {
  const wrapped = !scenario.discharges && (machine.tankFill > 0 || machine.lineGate < 1);
  if (!wrapped && machine.tankFill <= 0) return { lay: scenario, wrapped };
  const { outletSizeIn, fittings, ...source } = scenario.source;
  const discharges: ScenarioDischarge[] = wrapped ? [{
    id: ONLY_LINE, name: scenario.name, outletSizeIn: outletSizeIn ?? firstBoreIn(scenario), ...(fittings && { fittings }),
    sections: scenario.sections, nozzle: scenario.nozzle, ...(scenario.wye && { wye: scenario.wye }), ...gateOf(machine.lineGate),
  }] : [...scenario.discharges!];
  if (machine.tankFill > 0) {
    discharges.push({
      id: FILL_ID, name: FILL_ID, outletSizeIn: FILL_BORE_IN, sections: [], ...gateOf(machine.tankFill),
      nozzle: { id: `${FILL_ID}-end`, design: "open-end", specId: "open-end", kind: "fixed-orifice", settingsGpm: [], ratedFlowGpm: 1, ratedPressurePsi: 50, open: true, pattern: 0, aimDeg: 0 },
    });
  }
  if (!wrapped) return { lay: { ...scenario, discharges }, wrapped };
  const { wye: _, ...rest } = scenario;
  return { lay: { ...rest, sections: [], nozzle: { ...scenario.nozzle, id: `${ONLY_LINE}-manifold`, open: false }, source, discharges }, wrapped };
}

/** The answer in the shape of the lay that was asked about, without the outlets added to ask. */
function withoutValves(solution: ScenarioTreeResult, wrapped: boolean): { solution: ScenarioTreeResult; fillGpm: number } {
  const { root } = solution;
  const fillGpm = root.branches.find((b) => b.id === FILL_ID)?.flowGpm ?? 0;
  const branches = root.branches.filter((b) => b.id !== FILL_ID);
  const line = wrapped ? branches[0] : undefined;
  if (!line) return { solution: { ...solution, root: { ...root, branches } }, fillGpm };
  const issues = solution.issues.map((i) => (i.segmentId === ONLY_LINE ? { ...i, segmentId: null } : i));
  return { solution: { ...solution, issues, root: { ...line, id: null, result: { ...line.result, pump: root.result.pump } } }, fillGpm };
}

export function solveTruck(scenario: Scenario, machine: Machine, water: Water, methodId: MethodId = scenario.methodId): Truck {
  const pump = scenario.source.pump;
  const feed = feedOf(scenario, machine, water);
  const own: Feed = waterOf(scenario) === "none" ? "tank" : (waterOf(scenario) as Feed);
  const tank = water.wet ? null : 0;
  // An ideal source has no truck behind it.
  if (!pump) return { solution: solveScenarioTreeWithTank(scenario, tank, methodId), scenario, feed: own, engineRpm: 0, fillGpm: 0, atIdle: false };

  const curve = { ...pump.curve, minRpm: Math.min(pump.curve.minRpm, ENGINE.idleRpm * GEAR_RATIO) };
  const { lay, wrapped } = withValves(scenario, machine);
  const from = (source: Feed, set: PumpConfig): Scenario => ({
    ...lay, source: { ...lay.source, pump: set, hydrant: source === "hydrant" ? scenario.source.hydrant : undefined, pool: source === "pool" ? scenario.source.pool : undefined },
  });
  const answer = (asked: Scenario, engineRpm: number, atIdle = false): Truck => {
    const { solution, fillGpm } = withoutValves(solveScenarioTreeWithTank(asked, asked.source.hydrant || asked.source.pool || water.wet ? null : 0, methodId), wrapped);
    return { solution, scenario: { ...scenario, source: { ...scenario.source, hydrant: asked.source.hydrant, pool: asked.source.pool } }, feed, engineRpm, fillGpm, atIdle };
  };
  const throttle = machine.lowRpm ?? (pump.mode === "rpm" ? Math.max(ENGINE.idleRpm, pump.speedRpm / GEAR_RATIO) : ENGINE.idleRpm);

  // Out of gear only a hydrant's own pressure goes through; without water a pump gives nothing.
  if (!machine.inGear) {
    return feed === "hydrant" ? answer(from(feed, IDLE_IMPELLER), ENGINE.idleRpm) : answer(from("tank", { curve, mode: "rpm", speedRpm: 0 }), ENGINE.idleRpm);
  }
  // An empty tank is said as such; a pump whose valves are shut is only a pump at zero.
  if (!feed) return answer(from("tank", machine.tankValve ? pump : { curve, mode: "rpm", speedRpm: 0 }), throttle);
  if (machine.lowRpm !== null) return answer(from(feed, { curve, mode: "rpm", speedRpm: machine.lowRpm * GEAR_RATIO }), machine.lowRpm);
  const held = answer(from(feed, pump), throttle);
  if (pump.mode === "rpm") return held;
  const op = held.solution.root.result.pump;
  // The hydrant alone gives more than the set point.
  if (op?.hydrantLimit === "below-inlet") return answer(from(feed, { curve, mode: "rpm", speedRpm: ENGINE.idleRpm * GEAR_RATIO }), ENGINE.idleRpm, true);
  if (op?.pressurePsi == null || op.flowGpm === null) return { ...held, engineRpm: curve.maxRpm / GEAR_RATIO };
  const shaft = shaftRpmFor(curve, op.flowGpm, Math.max(0, op.pressurePsi - (op.intakePsi ?? 0))) ?? curve.maxRpm;
  return { ...held, engineRpm: Math.max(ENGINE.idleRpm, shaft / GEAR_RATIO) };
}

type Leaf = { psi: number | null; ratedPsi: number; ratedGpm: number };
function leavesOf(branch: Scenario | ScenarioBranch, reading: TreeSegmentResult | undefined): Leaf[] {
  const next = branchesOf(branch);
  if (next.length) return next.flatMap((b) => leavesOf(b, reading?.branches.find((r) => r.id === b.id)));
  if (!branch.sections.length) return [];
  const rated = resolvedNozzle(branch.sections, branch.nozzle);
  return [{ psi: reading && reading.flowGpm > 0 ? reading.outletPressurePsi : null, ratedPsi: rated.ratedPressurePsi, ratedGpm: rated.ratedFlowGpm }];
}

function outletReading({ id, name, sizeIn, branch }: Outlet, c: Controls, reading: TreeSegmentResult | undefined): OutletReading {
  const opening = c.gates[id] ?? 0;
  const nozzleOpen = c.nozzles[id] ?? true;
  const empty = !branch.sections.length;
  const flowGpm = opening > 0 ? (reading?.flowGpm ?? 0) : 0;
  const leaves = leavesOf(branch, reading);
  const off = (l: Leaf) => (l.psi === null ? -1 : Math.abs(l.psi / l.ratedPsi - 1));
  // Past a wye, a shut line says nothing about the ones that flow.
  const worst = leaves.reduce<Leaf | undefined>((a, l) => (!a || off(l) > off(a) ? l : a), undefined);
  const ratio = worst?.psi == null ? 0 : worst.psi / worst.ratedPsi;
  const stream: Stream = empty ? (flowGpm > 0 ? "spilling" : "shut")
    : !nozzleOpen ? "shut"
    : flowGpm <= 0 || ratio <= 0 ? "dry"
    : ratio < STREAM.weak ? "weak" : ratio > STREAM.hard ? "hard" : "good";
  return {
    id, name, sizeIn, opening, empty, nozzleOpen,
    psi: opening > 0 ? (reading?.inletPressurePsi ?? 0) : 0, flowGpm, stream,
    nozzlePsi: worst?.psi ?? null, ratedPsi: worst?.ratedPsi ?? 0, ratedGpm: leaves.reduce((sum, l) => sum + l.ratedGpm, 0),
  };
}

export function readPanel(scenario: Scenario, machine: Machine, truck: Truck): PanelReading {
  const c = controlsOf(scenario, machine);
  const { root } = truck.solution;
  const op = root.result.pump;
  const known = !!op && op.pressurePsi !== null && truck.feed !== null;
  const dry = truck.feed === null;
  const of = (id: string) => (!known ? undefined : scenario.discharges ? root.branches.find((b) => b.id === id) : root);
  return {
    feed: truck.feed, engineRpm: truck.engineRpm, shaftRpm: machine.inGear ? truck.engineRpm * GEAR_RATIO : 0,
    intakePsi: dry || truck.feed === "tank" ? 0 : known ? (op.intakePsi ?? null) : null,
    dischargePsi: dry ? 0 : (op?.pressurePsi ?? null),
    flowGpm: known ? (op.flowGpm ?? 0) : 0,
    fillGpm: known ? truck.fillGpm : 0,
    outlets: outletsOf(scenario).map((o) => outletReading(o, c, of(o.id))),
    limit: dry ? (machine.inGear ? "no-water" : null)
      : known ? (op.status === "limited" ? "speed" : truck.atIdle ? "idle" : null)
      : op?.poolLimit || op?.hydrantLimit ? "supply" : "curve",
  };
}

/** The column of four lights: each is a quarter, and the last one goes out with the last gallon. No tank is a full one. */
export const tankLights = (tankGal: number | null, capacityGal: number) => (tankGal === null ? 4 : Math.ceil((4 * tankGal) / capacityGal - 1e-9));

// ── What the clock does ─────────────────────────────────────────────────────

/** What leaves the tank, gpm: under zero while it fills, null when the lay has no answer or no tank to read. */
export function tankOutGpm(truck: Truck): number | null {
  if (!truck.scenario.source.tank) return null;
  const { root, balanced, totalFlowGpm } = truck.solution;
  const op = root.result.pump;
  if (op?.status === "empty") return 0;
  if (op ? op.pressurePsi === null : !balanced) return null;
  return (truck.feed === "tank" ? (op?.flowGpm ?? totalFlowGpm) : 0) - truck.fillGpm;
}

export function tickFlux(scenario: Scenario, machine: Machine, flux: Flux, reading: PanelReading, dtSec: number): Flux {
  const c = controlsOf(scenario, machine);
  const blocked = primeBlock(c);
  // A draft holds while its intake is open; out of gear, an open outlet lets the air back in.
  const lost = c.supply !== "pool" || !c.intakeValve || (!c.inGear && blocked === "outlet-open");
  const prime = lost ? 0 : flux.prime >= 1 ? 1
    : flux.priming && !blocked ? Math.min(1, flux.prime + dtSec / PRIME_SECONDS)
    : Math.max(0, flux.prime - dtSec / PRIME_SECONDS);
  const churning = c.inGear && reading.feed !== null && reading.flowGpm < 1;
  return { prime, priming: flux.priming && prime < 1, churnSec: churning ? flux.churnSec + dtSec : 0 };
}

export const tickTank = (gal: number | null, capacityGal: number, outGpm: number | null, dtSec: number): number | null =>
  gal === null || outGpm === null ? gal : clamp(gal - (outGpm * dtSec) / SECONDS_PER_MINUTE, 0, capacityGal);

/**
 * The truck after an edit made anywhere else (another screen, an undo): water
 * changed under an open valve comes in by its own way, and a pump that is
 * given a pressure or a speed leaves idle for it.
 */
export function follow(before: Scenario, after: Scenario, machine: Machine, flux: Flux): { machine: Machine; flux: Flux } {
  const [was, is] = [before.source, after.source];
  if (!was.pump !== !is.pump) return { machine: running(after), flux: flowing(after) };
  const set = was.pressurePsi !== is.pressurePsi || was.pump?.mode !== is.pump?.mode || was.pump?.speedRpm !== is.pump?.speedRpm;
  const next = set && machine.lowRpm !== null ? { ...machine, lowRpm: null } : machine;
  const connected = waterOf(before);
  if (connected === waterOf(after) || !(connected === "none" ? next.tankValve : next.intakeValve)) return { machine: next, flux };
  return { machine: { ...next, ...openWater(after) }, flux: flowing(after) };
}

/** Why the lay does not read as it is set, for the screens without the truck's controls; null when it simply runs. */
export type Held = "out-of-gear" | "no-water" | "other-water" | "low-engine" | "hydrant-over" | "valve" | "filling";
export function heldBy(scenario: Scenario, machine: Machine, truck: Truck): Held | null {
  if (!scenario.source.pump) return null;
  const connected = waterOf(scenario);
  if (!machine.inGear) return "out-of-gear";
  // An empty tank says so by itself.
  if (!truck.feed) return machine.tankValve && connected === "none" ? null : "no-water";
  if (truck.feed !== (connected === "none" ? "tank" : connected)) return "other-water";
  if (machine.lowRpm !== null) return "low-engine";
  if (truck.atIdle) return "hydrant-over";
  if (!scenario.discharges && machine.lineGate < 1) return "valve";
  return machine.tankFill > 0 ? "filling" : null;
}

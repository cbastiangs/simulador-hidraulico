import { frictionLossPsi } from "./line.ts";
import { ratingOf, valvePartialResistance } from "./nozzle.ts";
import type { PoolSupply } from "./pool.ts";
import type { PumpConfig } from "./pump.ts";
import { METHODS, type FittingKind, type Method, type MethodId } from "./references.ts";
import {
  branchesOf, endBoreIn, fittingsAt, isAuto, jointsOf,
  type Scenario, type ScenarioBranch, type ScenarioDischarge,
} from "./scenario.ts";
import type { Fitting } from "./series.ts";
import type { HydrantSupply } from "./supply.ts";
import type { Tank } from "./tank.ts";
import type { WyeDevice } from "./catalog.ts";

/**
 * What the solver reads (ARCHITECTURE.md §5.3): a parsed scenario compiled
 * once for one method. Derived adapters, resolved nozzle ratings and the
 * method's allowances are settled here; drawing annotations (`runM`,
 * `headingDeg`, `lengthFree`, `floorHeightM`, `pattern`, `aimDeg`) are left behind. Every
 * part keeps its document id, so a reading can be traced back to it.
 *
 * Only a one-source diverging tree is supported (MODEL.md §2). A general
 * network (siamese, relay) will be a different `compile` output and solver;
 * nothing past this file reads the document's shape.
 */
export type NetworkSegment = {
  /** The branch or discharge id; null for the root (the pump, or the single line). */
  id: string | null;
  sectionIds: string[];
  nozzleId: string;
  wyeId?: string;
  sections: { lengthM: number; frictionCoefficient: number; endElevationM: number }[];
  /** The resolved nozzle law; on a segment with a wye, inactive. */
  nozzle: {
    kind: "fixed-orifice" | "automatic";
    ratedFlowGpm: number;
    ratedPressurePsi: number;
    minFlowGpm?: number;
    maxFlowGpm?: number;
    open: boolean;
  };
  wye?: { device: WyeDevice };
  /** Height of the segment's inlet and outlet above the source, metres. */
  start: number;
  end: number;
  highest: number;
  /** Σ friction at 1 gpm: the segment's hose loss is resistance · Q². */
  resistance: number;
  /** Partial discharge/gate valve opening in [0, 1], bore (in), and quadratic resistance (psi/gpm²). */
  valveOpening: number;
  valveBoreIn: number;
  valveResistance: number;
  fittings: Fitting[];
  /** The fixed allowances of its fittings and wye, psi, while water flows. */
  fixed: number;
  /** The stepped allowance added above the method's step flow, psi. */
  step: number;
  /** Its gate (a wye outlet or discharge) is shut. */
  shut: boolean;
  /** The first joint a manual-mode adapter is missing at, or null. */
  missingAt: number | null;
  children: NetworkSegment[];
};

export type Network = {
  methodId: MethodId;
  method: Method;
  source: {
    pressurePsi: number;
    pump?: PumpConfig;
    tank?: Tank;
    hydrant?: HydrantSupply;
    pool?: PoolSupply;
  };
  root: NetworkSegment;
};

/** Compiles a parsed scenario for one method. Pure; no parsing, no solving. */
export function compile(scenario: Scenario, methodId: MethodId = scenario.methodId): Network {
  const method = METHODS[methodId];
  if (!method) throw new RangeError("Unknown hydraulic method");
  const auto = isAuto(scenario);
  const allowanceOf = (kind: FittingKind | "wye") => kind === "wye" ? method.wyeLossPsi : method.fittingLossPsi?.[kind];

  function segment(s: Scenario | ScenarioBranch, start: number, id: string | null): NetworkSegment {
    const isRoot = id === null;
    const discharge = !isRoot && "outletSizeIn" in s ? s as ScenarioDischarge : undefined;
    const list = jointsOf(s, isRoot ? scenario.source : { outletSizeIn: discharge?.outletSizeIn, fittings: discharge?.fittings }, auto);
    // The pump manifold (a root with discharges) has no hose and no fittings of its own.
    const fittings = isRoot && scenario.discharges ? [] : fittingsAt(list);
    const kinds: (FittingKind | "wye")[] = [...fittings.map((f) => f.kind), ...(s.wye ? ["wye" as const] : [])];
    const fixed = kinds.reduce((sum, kind) => sum + (allowanceOf(kind) ?? 0), 0);
    const step = kinds.reduce((sum, kind) => sum + (allowanceOf(kind) == null ? method.fittingStep?.lossPsi ?? 0 : 0), 0);
    const rating = ratingOf(s.nozzle, s.sections.length ? endBoreIn(s.sections) : discharge?.outletSizeIn ?? endBoreIn([]));
    // An empty wye outlet has no hose: it sits at the junction's height.
    const end = s.sections.at(-1)?.endElevationM ?? start;
    const missing = isRoot && scenario.discharges ? undefined : list.find((j) => j.missing);
    const open = "open" in s ? s.open : true;
    const valveOpening = !open ? 0 : ("opening" in s && s.opening !== undefined ? s.opening : 1);
    const valveBoreIn = discharge?.outletSizeIn ?? 1.5;
    const valveResistance = valveOpening > 0 && valveOpening < 1 ? valvePartialResistance(valveOpening, valveBoreIn) : 0;
    const isAutoNozzle = s.nozzle.design === "fog" && s.nozzle.kind === "automatic" && s.nozzle.minFlowGpm !== undefined && s.nozzle.maxFlowGpm !== undefined;
    return {
      id,
      sectionIds: s.sections.map((x) => x.id!),
      nozzleId: s.nozzle.id!,
      ...(s.wye ? { wyeId: s.wye.id!, wye: { device: s.wye.device } } : {}),
      sections: s.sections.map(({ lengthM, frictionCoefficient, endElevationM }) => ({ lengthM, frictionCoefficient, endElevationM })),
      nozzle: isAutoNozzle
        ? {
            kind: "automatic",
            ratedFlowGpm: s.nozzle.maxFlowGpm!,
            ratedPressurePsi: rating.ratedPressurePsi,
            minFlowGpm: s.nozzle.minFlowGpm!,
            maxFlowGpm: s.nozzle.maxFlowGpm!,
            open: s.nozzle.open,
          }
        : { kind: "fixed-orifice", ratedFlowGpm: rating.ratedFlowGpm, ratedPressurePsi: rating.ratedPressurePsi, open: s.nozzle.open },
      start, end,
      highest: Math.max(start, ...s.sections.map((x) => x.endElevationM)),
      resistance: s.sections.reduce((sum, x) => sum + frictionLossPsi(x, 1), 0),
      valveOpening,
      valveBoreIn,
      valveResistance,
      fittings, fixed, step,
      shut: valveOpening <= 0,
      missingAt: missing ? missing.index : null,
      children: branchesOf(s).map((child) => segment(child, end, child.id)),
    };
  }

  const { pressurePsi, pump, tank, hydrant, pool } = scenario.source;
  return {
    methodId, method,
    source: { pressurePsi, ...(pump && { pump }), ...(tank && { tank }), ...(hydrant && { hydrant }), ...(pool && { pool }) },
    root: segment(scenario, 0, null),
  };
}

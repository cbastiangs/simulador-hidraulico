import { solveGraphGga, type GraphSolution, type HydraulicGraph } from "../hydraulics/gga.ts";
import { scaledPumpCurve, WATEROUS_CX } from "../hydraulics/pump.ts";
import { HOSE_SIZES, type MethodId } from "../hydraulics/references.ts";

/**
 * Pure fireground network builders & diagnostics for the interactive "Redes"
 * lab (Act II.2): multi-pump relay pumping, siamese parallel feeds, and
 * dual-engine high-rise standpipes with Hazen–Williams steel risers & PRVs.
 *
 * Imports only `src/hydraulics/*`; zero Svelte or DOM dependencies.
 */

export type NetworkLabKind = "relay" | "siamese" | "standpipe";

export type RelayConfig = {
  methodId: MethodId;
  hydrantPsi: number;
  engine1Rpm: number;
  ldhSizeId: "4" | "5";
  ldhLengthM: number;
  ldhParallel: boolean;
  elevationM: number;
  engine2Mode: "governor" | "rpm";
  engine2TargetPsi: number;
  engine2Rpm: number;
  attack1Open: boolean;
  attack2Open: boolean;
  attack2RatingGpm: 250 | 500;
};

export type SiameseModelId = "ideal" | "humat-straight" | "humat-clapper";

/**
 * Measured Humat Rural Hitch K approximations derived from MODEL.md §9 [E12]:
 * - Straight box waterway: ~13 psi @ 1158 gpm -> K ≈ 1.0e-5 psi/gpm²
 * - Clapper waterway: ~45 psi @ 1158 gpm -> K ≈ 3.4e-5 psi/gpm²
 */
export const SIAMESE_K: Record<SiameseModelId, number> = {
  ideal: 1e-10,
  "humat-straight": 1.0e-5,
  "humat-clapper": 3.4e-5,
};

export type SiameseConfig = {
  methodId: MethodId;
  pumpPsi: number;
  hoseASizeId: string;
  hoseALengthM: number;
  hoseAOpen: boolean;
  hoseBSizeId: string;
  hoseBLengthM: number;
  hoseBOpen: boolean;
  siameseModel: SiameseModelId;
  monitorGpm: 500 | 750 | 1000;
  monitorPsi: 80 | 100;
};

export type StandpipeConfig = {
  methodId: MethodId;
  hydrantPsi: number;
  engine1Rpm: number;
  engine2On: boolean;
  engine2Rpm: number;
  floorNumber: number; // 2..25 (3 m/floor -> (floor - 1) * 3 m)
  riserDiameterIn: 4 | 6;
  riserWet: boolean; // true: C=120 wet steel, false: C=100 dry steel (NFPA 13/14)
  prvEnabled: boolean;
  prvSetPsi: number;
  attack1Open: boolean; // 15/16" smooth bore @ 50 psi (185 gpm)
  attack2Open: boolean; // 1-3/4" fog 150 gpm @ 75 psi
};

export const DEFAULT_RELAY: RelayConfig = {
  methodId: "physical",
  hydrantPsi: 45,
  engine1Rpm: 3000,
  ldhSizeId: "5",
  ldhLengthM: 300,
  ldhParallel: false,
  elevationM: 6,
  engine2Mode: "governor",
  engine2TargetPsi: 150,
  engine2Rpm: 3800,
  attack1Open: true,
  attack2Open: true,
  attack2RatingGpm: 500,
};

export const DEFAULT_SIAMESE: SiameseConfig = {
  methodId: "physical",
  pumpPsi: 160,
  hoseASizeId: "2-1/2",
  hoseALengthM: 60,
  hoseAOpen: true,
  hoseBSizeId: "2-1/2",
  hoseBLengthM: 60,
  hoseBOpen: true,
  siameseModel: "humat-straight",
  monitorGpm: 500,
  monitorPsi: 80,
};

export const DEFAULT_STANDPIPE: StandpipeConfig = {
  methodId: "physical",
  hydrantPsi: 40,
  engine1Rpm: 4200,
  engine2On: true,
  engine2Rpm: 4200,
  floorNumber: 12,
  riserDiameterIn: 6,
  riserWet: true,
  prvEnabled: true,
  prvSetPsi: 100,
  attack1Open: true,
  attack2Open: true,
};

function hoseC(sizeId: string): number {
  return HOSE_SIZES.find((h) => h.id === sizeId)?.frictionCoefficient ?? 2;
}

export type RelaySolved = {
  graph: HydraulicGraph;
  solution: GraphSolution;
  engine1DischargePsi: number | null;
  engine2IntakePsi: number | null;
  engine2DischargePsi: number | null;
  ldhFrictionPsi: number;
  relayFlowGpm: number;
  attack1Psi: number | null;
  attack1FlowGpm: number;
  attack2Psi: number | null;
  attack2FlowGpm: number;
  engine2Status: string;
  lowIntakeWarning: boolean;
  collapseWarning: boolean;
  belowInletWarning: boolean;
};

export function solveRelayNetwork(cfg: RelayConfig): RelaySolved {
  const cLdh = hoseC(cfg.ldhSizeId);
  const cx1 = scaledPumpCurve({ curve: WATEROUS_CX, mode: "rpm", speedRpm: cfg.engine1Rpm });
  const cx2 = scaledPumpCurve({
    curve: WATEROUS_CX,
    mode: "rpm",
    speedRpm: cfg.engine2Mode === "governor" ? WATEROUS_CX.maxRpm : cfg.engine2Rpm,
  });

  const links: HydraulicGraph["links"] = [
    { id: "e1", kind: "pump", from: "hydrant", to: "e1-dis", mode: "curve", curve: cx1 },
    { id: "ldh-a", kind: "hose", from: "e1-dis", to: "e2-in", frictionCoefficient: cLdh, lengthM: cfg.ldhLengthM },
    ...(cfg.ldhParallel
      ? [{ id: "ldh-b", kind: "hose" as const, from: "e1-dis", to: "e2-in", frictionCoefficient: cLdh, lengthM: cfg.ldhLengthM }]
      : []),
    {
      id: "e2",
      kind: "pump",
      from: "e2-in",
      to: "e2-dis",
      mode: cfg.engine2Mode === "governor" ? "governor" : "curve",
      curve: cx2,
      ...(cfg.engine2Mode === "governor" ? { targetDischargePsi: cfg.engine2TargetPsi } : {}),
    },
    { id: "att-1", kind: "hose", from: "e2-dis", to: "noz-1", frictionCoefficient: 2, lengthM: 45, closed: !cfg.attack1Open },
    { id: "att-2", kind: "hose", from: "e2-dis", to: "noz-2", frictionCoefficient: 2, lengthM: 45, closed: !cfg.attack2Open },
  ];

  const graph: HydraulicGraph = {
    methodId: cfg.methodId,
    nodes: [
      { id: "hydrant", kind: "reservoir", elevationM: 0, pressurePsi: cfg.hydrantPsi },
      { id: "e1-dis", kind: "junction", elevationM: 0 },
      { id: "e2-in", kind: "junction", elevationM: cfg.elevationM, allowNegativePressure: true },
      { id: "e2-dis", kind: "junction", elevationM: cfg.elevationM },
      {
        id: "noz-1",
        kind: "junction",
        elevationM: cfg.elevationM,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 250, ratedPressurePsi: 100, open: cfg.attack1Open },
      },
      {
        id: "noz-2",
        kind: "junction",
        elevationM: cfg.elevationM,
        nozzle: {
          kind: "fixed-orifice",
          ratedFlowGpm: cfg.attack2RatingGpm,
          ratedPressurePsi: cfg.attack2RatingGpm === 500 ? 80 : 100,
          open: cfg.attack2Open,
        },
      },
    ],
    links,
  };

  const solution = solveGraphGga(graph);
  const e1Dis = solution.nodes.get("e1-dis")?.pressurePsi ?? null;
  const e2In = solution.nodes.get("e2-in")?.pressurePsi ?? null;
  const e2Dis = solution.nodes.get("e2-dis")?.pressurePsi ?? null;
  const n1 = solution.nodes.get("noz-1");
  const n2 = solution.nodes.get("noz-2");
  const ldhA = solution.links.get("ldh-a");
  const e2Link = solution.links.get("e2");

  return {
    graph,
    solution,
    engine1DischargePsi: e1Dis,
    engine2IntakePsi: e2In,
    engine2DischargePsi: e2Dis,
    ldhFrictionPsi: ldhA?.headLossPsi ?? 0,
    relayFlowGpm: solution.links.get("e1")?.flowGpm ?? 0,
    attack1Psi: n1?.pressurePsi ?? null,
    attack1FlowGpm: n1?.nozzleFlowGpm ?? 0,
    attack2Psi: n2?.pressurePsi ?? null,
    attack2FlowGpm: n2?.nozzleFlowGpm ?? 0,
    engine2Status: e2Link?.pumpStatus ?? "stopped",
    lowIntakeWarning: e2In !== null && e2In < 20 && e2In >= 0,
    collapseWarning: e2In !== null && e2In < 0,
    belowInletWarning: e2Link?.pumpStatus === "below-inlet",
  };
}

export type SiameseSolved = {
  graph: HydraulicGraph;
  solution: GraphSolution;
  flowAGpm: number;
  flowBGpm: number;
  shareAPct: number;
  shareBPct: number;
  preSiamesePsi: number | null;
  siameseLossPsi: number;
  monitorPsi: number | null;
  monitorFlowGpm: number;
};

export function solveSiameseNetwork(cfg: SiameseConfig): SiameseSolved {
  const graph: HydraulicGraph = {
    methodId: cfg.methodId,
    nodes: [
      { id: "pump", kind: "reservoir", elevationM: 0, pressurePsi: cfg.pumpPsi },
      { id: "merge", kind: "junction", elevationM: 0 },
      {
        id: "monitor",
        kind: "junction",
        elevationM: 0,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: cfg.monitorGpm, ratedPressurePsi: cfg.monitorPsi, open: true },
      },
    ],
    links: [
      {
        id: "hose-a",
        kind: "hose",
        from: "pump",
        to: "merge",
        frictionCoefficient: hoseC(cfg.hoseASizeId),
        lengthM: cfg.hoseALengthM,
        closed: !cfg.hoseAOpen,
      },
      {
        id: "hose-b",
        kind: "hose",
        from: "pump",
        to: "merge",
        frictionCoefficient: hoseC(cfg.hoseBSizeId),
        lengthM: cfg.hoseBLengthM,
        closed: !cfg.hoseBOpen,
      },
      {
        id: "siamese",
        kind: "appliance",
        from: "merge",
        to: "monitor",
        loss: { kind: "k", kPsiPerGpm2: SIAMESE_K[cfg.siameseModel] },
      },
    ],
  };

  const solution = solveGraphGga(graph);
  const flowA = solution.links.get("hose-a")?.flowGpm ?? 0;
  const flowB = solution.links.get("hose-b")?.flowGpm ?? 0;
  const total = flowA + flowB;
  const merge = solution.nodes.get("merge");
  const mon = solution.nodes.get("monitor");
  const siam = solution.links.get("siamese");

  return {
    graph,
    solution,
    flowAGpm: flowA,
    flowBGpm: flowB,
    shareAPct: total > 0 ? (flowA / total) * 100 : 0,
    shareBPct: total > 0 ? (flowB / total) * 100 : 0,
    preSiamesePsi: merge?.pressurePsi ?? null,
    siameseLossPsi: siam?.headLossPsi ?? 0,
    monitorPsi: mon?.pressurePsi ?? null,
    monitorFlowGpm: mon?.nozzleFlowGpm ?? 0,
  };
}

export type StandpipeSolved = {
  graph: HydraulicGraph;
  solution: GraphSolution;
  elevationM: number;
  engine1FlowGpm: number;
  engine1Status: string;
  engine2FlowGpm: number;
  engine2Status: string;
  fdcPsi: number | null;
  riserTopPsi: number | null;
  riserFrictionPsi: number;
  outletPsi: number | null;
  prvStatus: string;
  attack1Psi: number | null;
  attack1FlowGpm: number;
  attack2Psi: number | null;
  attack2FlowGpm: number;
  totalFlowGpm: number;
};

export function solveStandpipeNetwork(cfg: StandpipeConfig): StandpipeSolved {
  const elevationM = Math.max(0, (cfg.floorNumber - 1) * 3);
  const cx1 = scaledPumpCurve({ curve: WATEROUS_CX, mode: "rpm", speedRpm: cfg.engine1Rpm });
  const cx2 = scaledPumpCurve({ curve: WATEROUS_CX, mode: "rpm", speedRpm: cfg.engine2Rpm });

  const graph: HydraulicGraph = {
    methodId: cfg.methodId,
    nodes: [
      { id: "hyd-1", kind: "reservoir", elevationM: 0, pressurePsi: cfg.hydrantPsi },
      { id: "hyd-2", kind: "reservoir", elevationM: 0, pressurePsi: cfg.hydrantPsi },
      { id: "e1-dis", kind: "junction", elevationM: 0 },
      { id: "e2-dis", kind: "junction", elevationM: 0 },
      { id: "fdc", kind: "junction", elevationM: 0 },
      { id: "riser-top", kind: "junction", elevationM },
      { id: "floor-outlet", kind: "junction", elevationM },
      {
        id: "att-1",
        kind: "junction",
        elevationM,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 185, ratedPressurePsi: 50, open: cfg.attack1Open },
      },
      {
        id: "att-2",
        kind: "junction",
        elevationM,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 150, ratedPressurePsi: 75, open: cfg.attack2Open },
      },
    ],
    links: [
      { id: "p1", kind: "pump", from: "hyd-1", to: "e1-dis", mode: "curve", curve: cx1 },
      { id: "p2", kind: "pump", from: "hyd-2", to: "e2-dis", mode: "curve", curve: cx2, closed: !cfg.engine2On },
      { id: "fdc-1", kind: "hose", from: "e1-dis", to: "fdc", frictionCoefficient: 0.8, lengthM: 30 },
      { id: "fdc-2", kind: "hose", from: "e2-dis", to: "fdc", frictionCoefficient: 0.8, lengthM: 30, closed: !cfg.engine2On },
      {
        id: "riser",
        kind: "pipe-hw",
        from: "fdc",
        to: "riser-top",
        cFactor: cfg.riserWet ? 120 : 100,
        diameterIn: cfg.riserDiameterIn,
        lengthM: Math.max(3, elevationM),
      },
      cfg.prvEnabled
        ? { id: "prv", kind: "prv", from: "riser-top", to: "floor-outlet", setPressurePsi: cfg.prvSetPsi }
        : { id: "prv", kind: "appliance", from: "riser-top", to: "floor-outlet", loss: { kind: "k", kPsiPerGpm2: 1e-10 } },
      { id: "pack-1", kind: "hose", from: "floor-outlet", to: "att-1", frictionCoefficient: 15.5, lengthM: 45, closed: !cfg.attack1Open },
      { id: "pack-2", kind: "hose", from: "floor-outlet", to: "att-2", frictionCoefficient: 15.5, lengthM: 45, closed: !cfg.attack2Open },
    ],
  };

  const solution = solveGraphGga(graph);
  const p1 = solution.links.get("p1");
  const p2 = solution.links.get("p2");
  const riser = solution.links.get("riser");
  const prv = solution.links.get("prv");
  const a1 = solution.nodes.get("att-1");
  const a2 = solution.nodes.get("att-2");

  return {
    graph,
    solution,
    elevationM,
    engine1FlowGpm: p1?.flowGpm ?? 0,
    engine1Status: p1?.pumpStatus ?? "stopped",
    engine2FlowGpm: p2?.flowGpm ?? 0,
    engine2Status: p2?.pumpStatus ?? "stopped",
    fdcPsi: solution.nodes.get("fdc")?.pressurePsi ?? null,
    riserTopPsi: solution.nodes.get("riser-top")?.pressurePsi ?? null,
    riserFrictionPsi: riser?.headLossPsi ?? 0,
    outletPsi: solution.nodes.get("floor-outlet")?.pressurePsi ?? null,
    prvStatus: cfg.prvEnabled ? (prv?.prvStatus ?? "open") : "bypass",
    attack1Psi: a1?.pressurePsi ?? null,
    attack1FlowGpm: a1?.nozzleFlowGpm ?? 0,
    attack2Psi: a2?.pressurePsi ?? null,
    attack2FlowGpm: a2?.nozzleFlowGpm ?? 0,
    totalFlowGpm: solution.totalOutflowGpm,
  };
}

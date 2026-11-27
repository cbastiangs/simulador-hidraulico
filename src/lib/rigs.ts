import { NOZZLE_SPECS } from "$hydraulics/catalog.ts";
import { POOL, poolIntakePsi, type PoolSupply } from "$hydraulics/pool.ts";
import { WATEROUS_CX } from "$hydraulics/pump.ts";
import { parseHydrant, supplyAtFlow, type HydrantSupply } from "$hydraulics/supply.ts";
import { parseScenario, type Scenario, type ScenarioNozzle } from "$hydraulics/scenario.ts";
import { solveScenario } from "$hydraulics/solve.ts";

// The fixed teaching rigs (ARCHITECTURE.md D3): app content, not engine laws.
// Both pages solve one parsed scenario through the same `compile` → solver path
// as the workspace; only the supply breakdown is read here.

const PROTEK_368 = NOZZLE_SPECS.find((spec) => spec.id === "PRO-368")!;

/** The rig's selector at its 250 gpm detent. */
export const SUPPLY_RIG_NOZZLE: ScenarioNozzle = {
  kind: "fixed-orifice",
  specId: PROTEK_368.id,
  inletIn: PROTEK_368.inletIn,
  settingsGpm: [],
  ratedFlowGpm: 250,
  ratedPressurePsi: PROTEK_368.ratedPressurePsi,
  pattern: 0,
  aimDeg: 32,
  open: true,
  design: "fog",
};

const RIG_HOSE = {
  hoseSizeId: "2-1/2",
  diameterIn: 2.5,
  frictionCoefficient: 2,
  lengthM: 30,
  endElevationM: 0,
};

const RIG_PUMP = { curve: WATEROUS_CX, mode: "rpm" as const, speedRpm: WATEROUS_CX.referenceRpm };

export const POOL_RIG = {
  minLiftM: POOL.minLiftM,
  maxLiftM: POOL.maxLiftM,
  shaftRpm: WATEROUS_CX.referenceRpm,
  hose: { lengthM: RIG_HOSE.lengthM, frictionCoefficient: RIG_HOSE.frictionCoefficient },
  nozzle: SUPPLY_RIG_NOZZLE,
} as const;

function rig(source: { hydrant?: HydrantSupply; pool?: PoolSupply }): Scenario {
  return parseScenario({
    schema: "simulador-hidraulico/scenario",
    version: 1,
    name: "rig",
    methodId: "physical",
    source: { kind: "fixed-pressure", pressurePsi: 0, pump: RIG_PUMP, ...source },
    sections: [{ ...RIG_HOSE }],
    nozzle: { ...SUPPLY_RIG_NOZZLE, settingsGpm: [...SUPPLY_RIG_NOZZLE.settingsGpm] },
  });
}

export function hydrantScenario(hydrant: HydrantSupply): Scenario {
  return rig({ hydrant: parseHydrant(hydrant) });
}

export function poolScenario(pool: PoolSupply): Scenario {
  return rig({ pool });
}

/** The hydrant rig's pump operating point and feed breakdown. */
export function hydrantRigReading(hydrant: HydrantSupply) {
  const config = parseHydrant(hydrant);
  const result = solveScenario(hydrantScenario(config));
  return {
    totalGpm: result.flowGpm,
    ...supplyAtFlow(config, result.flowGpm),
    dischargePsi: result.pump?.pressurePsi ?? result.nodes[0]?.pressurePsi ?? null,
  };
}

/** The pool rig's pump operating point and suction breakdown. */
export function poolRigReading(pool: PoolSupply) {
  const result = solveScenario(poolScenario(pool));
  return {
    flowGpm: result.flowGpm,
    intakePsi: poolIntakePsi(pool, result.flowGpm) ?? result.pump?.intakePsi ?? null,
    dischargePsi: result.pump?.pressurePsi ?? result.nodes[0]?.pressurePsi ?? null,
  };
}


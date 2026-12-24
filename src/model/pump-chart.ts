import { WATEROUS_CX, type PumpConfig } from "../hydraulics/pump.ts";
import { HOSE_SIZES, type MethodId } from "../hydraulics/references.ts";
import type { LineData } from "../hydraulics/scenario.ts";
import { planTargetFlow } from "./selectors/planning.ts";

/**
 * `Tabla de bomba`: the pump pressure each usual lay needs on each floor, from
 * the engine's own laws under the lay's method, never rounded rules of thumb.
 */

type ChartLay = {
  id: string;
  label: string;
  hoseSizeId: string;
  lengthM: number;
  nozzleDesign: "fog" | "smooth-bore";
  flowGpm: number;
  ratedPressurePsi: number;
  tipIn?: number;
};

export type PumpChartCell = {
  pumpPsi: number;
  /** False when the pump cannot give this pressure at this flow. */
  withinPump: boolean;
};

export type PumpChartRow = {
  id: string;
  label: string;
  diameterIn: number;
  lengthM: number;
  flowGpm: number;
  /** One for each floor; the first is the street. */
  floors: PumpChartCell[];
};

export const CHART_FLOORS = 4;

const CHART_LAYS: readonly ChartLay[] = [
  { id: "m-15-30-95", label: "Ataque básico", hoseSizeId: "1-1/2", lengthM: 30, nozzleDesign: "fog", flowGpm: 95, ratedPressurePsi: 100 },
  { id: "m-15-60-95", label: "Ataque largo", hoseSizeId: "1-1/2", lengthM: 60, nozzleDesign: "fog", flowGpm: 95, ratedPressurePsi: 100 },
  { id: "m-15-45-125", label: "Ataque fuerte", hoseSizeId: "1-1/2", lengthM: 45, nozzleDesign: "fog", flowGpm: 125, ratedPressurePsi: 100 },
  { id: "m-175-45-sb", label: "Chorro sólido", hoseSizeId: "1-3/4", lengthM: 45, nozzleDesign: "smooth-bore", flowGpm: 185, ratedPressurePsi: 50, tipIn: 15 / 16 },
  { id: "m-25-30-250", label: "Línea pesada", hoseSizeId: "2-1/2", lengthM: 30, nozzleDesign: "fog", flowGpm: 250, ratedPressurePsi: 100 },
  { id: "m-25-60-250", label: "Línea pesada larga", hoseSizeId: "2-1/2", lengthM: 60, nozzleDesign: "fog", flowGpm: 250, ratedPressurePsi: 100 },
  { id: "m-25-60-sb", label: "Chorro sólido largo", hoseSizeId: "2-1/2", lengthM: 60, nozzleDesign: "smooth-bore", flowGpm: 266, ratedPressurePsi: 50, tipIn: 1.125 },
];

const DEFAULT_PUMP: PumpConfig = { curve: WATEROUS_CX, mode: "pressure", speedRpm: 4000 };

function lineOf(lay: ChartLay, methodId: MethodId, floorHeightM: number, elevationM: number): LineData {
  const hose = HOSE_SIZES.find((h) => h.id === lay.hoseSizeId)!;
  return {
    name: lay.label,
    methodId,
    floorHeightM,
    autoFittings: true,
    source: { kind: "fixed-pressure", pressurePsi: 150 },
    sections: [
      {
        id: "s1",
        hoseSizeId: hose.id,
        diameterIn: hose.nominalDiameterIn,
        lengthM: lay.lengthM,
        frictionCoefficient: hose.frictionCoefficient,
        endElevationM: elevationM,
      },
    ],
    nozzle: {
      id: "n1",
      specId: null,
      design: lay.nozzleDesign,
      kind: "fixed-orifice",
      open: true,
      ratedFlowGpm: lay.flowGpm,
      ratedPressurePsi: lay.ratedPressurePsi,
      settingsGpm: [lay.flowGpm],
      tipIn: lay.tipIn,
      pattern: 0,
      aimDeg: 0,
    },
  };
}

export function pumpChart({ methodId, floorHeightM, pump = DEFAULT_PUMP }: {
  methodId: MethodId;
  floorHeightM: number;
  pump?: PumpConfig;
}): PumpChartRow[] {
  return CHART_LAYS.map((lay) => {
    const lines = Array.from({ length: CHART_FLOORS }, (_, floor) => lineOf(lay, methodId, floorHeightM, floor * floorHeightM));
    return {
      id: lay.id,
      label: lay.label,
      diameterIn: lines[0].sections[0].diameterIn,
      lengthM: lay.lengthM,
      flowGpm: lay.flowGpm,
      floors: lines.map((line) => {
        const plan = planTargetFlow(line, lay.flowGpm, pump)!;
        return { pumpPsi: plan.requiredPumpPsi, withinPump: plan.withinPumpCurve };
      }),
    };
  });
}

import { WATEROUS_CX, type PumpConfig } from "../hydraulics/pump.ts";
import { HOSE_SIZES, type MethodId } from "../hydraulics/references.ts";
import { resolvedNozzle, type LineData } from "../hydraulics/scenario.ts";
import { planTargetFlow } from "./selectors/planning.ts";

/**
 * Honest Station Pump-Chart Generator (Act III.3, TARGET-PLAN.md).
 * Computes exact required Pump Discharge Pressure (PDP) side-by-side under both
 * `physical` (Modelo base) and `cgbvp-2019` (Manual CGBVP 2019) using the engine's
 * own laws — never rounded rules of thumb — so crews see where manual formulas diverge.
 */

export type PumpChartManiobra = {
  id: string;
  label: string;
  hoseSizeId: string;
  lengthM: number;
  nozzleLabel: string;
  nozzleDesign: "fog" | "smooth-bore";
  targetFlowGpm: number;
  ratedPressurePsi: number;
  tipIn?: number;
};

export type PumpChartMethodColumn = {
  pdpPsi: number;
  frictionPsi: number;
  elevationPsi: number;
  withinPumpCurve: boolean;
  overWorkingPressure: boolean;
};

export type PumpChartRow = {
  id: string;
  label: string;
  hoseSummary: string;
  nozzleSummary: string;
  targetFlowGpm: number;
  nozzlePsi: number;
  elevationM: number;
  physical: PumpChartMethodColumn;
  cgbvp2019: PumpChartMethodColumn;
  /** cgbvp2019.pdpPsi - physical.pdpPsi (positive = manual asks more pressure than base model). */
  deltaPsi: number;
};

export const DEFAULT_STATION_MANIOBRAS: readonly PumpChartManiobra[] = [
  {
    id: "m-15-30-95",
    label: "Ataque básico 1½″ · 2 paños",
    hoseSizeId: "1-1/2",
    lengthM: 30,
    nozzleLabel: "Combinado 95 gpm @ 100 psi",
    nozzleDesign: "fog",
    targetFlowGpm: 95,
    ratedPressurePsi: 100,
  },
  {
    id: "m-15-60-95",
    label: "Ataque largo 1½″ · 4 paños",
    hoseSizeId: "1-1/2",
    lengthM: 60,
    nozzleLabel: "Combinado 95 gpm @ 100 psi",
    nozzleDesign: "fog",
    targetFlowGpm: 95,
    ratedPressurePsi: 100,
  },
  {
    id: "m-15-45-125",
    label: "Ataque 1½″ · 3 paños (125 gpm)",
    hoseSizeId: "1-1/2",
    lengthM: 45,
    nozzleLabel: "Combinado 125 gpm @ 100 psi",
    nozzleDesign: "fog",
    targetFlowGpm: 125,
    ratedPressurePsi: 100,
  },
  {
    id: "m-175-45-sb",
    label: "Chorro sólido 1¾″ · 3 paños",
    hoseSizeId: "1-3/4",
    lengthM: 45,
    nozzleLabel: "Liso 15/16″ @ 50 psi (185 gpm)",
    nozzleDesign: "smooth-bore",
    targetFlowGpm: 185,
    ratedPressurePsi: 50,
    tipIn: 15 / 16,
  },
  {
    id: "m-25-30-250",
    label: "Línea pesada 2½″ · 2 paños",
    hoseSizeId: "2-1/2",
    lengthM: 30,
    nozzleLabel: "Combinado 250 gpm @ 100 psi",
    nozzleDesign: "fog",
    targetFlowGpm: 250,
    ratedPressurePsi: 100,
  },
  {
    id: "m-25-60-250",
    label: "Línea pesada 2½″ · 4 paños",
    hoseSizeId: "2-1/2",
    lengthM: 60,
    nozzleLabel: "Combinado 250 gpm @ 100 psi",
    nozzleDesign: "fog",
    targetFlowGpm: 250,
    ratedPressurePsi: 100,
  },
  {
    id: "m-25-60-sb",
    label: "Chorro sólido 2½″ · 4 paños",
    hoseSizeId: "2-1/2",
    lengthM: 60,
    nozzleLabel: "Liso 1⅛″ @ 50 psi (266 gpm)",
    nozzleDesign: "smooth-bore",
    targetFlowGpm: 266,
    ratedPressurePsi: 50,
    tipIn: 1.125,
  },
];

const DEFAULT_CX_PUMP: PumpConfig = {
  curve: WATEROUS_CX,
  mode: "pressure",
  speedRpm: 4000,
};

function findHoseSize(id: string) {
  return HOSE_SIZES.find((h) => h.id === id) ?? HOSE_SIZES[0];
}

function buildLineFor(m: PumpChartManiobra, methodId: MethodId, elevationM: number): LineData {
  const hose = findHoseSize(m.hoseSizeId);
  return {
    name: m.label,
    methodId,
    floorHeightM: 3,
    autoFittings: true,
    source: { kind: "fixed-pressure", pressurePsi: 150, pump: DEFAULT_CX_PUMP },
    sections: [
      {
        id: "s1",
        hoseSizeId: hose.id,
        diameterIn: hose.nominalDiameterIn,
        lengthM: m.lengthM,
        frictionCoefficient: hose.frictionCoefficient,
        endElevationM: elevationM,
      },
    ],
    nozzle: {
      id: "n1",
      specId: null,
      design: m.nozzleDesign,
      kind: "fixed-orifice",
      open: true,
      ratedFlowGpm: m.targetFlowGpm,
      ratedPressurePsi: m.ratedPressurePsi,
      settingsGpm: [m.targetFlowGpm],
      tipIn: m.tipIn,
      pattern: 0,
      aimDeg: 0,
    },
  };
}

function evalBothMethods(
  physLine: LineData,
  cgbvpLine: LineData,
  targetFlowGpm: number,
  pump: PumpConfig | undefined,
): { physical: PumpChartMethodColumn; cgbvp2019: PumpChartMethodColumn; nozzlePsi: number; deltaPsi: number } | null {
  const p = planTargetFlow(physLine, targetFlowGpm, pump);
  const c = planTargetFlow(cgbvpLine, targetFlowGpm, pump);
  if (!p || !c) return null;
  return {
    nozzlePsi: p.nozzlePsi,
    physical: {
      pdpPsi: p.requiredPumpPsi,
      frictionPsi: p.frictionPsi,
      elevationPsi: p.elevationPsi,
      withinPumpCurve: p.withinPumpCurve,
      overWorkingPressure: p.overWorkingPressure,
    },
    cgbvp2019: {
      pdpPsi: c.requiredPumpPsi,
      frictionPsi: c.frictionPsi,
      elevationPsi: c.elevationPsi,
      withinPumpCurve: c.withinPumpCurve,
      overWorkingPressure: c.overWorkingPressure,
    },
    deltaPsi: c.requiredPumpPsi - p.requiredPumpPsi,
  };
}

function reMethodLine(line: LineData, methodId: MethodId): LineData {
  return { ...line, methodId };
}

/**
 * Generates a side-by-side station pump chart comparing `physical` vs `cgbvp-2019`.
 * Optionally prepends the user's active single-line scenario as the first row.
 */
export function generateStationPumpChart(params: {
  elevationM: number;
  pump?: PumpConfig;
  activeLine?: LineData | null;
  maniobras?: readonly PumpChartManiobra[];
}): PumpChartRow[] {
  const { elevationM, activeLine } = params;
  const pump = params.pump ?? DEFAULT_CX_PUMP;
  const maniobras = params.maniobras ?? DEFAULT_STATION_MANIOBRAS;
  const rows: PumpChartRow[] = [];

  if (activeLine && activeLine.sections.length > 0 && activeLine.nozzle.design !== "open-end") {
    const totalLen = activeLine.sections.reduce((s, sec) => s + sec.lengthM, 0);
    const endElev = activeLine.sections.at(-1)?.endElevationM ?? 0;
    const diams = [...new Set(activeLine.sections.map((s) => `${s.diameterIn.toString().replace(".5", "½")}″`))].join(" + ");
    const resolved = resolvedNozzle(activeLine.sections, activeLine.nozzle);
    const physLine = reMethodLine(activeLine, "physical");
    const cgbvpLine = reMethodLine(activeLine, "cgbvp-2019");
    const q = Math.max(10, resolved.ratedFlowGpm);
    const solved = evalBothMethods(physLine, cgbvpLine, q, pump);
    if (solved) {
      rows.push({
        id: "active-lay",
        label: `Tu tendida actual · ${activeLine.name}`,
        hoseSummary: `${totalLen.toFixed(0)} m (${diams})`,
        nozzleSummary: `${Math.round(q)} gpm @ ${Math.round(resolved.ratedPressurePsi)} psi`,
        targetFlowGpm: q,
        nozzlePsi: solved.nozzlePsi,
        elevationM: endElev,
        physical: solved.physical,
        cgbvp2019: solved.cgbvp2019,
        deltaPsi: solved.deltaPsi,
      });
    }
  }

  for (const m of maniobras) {
    const physLine = buildLineFor(m, "physical", elevationM);
    const cgbvpLine = buildLineFor(m, "cgbvp-2019", elevationM);
    const solved = evalBothMethods(physLine, cgbvpLine, m.targetFlowGpm, pump);
    if (!solved) continue;
    const hose = findHoseSize(m.hoseSizeId);
    rows.push({
      id: m.id,
      label: m.label,
      hoseSummary: `${m.lengthM} m de ${hose.diameter}`,
      nozzleSummary: m.nozzleLabel,
      targetFlowGpm: m.targetFlowGpm,
      nozzlePsi: solved.nozzlePsi,
      elevationM,
      physical: solved.physical,
      cgbvp2019: solved.cgbvp2019,
      deltaPsi: solved.deltaPsi,
    });
  }
  return rows;
}

/** Exports the generated pump chart as clean CSV text for station spreadsheets / printing. */
export function formatPumpChartCsv(rows: readonly PumpChartRow[]): string {
  const header = [
    "Maniobra",
    "Manguera",
    "Pitón",
    "Caudal (gpm)",
    "Desnivel (m)",
    "NP (psi)",
    "PDP Modelo base (psi)",
    "FL base (psi)",
    "PDP CGBVP 2019 (psi)",
    "FL CGBVP (psi)",
    "Diferencia CGBVP - Base (psi)",
  ].join(",");
  const csvCell = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const lines = rows.map((r) =>
    [
      csvCell(r.label),
      csvCell(r.hoseSummary),
      csvCell(r.nozzleSummary),
      Math.round(r.targetFlowGpm),
      r.elevationM.toFixed(1),
      Math.round(r.nozzlePsi),
      r.physical.pdpPsi.toFixed(1),
      r.physical.frictionPsi.toFixed(1),
      r.cgbvp2019.pdpPsi.toFixed(1),
      r.cgbvp2019.frictionPsi.toFixed(1),
      (r.deltaPsi >= 0 ? "+" : "") + r.deltaPsi.toFixed(1),
    ].join(","),
  );
  return [header, ...lines].join("\n");
}

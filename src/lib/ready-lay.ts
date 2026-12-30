import { NOZZLE_SPECS } from "$hydraulics/catalog.ts";
import { elevationPressurePsi, frictionLossPsi, requiredPumpPressurePsi } from "$hydraulics/line.ts";
import { ratingOf, reactionOf } from "$hydraulics/nozzle.ts";
import { WATEROUS_CX } from "$hydraulics/pump.ts";
import { HOSE_SIZES, METHODS } from "$hydraulics/references.ts";
import { parseScenario, withElementIds } from "$hydraulics/scenario.ts";
import { wrapScenario } from "../model/document.ts";
import { nozzleFromSpec } from "../model/commands/edit.ts";
import { plainFragmentOf } from "./share.ts";

/**
 * One line of one hose, for the calculator and the pages that explain a sum
 * (UX.md §13): what it asks of the pump, and the same line as a lay to open in
 * the simulator. The laws are the engine's; the solver finds the same flow.
 */
export type SimpleLine = { nozzleId: string; hoseId: string; lengthM: number; heightM: number };

/** Generic nozzles and the hose sizes a hand line uses. */
export const LINE_NOZZLES = ["combination-selectable", "fog-100", "fog-150", "fog-250", "smooth-bore-7-8", "smooth-bore-15-16", "smooth-bore-1", "smooth-bore-1-1-8"] as const;
export const LINE_HOSES = ["1-1/2", "1-3/4", "2-1/2", "3/2-1/2"] as const;
/** The method's allowance starts over 350 gpm: no hand line here reaches it. */
const method = METHODS.physical;

export const hoseOf = (id: string) => HOSE_SIZES.find((h) => h.id === id)!;
const specOf = (id: string) => NOZZLE_SPECS.find((n) => n.id === id)!;

export function sumOf({ nozzleId, hoseId, lengthM, heightM }: SimpleLine) {
  const spec = specOf(nozzleId);
  const { ratedFlowGpm: flowGpm, ratedPressurePsi: nozzlePsi } = ratingOf(spec, spec.inletIn);
  const hose = { lengthM, frictionCoefficient: hoseOf(hoseId).frictionCoefficient };
  const nozzle = { ratedFlowGpm: flowGpm, ratedPressurePsi: nozzlePsi, open: true };
  return {
    flowGpm, nozzlePsi,
    frictionPsi: frictionLossPsi(hose, flowGpm),
    heightPsi: elevationPressurePsi(heightM, method),
    pumpPsi: requiredPumpPressurePsi({ pumpPressurePsi: 0, hose, nozzleElevationM: heightM, nozzle }, method),
    reaction: reactionOf(spec, spec.inletIn, flowGpm, nozzlePsi, method),
  };
}

export function layOf(line: SimpleLine, name: string) {
  const { inletIn, ...rest } = nozzleFromSpec(specOf(line.nozzleId));
  const hose = hoseOf(line.hoseId);
  return withElementIds(parseScenario({
    schema: "simulador-hidraulico/scenario", version: 1, name, methodId: "physical",
    source: { kind: "fixed-pressure", pressurePsi: Math.round(sumOf(line).pumpPsi), pump: { curve: structuredClone(WATEROUS_CX), mode: "pressure", speedRpm: WATEROUS_CX.referenceRpm } },
    sections: [{ hoseSizeId: hose.id, diameterIn: hose.nominalDiameterIn, frictionCoefficient: hose.frictionCoefficient, lengthM: line.lengthM, endElevationM: line.heightM }],
    nozzle: { ...rest, ...(inletIn ? { inletIn } : {}), open: true },
  }));
}

/** The address, from the site's root, that opens this line in `Tendida`. */
export const addressOfLay = (line: SimpleLine, name: string) => `/#${plainFragmentOf(wrapScenario(layOf(line, name)))}`;

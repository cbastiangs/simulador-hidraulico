import { streamReach } from "$hydraulics/reach.ts";
import type { ScenarioNozzle } from "$hydraulics/scenario.ts";
import { nozzleExitVelocityMps } from "$hydraulics/velocity.ts";
import { GALLONS_PER_PARTICLE } from "./layout.ts";
import { streamWeakness } from "./stream.ts";

/**
 * The stream out of a nozzle (MODEL.md §3.14, UX.md §10.10), before any view
 * draws it: the engine's reach, how poor it looks, and drops along it at the
 * jet's exit speed (§3.7). A drop is 1/10 of a hose particle, so a handline
 * shows a dozen or more along its arc.
 */
const GALLONS_PER_DROP = GALLONS_PER_PARTICLE / 10;

export function jetFrom(nozzle: ScenarioNozzle, flowGpm: number, psi: number) {
  const seconds = flowGpm > 0 ? (60 * GALLONS_PER_DROP) / flowGpm : 0;
  return {
    ...streamReach(nozzle, flowGpm, psi),
    weakness: streamWeakness(nozzle, psi),
    seconds,
    gapM: nozzleExitVelocityMps(psi) * seconds,
  };
}

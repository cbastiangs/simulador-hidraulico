import { compile } from "./network.ts";
import type { MethodId } from "./references.ts";
import type { Scenario } from "./scenario.ts";
import type { SeriesResult } from "./series.ts";
import { solveNetwork, type ScenarioTreeResult, type TreeSegmentResult } from "./tree.ts";

/**
 * The engine's public entry points (ARCHITECTURE.md §5.3): a parsed scenario
 * in, readings out, through one path: `compile` → `solveNetwork`. Every lay is
 * solved the same way; a single line is a tree with one leaf. Nothing here
 * parses: the scenario comes from `parseScenario`/`parseDocument` or from an
 * edit of a parsed one.
 */

/** The whole lay under the document's method, or another one (the reference shown beside it). */
export function solveScenarioTree(scenario: Scenario, methodId: MethodId = scenario.methodId): ScenarioTreeResult {
  return solveNetwork(compile(scenario, methodId));
}

/** The whole lay with the run's tank level instead of the document's starting level. */
export function solveScenarioTreeWithTank(
  scenario: Scenario,
  tankRemainingGal: number | null,
  methodId: MethodId = scenario.methodId,
): ScenarioTreeResult {
  return solveNetwork(compile(scenario, methodId), tankRemainingGal);
}

/**
 * The lay's reading at the source: the whole flow and the pump. For a single
 * line it is the line's own reading. A line with a missing adapter isn't
 * connected, so no water flows; pressure beyond that joint is unknown.
 */
export function solveScenario(scenario: Scenario, methodId: MethodId = scenario.methodId): SeriesResult {
  return solveScenarioTree(scenario, methodId).root.result;
}

export { compile, type Network, type NetworkSegment } from "./network.ts";

/** A hose's reading in the solution, by its document id. */
export type HoseReading = {
  id: string;
  flowGpm: number;
  inletPressurePsi: number | null;
  outletPressurePsi: number | null;
  frictionLossPsi: number;
};

/** A nozzle's reading in the solution, by its document id. */
export type NozzleReading = {
  id: string;
  flowGpm: number;
  pressurePsi: number | null;
};

/**
 * Reads the solution by document id (ARCHITECTURE.md Step 2, "readings by
 * id"). A segment with a wye keeps its inactive nozzle as a zero-flow,
 * unknown-pressure entry; only leaf nozzles carry a solved reading.
 */
export function readingsById(result: ScenarioTreeResult): {
  hoses: Map<string, HoseReading>;
  nozzles: Map<string, NozzleReading>;
} {
  const hoses = new Map<string, HoseReading>();
  const nozzles = new Map<string, NozzleReading>();
  const walk = (node: TreeSegmentResult) => {
    node.sectionIds.forEach((id, index) => {
      const friction = node.result.terms.find((term) => term.lawId === "hose.friction" && term.sectionIndex === index);
      hoses.set(id, {
        id,
        flowGpm: node.flowGpm,
        inletPressurePsi: node.result.nodes[index]?.pressurePsi ?? null,
        outletPressurePsi: node.result.nodes[index + 1]?.pressurePsi ?? null,
        frictionLossPsi: friction?.lawId === "hose.friction" ? friction.valuePsi : 0,
      });
    });
    const inactive = node.branches.length > 0;
    nozzles.set(node.nozzleId, {
      id: node.nozzleId,
      flowGpm: inactive ? 0 : node.flowGpm,
      pressurePsi: inactive ? null : node.result.nozzlePressurePsi,
    });
    for (const child of node.branches) walk(child);
  };
  walk(result.root);
  return { hoses, nozzles };
}
export { pathResult, solveNetwork, unavailablePumpResult, type PathResult, type ScenarioTreeResult, type TreeIssue, type TreeSegmentResult } from "./tree.ts";

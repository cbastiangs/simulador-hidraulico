import { compile } from "./network.ts";
import type { MethodId } from "./references.ts";
import type { Scenario } from "./scenario.ts";
import type { SeriesResult } from "./series.ts";
import { solveNetwork, type ScenarioTreeResult } from "./tree.ts";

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

/**
 * The lay's reading at the source: the whole flow and the pump. For a single
 * line it is the line's own reading. A line with a missing adapter isn't
 * connected, so no water flows; pressure beyond that joint is unknown.
 */
export function solveScenario(scenario: Scenario, methodId: MethodId = scenario.methodId): SeriesResult {
  return solveScenarioTree(scenario, methodId).root.result;
}

export { compile, type Network, type NetworkSegment } from "./network.ts";
export { pathResult, solveNetwork, unavailablePumpResult, type ScenarioTreeResult, type TreeIssue, type TreeSegmentResult } from "./tree.ts";

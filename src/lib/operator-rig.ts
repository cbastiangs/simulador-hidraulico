import standard from "../../data/operator/standard-truck.json";
import { parseScenario, withElementIds } from "$hydraulics/scenario.ts";
import { rigOf } from "../model/operator.ts";

/** The truck the operator's panel opens on, and the one its practices are written for. */
export const STANDARD_RIG = rigOf(withElementIds(parseScenario(standard)))!;

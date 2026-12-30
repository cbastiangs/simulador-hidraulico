import standard from "../../data/operator/standard-truck.json";
import { parseScenario, withElementIds } from "$hydraulics/scenario.ts";
import { coldStart } from "../model/evolutions.ts";

/** The truck `/operador` opens on when there is no lay yet, and the one the practices are written for. */
export const STANDARD_TRUCK = coldStart(withElementIds(parseScenario(standard))).scenario;

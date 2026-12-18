import { parsePump, type PumpConfig } from "../../hydraulics/pump.ts";
import { parseScenario, type Scenario, type ScenarioDischarge } from "../../hydraulics/scenario.ts";
import { flattenSegments } from "./branch.ts";

/** A saved truck profile. Its values are copied into the scenario when applied. */
export type Apparatus = {
  schema: "simulador-hidraulico/apparatus";
  version: 1;
  id: string;
  name: string;
  outlets: { name: string; sizeIn: number }[];
  pump?: PumpConfig;
  tankCapacityGal?: number;
};

export type ApparatusReason = "disconnect-removed-outlets-first";
export type ApparatusOutcome =
  | { ok: true; scenario: Scenario }
  | { ok: false; reason: ApparatusReason };

export class ApparatusParseError extends Error {
  readonly code = "invalid-apparatus" as const;

  constructor(message = "Invalid apparatus profile") {
    super(message);
    this.name = "ApparatusParseError";
  }
}

const label = (value: unknown): value is string => typeof value === "string" && !!value.trim() && value.length <= 80;

/** A malformed profile is still a parse error at the boundary. */
export function parseApparatus(value: unknown): Apparatus {
  const p = value as Apparatus;
  if (!p || p.schema !== "simulador-hidraulico/apparatus" || p.version !== 1 || !label(p.id) || !label(p.name) ||
      !Array.isArray(p.outlets) || p.outlets.length < 1 || p.outlets.length > 8 ||
      p.outlets.some(o => !o || !label(o.name) || !Number.isFinite(o.sizeIn) || o.sizeIn <= 0) ||
      (p.tankCapacityGal !== undefined && (!Number.isFinite(p.tankCapacityGal) || p.tankCapacityGal <= 0))) {
    throw new ApparatusParseError();
  }
  return {
    schema: p.schema,
    version: 1,
    id: p.id,
    name: p.name.trim(),
    outlets: p.outlets.map(o => ({ name: o.name.trim(), sizeIn: o.sizeIn })),
    ...(p.pump === undefined ? {} : { pump: parsePump(p.pump) }),
    ...(p.tankCapacityGal === undefined ? {} : { tankCapacityGal: p.tankCapacityGal }),
  };
}

/** The pump manifold the profile would replace, including the implicit single discharge. */
function existingDischarges(scenario: Scenario, nextId: () => string): ScenarioDischarge[] {
  return scenario.discharges ?? [{
    id: nextId(), name: "Descarga 1", open: true, outletSizeIn: 2.5,
    sections: scenario.sections, nozzle: scenario.nozzle, wye: scenario.wye, fittings: scenario.source.fittings,
  }];
}

function problemFor(scenario: Scenario, profile: Apparatus): ApparatusReason | null {
  const used = new Set(flattenSegments(scenario).flatMap(entry => entry.path));
  const nextId = () => { let i = 1; while (used.has(`line-${i}`)) i++; const id = `line-${i}`; used.add(id); return id; };
  const existing = existingDischarges(scenario, nextId);
  return existing.slice(profile.outlets.length).some(outlet => outlet.sections.length || outlet.wye)
    ? "disconnect-removed-outlets-first"
    : null;
}

/** Why this profile cannot be applied now, or null. Pure; malformed profiles still throw. */
export function apparatusProblem(scenario: Scenario, apparatus: Apparatus): ApparatusReason | null {
  return problemFor(scenario, parseApparatus(apparatus));
}

/** Copy equipment, preserving connected branches and stable branch IDs by position. */
export function applyApparatus(scenario: Scenario, value: Apparatus): ApparatusOutcome {
  const profile = parseApparatus(value);
  const problem = problemFor(scenario, profile);
  if (problem) return { ok: false, reason: problem };

  const used = new Set(flattenSegments(scenario).flatMap(entry => entry.path));
  const nextId = () => { let i = 1; while (used.has(`line-${i}`)) i++; const id = `line-${i}`; used.add(id); return id; };
  const existing = existingDischarges(scenario, nextId);
  const discharges = profile.outlets.map((outlet, i): ScenarioDischarge => ({
    ...(existing[i] ?? { id: nextId(), open: false, sections: [], nozzle: { ...scenario.nozzle, design: "open-end", open: true } }),
    name: outlet.name, outletSizeIn: outlet.sizeIn,
  }));
  return {
    ok: true,
    scenario: parseScenario({ ...scenario, apparatusName: profile.name, sections: [], wye: undefined, discharges,
      source: { ...scenario.source, outletSizeIn: undefined, fittings: undefined, pump: profile.pump,
        pool: profile.pump ? scenario.source.pool : undefined,
        hydrant: profile.pump ? scenario.source.hydrant : undefined,
        tank: profile.tankCapacityGal === undefined ? undefined : { capacityGal: profile.tankCapacityGal, remainingGal: profile.tankCapacityGal } } }),
  };
}

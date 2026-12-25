import { parsePool, type PoolSupply } from "./pool.ts";
import { parseTank, type Tank } from "./tank.ts";
import { parseHydrant, type HydrantSupply } from "./supply.ts";
import { parsePump, type PumpConfig } from "./pump.ts";
import { NOZZLE_SPECS, WYE_DEVICES, type WyeDevice } from "./catalog.ts";
import { ratingOf, reactionOf, type NozzleDesign, type Reaction } from "./nozzle.ts";
import { HOSE_SIZES, METHODS, type FittingKind, type MethodId } from "./references.ts";
import type { Fitting, SeriesLine, SeriesResult } from "./series.ts";

/**
 * The scenario document: everything that decides a lay's hydraulics, as
 * plain JSON. It is what presets, share links, saved files and undo store,
 * and the only input the app hands the solver.
 *
 * - **Values, not references.** A section carries its own C and diameter;
 *   `hoseSizeId` and `specId` only record where they came from. Editing a
 *   value never touches the catalog, and a document stays solvable even if
 *   the catalog later changes.
 * - **Station units**, like the engine: metres for length and height,
 *   inches for diameter, psi, US gpm. Other display units (bar, L/min, ft)
 *   are converted at the screen's edge (units.ts).
 * - **Drawing annotations, not layout.** The side view derives positions from
 *   lengths and heights; the few drawing fields (runM, headingDeg, lengthFree,
 *   floorHeightM, pattern, aimDeg) are annotations that compile ignores
 *   (ARCHITECTURE.md D7).
 * - **Untrusted until parsed.** A link or file can contain anything.
 *   `parseScenario` is the only way in: it checks every field and returns a
 *   fresh object, so code past it may trust the document.
 */

export const SCENARIO_SCHEMA = "simulador-hidraulico/scenario";

/** The drawing aim a scenario without one uses (docs/MODEL.md §3.14). */
export const DEFAULT_AIM_DEG = 32;

/** The scenario version this build writes and reads after migration. */
export const SCENARIO_VERSION = 1;

/**
 * Where the line starts: a pump outlet, or a standpipe outlet on the fire
 * floor. Either way a set pressure; heights are measured from it.
 */
export type ScenarioSource = {
  /** Optional real pump snapshot. pressurePsi then means requested governor pressure. */
  pump?: PumpConfig;
  tank?: Tank;
  hydrant?: HydrantSupply;
  pool?: PoolSupply;
  kind: "fixed-pressure";
  pressurePsi: number;
  /**
   * Discharge outlet size, inches. Absent: the same as the first hose's
   * coupling. A different size needs an adapter at joint 0 (see `joints`).
   */
  outletSizeIn?: number;
  /** Fittings at the pump outlet (joint 0). */
  fittings?: FittingKind[];
};

export type ScenarioSection = {
  /**
   * Stable element id, unique in the document (ARCHITECTURE.md §5.2). Optional
   * in stored documents; a parsed document always has it (`withElementIds`).
   */
  id?: string;
  /** Catalog row (references.ts HOSE_SIZES) the values came from; null when entered by hand. */
  hoseSizeId: string | null;
  diameterIn: number;
  frictionCoefficient: number;
  lengthM: number;
  /** Height of the section's downstream coupling above the source, metres. */
  endElevationM: number;
  /**
   * Horizontal distance this section covers, metres: drawing only (the
   * hydraulics use length and height). Absent means taut: √(L² − Δh²). Less
   * than that means the hose has slack and is drawn sagging.
   */
  runM?: number;
  /**
   * The way this hose is laid on the ground, in degrees from the street: 0
   * runs away from the truck, positive turns right as you walk from the pump.
   * Only the 3D view shows it; the side view unrolls every line. Absent: it
   * goes on the way the hose before it does, or where the 3D view finds room
   * (lib/geometry/lay3d.ts).
   */
  headingDeg?: number;
  /**
   * Whether dragging a coupling may resize this hose (UX.md §2). Absent or
   * false: the length is locked (a real hose does not stretch). Drawing and
   * editing only; the hydraulics are unaffected.
   */
  lengthFree?: boolean;
  /** Fittings placed by hand at this section's downstream coupling (joint i + 1). */
  endFittings?: FittingKind[];
};

/**
 * `fixed-orifice`: one rating. `selectable`: a gallonage ring; each setting is
 * a fixed orifice at the same rated pressure, and `ratedFlowGpm` is the one
 * selected (MODEL.md §3.5). The solver sees only the selected rating.
 */
export type ScenarioNozzle = {
  /** Stable element id; see ScenarioSection.id. */
  id?: string;
  kind: "fixed-orifice" | "selectable" | "automatic";
  /** Catalog spec (catalog.ts NOZZLE_SPECS) the values came from; null when entered by hand. */
  specId: string | null;
  /** Stored equipment inlet; absent retains the legacy catalog lookup. */
  inletIn?: number;
  /** The ring's settings, ascending; empty for a fixed orifice or automatic nozzle. */
  settingsGpm: number[];
  /** Automatic nozzles only: constant-pressure regulating flow band (MODEL.md §3.5). */
  minFlowGpm?: number;
  maxFlowGpm?: number;
  ratedFlowGpm: number;
  ratedPressurePsi: number;
  /** 0 straight stream … 1 wide fog. Drawing only: the flow does not depend on it (MODEL.md §3.5). */
  pattern: number;
  /** Drawing elevation above horizontal, degrees. Legacy documents default to 32°. */
  aimDeg: number;
  open: boolean;
  /**
   * The parser resolves the legacy absence of this field to `fog`. A
   * `smooth-bore` rating follows `tipIn` at `ratedPressurePsi`; an `open-end`
   * line flows through its last coupling and cannot be shut (MODEL.md §3.4d).
   */
  design: NozzleDesign;
  /** A smooth bore's tip, inches. */
  tipIn?: number;
};

/** `branches` holds one per outlet (WYE_DEVICES); legacy documents default to `wye`. */
export type ScenarioWye = {
  /** Stable element id; see ScenarioSection.id. */
  id?: string;
  device: WyeDevice;
  branches: ScenarioBranch[];
};

/**
 * A hose path after one independently open/shut wye outlet. Heights stay
 * relative to the source. No sections: the outlet is **empty**, with an
 * open-end nozzle at the junction's height and no wye (MODEL.md §2).
 */
export type ScenarioBranch = {
  id: string;
  name: string;
  open: boolean;
  /** Optional partial valve opening in [0, 1] (MODEL.md §3.5b). Absent means 1 when open, 0 when shut. */
  opening?: number;
  sections: ScenarioSection[];
  nozzle: ScenarioNozzle;
  /** Replaces this segment's nozzle while present. */
  wye?: ScenarioWye;
};

export type ScenarioDischarge = ScenarioBranch & { outletSizeIn: number; fittings?: FittingKind[] };

/** The pump manifold and downstream wyes share traversal, but never appliance loss. */
export const branchesOf = (segment: Scenario | ScenarioBranch): ScenarioBranch[] =>
  ("discharges" in segment ? segment.discharges : undefined) ?? segment.wye?.branches ?? [];

export type Scenario = {
  schema: typeof SCENARIO_SCHEMA;
  version: 1;
  name: string;
  /** Applied equipment profile name; provenance only, never a catalog lookup. */
  apparatusName?: string;
  methodId: MethodId;
  /**
   * "Accesorios automáticos" (ROADMAP §11, decision 6). True: every
   * coupling-size mismatch gets an adapter, derived, never stored. False:
   * adapters are placed by hand, and a mismatch without one leaves the line
   * unconnected (`missingAdapters`). Legacy documents default to true.
   */
  autoFittings: boolean;
  /**
   * The building's floor-to-floor height, metres (UX.md §2): the canvas's
   * floor lines, snapping and "piso n" labels. Drawing only; legacy documents
   * default to 3.
   */
  floorHeightM: number;
  source: ScenarioSource;
  /** Optional independent pump outlets; root sections must then be empty. */
  discharges?: ScenarioDischarge[];
  sections: ScenarioSection[];
  nozzle: ScenarioNozzle;
  /** Downstream diverging appliance; absent preserves a single series line. */
  wye?: ScenarioWye;
};

/**
 * A parsed document: the same shapes as `Scenario`, with the element ids that
 * `withElementIds` guarantees. The stored shape keeps them optional so old
 * links and files still parse; code past the parser uses this type.
 */
export type ParsedSection = ScenarioSection & { id: string };
export type ParsedNozzle = ScenarioNozzle & { id: string };
export type ParsedWye = Omit<ScenarioWye, "id" | "branches"> & {
  id: string;
  branches: ParsedBranch[];
};
export type ParsedBranch = Omit<ScenarioBranch, "sections" | "nozzle" | "wye"> & {
  sections: ParsedSection[];
  nozzle: ParsedNozzle;
  wye?: ParsedWye;
};
export type ParsedDischarge = ParsedBranch & { outletSizeIn: number; fittings?: FittingKind[] };
export type ParsedScenario = Scenario & {
  sections: ParsedSection[];
  nozzle: ParsedNozzle;
  wye?: ParsedWye;
  discharges?: ParsedDischarge[];
};

/**
 * The line-wide values of a lay, without the document envelope: what a single
 * line needs to be solved, drawn or edited. No schema, version, discharges or
 * topology; `wye` is not part of it either. A `Scenario` is a `LineData`, but
 * a `LineData` is not a document and cannot be parsed or persisted.
 */
export type LineData = Pick<
  Scenario,
  "sections" | "nozzle" | "source" | "name" | "methodId" | "floorHeightM" | "autoFittings"
>;

/** A document that can't be used, with the path of the first bad field (e.g. `sections[1].lengthM`). */
export class ScenarioError extends Error {
  readonly path: string;

  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "ScenarioError";
    this.path = path;
  }
}

/**
 * A document written by a newer version of the app: not corrupt, just not
 * readable here. Kept distinct so the screen can say "update the app"
 * instead of "invalid document" (ARCHITECTURE.md §5.2).
 */
export class NewerVersionError extends ScenarioError {
  readonly version: number;

  constructor(path: string, version: number) {
    super(path, `version ${version} is newer than this app reads`);
    this.name = "NewerVersionError";
    this.version = version;
  }
}

/**
 * One step of a migration chain: the raw document at version `n` in, the raw
 * document at version `n + 1` out. Runs before validation, on untrusted data,
 * so it must not assume any field is well-formed; the parser checks the result.
 */
export type Migration = (raw: Record<string, unknown>) => Record<string, unknown>;

/**
 * Brings a raw document up to `current` through `steps` (keyed by the version
 * each step starts from), then returns it for validation. A version above
 * `current` is a `NewerVersionError`; a missing or non-integer version, or
 * one with no step, is invalid.
 */
export function migrate(raw: Record<string, unknown>, current: number, steps: Readonly<Record<number, Migration>>, path = "version"): Record<string, unknown> {
  let doc = raw;
  for (;;) {
    const version = doc.version;
    if (typeof version !== "number" || !Number.isInteger(version) || version < 1) throw new ScenarioError(path, "must be a whole number from 1");
    if (version === current) return doc;
    if (version > current) throw new NewerVersionError(path, version);
    const step = steps[version];
    if (!step) throw new ScenarioError(path, `has no migration from ${version}`);
    doc = step(doc);
  }
}

/** Scenario migrations, keyed by the version each starts from. None yet: version 1 is the first. */
const SCENARIO_MIGRATIONS: Readonly<Record<number, Migration>> = {};

const MAX_SECTIONS = 100;

/**
 * Past any lay on the ground, so that drawing and solving whatever a file or
 * a link carries comes to an end. The editor's limits (`LIMITS` in
 * `model/commands/edit.ts`) are tighter, so no lay made in the app gets here.
 */
const MOST = { any: 1_000_000, lengthM: 2000, heightM: 1000, boreIn: 100 } as const;
const LEAST_FLOOR_M = 2;

function record(value: unknown, path: string) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ScenarioError(path, "must be an object");
  }
  return value as Record<string, unknown>;
}

type NumberRule = "finite" | "zero or more" | "greater than zero";

function number(value: unknown, path: string, rule: NumberRule, most: number = MOST.any) {
  const valid =
    typeof value === "number" &&
    Number.isFinite(value) &&
    (rule === "finite" || (rule === "zero or more" ? value >= 0 : value > 0));
  if (!valid) throw new ScenarioError(path, `must be a number, ${rule}`);
  if (Math.abs(value) > most) throw new ScenarioError(path, `must be at most ${most}`);
  return value;
}

/** A direction on the ground, in degrees either way from the street. */
function heading(value: unknown, path: string) {
  const deg = number(value, path, "finite");
  if (Math.abs(deg) > 180) throw new ScenarioError(path, "must be between -180 and 180");
  return deg;
}

function oneOf<T extends string>(value: unknown, path: string, allowed: readonly T[]) {
  if (!allowed.includes(value as T)) throw new ScenarioError(path, `must be one of ${allowed.join(", ")}`);
  return value as T;
}

/**
 * Any id string, known or not: ids are provenance only, and a row the
 * catalog drops later must not make old documents unreadable.
 */
function boolFlag(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") throw new ScenarioError(path, "must be true or false");
  return value;
}

const FITTING_KINDS = ["adapter", "valve"] as const satisfies readonly FittingKind[];

/** At most one of each kind per joint, in a fixed order. */
function fittingList(value: unknown, path: string): FittingKind[] {
  if (!Array.isArray(value)) throw new ScenarioError(path, "must be a list of fittings");
  const kinds = value.map((v: unknown, i) => oneOf(v, `${path}[${i}]`, FITTING_KINDS));
  return FITTING_KINDS.filter((k) => kinds.includes(k));
}

const MAX_ELEMENT_ID = 40;

/** A stored element id: absent (assigned later by `withElementIds`) or a short nonempty string. */
function elementId(value: unknown, path: string): { id?: string } {
  if (value === undefined) return {};
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_ELEMENT_ID) {
    throw new ScenarioError(path, `must be a nonempty id of at most ${MAX_ELEMENT_ID} characters`);
  }
  return { id: value };
}

function idOrNull(value: unknown, path: string) {
  if (value === null) return null;
  if (typeof value !== "string" || value.length > 100) throw new ScenarioError(path, "must be an id or null");
  return value;
}

function parseSingleScenario(value: unknown, allowEmpty = false): Scenario {
  const doc = record(value, "scenario");
  if (doc.schema !== SCENARIO_SCHEMA) throw new ScenarioError("schema", `must be "${SCENARIO_SCHEMA}"`);
  if (doc.version !== SCENARIO_VERSION) throw new ScenarioError("version", `must be ${SCENARIO_VERSION}`);
  if (typeof doc.name !== "string" || doc.name.length > 200) {
    throw new ScenarioError("name", "must be text of at most 200 characters");
  }

  const source = record(doc.source, "source");
  let pool: PoolSupply | undefined;
  if (source.pool !== undefined) {
    if (!source.pump || source.hydrant !== undefined) throw new ScenarioError("source.pool", "requires a pump and an exclusive source");
    try { pool = parsePool(source.pool); }
    catch { throw new ScenarioError("source.pool", "invalid lift"); }
  }
  if (doc.apparatusName !== undefined && (typeof doc.apparatusName !== "string" || !doc.apparatusName.trim() || doc.apparatusName.length > 80)) {
    throw new ScenarioError("apparatusName", "must be nonempty text of at most 80 characters");
  }
  const nozzle = record(doc.nozzle, "nozzle");
  if (!Array.isArray(doc.sections) || (!allowEmpty && doc.sections.length === 0) || doc.sections.length > MAX_SECTIONS) {
    throw new ScenarioError("sections", `must be a list of 1 to ${MAX_SECTIONS} sections`);
  }
  if (typeof nozzle.open !== "boolean") throw new ScenarioError("nozzle.open", "must be true or false");
  const nozzleKind = oneOf(nozzle.kind, "nozzle.kind", ["fixed-orifice", "selectable", "automatic"] as const);
  const ratedFlowGpm = number(nozzle.ratedFlowGpm, "nozzle.ratedFlowGpm", "greater than zero");
  if (!Array.isArray(nozzle.settingsGpm) || nozzle.settingsGpm.length > 12) {
    throw new ScenarioError("nozzle.settingsGpm", "must be a list of at most 12 flows");
  }
  const settingsGpm = nozzle.settingsGpm.map((q: unknown, i) =>
    number(q, `nozzle.settingsGpm[${i}]`, "greater than zero"),
  );
  if ((nozzleKind === "fixed-orifice" || nozzleKind === "automatic") && settingsGpm.length > 0) {
    throw new ScenarioError("nozzle.settingsGpm", "must be empty for a fixed-orifice or automatic nozzle");
  }
  if (nozzleKind === "selectable" && (settingsGpm.length < 2 || !settingsGpm.includes(ratedFlowGpm))) {
    throw new ScenarioError("nozzle.settingsGpm", "must list 2 or more settings, including ratedFlowGpm");
  }
  let minFlowGpm: number | undefined;
  let maxFlowGpm: number | undefined;
  if (nozzleKind === "automatic") {
    minFlowGpm = nozzle.minFlowGpm === undefined ? Math.max(10, ratedFlowGpm * 0.4) : number(nozzle.minFlowGpm, "nozzle.minFlowGpm", "greater than zero");
    maxFlowGpm = nozzle.maxFlowGpm === undefined ? ratedFlowGpm : number(nozzle.maxFlowGpm, "nozzle.maxFlowGpm", "greater than zero");
    if (minFlowGpm >= maxFlowGpm) throw new ScenarioError("nozzle.minFlowGpm", "must be less than nozzle.maxFlowGpm");
  }
  const aimDeg = nozzle.aimDeg === undefined ? DEFAULT_AIM_DEG : number(nozzle.aimDeg, "nozzle.aimDeg", "zero or more");
  if (aimDeg > 90) throw new ScenarioError("nozzle.aimDeg", "must be between 0 and 90");
  const pattern = number(nozzle.pattern, "nozzle.pattern", "zero or more");
  if (pattern > 1) throw new ScenarioError("nozzle.pattern", "must be between 0 and 1");
  const design = nozzle.design === undefined ? "fog" : oneOf(nozzle.design, "nozzle.design", ["fog", "smooth-bore", "open-end"] as const);
  const tipIn = nozzle.tipIn === undefined ? undefined : number(nozzle.tipIn, "nozzle.tipIn", "greater than zero", MOST.boreIn);
  if (design === "smooth-bore" && tipIn === undefined) throw new ScenarioError("nozzle.tipIn", "is required for a smooth bore");
  const floorHeightM = doc.floorHeightM === undefined ? 3 : number(doc.floorHeightM, "floorHeightM", "greater than zero");
  if (floorHeightM < LEAST_FLOOR_M) throw new ScenarioError("floorHeightM", `must be at least ${LEAST_FLOOR_M}`);
  // An open end keeps the nozzle it came from (any kind) for "Poner pitón"; the solver ignores it.
  if (design === "smooth-bore" && nozzleKind !== "fixed-orifice") {
    throw new ScenarioError("nozzle.kind", "must be fixed-orifice for a smooth bore");
  }

  return {
    schema: SCENARIO_SCHEMA,
    version: 1,
    name: doc.name,
    ...(doc.apparatusName === undefined ? {} : { apparatusName: doc.apparatusName as string }),
    methodId: oneOf(doc.methodId, "methodId", Object.keys(METHODS) as MethodId[]),
    autoFittings: doc.autoFittings === undefined ? true : boolFlag(doc.autoFittings, "autoFittings"),
    floorHeightM,
    source: {
      kind: oneOf(source.kind, "source.kind", ["fixed-pressure"] as const),
      ...(pool && { pool }),
      ...(source.hydrant === undefined ? {} : { hydrant: parseSourceHydrant(source.hydrant, source.pump) }),
      ...(source.tank === undefined ? {} : { tank: parseSourceTank(source.tank) }),
      ...(source.pump === undefined ? {} : { pump: parseSourcePump(source.pump) }),
      pressurePsi: number(source.pressurePsi, "source.pressurePsi", "zero or more"),
      ...(source.outletSizeIn === undefined
        ? {}
        : { outletSizeIn: number(source.outletSizeIn, "source.outletSizeIn", "greater than zero", MOST.boreIn) }),
      ...(source.fittings === undefined ? {} : { fittings: fittingList(source.fittings, "source.fittings") }),
    },
    sections: doc.sections.map((raw: unknown, i) => {
      const path = `sections[${i}]`;
      const section = record(raw, path);
      return {
        ...elementId(section.id, `${path}.id`),
        hoseSizeId: idOrNull(section.hoseSizeId, `${path}.hoseSizeId`),
        diameterIn: number(section.diameterIn, `${path}.diameterIn`, "greater than zero", MOST.boreIn),
        frictionCoefficient: number(section.frictionCoefficient, `${path}.frictionCoefficient`, "zero or more"),
        lengthM: number(section.lengthM, `${path}.lengthM`, "zero or more", MOST.lengthM),
        endElevationM: number(section.endElevationM, `${path}.endElevationM`, "finite", MOST.heightM),
        ...(section.lengthFree === undefined ? {} : { lengthFree: boolFlag(section.lengthFree, `${path}.lengthFree`) }),
        ...(section.runM === undefined ? {} : { runM: number(section.runM, `${path}.runM`, "zero or more", MOST.lengthM) }),
        ...(section.headingDeg === undefined ? {} : { headingDeg: heading(section.headingDeg, `${path}.headingDeg`) }),
        ...(section.endFittings === undefined ? {} : { endFittings: fittingList(section.endFittings, `${path}.endFittings`) }),
      };
    }),
    nozzle: {
      ...elementId(nozzle.id, "nozzle.id"),
      kind: nozzleKind,
      specId: idOrNull(nozzle.specId, "nozzle.specId"),
      ...(nozzle.inletIn === undefined ? {} : { inletIn: number(nozzle.inletIn, "nozzle.inletIn", "greater than zero", MOST.boreIn) }),
      settingsGpm: [...settingsGpm].sort((a, b) => a - b),
      ...(minFlowGpm === undefined ? {} : { minFlowGpm }),
      ...(maxFlowGpm === undefined ? {} : { maxFlowGpm }),
      ratedFlowGpm,
      ratedPressurePsi: number(nozzle.ratedPressurePsi, "nozzle.ratedPressurePsi", "greater than zero"),
      pattern,
      aimDeg,
      // An open end has nothing to shut (MODEL.md §3.4d).
      open: design === "open-end" ? true : nozzle.open,
      design,
      ...(tipIn === undefined ? {} : { tipIn }),
    },
  };
}

function parseSourceHydrant(value: unknown, pump: unknown): HydrantSupply {
  if (!pump) throw new ScenarioError("source.hydrant", "requires a pump curve");
  try { return parseHydrant(value); }
  catch { throw new ScenarioError("source.hydrant", "invalid supply settings"); }
}

function parseSourceTank(value: unknown): Tank {
  try { return parseTank(value); }
  catch { throw new ScenarioError("source.tank", "must have positive capacity and remaining volume between zero and capacity"); }
}

function parseSourcePump(value: unknown): PumpConfig {
  try { return parsePump(value); }
  catch { throw new ScenarioError("source.pump", "must contain a valid curve and control"); }
}


/** Parse the optional tree without changing the version-1 series document. */
export function parseScenario(value: unknown): ParsedScenario {
  const raw = record(value, "scenario");
  if (raw.schema !== SCENARIO_SCHEMA) throw new ScenarioError("schema", `must be "${SCENARIO_SCHEMA}"`);
  const doc = migrate(raw, SCENARIO_VERSION, SCENARIO_MIGRATIONS);
  return withElementIds(parseTree(doc));
}

function parseTree(doc: Record<string, unknown>): Scenario {
  const root = parseSingleScenario(doc, doc.discharges !== undefined);
  if (doc.discharges !== undefined && (root.sections.length || doc.wye !== undefined)) {
    throw new ScenarioError("discharges", "requires an empty root with no wye");
  }
  const ids = new Set<string>();
  let sectionCount = root.sections.length;
  let branchCount = 0;
  function parseBranch(raw: unknown, path: string, depth: number, discharge = false): ScenarioBranch {
    const branch = record(raw, path);
    if (typeof branch.id !== "string" || (branch.id.length === 0 || branch.id.length > 100) || ids.has(branch.id)) {
      throw new ScenarioError(`${path}.id`, "must be a unique nonempty id of at most 100 characters");
    }
    ids.add(branch.id);
    if (++branchCount > 64) throw new ScenarioError(path, "must have at most 64 branches");
    let parsed: Scenario;
    try { parsed = parseSingleScenario({ ...root, name: branch.name, sections: branch.sections, nozzle: branch.nozzle }, true); }
    catch (error) {
      if (error instanceof ScenarioError) throw new ScenarioError(`${path}.${error.path}`, error.message.slice(error.path.length + 2));
      throw error;
    }
    const empty = parsed.sections.length === 0;
    if (empty && branch.wye !== undefined) throw new ScenarioError(`${path}.wye`, "empty outlets cannot have a wye");
    if (empty && parsed.nozzle.design !== "open-end") throw new ScenarioError(`${path}.nozzle.design`, "empty outlets must have an open end");
    sectionCount += parsed.sections.length;
    if (sectionCount > MAX_SECTIONS) throw new ScenarioError(path, "must have at most 100 hose sections");
    const open = boolFlag(branch.open, `${path}.open`);
    let opening: number | undefined;
    if (branch.opening !== undefined) {
      opening = number(branch.opening, `${path}.opening`, "zero or more");
      if (opening > 1) throw new ScenarioError(`${path}.opening`, "must be between 0 and 1");
    }
    return {
      id: branch.id, name: parsed.name, open: opening !== undefined ? opening > 0 && open : open,
      ...(opening !== undefined && opening > 0 && opening < 1 && open ? { opening } : {}),
      sections: parsed.sections, nozzle: parsed.nozzle,
      ...(discharge ? { outletSizeIn: number(branch.outletSizeIn, `${path}.outletSizeIn`, "greater than zero", MOST.boreIn),
        ...(branch.fittings === undefined ? {} : { fittings: fittingList(branch.fittings, `${path}.fittings`) }) } : {}),
      ...(branch.wye === undefined ? {} : { wye: parseWye(branch.wye, `${path}.wye`, depth + 1) }),
    };
  }
  function parseWye(value: unknown, path: string, depth: number): ScenarioWye {
    if (depth > 8) throw new ScenarioError(path, "must have at most 8 nested wyes");
    const wye = record(value, path);
    const device = wye.device === undefined ? "wye" : oneOf(wye.device, `${path}.device`, Object.keys(WYE_DEVICES) as WyeDevice[]);
    const outlets = WYE_DEVICES[device].outlets;
    if (!Array.isArray(wye.branches) || wye.branches.length !== outlets) {
      throw new ScenarioError(`${path}.branches`, `must contain ${outlets} branches, one per outlet`);
    }
    const branches = wye.branches.map((b, i) => parseBranch(b, `${path}.branches[${i}]`, depth));
    if (!branches.some(b => b.sections.length)) throw new ScenarioError(`${path}.branches`, "must have at least one outlet with a hose");
    return { ...elementId(wye.id, `${path}.id`), device, branches };
  }
  if (doc.discharges !== undefined) {
    if (!Array.isArray(doc.discharges) || doc.discharges.length < 1 || doc.discharges.length > 8) {
      throw new ScenarioError("discharges", "must contain 1 to 8 outlets");
    }
    const discharges = doc.discharges.map((b, i) => parseBranch(b, `discharges[${i}]`, 0, true) as ScenarioDischarge);
    return { ...root, discharges };
  }
  return { ...root, ...(doc.wye === undefined ? {} : { wye: parseWye(doc.wye, "wye", 1) }) };
}

/**
 * The scenario with every hose section, nozzle and wye carrying an id that is
 * unique across the document, branch ids included (ARCHITECTURE.md §5.2).
 *
 * Deterministic: the walk is root first, then each segment's sections in
 * order, its nozzle, its wye, then its branches in order. A valid id seen for
 * the first time is kept. A missing id, or a repeat of one already seen (an
 * edit that copied an element), gets the lowest free `h<n>` (hose), `n<n>`
 * (nozzle) or `w<n>` (wye). So a document without ids gets the same ids on
 * every parse, and running it twice changes nothing.
 *
 * The parser calls it, and so must every edit funnel that can create
 * elements, until commands assign ids themselves (migration step 3).
 */
export function withElementIds(scenario: Scenario): ParsedScenario {
  const used = new Set<string>();
  const collect = (segment: Scenario | ScenarioBranch) => {
    for (const branch of branchesOf(segment)) { used.add(branch.id); collect(branch); }
  };
  collect(scenario);
  // Pass 1: reserve every stored id at its first occurrence, so a new element
  // inserted before it can never take it.
  const keep: boolean[] = [];
  const reserve = (id: string | undefined) => {
    const kept = id !== undefined && !used.has(id);
    if (kept) used.add(id);
    keep.push(kept);
  };
  const walk = (s: Scenario | ScenarioBranch, visit: (id: string | undefined, prefix: Prefix) => void) => {
    for (const section of s.sections) visit(section.id, "h");
    visit(s.nozzle.id, "n");
    if (s.wye) visit(s.wye.id, "w");
    for (const branch of branchesOf(s)) walk(branch, visit);
  };
  walk(scenario, reserve);
  // Pass 2, same order: kept ids stay; the rest get the lowest free one.
  const next: Record<Prefix, number> = { h: 1, n: 1, w: 1 };
  let at = 0;
  const claim = (id: string | undefined, prefix: Prefix): string => {
    if (keep[at++]) return id!;
    while (used.has(`${prefix}${next[prefix]}`)) next[prefix]++;
    const fresh = `${prefix}${next[prefix]}`;
    used.add(fresh);
    return fresh;
  };
  function segment<T extends Scenario | ScenarioBranch>(s: T): T {
    const sections = s.sections.map((section) => ({ ...section, id: claim(section.id, "h") }));
    const nozzle = { ...s.nozzle, id: claim(s.nozzle.id, "n") };
    const out = { ...s, sections, nozzle } as T;
    if (s.wye) {
      const id = claim(s.wye.id, "w");
      out.wye = { ...s.wye, id, branches: s.wye.branches.map(segment) };
    }
    if ("discharges" in s && s.discharges) (out as Scenario).discharges = s.discharges.map(segment);
    return out;
  }
  return segment(scenario) as ParsedScenario;
}
type Prefix = "h" | "n" | "w";

/** A hose's coupling size: its catalog row's, else its diameter (hand-entered or large-diameter hose). */
export function couplingOf(section: ScenarioSection): number {
  return HOSE_SIZES.find((h) => h.id === section.hoseSizeId)?.couplingIn ?? section.diameterIn;
}

/**
 * One joint of the line (MODEL.md §3.10): joint 0 is the pump outlet, joint
 * i the coupling after section i − 1, the last the nozzle inlet. `upIn` and
 * `downIn` are the coupling sizes that meet there; undefined means unknown
 * (a hand-entered nozzle) or "same as the hose" (pump outlet), which fits.
 */
export type Joint = {
  index: number;
  upIn?: number;
  downIn?: number;
  /** The coupling sizes differ: an adapter belongs here. */
  mismatch: boolean;
  /** Placed by hand (stored in the document). */
  placed: FittingKind[];
  /** Derived by "Accesorios automáticos": an adapter nobody stored. */
  auto: boolean;
  /** Manual mode, a mismatch and no adapter: the line isn't connected here. */
  missing: boolean;
};

export const isAuto = (line: Pick<LineData, "autoFittings">) => line.autoFittings;

export type JointsInput = Pick<LineData, "sections" | "nozzle" | "source" | "autoFittings"> & { wye?: ScenarioWye };

export function joints(line: JointsInput): Joint[] {
  return jointsOf(line, line.source, isAuto(line));
}

/**
 * The joints of one segment (a line, a discharge or a wye outlet's hoses):
 * `start` is what sits upstream of its first hose (a pump outlet's size and
 * fittings; nothing on a wye outlet). Joint 0 is that start, joint i the
 * coupling after hose i − 1, the last the nozzle inlet.
 */
export function jointsOf(
  segment: { sections: readonly ScenarioSection[]; nozzle: ScenarioNozzle; wye?: ScenarioWye },
  start: { outletSizeIn?: number; fittings?: readonly FittingKind[] },
  auto: boolean,
): Joint[] {
  const { sections, nozzle } = segment;
  // An open end has no nozzle to fit: water leaves through the hose's own coupling.
  const nozzleInlet = segment.wye || nozzle.design === "open-end" ? undefined : nozzle.inletIn ?? NOZZLE_SPECS.find((n) => n.id === nozzle.specId)?.inletIn;
  return Array.from({ length: sections.length + 1 }, (_, index) => {
    const upIn = index === 0 ? start.outletSizeIn : couplingOf(sections[index - 1]);
    const downIn = index === sections.length ? nozzleInlet : couplingOf(sections[index]);
    const placed = [...((index === 0 ? start.fittings : sections[index - 1].endFittings) ?? [])];
    const mismatch = upIn !== undefined && downIn !== undefined && upIn !== downIn;
    const hasAdapter = placed.includes("adapter");
    return {
      index,
      upIn,
      downIn,
      mismatch,
      placed,
      auto: auto && mismatch && !hasAdapter,
      missing: !auto && mismatch && !hasAdapter,
    };
  });
}

/** Every fitting a segment's joints hold, placed or derived, in joint order. */
export const fittingsAt = (list: readonly Joint[]): Fitting[] => list.flatMap((j) => [
  ...(j.auto ? [{ joint: j.index, kind: "adapter" as const }] : []),
  ...j.placed.map((kind) => ({ joint: j.index, kind })),
]);

/** The joints a manual-mode line can't be connected at. */
export const missingAdapters = (scenario: Scenario) => joints(scenario).filter((j) => j.missing);

/** Every fitting the line has, placed or derived, in joint order. */
export const fittingsOf = (scenario: Scenario): Fitting[] => fittingsAt(joints(scenario));

/**
 * The bore water leaves through when nothing is on the end: the last hose's
 * coupling (MODEL.md §3.4d), or on an empty wye outlet the outlet's own (§2).
 */
export const endBoreIn = (sections: readonly ScenarioSection[]) =>
  sections.length ? couplingOf(sections[sections.length - 1]) : WYE_DEVICES.wye.outletIn; // every device's outlet is 1½″

/** A nozzle with the fixed-orifice rating its design implies (nozzle.ts, ratingOf). */
export function resolvedNozzle(sections: readonly ScenarioSection[], nozzle: ScenarioNozzle): ScenarioNozzle {
  return { ...nozzle, ...ratingOf(nozzle, endBoreIn(sections)) };
}

/** Every nozzle of the lay, the branches' included, with its derived rating: what the solvers read. */
export function resolveNozzles<T extends { sections: ScenarioSection[]; nozzle: ScenarioNozzle; wye?: ScenarioWye; discharges?: ScenarioDischarge[]; outletSizeIn?: number }>(segment: T): T {
  return {
    ...segment,
    nozzle: { ...segment.nozzle, ...ratingOf(segment.nozzle, segment.sections.length ? endBoreIn(segment.sections) : segment.outletSizeIn ?? endBoreIn([])) },
    ...(segment.discharges ? { discharges: segment.discharges.map(b => resolveNozzles(b)) } : {}),
    ...(segment.wye ? { wye: { ...segment.wye, branches: segment.wye.branches.map((b) => resolveNozzles(b)) } } : {}),
  };
}

/**
 * The force on the crew at one line's end (MODEL.md §3.6), from that line's
 * solved flow and nozzle pressure. `segment` is the line's own sections and
 * nozzle (a branch's, on a branched lay).
 */
export function reactionAt(
  segment: { sections: readonly ScenarioSection[]; nozzle: ScenarioNozzle },
  result: Pick<SeriesResult, "flowGpm" | "nozzlePressurePsi">,
  methodId: MethodId,
): Reaction {
  // Unknown pressure occurs only with zero delivery; it produces no jet reaction.
  return reactionOf(segment.nozzle, endBoreIn(segment.sections), result.flowGpm, result.nozzlePressurePsi ?? 0, METHODS[methodId]);
}

/**
 * A single line as `series.ts`'s input: the oracle the one solver is tested
 * against (tests/equivalence.test.mjs). The app solves through `solve.ts`.
 */
export function toSeriesLine(scenario: Scenario): SeriesLine {
  const nozzle = resolvedNozzle(scenario.sections, scenario.nozzle);
  return {
    fittings: fittingsOf(scenario),
    pumpPressurePsi: scenario.source.pressurePsi,
    sections: scenario.sections.map(({ lengthM, frictionCoefficient, endElevationM }) => ({
      hose: { lengthM, frictionCoefficient },
      endElevationM,
    })),
    nozzle: { ratedFlowGpm: nozzle.ratedFlowGpm, ratedPressurePsi: nozzle.ratedPressurePsi, open: nozzle.open },
  };
}

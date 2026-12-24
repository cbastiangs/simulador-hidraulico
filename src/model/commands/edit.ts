import { NOZZLE_SPECS, type NozzleSpec } from "../../hydraulics/catalog.ts";
import { HOSE_SIZES, type FittingKind } from "../../hydraulics/references.ts";
import { DEFAULT_AIM_DEG, endBoreIn, joints, type LineData, type Scenario, type ScenarioSection, type ScenarioBranch } from "../../hydraulics/scenario.ts";
import type { MethodId } from "../../hydraulics/references.ts";
import { runsOf, tautRunM } from "../line.ts";

/**
 * Edits to a scenario. Each returns a new document and never changes the
 * one it was given, so the page can keep a history for undo and the
 * solver always sees a whole, consistent document. Each also clamps its
 * value to what parseScenario accepts, so an edit can't produce a document
 * a share link would reject.
 */

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const LIMITS = {
  pressurePsi: { min: 0, max: 400 },
  lengthM: { min: 1, max: 1000 },
  elevationM: { min: -100, max: 300 },
  ratedFlowGpm: { min: 1, max: 2000 },
  ratedPressurePsi: { min: 1, max: 200 },
  floorHeightM: { min: 2, max: 6 },
} as const;

const within = (value: number, limit: { min: number; max: number }) => clamp(value, limit.min, limit.max);

function withSection<T extends LineData>(scenario: T, index: number, change: (s: ScenarioSection) => ScenarioSection): T {
  return { ...scenario, sections: scenario.sections.map((s, i) => (i === index ? change(s) : s)) };
}

/** Discharge outlet size (inches), or undefined for "same as the hose". */
export function setOutletSize<T extends LineData>(scenario: T, outletSizeIn: number | undefined): T {
  const { outletSizeIn: _, ...source } = scenario.source;
  return pruneAdapters({ ...scenario, source: outletSizeIn === undefined ? source : { ...source, outletSizeIn } });
}

// Fittings (MODEL.md §3.10, UX.md §2). Joint 0 is stored on the source,
// joint i on the end of section i − 1.

const placedAt = (scenario: LineData, joint: number) =>
  (joint === 0 ? scenario.source.fittings : scenario.sections[joint - 1].endFittings) ?? [];

const ORDER: readonly FittingKind[] = ["adapter", "valve"];

function withFittings<T extends LineData>(scenario: T, joint: number, kinds: readonly FittingKind[]): T {
  const list = ORDER.filter((k) => kinds.includes(k));
  const set = <T extends { fittings?: FittingKind[]; endFittings?: FittingKind[] }>(o: T, key: "fittings" | "endFittings"): T => {
    const { [key]: _, ...rest } = o;
    return (list.length ? { ...rest, [key]: list } : rest) as T;
  };
  return joint === 0
    ? { ...scenario, source: set(scenario.source, "fittings") }
    : withSection(scenario, joint - 1, (s) => set(s, "endFittings"));
}

/** Places or removes a fitting at a joint. An adapter only goes where coupling sizes differ, and only by hand. */
export function toggleFitting<T extends LineData>(scenario: T, joint: number, kind: FittingKind): T {
  const placed = placedAt(scenario, joint);
  if (placed.includes(kind)) return withFittings(scenario, joint, placed.filter((k) => k !== kind));
  if (kind === "adapter" && (scenario.autoFittings || !joints(scenario)[joint].mismatch)) return scenario;
  return withFittings(scenario, joint, [...placed, kind]);
}

/** Drops hand-placed adapters where the sizes now match: they would join nothing. */
function pruneAdapters<T extends LineData>(scenario: T): T {
  return joints(scenario).reduce(
    (s, j) => (j.placed.includes("adapter") && !j.mismatch ? withFittings(s, j.index, j.placed.filter((k) => k !== "adapter")) : s),
    scenario,
  );
}

/**
 * "Accesorios automáticos". Turning it off stores the adapters it had
 * derived, so the line stays connected; turning it on drops stored adapters,
 * which it derives again.
 */
export function setAutoFittings(scenario: Scenario, on: boolean): Scenario {
  function visit<T extends Scenario | ScenarioBranch>(segment: T, root: boolean): T {
    // Generic wye ports match the attached hose. Only the root has a pump
    // outlet; projecting it onto a branch would invent an extra adapter.
    const projected: Scenario = {
      ...scenario, ...segment, wye: segment.wye,
      source: root ? scenario.source : { kind: "fixed-pressure", pressurePsi: 0 },
    };
    const changed = joints(projected).reduce((s, j) => {
      if (on && j.placed.includes("adapter")) return withFittings(s, j.index, j.placed.filter((k) => k !== "adapter"));
      if (!on && j.auto) return withFittings(s, j.index, [...j.placed, "adapter"]);
      return s;
    }, projected);
    return {
      ...segment, sections: changed.sections,
      ...(root ? { source: changed.source } : {}),
      ...(segment.wye ? { wye: { ...segment.wye, branches: segment.wye.branches.map((b) => visit(b, false)) } } : {}),
    };
  }
  return { ...visit(scenario, true), autoFittings: on };
}

export function setSourcePressure<T extends LineData>(scenario: T, pressurePsi: number): T {
  return { ...scenario, source: { ...scenario.source, pressurePsi: within(pressurePsi, LIMITS.pressurePsi) } };
}

/**
 * How dragging or editing a coupling treats hose length (docs/UX.md §2):
 * - `tether`: the hose length is fixed. The coupling moves within the hose's
 *   reach; slack sags; a rise can't exceed the hose length.
 * - `free`: the hose resizes to span the gap, taut (straight-line distance,
 *   rounded up to 0.5 m).
 */
export type LengthMode = "tether" | "free";

/** A hose's length lock is its own property: locked unless `lengthFree`. */
export const modeOf = (section: { lengthFree?: boolean }): LengthMode => (section.lengthFree ? "free" : "tether");

/** Locks or unlocks the length of section `i` (a lock icon on the hose). */
export function toggleLengthLock<T extends LineData>(scenario: T, i: number): T {
  return withSection(scenario, i, (s) => (s.lengthFree ? { ...s, lengthFree: false } : { ...s, lengthFree: true }));
}

const startElevationM = (scenario: LineData, i: number) => (i === 0 ? 0 : scenario.sections[i - 1].endElevationM);

/** A direction kept between -180 (not included) and 180 degrees. */
export function wrapHeading(deg: number): number {
  const turned = ((((deg + 180) % 360) + 360) % 360) - 180;
  return turned === -180 ? 180 : turned;
}

/**
 * Turns hose `i` on the ground: a drawing annotation, seen only in 3D
 * (ARCHITECTURE.md D7). Undefined lets the drawing choose again. The hoses
 * after it move with its end; one with no direction of its own goes on in this
 * one's.
 */
export function setHeading<T extends LineData>(scenario: T, i: number, headingDeg: number | undefined): T {
  return withSection(scenario, i, ({ headingDeg: _, ...s }) =>
    headingDeg === undefined || !Number.isFinite(headingDeg) ? s : { ...s, headingDeg: wrapHeading(headingDeg) });
}

/**
 * Moves the coupling at the end of section `i` to a horizontal run and a
 * height, and in 3D to a direction (null for the drawing's own choice).
 * Everything downstream moves with it: later sections keep their own runs and
 * rises.
 */
export function moveCoupling<T extends LineData>(
  scenario: T,
  i: number,
  target: { runM: number; elevationM: number; headingDeg?: number | null },
): T {
  const section = scenario.sections[i];
  const mode = modeOf(section);
  const start = startElevationM(scenario, i);
  let run = Math.max(0, target.runM);
  let rise = within(target.elevationM, LIMITS.elevationM) - start;
  let length = section.lengthM;
  if (mode === "tether") {
    // The hose can't climb more than its own length, nor reach further than it.
    rise = clamp(rise, -length, length);
    run = Math.min(run, tautRunM(length, rise));
  } else {
    length = within(Math.ceil(Math.hypot(run, rise) * 2) / 2, LIMITS.lengthM);
  }
  const end = start + rise;
  const shift = end - section.endElevationM;
  const moved = {
    ...scenario,
    sections: scenario.sections.map((s, k) =>
      k < i ? s : k === i ? { ...s, lengthM: length, endElevationM: end, runM: run } : { ...s, endElevationM: s.endElevationM + shift },
    ),
  };
  return target.headingDeg === undefined ? moved : setHeading(moved, i, target.headingDeg ?? undefined);
}

/**
 * Sets a coupling's height. With fixed length, a taut hose stays taut (it
 * slides along its reach) and a slack one keeps its horizontal position;
 * free mode keeps the position and resizes the hose.
 */
export function setEndElevation<T extends LineData>(scenario: T, i: number, endElevationM: number): T {
  const section = scenario.sections[i];
  const mode = modeOf(section);
  const run = runsOf(scenario.sections)[i];
  const rise = section.endElevationM - startElevationM(scenario, i);
  const taut = section.lengthM - Math.hypot(run, rise) < 0.05;
  const newRise = within(endElevationM, LIMITS.elevationM) - startElevationM(scenario, i);
  const runM = mode === "tether" && taut ? tautRunM(section.lengthM, newRise) : run;
  return moveCoupling(scenario, i, { runM, elevationM: endElevationM });
}

/**
 * Sets a section's hose length. It can't be shorter than the section's rise.
 * A taut section (no stored run) stays taut and reaches further; a section
 * with a stored run keeps it, gaining slack, or is pulled in if the hose no
 * longer reaches.
 */
export function setSectionLength<T extends LineData>(scenario: T, i: number, lengthM: number): T {
  const section = scenario.sections[i];
  const rise = section.endElevationM - startElevationM(scenario, i);
  const length = Math.max(within(lengthM, LIMITS.lengthM), Math.ceil(Math.abs(rise) * 2) / 2);
  const runM = section.runM === undefined ? undefined : Math.min(section.runM, tautRunM(length, rise));
  return withSection(scenario, i, (s) => ({ ...s, lengthM: length, ...(runM === undefined ? {} : { runM }) }));
}

/** Takes the size's published C and diameter; the catalog id records where they came from. */
export function setSectionHose<T extends LineData>(scenario: T, index: number, hoseSizeId: string): T {
  const size = HOSE_SIZES.find((h) => h.id === hoseSizeId);
  if (!size) return scenario;
  return pruneAdapters(
    withSection(scenario, index, (s) => ({
      ...s,
      hoseSizeId: size.id,
      diameterIn: size.nominalDiameterIn,
      frictionCoefficient: size.frictionCoefficient,
    })),
  );
}

/** Applies a custom or flow-test-measured friction coefficient C to one section (keeps diameter/couplings). */
export function setSectionC<T extends LineData>(scenario: T, index: number, frictionCoefficient: number): T {
  if (!Number.isFinite(frictionCoefficient) || frictionCoefficient <= 0) return scenario;
  const clamped = Math.round(clamp(frictionCoefficient, 0.01, 200) * 100) / 100;
  return withSection(scenario, index, (s) => ({
    ...s,
    hoseSizeId: null,
    frictionCoefficient: clamped,
  }));
}

/**
 * Inserts a hose at position `at` (0 = at the pump outlet, sections.length =
 * just before the nozzle), like its neighbour, level and taut, so nothing
 * else moves. Inserted before the nozzle, the nozzle's fittings move to the
 * new end with the nozzle.
 */
export function insertSection<T extends LineData>(scenario: T, at: number): T {
  const n = scenario.sections.length;
  if (at < 0 || at > n) return scenario;
  const like = scenario.sections[Math.min(at, n - 1)];
  // A new hose like its neighbour, but its own part: no id (withElementIds gives one).
  const { endFittings: _, runM: __, lengthFree: ___, id: ____, headingDeg: _____, ...hose } = like;
  const added: ScenarioSection = { ...hose, endElevationM: startElevationM(scenario, at) };
  if (at < n) return { ...scenario, sections: [...scenario.sections.slice(0, at), added, ...scenario.sections.slice(at)] };
  const { endFittings, ...joined } = scenario.sections[n - 1];
  return {
    ...scenario,
    sections: [...scenario.sections.slice(0, -1), joined, endFittings ? { ...added, endFittings } : added],
  };
}

/** Appends a hose at the end, level with where the line ends. */
export const addSection = <T extends LineData>(scenario: T): T => insertSection(scenario, scenario.sections.length);

/**
 * Splits section `i` into two hoses of half its length (to 0.5 m), joined
 * halfway up its rise. The downstream coupling keeps its fittings.
 */
export function splitSection<T extends LineData>(scenario: T, i: number): T {
  const s = scenario.sections[i];
  const first = Math.round(s.lengthM) / 2;
  if (first < LIMITS.lengthM.min || s.lengthM - first < LIMITS.lengthM.min) return scenario;
  const start = startElevationM(scenario, i);
  const run = runsOf(scenario.sections)[i];
  const { endFittings: _, ...hose } = s;
  const half = (part: number) => (s.runM === undefined ? {} : { runM: (run * part) / s.lengthM });
  const a: ScenarioSection = { ...hose, lengthM: first, endElevationM: start + ((s.endElevationM - start) * first) / s.lengthM, ...half(first) };
  // The upstream half keeps the hose's id; the downstream half is a new part.
  const { id: _id, ...rest } = s;
  const b: ScenarioSection = { ...rest, lengthM: s.lengthM - first, ...half(s.lengthM - first) };
  return { ...scenario, sections: [...scenario.sections.slice(0, i), a, b, ...scenario.sections.slice(i + 1)] };
}

/**
 * Joins the two hoses at coupling `joint` (1 … sections.length − 1) into one
 * of the upstream hose's size and their combined length. The fittings at that
 * coupling go with it.
 */
export function mergeAtJoint<T extends LineData>(scenario: T, joint: number): T {
  const n = scenario.sections.length;
  if (joint < 1 || joint > n - 1) return scenario;
  const [a, b] = [scenario.sections[joint - 1], scenario.sections[joint]];
  const runs = runsOf(scenario.sections);
  const { endFittings: _, runM: __, ...hose } = a;
  const merged: ScenarioSection = {
    ...hose,
    lengthM: within(a.lengthM + b.lengthM, LIMITS.lengthM),
    endElevationM: b.endElevationM,
    ...(a.runM === undefined && b.runM === undefined ? {} : { runM: runs[joint - 1] + runs[joint] }),
    ...(b.endFittings ? { endFittings: b.endFittings } : {}),
  };
  return pruneAdapters({ ...scenario, sections: [...scenario.sections.slice(0, joint - 1), merged, ...scenario.sections.slice(joint + 1)] });
}

/**
 * Removes a section; the line closes up, so everything downstream drops by
 * its rise. The fittings at its downstream coupling go with it, except at the
 * nozzle: removing the last hose, the nozzle keeps its fittings.
 */
export function removeSection<T extends LineData>(scenario: T, index: number): T {
  const n = scenario.sections.length;
  if (n <= 1 || index < 0 || index >= n) return scenario;
  const removed = scenario.sections[index];
  const rise = removed.endElevationM - startElevationM(scenario, index);
  const sections = scenario.sections
    .filter((_, i) => i !== index)
    .map((s, i) => (i < index ? s : { ...s, endElevationM: within(s.endElevationM - rise, LIMITS.elevationM) }));
  if (index === n - 1) {
    const { endFittings: _, ...last } = sections[n - 2];
    sections[n - 2] = removed.endFittings ? { ...last, endFittings: removed.endFittings } : last;
  }
  return pruneAdapters({ ...scenario, sections });
}

export function setNozzleOpen<T extends LineData>(scenario: T, open: boolean): T {
  return { ...scenario, nozzle: { ...scenario.nozzle, open } };
}

export function nozzleFromSpec(spec: NozzleSpec): Scenario["nozzle"] {
  return {
    kind: spec.kind, specId: spec.id, inletIn: spec.inletIn,
    settingsGpm: [...spec.settingsGpm],
    ...(spec.minFlowGpm !== undefined ? { minFlowGpm: spec.minFlowGpm } : {}),
    ...(spec.maxFlowGpm !== undefined ? { maxFlowGpm: spec.maxFlowGpm } : {}),
    ratedFlowGpm: spec.ratedFlowGpm, ratedPressurePsi: spec.ratedPressurePsi,
    pattern: 0, open: true, design: spec.design, aimDeg: DEFAULT_AIM_DEG,
    ...(spec.design === "smooth-bore" ? { tipIn: spec.tipIn } : {}),
  };
}

export function setNozzleSpec<T extends LineData>(scenario: T, specId: string): T {
  const spec = NOZZLE_SPECS.find((n) => n.id === specId);
  if (!spec) return scenario;
  if (spec.design === "open-end") return removeNozzle(scenario);
  return pruneAdapters({
    ...scenario,
    nozzle: {
      ...nozzleFromSpec(spec),
      ...(scenario.nozzle.id === undefined ? {} : { id: scenario.nozzle.id }),
      pattern: scenario.nozzle.pattern,
      aimDeg: scenario.nozzle.aimDeg,
      // A nozzle put back on an open end starts shut, as one is screwed on.
      open: scenario.nozzle.design === "open-end" ? false : scenario.nozzle.open,
    },
  });
}

/**
 * Takes the nozzle off (MODEL.md §3.4d): the line ends in its coupling and
 * flows through it. The nozzle's other fields stay, so "Poner pitón" can put
 * the same one back.
 */
export function removeNozzle<T extends LineData>(scenario: T): T {
  return pruneAdapters({ ...scenario, nozzle: { ...scenario.nozzle, design: "open-end", open: true } });
}

export function defaultNozzleId(sections: ScenarioSection[], design: "fog" | "smooth-bore") {
  const large = endBoreIn(sections) >= 2.5;
  if (design === "smooth-bore") return large ? "AKR-2393-1-1-8" : "AKR-439-15-16";
  return large ? "PRO-368" : "AKR-17204001";
}

/** Puts back the nozzle an open end came from (its catalog spec), else the default combination nozzle. */
export function attachNozzle<T extends LineData>(scenario: T): T {
  const back = NOZZLE_SPECS.find((n) => n.id === scenario.nozzle.specId && n.design !== "open-end");
  return setNozzleSpec(scenario, back?.id ?? defaultNozzleId(scenario.sections, "fog"));
}

/**
 * A hand-entered rating: the values are the user's, so the catalog id no
 * longer applies. A typed flow makes it a single-rating nozzle; a typed
 * pressure keeps a gallonage ring (all its settings share the pressure).
 */
export function setNozzleRating<T extends LineData>(
  scenario: T,
  rating: { ratedFlowGpm?: number; ratedPressurePsi?: number },
): T {
  const { nozzle } = scenario;
  const typedFlow = rating.ratedFlowGpm !== undefined;
  // Retain a stored physical inlet when editing the rating. Legacy custom
  // nozzles without one keep their unspecified fit. A typed rating is fog.
  const { design: _d, tipIn: _t, minFlowGpm, maxFlowGpm, ...fog } = nozzle;
  // The band of flows belongs to an automatic nozzle, which a typed flow ends.
  const band = typedFlow || minFlowGpm === undefined || maxFlowGpm === undefined ? {} : { minFlowGpm, maxFlowGpm };
  return pruneAdapters({
    ...scenario,
    nozzle: {
      ...fog,
      ...band,
      specId: null,
      design: "fog",
      kind: typedFlow ? "fixed-orifice" : nozzle.kind,
      settingsGpm: typedFlow ? [] : nozzle.settingsGpm,
      ratedFlowGpm: within(rating.ratedFlowGpm ?? nozzle.ratedFlowGpm, LIMITS.ratedFlowGpm),
      ratedPressurePsi: within(rating.ratedPressurePsi ?? nozzle.ratedPressurePsi, LIMITS.ratedPressurePsi),
    },
  });
}

/** Turns the gallonage ring to one of its settings. */
export function setNozzleSetting<T extends LineData>(scenario: T, flowGpm: number): T {
  if (!scenario.nozzle.settingsGpm.includes(flowGpm)) return scenario;
  return { ...scenario, nozzle: { ...scenario.nozzle, ratedFlowGpm: flowGpm } };
}

export function setNozzleAim<T extends LineData>(scenario: T, aimDeg: number): T {
  return { ...scenario, nozzle: { ...scenario.nozzle, aimDeg: clamp(aimDeg, 0, 90) } };
}

/** 0 straight stream … 1 wide fog: drawing only. */
export function setNozzlePattern<T extends LineData>(scenario: T, pattern: number): T {
  return { ...scenario, nozzle: { ...scenario.nozzle, pattern: clamp(pattern, 0, 1) } };
}

/** The method the line is calculated with ("Método", MODEL.md §4). */
export function setMethod(scenario: Scenario, methodId: MethodId): Scenario {
  return { ...scenario, methodId };
}

export function setName(scenario: Scenario, name: string): Scenario {
  return { ...scenario, name: name.slice(0, 80) };
}

/** Floor-to-floor height, metres: drawing and snapping only. */
export function setFloorHeight(scenario: Scenario, floorHeightM: number): Scenario {
  return { ...scenario, floorHeightM: within(floorHeightM, LIMITS.floorHeightM) };
}

export const floorOf = (scenario: LineData) => scenario.floorHeightM;

/**
 * "Tendida nueva": one flat 15 m length of 1½″ and an Akron Turbojet 1720, the
 * pump at the round pressure that gives it its full flow, keeping the current method; built from the catalog.
 */
export function blankLine(scenario: Scenario): Scenario {
  const hose = HOSE_SIZES.find((h) => h.id === "1-1/2")!;
  const sections = [{ hoseSizeId: hose.id, diameterIn: hose.nominalDiameterIn, frictionCoefficient: hose.frictionCoefficient, lengthM: 15, endElevationM: 0 }];
  const specId = defaultNozzleId(sections, "fog");
  const nozzle = NOZZLE_SPECS.find(spec => spec.id === specId)!;
  return {
    schema: scenario.schema,
    version: scenario.version,
    name: "Tendida nueva",
    methodId: scenario.methodId,
    autoFittings: scenario.autoFittings,
    floorHeightM: scenario.floorHeightM,
    source: { kind: "fixed-pressure", pressurePsi: 110 },
    sections,
    nozzle: nozzleFromSpec(nozzle),
  };
}

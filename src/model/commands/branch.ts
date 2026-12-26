import { WYE_DEVICES, type WyeDevice } from "../../hydraulics/catalog.ts";
import { HOSE_SIZES } from "../../hydraulics/references.ts";
import { branchesOf, type LineData, type ScenarioDischarge, type Scenario, type ScenarioBranch, type ScenarioNozzle } from "../../hydraulics/scenario.ts";
import { attachNozzle } from "./edit.ts";
import {
  isEmptyOutlet, leafPath, segmentAt, segmentEndElevation, shiftBranch, withBranches,
  type BranchPath, type Junction, type LineView, type ScenarioSegment,
} from "../line.ts";

// The line helpers live in src/model/line.ts (ARCHITECTURE.md step 3).
export { isEmptyOutlet, leafPath, segmentAt, segmentEndElevation, shiftBranch, type BranchPath, type Junction, type ScenarioSegment };



/** Changes one segment without replacing its ancestors or siblings. */
export function editSegment(
  scenario: Scenario,
  path: readonly string[],
  change: (segment: ScenarioSegment) => ScenarioSegment,
): Scenario {
  if (!segmentAt(scenario, path)) return scenario;
  function visit(segment: ScenarioSegment, depth: number): ScenarioSegment {
    if (depth === path.length) return change(segment);
    return withBranches(segment, branchesOf(segment).map(branch =>
      branch.id === path[depth] ? visit(branch, depth + 1) as ScenarioBranch : branch));
  }
  return visit(scenario, 0) as Scenario;
}



/** Stored heights are always relative to the pump, including nested branches. */
export function segmentStartElevation(scenario: Scenario, path: readonly string[]): number {
  if (path.length === 0) return 0;
  const parent = segmentAt(scenario, path.slice(0, -1));
  return parent ? segmentEndElevation(parent) : 0;
}


export type SegmentEntry = {
  path: BranchPath;
  segment: ScenarioSegment;
  label: string;
  depth: number;
  /** An ancestor gate is shut; this branch's own gate is still independently editable. */
  upstreamClosed: boolean;
};

export function flattenSegments(scenario: Scenario): SegmentEntry[] {
  const entries: SegmentEntry[] = [];
  function visit(segment: ScenarioSegment, path: BranchPath, upstreamClosed: boolean) {
    entries.push({ path, segment, label: path.length ? segment.name : "Alimentación", depth: path.length, upstreamClosed });
    for (const branch of branchesOf(segment)) {
      visit(branch, [...path, branch.id], upstreamClosed || ("open" in segment && !segment.open));
    }
  }
  visit(scenario, [], false);
  return entries;
}

/** A new nozzle like `nozzle`: a new part, so no id (withElementIds gives one). */
const copyNozzle = ({ id: _, ...nozzle }: ScenarioNozzle): ScenarioNozzle => ({ ...nozzle, settingsGpm: [...nozzle.settingsGpm] });

function nextId(scenario: Scenario, reservedIds: readonly string[]) {
  const used = new Set([...flattenSegments(scenario).flatMap(({ path }) => path), ...reservedIds]);
  let number = 1;
  while (used.has(`line-${number}`)) number++;
  return number;
}

function defaultHose(endElevationM: number, hoseSizeId = "1-1/2") {
  const hose = HOSE_SIZES.find((size) => size.id === hoseSizeId)!;
  return { hoseSizeId: hose.id, diameterIn: hose.nominalDiameterIn, frictionCoefficient: hose.frictionCoefficient, lengthM: 30, endElevationM };
}

function newBranch(scenario: Scenario, parent: ScenarioSegment, reservedIds: string[] = []): ScenarioBranch {
  const number = nextId(scenario, reservedIds);
  return {
    id: `line-${number}`,
    name: `Línea ${number}`,
    open: true,
    sections: [defaultHose(segmentEndElevation(parent))],
    nozzle: copyNozzle(parent.nozzle),
  };
}

/**
 * An empty outlet (MODEL.md §2): no hose, gate shut, an open end that keeps
 * the nozzle it will get when a line is connected.
 */
function newOutlet(scenario: Scenario, parent: ScenarioSegment, reservedIds: string[]): ScenarioBranch {
  const number = nextId(scenario, reservedIds);
  return { id: `line-${number}`, name: `Línea ${number}`, open: false, sections: [], nozzle: { ...copyNozzle(parent.nozzle), design: "open-end", open: true } };
}


/** The device's other outlets, empty, after `first`. */
function outletsAfter(scenario: Scenario, parent: ScenarioSegment, first: ScenarioBranch, device: WyeDevice): ScenarioBranch[] {
  const out = [first];
  while (out.length < WYE_DEVICES[device].outlets) out.push(newOutlet(scenario, parent, out.map((b) => b.id)));
  return out;
}

/**
 * A wye at a segment's coupling `at` (1 … its hose count; UX.md §2): the
 * hoses after it, with the nozzle or wye they lead to, become the first
 * outlet and the others start empty. At the segment's end the first outlet
 * is a new hose carrying the line's nozzle. The segment keeps its old nozzle
 * as the inactive value `removeWye` restores.
 */
export function insertWye(scenario: Scenario, path: readonly string[], at: number, device: WyeDevice = "wye"): Scenario {
  const segment = segmentAt(scenario, path);
  if (!segment || at < 1 || at > segment.sections.length || (at === segment.sections.length && segment.wye)) return scenario;
  const number = nextId(scenario, []);
  const made: ScenarioBranch = at === segment.sections.length
    ? newBranch(scenario, segment)
    : {
        id: `line-${number}`, name: `Línea ${number}`, open: true,
        sections: segment.sections.slice(at), nozzle: copyNozzle(segment.nozzle),
        ...(segment.wye ? { wye: segment.wye } : {}),
      };
  // The live nozzle moves to the first outlet with its id; the copy the
  // segment keeps for removeWye is inactive and gives its id up.
  const first: ScenarioBranch = { ...made, nozzle: { ...made.nozzle, ...(segment.nozzle.id === undefined ? {} : { id: segment.nozzle.id }) } };
  return editSegment(scenario, path, (s) => ({
    ...s,
    nozzle: copyNozzle(s.nozzle),
    sections: s.sections.slice(0, at),
    wye: { device, branches: outletsAfter(scenario, s, first, device) },
  }));
}

/** A wye at the end of the segment: its first outlet continues the line. */
export const addWye = (scenario: Scenario, path: readonly string[], device: WyeDevice = "wye") =>
  insertWye(scenario, path, segmentAt(scenario, path)?.sections.length ?? 0, device);

/**
 * Takes the wye away. With one outlet connected, that line rejoins the
 * segment (the inverse of `insertWye`); with more, every line goes with it.
 */
export function removeWye(scenario: Scenario, path: readonly string[]): Scenario {
  return editSegment(scenario, path, (segment) => {
    const { wye, ...rest } = segment;
    const connected = wye?.branches.filter((b) => !isEmptyOutlet(b)) ?? [];
    if (connected.length !== 1) return rest;
    const only = connected[0];
    return { ...rest, sections: [...segment.sections, ...only.sections], nozzle: only.nozzle, ...(only.wye ? { wye: only.wye } : {}) };
  });
}

/** Connects a line to an empty outlet: a hose and the nozzle it kept. Its gate stays as it was. */
export function connectOutlet(scenario: Scenario, path: readonly string[], hoseSizeId = "1-1/2"): Scenario {
  const start = segmentStartElevation(scenario, path);
  return editSegment(scenario, path, (segment) => {
    if (!isEmptyOutlet(segment)) return segment;
    const { wye: _wye, discharges: _discharges, ...line } = scenario;
    const narrow: LineData = { ...line, sections: [defaultHose(start, hoseSizeId)], nozzle: segment.nozzle };
    const fitted = attachNozzle(narrow);
    return { ...segment, sections: fitted.sections, nozzle: fitted.nozzle };
  });
}

export type BranchReason =
  | "only-connected-outlet"
  | "no-wye"
  | "disconnect-outlet-first"
  | "branch-limit"
  | "wye-needs-hose"
  | "existing-wye"
  | "unknown-joint"
  | "wye-depth-limit"
  | "section-limit";

/** Why an outlet's line can't be disconnected, or null. */
export function disconnectLimit(scenario: Scenario, path: readonly string[]): BranchReason | null {
  if (scenario.discharges && path.length === 1) return null;
  const parent = segmentAt(scenario, path.slice(0, -1));
  const connected = parent ? branchesOf(parent).filter((b) => !isEmptyOutlet(b)) : [];
  return connected.length <= 1 ? "only-connected-outlet" : null;
}

/** Takes an outlet's line off (hoses, nozzle, any wye after it); the gate shuts first. */
export function disconnectOutlet(scenario: Scenario, path: readonly string[]): Scenario {
  if (!path.length || disconnectLimit(scenario, path)) return scenario;
  return editSegment(scenario, path, (segment) => {
    const { wye: _, opening: __, ...rest } = segment as ScenarioBranch;
    return { ...rest, open: false, sections: [], nozzle: { ...segment.nozzle, design: "open-end", open: true } };
  });
}

/** Why the wye at `path` can't become `device`, or null. */
export function deviceLimit(scenario: Scenario, path: readonly string[], device: WyeDevice): BranchReason | null {
  const wye = segmentAt(scenario, path)?.wye;
  if (!wye) return "no-wye";
  const spare = wye.branches.length - WYE_DEVICES[device].outlets;
  if (spare > 0 && wye.branches.filter(isEmptyOutlet).length < spare) return "disconnect-outlet-first";
  if (spare < 0 && flattenSegments(scenario).length - 1 - spare > BRANCH_LIMITS.branches) return "branch-limit";
  return null;
}

/** Bifurco ↔ trifurco: a new outlet starts empty; going down drops the last empty one. */
export function setDevice(scenario: Scenario, path: readonly string[], device: WyeDevice): Scenario {
  if (deviceLimit(scenario, path, device)) return scenario;
  return editSegment(scenario, path, (segment) => {
    const wye = segment.wye!;
    let branches = [...wye.branches];
    while (branches.length > WYE_DEVICES[device].outlets) {
      const i = branches.findLastIndex(isEmptyOutlet);
      branches = branches.filter((_, j) => j !== i);
    }
    while (branches.length < WYE_DEVICES[device].outlets) branches.push(newOutlet(scenario, segment, branches.map((b) => b.id)));
    return { ...segment, wye: { ...wye, device, branches } };
  });
}

export function toggleGate(scenario: Scenario, path: readonly string[]): Scenario {
  if (!path.length) return scenario;
  return editSegment(scenario, path, (segment) => {
    const { opening: _, ...rest } = segment as ScenarioBranch;
    return { ...rest, open: !rest.open };
  });
}

/** Sets a branch/discharge gate valve opening in [0, 1] (MODEL.md §3.5b). */
export function setGateOpening(scenario: Scenario, path: readonly string[], rawOpening: number): Scenario {
  if (!path.length || !Number.isFinite(rawOpening)) return scenario;
  const opening = Math.max(0, Math.min(1, Math.round(rawOpening * 100) / 100));
  return editSegment(scenario, path, (segment) => {
    const { opening: _, ...rest } = segment as ScenarioBranch;
    if (opening <= 0) return { ...rest, open: false };
    if (opening >= 1) return { ...rest, open: true };
    return { ...rest, open: true, opening };
  });
}

/**
 * The parser's structural limits (scenario.ts): put a wye or a branch in the
 * UI only when the document it builds still parses. A UI that offers an edit
 * the parser rejects is a bug, not a hydraulic state.
 */
export const BRANCH_LIMITS = {
  /** At most 8 nested wyes; a wye at depth 8 is the last the parser accepts. */
  wyeDepth: 8,
  /** At most 64 branches in the whole tree. */
  branches: 64,
  /** At most 100 sections from the source across the whole tree. */
  sections: 100,
} as const;

function maxWyeDepth(segment: ScenarioSegment): number {
  if (!segment.wye) return 0;
  return 1 + Math.max(...segment.wye.branches.map(maxWyeDepth));
}

export const totalSections = (scenario: Scenario) => flattenSegments(scenario).reduce((sum, { segment }) => sum + segment.sections.length, 0);

/** Why the lay can't take one more hose, or null. */
export const sectionLimit = (tree: Scenario): BranchReason | null =>
  totalSections(tree) >= BRANCH_LIMITS.sections ? "section-limit" : null;

/** The segment holding the line's coupling `joint` (1 … its hoses), and its index in it. */
function jointOwner(view: LineView, joint: number): { path: BranchPath; at: number } | null {
  if (joint < 1) return null;
  const hose = view.line.sections[joint - 1]?.id;
  if (hose === undefined) return null;
  for (const segment of view.segments) {
    const index = segment.sectionIds.indexOf(hose);
    if (index >= 0) return { path: segment.path, at: index + 1 };
  }
  return null;
}

/**
 * Why a wye can't go at the drawn line's coupling `joint`, or null. Mirrors
 * the parser's own checks (depth, branch and section counts); a UI that
 * offers an edit the parser rejects is a bug, not a hydraulic state.
 */
export function wyeLimit(tree: Scenario, view: LineView, joint: number, device: WyeDevice = "wye"): BranchReason | null {
  if (joint === 0) return "wye-needs-hose";
  if (view.junctions.some((j) => j.joint === joint)) return "existing-wye";
  const owner = jointOwner(view, joint);
  if (!owner) return "unknown-joint";
  const segment = segmentAt(tree, owner.path)!;
  const below = owner.at < segment.sections.length ? maxWyeDepth(segment) : 0;
  if (owner.path.length - (tree.discharges ? 1 : 0) + 1 + below > BRANCH_LIMITS.wyeDepth) return "wye-depth-limit";
  if (flattenSegments(tree).length - 1 + WYE_DEVICES[device].outlets > BRANCH_LIMITS.branches) return "branch-limit";
  if (owner.at === segment.sections.length && totalSections(tree) >= BRANCH_LIMITS.sections) return "section-limit";
  return null;
}

/**
 * The whole lay with a wye at the drawn line's coupling `joint`, and the
 * drawn path through it: the line goes on through the wye's first outlet.
 */
export function insertWyeAtJoint(tree: Scenario, view: LineView, joint: number, device: WyeDevice = "wye"): { tree: Scenario; path: BranchPath } {
  const owner = jointOwner(view, joint);
  if (!owner) return { tree, path: view.path };
  const next = insertWye(tree, owner.path, owner.at, device);
  const first = next === tree ? undefined : segmentAt(next, owner.path)?.wye?.branches[0].id;
  return { tree: next, path: first === undefined ? view.path : [...owner.path, first, ...view.path.slice(owner.path.length)] };
}

/** Every pump-to-nozzle path of the lay, in outlet order; empty outlets aren't lines. */
export function leafPaths(scenario: Scenario): BranchPath[] {
  const out: BranchPath[] = [];
  const visit = (segment: ScenarioSegment, path: BranchPath) => {
    if (isEmptyOutlet(segment)) return;
    if (!branchesOf(segment).length) out.push(path);
    else for (const b of branchesOf(segment)) visit(b, [...path, b.id]);
  };
  visit(scenario, []);
  return out;
}

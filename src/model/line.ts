import type { WyeDevice } from "../hydraulics/catalog.ts";
import {
  branchesOf, couplingOf,
  type LineData, type Scenario, type ScenarioBranch, type ScenarioDischarge,
} from "../hydraulics/scenario.ts";

/**
 * One pump-to-nozzle line of a lay, as a plain value (ARCHITECTURE.md §5.2,
 * migration step 3). It replaces `branch-edit.ts`'s `pathView` and
 * `applyPathEdit`: no `WeakMap`, no object identity, no section counts or
 * positional hints. Parts are matched by their element ids, so an edit maps
 * back into the tree by what it touched, not by where it sat.
 */

/** The horizontal distance a taut hose of length L covers while rising Δh. */
export function tautRunM(lengthM: number, riseM: number) {
  return Math.sqrt(Math.max(0, lengthM * lengthM - riseM * riseM));
}

/** Each section's horizontal run: its stored run, or taut when it has none. */
export function runsOf(sections: readonly { lengthM: number; endElevationM: number; runM?: number }[]) {
  let previous = 0;
  return sections.map((s) => {
    const run = s.runM ?? tautRunM(s.lengthM, s.endElevationM - previous);
    previous = s.endElevationM;
    return run;
  });
}

/** A path is a list of stable branch ids; the empty path is the shared feed. */
export type BranchPath = string[];
export type ScenarioSegment = Scenario | ScenarioBranch;

/** One wye on the line, at `joint` (counted along the line). */
export type Junction = {
  joint: number;
  /** The segment that owns the wye. */
  owner: BranchPath;
  device: WyeDevice;
  pump?: boolean;
  /** `empty`: nothing connected (MODEL.md §2); never the drawn one. */
  outlets: { id: string; path: BranchPath; name: string; open: boolean; active: boolean; empty: boolean }[];
};

export type LineView = {
  /** The path ending at a nozzle (one branch id per wye). */
  path: BranchPath;
  /** The nozzle the line ends at. */
  nozzleId: string;
  /** The segments the line runs through, feed first, with their hoses' ids. */
  segments: { path: BranchPath; sectionIds: string[] }[];
  junctions: Junction[];
  /**
   * The line's own values, flattened for the single-line edit helpers
   * (`commands/edit.ts`) and the drawing until they target ids. A value only:
   * nothing recovers the tree from it; `editLine` takes the tree explicitly.
   */
  line: LineData;
};

export function segmentAt(scenario: Scenario, path: readonly string[]): ScenarioSegment | undefined {
  let segment: ScenarioSegment = scenario;
  for (const id of path) {
    const branch: ScenarioBranch | undefined = branchesOf(segment).find((candidate) => candidate.id === id);
    if (!branch) return undefined;
    segment = branch;
  }
  return segment;
}

export function withBranches(segment: ScenarioSegment, branches: ScenarioBranch[]): ScenarioSegment {
  return "discharges" in segment && segment.discharges
    ? { ...segment, discharges: branches as ScenarioDischarge[] }
    : { ...segment, wye: { ...segment.wye!, branches } };
}

export const segmentEndElevation = (segment: ScenarioSegment) => segment.sections.at(-1)?.endElevationM ?? 0;

/** Moving a junction carries all descendants, keeping every hose's own rise. */
export function shiftBranch(branch: ScenarioBranch, deltaM: number): ScenarioBranch {
  if (deltaM === 0) return branch;
  return {
    ...branch,
    sections: branch.sections.map((section) => ({ ...section, endElevationM: section.endElevationM + deltaM })),
    ...(branch.wye ? { wye: { ...branch.wye, branches: branch.wye.branches.map((child) => shiftBranch(child, deltaM)) } } : {}),
  };
}

export const isEmptyOutlet = (segment: ScenarioSegment) => segment.sections.length === 0 && branchesOf(segment).length === 0;

/** Extends a path through wyes to a nozzle: the remembered branch where it exists, else the first open one, else the first. */
export function leafPath(scenario: Scenario, path: readonly string[]): BranchPath {
  const out: string[] = [];
  let segment: ScenarioSegment = scenario;
  for (let depth = 0; branchesOf(segment).length; depth++) {
    const branches: ScenarioBranch[] = branchesOf(segment);
    const lines = branches.filter((b) => !isEmptyOutlet(b));
    const next: ScenarioBranch = lines.find((b) => b.id === path[depth]) ?? lines.find((b) => b.open) ?? lines[0] ?? branches.find(b => b.id === path[depth]) ?? branches[0];
    out.push(next.id);
    segment = next;
  }
  return out;
}

/** The line to a nozzle, named by the path towards it (completed by `leafPath`). */
export function lineTo(scenario: Scenario, wanted: readonly string[]): LineView {
  const path = leafPath(scenario, wanted);
  const chain: ScenarioSegment[] = [scenario];
  for (const id of path) chain.push(branchesOf(chain.at(-1)!).find((b) => b.id === id)!);
  const junctions: Junction[] = [];
  let joint = 0;
  for (let i = 0; i < chain.length - 1; i++) {
    joint += chain[i].sections.length;
    const owner = path.slice(0, i);
    junctions.push({
      joint,
      owner,
      device: chain[i].wye?.device ?? "wye",
      pump: i === 0 && !!scenario.discharges,
      outlets: branchesOf(chain[i]).map((b) => ({ id: b.id, path: [...owner, b.id], name: b.name, open: b.open, active: b.id === path[i], empty: isEmptyOutlet(b) })),
    });
  }
  const discharge = scenario.discharges?.find(d => d.id === path[0]);
  const leaf = chain.at(-1)!;
  const sections = chain.flatMap((s) => s.sections);
  return {
    path,
    nozzleId: leaf.nozzle.id!,
    segments: chain.map((s, i) => ({ path: path.slice(0, i), sectionIds: s.sections.map((x) => x.id!) })),
    junctions,
    line: {
      sections,
      nozzle: leaf.nozzle,
      source: discharge ? { ...scenario.source, outletSizeIn: discharge.outletSizeIn, fittings: discharge.fittings } : scenario.source,
      name: scenario.name,
      methodId: scenario.methodId,
      floorHeightM: scenario.floorHeightM,
      autoFittings: scenario.autoFittings,
    },
  };
}

/** The id of the line's hose at `index`, clamped to the last one: how a positional hint becomes an anchor. */
export const anchorAt = (view: LineView, index: number | undefined): string | undefined =>
  index === undefined || !view.line.sections.length ? undefined : view.line.sections[Math.min(Math.max(index, 0), view.line.sections.length - 1)].id;

/**
 * Writes an edit of the line back into the tree. Every hose stays in the
 * segment that owns its id; a new hose (no id yet) joins the segment of
 * `anchor` (the hose it was added at), else the last segment. The edit is
 * refused (the tree returned unchanged) if it would empty a segment or
 * interleave segments. A moved wye carries its other outlets with it,
 * keeping each hose's own rise. Line-wide values (name, source, method,
 * fittings mode, floor height) come from the edited line.
 */
export function editLine(scenario: Scenario, view: LineView, edited: LineData, anchor?: string): Scenario {
  if (edited === view.line) return scenario;
  const owner = new Map<string, number>();
  view.segments.forEach((segment, depth) => segment.sectionIds.forEach((id) => owner.set(id, depth)));
  const last = view.segments.length - 1;
  const fallback = anchor !== undefined && owner.has(anchor) ? owner.get(anchor)! : last;
  const slices: Scenario["sections"][] = view.segments.map(() => []);
  let depth = 0;
  for (const section of edited.sections) {
    const d = section.id !== undefined && owner.has(section.id) ? owner.get(section.id)! : fallback;
    if (d < depth) return scenario;
    depth = d;
    slices[d].push(section);
  }
  if (view.segments.some((segment, d) => segment.sectionIds.length > 0 && slices[d].length === 0)) return scenario;

  function rebuild(segment: ScenarioSegment, d: number): ScenarioSegment {
    const sections = slices[d];
    if (d === view.path.length) return { ...segment, sections, nozzle: edited.nozzle };
    const moved = (sections.at(-1)?.endElevationM ?? 0) - segmentEndElevation(segment);
    return withBranches({ ...segment, sections }, branchesOf(segment).map(b =>
      b.id === view.path[d] ? rebuild(b, d + 1) as ScenarioBranch : shiftBranch(b, moved)));
  }
  let root = rebuild(scenario, 0) as Scenario;
  if (root.discharges) root = { ...root, discharges: root.discharges.map(d => d.id === view.path[0]
    ? { ...d, outletSizeIn: edited.source.outletSizeIn ?? (d.sections.length ? couplingOf(d.sections[0]) : d.outletSizeIn), fittings: edited.source.fittings } : d) };
  return {
    ...root,
    name: edited.name,
    source: root.discharges ? { ...edited.source, outletSizeIn: undefined, fittings: undefined } : edited.source,
    methodId: edited.methodId,
    autoFittings: edited.autoFittings,
    floorHeightM: edited.floorHeightM,
  };
}

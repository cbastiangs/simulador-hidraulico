/**
 * The lay in space (docs/UX.md §11): where every hose of the tree lies on the
 * street, in metres. x runs along the street from the pump's outlet, y is
 * height, and z is to the right as you walk away from the pump, towards the
 * viewer of the side view.
 *
 * The side view is this lay unrolled: runs, heights and lengths are the
 * document's and are never changed here. What the side view cannot show is the
 * way each hose goes on the ground. That is `headingDeg` where someone turned
 * the hose; otherwise this file chooses it: a line on the ground keeps its own
 * lane along the street, and a line that climbs goes to the houses on the
 * truck's right, up the front and onto the roof its crew works from.
 *
 * Pure functions, drawing only: nothing here is a hydraulic number.
 */

import type { WyeDevice } from "$hydraulics/catalog.ts";
import { branchesOf, DEFAULT_AIM_DEG, type Scenario, type ScenarioNozzle, type ScenarioSection } from "$hydraulics/scenario.ts";
import { HANDS, TRUCK_BACK_M, TRUCK_OUTLET_X, outletHeightM } from "$lib/canvas/street-equipment.ts";
import { isEmptyOutlet, tautRunM, type BranchPath, type ScenarioSegment } from "../../model/line.ts";
import { direction, hosePath, onPad, type Edge, type HosePoint, type Pad, type Vec3 } from "./hose3d.ts";

export type { HosePoint, Pad, Vec3 } from "./hose3d.ts";

/** The street across, in z: the truck stands on 0, beside the kerb on its right. */
export const STREET = { wallZ: -5, kerbZ: -2.1, farKerbZ: 6.9, pavementM: 2.9 } as const;

/** Between two lines on the ground, and between two that climb while they are still on it. */
const LANE_M = 2.4;
const APPROACH_M = 1.6;
/** A crew's place on a roof: from the front wall, from the next crew, and from the front of a higher house behind. */
const ROOF = { insideM: 1.2, laneM: 1.4, stripM: 2.9 } as const;
/** In a pit it stands further back, or the street's edge would hide it. */
const PIT_INSIDE_M = 3.4;
const insideM = (topM: number) => (topM < 0 ? PIT_INSIDE_M : ROOF.insideM);
/** An automatic hose goes along the street more than across it: at most 60° aside. */
const MOST_ASIDE = Math.sin(Math.PI / 3);
/** A crew on a roof plays its stream out over the street, not along the house fronts. */
const ROOF_AIM_DEG = 18;
/** Off the street from this height, up or down, a line looks for a house; under it a step is enough. */
const CLIMBS_M = 0.5;
const STEP_M = 0.05;

const climbs = (m: number) => Math.abs(m) > CLIMBS_M;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const rad = (deg: number) => (deg * Math.PI) / 180;
const degrees = (radians: number) => (radians * 180) / Math.PI;
/** From one direction to another, the short way round. */
export const turnDeg = (from: number, to: number) => ((((to - from + 180) % 360) + 360) % 360) - 180;

export type Hose3d = {
  id: string;
  /** The segment that owns it. */
  line: BranchPath;
  diameterIn: number;
  lengthM: number;
  runM: number;
  headingDeg: number;
  /** Someone chose its direction; otherwise the layout did. */
  turned: boolean;
  from: Vec3;
  to: Vec3;
  path: HosePoint[];
};

/** The coupling at the end of a hose, by that hose's id. */
export type Coupling3d = { id: string; line: BranchPath; at: Vec3; headingDeg: number };

export type Outlet3d = { id: string; path: BranchPath; name: string; open: boolean; empty: boolean; headingDeg: number };
export type Wye3d = { id: string; line: BranchPath; at: Vec3; headingDeg: number; device: WyeDevice; outlets: Outlet3d[] };

export type Nozzle3d = {
  id: string;
  line: BranchPath;
  /** Where the crew stands, and the nozzle in their hands. */
  at: Vec3;
  hands: Vec3;
  headingDeg: number;
  aimDeg: number;
  nozzle: ScenarioNozzle;
};

/** A discharge at the truck's rear; `path` is empty for a truck with a single line. */
export type Port3d = { path: BranchPath; name: string; at: Vec3; open: boolean; empty: boolean };

export type Lay3d = {
  ports: Port3d[];
  hoses: Hose3d[];
  couplings: Coupling3d[];
  wyes: Wye3d[];
  nozzles: Nozzle3d[];
  pads: Pad[];
};

type Hop = { section: ScenarioSection; fromM: number; toM: number; runM: number };
/** A segment of the tree with what the layout gives it: its lane on the street and its place on a roof. */
type Stem = { path: BranchPath; segment: ScenarioSegment; hops: Hop[]; stems: Stem[]; empty: boolean; laneZ: number; roofZ: number };
/** From the pump to one nozzle. */
type Line = { stems: Stem[]; hops: Hop[] };

function stemOf(segment: ScenarioSegment, path: BranchPath, startM: number): Stem {
  let level = startM;
  const hops = segment.sections.map((section): Hop => {
    const [fromM, toM] = [level, section.endElevationM];
    level = toM;
    return { section, fromM, toM, runM: section.runM ?? tautRunM(section.lengthM, toM - fromM) };
  });
  return {
    path, segment, hops, empty: isEmptyOutlet(segment), laneZ: 0, roofZ: STREET.wallZ - ROOF.insideM,
    stems: branchesOf(segment).map((b) => stemOf(b, [...path, b.id], level)),
  };
}

function linesOf(stem: Stem, before: readonly Stem[] = []): Line[] {
  const stems = [...before, stem];
  if (stem.stems.length) return stem.stems.flatMap((s) => linesOf(s, stems));
  const hops = stems.flatMap((s) => s.hops);
  return stem.empty || !hops.length ? [] : [{ stems, hops }];
}

const lineClimbs = (line: Line) => line.hops.some((h) => climbs(h.toM));

/**
 * Lines on the ground lie side by side towards the middle of the road; lines
 * that will climb keep to the houses' side, so neither crosses the other. A
 * shared feed goes with the line that stays nearest the truck.
 */
function giveLanes(lines: readonly Line[]) {
  const ground = lines.filter((l) => !lineClimbs(l));
  const up = lines.filter(lineClimbs);
  const first = ground.length ? 1 : 0;
  const lanes = new Map<Line, number>();
  ground.forEach((line, i) => lanes.set(line, i * LANE_M));
  up.forEach((line, i) => lanes.set(line, -(i + first) * Math.min(APPROACH_M, 3.8 / Math.max(1, up.length - 1 + first))));
  const seen = new Set<Stem>();
  for (const [line, z] of lanes)
    for (const stem of line.stems) {
      if (!seen.has(stem) || Math.abs(z) < Math.abs(stem.laneZ)) stem.laneZ = z;
      seen.add(stem);
    }
}

/** How far across the street a line can get by its first hose off the ground. */
function reachAside(line: Line) {
  let total = 0;
  for (const hop of line.hops) {
    if (hop.section.headingDeg !== undefined) return Infinity;
    total += hop.runM * MOST_ASIDE;
    if (climbs(hop.toM)) break;
  }
  return total;
}

/** A place on the roofs for each line; the house comes forward for a line too short to reach it. */
function giveRoofs(places: ReadonlyMap<Line, number>, portZ: (line: Line) => number) {
  const seen = new Set<Stem>();
  for (const [line, wanted] of places) {
    const z = Math.max(wanted, portZ(line) - reachAside(line));
    for (const stem of line.stems) {
      stem.roofZ = seen.has(stem) ? Math.max(stem.roofZ, z) : z;
      seen.add(stem);
    }
  }
}

/** The ground a hose is laid over, seen along its own direction: automatic hoses keep to it. */
type Frame = { x: number; z: number; deg: number; laneZ: number; street: boolean };

type Placed = {
  hop: Hop;
  stem: Stem;
  from: Vec3;
  to: Vec3;
  headingDeg: number;
  turned: boolean;
  street: boolean;
  /** The pads its two ends stand on. */
  fromPad: number | null;
  toPad: number | null;
  first: boolean;
  /** Its place in the list, and the hose before it. */
  before: number | null;
};
type StemEnd = { stem: Stem; at: Vec3; frame: Frame; headingDeg: number; pad: number | null; last: number | null };

function placeHoses(root: Stem, portAt: (stem: Stem) => Vec3) {
  const placed: Placed[] = [];
  const ends: StemEnd[] = [];
  let pads = 0;

  /** The furthest from the houses the end of hose `i` may be, for what comes after it still to reach them. */
  const mostZ = (stem: Stem, i: number): number => {
    let reach = 0;
    for (const hop of stem.hops.slice(i + 1)) {
      if (hop.section.headingDeg !== undefined) return Infinity;
      reach += hop.runM * MOST_ASIDE;
      if (climbs(hop.toM)) return stem.roofZ + reach;
    }
    return stem.stems.length ? Math.min(...stem.stems.map((s) => (s.empty ? Infinity : mostZ(s, -1) + reach))) : Infinity;
  };

  const walk = (stem: Stem, start: Vec3, frame: Frame, pad: number | null, before: number | null) => {
    let at = start;
    let headingDeg = frame.deg;
    stem.hops.forEach((hop, i) => {
      const turned = hop.section.headingDeg;
      if (turned !== undefined) {
        frame = { x: at.x, z: at.z, deg: turned, laneZ: stem.laneZ, street: false };
        headingDeg = turned;
      } else {
        const r = rad(frame.deg);
        const aside = (at.z - frame.z) * Math.cos(r) - (at.x - frame.x) * Math.sin(r);
        const most = hop.runM * MOST_ASIDE;
        const wanted = !frame.street ? stem.laneZ - frame.laneZ : climbs(hop.toM) ? stem.roofZ : Math.min(stem.laneZ, mostZ(stem, i));
        const by = clamp(wanted - aside, -most, most);
        headingDeg = frame.deg + (hop.runM > 1e-6 ? degrees(Math.asin(by / hop.runM)) : 0);
      }
      const d = direction(headingDeg);
      const to = { x: at.x + d.x * hop.runM, y: hop.toM, z: at.z + d.z * hop.runM };
      const level = Math.abs(hop.toM - hop.fromM) <= STEP_M;
      const toPad = Math.abs(hop.toM) <= STEP_M ? null : level && pad !== null ? pad : pads++;
      placed.push({ hop, stem, from: at, to, headingDeg, turned: turned !== undefined, street: frame.street, fromPad: pad, toPad, first: before === null, before });
      before = placed.length - 1;
      at = to;
      pad = toPad;
    });
    ends.push({ stem, at, frame, headingDeg, pad, last: before });
    for (const child of stem.stems) walk(child, stem.path.length || stem.hops.length ? at : portAt(child), frame, pad, before);
  };
  const start = portAt(root);
  walk(root, start, { x: 0, z: 0, deg: 0, laneZ: 0, street: true }, null, null);
  return { placed, ends };
}

/** Room round a coupling on a roof, and the least a house or a step measures. */
const ROOM_M = 1.4;
const HOUSE = { widthM: 6.4, depthM: 6.5 } as const;

type Site = Pad & { street: boolean; stems: Set<Stem> };

/**
 * What the couplings off the street stand on: a house whose roof is exactly
 * at their height, or an open pit. On the street's own houses the hose goes
 * over the front wall; anywhere else, over the side it comes from.
 */
function sitesOf(placed: readonly Placed[]): Site[] {
  type Draft = { topM: number; street: boolean; stems: Set<Stem>; stands: Vec3[]; xs: number[]; zs: number[]; walls: number[]; west: number[]; east: number[]; north: number[]; south: number[] };
  const drafts = new Map<number, Draft>();
  const draft = (id: number, p: Placed) => {
    const found = drafts.get(id);
    if (found) return found;
    const made: Draft = { topM: p.to.y, street: p.street, stems: new Set(), stands: [], xs: [], zs: [], walls: [], west: [], east: [], north: [], south: [] };
    drafts.set(id, made);
    return made;
  };
  const fronts: { site: Draft; low: Vec3; high: Vec3 }[] = [];
  for (const p of placed) {
    if (p.toPad !== null) {
      const site = draft(p.toPad, p);
      site.stems.add(p.stem);
      site.stands.push(p.to);
      site.xs.push(p.to.x);
      site.zs.push(p.to.z);
    }
    if (p.fromPad === p.toPad) continue;
    // The end further from the street's level owns the wall between the two.
    const up = Math.abs(p.to.y) >= Math.abs(p.from.y);
    const [outer, inner] = up ? [p.to, p.from] : [p.from, p.to];
    const [outerPad, innerPad] = up ? [p.toPad, p.fromPad] : [p.fromPad, p.toPad];
    if (outerPad === null) continue;
    const site = drafts.get(outerPad)!;
    if (site.street && innerPad === null && p.street && inner.z > outer.z + 0.05) {
      site.walls.push(outer.z + Math.min(insideM(outer.y), 0.8 * (inner.z - outer.z)));
      fronts.push({ site, low: inner, high: outer });
      continue;
    }
    const leadM = Math.min(3, 0.45 * p.hop.runM);
    const d = direction(p.headingDeg, 0);
    const sign = up ? -1 : 1;
    const wall = { x: outer.x + sign * d.x * leadM, z: outer.z + sign * d.z * leadM };
    if (Math.abs(d.x) >= Math.abs(d.z)) (sign * d.x < 0 ? site.west : site.east).push(wall.x);
    else (sign * d.z < 0 ? site.north : site.south).push(wall.z);
    const other = innerPad === null ? undefined : drafts.get(innerPad);
    other?.xs.push(wall.x);
    other?.zs.push(wall.z);
  }
  const front = (site: Draft) => (site.street ? Math.max(...site.walls, ...site.zs.map((z) => z + (site.walls.length ? 0.2 : insideM(site.topM)))) : null);
  for (const { site, low, high } of fronts) {
    const wallZ = front(site)!;
    if (low.z > wallZ) site.xs.push(low.x + ((high.x - low.x) * (low.z - wallZ)) / (low.z - high.z));
  }
  return [...drafts].map(([id, site]) => {
    let x0 = Math.min(...site.xs) - ROOM_M;
    let x1 = Math.max(...site.xs) + ROOM_M;
    const wallZ = front(site);
    let z0 = Math.min(...site.zs) - ROOM_M;
    let z1 = wallZ ?? Math.max(...site.zs) + ROOM_M;
    const short = Math.max(0, (site.street ? HOUSE.widthM : 3.4) - (x1 - x0)) / 2;
    x0 -= short;
    x1 += short;
    if (wallZ !== null) z0 = Math.min(z0, z1 - HOUSE.depthM);
    if (site.west.length) x0 = Math.min(...site.west);
    if (site.east.length) x1 = Math.max(...site.east);
    if (site.north.length) z0 = Math.min(...site.north);
    if (site.south.length) z1 = Math.max(...site.south);
    // A line that doubles back past the side it came in by takes that side with it.
    for (const { x, z } of site.stands) {
      if (x < x0) x0 = x - ROOM_M;
      if (x > x1) x1 = x + ROOM_M;
      if (z < z0) z0 = z - ROOM_M;
      if (z > z1) z1 = z + ROOM_M;
    }
    return { id: `pad-${id}`, x0, x1, z0, z1, topM: site.topM, street: site.street, stems: site.stems };
  });
}

/**
 * Two lines that go up side by side take turns: on one roof the shorter stands
 * in front, and a higher house stands behind a lower one, so no crew is hidden
 * and no hose crosses another.
 */
function roofPlaces(lines: readonly Line[], sites: readonly Site[]) {
  const wanted = new Map<Line, number>();
  const spans = lines.filter(lineClimbs).map((line) => {
    const own = sites.filter((s) => s.street && line.stems.some((stem) => s.stems.has(stem)));
    const last = own.at(-1);
    return { line, x0: Math.min(...own.map((s) => s.x0)), x1: Math.max(...own.map((s) => s.x1)), topM: Math.max(...own.map((s) => s.topM)), endM: last?.x1 ?? 0, any: own.length > 0 };
  });
  const groups: (typeof spans)[] = [];
  for (const span of spans.filter((s) => s.any).sort((a, b) => a.x0 - b.x0)) {
    const group = groups.at(-1);
    if (group && span.x0 < Math.max(...group.map((s) => s.x1)) + 0.5) group.push(span);
    else groups.push([span]);
  }
  for (const group of groups) {
    group.sort((a, b) => a.topM - b.topM || a.endM - b.endM);
    let z = STREET.wallZ - insideM(group[0].topM);
    group.forEach((span, i) => {
      if (i) z -= Math.abs(span.topM - group[i - 1].topM) <= STEP_M ? ROOF.laneM : ROOF.stripM;
      wanted.set(span.line, z);
    });
  }
  return wanted;
}

/** Houses of one height that touch are one house. */
function joined(sites: readonly Site[]): Pad[] {
  const out: Site[] = [];
  for (const site of [...sites].sort((a, b) => a.x0 - b.x0)) {
    const beside = out.find((o) => o.street && site.street && Math.abs(o.topM - site.topM) <= STEP_M && site.x0 < o.x1 + 1.2 && Math.abs(o.z1 - site.z1) < 1.5);
    if (!beside) out.push({ ...site });
    else Object.assign(beside, { x1: Math.max(beside.x1, site.x1), z0: Math.min(beside.z0, site.z0), z1: Math.max(beside.z1, site.z1) });
  }
  return out.map(({ id, x0, x1, z0, z1, topM }) => ({ id, x0, x1, z0, z1, topM }));
}

/** The angles between a wye's outlets, left to right as you walk from the pump. */
const outletAngles = (count: number) => Array.from({ length: count }, (_, i) => (count < 2 ? 0 : (i / (count - 1) - 0.5) * (count > 2 ? 64 : 44)));

export function layOut(scenario: Scenario): Lay3d {
  const root = stemOf(scenario, [], 0);
  const lines = linesOf(root);
  const discharges = scenario.discharges ? root.stems : [];
  const portZ = (i: number) => (discharges.length < 2 ? 0 : (i / (discharges.length - 1) - 0.5) * Math.min(1.7, 0.45 * (discharges.length - 1)));
  const portOf = (line: Line) => (discharges.length ? portZ(discharges.indexOf(line.stems[1])) : 0);
  const start = (stem: Stem): Vec3 => ({ x: 0, y: 0, z: discharges.length ? portZ(Math.max(0, discharges.indexOf(stem))) : 0 });

  giveLanes(lines);
  giveRoofs(new Map(lines.map((l) => [l, STREET.wallZ - insideM(Math.min(...l.hops.map((h) => (climbs(h.toM) ? h.toM : 0))))])), portOf);
  let lay = placeHoses(root, start);
  let sites = sitesOf(lay.placed);
  if (lines.filter(lineClimbs).length > 1) {
    giveRoofs(roofPlaces(lines, sites), portOf);
    lay = placeHoses(root, start);
    sites = sitesOf(lay.placed);
  }
  const pads = joined(sites);
  const { placed, ends } = lay;

  const portHeights = Math.max(1, discharges.length);
  const portAt = (i: number): Vec3 => ({ x: TRUCK_OUTLET_X - TRUCK_BACK_M, y: outletHeightM(i, portHeights), z: portZ(i) });
  const ports: Port3d[] = discharges.length
    ? discharges.map((s, i) => ({ path: s.path, name: "name" in s.segment ? (s.segment.name ?? "") : "", at: portAt(i), open: "open" in s.segment ? s.segment.open : true, empty: s.empty }))
    : [{ path: [], name: "Salida", at: portAt(0), open: true, empty: false }];

  // How each coupling points: along the hose at a wye, between its two hoses elsewhere.
  const endTurn = placed.map(() => 0);
  const startTurn = placed.map(() => 0);
  const wyes: Wye3d[] = [];
  placed.forEach((p, i) => {
    if (p.before === null || placed[p.before].stem !== p.stem) return;
    const half = turnDeg(placed[p.before].headingDeg, p.headingDeg) / 2;
    endTurn[p.before] = half;
    startTurn[i] = -half;
  });
  for (const end of ends) {
    const { stem } = end;
    if (!stem.stems.length || stem === root && discharges.length) continue;
    const wye = stem.segment.wye;
    const headingDeg = end.last === null ? end.headingDeg : placed[end.last].headingDeg;
    const angles = outletAngles(stem.stems.length);
    // Left to right in the order their hoses go, so that they never cross at the wye.
    const way = stem.stems.map((s, i) => {
      const own = placed.findIndex((p) => p.stem === s);
      return { s, own, deg: own < 0 ? angles[i] : clamp(turnDeg(headingDeg, placed[own].headingDeg), -90, 90) };
    }).sort((a, b) => a.deg - b.deg);
    const outlets = new Map<Stem, number>();
    way.forEach(({ s, own }, i) => {
      outlets.set(s, headingDeg + angles[i]);
      if (own >= 0) startTurn[own] = turnDeg(placed[own].headingDeg, headingDeg + angles[i]);
    });
    wyes.push({
      id: wye?.id ?? "", line: stem.path, at: end.at, headingDeg, device: wye?.device ?? "wye",
      outlets: stem.stems.map((s) => {
        const branch = s.segment as { id: string; name: string; open: boolean };
        return { id: branch.id, path: s.path, name: branch.name, open: branch.open, empty: s.empty, headingDeg: outlets.get(s)! };
      }),
    });
  }

  const nozzles: Nozzle3d[] = ends.filter((e) => !e.stem.stems.length && !e.stem.empty && e.last !== null).map((e) => {
    const nozzle = e.stem.segment.nozzle;
    const headingDeg = e.frame.deg + (e.frame.street && e.at.y > CLIMBS_M ? ROOF_AIM_DEG : 0);
    const d = direction(headingDeg);
    return {
      id: nozzle.id ?? "", line: e.stem.path, at: e.at, headingDeg, aimDeg: nozzle.aimDeg ?? DEFAULT_AIM_DEG, nozzle,
      hands: { x: e.at.x + d.x * HANDS.x, y: e.at.y + HANDS.y, z: e.at.z + d.z * HANDS.x },
    };
  });

  // Spare hose folds in the room beside it: never through another hose at its level, nor into a house front.
  const fronts = [STREET.wallZ, STREET.farKerbZ + STREET.pavementM].map((z): Edge => ({ ax: -1e4, az: z, bx: 1e4, bz: z, shared: false }));
  const atLevel = (p: Placed, q: Placed) => [p.from.y, p.to.y].some((y) => Math.abs(y - q.from.y) < 1 || Math.abs(y - q.to.y) < 1);
  const besideOf = (p: Placed) => [...fronts, ...placed.filter((q) => q !== p && atLevel(p, q)).map((q): Edge => ({ ax: q.from.x, az: q.from.z, bx: q.to.x, bz: q.to.z, shared: true }))];

  const hoses = placed.map((p, i): Hose3d => {
    const { section } = p.hop;
    const nozzle = ends.some((e) => e.last === i && !e.stem.stems.length) ? nozzles.find((n) => n.line === p.stem.path) : undefined;
    return {
      id: section.id ?? "", line: p.stem.path, diameterIn: section.diameterIn, lengthM: section.lengthM, runM: p.hop.runM,
      headingDeg: p.headingDeg, turned: p.turned, from: p.from, to: p.to,
      path: hosePath({
        a: p.from, b: p.to, headingDeg: p.headingDeg, lengthM: section.lengthM, pads,
        startTurnDeg: p.first ? 0 : startTurn[i], endTurnDeg: endTurn[i], side: i % 2 ? -1 : 1, beside: besideOf(p),
        ...(p.first ? { outlet: ports[discharges.length ? Math.max(0, discharges.findIndex((s) => s.path[0] === p.stem.path[0])) : 0].at } : {}),
        ...(nozzle && nozzle.nozzle.design !== "open-end" ? { hands: { at: nozzle.hands, pitchDeg: nozzle.aimDeg, headingDeg: nozzle.headingDeg } } : {}),
      }),
    };
  });
  const couplings = placed.map((p, i): Coupling3d => ({ id: p.hop.section.id ?? "", line: p.stem.path, at: p.to, headingDeg: p.headingDeg + endTurn[i] }));
  return { ports, hoses, couplings, wyes, nozzles, pads };
}

/** The pad under a place, if it stands on one at its height. */
export const padUnder = (pads: readonly Pad[], p: Vec3) => pads.find((pad) => Math.abs(pad.topM - p.y) <= STEP_M && onPad(pad, p, -0.01));

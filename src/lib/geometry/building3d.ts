/**
 * A sample building of `Escena y Fuego` (model/spatial.ts) in the 3D views'
 * space (docs/UX.md §11, "The building"): x along the street, z towards the
 * road and y up. Pure functions, drawing only: how long the route is, what it
 * crosses and where the stream ends are the model's own answers.
 */

import type { Point2D, Point3D, SpatialOpening, SpatialPlanPreset, SpatialStairwell, SpatialWall } from "../../model/spatial.ts";
import { around, hosePath, onPad, type HosePoint, type HoseRoute, type Pad, type Vec3 } from "./hose3d.ts";
import { levelAt, type Stream3d } from "./stream3d.ts";

/** Between two storeys, and the steps of one flight. */
export const SLAB_M = 0.2;
const STEPS = 10;

type Preset = Pick<SpatialPlanPreset, "rooms" | "stairwells" | "fireRoomId">;

/** The ground the rooms cover. */
export function footprint({ rooms }: Pick<Preset, "rooms">) {
  return {
    x0: Math.min(...rooms.map((r) => r.x)), x1: Math.max(...rooms.map((r) => r.x + r.widthM)),
    z0: Math.min(...rooms.map((r) => r.y)), z1: Math.max(...rooms.map((r) => r.y + r.depthM)),
  };
}
export const fireRoomOf = ({ rooms, fireRoomId }: Preset) => rooms.find((r) => r.id === fireRoomId) ?? rooms[0];

/** One storey of a wall: what opens in it, where its floor is, and which way is out for one on the outside. */
export type WallStorey = { id: string; wall: SpatialWall; openings: SpatialOpening[]; floorM: number; heightM: number; out: Point2D | null };

/**
 * The walls, storey by storey. The plan draws one floor over the other, so a
 * building whose rooms are upstairs says it once: a door in an outer wall
 * opens on the street and is downstairs; everything else is on the rooms' floor.
 */
export function storeysOf(preset: Preset, walls: readonly SpatialWall[]): WallStorey[] {
  const { x0, x1, z0, z1 } = footprint(preset);
  const floorM = fireRoomOf(preset).floorZ;
  const outOf = ({ a, b }: SpatialWall): Point2D | null => {
    const both = (p: number, q: number, at: number) => Math.abs(p - at) < 0.05 && Math.abs(q - at) < 0.05;
    if (both(a.x, b.x, x0)) return { x: -1, y: 0 };
    if (both(a.x, b.x, x1)) return { x: 1, y: 0 };
    if (both(a.y, b.y, z0)) return { x: 0, y: -1 };
    return both(a.y, b.y, z1) ? { x: 0, y: 1 } : null;
  };
  return walls.flatMap((wall) => {
    const out = outOf(wall);
    const own = { id: wall.id, wall, openings: wall.openings, floorM, heightM: wall.heightM, out };
    if (!floorM || !out) return [own];
    const down = (o: SpatialOpening) => o.kind === "door";
    return [
      { ...own, openings: wall.openings.filter((o) => !down(o)) },
      { ...own, id: `${wall.id} 0`, openings: wall.openings.filter(down), floorM: 0, heightM: floorM - SLAB_M },
    ];
  });
}

/** Whether a wall stands between the eye and the rooms: an outer one that faces it, or any inside. */
export const hides = ({ out, wall: { a } }: WallStorey, eye: Vec3) => !out || (eye.x - a.x) * out.x + (eye.z - a.y) * out.y > 0;

/** The steps of the stairs, rising away from the road, and the floor upstairs with its opening over them. */
export function levelsIn(preset: Preset): { steps: Pad[]; upstairs: Pad[] } {
  const steps = preset.stairwells.flatMap(({ id, x, y, widthM, depthM, fromZ, toZ }) =>
    Array.from({ length: STEPS }, (_, i): Pad => ({
      id: `${id} ${i}`, x0: x, x1: x + widthM,
      z0: y + depthM * (1 - (i + 1) / STEPS), z1: y + depthM * (1 - i / STEPS),
      topM: fromZ + ((toZ - fromZ) * (i + 1)) / STEPS,
    })));
  const floorM = fireRoomOf(preset).floorZ;
  const open = preset.stairwells.map((s) => ({ x0: s.x, x1: s.x + s.widthM, z0: s.y, z1: s.y + s.depthM }));
  const upstairs = floorM ? around(footprint(preset), open).map((r, i): Pad => ({ ...r, id: `floor ${i}`, topM: floorM })) : [];
  return { steps, upstairs };
}

/**
 * A place of the route, standing on something: on its step, on the ground or
 * upstairs. The model joins two corners with a straight line, through the air
 * where there are stairs.
 */
export function standing(preset: Preset, p: Point3D): Vec3 {
  const { steps } = levelsIn(preset);
  const at = { x: p.x, z: p.y };
  if (steps.some((s) => onPad(s, at))) return { ...at, y: levelAt(steps, at) };
  const floorM = fireRoomOf(preset).floorZ;
  return { ...at, y: p.z > floorM / 2 ? floorM : 0 };
}

/** A hose goes round a corner of its route from this far before it to this far after, metres. */
const CORNER_M = 0.8;
const mixed = (p: Vec3, q: Vec3, t: number): Vec3 => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t });

/**
 * A hose along a route, on what is under it: in at the door, round each corner,
 * up the stairs and over the edge of the floor upstairs. `outlet` is where it
 * leaves the truck, `hands` the nozzle it ends in.
 */
export function hoseAlong(preset: Preset, route: readonly Point3D[], ends: { outlet?: Vec3; hands?: { at: Vec3; pitchDeg: number; headingDeg: number } } = {}): HosePoint[] {
  const { steps, upstairs } = levelsIn(preset);
  const at = route.map((p) => standing(preset, p)).filter((p, i, all) => !i || Math.hypot(p.x - all[i - 1].x, p.z - all[i - 1].z) > 0.05);
  const path: HosePoint[] = [];
  const lay = (a: Vec3, b: Vec3, pads: readonly Pad[], more: Pick<HoseRoute, "outlet" | "hands"> = {}) =>
    path.push(...hosePath({ a, b, pads, headingDeg: (Math.atan2(b.z - a.z, b.x - a.x) * 180) / Math.PI, lengthM: 0, startTurnDeg: 0, endTurnDeg: 0, side: 1, beside: [], ...more }));
  /** Part of the way from a corner to the next, on the step it is on. */
  const short = (p: Vec3, q: Vec3) => {
    const r = mixed(p, q, Math.min(CORNER_M / Math.hypot(q.x - p.x, q.z - p.z), 0.45));
    return { ...r, y: steps.some((s) => onPad(s, r)) ? levelAt(steps, r) : p.y };
  };
  for (let i = 1; i < at.length; i++) {
    const [p, q] = [at[i - 1], at[i]];
    const [a, b] = [i > 1 ? short(p, q) : p, i < at.length - 1 ? short(q, p) : q];
    const more = { ...(i > 1 ? {} : { outlet: ends.outlet }), ...(i < at.length - 1 ? {} : { hands: ends.hands }) };
    // Up to the head of the stairs it is under the floor upstairs; from there on, or without stairs, it may lie on it.
    const head = a.y ? null : headOfStairs(preset, a, b);
    if (head === b) lay(a, b, steps, more);
    else {
      if (head) lay(a, head, steps, { outlet: more.outlet });
      lay(head ?? a, b, a.y || b.y ? [...steps, ...upstairs] : steps, head ? { hands: more.hands } : more);
    }
    const next = at[i + 1];
    if (!next) break;
    const after = short(q, next);
    for (let k = 1; k < 8; k++) path.push({ ...mixed(mixed(b, q, k / 8), mixed(q, after, k / 8), k / 8), ux: 0, uy: 1, uz: 0 });
  }
  // Stiff with water, it lies on the edges of the steps and not on each of them.
  const lying = path.map((p): HosePoint => {
    const y = Math.max(...preset.stairwells.map((s) => edgesAt(s, p)));
    return y > p.y ? { ...p, y, ux: 0, uy: 1, uz: 0 } : p;
  });
  return lying.filter((p, i) => !i || Math.hypot(p.x - lying[i - 1].x, p.y - lying[i - 1].y, p.z - lying[i - 1].z) > 1e-3);
}

/** For a line on the ground that goes up the stairs: where it leaves them, or its end when that is on them. */
function headOfStairs({ stairwells }: Preset, a: Vec3, b: Vec3): Vec3 | null {
  for (const s of stairwells) {
    const foot = s.y + s.depthM;
    if (a.z <= foot || b.z >= foot) continue;
    const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    const on = (p: { x: number; z: number }) => p.x >= s.x && p.x <= s.x + s.widthM && p.z >= s.y - 1e-6;
    if (!on(at((foot - a.z) / (b.z - a.z)))) continue;
    if (on(b)) return b;
    // The first side it goes out of: the head, or one of the two beside the steps.
    const out = [(s.y - a.z) / (b.z - a.z), (s.x - a.x) / (b.x - a.x), (s.x + s.widthM - a.x) / (b.x - a.x)].filter((t) => t > (foot - a.z) / (b.z - a.z) && t < 1);
    const p = at(Math.min(...out));
    return { ...p, y: s.fromZ + ((s.toZ - s.fromZ) * Math.min(STEPS, Math.floor(((foot - p.z) / s.depthM) * STEPS) + 1)) / STEPS };
  }
  return null;
}

/** A hose starts to rise this far from the first step. */
const RISE_M = 0.6;
/** How high the line over the edges of the steps is at a place; -Infinity off the stairs. */
function edgesAt(s: SpatialStairwell, p: Vec3) {
  if (p.x < s.x || p.x > s.x + s.widthM || p.z < s.y) return -Infinity;
  const [stepM, treadM] = [(s.toZ - s.fromZ) / STEPS, s.depthM / STEPS];
  const inM = s.y + s.depthM - p.z;
  if (inM < 0) return inM < -RISE_M ? -Infinity : s.fromZ + stepM * (1 + inM / RISE_M) ** 2;
  return Math.min(s.toZ, s.fromZ + stepM * (1 + inM / treadM));
}

/** Indoors a stream is aimed up at least this much and at most this much, whatever the street's aim. */
const AIM_DEG = { least: 10, most: 45, level: 25 } as const;

/**
 * The stream from the nozzle's tip to where the plan says it ends: an arc
 * under the ceiling that meets the wall, or comes down to the floor. `null`
 * for one not worth drawing.
 */
export function streamTo(tip: Vec3, end: Point2D, aimDeg: number, room: { floorM: number; heightM: number }, wall: boolean): Stream3d | null {
  const farM = Math.hypot(end.x - tip.x, end.y - tip.z);
  if (farM < 0.2) return null;
  // A little short of a wall, so that its spray stays in the room when the wall is cut.
  const k = wall ? Math.max(0.5, 1 - 0.3 / farM) : 1;
  const [dx, dz] = [(end.x - tip.x) * k, (end.y - tip.z) * k];
  const aim = Math.max(AIM_DEG.least, Math.min(AIM_DEG.most, Math.abs(aimDeg) || AIM_DEG.level));
  const underCeiling = room.floorM + room.heightM - 0.15 - tip.y;
  const riseM = Math.max(0.1, Math.min(underCeiling, Math.max(0.45, Math.sin((aim * Math.PI) / 180) * farM * 0.25)));
  const dropM = wall ? 0.15 : tip.y - room.floorM - 0.02;
  const points = Array.from({ length: 21 }, (_, i): Vec3 => {
    const t = i / 20;
    return { x: tip.x + dx * t, y: tip.y + 4 * riseM * t * (1 - t) - dropM * t, z: tip.z + dz * t };
  });
  return { points, spanM: farM, top: points.reduce((a, b) => (b.y > a.y ? b : a)), land: points[20], wall };
}

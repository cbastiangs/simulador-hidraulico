/**
 * A stream in the 3D street (docs/UX.md §11): the side view's own arc
 * (canvas/stream.ts, MODEL.md §3.14) turned to the way its nozzle points, and
 * cut where it meets the street, a roof or a wall. Metres; drawing only.
 */

import { drawnStream, sprayLanes } from "$lib/canvas/stream.ts";
import { direction, onPad, type Pad, type Vec3 } from "./hose3d.ts";

export type Stream3d = {
  points: Vec3[];
  /** From the tip to where it is back at the tip's height: the length the engine's reach is about. */
  spanM: number;
  /** Its highest point. */
  top: Vec3;
  /** Where it ends, and whether that is against a wall. */
  land: Vec3;
  wall: boolean;
};

/** The level under a place: the street, a roof, or the floor of a pit. */
export function levelAt(pads: readonly Pad[], p: { x: number; z: number }) {
  const under = pads.filter((pad) => onPad(pad, p)).map((pad) => pad.topM);
  return under.length ? Math.max(...under) : 0;
}

/** `levelSpanM` is the engine's span at the default aim. Null for no stream worth drawing. */
export function streamIn(tip: Vec3, headingDeg: number, aimDeg: number, levelSpanM: number, pads: readonly Pad[]): Stream3d | null {
  if (!(levelSpanM > 0.05)) return null;
  const lowest = Math.min(0, ...pads.map((p) => p.topM));
  const drawn = drawnStream(levelSpanM, aimDeg, Math.max(1, tip.y - lowest + 1));
  if (drawn.points.length < 3) return null;
  const d = direction(headingDeg);
  const all = drawn.points.map((p): Vec3 => ({ x: tip.x + d.x * p.x, y: tip.y - p.y, z: tip.z + d.z * p.x }));
  const top = all.reduce((a, b) => (b.y > a.y ? b : a));
  const inside = (p: Vec3) => p.y < levelAt(pads, p);
  const cut = all.findIndex((p, i) => i > 0 && inside(p));
  if (cut < 0) return { points: all, spanM: drawn.spanM, top, land: all[all.length - 1], wall: false };
  // Halve the piece it goes through until the surface is found.
  let [free, stuck] = [all[cut - 1], all[cut]];
  for (let i = 0; i < 14; i++) {
    const middle = { x: (free.x + stuck.x) / 2, y: (free.y + stuck.y) / 2, z: (free.z + stuck.z) / 2 };
    if (inside(middle)) stuck = middle;
    else free = middle;
  }
  const wall = levelAt(pads, stuck) - free.y > 0.05;
  const points = [...all.slice(0, cut), free];
  return { points, spanM: drawn.spanM, top: points.reduce((a, b) => (b.y > a.y ? b : a)), land: free, wall };
}

/**
 * The ways a fog's drops take inside its cone, `radiusM` wide at each distance
 * from the tip. One that comes down to where the stream lands ends there.
 */
export function dropWays({ points, land, wall }: Stream3d, count: number, radiusM: (alongM: number) => number): { points: Vec3[]; seed: number }[] {
  const last = points[points.length - 1];
  const run = Math.hypot(last.x - points[0].x, last.z - points[0].z);
  // Across the stream, level. One that goes straight up has no side of its own.
  const side = run > 1e-6 ? { x: -(last.z - points[0].z) / run, z: (last.x - points[0].x) / run } : { x: 1, z: 0 };
  return sprayLanes(count).map(({ turn, out, seed }) => {
    const way: Vec3[] = [];
    let along = 0;
    for (let i = 0; i < points.length; i++) {
      const [p, before, after] = [points[i], points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
      if (i) along += Math.hypot(p.x - before.x, p.y - before.y, p.z - before.z);
      const [dx, dy, dz] = [after.x - before.x, after.y - before.y, after.z - before.z];
      const m = Math.hypot(dx, dy, dz) || 1;
      // Square to the stream and to its side.
      const up = { x: (side.z * dy) / m, y: (side.x * dz - side.z * dx) / -m, z: (-side.x * dy) / m };
      const s = up.y < 0 ? -1 : 1;
      const [a, b] = [out * radiusM(along) * Math.cos(turn), out * radiusM(along) * Math.sin(turn) * s];
      const at = { x: p.x + side.x * a + up.x * b, y: p.y + up.y * b, z: p.z + side.z * a + up.z * b };
      if (!wall && i > 1 && at.y < land.y) break;
      way.push(at);
    }
    return { points: way, seed };
  });
}

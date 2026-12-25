/**
 * The 3D view's camera (docs/UX.md §11): it turns round a point of the street.
 * Pure math in metres, degrees and CSS pixels, so what is drawn over the scene
 * (signs, handles, targets) and what a finger points at use one projection.
 */

import type { Vec3 } from "./hose3d.ts";

export type Orbit = {
  /** The point it looks at and turns round. */
  target: Vec3;
  /** 0 looks at the street from the side view's place; positive walks round towards the nozzle's end. */
  yawDeg: number;
  /** Down from the horizon; 90 is straight down. */
  pitchDeg: number;
  distanceM: number;
};
export type Viewport = { width: number; height: number };
export type ScreenPoint = { x: number; y: number; depthM: number };

/** A long lens: a street with little distortion, so that lengths along it compare. */
export const FOV_DEG = 30;
export const PITCH = { min: 7, max: 89 } as const;
export const DISTANCE = { min: 5, max: 520 } as const;

const rad = (deg: number) => (deg * Math.PI) / 180;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const dot = (p: Vec3, q: Vec3) => p.x * q.x + p.y * q.y + p.z * q.z;
const plus = (p: Vec3, q: Vec3, m = 1): Vec3 => ({ x: p.x + q.x * m, y: p.y + q.y * m, z: p.z + q.z * m });

/** The camera's right, up and forward. */
export function axes(yawDeg: number, pitchDeg: number) {
  const [y, p] = [rad(yawDeg), rad(pitchDeg)];
  return {
    right: { x: Math.cos(y), y: 0, z: -Math.sin(y) },
    up: { x: -Math.sin(p) * Math.sin(y), y: Math.cos(p), z: -Math.sin(p) * Math.cos(y) },
    forward: { x: -Math.cos(p) * Math.sin(y), y: -Math.sin(p), z: -Math.cos(p) * Math.cos(y) },
  };
}

export const eyeOf = (o: Orbit) => plus(o.target, axes(o.yawDeg, o.pitchDeg).forward, -o.distanceM);

/** Pixels per metre at one metre from the eye. */
export const focalPx = (view: Viewport) => view.height / 2 / Math.tan(rad(FOV_DEG / 2));
/** Pixels per metre where the camera looks. */
export const scaleAt = (o: Orbit, view: Viewport) => focalPx(view) / o.distanceM;

/** A projection kept for a whole frame. A point behind the eye has a depth under zero. */
export function projector(o: Orbit, view: Viewport) {
  const { right, up, forward } = axes(o.yawDeg, o.pitchDeg);
  const eye = eyeOf(o);
  const f = focalPx(view);
  return (p: Vec3): ScreenPoint => {
    const v = plus(p, eye, -1);
    const depthM = dot(v, forward);
    const by = f / Math.max(1e-3, depthM);
    return { x: view.width / 2 + dot(v, right) * by, y: view.height / 2 - dot(v, up) * by, depthM };
  };
}

/** Where a screen point meets a level plane; null when it looks above the horizon. */
export function pointOn(o: Orbit, view: Viewport, x: number, y: number, levelM = 0): Vec3 | null {
  const { right, up, forward } = axes(o.yawDeg, o.pitchDeg);
  const f = focalPx(view);
  const eye = eyeOf(o);
  const ray = plus(plus(forward, right, (x - view.width / 2) / f), up, -(y - view.height / 2) / f);
  const t = (levelM - eye.y) / ray.y;
  return Number.isFinite(t) && t > 0 ? { ...plus(eye, ray, t), y: levelM } : null;
}

export const limited = (o: Orbit): Orbit => ({
  ...o,
  yawDeg: ((((o.yawDeg + 180) % 360) + 360) % 360) - 180,
  pitchDeg: clamp(o.pitchDeg, PITCH.min, PITCH.max),
  distanceM: clamp(o.distanceM, DISTANCE.min, DISTANCE.max),
});

export type Insets = { left: number; right: number; top: number; bottom: number };

/**
 * The closest camera, from one direction, that holds every point inside the
 * insets. Solved, not searched: seen from a fixed direction each edge of the
 * picture is a plane that slides with the eye.
 */
export function frame(points: readonly Vec3[], view: Viewport, yawDeg: number, pitchDeg: number, insets: Insets, leastM: number = DISTANCE.min): Orbit {
  const { right, up, forward } = axes(yawDeg, pitchDeg);
  const f = focalPx(view);
  const edge = (px: number, inset: number) => Math.max(0.02, (px / 2 - inset) / f);
  const [l, r, t, b] = [edge(view.width, insets.left), edge(view.width, insets.right), edge(view.height, insets.top), edge(view.height, insets.bottom)];
  let [west, east, south, north] = [Infinity, -Infinity, Infinity, -Infinity];
  let [near, sum] = [Infinity, 0];
  for (const p of points) {
    const [x, y, z] = [dot(p, right), dot(p, up), dot(p, forward)];
    east = Math.max(east, x - z * r);
    west = Math.min(west, x + z * l);
    north = Math.max(north, y - z * t);
    south = Math.min(south, y + z * b);
    near = Math.min(near, z);
    sum += z;
  }
  const middle = sum / Math.max(1, points.length);
  const depth = Math.min((west - east) / (l + r), (south - north) / (t + b), near - 2, middle - leastM);
  const eye = plus(plus(plus({ x: 0, y: 0, z: 0 }, right, (east + depth * r + west - depth * l) / 2), up, (north + depth * t + south - depth * b) / 2), forward, depth);
  const distanceM = middle - depth;
  return limited({ target: plus(eye, forward, distanceM), yawDeg, pitchDeg, distanceM });
}

/** Closer or further, with the point of the street under the pointer kept there. */
export function zoomed(o: Orbit, view: Viewport, by: number, x = view.width / 2, y = view.height / 2): Orbit {
  const distanceM = clamp(o.distanceM * by, DISTANCE.min, DISTANCE.max);
  const k = distanceM / o.distanceM;
  const held = pointOn(o, view, x, y, o.target.y);
  // Near the horizon the street is too far away to hold on to.
  if (!held || Math.hypot(held.x - o.target.x, held.z - o.target.z) > 2.5 * o.distanceM) return { ...o, distanceM };
  return { ...o, distanceM, target: plus(held, plus(o.target, held, -1), k) };
}

/** The scene follows the finger: sideways turns, up and down tilts. */
export const turned = (o: Orbit, dx: number, dy: number): Orbit => limited({ ...o, yawDeg: o.yawDeg - dx * 0.32, pitchDeg: o.pitchDeg + dy * 0.24 });

/** Along the street, as if it were dragged. */
export function moved(o: Orbit, view: Viewport, dx: number, dy: number): Orbit {
  const { right, forward } = axes(o.yawDeg, o.pitchDeg);
  const m = 1 / scaleAt(o, view);
  const ahead = Math.hypot(forward.x, forward.z) || 1;
  const deep = Math.min(3, 1 / Math.sin(rad(o.pitchDeg)));
  return { ...o, target: plus(plus(o.target, right, -dx * m), { x: forward.x / ahead, y: 0, z: forward.z / ahead }, dy * m * deep) };
}

/** Kept over the lay: its centre never leaves the box, in metres. */
export function held(o: Orbit, box: { x0: number; x1: number; z0: number; z1: number }): Orbit {
  return { ...o, target: { ...o.target, x: clamp(o.target.x, box.x0, box.x1), z: clamp(o.target.z, box.z0, box.z1) } };
}

/** Part of the way from one view to another, the short way round. */
export function between(a: Orbit, b: Orbit, t: number): Orbit {
  const turn = ((((b.yawDeg - a.yawDeg + 180) % 360) + 360) % 360) - 180;
  const mix = (p: number, q: number) => p + (q - p) * t;
  return limited({
    target: { x: mix(a.target.x, b.target.x), y: mix(a.target.y, b.target.y), z: mix(a.target.z, b.target.z) },
    yawDeg: a.yawDeg + turn * t,
    pitchDeg: mix(a.pitchDeg, b.pitchDeg),
    distanceM: a.distanceM * (b.distanceM / a.distanceM) ** t,
  });
}

/** How far a screen point is from a drawn line, and how far along it (0 to 1) the nearest place is. */
export function offLine(points: readonly ScreenPoint[], x: number, y: number) {
  let best = { px: Infinity, at: 0, depthM: Infinity };
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1], points[i]];
    if (p.depthM < 0.5 || q.depthM < 0.5) continue;
    const [dx, dy] = [q.x - p.x, q.y - p.y];
    const t = clamp(((x - p.x) * dx + (y - p.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const px = Math.hypot(x - p.x - dx * t, y - p.y - dy * t);
    if (px < best.px) best = { px, at: (i - 1 + t) / (points.length - 1), depthM: p.depthM + (q.depthM - p.depthM) * t };
  }
  return best;
}

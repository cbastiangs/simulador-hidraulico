import { Group, type BufferAttribute } from "three";
import { mix } from "$lib/canvas/lima.ts";
import { distance, pathLength, type HosePoint, type Vec3 } from "$lib/geometry/hose3d.ts";
import { coreShare, dropShare, sprayLeft, sprayRadiusM, wetAt } from "$lib/canvas/stream.ts";
import { dropWays, type Stream3d } from "$lib/geometry/stream3d.ts";
import type { Look } from "./look.ts";
import { DRY, leastRadiusPx, ORDER, radiusM, type Flow, type Part, type Parts } from "./parts.ts";
import { dropsGeometry, ropeGeometry } from "./rope.ts";

/** What carries water in a 3D scene (docs/UX.md §11): hoses, streams, and what falls out of an open outlet. */

export type Jet = { stream: Stream3d; flow: Flow; /** 0 sound to 1 broken. */ weakness: number; /** 0 straight to 1 wide. */ pattern: number };
/** Water falling out of an open outlet with nothing on it. */
export type Spill = { id: string; from: Vec3; headingDeg: number; levelM: number; flow: Flow };

const OUTLINE_PX = 1.7;
const HALO_PX = 3.4;

const rad = (deg: number) => (deg * Math.PI) / 180;
const bare = (points: readonly Vec3[]): HosePoint[] => points.map((p) => ({ ...p, ux: 0, uy: 0, uz: 0 }));

/** A hose with its outline, and the dark edge of the one that is open or pointed at. */
export function hose(
  parts: Parts, name: string, key: string, look: Look,
  { path, diameterIn }: { path: readonly HosePoint[]; diameterIn: number },
  now: { flow?: Flow; chosen: boolean; hovered: boolean; still: boolean },
) {
  const own = parts.part(name, key, (own) => {
    const g = new Group();
    const least = leastRadiusPx(diameterIn, parts.seen.phone);
    const geometry = ropeGeometry(path, radiusM(diameterIn));
    const rope = parts.rope(own, "hose", "hose", look.hose, least);
    const body = parts.ofLay(geometry, rope.material, parts.rope(own, "hidden", "hidden", look.hose, least).material);
    body.receiveShadow = true;
    body.customDepthMaterial = parts.shadow;
    g.add(body);
    g.add(parts.mesh(geometry, parts.rope(own, "edge", "outline", look.plate, least, OUTLINE_PX).material, { order: ORDER.lay }));
    g.add(parts.mesh(geometry, parts.rope(own, "halo", "outline", look.ink, least, OUTLINE_PX + HALO_PX).material, { order: ORDER.lay }));
    g.traverse((m) => (m.frustumCulled = false));
    parts.carries(name, rope.look);
    return g;
  });
  const ring = own.paints.get("halo")!.material;
  own.object.children[2].visible = now.chosen || now.hovered;
  ring.transparent = !now.chosen;
  ring.opacity = now.chosen ? 1 : 0.4;
  parts.flows(name, now.flow ?? DRY, now.still ? 0 : 0.75);
}

const puddle = (parts: Parts, own: Part, look: Look, at: Vec3, radius: number, deep = 1) =>
  parts.puddleAt(parts.paint(own, "puddle", mix(look.road, look.water, 0.55 * deep)), { ...at, y: at.y + 0.025 }, radius);

/** A stream from its tip to where it lands, with the spray round it. `puddles` leaves water on the ground. */
export function jet(parts: Parts, name: string, look: Look, { stream, weakness, pattern, flow }: Jet, still: boolean, puddles = true) {
  const { phone } = parts.seen;
  parts.part(name, JSON.stringify([look.night, phone, weakness.toFixed(2), pattern, stream.points[0], stream.points[1], stream.top, stream.land]), (own) => {
    const g = new Group();
    const lengthM = pathLength(stream.points);
    const halfM = 0.17 * (1 - 0.4 * weakness);
    /** From the tip's own bore to what a stream spreads to. */
    const core = (m: number) => 0.022 + (halfM - 0.022) * (1 - Math.exp(-m / 9));
    const water = parts.rope(own, "core", "core", look.water, (phone ? 1.5 : 1.7) * (1 - 0.4 * weakness));
    const solid = coreShare(pattern);
    water.material.opacity = solid;
    if (solid > 0)
      for (const piece of brokenPieces(stream.points, weakness, 4 * halfM)) {
        const geometry = ropeGeometry(bare(piece.points), (m) => core(piece.fromM + m), 9);
        // Its drops keep their place along the whole stream.
        const run = geometry.getAttribute("run") as BufferAttribute;
        for (let i = 0; i < run.count; i++) run.setX(i, run.getX(i) + piece.fromM);
        g.add(parts.mesh(geometry, water.material, { order: 4 }));
      }
    // The spray: round a straight stream it frays, and a fog is a cone of drops (MODEL.md §3.14).
    const radius = (m: number) => sprayRadiusM(m, pattern, weakness);
    const spray = parts.rope(own, "spray", "spray", "#FFFFFF");
    spray.material.opacity = look.spray;
    spray.look.endM.value = pattern > 0 ? lengthM : 0;
    spray.look.left.value = sprayLeft(pattern);
    const mist = (points: readonly Vec3[], girthM: (alongM: number) => number, sides: number) => g.add(parts.mesh(ropeGeometry(bare(points), girthM, sides), spray.material, { order: 5 }));
    mist(stream.points, radius, 20);
    const drops = parts.rope(own, "drops", "drops", look.water, phone ? 1 : 1.2);
    drops.look.endM.value = lengthM;
    drops.look.left.value = sprayLeft(pattern);
    drops.material.opacity = 0.85;
    if (pattern > 0) g.add(parts.mesh(dropsGeometry(dropWays(stream, phone ? 40 : 70, radius).map((way) => ({ points: bare(way.points), seed: way.seed })), 0.018), drops.material, { order: 6 }));
    const wide = radius(lengthM);
    const { land, wall } = stream;
    if (wall) {
      // Back off the wall as it falls.
      const before = stream.points.at(-2) ?? land;
      const [dx, dz] = [before.x - land.x, before.z - land.z];
      const by = 0.12 / (Math.hypot(dx, dz) || 1);
      mist([0, 0.3, 0.6, 0.9].map((k) => ({ x: land.x + dx * by * k, y: land.y - k, z: land.z + dz * by * k })), (m) => 0.35 + 0.5 * m, 14);
    }
    else {
      // A fog wets the ground; only a stream leaves a puddle.
      const wet = wetAt(pattern);
      const tip = stream.points[0];
      if (puddles) g.add(puddle(parts, own, look, { ...land, x: tip.x + (land.x - tip.x) * wet, z: tip.z + (land.z - tip.z) * wet }, Math.max(1.6, 1.5 * wide), 1 - 0.75 * pattern));
      if (solid > 0) mist([0, 0.12, 0.3, 0.5, 0.75].map((y) => ({ ...land, y: land.y + y })), (m) => Math.max(0.5, wide * 0.8) * (0.5 + m), 16);
    }
    for (const m of g.children) m.frustumCulled = false;
    parts.carries(name, water.look, drops.look);
    return g;
  });
  parts.flows(name, flow, still ? 0 : 0.8);
  // A fog's drops are nearer and slower than a stream's.
  parts.spaced(name, "drops", flow.gapM * dropShare(pattern) * 0.5);
}

export function spill(parts: Parts, name: string, look: Look, { from, headingDeg, levelM, flow }: Spill, still: boolean) {
  parts.part(name, JSON.stringify([look.night, from, headingDeg, levelM]), (own) => {
    const g = new Group();
    const d = { x: Math.cos(rad(headingDeg)), z: Math.sin(rad(headingDeg)) };
    const fallM = from.y - levelM;
    const outM = 1.1 + 0.7 * fallM;
    const points = Array.from({ length: 11 }, (_, i): Vec3 => {
      const t = i / 10;
      return { x: from.x + d.x * (0.22 + outM * t), y: from.y + 0.5 * t * (1 - t) - fallM * t * t, z: from.z + d.z * (0.22 + outM * t) };
    });
    const water = parts.rope(own, "core", "core", look.water, 2.2);
    g.add(parts.mesh(ropeGeometry(bare(points), (a) => 0.045 + 0.05 * a, 9), water.material, { order: 4 }), puddle(parts, own, look, { ...points[10], y: levelM }, 1.3));
    parts.carries(name, water.look);
    return g;
  });
  parts.flows(name, flow, still ? 0 : 0.6);
}

/** A weak stream's core: whole near the tip, then pieces further and further apart (canvas/stream.ts, `brokenCore`). */
function brokenPieces(points: readonly Vec3[], weakness: number, unit: number) {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + distance(points[i - 1], points[i]));
  const length = at[at.length - 1];
  const cutOut = (from: number, to: number) => {
    const place = (m: number): Vec3 => {
      const i = Math.max(1, at.findIndex((a) => a >= m));
      const t = (m - at[i - 1]) / (at[i] - at[i - 1] || 1);
      const [p, q] = [points[i - 1], points[i]];
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t };
    };
    return { fromM: from, points: [place(from), ...points.filter((_, i) => at[i] > from + 1e-6 && at[i] < to - 1e-6), place(to)] };
  };
  if (weakness < 0.01) return [cutOut(0, length)];
  const sound = length * (1 - 0.8 * weakness);
  const pieces = [cutOut(0, sound)];
  for (let done = sound; done < length && pieces.length < 80; ) {
    const along = (done - sound) / (length - sound || 1);
    const from = done + unit * (0.7 + 1.5 * along * weakness);
    const to = from + unit * (0.15 + 1.9 * (1 - along));
    if (from < length) pieces.push(cutOut(from, Math.min(length, to)));
    done = to;
  }
  return pieces;
}

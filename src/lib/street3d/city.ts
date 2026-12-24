import { alongStreet, chance, FAR, BLOCK_M, BLOCK_START, HOUSE_FLOORS, LAMPLIGHT, mix, SLATE, type House, type Taken } from "$lib/canvas/lima.ts";
import { STREET, type Pad } from "$lib/geometry/lay3d.ts";
import { PARAPET_FROM_M, PARAPET_M } from "$lib/geometry/hose3d.ts";
import type { Look } from "./look.ts";
import { solids, type P3, type Solids } from "./solids.ts";

/**
 * The street of the side view as solids (docs/UX.md §11): the same houses at
 * the same metres (canvas/lima.ts), on both sides of the road. Background
 * only: nothing here carries a reading.
 */

const FLOOR_M = 3;
/** The far side of the road's own pavement ends here. */
export const FAR_WALL_Z = STREET.farKerbZ + STREET.pavementM;

/** A house front in its own metres: `x` along it, `out` towards the street. Both sides of the road use one drawing. */
type Front = (x: number, y: number, out: number) => P3;

function panel(s: Solids, hex: string, at: Front, x: number, y: number, w: number, h: number, out: number) {
  const [a, b, c, d] = [at(x, y, out), at(x + w, y, out), at(x + w, y + h, out), at(x, y + h, out)];
  // Counterclockwise from the street, whichever way the front faces.
  if (at(1, 0, 0)[0] - at(0, 0, 0)[0] > 0 === at(0, 0, 1)[2] - at(0, 0, 0)[2] > 0) s.face(hex, a, b, c, d);
  else s.face(hex, b, a, d, c);
}

function block(s: Solids, hex: string, at: Front, x: number, y: number, w: number, h: number, from: number, to: number, foot = 1) {
  const [a, b] = [at(x, y, from), at(x + w, y + h, to)];
  s.box(hex, [Math.min(a[0], b[0]), a[1], Math.min(a[2], b[2])], [Math.max(a[0], b[0]), b[1], Math.max(a[2], b[2])], { foot });
}

/** One low Lima house, as scenery.ts draws it from the front. */
function house(s: Solids, lit: Solids, look: Look, one: House, at: Front, depthM: number) {
  const { x, w, floors, colour, kind, roof } = one;
  const { pale, night, sky } = look;
  const wall = pale(colour);
  const glass = mix(wall, SLATE, 0.46);
  const trim = mix(wall, "#FFFFFF", 0.55);
  const wood = mix(pale("#7A4E33"), wall, 0.15);
  const door = mix(wood, SLATE, 0.2);
  const top = floors * FLOOR_M + 0.5;
  const roofM = top - 0.45;
  const columns = Math.max(2, Math.round(w / 2.5));
  const gap = w / columns;
  const window = (a: number, b: number, ww = 1.05, hh = 1.3) => {
    const on = night && chance(a, b) > 0.6;
    panel(on ? lit : s, on ? mix(LAMPLIGHT, sky, 0.12 + 0.1 * Math.round(4 * chance(b, a))) : glass, at, a, b, ww, hh, 0.02);
    panel(s, wall, at, a + ww / 2 - 0.035, b, 0.07, hh, 0.035);
    block(s, trim, at, a - 0.1, b - 0.13, ww + 0.2, 0.13, 0, 0.09);
  };

  block(s, wall, at, x + 0.02, 0, w - 0.04, roofM, -depthM, 0, 0.86);
  // The low wall round the roof, with its light coping on the street side.
  const inner = 0.16;
  for (const [a, b, from, to] of [[x + 0.02, w - 0.04, -inner, 0], [x + 0.02, w - 0.04, -depthM, -depthM + inner], [x + 0.02, inner, -depthM, 0], [x + w - 0.02 - inner, inner, -depthM, 0]])
    block(s, wall, at, a, roofM, b, 0.45, from, to);
  block(s, trim, at, x + 0.02, top - 0.2, w - 0.04, 0.22, 0, 0.06);

  for (let i = 1; i < floors; i++) {
    if (kind === "balcony" && i === 1) {
      const bw = w - 1.4;
      block(s, wood, at, x + 0.7, 3.5, bw, 2.05, 0, 0.75);
      for (let q = 0; q < Math.floor(bw / 0.62); q++) panel(s, mix(wood, SLATE, 0.35), at, x + 0.86 + q * 0.62, 4.35, 0.42, 0.95, 0.77);
      block(s, mix(wood, SLATE, 0.25), at, x + 0.6, 5.5, bw + 0.2, 0.16, 0, 0.85);
      block(s, mix(wood, SLATE, 0.25), at, x + 0.6, 3.4, bw + 0.2, 0.16, 0, 0.85);
      continue;
    }
    if (kind === "bands") block(s, trim, at, x + 0.4, 3 * i, w - 0.8, 0.14, 0, 0.05);
    for (let q = 0; q < columns; q++) window(x + gap * q + gap / 2 - 0.52, 3 * i + 0.9);
  }
  if (kind === "shutter" || kind === "awning") {
    const gw = w * 0.54;
    const metal = mix(pale("#8B979E"), wall, 0.2);
    panel(s, metal, at, x + 0.5, 0.05, gw, 2.45, 0.02);
    for (const q of [0.6, 1, 1.4, 1.8, 2.2]) panel(s, mix(metal, SLATE, 0.18), at, x + 0.5, q - 0.035, gw, 0.07, 0.03);
    panel(s, door, at, x + w - 1.6, 0.05, 1, 2.3, 0.02);
    if (kind === "awning")
      for (let q = 0; q < Math.floor((gw + 0.4) / 0.5); q++) {
        const [a, b] = [x + 0.3 + q * 0.5, x + 0.8 + q * 0.5];
        const hex = q % 2 ? trim : pale("#C44A3A");
        const up = [at(a, 2.75, 0), at(b, 2.75, 0), at(b, 2.3, 0.85), at(a, 2.3, 0.85)] as const;
        // Seen from above and from the road.
        s.face(hex, up[3], up[2], up[1], up[0]);
        s.face(hex, up[0], up[1], up[2], up[3]);
        panel(s, hex, at, a, 2.12, 0.5, 0.18, 0.85);
      }
  } else {
    panel(s, door, at, x + 0.7, 0.05, 1.05, 2.3, 0.02);
    window(x + w - 2.5, 0.95, 1.7, 1.15);
  }
  const rail = mix(wall, SLATE, 0.2);
  for (const r of roof) {
    if (r === "t") {
      const [a, b] = [at(x + 1.6, roofM + 0.55, -2.4), at(x + 1.6, roofM + 1.85, -2.4)];
      s.bar(mix(pale("#2A3138", 0.375), wall, 0.1), a, b, 0.62, 0.56, 12);
      block(s, rail, at, x + 1.1, roofM, 1, 0.55, -2.9, -1.9);
    } else if (r === "r")
      for (const b of [0.5, w / 2, w - 0.8]) for (const q of [0, 0.28]) s.bar(mix(pale("#6E4A36"), wall, 0.1), at(x + b + q, top, -0.1), at(x + b + q, top + 0.95, -0.1), 0.03, 0.03, 4, false);
    else {
      for (const q of [w * 0.4, w - 0.5]) s.bar(rail, at(x + q, roofM, -3), at(x + q, roofM + 1.75, -3), 0.04, 0.04, 5, false);
      s.bar(rail, at(x + w * 0.4, roofM + 1.65, -3), at(x + w - 0.5, roofM + 1.65, -3), 0.015, 0.015, 4, false);
      [trim, pale("#C44A3A"), pale("#3F78A8"), trim].forEach((cloth, i) => {
        panel(s, cloth, at, x + w * [0.48, 0.58, 0.7, 0.8][i], roofM + 0.95, 0.45, 0.68, -3);
        const [a, b] = [x + w * [0.48, 0.58, 0.7, 0.8][i], roofM + 0.95];
        s.face(cloth, at(a + 0.45, b, -3.01), at(a, b, -3.01), at(a, b + 0.68, -3.01), at(a + 0.45, b + 0.68, -3.01));
      });
    }
  }
}

function tree(s: Solids, look: Look, x: number, height: number, z: number) {
  const leaf = look.pale("#5E7F52", 0.34);
  s.bar(look.pale("#6B4F38", 0.3), [x, 0, z], [x, height * 0.55, z], 0.16, 0.11, 7, false);
  s.ball(leaf, [x - 0.65, height * 0.62, z + 0.25], [1.15, 1.05, 1.1], { sides: 9, rows: 6 });
  s.ball(leaf, [x + 0.7, height * 0.66, z - 0.2], [1.2, 1.1, 1.15], { sides: 9, rows: 6 });
  s.ball(mix(leaf, "#FFFFFF", 0.12), [x, height * 0.86, z], [1.3, 1.2, 1.25], { sides: 9, rows: 6 });
}

function lamp(s: Solids, lit: Solids, look: Look, x: number, z: number, toRoad: number) {
  const pole = look.night ? "#55627A" : look.pale("#3C464D", 0.35);
  s.bar(pole, [x, 0, z], [x, 7.9, z], 0.1, 0.07, 7, false);
  s.bar(pole, [x, 7.9, z], [x, 8.3, z + toRoad * 1.9], 0.06, 0.05, 6, false);
  (look.night ? lit : s).box(look.night ? "#FFE3A6" : pole, [x - 0.17, 8.2, z + toRoad * 2.1 - 0.4], [x + 0.17, 8.36, z + toRoad * 2.1 + 0.4], { open: "" });
}

/** From the kerb. */
const TREE_M = 0.75;
const LAMP_M = 0.4;

/** A stretch of one side of the street: what stands in it. */
export type Cell = { key: string; fromM: number; houses: House[]; trees: { x: number; height: number }[]; lamps: number[] };
const CELL_M = 40;

/**
 * One side of the street in stretches of 40 m, each with a key of its own: a
 * dragged hose changes the stretch it is in and leaves the rest as it was.
 * `taken` is what the lay needs of it, and `clear` says where a tree or a lamp may stand.
 */
export function cellsOf(side: "near" | "far", fromM: number, toM: number, taken: readonly Taken[], clear: (x: number, z: number) => boolean): Map<number, Cell> {
  const { houses, trees, lamps } = alongStreet(fromM, toM, taken);
  const out = side === "near" ? (m: number) => STREET.kerbZ - m : (m: number) => STREET.farKerbZ + m;
  const cells = new Map<number, Cell>();
  const cell = (x: number) => {
    const i = Math.floor(x / CELL_M);
    if (!cells.has(i)) cells.set(i, { key: "", fromM: i * CELL_M, houses: [], trees: [], lamps: [] });
    return cells.get(i)!;
  };
  for (const one of houses) cell(one.x).houses.push(one);
  for (const t of trees) if (clear(t.x, out(TREE_M))) cell(t.x).trees.push(t);
  for (const x of lamps) if (clear(x, out(LAMP_M))) cell(x).lamps.push(x);
  for (const c of cells.values()) c.key = JSON.stringify([c.houses, c.trees, c.lamps]);
  return cells;
}

export type Row = { solid: ReturnType<Solids["geometry"]>; lit: ReturnType<Solids["geometry"]> | null; lamps: P3[] };

/** A stretch of the street with its houses, trees and lamps. */
export function houseRow(look: Look, side: "near" | "far", { houses, trees, lamps }: Cell): Row {
  const s = solids();
  const lit = solids();
  const near = side === "near";
  const at: Front = near ? (x, y, out) => [x, y, STREET.wallZ + out] : (x, y, out) => [x, y, FAR_WALL_Z - out];
  for (const one of houses) house(s, lit, look, one, at, 9 + 3 * chance(one.x, 3));
  const treeZ = near ? STREET.kerbZ - TREE_M : STREET.farKerbZ + TREE_M;
  for (const t of trees) tree(s, look, t.x, t.height, treeZ);
  const lampZ = near ? STREET.kerbZ - LAMP_M : STREET.farKerbZ + LAMP_M;
  for (const x of lamps) lamp(s, lit, look, x, lampZ, near ? 1 : -1);
  return { solid: s.geometry(), lit: lit.isEmpty() ? null : lit.geometry(), lamps: lamps.map((x): P3 => [x, 0.03, lampZ + (near ? 2.1 : -2.1)]) };
}

/** The blocks behind a row: roofs and walls only, fading into the sky as they go. */
export function blocksBehind(look: Look, side: "near" | "far", fromM: number, toM: number) {
  const s = solids();
  const lit = solids();
  const sign = side === "near" ? -1 : 1;
  const start = side === "near" ? STREET.wallZ - 14 : FAR_WALL_Z + 14;
  for (let row = 0; row < 7; row++) {
    const z0 = start + sign * row * 15;
    for (let shift = Math.floor((fromM - BLOCK_START) / BLOCK_M) * BLOCK_M; BLOCK_START + shift < toM; shift += BLOCK_M)
      FAR.forEach(([x, w, floors, colour], i) => {
        const across = x + shift + ((row * 37) % 11) - 4;
        if (across > toM || across + w < fromM) return;
        const tall = Math.max(1, floors - 2 - ((i * 7 + row * 5) % 4)) * 2.9;
        const deep = 8 + 3 * chance(i, row);
        const hex = look.pale(colour, Math.min(0.92, 0.66 + 0.04 * row));
        const [a, b] = [z0, z0 + sign * deep];
        s.box(hex, [across, 0, Math.min(a, b)], [across + w, tall, Math.max(a, b)], { foot: 0.92 });
        if (chance(i, row + 9) > 0.55) s.box(mix(hex, SLATE, 0.12), [across + 1, tall, (a + b) / 2 - 1], [across + 3.2, tall + 1.7, (a + b) / 2 + 1], {});
        if (!look.night || row > 3) return;
        for (let f = 0; f * 2.9 + 2 < tall; f++)
          for (let q = 0; q < Math.floor((w - 1) / 1.6); q++)
            if (chance(across + q, f + row) > 0.72) {
              const [u, v, y] = [across + 0.8 + q * 1.6, across + 1.5 + q * 1.6, f * 2.9 + 1];
              const front = a - sign * 0.03;
              if (sign < 0) lit.face(mix(LAMPLIGHT, look.sky, 0.45), [u, y, front], [v, y, front], [v, y + 1, front], [u, y + 1, front]);
              else lit.face(mix(LAMPLIGHT, look.sky, 0.45), [v, y, front], [u, y, front], [u, y + 1, front], [v, y + 1, front]);
            }
      });
  }
  return { solid: s.geometry(), lit: lit.isEmpty() ? null : lit.geometry() };
}

type Rect = { x0: number; x1: number; z0: number; z1: number };
/** A rectangle of ground with the pits left open. */
function around(rect: Rect, holes: readonly Rect[]): Rect[] {
  let out = [rect];
  for (const h of holes)
    out = out.flatMap((r) => {
      const [x0, x1, z0, z1] = [Math.max(r.x0, h.x0), Math.min(r.x1, h.x1), Math.max(r.z0, h.z0), Math.min(r.z1, h.z1)];
      if (x0 >= x1 || z0 >= z1) return [r];
      return [{ ...r, x1: x0 }, { ...r, x0: x1 }, { x0, x1, z0: r.z0, z1: z0 }, { x0, x1, z0: z1, z1: r.z1 }].filter((q) => q.x1 - q.x0 > 1e-3 && q.z1 - q.z0 > 1e-3);
    });
  return out;
}

const FLAT_M = 420;

/** Road, kerbs, pavements and lots, open where the lay has a pit. */
export function groundOf(look: Look, pads: readonly Pad[]) {
  const s = solids();
  const holes = pads.filter((p) => p.topM < 0);
  const lay = (hex: string, x0: number, x1: number, z0: number, z1: number, y = 0) => {
    for (const r of around({ x0, x1, z0, z1 }, holes)) s.face(hex, [r.x0, y, r.z1], [r.x1, y, r.z1], [r.x1, y, r.z0], [r.x0, y, r.z0]);
  };
  const { wallZ, kerbZ, farKerbZ } = STREET;
  lay(look.lot, -FLAT_M, FLAT_M, -FLAT_M, wallZ);
  lay(look.walk, -FLAT_M, FLAT_M, wallZ, kerbZ);
  lay(look.road, -FLAT_M, FLAT_M, kerbZ, farKerbZ);
  lay(look.walk, -FLAT_M, FLAT_M, farKerbZ, FAR_WALL_Z);
  lay(look.lot, -FLAT_M, FLAT_M, FAR_WALL_Z, FLAT_M);
  lay(look.kerb, -FLAT_M, FLAT_M, kerbZ - 0.16, kerbZ, 0.012);
  lay(look.kerb, -FLAT_M, FLAT_M, farKerbZ, farKerbZ + 0.16, 0.012);
  const dash = mix(look.road, "#FFFFFF", look.night ? 0.16 : 0.26);
  for (let x = -FLAT_M; x < FLAT_M; x += 7) lay(dash, x, x + 3.6, 3.55, 3.7, 0.01);
  return s.geometry();
}

/** Just over the ground. */
const CUT_M = 0.55;

/** One house cut off there: its walls, rooms and door. `faint` loses it in the ground, 0 to 1. */
function plan(s: Solids, look: Look, at: Front, { x, w, colour }: House, deep: number, faint: number, seed: number) {
  const T = 0.2;
  const wall = mix(look.pale(colour, 0.7), look.lot, faint);
  const [a, b] = [x + 0.04, w - 0.08];
  block(s, mix(look.pale(colour, 0.85), look.lot, 0.5 + faint / 2), at, a, 0, b, 0.05, -deep, 0);
  const cut = (from: number, long: number, back: number, front: number) => block(s, wall, at, from, 0.05, long, CUT_M, back, front);
  // The front, with its door; the sides and the back; a wall across and one along.
  const door = a + (chance(x, seed + 4) > 0.5 ? 0.8 : b - 1.9);
  cut(a, door - a, -T, 0);
  cut(door + 1.1, a + b - door - 1.1, -T, 0);
  cut(a, T, -deep, -T);
  cut(a + b - T, T, -deep, -T);
  cut(a + T, b - 2 * T, -deep, -deep + T);
  const across = deep * (0.42 + 0.16 * chance(x, seed + 6));
  cut(a + T, b * 0.62, -across - T / 2, -across + T / 2);
  if (w > 5) cut(a + b * (0.45 + 0.15 * chance(x, seed + 7)), T, -deep + T, -across - T / 2);
}

/** The rows of lots away from the road, back to back and then across the next street: where each one's front is, and which way it looks. */
const LOTS = [
  { frontM: 0, toRoad: true, faint: 0.3 },
  { frontM: 22.6, toRoad: false, faint: 0.52 },
  { frontM: 33.6, toRoad: true, faint: 0.7 },
  { frontM: 56.2, toRoad: false, faint: 0.84 },
] as const;

/**
 * The same stretch where it would hide the street: cut off just over the
 * ground like an architect's model. It goes on to the next street and beyond,
 * fainter and fainter, so that the city does not end at the viewer's feet.
 */
export function plots(look: Look, side: "near" | "far", { fromM, houses }: Cell) {
  const s = solids();
  const [wall, away] = side === "near" ? [STREET.wallZ, -1] : [FAR_WALL_Z, 1];
  LOTS.forEach(({ frontM, toRoad, faint }, row) => {
    const at: Front = (x, y, out) => [x, y, wall + away * (frontM + (toRoad ? -out : out))];
    for (const one of houses) {
      const colour = row ? houses[Math.floor(chance(one.x, row + 11) * houses.length)].colour : one.colour;
      plan(s, look, at, { ...one, colour }, 9 + (row ? 1.2 : 3) * chance(one.x, row + 3), faint, row * 10);
    }
  });
  // The next street over.
  const strip = (hex: string, from: number, to: number) => {
    const [a, b] = [wall + away * from, wall + away * to].sort((p, q) => p - q);
    s.face(hex, [fromM, 0.02, b], [fromM + CELL_M, 0.02, b], [fromM + CELL_M, 0.02, a], [fromM, 0.02, a]);
  };
  const [first, next] = [LOTS[1].frontM, LOTS[2].frontM];
  strip(mix(look.walk, look.lot, 0.4), first, first + 2);
  strip(mix(look.road, look.lot, 0.7), first + 2, next - 2);
  strip(mix(look.walk, look.lot, 0.5), next - 2, next);
  return s.geometry();
}

/** What the lay's crews stand on: a brick house with its top floor open, a block of flats, a step or a pit. */
export function sites(look: Look, pads: readonly Pad[], floorM: number, climbs: readonly P3[]) {
  const s = solids();
  const lit = solids();
  const lamplight = mix(LAMPLIGHT, look.sky, 0.2);
  /** Whether a hose comes over the edge here. */
  const hoseAt = (x: number, z: number, r: number) => climbs.some((c) => Math.hypot(c[0] - x, c[2] - z) < r);
  const insideOther = (own: Pad, x: number, y: number, z: number) => pads.some((p) => p !== own && p.topM > y - 0.05 && x > p.x0 - 0.02 && x < p.x1 + 0.02 && z > p.z0 - 0.02 && z < p.z1 + 0.02);

  for (const pad of pads) {
    const { x0, x1, z0, z1, topM } = pad;
    const concrete = look.own("#9FA7AC", 0.1);
    if (topM < 0) {
      const inner = mix(concrete, SLATE, 0.18);
      s.face(mix(concrete, SLATE, 0.3), [x0, topM, z1], [x1, topM, z1], [x1, topM, z0], [x0, topM, z0]);
      s.face(inner, [x0, topM, z0], [x1, topM, z0], [x1, 0, z0], [x0, 0, z0]);
      s.face(inner, [x1, topM, z1], [x0, topM, z1], [x0, 0, z1], [x1, 0, z1]);
      s.face(inner, [x0, topM, z1], [x0, topM, z0], [x0, 0, z0], [x0, 0, z1]);
      s.face(inner, [x1, topM, z0], [x1, topM, z1], [x1, 0, z1], [x1, 0, z0]);
      const rim = 0.28;
      for (const [a, b, c, d] of [[x0 - rim, z0 - rim, x1 + rim, z0], [x0 - rim, z1, x1 + rim, z1 + rim], [x0 - rim, z0, x0, z1], [x1, z0, x1 + rim, z1]])
        s.face(look.kerb, [a, 0.02, d], [c, 0.02, d], [c, 0.02, b], [a, 0.02, b]);
      // A ladder on the wall behind: how the crew got down.
      const lx = x1 - 1.1;
      for (const q of [0, 0.45]) s.bar("#D0AE78", [lx + q, topM, z0 + 0.35], [lx + q, 0.9, z0 + 0.12], 0.035, 0.035, 5, false);
      for (let y = topM + 0.3; y < 0.8; y += 0.32) s.bar("#D0AE78", [lx, y, z0 + 0.3 - 0.2 * ((y - topM) / (0.9 - topM))], [lx + 0.45, y, z0 + 0.3 - 0.2 * ((y - topM) / (0.9 - topM))], 0.025, 0.025, 4, false);
      continue;
    }
    if (topM < PARAPET_FROM_M) {
      s.box(concrete, [x0, 0, z0], [x1, topM, z1], { foot: 0.86 });
      continue;
    }
    const floors = Math.max(1, Math.round(topM / floorM));
    const tall = floors >= HOUSE_FLOORS;
    const wall = tall ? look.own("#D9CDB8", 0.12) : look.own("#C78758", 0.16);
    const band = tall ? look.own("#A9B1B6", 0.05) : concrete;
    const floor = tall ? mix(band, "#FFFFFF", look.night ? 0 : 0.25) : mix(concrete, "#FFFFFF", look.night ? 0.04 : 0.3);
    s.box(wall, [x0, 0, z0], [x1, topM, z1], { foot: 0.84, open: "bt" });
    s.face(floor, [x0, topM, z1], [x1, topM, z1], [x1, topM, z0], [x0, topM, z0]);

    // Slab edges at every floor, and windows between them on the four sides.
    const sides: { at: Front; from: number; to: number; street: boolean }[] = [
      { at: (x, y, out) => [x, y, z1 + out], from: x0, to: x1, street: true },
      { at: (x, y, out) => [x, y, z0 - out], from: x0, to: x1, street: false },
      { at: (x, y, out) => [x1 + out, y, x], from: z0, to: z1, street: false },
      { at: (x, y, out) => [x0 - out, y, x], from: z0, to: z1, street: false },
    ];
    for (const { at, from, to, street } of sides) {
      const w = to - from;
      const bays = Math.max(1, Math.round(w / (tall ? 2.6 : 3.2)));
      for (let i = 0; i < floors; i++) {
        const base = topM - (floors - i) * floorM;
        for (let q = 0; q < bays; q++) {
          const ww = tall ? 1.5 : 1.6;
          const x = from + (w / bays) * (q + 0.5) - ww / 2;
          const y = base + 0.95;
          const h = Math.min(1.35, floorM - 1.4);
          if (y < 0.1 || h < 0.4) continue;
          const [cx, cy, cz] = at(x + ww / 2, y, 0.1);
          if (hoseAt(cx, cz, ww / 2 + 0.35) || insideOther(pad, cx, cy, cz)) continue;
          if (i === 0 && street && q === 0) {
            block(s, "#54402F", at, x, Math.max(0, base), 1.15, 2.2, 0, 0.03);
            continue;
          }
          const on = look.night && chance(q + from, i) > 0.5;
          const [a, b, c, d] = [at(x, y, 0.03), at(x + ww, y, 0.03), at(x + ww, y + h, 0.03), at(x, y + h, 0.03)];
          const glass = on ? lamplight : look.night ? "#34435A" : tall ? "#5E7482" : "#465A67";
          const into = on ? lit : s;
          // One of the two faces the street, whichever side this is.
          into.face(glass, a, b, c, d);
          into.face(glass, b, a, d, c);
          block(s, band, at, x - 0.08, y - 0.12, ww + 0.16, 0.12, 0, 0.1);
        }
      }
    }
    for (let i = 0; i <= floors; i++) {
      const y = topM - i * floorM;
      if (y < 0.6) continue;
      const lip = i ? 0.07 : 0.1;
      for (const [a, b, c, d] of [[x0 - lip, z0 - lip, x1 + lip, z0], [x0 - lip, z1, x1 + lip, z1 + lip], [x0 - lip, z0, x0, z1], [x1, z0, x1 + lip, z1]]) s.box(band, [a, y - 0.24, b], [c, y, d], { open: "" });
    }

    // The parapet, open where another roof of the lay goes on or a hose comes over.
    const T = 0.18;
    const edge = (a: P3, b: P3, inward: readonly [number, number]) => {
      const long = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const pieces = Math.max(1, Math.round(long / 0.5));
      for (let i = 0; i < pieces; i++) {
        const p = (t: number): P3 => [a[0] + (b[0] - a[0]) * t, topM, a[2] + (b[2] - a[2]) * t];
        const [u, v] = [p(i / pieces), p((i + 1) / pieces)];
        const [mx, mz] = [(u[0] + v[0]) / 2, (u[2] + v[2]) / 2];
        if (insideOther(pad, mx - inward[0] * 0.2, topM, mz - inward[1] * 0.2) || insideOther(pad, mx + inward[0] * 0.05, topM + 0.2, mz + inward[1] * 0.05)) continue;
        s.box(band, [Math.min(u[0], v[0], u[0] + inward[0] * T), topM, Math.min(u[2], v[2], u[2] + inward[1] * T)], [Math.max(u[0], v[0], u[0] + inward[0] * T), topM + PARAPET_M, Math.max(u[2], v[2], u[2] + inward[1] * T)]);
      }
    };
    edge([x0, 0, z1], [x1, 0, z1], [0, -1]);
    edge([x0, 0, z0], [x1, 0, z0], [0, 1]);
    edge([x0, 0, z0], [x0, 0, z1], [1, 0]);
    edge([x1, 0, z0], [x1, 0, z1], [-1, 0]);

    // The floor it still lacks: columns with their rods at the back and the corners.
    const rod = look.night ? "#5D4A48" : "#8A5A3C";
    const column = (x: number, z: number, h: number) => {
      if (insideOther(pad, x, topM + 0.2, z) || hoseAt(x, z, 0.8)) return;
      s.box(band, [x - 0.17, topM, z - 0.17], [x + 0.17, topM + h, z + 0.17]);
      for (const [dx, dz] of [[-0.1, -0.1], [0.1, 0.1], [-0.1, 0.1]]) s.bar(rod, [x + dx, topM + h, z + dz], [x + dx, topM + h + 0.75, z + dz], 0.022, 0.022, 4, false);
    };
    if (!tall) {
      const back = Math.max(1, Math.round((x1 - x0) / 4.5));
      for (let i = 0; i <= back; i++) column(x0 + 0.2 + ((x1 - x0 - 0.4) * i) / back, z0 + 0.2, 2.3);
      column(x0 + 0.2, z1 - 0.2, 0.8);
      column(x1 - 0.2, z1 - 0.2, 0.8);
    } else if (z1 - z0 > 5) {
      // Stairs' head and the tank of a block of flats.
      s.box(wall, [x0 + 0.5, topM, z0 + 0.4], [x0 + 3, topM + 2.4, z0 + 2.6]);
      s.box("#54402F", [x0 + 3, topM + 0.02, z0 + 1], [x0 + 3.03, topM + 2, z0 + 1.9]);
      s.bar(look.night ? "#1A2438" : "#39434B", [x0 + 1.7, topM + 2.4, z0 + 1.5], [x0 + 1.7, topM + 3.8, z0 + 1.5], 0.7, 0.62, 12);
    }
  }
  return { solid: s.geometry(), lit: lit.isEmpty() ? null : lit.geometry() };
}

/** San Cristóbal with its cross, and the bare hills round the city: seen only when looking low. */
export function hills(look: Look) {
  const s = solids();
  const lit = solids();
  const ring = (radius: number, low: number, high: number, hex: string, seed: number) => {
    const points = Array.from({ length: 73 }, (_, i): [number, number, number] => {
      const t = (i / 72) * Math.PI * 2;
      const k = i % 72;
      return [40 + Math.cos(t) * radius, low + (high - low) * (0.55 * chance(k, seed) + 0.45 * Math.abs(Math.sin(k * 0.55 + seed))), Math.sin(t) * radius];
    });
    for (let i = 0; i < 72; i++) {
      const [p, q] = [points[i], points[i + 1]];
      s.face(hex, [q[0], -2, q[2]], [p[0], -2, p[2]], p, q);
    }
  };
  ring(405, 34, 74, look.night ? "#222E46" : mix(look.sky, "#8F9A98", 0.16), 3);
  ring(385, 14, 44, look.night ? "#1F2A41" : mix(look.sky, "#8F9A98", 0.28), 8);

  const [cx, cz, top, half] = [86, -235, 62, 95];
  const ground = look.night ? "#1D2840" : look.pale("#AFAF9F", 0.55);
  const slope = (u: number) => top * Math.max(0, 1 - u) ** 1.35;
  const at = (i: number, j: number): P3 => {
    const t = (i / 26) * Math.PI * 2;
    const u = j / 9;
    const r = half * u * (1 + 0.16 * Math.sin(3 * t + 1) + 0.08 * Math.sin(5 * t));
    return [cx + Math.cos(t) * r, slope(u) + (j && j < 9 ? 1.8 * (chance(i % 26, j) - 0.5) : 0), cz + Math.sin(t) * r];
  };
  for (let j = 0; j < 9; j++)
    for (let i = 0; i < 26; i++) {
      s.face(ground, at(i + 1, j + 1), at(i, j + 1), at(i, j));
      if (j) s.face(ground, at(i + 1, j + 1), at(i, j), at(i + 1, j));
    }
  const painted = ["#C7A27C", "#B98A7B", "#8FA3AE", "#CDBB97", "#B08F66", "#A3AA8B", "#C0AE9A"];
  for (let i = 0; i < 150; i++) {
    const t = Math.PI * (0.02 + 0.96 * chance(i, 21));
    const u = 0.42 + 0.5 * chance(i, 5);
    const [x, z, y] = [cx + Math.cos(t) * half * u, cz + Math.sin(t) * half * u, slope(u)];
    const w = 2 + 1.4 * chance(i, 2);
    s.box(look.pale(painted[i % 7], 0.5), [x, y - 2, z], [x + w, y + 2.2 + chance(i, 7), z + 2.4]);
    if (look.night && chance(i, 12) > 0.4) lit.face(mix(LAMPLIGHT, look.sky, 0.2), [x + 0.7, y + 0.6, z + 2.43], [x + 1.4, y + 0.6, z + 2.43], [x + 1.4, y + 1.4, z + 2.43], [x + 0.7, y + 1.4, z + 2.43]);
  }
  const cross = look.night ? "#FFF1CC" : mix(ground, SLATE, 0.45);
  const into = look.night ? lit : s;
  into.box(cross, [cx - 0.5, top - 1, cz - 0.5], [cx + 0.5, top + 11, cz + 0.5], { open: "" });
  into.box(cross, [cx - 3.6, top + 6.6, cz - 0.5], [cx + 3.6, top + 7.6, cz + 0.5], { open: "" });
  return { solid: s.geometry(), lit: lit.isEmpty() ? null : lit.geometry() };
}

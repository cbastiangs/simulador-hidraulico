import { BufferAttribute, BufferGeometry } from "three";
import { mix, SLATE } from "$lib/canvas/lima.ts";
import { fireRoomOf, footprint, levelsIn, SLAB_M, type WallStorey } from "$lib/geometry/building3d.ts";
import { around, PARAPET_FROM_M, PARAPET_M } from "$lib/geometry/hose3d.ts";
import { wallLengthM, type SpatialPlanPreset } from "../../model/spatial.ts";
import { GEAR, type Look } from "./look.ts";
import { solids } from "./solids.ts";

/** A sample building as solids, in metres (docs/UX.md §11, "The building"): floors, stairs, walls with what opens in them, smoke and flames. */

const HALF_M = 0.08;
/** A wall in the way is cut here: under the sill of a window, over a hose. */
export const CUT_M = 1;
/** A wider way in has two leaves. */
const ONE_LEAF_M = 1.3;

/** Floors, stairs, and the columns and slab of a floor upstairs. */
export function inside(look: Look, preset: SpatialPlanPreset) {
  const s = solids();
  const tile = look.own("#CBC7BC", 0.08);
  const concrete = look.own("#A9AFB3", 0.08);
  const { x0, x1, z0, z1 } = footprint(preset);
  const fire = fireRoomOf(preset);
  const flat = (hex: string, a: number, b: number, c: number, d: number, y: number) => s.face(hex, [a, y, d], [b, y, d], [b, y, c], [a, y, c]);
  const { steps, upstairs } = levelsIn(preset);

  if (fire.floorZ) flat(tile, x0, x1, z0, z1, 0.01);
  const open = preset.stairwells.map((w) => ({ x0: w.x, x1: w.x + w.widthM, z0: w.y, z1: w.y + w.depthM }));
  for (const r of preset.rooms)
    for (const q of around({ x0: r.x, x1: r.x + r.widthM, z0: r.y, z1: r.y + r.depthM }, open))
      flat(r === fire ? mix(tile, look.own("#C0553A", 0.05), 0.34) : tile, q.x0, q.x1, q.z0, q.z1, r.floorZ + 0.01);
  // Flush with the faces of the walls outside.
  const flush = (v: number, low: number, high: number) => (v === low ? v - HALF_M : v === high ? v + HALF_M : v);
  for (const p of upstairs) s.box(concrete, [flush(p.x0, x0, x1), p.topM - SLAB_M, flush(p.z0, z0, z1)], [flush(p.x1, x0, x1), p.topM, flush(p.z1, z0, z1)], { open: "" });
  for (const p of steps) s.box(p.topM % 0.6 < 0.31 ? concrete : mix(concrete, "#FFFFFF", 0.12), [p.x0, 0, p.z0], [p.x1, p.topM, p.z1]);
  if (!fire.floorZ) return s.geometry();

  // What holds the floor upstairs, seen where the walls downstairs are cut.
  const [thick, west, east, north, south] = [0.3, x0 - HALF_M, x1 + HALF_M, z0 - HALF_M, z1 + HALF_M];
  for (const x of [west, (x0 + x1 - thick) / 2, east - thick]) for (const z of [north, south - thick]) s.box(concrete, [x, 0, z], [x + thick, fire.floorZ - SLAB_M, z + thick]);
  // A low wall round the opening, where a fall would be a long one.
  for (const w of preset.stairwells) {
    const low = steps.filter((p) => p.id.startsWith(`${w.id} `) && fire.floorZ - p.topM > PARAPET_FROM_M);
    const [from, to] = [Math.min(...low.map((p) => p.z0)), w.y + w.depthM];
    const guard = (a: number, b: number, c: number, d: number) => s.box(mix(concrete, "#FFFFFF", 0.2), [a, fire.floorZ, c], [b, fire.floorZ + PARAPET_M, d]);
    guard(w.x - 0.1, w.x, from, to);
    guard(w.x + w.widthM, w.x + w.widthM + 0.1, from, to);
    guard(w.x - 0.1, w.x + w.widthM + 0.1, to, to + 0.1);
  }
  return s.geometry();
}

/**
 * One storey of a wall, x along it from its start and z across it. `cut` takes
 * off what is over `CUT_M`; the cut itself is dark, as on a drawing. Doors and
 * windows are shut, or turned out of the way: `inward` is the side doors go to.
 */
export function wallSolid(look: Look, { wall, openings, heightM, out }: WallStorey, cut: boolean, inward: 1 | -1) {
  const s = solids();
  const plaster = look.own(out ? "#E3D5BA" : "#EFEAE0", 0.05);
  const [trim, wood] = [mix(plaster, SLATE, 0.3), look.own("#8A5A38", 0.05)];
  const glass = look.own("#9CC0D0", 0.05);
  const topM = cut ? Math.min(CUT_M, heightM) : heightM;
  const longM = wallLengthM(wall);
  const cap = cut ? mix(plaster, SLATE, 0.72) : mix(plaster, "#FFFFFF", look.night ? 0.1 : 0.4);
  const block = (hex: string, a: number, b: number, low: number, high: number, half = HALF_M, top = hex, from = -half) => {
    const upTo = Math.min(high, topM);
    if (upTo - low < 0.01 || b - a < 0.005) return;
    s.box(hex, [a, low, from], [b, upTo, from + 2 * half], { open: "t", foot: low ? 1 : 0.9 });
    s.face(upTo === topM ? top : hex, [a, upTo, from + 2 * half], [b, upTo, from + 2 * half], [b, upTo, from], [a, upTo, from]);
  };
  const body = (a: number, b: number, low: number, high: number) => block(plaster, a, b, low, high, HALF_M, cap);

  // Two outer walls close their corner; an inner one ends inside the wall it meets.
  const over = out ? HALF_M : 0;
  let done = -over;
  for (const o of [...openings].sort((a, b) => a.tStart - b.tStart)) {
    const [a, b] = [Math.max(done, o.tStart * longM), o.tEnd * longM];
    body(done, a, 0, heightM);
    body(a, b, 0, o.sillM);
    body(a, b, o.soffitM, heightM);
    done = b;
    // Its frame, and one leaf or two.
    const lip = HALF_M + 0.025;
    for (const x of [a, b - 0.06]) block(trim, x, x + 0.06, o.sillM, o.soffitM, lip, cut ? cap : trim);
    block(trim, a, b, o.soffitM - 0.06, o.soffitM, lip);
    if (o.kind === "window") block(trim, a - 0.05, b + 0.05, o.sillM - 0.06, o.sillM, lip + 0.02);
    const [hex, half, low, high] = o.kind === "door" ? [wood, 0.025, 0.02, o.soffitM - 0.06] : [glass, 0.012, o.sillM, o.soffitM - 0.06];
    const [from, to] = [a + 0.06, b - 0.06];
    const leaves = to - from > ONE_LEAF_M ? 2 : 1;
    const leafM = (to - from) / leaves;
    const top = o.kind === "door" ? mix(wood, SLATE, 0.45) : hex;
    // A window goes out, a door in.
    const side = o.kind === "door" ? inward : -inward;
    for (let i = 0; i < leaves; i++) {
      if (!o.open) block(hex, from + i * leafM + 0.01, from + (i + 1) * leafM - 0.01, low, high, half, top);
      else {
        const hinge = i ? to - 2 * half : from;
        block(hex, hinge, hinge + 2 * half, low, high, leafM / 2, top, side > 0 ? 0 : -leafM);
      }
    }
  }
  body(done, longM + over, 0, heightM);
  return s.geometry();
}

export function hydrant(look: Look) {
  const s = solids();
  const red = look.own(GEAR.red, 0.1);
  s.bar(GEAR.dark, [0, 0, 0], [0, 0.08, 0], 0.17, 0.17, 12);
  s.bar(red, [0, 0.08, 0], [0, 0.66, 0], 0.115, 0.105, 12);
  s.ball(red, [0, 0.66, 0], [0.14, 0.13, 0.14], { sides: 12, rows: 5, to: 0.5 });
  s.bar(GEAR.brass, [0, 0.78, 0], [0, 0.84, 0], 0.03, 0.03, 6);
  for (const x of [-1, 1]) {
    s.bar(red, [x * 0.1, 0.5, 0], [x * 0.2, 0.5, 0], 0.055, 0.055, 10);
    s.bar(GEAR.brass, [x * 0.2, 0.5, 0], [x * 0.235, 0.5, 0], 0.065, 0.065, 10);
  }
  return s.geometry();
}

/** One tongue of flame, a metre high and across. */
export function tongue() {
  const s = solids();
  const rings = [[0, 0.62], [0.16, 1], [0.38, 0.86], [0.66, 0.42], [1, 0]] as const;
  rings.slice(1).forEach(([y, r], i) => s.bar("#FFFFFF", [0, rings[i][0], 0], [0, y, 0], rings[i][1] / 2, r / 2, 9, false));
  return s.geometry();
}

/** Smoke that fills a room from somewhere up to its ceiling: thin where it starts, thick at the top. */
export function smoke(widthM: number, heightM: number, depthM: number) {
  const [x, z] = [widthM / 2, depthM / 2];
  const position: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const face = (corners: readonly (readonly [number, number, number])[]) => {
    const n = position.length / 3;
    for (const c of corners) {
      position.push(...c);
      colour.push(1, 1, 1, c[1] ? 0.62 : 0.3);
    }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  for (const [a, b, c, d] of [[-x, z, x, z], [x, z, x, -z], [x, -z, -x, -z], [-x, -z, -x, z]]) face([[a, 0, b], [c, 0, d], [c, heightM, d], [a, heightM, b]]);
  face([[-x, heightM, z], [x, heightM, z], [x, heightM, -z], [-x, heightM, -z]]);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(colour), 4));
  g.setIndex(index);
  return g;
}

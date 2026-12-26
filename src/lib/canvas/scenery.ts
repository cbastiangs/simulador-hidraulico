/**
 * The Lima street behind the lay (docs/UX.md §5, "The street style"): hills,
 * houses, lamps and the buildings the raised hoses climb, as SVG markup in
 * metres, y up negative, x = 0 at the pump's outlet. It is background, never
 * information: nothing here takes a pointer or carries a reading. What stands
 * where, and its colours, are lima.ts's, shared with the street in 3D.
 */

import { BLOCK_M, blockOf, chance, FAR, HOUSE_FLOORS, LAMPLIGHT, mix, paint, RIDGE, SLATE, type House, type Paint } from "./lima.ts";

const n = (v: number) => String(Math.round(v * 100) / 100);

/** Shapes gathered by colour, so a whole façade is a handful of elements. */
function layers() {
  const fills = new Map<string, string>();
  const strokes = new Map<string, string>();
  const add = (map: Map<string, string>, key: string, d: string) => map.set(key, (map.get(key) ?? "") + d);
  return {
    rect: (fill: string, x: number, y: number, w: number, h: number) => add(fills, fill, `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`),
    line: (stroke: string, width: number, d: string) => add(strokes, `${stroke}" stroke-width="${width}`, d),
    svg: () =>
      [...fills].map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join("") +
      [...strokes].map(([stroke, d]) => `<path fill="none" stroke="${stroke}" d="${d}"/>`).join(""),
  };
}

function house({ x, w, floors, colour, kind, roof }: House, p: Paint) {
  const { pale, night, sky } = p;
  const g = layers();
  const c = pale(colour);
  const glass = mix(c, SLATE, 0.42);
  const trim = mix(c, "#FFFFFF", 0.55);
  const shade = mix(c, SLATE, 0.13);
  const wood = mix(pale("#7A4E33"), c, 0.15);
  const door = mix(wood, SLATE, 0.2);
  const top = floors * 3 + 0.5;
  const columns = Math.max(2, Math.round(w / 2.5));
  const gap = w / columns;
  const window = (a: number, b: number, ww = 1.05, hh = 1.3) => {
    g.rect(night && chance(a, b) > 0.6 ? mix(LAMPLIGHT, sky, 0.12 + 0.1 * Math.round(4 * chance(b, a))) : glass, a, b, ww, hh);
    g.line(c, 0.07, `M${n(a + ww / 2)} ${n(b)}v${n(hh)}`);
    g.line(trim, 0.13, `M${n(a - 0.1)} ${n(b + hh + 0.06)}h${n(ww + 0.2)}`);
  };
  g.rect(c, x, -top, w, top - 0.2);
  g.line(trim, 0.22, `M${n(x)} ${n(-top + 0.08)}h${n(w)}`);
  g.line(shade, 0.12, `M${n(x + w - 0.05)} ${n(-top)}V-.2`);
  for (let i = 1; i < floors; i++) {
    if (kind === "balcony" && i === 1) {
      const bw = w - 1.4;
      g.rect(wood, x + 0.7, -5.55, bw, 2.05);
      for (let q = 0; q < Math.floor(bw / 0.62); q++) g.rect(mix(wood, SLATE, 0.35), x + 0.86 + q * 0.62, -5.3, 0.42, 0.95);
      g.line(mix(wood, SLATE, 0.25), 0.16, `M${n(x + 0.6)}-5.6h${n(bw + 0.2)}M${n(x + 0.6)}-3.5h${n(bw + 0.2)}`);
      continue;
    }
    if (kind === "bands") g.line(trim, 0.14, `M${n(x + 0.4)} ${n(-3 * i - 0.05)}h${n(w - 0.8)}`);
    for (let q = 0; q < columns; q++) window(x + gap * q + gap / 2 - 0.52, -3 * i - 2.2);
  }
  if (kind === "shutter" || kind === "awning") {
    const gw = w * 0.54;
    const metal = mix(pale("#8B979E"), c, 0.2);
    g.rect(metal, x + 0.5, -2.5, gw, 2.3);
    for (const q of [0.6, 1, 1.4, 1.8, 2.2]) g.line(mix(metal, SLATE, 0.18), 0.07, `M${n(x + 0.5)}-${q}h${n(gw)}`);
    g.rect(door, x + w - 1.6, -2.35, 1, 2.15);
    if (kind === "awning")
      for (let q = 0; q < Math.floor((gw + 0.4) / 0.5); q++) g.rect(q % 2 ? trim : pale("#C44A3A"), x + 0.3 + q * 0.5, -2.75, 0.5, 0.58);
  } else {
    g.rect(door, x + 0.7, -2.35, 1.05, 2.15);
    window(x + w - 2.5, -2.1, 1.7, 1.15);
  }
  for (const r of roof) {
    if (r === "t") g.rect(mix(pale("#2A3138", 0.375), c, 0.1), x + 0.9, -top - 1.35, 1.25, 1.35);
    else if (r === "r")
      for (const b of [0.5, w / 2, w - 0.8]) g.line(mix(pale("#6E4A36"), c, 0.1), 0.09, `M${n(x + b)} ${n(-top)}v-.95M${n(x + b + 0.28)} ${n(-top)}v-.95`);
    else {
      g.line(shade, 0.07, `M${n(x + w * 0.4)} ${n(-top)}v-1.2M${n(x + w - 0.5)} ${n(-top)}v-1.2M${n(x + w * 0.4)} ${n(-top - 1.1)}Q${n(x + w * 0.68)} ${n(-top - 0.85)} ${n(x + w - 0.5)} ${n(-top - 1.1)}`);
      [trim, pale("#C44A3A"), pale("#3F78A8"), trim].forEach((cloth, i) => g.rect(cloth, x + w * [0.48, 0.58, 0.7, 0.8][i], -top - 0.98, 0.45, 0.6));
    }
  }
  return g.svg();
}

function farBlocks(p: Paint) {
  const g = layers();
  for (const [x, w, floors, colour] of FAR) {
    const c = p.pale(colour, 0.66);
    g.rect(c, x, -floors * 2.9, w, floors * 2.9);
  }
  const windows = layers();
  for (const [x, w, floors, colour] of FAR)
    for (let i = 0; i < floors; i++)
      for (let q = 0; q < Math.floor((w - 0.8) / 1.4); q++)
        windows.rect(p.night && chance(x + q, i) > 0.66 ? mix(LAMPLIGHT, p.sky, 0.45) : mix(p.pale(colour, 0.66), SLATE, 0.16), x + 0.7 + q * 1.4, -floors * 2.9 + 0.7 + i * 2.9, 0.75, 1);
  return g.svg() + windows.svg();
}

/** The hill with its painted houses and its cross. */
function hill(p: Paint, cx: number, top: number, half: number) {
  const ground = p.night ? "#1D2840" : p.pale("#AFAF9F");
  const g = layers();
  const lights = layers();
  for (let row = 0; row < 14; row++) {
    let x = cx - half * 0.7 + ((row * 0.4) % 0.7);
    for (let q = 0; x < cx + half * 0.95; q++) {
      const w = 0.85 + ((q * 7 + row * 5) % 6) * 0.09;
      const y = -top * 0.74 + row * 0.86;
      const limit = -top * (1 - (Math.abs(x - cx) / half) * (x < cx ? 1.7 : 1.05));
      if (y > limit + top * 0.16 && y < 0) {
        g.rect(p.pale(["#C7A27C", "#B98A7B", "#8FA3AE", "#CDBB97", "#B08F66", "#A3AA8B", "#C0AE9A"][(q * 5 + row * 3) % 7], 0.42), x, y, w - 0.07, 0.68 + ((q * 3 + row) % 4) * 0.06);
        if (p.night && chance(q, row) > 0.42) lights.rect(mix(LAMPLIGHT, p.sky, 0.15), x + 0.25, y + 0.2, 0.3, 0.3);
      }
      x += w;
    }
  }
  return `<path d="M${cx - half} 0C${cx - half * 0.55} ${-top * 0.35} ${cx - half * 0.4} ${-top} ${cx} ${-top}S${cx + half * 0.6} ${-top * 0.3} ${cx + half * 1.1} 0Z" fill="${ground}"/>${g.svg()}${lights.svg()}<path d="M${cx} ${-top + 0.1}v-2.7M${cx - 0.95} ${-top - 1.75}h1.9" stroke="${p.night ? "#FFF1CC" : mix(ground, SLATE, 0.35)}" stroke-width=".28"/>`;
}

function ridges(p: Paint) {
  const far = p.night ? "#222E46" : mix(p.sky, "#8F9A98", 0.12);
  const near = p.night ? "#1F2A41" : mix(p.sky, "#8F9A98", 0.24);
  return `<path d="M-24 2V-23L-17 -26L-11 -25L-4 -29.5L2 -33L7 -32.5L13 -37L20 -42.5L25 -43L30 -47L34 -48L38 -45L44 -43.5L49 -39.5L55 -37L60 -37.5L66 -41L71 -45.5L76 -48L82 -53.5L86 -54.5L90 -52L95 -48.5L101 -47L106 -42.5L113 -40L119 -35.5L127 -34L134 -29.5L143 -28L156 -22V2Z" fill="${far}"/><path d="M-24 2V-17L-18 -20L-12 -24L-7 -25L-1 -29L4 -28L9 -24.5L15 -23.5L21 -19.5L28 -18L35 -14L44 -12L54 -7L62 -5V2Z" fill="${near}"/>`;
}

/** One stretch of ridges with its hill, and where it goes: every other one is mirrored, so they join without a step. */
export function hills(night: boolean) {
  const p = paint(night);
  return ridges(p) + hill(p, 86, 27, 40);
}
export const hillsPlace = (i: number) =>
  i % 2 ? `translate(${2 * RIDGE.startM + (i + 1) * RIDGE.lengthM} 0) scale(-1 1)` : `translate(${i * RIDGE.lengthM} 0)`;

/** One block of the tall buildings behind the houses, and where it goes. */
export const farBlock = (night: boolean) => farBlocks(paint(night));
export const blockPlace = (i: number) => `translate(${n(i * BLOCK_M)} 0)`;

/** A building a hose climbs: its walls in metres along the street and the floor it is worked from (street level = 1). */
export type Site = { fromM: number; toM: number; floor: number };

function building({ fromM: x, toM, floor }: Site, p: Paint, floorM: number) {
  const w = toM - x;
  const top = (floor - 1) * floorM;
  const g = layers();
  const over = layers();
  const lit = mix(LAMPLIGHT, p.sky, 0.2);
  if (floor <= HOUSE_FLOORS) {
    const brick = p.own("#C78758", 0.16);
    const concrete = p.own("#9FA7AC", 0.1);
    const glass = p.night ? lit : "#465A67";
    g.rect(brick, x, -top, w, top - 0.1);
    for (let y = 0.5; y < top - 0.3; y += 0.5) g.line(mix(brick, "#7A4527", 0.22), 0.05, `M${n(x)} ${n(-y)}h${n(w)}`);
    const bays = Math.max(1, Math.round(w / 4.5));
    for (let i = 0; i < floor - 1; i++) {
      over.rect(concrete, x - 0.3, -floorM * (i + 1) - 0.12, w + 0.6, 0.42);
      for (let q = 0; q < bays; q++) {
        const at = x + (w / bays) * q + Math.min(1.5, w / bays / 4);
        if (i === 0 && q === 0) over.rect("#54402F", at, -2.3, 1.15, 2.2);
        else {
          over.rect(glass, at, -floorM * i - 2.2, 1.7, 1.2);
          over.line(brick, 0.08, `M${n(at + 0.85)} ${n(-floorM * i - 2.2)}v1.2`);
        }
      }
    }
    for (const at of [0.1, w * 0.32, w - 0.5]) {
      over.rect(concrete, x + at, -top - 2.6, 0.45, 2.6);
      over.line(p.night ? "#5D4A48" : "#8A5A3C", 0.09, `M${n(x + at + 0.1)} ${n(-top - 2.6)}v-.9M${n(x + at + 0.35)} ${n(-top - 2.6)}v-.9`);
    }
    return g.svg() + over.svg();
  }
  const wall = p.own("#D9CDB8", 0.12);
  const concrete = p.own("#A9B1B6", 0.05);
  g.rect(wall, x, -top - floorM - 0.4, w, top + floorM + 0.3);
  const bays = Math.max(1, Math.round((w - 0.6) / 2.6));
  for (let i = 0; i < floor; i++) {
    over.rect(concrete, x - 0.3, -floorM * (i + 1) - 0.12, w + 1.7, 0.34);
    for (let q = 0; q < bays; q++) {
      const at = x + 0.8 + ((w - 1) / bays) * q;
      if (i === 0) over.rect(p.night ? "#34435A" : "#5E6F7A", at, -2.4, 1.6, 2.3);
      else over.rect(p.night ? (chance(q, i) > 0.5 ? lit : "#34435A") : "#5E7482", at, -floorM * i - 2.3, 1.6, 1.5);
    }
    if (i) over.line("#7E8A92", 0.08, `M${n(x + w)} ${n(-floorM * i - 0.95)}h1.35${[0.45, 0.9, 1.33].map((q) => `M${n(x + w + q)} ${n(-floorM * i - 0.95)}v.95`).join("")}`);
  }
  over.rect(p.night ? "#1A2438" : "#39434B", x + 1, -top - floorM - 2, 1.7, 1.6);
  return g.svg() + over.svg();
}

function tree(x: number, height: number, p: Paint) {
  const c = p.pale("#5E7F52", 0.34);
  return `<path d="M${n(x)} -.2V${n(-height * 0.5)}" stroke="${p.pale("#6B4F38", 0.3)}" stroke-width=".26"/><circle cx="${n(x - 0.7)}" cy="${n(-height * 0.62)}" r="1.15" fill="${c}"/><circle cx="${n(x + 0.75)}" cy="${n(-height * 0.66)}" r="1.2" fill="${c}"/><circle cx="${n(x)}" cy="${n(-height * 0.85)}" r="1.35" fill="${mix(c, "#FFFFFF", 0.12)}"/>`;
}

function lamp(x: number, p: Paint, glowId: string) {
  const c = p.night ? "#55627A" : p.pale("#3C464D", 0.35);
  return `<path d="M${n(x)} -.2V-7.7Q${n(x)} -8.3 ${n(x - 0.6)} -8.3H${n(x - 1.5)}" fill="none" stroke="${c}" stroke-width=".2"/>${p.night ? `<circle cx="${n(x - 1.7)}" cy="-7.9" r="6" fill="url(#${glowId})"/>` : ""}<rect x="${n(x - 2.3)}" y="-8.45" width="1" height=".3" rx=".12" fill="${p.night ? "#FFE3A6" : c}"/>`;
}

/** A house is always drawn the same. It is kept, because a hose moved over the street draws its block again at every step. */
const drawnHouses = new Map<string, string>();
function keptHouse(one: House, p: Paint) {
  if (one.kind === "plain" && !one.roof) return house(one, p);
  const key = `${one.x} ${p.night}`;
  const kept = drawnHouses.get(key) ?? house(one, p);
  drawnHouses.set(key, kept);
  return kept;
}

/** One block of the houses, trees and lamps in front, making way for the buildings the lay uses. Nothing is drawn outside `fromM` to `toM`. */
export function frontBlock(i: number, night: boolean, fromM: number, toM: number, sites: readonly Site[], glowId: string) {
  const p = paint(night);
  const { houses, trees, lamps } = blockOf(i, fromM, toM, sites);
  return [...houses.map((one) => keptHouse(one, p)), ...trees.map((t) => tree(t.x, t.height, p)), ...lamps.map((x) => lamp(x, p, glowId))].join("");
}

/** The buildings the lay climbs, over the houses. */
export function buildings(night: boolean, sites: readonly Site[], floorM: number) {
  const p = paint(night);
  return sites.map((s) => building(s, p, floorM)).join("");
}

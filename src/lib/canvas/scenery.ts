/**
 * The Lima street behind the lay (docs/UX.md §5, "The street style"): hills,
 * houses, lamps and the buildings the raised hoses climb, as SVG markup in
 * metres, y up negative, x = 0 at the pump's outlet. It is background, never
 * information: nothing here takes a pointer or carries a reading. The city is
 * mixed towards the sky so the hose, the truck, the crew and the water win.
 */

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const mix = (a: string, b: string, t: number) => {
  const to = rgb(b);
  return `#${rgb(a).map((v, i) => Math.round(v + (to[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
};
const n = (v: number) => String(Math.round(v * 100) / 100);
/** A fixed "random" per window: the same ones are lit every night. */
const chance = (a: number, b: number) => Math.abs(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1;

const SLATE = "#33434E";
const LAMPLIGHT = "#F4CB7C";

/** Must match the --street-* tokens in app.css. */
const SKY = { day: "#DCE3E6", night: "#26334C" };

type Paint = { night: boolean; sky: string; pale: (hex: string, t?: number) => string; own: (hex: string, t: number) => string };
function paint(night: boolean): Paint {
  const sky = night ? SKY.night : SKY.day;
  return {
    night,
    sky,
    pale: (hex, t = 0.5) => mix(hex, sky, night ? 1 - (1 - t) * 0.55 : t),
    own: (hex, t) => mix(hex, sky, night ? 0.52 : t),
  };
}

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

type House = { x: number; w: number; floors: number; colour: string; kind: "plain" | "shutter" | "balcony" | "awning" | "bands"; roof: string };
const h = (x: number, w: number, floors: number, colour: string, kind: House["kind"], roof = ""): House => ({ x, w, floors, colour, kind, roof });
/** One block of low houses; it repeats along the street. Roof: t tank, r bare rods, l a clothes line. */
const BLOCK_START = -15;
const BLOCK_M = 161.8;
const HOUSES: House[] = [
  h(-15, 7.2, 2, "#E0A93F", "shutter", "t"), h(-7.8, 7.6, 3, "#D67A55", "plain", "r"), h(-0.2, 6.2, 2, "#5F9C98", "awning", "t"),
  h(6, 8.4, 3, "#EAD8B4", "balcony"), h(14.4, 6.4, 2, "#C25C46", "plain", "tr"), h(20.8, 7.8, 3, "#7E9FBD", "shutter", "l"),
  h(28.6, 6.6, 1, "#E8BF78", "awning", "r"), h(35.2, 6, 2, "#A9B66A", "plain", "t"), h(41.2, 6.2, 3, "#D9A08C", "bands", "l"),
  h(47.4, 5.2, 2, "#8AA5BC", "plain", "r"), h(52.6, 4.8, 1, "#E6D9BF", "shutter", "t"),
  h(57.4, 7, 2, "#D5888A", "shutter", "t"), h(64.4, 8, 3, "#E3B04F", "balcony"), h(72.4, 6, 2, "#6BA39C", "plain", "r"),
  h(78.4, 7.6, 3, "#CB6F4D", "awning", "l"), h(86, 6.2, 1, "#E6D9BF", "shutter", "r"), h(92.2, 8.6, 2, "#8AA5BC", "plain", "tr"),
  h(100.8, 7.4, 3, "#DDB25C", "bands"), h(108.2, 8.2, 2, "#C9705A", "shutter", "t"), h(116.4, 6.6, 1, "#E8BF78", "awning", "r"),
  h(123, 7.6, 2, "#7E9FBD", "plain", "t"), h(130.6, 7.2, 3, "#D67A55", "balcony"), h(137.8, 9, 2, "#A9B66A", "shutter", "t"),
];
const FAR: [x: number, w: number, floors: number, colour: string][] = [
  [-16, 8, 4, "#C9B08A"], [-6, 7, 5, "#B7C0C4"], [3, 9, 4, "#C6A79A"], [13, 7, 6, "#BDB7A6"], [21, 9, 5, "#CDB795"], [31, 8, 4, "#AFBBC2"],
  [40, 9, 5, "#C9AE98"], [58, 9, 5, "#B9B6A4"], [68, 8, 4, "#B4BFC6"], [77, 9, 5, "#CBB08F"], [88, 8, 4, "#BEB5A6"], [97, 9, 5, "#B3BEC2"],
  [107, 9, 4, "#CDB898"], [117, 8, 5, "#B7C0C4"], [126, 9, 4, "#C6A79A"], [136, 9, 5, "#BDB7A6"],
];
const TREES: [x: number, height: number][] = [[12.9, 4.6], [70.8, 5], [99.4, 4.4], [129.6, 4.8]];
const LAMPS = [17, 52, 87, 122];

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

/** The far ridges span 180 m; every other stretch is mirrored, so they join without a step. */
const RIDGE_START = -24;
const RIDGE_M = 180;
function ridges(p: Paint) {
  const far = p.night ? "#222E46" : mix(p.sky, "#8F9A98", 0.12);
  const near = p.night ? "#1F2A41" : mix(p.sky, "#8F9A98", 0.24);
  return `<path d="M-24 2V-23L-17 -26L-11 -25L-4 -29.5L2 -33L7 -32.5L13 -37L20 -42.5L25 -43L30 -47L34 -48L38 -45L44 -43.5L49 -39.5L55 -37L60 -37.5L66 -41L71 -45.5L76 -48L82 -53.5L86 -54.5L90 -52L95 -48.5L101 -47L106 -42.5L113 -40L119 -35.5L127 -34L134 -29.5L143 -28L156 -22V2Z" fill="${far}"/><path d="M-24 2V-17L-18 -20L-12 -24L-7 -25L-1 -29L4 -28L9 -24.5L15 -23.5L21 -19.5L28 -18L35 -14L44 -12L54 -7L62 -5V2Z" fill="${near}"/>`;
}

/** Everything that no lay changes: ridges, the hill and the blocks behind the houses, from `fromM` to `toM`. */
export function backdrop(night: boolean, fromM: number, toM: number) {
  const p = paint(night);
  let out = "";
  const ridge = ridges(p);
  const peak = hill(p, 86, 27, 40);
  for (let i = Math.floor((fromM - RIDGE_START) / RIDGE_M); RIDGE_START + i * RIDGE_M < toM; i++) {
    const place = i % 2 ? `translate(${2 * RIDGE_START + (i + 1) * RIDGE_M} 0) scale(-1 1)` : `translate(${i * RIDGE_M} 0)`;
    out += `<g transform="${place}">${ridge}${peak}</g>`;
  }
  const blocks = farBlocks(p);
  for (let i = Math.floor((fromM - BLOCK_START) / BLOCK_M); BLOCK_START + i * BLOCK_M < toM; i++) out += `<g transform="translate(${n(i * BLOCK_M)} 0)">${blocks}</g>`;
  return out;
}

/** A building a hose climbs: its walls in metres along the street and the floor it is worked from (street level = 1). */
export type Site = { fromM: number; toM: number; floor: number };
/** Up to this floor it is a brick house with its top floor still open; above it, a block of flats. */
const HOUSE_FLOORS = 4;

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

/** The houses, trees and lamps in front, making way for the buildings the lay uses. */
export function streetFront(night: boolean, fromM: number, toM: number, sites: readonly Site[], floorM: number, glowId: string) {
  const p = paint(night);
  const inTheWay = (x: number, w: number) => sites.find((s) => x + w > s.fromM + 0.4 && x < s.toM - 0.4);
  let out = "";
  for (let i = Math.floor((fromM - BLOCK_START) / BLOCK_M); BLOCK_START + i * BLOCK_M < toM; i++) {
    const shift = i * BLOCK_M;
    for (const one of HOUSES) {
      const x = one.x + shift;
      if (x > toM || x + one.w < fromM) continue;
      // A building takes its own plot: what is left of a house beside it keeps its colour.
      let plots: [number, number][] = [[x, x + one.w]];
      for (const s of sites) plots = plots.flatMap(([a, b]): [number, number][] => (b <= s.fromM + 0.4 || a >= s.toM - 0.4 ? [[a, b]] : [[a, s.fromM], [s.toM, b]]));
      for (const [a, b] of plots) {
        if (b - a > one.w - 0.01) out += house({ ...one, x }, p);
        else if (b - a > 2.4) out += house({ ...one, x: a, w: b - a, kind: "plain", roof: "" }, p);
      }
    }
    for (const [x, height] of TREES) if (x + shift < toM && !inTheWay(x + shift - 2, 4)) out += tree(x + shift, height, p);
    for (const x of LAMPS) if (x + shift < toM && !inTheWay(x + shift - 2, 2)) out += lamp(x + shift, p, glowId);
  }
  return out + sites.map((s) => building(s, p, floorM)).join("");
}

/**
 * The Lima street both drawings of a lay stand on (docs/UX.md §5): its houses,
 * trees and lamps by the metre, and how it is painted. The side view draws
 * them as SVG (scenery.ts) and the 3D street as solids (street3d/), so a house
 * is the same one in both. It is background, never information.
 */

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
export const mix = (a: string, b: string, t: number) => {
  const to = rgb(b);
  return `#${rgb(a).map((v, i) => Math.round(v + (to[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
};
/** A fixed "random" per window: the same ones are lit every night. */
export const chance = (a: number, b: number) => Math.abs(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1;

export const SLATE = "#33434E";
export const LAMPLIGHT = "#F4CB7C";

/** Must match the --street-* tokens in app.css. */
const SKY = { day: "#DCE3E6", night: "#26334C" };

/** The city is mixed towards the sky, so the hose, the truck, the crew and the water win. */
export type Paint = { night: boolean; sky: string; pale: (hex: string, t?: number) => string; own: (hex: string, t: number) => string };
export function paint(night: boolean): Paint {
  const sky = night ? SKY.night : SKY.day;
  return {
    night,
    sky,
    pale: (hex, t = 0.5) => mix(hex, sky, night ? 1 - (1 - t) * 0.55 : t),
    own: (hex, t) => mix(hex, sky, night ? 0.52 : t),
  };
}

export type House = { x: number; w: number; floors: number; colour: string; kind: "plain" | "shutter" | "balcony" | "awning" | "bands"; roof: string };
const h = (x: number, w: number, floors: number, colour: string, kind: House["kind"], roof = ""): House => ({ x, w, floors, colour, kind, roof });
/** One block of low houses; it repeats along the street. Roof: t tank, r bare rods, l a clothes line. */
export const BLOCK_START = -15;
export const BLOCK_M = 161.8;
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
/** The blocks behind them. */
export const FAR: readonly [x: number, w: number, floors: number, colour: string][] = [
  [-16, 8, 4, "#C9B08A"], [-6, 7, 5, "#B7C0C4"], [3, 9, 4, "#C6A79A"], [13, 7, 6, "#BDB7A6"], [21, 9, 5, "#CDB795"], [31, 8, 4, "#AFBBC2"],
  [40, 9, 5, "#C9AE98"], [58, 9, 5, "#B9B6A4"], [68, 8, 4, "#B4BFC6"], [77, 9, 5, "#CBB08F"], [88, 8, 4, "#BEB5A6"], [97, 9, 5, "#B3BEC2"],
  [107, 9, 4, "#CDB898"], [117, 8, 5, "#B7C0C4"], [126, 9, 4, "#C6A79A"], [136, 9, 5, "#BDB7A6"],
];
const TREES: readonly [x: number, height: number][] = [[12.9, 4.6], [70.8, 5], [99.4, 4.4], [129.6, 4.8]];
const LAMPS = [17, 52, 87, 122];

/** Up to this floor the building a hose climbs is a brick house with its top floor still open; above it, a block of flats. */
export const HOUSE_FLOORS = 4;

/** A stretch of the street the lay needs for itself, in metres. */
export type Taken = { fromM: number; toM: number };

/** What stands along the street from `fromM` to `toM`, making way for the lay: what is left of a house beside it keeps its colour. */
export function alongStreet(fromM: number, toM: number, taken: readonly Taken[]) {
  const blocks = stretchesBetween(BLOCK, fromM, toM).map((i) => blockOf(i, fromM, toM, taken));
  return { houses: blocks.flatMap((b) => b.houses), trees: blocks.flatMap((b) => b.trees), lamps: blocks.flatMap((b) => b.lamps) };
}

/** Block `i` of the street, 0 the one at the pump: a lay kilometres long needs only the ones in view. */
export function blockOf(i: number, fromM: number, toM: number, taken: readonly Taken[]) {
  const houses: House[] = [];
  const trees: { x: number; height: number }[] = [];
  const lamps: number[] = [];
  const inTheWay = (x: number, w: number) => taken.some((s) => x + w > s.fromM + 0.4 && x < s.toM - 0.4);
  const shift = i * BLOCK_M;
  for (const one of HOUSES) {
    const x = one.x + shift;
    if (x > toM || x + one.w < fromM) continue;
    let plots: [number, number][] = [[x, x + one.w]];
    for (const s of taken) plots = plots.flatMap(([a, b]): [number, number][] => (b <= s.fromM + 0.4 || a >= s.toM - 0.4 ? [[a, b]] : [[a, s.fromM], [s.toM, b]]));
    for (const [a, b] of plots) {
      if (b - a > one.w - 0.01) houses.push({ ...one, x });
      else if (b - a > 2.4) houses.push({ ...one, x: a, w: b - a, kind: "plain", roof: "" });
    }
  }
  for (const [x, height] of TREES) if (x + shift < toM && !inTheWay(x + shift - 2, 4)) trees.push({ x: x + shift, height });
  for (const x of LAMPS) if (x + shift < toM && !inTheWay(x + shift - 2, 2)) lamps.push(x + shift);
  return { houses, trees, lamps };
}

/** The city repeats along the street in stretches. */
export type Stretch = { startM: number; lengthM: number };
export const BLOCK: Stretch = { startM: BLOCK_START, lengthM: BLOCK_M };
export const RIDGE: Stretch = { startM: -24, lengthM: 180 };
/** The numbers of the stretches that touch `fromM` to `toM`; 0 is the one at the pump. */
export function stretchesBetween({ startM, lengthM }: Stretch, fromM: number, toM: number): number[] {
  const first = Math.floor((fromM - startM) / lengthM);
  return Array.from({ length: Math.max(0, Math.ceil((toM - startM) / lengthM) - first) }, (_, i) => first + i);
}

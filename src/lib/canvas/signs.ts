/**
 * Where the pressure signs stand (docs/UX.md §6, "Pressures stand on the hose
 * as signs"): pure math in screen px, y down. A sign keeps its post on its own
 * coupling; signs that would touch slide along their posts, then one stands on
 * a taller post.
 */

import type { Box } from "./labels.ts";

/** The cell of each digit, as a share of the type size, and the two characters that need another: the point in bar, and the dash of no reading. */
const DIGIT = 0.61;
const CELLS: Record<string, number> = { ".": 0.28, "—": 1.02 };

/**
 * The middle of each character of a sign's number, and how wide it all is, as
 * shares of the type size. The typeface has no equal-width digits: without
 * cells a changing number shakes.
 */
export function numberCells(value: string): { middles: number[]; width: number } {
  let width = 0;
  const middles = [...value].map((character) => {
    const cell = CELLS[character] ?? DIGIT;
    width += cell;
    return width - cell / 2;
  });
  return { middles, width };
}

const ROW_PX = 19;
const PX_PER_CHAR = 7.45;

export type SignRow = { text: string; dot?: string };

export function signSize(value: string, unit: string, size: number, rows: readonly SignRow[], warn: boolean) {
  const number = size * numberCells(value).width + unit.length * 7.6 + 4 + size * 0.75 + (warn ? size * 1.1 : 0);
  const text = Math.max(0, ...rows.map((r) => r.text.length * PX_PER_CHAR + (r.dot ? 16 : 0) + size * 0.85));
  return { w: Math.max(number, text), h: Math.round(size * 1.5) + ROW_PX * rows.length };
}

export type SignPost = {
  /** The coupling the post stands on, and the plate's size. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Placed first, so it keeps its own spot. */
  first?: boolean;
  /** The followed line's nozzle: kept in view even if other posts then pass behind its plate. */
  keep?: boolean;
};

const GAP = 6;
const overlaps = (a: Box, b: Box, gap = 0) => a.x1 < b.x2 + gap && a.x2 > b.x1 - gap && a.y1 < b.y2 + gap && a.y2 > b.y1 - gap;

/** Every order of up to four signs; past that, a few sensible ones. */
function orders(posts: readonly SignPost[]): number[][] {
  const all = posts.map((_, i) => i);
  const firsts = [...all].sort((a, b) => Number(posts[b].first ?? false) - Number(posts[a].first ?? false));
  const left = [...all].sort((a, b) => posts[a].x - posts[b].x);
  const narrow = [...all].sort((a, b) => posts[a].w - posts[b].w);
  if (all.length < 2) return [firsts];
  if (all.length > 4) return [firsts, left, [...left].reverse(), narrow];
  const permute = (rest: number[]): number[][] => (rest.length < 2 ? [rest] : rest.flatMap((n) => permute(rest.filter((m) => m !== n)).map((r) => [n, ...r])));
  return [firsts, ...permute(all)];
}

/**
 * The centre of each plate, `rise` px of post under it. `solid` boxes (crews,
 * trucks) are never covered; `hose` points are avoided while there is another
 * place; a plate stays between `minX` and `maxX`, and
 * under `minY` when another arrangement allows it. The signs are placed one by
 * one in several orders, and the clearest result is kept.
 */
export function placeSigns(posts: readonly SignPost[], rise: number, solid: readonly Box[], hose: readonly { x: number; y: number }[], minX: number, maxX: number, minY = -Infinity) {
  const boxAt = (p: SignPost, at: { x: number; y: number }): Box => ({ x1: at.x - p.w / 2, x2: at.x + p.w / 2, y1: at.y - p.h / 2, y2: at.y + p.h / 2 });
  /** Whether the post from this mark up to this plate runs behind another plate. */
  const behind = (mark: SignPost, plate: Box, other: Box) => mark.x > other.x1 && mark.x < other.x2 && other.y2 < mark.y && other.y1 > plate.y1;
  /** Its post stays under it, so a plate never reaches further than its own width: a long lay only looks at what is beside each sign. */
  const beside = (p: SignPost, from: number, to: number) => from < p.x + p.w && to > p.x - p.w;
  const near = posts.map((p) => ({ solid: solid.filter((q) => beside(p, q.x1, q.x2)), hose: hose.filter((q) => beside(p, q.x, q.x)) }));
  /** Counts up to `limit`: a spot that already costs more than the best one is no use. */
  const cost = (i: number, at: { x: number; y: number }, others: readonly { i: number; b: Box }[], limit: number) => {
    const p = posts[i];
    const b = boxAt(p, at);
    let sum = Math.abs(at.x - p.x) + (p.y - rise - p.h / 2 - at.y) * 1.5;
    if (b.y1 < minY) sum += p.keep ? 2e4 : p.first ? 6000 : 3000;
    for (const o of others) {
      if (sum >= limit) return sum;
      if (overlaps(o.b, b, GAP - 0.5)) sum += 1e6;
      if (behind(p, b, o.b) || behind(posts[o.i], o.b, b)) sum += 1500;
    }
    sum += near[i].solid.filter((q) => overlaps(q, b)).length * 1e4;
    if (sum >= limit) return sum;
    return sum + Math.min(20, near[i].hose.filter((q) => q.x > b.x1 - 4 && q.x < b.x2 + 4 && q.y > b.y1 - 4 && q.y < b.y2 + 4).length) * 40;
  };
  let best: { x: number; y: number }[] = [];
  let bestSum = Infinity;
  for (const order of orders(posts)) {
    const out: { x: number; y: number }[] = Array(posts.length);
    const taken: { i: number; b: Box }[] = [];
    let sum = 0;
    for (const i of order) {
      const p = posts[i];
      const slide = p.w / 2 - 8;
      // Beside a plate already standing, or just clear of a post, while its own post stays under it.
      const xs = [p.x, p.x - slide, p.x + slide, ...taken.flatMap(({ b }) => [b.x1, b.x2]), ...posts.map((q) => q.x)]
        .flatMap((x, n) => (n < 3 ? [x] : [x - GAP - p.w / 2, x + GAP + p.w / 2]))
        .filter((x) => Math.abs(x - p.x) <= slide + 0.1)
        .map((x) => Math.max(Math.min(p.x, minX + p.w / 2), Math.min(Math.max(p.x, maxX - p.w / 2), x)));
      const home = p.y - rise - p.h / 2;
      const ys = [home, ...taken.map(({ b }) => b.y1 - GAP - p.h / 2).filter((y) => y < home)];
      const others = taken.filter(({ b }) => beside(p, b.x1, b.x2));
      let spot = { x: p.x, y: home };
      let least = Infinity;
      for (const y of ys)
        for (const x of xs) {
          const c = cost(i, { x, y }, others, least);
          if (c < least) {
            least = c;
            spot = { x, y };
          }
        }
      out[i] = spot;
      taken.push({ i, b: boxAt(p, spot) });
      sum += least;
      if (sum >= bestSum) break;
    }
    // The first order wins ties, so signs keep their places while a part moves.
    if (sum < bestSum - 1) {
      bestSum = sum;
      best = out;
    }
  }
  return best;
}

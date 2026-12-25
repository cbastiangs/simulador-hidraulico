/**
 * Where the canvas's words go (docs/UX.md §2, "Labels stay with what they
 * name"): pure math in screen px, y down. A label sits by what it names,
 * whole and clear of the gauges and of other labels. One with no such place
 * is left out: the panel and the reach button keep its number.
 */

export type Box = { x1: number; y1: number; x2: number; y2: number };

/** Whether a w × h label centred at (x, y) and turned `deg` touches an upright box (separating axes). */
export function labelHits(b: Box, x: number, y: number, w: number, h: number, deg = 0): boolean {
  const cos = Math.cos((deg * Math.PI) / 180);
  const sin = Math.sin((deg * Math.PI) / 180);
  const c = Math.abs(cos);
  const s = Math.abs(sin);
  const hw = (b.x2 - b.x1) / 2;
  const hh = (b.y2 - b.y1) / 2;
  const dx = (b.x1 + b.x2) / 2 - x;
  const dy = (b.y1 + b.y2) / 2 - y;
  return (
    Math.abs(dx) < hw + (w * c + h * s) / 2 &&
    Math.abs(dy) < hh + (w * s + h * c) / 2 &&
    Math.abs(dx * cos + dy * sin) < w / 2 + hw * c + hh * s &&
    Math.abs(dy * cos - dx * sin) < h / 2 + hw * s + hh * c
  );
}

/** A point of the drawn stream, from the tip (0, 0) to its landing (reach, 0): the cubic NozzleDrawing strokes. */
export function arcPoint(t: number, reach: number, rise: number) {
  const u = 1 - t;
  return {
    x: reach * t * (1.2 * u * u + 2.4 * u * t + t * t),
    y: -rise * t * u * (1.2 * u + 0.75 * t),
  };
}

export type ReachStream = {
  key: string;
  /** The drawn width of each wording, the full one first. */
  widths: readonly number[];
  /** The nozzle's tip, and the size of the arc leaving it. */
  x: number;
  y: number;
  reach: number;
  rise: number;
  /** How far a fog opens to each side of the arc; 0 for a straight stream. */
  spread: number;
  /** The highest stream carries its label above its arc; the others inside their own arch. */
  above: boolean;
};

const ARC_STEPS = 72;
type Side = "above" | "under" | "on";
/** Half a reach label's height, and the gap it keeps from the water. */
const HALF_H = 13;
const GAP = 5;

/**
 * A place for each stream's reach label: along its own arc, inside `view`, clear
 * of `solid` (gauges, nozzles), of every other stream and of the labels placed
 * before it; off the floor names too when there is room. A shorter wording is
 * used before a label gives up. Streams with no place are missing from the result.
 */
export function placeReachLabels(streams: readonly ReachStream[], view: Box, solid: readonly Box[], floorNames: readonly Box[]) {
  const arcs = streams.map((s) =>
    Array.from({ length: ARC_STEPS + 1 }, (_, i) => {
      const p = arcPoint(i / ARC_STEPS, s.reach, s.rise);
      return { x: s.x + p.x, y: s.y + p.y };
    }),
  );
  const placed = new Map<string, { x: number; y: number; wording: number }>();
  const taken = [...solid];
  streams.forEach((s, own) => {
    /** The label's height at x: over the arc's highest point along its width, under its lowest, or on the water. */
    const heightAt = (x: number, half: number, side: Side) => {
      const near = arcs[own].filter((p) => Math.abs(p.x - x) <= half);
      if (!near.length) near.push({ x, y: s.y + arcPoint(0.64, s.reach, s.rise).y });
      if (side === "on") return near.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)).y;
      const ys = near.map((p) => p.y);
      return side === "above" ? Math.min(...ys) - s.spread - HALF_H - GAP : Math.max(...ys) + s.spread + HALF_H + GAP;
    };
    const free = (x: number, y: number, half: number, avoid: readonly Box[]) =>
      y - HALF_H >= view.y1 &&
      y + HALF_H <= view.y2 &&
      !avoid.some((b) => labelHits(b, x, y, 2 * half, 2 * HALF_H)) &&
      !arcs.some((arc, i) => i !== own && arc.some((p) => Math.abs(p.x - x) < half + 3 && Math.abs(p.y - y) < HALF_H + 3));
    const find = (sides: readonly Side[], wording: number, avoid: readonly Box[]) => {
      const half = s.widths[wording] / 2;
      const first = Math.max(view.x1 + half, s.x + half + 8);
      const last = Math.min(view.x2 - half, s.x + Math.max(s.reach, half + 18));
      if (first > last) return null;
      for (const side of sides) {
        const ideal = Math.min(last, Math.max(first, s.x + arcPoint(side === "under" ? 0.5 : 0.64, s.reach, s.rise).x));
        for (let d = 0; d <= last - first; d += 3) {
          for (const x of d ? [ideal - d, ideal + d] : [ideal]) {
            if (x < first || x > last) continue;
            const y = heightAt(x, half, side);
            // Under the arc means inside the arch, not below the nozzle.
            if ((side !== "under" || y + HALF_H <= s.y - 2) && free(x, y, half, avoid)) return { x, y, wording };
          }
        }
      }
      return null;
    };
    let spot: ReturnType<typeof find> = null;
    for (const avoid of [[...taken, ...floorNames], taken]) {
      for (let wording = 0; !spot && wording < s.widths.length; wording++) spot = find(s.above ? ["above", "under"] : ["under", "above"], wording, avoid);
      // Last resort, on its own water: the shortest wording, to hide the least of it.
      spot ??= find(["on"], s.widths.length - 1, avoid);
    }
    if (!spot) return;
    placed.set(s.key, spot);
    const half = s.widths[spot.wording] / 2;
    taken.push({ x1: spot.x - half - 4, x2: spot.x + half + 4, y1: spot.y - HALF_H - 3, y2: spot.y + HALF_H + 3 });
  });
  return placed;
}

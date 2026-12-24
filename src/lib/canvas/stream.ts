/**
 * The drawn stream (docs/MODEL.md §3.14): the illustrative arc back to nozzle
 * height, then its fall to the ground. Metres from the nozzle's tip, y down.
 * Drawing only: the landing point is never shown as a distance or called reach.
 */

import { DEFAULT_AIM_DEG, type ScenarioNozzle } from "$hydraulics/scenario.ts";
import { arcPoint } from "./labels.ts";

export type StreamPoint = { x: number; y: number };
export type DrawnStream = {
  points: StreamPoint[];
  /** The arc back to nozzle height: its span and its vertical control scale. */
  spanM: number;
  riseM: number;
  /** Where it meets the ground, from the tip; null when it never falls below the nozzle. */
  landM: number | null;
};

const REFERENCE = (DEFAULT_AIM_DEG * Math.PI) / 180;
const ARC_STEPS = 48;
const FALL_STEPS = 16;

/** `levelSpanM` is the span at the default aim (`StreamReach.levelSpanM`); `heightM` is the tip's height over the ground. */
export function drawnStream(levelSpanM: number, aimDeg: number, heightM: number): DrawnStream {
  const vertical = aimDeg === 90;
  const aim = (aimDeg * Math.PI) / 180;
  const size = (levelSpanM * Math.sin(aim)) / (Math.sin(REFERENCE) * Math.cos(REFERENCE));
  const spanM = vertical ? 0 : size * Math.cos(aim);
  const riseM = size * Math.sin(aim);
  const points = riseM > 0 ? Array.from({ length: ARC_STEPS + 1 }, (_, i) => arcPoint(i / ARC_STEPS, spanM, riseM)) : [{ x: 0, y: 0 }];
  if (!(heightM > 0) || !(levelSpanM > 0)) return { points, spanM, riseM, landM: null };
  if (vertical) return { points: [...points, { x: 0, y: heightM }], spanM, riseM, landM: 0 };
  // drop(d) = 1.25·tan θ·d + k·d²: the arc's own slope and bend where it ends.
  const slope = 1.25 * Math.tan(aim);
  const bend = (35 * Math.sin(2 * REFERENCE)) / (24 * levelSpanM * Math.cos(aim) ** 2);
  const fallM = (-slope + Math.sqrt(slope ** 2 + 4 * bend * heightM)) / (2 * bend);
  for (let i = 1; i <= FALL_STEPS; i++) {
    const d = (fallM * i) / FALL_STEPS;
    points.push({ x: spanM + d, y: slope * d + bend * d * d });
  }
  return { points, spanM, riseM, landM: spanM + fallM };
}

/**
 * How poor the stream looks, 0 to 1 (MODEL.md §3.14, illustrative): sound down
 * to 95 % of the nozzle's rated pressure, where the warning starts, and fully
 * broken at 40 %. An open end has no rating.
 */
export function streamWeakness(nozzle: Pick<ScenarioNozzle, "design" | "ratedPressurePsi">, psi: number) {
  if (nozzle.design === "open-end" || !(psi > 0)) return 0;
  return Math.min(1, Math.max(0, (0.95 - psi / nozzle.ratedPressurePsi) / 0.55));
}

/** Dashes for a weak stream's core: whole near the tip, then shorter pieces further apart. Null when it is sound. */
export function brokenCore(points: readonly StreamPoint[], weakness: number, unit: number) {
  if (weakness < 0.01) return null;
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  const whole = length * (1 - 0.8 * weakness);
  const dashes = [whole];
  for (let gone = whole; gone < length && dashes.length < 200; ) {
    const along = (gone - whole) / (length - whole);
    const gap = unit * (0.7 + 1.5 * along * weakness);
    const piece = unit * (0.15 + 1.9 * (1 - along));
    dashes.push(gap, piece);
    gone += gap + piece;
  }
  // The last gap runs past the end, so the pattern never starts again.
  return [...dashes, length].map((n) => n.toFixed(2)).join(" ");
}

const at = (n: number) => n.toFixed(2);
export const polyline = (points: readonly StreamPoint[]) => `M${points.map((p) => `${at(p.x)} ${at(p.y)}`).join("L")}`;

/** The spray around the stream: a band `start` wide at the tip that widens by `growth` per metre travelled, run on past the last point so the ground can cut it level. */
export function sprayOutline(points: readonly StreamPoint[], start: number, growth: number) {
  if (points.length < 3) return "";
  const end = points[points.length - 1];
  const before = points[points.length - 3];
  const run = [...points, ...[1, 2, 3, 4, 5].map((i) => ({ x: end.x + (end.x - before.x) * i, y: end.y + (end.y - before.y) * i }))];
  const over: StreamPoint[] = [];
  const under: StreamPoint[] = [];
  let travelled = 0;
  run.forEach((p, i) => {
    const next = run[Math.min(i + 1, run.length - 1)];
    const previous = run[Math.max(i - 1, 0)];
    const dx = next.x - previous.x;
    const dy = next.y - previous.y;
    const m = Math.hypot(dx, dy) || 1;
    if (i) travelled += Math.hypot(p.x - previous.x, p.y - previous.y);
    const w = start + growth * travelled;
    over.push({ x: p.x + (dy / m) * w, y: p.y - (dx / m) * w });
    under.unshift({ x: p.x - (dy / m) * w, y: p.y + (dx / m) * w });
  });
  return `${polyline([...over, ...under])}Z`;
}

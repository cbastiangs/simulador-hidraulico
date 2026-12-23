/**
 * The canvas drawing model (docs/UX.md §2, §10.8): pure layout math between
 * the solved line and the SVG. The component measures, draws and binds
 * events; these functions map runs, heights, zoom and camera to pixels,
 * bounds and overlay boxes.
 */

import { DEFAULT_AIM_DEG, type Joint, type LineData, type ScenarioSection } from "$hydraulics/scenario.ts";
import { smoothBoreFlowGpm } from "$hydraulics/nozzle.ts";
import { streamReach } from "$hydraulics/reach.ts";
import type { SeriesResult } from "$hydraulics/series.ts";
import { hoseVelocityMps } from "$hydraulics/velocity.ts";
import {
  PX_PER_M,
  drawnHose,
  fitBounds,
  growBounds,
  jointAngle,
  streamBounds,
  type Bounds,
  type PathAttachment,
  type WorldHose,
  type WorldLayout,
} from "$lib/geometry/world.ts";
import type { LineView } from "../../model/line.ts";
import { HANDS } from "./street-equipment.ts";
import { drawnStream } from "./stream.ts";

/**
 * The world makes room for each stream at its nozzle's rating, not its
 * solved flow, so working the pump doesn't refit the view (UX.md §10.10).
 */
export function ratedStream(line: LineData) {
  const n = line.nozzle;
  const design = n.design;
  if (design === "open-end") return streamReach(n, 250, 50);
  const gpm = design === "smooth-bore" ? smoothBoreFlowGpm(n.tipIn!, n.ratedPressurePsi) : n.ratedFlowGpm;
  return streamReach({ ...n, pattern: 0 }, gpm, n.ratedPressurePsi);
}

/**
 * The bounds of the edited line and every other line of a branched lay: the
 * hoses first, then each stream at its rating. The edited line is first, so
 * the shared feed lands on the same pixels.
 */
export function layBounds(line: LineData, others: readonly LineData[], floorM: number): { hoseBounds: Bounds; fitted: Bounds } {
  let hoseBounds = fitBounds(line.sections, floorM);
  for (const other of others) hoseBounds = growBounds(hoseBounds, other.sections, floorM);
  // At the default aim whatever the nozzle's: turning it must not move the view (UX.md §5).
  const stream = (l: LineData) => {
    const drawn = drawnStream(ratedStream(l).levelSpanM, DEFAULT_AIM_DEG, (l.sections.at(-1)?.endElevationM ?? 0) + HANDS.y);
    return { landM: drawn.landM ?? drawn.spanM, riseM: drawn.riseM };
  };
  let fitted = streamBounds(hoseBounds, line.sections, stream(line));
  for (const other of others) fitted = streamBounds(fitted, other.sections, stream(other));
  return { hoseBounds, fitted };
}

/**
 * The layout's node pressures: the source from the path reading, each hose's
 * outlet from its reading by element id, with the path node as the fallback.
 */
export function layoutPressures(
  line: LineData,
  result: SeriesResult,
  hoses: ReadonlyMap<string, { outletPressurePsi: number | null }>,
): (number | null)[] {
  return [
    result.nodes[0]?.pressurePsi ?? null,
    ...line.sections.map((s, i) => {
      const hose = s.id ? hoses.get(s.id) : undefined;
      return hose ? hose.outletPressurePsi : result.nodes[i + 1]?.pressurePsi ?? null;
    }),
  ];
}

export type RulerTick = { value: number; x: number; label: string; minor?: boolean };

export type RulerParams = {
  /** The drawn layout: world px ↔ station metres. */
  layout: Pick<WorldLayout, "distanceAt" | "xAt">;
  camX: number;
  viewWidth: number;
  zoom: number;
  /** Station metres → the ruler's display unit (feet). */
  toDisplay: (meters: number) => number;
  /** The ruler's display unit → station metres. */
  fromDisplay: (value: number) => number;
};

/**
 * The display-only ruler's ticks. The geometry stays in metres, including in
 * feet mode; picks a 1/2/5 step wide enough to keep labels apart. Each major
 * tick carries its label; the minors between them (a fifth of the step) are
 * unlabelled and only land where they stay clear of the ruler's ends.
 */
export function rulerTicks(p: RulerParams): RulerTick[] {
  const perUnit = PX_PER_M * p.zoom * p.fromDisplay(1);
  const wanted = Math.min(72, Math.max(40, (p.viewWidth - 116) / 3)) / perUnit;
  const power = 10 ** Math.floor(Math.log10(wanted));
  const step = ([1, 2, 5, 10].find((n) => n * power >= wanted) ?? 10) * power;
  const left = Math.max(0, p.toDisplay(p.layout.distanceAt(p.camX / p.zoom)));
  const right = p.toDisplay(p.layout.distanceAt((p.camX + p.viewWidth) / p.zoom));
  const ticks: RulerTick[] = [];
  for (let value = Math.ceil(left / step) * step; value <= right && ticks.length < 100; value += step) {
    const x = p.layout.xAt(p.fromDisplay(value)) * p.zoom - p.camX;
    if (x >= 18 && x <= p.viewWidth - 18) ticks.push({ value, x, label: value.toFixed(Math.max(0, -Math.floor(Math.log10(step)))) });
  }
  const minor = step / 5;
  const at = (v: number) => p.layout.xAt(p.fromDisplay(v)) * p.zoom - p.camX;
  for (let v = Math.ceil(left / minor) * minor; v <= right; v += minor) {
    if (Math.abs(v / step - Math.round(v / step)) < 1e-9) continue;
    const x = at(v);
    if (x >= 14 && x <= p.viewWidth - 14) ticks.push({ value: Math.round(v * 1000) / 1000, x, label: "", minor: true });
  }
  return ticks;
}

export type OverlayParams = {
  /** Visible canvas size, px. */
  viewWidth: number;
  viewHeight: number;
  /** Camera offset, px. */
  camX: number;
  camY: number;
  zoom: number;
  /** The truck's box, world px. */
  truck: { x1: number; x2: number; y1: number; y2: number };
  /** The edited line's layout first, then the other lines'. */
  layouts: readonly WorldLayout[];
  /** Hose captions in world px. */
  hoseLabels: readonly { x: number; y: number; text: string }[];
  labelWidth: (text: string) => number;
  /** The signs on the visible canvas, screen px. */
  signs: readonly { x1: number; x2: number; y1: number; y2: number }[];
};

export type OverlayPosition = { left: number; top: number; maxWidth: number };

/**
 * A floating overlay's place: clamped to the visible canvas in screen space,
 * then mapped back into stage coordinates (§10.8, UX-05). The old
 * translate(-50%) let a bar clip past x = 0. Tries above/below and free rows,
 * choosing the least overlap with hoses, couplings, labels and gauges.
 */
export function overlayPosition(
  p: OverlayParams,
  sx: number,
  sy: number,
  w: number,
  h: number,
  prefer: "above" | "below",
): OverlayPosition {
  const margin = 8;
  const maxW = Math.max(120, p.viewWidth - margin * 2);
  const bw = Math.min(w || maxW, maxW);
  const bh = h || 120;
  type Box = { left: number; top: number; right: number; bottom: number };
  const box = (x: number, y: number, left: number, above: number, right: number, below: number): Box => ({
    left: x * p.zoom - p.camX - left, right: x * p.zoom - p.camX + right,
    top: y * p.zoom - p.camY - above, bottom: y * p.zoom - p.camY + below,
  });
  const anchors: Box[] = [
    ...p.layouts.flatMap((lay) => [
      ...lay.nodes.map((n, i) => box(n.x, n.y, 30, 30, i === lay.nodes.length - 1 ? 130 : 30, 45)),
    ]),
    { ...box(p.truck.x1, p.truck.y1, 0, 0, 0, 0), right: p.truck.x2 * p.zoom - p.camX, bottom: p.truck.y2 * p.zoom - p.camY },
    ...p.hoseLabels.map((l) => box(l.x, l.y, p.labelWidth(l.text) / 2, 12, p.labelWidth(l.text) / 2, 12)),
    ...p.signs.map((g): Box => ({ left: g.x1, right: g.x2, top: g.y1, bottom: g.y2 })),
  ];
  const obstacles = [...anchors, ...p.layouts.flatMap((lay) =>
    lay.hoses.flatMap((hose) => hose.geom.points.map((point) => box(point.x, point.y, 10, 10, 10, 10))))];
  const clampX = (x: number) => Math.max(margin, Math.min(p.viewWidth - bw - margin, x));
  const clampY = (y: number) => Math.max(margin, Math.min(p.viewHeight - bh - margin, y));
  const idealY = prefer === "above" ? sy - bh - margin : sy + margin;
  const xs = [sx - bw / 2, margin, p.viewWidth - bw - margin];
  const ys = [idealY, sy - bh - margin, margin, ...anchors.flatMap((o) => [o.top - bh - margin, o.bottom + margin])];
  const overlap = (left: number, top: number) => obstacles.reduce((sum, o) => sum +
    Math.max(0, Math.min(left + bw, o.right) - Math.max(left, o.left)) *
    Math.max(0, Math.min(top + bh, o.bottom) - Math.max(top, o.top)), 0);
  const candidates = xs.flatMap((x) => ys.map((y) => {
    const left = clampX(x), top = clampY(y);
    return { left, top, overlap: overlap(left, top), distance: Math.hypot(left + bw / 2 - sx, top - idealY) };
  }));
  candidates.sort((a, b) => a.overlap - b.overlap || a.distance - b.distance);
  const best = candidates[0];
  return { left: best.left + p.camX, top: best.top + p.camY, maxWidth: maxW };
}

/** Gallons per water particle (MODEL.md §3.7): one per this many gallons. */
export const GALLONS_PER_PARTICLE = 1.25;

/**
 * Water particles (MODEL.md §3.7): one per GALLONS_PER_PARTICLE, moving at
 * the real mean velocity v = Q/A. Their spacing, gallons / A, doesn't depend
 * on Q: a narrow hose shows faster, sparser particles for the same flow.
 */
export function particles(diameterIn: number, flowGpm: number) {
  const seconds = (60 * GALLONS_PER_PARTICLE) / flowGpm;
  return { gapPx: hoseVelocityMps(flowGpm, diameterIn) * seconds * PX_PER_M, seconds };
}

/**
 * A flattened path retains its junction metadata. Use the owning segment,
 * not the selected leaf, so switching leaves keeps the feed's clock.
 */
export function streamKey(line: LineView, index: number) {
  const upstream = line.junctions.filter((j) => j.joint <= index).at(-1);
  return JSON.stringify(upstream?.outlets.find((o) => o.active)?.path ?? []);
}

/** A hose's own flow: on a branched lay the feed carries every open line's water. */
export function sectionFlow(result: Pick<SeriesResult, "flowGpm">, id: string, hoses: ReadonlyMap<string, { flowGpm: number }>) {
  return hoses.get(id)?.flowGpm ?? result.flowGpm;
}

export type JointPart =
  | { kind: "adapter"; x: number; len: number; l: number; r: number; auto: boolean; upIn: number; downIn: number }
  | { kind: "coupling" }
  | { kind: "valve"; x: number }
  | { kind: "missing"; upIn: number; downIn: number };
export type JointDrawing = { x: number; y: number; angle: number; beforeX: number; afterX: number; axialScale: number; parts: JointPart[] };
export type HoseDrawing = {
  index: number;
  d: string;
  lengthPx: number;
  width: number;
  gapPx: number;
  seconds: number;
  offsetPx: number;
};
export type Drawing = { joints: JointDrawing[]; hoses: HoseDrawing[] };

export type DrawingParams = {
  layout: WorldLayout;
  sections: readonly ScenarioSection[];
  /** The line's joints, with a wye's own drawn joints already cleared. */
  joints: readonly Joint[];
  /** A wye on the drawn path is drawn by itself, not as an adapter. */
  isWye: (index: number) => boolean;
  last: number;
  zoom: number;
  k: number;
  /** The wye's drawn size, as a share of its full screen size. */
  wyeScale: number;
  hoseWidth: (thicknessPx: number, diameterIn: number) => number;
  view: LineView;
  result: SeriesResult;
  hoses: ReadonlyMap<string, { flowGpm: number }>;
};

/**
 * One cached list of joint drawings and hose contours (UX.md §10.8). A
 * joint's rigid parts are laid out along a single axis; internal joints use
 * the bisector (`jointAngle`), the pump and nozzle keep a horizontal port.
 * Every hose is drawn once from the exact faces they meet, and that same path
 * drives the hose, its particles, its selection outline and its hit target.
 */
export function buildDrawing(p: DrawingParams): Drawing {
  /** Half the drawn thickness, in the joint's local (screen) units. */
  const halfWidth = (h: number) => {
    const hose = p.layout.hoses[h];
    return hose ? p.hoseWidth(hose.thicknessPx, p.sections[h].diameterIn) / 2 / p.k : 3;
  };

  /** A face at `offset` along a joint's axis (local units → world px via k·axialScale), with the axis as its tangent. */
  function attachment(j: JointDrawing, offset: number): PathAttachment {
    const rad = (j.angle * Math.PI) / 180;
    const w = offset * j.axialScale * p.k;
    return { point: { x: j.x + w * Math.cos(rad), y: j.y + w * Math.sin(rad) }, angle: j.angle };
  }

  /**
   * The rigid fitting at joint i: one axis, a before/after envelope along it,
   * and the parts that fill it. Adapter cones and rings keep their radius cues;
   * the body compresses along the axis when the neighbouring spans are very
   * short so envelopes never cross a neighbouring joint.
   */
  function buildJoint(i: number): JointDrawing {
    const n = p.layout.nodes[i];
    const j = p.joints[i];
    const angle = i === 0 || i === p.last ? 0 : jointAngle(p.layout.hoses, i);
    const parts: JointPart[] = [];
    let beforeX = 0;
    let afterX = 0;
    if (p.isWye(i)) {
      // The wye's side view: inlet swivel to outlet couplings (WyeDrawing).
      beforeX = -19 * p.wyeScale;
      afterX = 24 * p.wyeScale;
    } else if (j.auto || j.placed.includes("adapter")) {
      const ratio = (j.upIn ?? 1) / (j.downIn || 1);
      const l = i > 0 ? halfWidth(i - 1) : halfWidth(i) * ratio;
      const r = i < p.last ? halfWidth(i) : l / ratio;
      // Long enough for the taper to read as a cone (screen px); radii never shrink.
      const len = Math.max(12, 2 * (l + r));
      // Pump adapter starts at the outlet; nozzle adapter ends at x = −2 so its right ring reaches x = 0.
      const x = i === 0 ? 0 : i === p.last ? -len - 2 : -len / 2;
      parts.push({ kind: "adapter", x, len, l, r, auto: j.auto, upIn: j.upIn ?? 0, downIn: j.downIn ?? 0 });
      beforeX = x - 2;
      afterX = x + len + 2;
    } else if (i > 0 && i < p.last) {
      // A plain coupling joins the two hoses: 7 screen px wide, faces at ±3.5.
      parts.push({ kind: "coupling" });
      beforeX = -3.5;
      afterX = 3.5;
    }
    if (j.placed.includes("valve")) {
      // Inline: downstream of the adapter/coupling, or upstream at the nozzle; never over the cone.
      const vx = i === p.last ? beforeX - 6 : afterX + 6;
      parts.push({ kind: "valve", x: vx });
      if (i === p.last) beforeX = vx - 6;
      else afterX = vx + 6;
    }
    if (j.missing) parts.push({ kind: "missing", upIn: j.upIn ?? 0, downIn: j.downIn ?? 0 });

    // Compress the whole body along its axis so the full envelope (coupling,
    // valve, rings and all) stays within ~0.35 of each adjacent screen span.
    // Radii keep their size; the axial scale is applied to the whole group.
    const chordPrev = i > 0 ? Math.hypot(n.x - p.layout.nodes[i - 1].x, n.y - p.layout.nodes[i - 1].y) : Infinity;
    const chordNext = i < p.last ? Math.hypot(p.layout.nodes[i + 1].x - n.x, p.layout.nodes[i + 1].y - n.y) : Infinity;
    const capBefore = Number.isFinite(chordPrev) ? Math.max(0.5, 0.35 * chordPrev * p.zoom) : Infinity;
    const capAfter = Number.isFinite(chordNext) ? Math.max(0.5, 0.35 * chordNext * p.zoom) : Infinity;
    let axialScale = 1;
    if (beforeX < 0) axialScale = Math.min(axialScale, capBefore / -beforeX);
    if (afterX > 0) axialScale = Math.min(axialScale, capAfter / afterX);
    // Finite, never zero: a degenerate span still draws a hairline, not NaN.
    axialScale = Math.max(0.02, Math.min(1, axialScale));
    return { x: n.x, y: n.y, angle, beforeX, afterX, axialScale, parts };
  }

  const jn = p.layout.nodes.map((_, i) => buildJoint(i));
  // Particle phase in dimensionless cycles, so it stays continuous across a
  // diameter (and therefore spacing) change: offset = gap · frac(cycles).
  let cycles = 0;
  let previousStream = "";
  const hoses = p.layout.hoses.map((h, idx) => {
    const stream = streamKey(p.view, h.index);
    if (stream !== previousStream) cycles = 0;
    previousStream = stream;
    const s = p.sections[h.index];
    const width = p.hoseWidth(h.thicknessPx, s.diameterIn);
    const start = attachment(jn[idx], jn[idx].afterX);
    const end = attachment(jn[idx + 1], jn[idx + 1].beforeX);
    const startTrim = Math.hypot(h.geom.a.x - start.point.x, h.geom.a.y - start.point.y);
    const endTrim = Math.hypot(h.geom.b.x - end.point.x, h.geom.b.y - end.point.y);
    const { d, lengthPx } = drawnHose(h.geom, startTrim, endTrim, start, end);
    const q = sectionFlow(p.result, s.id ?? "", p.hoses);
    const particle = q > 0 ? particles(s.diameterIn, q) : { gapPx: 0, seconds: 0 };
    // Phase on the shared stream: whole particle cycles already travelled, so
    // inserted paths read as one continuous stream even across a size change.
    const offsetPx = particle.gapPx > 0 ? particle.gapPx * (((cycles % 1) + 1) % 1) : 0;
    if (particle.gapPx > 0) cycles += lengthPx / particle.gapPx;
    return { index: idx, d, lengthPx, width, gapPx: particle.gapPx, seconds: particle.seconds, offsetPx };
  });
  return { joints: jn, hoses };
}

export type BranchHoseDrawing = {
  h: WorldHose;
  sec: ScenarioSection;
  d: string;
  p: { gapPx: number; seconds: number } | null;
  offsetPx: number;
};

export type BranchDrawingParams = {
  layout: WorldLayout;
  view: LineView;
  result: SeriesResult;
  from: number;
  k: number;
  hoses: ReadonlyMap<string, { flowGpm: number }>;
};

/** Continuous spacing along each visible branch, just as on the edited path. */
export function branchHoseLayout(p: BranchDrawingParams): BranchHoseDrawing[] {
  let cycles = 0;
  let previousStream = "";
  return p.layout.hoses.filter((h) => h.index >= p.from).map((h) => {
    const stream = streamKey(p.view, h.index);
    if (stream !== previousStream) cycles = 0;
    previousStream = stream;
    const sec = p.view.line.sections[h.index];
    const { d, lengthPx } = drawnHose(h.geom, h.index === p.from && p.from > 0 ? 24 * p.k : 0);
    const q = sectionFlow(p.result, sec.id ?? "", p.hoses);
    const particle = q > 0 ? particles(sec.diameterIn, q) : null;
    const offsetPx = particle ? particle.gapPx * (((cycles % 1) + 1) % 1) : 0;
    if (particle) cycles += lengthPx / particle.gapPx;
    return { h, sec, d, p: particle, offsetPx };
  });
}

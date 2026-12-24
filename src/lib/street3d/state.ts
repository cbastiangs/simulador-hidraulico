import { joints, type ScenarioNozzle } from "$hydraulics/scenario.ts";
import type { SeriesResult } from "$hydraulics/series.ts";
import type { readingsById } from "$hydraulics/solve.ts";
import { jetFrom } from "$lib/canvas/jet.ts";
import { particles, sectionFlow } from "$lib/canvas/layout.ts";
import { direction, pathLength, type Vec3 } from "$lib/geometry/hose3d.ts";
import type { Lay3d } from "$lib/geometry/lay3d.ts";
import { levelAt, streamIn } from "$lib/geometry/stream3d.ts";
import { PX_PER_M } from "$lib/geometry/world.ts";
import { pathKey } from "../../model/document.ts";
import type { LineView } from "../../model/line.ts";
import type { Flow } from "./parts.ts";
import type { JointGear } from "./scene.ts";
import type { Jet, Spill } from "./water.ts";

/**
 * The solved lay as the 3D scene takes it (docs/UX.md §11). Nothing is worked
 * out here that the side view does not: the same flows, drops and streams, by
 * the same functions, on the paths of lay3d.ts.
 */

/** One pump-to-nozzle line of the lay, the edited one or another. */
export type LineIn = { key: string; path: string[]; name: string; view: LineView; result: SeriesResult; edited: boolean };
type Readings = ReturnType<typeof readingsById>;

/** The nozzle's flow by id; the path reading only stands in when the tree has no entry. */
export const nozzleFlow = (line: LineIn, readings: Readings) => readings.nozzles.get(line.view.nozzleId)?.flowGpm ?? line.result.flowGpm;

/** Water in every hose that carries any. */
export function waterIn(lines: readonly LineIn[], readings: Readings, lay: Lay3d) {
  const out = new Map<string, Flow>();
  const lengths = new Map(lay.hoses.map((h) => [h.id, pathLength(h.path)]));
  for (const { view, result } of lines) {
    let cycles = 0;
    for (const s of view.line.sections) {
      const q = sectionFlow(result, s.id!, readings.hoses);
      if (!(q > 0)) continue;
      const { gapPx, seconds } = particles(s.diameterIn, q);
      const gapM = gapPx / PX_PER_M;
      const owner = view.segments.find((seg) => seg.sectionIds.includes(s.id!));
      out.set(s.id!, { gapM, seconds, stream: pathKey(owner?.path ?? []), cycles: cycles % 1 });
      cycles += (lengths.get(s.id!) ?? s.lengthM) / gapM;
    }
  }
  return out;
}

/** From the crew's hands to the water: about a nozzle's length, and just off the ground for an open end. */
const TIP_M = 0.3;
const OPEN_END_M = 0.06;

export type JetIn = Jet & { reach: ReturnType<typeof jetFrom>; nozzle: ScenarioNozzle; line: LineIn };

/** Every stream that is worth drawing, by its nozzle's id. */
export function jetsOf(lines: readonly LineIn[], readings: Readings, lay: Lay3d) {
  const out = new Map<string, JetIn>();
  for (const n of lay.nozzles) {
    const line = lines.find((l) => l.view.nozzleId === n.id);
    if (!line) continue;
    const reading = readings.nozzles.get(n.id);
    const reach = jetFrom(n.nozzle, reading ? reading.flowGpm : line.result.flowGpm, (reading ? reading.pressurePsi : line.result.nozzlePressurePsi) ?? 0);
    const lies = n.nozzle.design === "open-end";
    const from = lies ? { ...n.at, y: n.at.y + OPEN_END_M } : n.hands;
    const d = direction(n.headingDeg, n.aimDeg);
    const by = lies ? 0.05 : TIP_M;
    const stream = streamIn({ x: from.x + d.x * by, y: from.y + d.y * by, z: from.z + d.z * by }, n.headingDeg, n.aimDeg, reach.levelSpanM, lay.pads);
    if (!stream) continue;
    out.set(n.id, {
      stream, reach, nozzle: n.nozzle, line,
      weakness: reach.weakness,
      pattern: lies || n.nozzle.design === "smooth-bore" ? 0 : n.nozzle.pattern,
      flow: { gapM: reach.gapM, seconds: reach.seconds, stream: `${pathKey(n.line)}|jet`, cycles: 0 },
    });
  }
  return out;
}

/** Open outlets with nothing on them: water falls out of them. `flows` is keyed by outlet path. */
export function spillsOf(lay: Lay3d, flows: Record<string, number | null>): Spill[] {
  const out: Spill[] = [];
  const add = (id: string, path: readonly string[], from: Vec3, headingDeg: number, levelM: number) => {
    const gpm = flows[pathKey(path)] ?? 0;
    if (gpm > 0) out.push({ id, from, headingDeg, levelM, flow: { gapM: 0.7, seconds: 75 / gpm / 3, stream: `${pathKey(path)}|spill`, cycles: 0 } });
  };
  for (const p of lay.ports) if (p.empty && p.open) add(`port ${pathKey(p.path)}`, p.path, p.at, 0, 0);
  for (const w of lay.wyes)
    for (const o of w.outlets) if (o.empty && o.open) add(o.id, o.path, { ...w.at, y: w.at.y + 0.12 }, o.headingDeg, levelAt(lay.pads, w.at));
  return out;
}

/** Reducers, valves and couplings that do not fit, by the id of the hose before them. A wye is its own joint. */
export function gearOf(lines: readonly LineIn[]) {
  const out = new Map<string, JointGear>();
  for (const { view } of lines)
    for (const j of joints(view.line)) {
      const id = j.index ? view.line.sections[j.index - 1]?.id : undefined;
      if (!id || out.has(id) || view.junctions.some((w) => !w.pump && w.joint === j.index)) continue;
      const adapts = j.mismatch && (j.auto || j.placed.includes("adapter")) && j.upIn !== undefined && j.downIn !== undefined;
      if (!adapts && !j.missing && !j.placed.length) continue;
      out.set(id, { placed: j.placed, missing: j.missing, adapter: adapts ? { upIn: j.upIn!, downIn: j.downIn!, auto: j.auto } : null });
    }
  return out;
}

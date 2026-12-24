import { HANDS, TRUCK_BACK_M, TRUCK_HEIGHT_M, TRUCK_LENGTH_M } from "$lib/canvas/street-equipment.ts";
import type { Vec3 } from "$lib/geometry/hose3d.ts";
import type { Lay3d } from "$lib/geometry/lay3d.ts";
import { offLine, type ScreenPoint } from "$lib/geometry/orbit.ts";
import type { Selection } from "../../model/selection.ts";
import type { LineIn } from "./state.ts";

/**
 * What a finger or a pointer is on in the 3D street, and where the marks of
 * the lay are (docs/UX.md §11). Worked out on the projected lay, not on the
 * picture, so a hose 5 px wide still has a 44 px target.
 */

/** A stop of the lay: the pump's outlet, a coupling, a wye or a nozzle. `index` counts along its line. */
export type Mark = { key: string; line: LineIn; index: number; at: Vec3; end: boolean; wye: boolean; selection: Selection };
export type Hit = { line: LineIn; selection: Selection; /** The stop itself, when it is on one. */ mark?: Mark };
export type Project = (p: Vec3) => ScreenPoint;

/** Every stop once: the edited line's own, then the other lines' past the wye where they leave it. */
export function marksOf(lines: readonly (LineIn & { from: number })[], lay: Lay3d): Mark[] {
  const places = new Map(lay.couplings.map((c) => [c.id, c.at]));
  const seen = new Set<string>();
  return lines.flatMap((line) => {
    const { sections, nozzle } = line.view.line;
    const port = lay.ports.find((p) => !p.path.length || p.path[0] === line.path[0]);
    const marks: Mark[] = line.edited && port && sections.length
      ? [{ key: "pump", line, index: 0, at: port.at, end: false, wye: false, selection: { kind: "pump" } }]
      : [];
    sections.forEach((s, i) => {
      const at = places.get(s.id!);
      if (!at || i + 1 <= (line.edited ? 0 : line.from) || seen.has(s.id!)) return;
      seen.add(s.id!);
      const end = i === sections.length - 1;
      marks.push({
        key: s.id!, line, index: i + 1, at, end, wye: line.view.junctions.some((j) => !j.pump && j.joint === i + 1),
        selection: end && nozzle.id ? { kind: "nozzle", id: nozzle.id } : { kind: "joint", id: s.id! },
      });
    });
    return marks;
  });
}

/** Where a mark is drawn: on its coupling, except a nozzle's, which sits a little back along its hose so that it never covers the crew. */
export function markSpot(mark: Mark, lay: Lay3d, project: Project, leastPx: number): ScreenPoint {
  if (!mark.end) return project({ ...mark.at, y: mark.at.y + 0.04 });
  const path = lay.hoses.find((h) => h.id === mark.key)?.path ?? [];
  const points = path.map(project);
  // A crew's width at any distance.
  const [foot, head] = [project(mark.at), project({ ...mark.at, y: mark.at.y + 1.8 })];
  let left = Math.max(leastPx, 0.75 * Math.abs(foot.y - head.y));
  for (let i = points.length - 1; i > points.length / 2; i--) {
    const [p, q] = [points[i], points[i - 1]];
    const step = Math.hypot(p.x - q.x, p.y - q.y);
    if (step >= left) {
      const t = left / step;
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, depthM: p.depthM + (q.depthM - p.depthM) * t };
    }
    left -= step;
  }
  return points[Math.floor(points.length / 2)] ?? project(mark.at);
}

export type Box = { x1: number; x2: number; y1: number; y2: number };
const around = (points: readonly ScreenPoint[], by = 0): Box => ({
  x1: Math.min(...points.map((p) => p.x)) - by, x2: Math.max(...points.map((p) => p.x)) + by,
  y1: Math.min(...points.map((p) => p.y)) - by, y2: Math.max(...points.map((p) => p.y)) + by,
});

/** The truck's corners, and where a firefighter with their nozzle stands. */
export const TRUCK_CORNERS: readonly Vec3[] = [-TRUCK_BACK_M - TRUCK_LENGTH_M, -TRUCK_BACK_M].flatMap((x) => [0, TRUCK_HEIGHT_M].flatMap((y) => [-1.25, 1.25].map((z) => ({ x, y, z }))));
export const truckBox = (project: Project) => around(TRUCK_CORNERS.map(project));
export const crewBox = (at: Vec3, project: Project) => {
  const [foot, head] = [project(at), project({ ...at, y: at.y + 1.95 })];
  return around([foot, head], Math.max(4, 0.22 * Math.abs(foot.y - head.y)));
};

const within = (b: Box, x: number, y: number) => x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2;

/** The part under a point: the nearest stop in reach, then a crew, then a hose, then the truck. */
export function partAt(x: number, y: number, reachPx: number, marks: readonly { mark: Mark; spot: ScreenPoint }[], lines: readonly LineIn[], lay: Lay3d, project: Project): Hit | null {
  const near = marks
    .map(({ mark, spot }) => ({ mark, px: spot.depthM > 0.5 ? Math.hypot(spot.x - x, spot.y - y) : Infinity }))
    .filter((m) => m.px <= reachPx * 0.8)
    .sort((a, b) => a.px - b.px)[0];
  if (near) return { line: near.mark.line, selection: near.mark.selection, mark: near.mark };
  for (const n of lay.nozzles) {
    const line = lines.find((l) => l.view.nozzleId === n.id);
    const hands = project({ ...n.at, y: n.at.y + HANDS.y });
    if (line && (within(crewBox(n.at, project), x, y) || Math.hypot(hands.x - x, hands.y - y) < reachPx * 0.8)) return { line, selection: { kind: "nozzle", id: n.id } };
  }
  const hose = lay.hoses
    .map((h) => ({ h, off: offLine(h.path.map(project), x, y) }))
    .filter(({ off }) => off.px <= reachPx)
    .sort((a, b) => a.off.px - b.off.px || a.off.depthM - b.off.depthM)[0];
  const truck = within(truckBox(project), x, y);
  if (hose && !(truck && hose.off.px > 8)) {
    const owner = lines.find((l) => l.edited && l.view.line.sections.some((s) => s.id === hose.h.id)) ?? lines.find((l) => l.view.line.sections.some((s) => s.id === hose.h.id));
    if (owner) return { line: owner, selection: { kind: "section", id: hose.h.id } };
  }
  const edited = lines.find((l) => l.edited);
  return truck && edited ? { line: edited, selection: { kind: "pump" } } : null;
}

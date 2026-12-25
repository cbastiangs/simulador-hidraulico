import type { Scenario } from "$hydraulics/scenario.ts";
import { spotsFor, type PieceId, type Spot } from "$lib/format/pieces.ts";
import type { Vec3 } from "$lib/geometry/hose3d.ts";
import type { Lay3d } from "$lib/geometry/lay3d.ts";
import type { ScreenPoint } from "$lib/geometry/orbit.ts";
import { pathKey } from "../../model/document.ts";
import type { Project } from "./pick.ts";
import type { LineIn } from "./state.ts";

/**
 * Where a picked piece can go on the 3D street (docs/UX.md §11): the same
 * spots as in the side view, on the lay in space.
 */

/** Between two spots on one place, and from a wye to the spot of each of its outlets. */
const STEP_PX = 34;

function placeOf(line: LineIn, spot: Spot, piece: PieceId, lay: Lay3d, besideM: number): Vec3 | null {
  const { sections } = line.view.line;
  const hoseAt = (i: number) => lay.hoses.find((h) => h.id === sections[i]?.id);
  if (spot.kind === "section") {
    const path = hoseAt(spot.index)?.path;
    return path ? path[path.length >> 1] : null;
  }
  if (spot.kind === "outlet") {
    const key = pathKey(spot.path);
    const port = lay.ports.find((p) => p.path.length && pathKey(p.path) === key);
    if (port) return port.at;
    for (const { at, outlets } of lay.wyes) {
      const outlet = outlets.find((o) => pathKey(o.path) === key);
      const r = ((outlet?.headingDeg ?? 0) * Math.PI) / 180;
      if (outlet) return { x: at.x + Math.cos(r) * besideM, y: at.y, z: at.z + Math.sin(r) * besideM };
    }
    return null;
  }
  if (spot.index === 0) return hoseAt(0)?.path[0] ?? null;
  const hose = hoseAt(spot.index - 1);
  if (!hose) return null;
  // At a wye a hose goes in before it; a nozzle goes in the crew's hands.
  const adds = piece.startsWith("hose");
  if (adds && line.view.junctions.some((j) => !j.pump && j.joint === spot.index)) return hose.path[Math.floor(hose.path.length * 0.8)];
  if (!adds && spot.index === sections.length) return lay.nozzles.find((n) => n.id === line.view.nozzleId)?.hands ?? hose.to;
  return hose.to;
}

export type StreetSpot = ScreenPoint & {
  key: string;
  label: string;
  /** Why the piece cannot go here; null when it can. */
  blocked: string | null;
  spot: Spot;
  line: LineIn;
  /** The place itself, when the spot had to step aside from another one's. */
  from: ScreenPoint | null;
};

export function spotsIn(piece: PieceId, lines: readonly (LineIn & { from: number })[], tree: Scenario, lay: Lay3d, project: Project, mPerPx: number): StreetSpot[] {
  const out: StreetSpot[] = [];
  for (const line of lines)
    for (const { spot, label, blocked } of spotsFor(piece, line.view, tree)) {
      // What two lines share belongs to the edited one.
      const own = line.edited || (spot.kind === "joint" ? spot.index > line.from : spot.kind === "section" && spot.index >= line.from);
      const place = own ? placeOf(line, spot, piece, lay, STEP_PX * mPerPx) : null;
      const at = place && project(place);
      if (!at || at.depthM < 0.5) continue;
      const over = out.filter((o) => Math.hypot((o.from ?? o).x - at.x, (o.from ?? o).y - at.y) < 24).length;
      out.push({
        ...at, y: at.y + STEP_PX * over, from: over ? at : null,
        key: `${line.key}|${JSON.stringify(spot)}`, label: line.edited ? label : `${line.name}: ${label}`, blocked, spot, line,
      });
    }
  return out;
}

import { Group, type BufferGeometry } from "three";
import type { ScenarioNozzle } from "$hydraulics/scenario.ts";
import { TRUCK_BACK_M } from "$lib/canvas/street-equipment.ts";
import type { Vec3 } from "$lib/geometry/hose3d.ts";
import type { NozzleArt } from "$lib/nozzle-art/types.ts";
import { BEACONS, firefighter, truck } from "./equipment.ts";
import type { Look } from "./look.ts";
import { nozzleSolid } from "./nozzle.ts";
import type { Parts } from "./parts.ts";

/** The truck, the crews and what sits on a hose, as parts of a 3D scene (docs/UX.md §11). */

/** Fittings are drawn as thick as their hose; a nozzle at most this many times its size, or it dwarfs its crew. */
const MOST_NOZZLE = 2.3;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** A fitting as thick as its hose, resting on what is under it. `ringM` is its own radius at the hose; `alongM` moves it down the line, in its own size. */
export function fitting(parts: Parts, geometry: BufferGeometry, at: Vec3, headingDeg: number, diameterIn: number, { ringM = 0.045, alongM = 0 } = {}) {
  const m = parts.ofLay(geometry);
  const r = rad(headingDeg);
  m.rotation.y = -r;
  parts.follow(m, () => {
    const girth = parts.girthAt(at, diameterIn);
    const scale = Math.max(1, (girth * 1.06) / ringM);
    m.scale.setScalar(scale);
    m.position.set(at.x + Math.cos(r) * alongM * scale, at.y + Math.max(girth, ringM * scale), at.z + Math.sin(r) * alongM * scale);
  });
  return m;
}

/**
 * The truck with its operator, its outlets at `ports`; its rear is
 * `TRUCK_BACK_M` before `x = 0`. `by` moves all of it. At night its beacons shine.
 */
export function truckAt(parts: Parts, look: Look, ports: readonly Vec3[], by = { x: 0, z: 0 }) {
  return parts.part("truck", `${look.night} ${JSON.stringify([ports, by])}`, (own) => {
    const g = new Group();
    g.position.set(by.x, 0, by.z);
    const body = parts.mesh(truck(look, ports), undefined, { casts: true, takes: true });
    body.position.x = -TRUCK_BACK_M;
    const crew = parts.mesh(firefighter(look, "pump"), undefined, { casts: true });
    crew.position.set(-TRUCK_BACK_M - 2.44, 0, 1.22 + 0.62);
    crew.rotation.y = rad(90);
    g.add(body, crew);
    if (look.night) for (const { x, colour } of BEACONS) g.add(parts.glowAt(parts.paint(own, colour, colour), { x: x - TRUCK_BACK_M, y: 3.13, z: 0 }, 2.4));
    return g;
  });
}

export type Crew = {
  nozzle: ScenarioNozzle;
  art: NozzleArt | null;
  /** Its line's colour, taped to it; null with one line. */
  tape: string | null;
  at: Vec3;
  hands: Vec3;
  headingDeg: number;
  aimDeg: number;
  diameterIn: number;
};

/** A nozzle in its firefighter's hands; an open end lies on the ground by itself. */
export function crewWith(parts: Parts, name: string, look: Look, { nozzle, art, tape, at, hands, headingDeg, aimDeg, diameterIn }: Crew) {
  const { specId, design, kind, open } = nozzle;
  const lies = design === "open-end";
  return parts.part(name, JSON.stringify([look.night, !!art, tape, at, hands, headingDeg, aimDeg, diameterIn, specId, design, kind, open]), () => {
    const g = new Group();
    const body = parts.ofLay(nozzleSolid(nozzle, art, open, tape));
    body.rotation.order = "YZX";
    body.rotation.y = -rad(headingDeg);
    parts.follow(body, () => {
      const on = lies ? at : hands;
      const girth = parts.girthAt(on, diameterIn);
      const scale = Math.min(lies ? Infinity : MOST_NOZZLE, Math.max(1, girth / 0.024));
      body.scale.setScalar(scale);
      body.position.set(on.x, on.y + (lies ? Math.max(girth, 0.042 * scale) : 0), on.z);
    });
    g.add(body);
    if (!lies) {
      body.rotation.z = rad(aimDeg);
      const crew = parts.ofLay(firefighter(look, "nozzle"));
      crew.position.set(at.x, at.y, at.z);
      crew.rotation.y = -rad(headingDeg);
      g.add(crew);
    }
    return g;
  });
}

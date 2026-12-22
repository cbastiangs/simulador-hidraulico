import type { CompartmentVent, T2GrowthId } from "../extinguishment/compartment.ts";

/**
 * Pure-TS 2D/3D spatial fireground geometry & obstacle-aware hose routing engine
 * (Act III.1b, docs/PLAN-fire-flow-training.md §1, docs/TARGET-PLAN.md).
 *
 * Coordinates are physical metres: (x, y) in the horizontal plan, z = elevation above
 * street level (0 m). Geometric bends never fabricate fitting losses; crossing an intact
 * wall or closed door is reported as a deployment block, never a fake zero-flow solve.
 */

export type Point2D = { x: number; y: number };
export type Point3D = { x: number; y: number; z: number };

export type SpatialOpening = {
  id: string;
  kind: "door" | "window";
  label: string;
  /** Parametric start/end along parent wall a -> b, in [0, 1]. */
  tStart: number;
  tEnd: number;
  sillM: number;
  soffitM: number;
  open: boolean;
  /** True when this opening ventilates the active fire room directly. */
  servesFireRoom?: boolean;
};

export type SpatialWall = {
  id: string;
  a: Point2D;
  b: Point2D;
  heightM: number;
  openings: SpatialOpening[];
};

export type SpatialRoom = {
  id: string;
  name: string;
  x: number;
  y: number;
  widthM: number;
  depthM: number;
  floorZ: number;
  heightM: number;
  isFireRoom?: boolean;
};

export type SpatialStairwell = {
  id: string;
  label: string;
  x: number;
  y: number;
  widthM: number;
  depthM: number;
  fromZ: number;
  toZ: number;
};

export type SpatialPresetId = "casa-1piso" | "comercio-pasillos" | "edificio-2piso";

export type SpatialPlanPreset = {
  id: SpatialPresetId;
  name: string;
  subtitle: string;
  worldWidthM: number;
  worldDepthM: number;
  streetY: number;
  truck: {
    x: number;
    y: number;
    outletX: number;
    outletY: number;
  };
  hydrant: Point2D;
  rooms: SpatialRoom[];
  walls: SpatialWall[];
  stairwells: SpatialStairwell[];
  defaultWaypoints: Point3D[];
  defaultAimDeg: number;
  fireRoomId: string;
  firePeakHrrKw: number;
  fireGrowthId: T2GrowthId;
  defaultInvolvedPct: number;
};

export type BarrierSegment = {
  wallId: string;
  openingId?: string;
  kind: "intact-wall" | "closed-door" | "window-barrier";
  a: Point2D;
  b: Point2D;
};

export type RouteCrossing = {
  segmentIndex: number;
  wallId: string;
  openingId?: string;
  kind: "intact-wall" | "closed-door" | "window-barrier";
  point: Point2D;
};

export type RouteEvaluation = {
  routeLengthM: number;
  installedLengthM: number;
  slackM: number;
  shortageM: number;
  endElevationM: number;
  maxElevationM: number;
  crossings: RouteCrossing[];
  valid: boolean;
  status: "ok" | "wall-blocked" | "short-hose" | "both-blocked";
  /** Sub-polyline actually covered by the installed hose length. */
  installedPolyline: Point3D[];
  /** Remaining unreachable polyline when shortageM > 0. */
  shortagePolyline: Point3D[];
};

const EPS = 1e-6;

export function wallLengthM(wall: SpatialWall): number {
  return Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
}

export function pointOnWall(wall: SpatialWall, t: number): Point2D {
  return {
    x: wall.a.x + (wall.b.x - wall.a.x) * t,
    y: wall.a.y + (wall.b.y - wall.a.y) * t,
  };
}

/**
 * Decomposes walls into exact barrier segments.
 * - For hose walking (`mode = "hose"`): only open doors are passable gaps.
 * - For water jet raycasting (`mode = "stream"`): both open doors and open windows are passable.
 */
export function barrierSegments(
  walls: readonly SpatialWall[],
  mode: "hose" | "stream" = "hose",
): BarrierSegment[] {
  const out: BarrierSegment[] = [];
  for (const w of walls) {
    const sorted = [...w.openings].sort((o1, o2) => o1.tStart - o2.tStart);
    let cursor = 0;
    for (const o of sorted) {
      const s = Math.max(cursor, Math.min(1, o.tStart));
      const e = Math.max(s, Math.min(1, o.tEnd));
      if (s - cursor > EPS) {
        out.push({
          wallId: w.id,
          kind: "intact-wall",
          a: pointOnWall(w, cursor),
          b: pointOnWall(w, s),
        });
      }
      const passable =
        mode === "hose"
          ? o.kind === "door" && o.open
          : o.open;
      if (!passable && e - s > EPS) {
        out.push({
          wallId: w.id,
          openingId: o.id,
          kind: o.kind === "door" ? "closed-door" : "window-barrier",
          a: pointOnWall(w, s),
          b: pointOnWall(w, e),
        });
      }
      cursor = e;
    }
    if (1 - cursor > EPS) {
      out.push({
        wallId: w.id,
        kind: "intact-wall",
        a: pointOnWall(w, cursor),
        b: pointOnWall(w, 1),
      });
    }
  }
  return out;
}

/**
 * Exact 2D closed-segment intersection returning the contact point, or null if disjoint.
 * Ignores pure grazing right at an opening's exact endpoint within 1e-4 m tolerance so
 * routes threading cleanly through a doorway edge don't false-trigger.
 */
export function intersectSegments2D(
  p1: Point2D,
  p2: Point2D,
  q1: Point2D,
  q2: Point2D,
): Point2D | null {
  const rX = p2.x - p1.x;
  const rY = p2.y - p1.y;
  const sX = q2.x - q1.x;
  const sY = q2.y - q1.y;
  const denom = rX * sY - rY * sX;
  const qpX = q1.x - p1.x;
  const qpY = q1.y - p1.y;

  if (Math.abs(denom) < 1e-9) {
    // Collinear check: only treat as crossing if segments overlap in interior.
    if (Math.abs(qpX * rY - qpY * rX) > 1e-6) return null;
    const rLen2 = rX * rX + rY * rY;
    if (rLen2 < 1e-9) return null;
    const t0 = ((q1.x - p1.x) * rX + (q1.y - p1.y) * rY) / rLen2;
    const t1 = ((q2.x - p1.x) * rX + (q2.y - p1.y) * rY) / rLen2;
    const lo = Math.max(0, Math.min(t0, t1));
    const hi = Math.min(1, Math.max(t0, t1));
    if (hi - lo > 1e-3) {
      const tm = 0.5 * (lo + hi);
      return { x: p1.x + tm * rX, y: p1.y + tm * rY };
    }
    return null;
  }

  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  const edgePad = 1e-3;
  if (t >= edgePad && t <= 1 - edgePad && u >= edgePad && u <= 1 - edgePad) {
    return { x: p1.x + t * rX, y: p1.y + t * rY };
  }
  return null;
}

/** Exact 3D Euclidean distance between two spatial points in metres. */
export function dist3D(a: Point3D, b: Point3D): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

/**
 * Evaluates a finite-length hose route against installed length and wall/door barriers.
 * Moving waypoints without changing installedLengthM never alters hydraulic friction.
 */
export function evaluateHoseRoute(params: {
  waypoints: readonly Point3D[];
  installedLengthM: number;
  walls: readonly SpatialWall[];
}): RouteEvaluation {
  const { waypoints, walls } = params;
  const installedLengthM = Math.max(0, Number.isFinite(params.installedLengthM) ? params.installedLengthM : 0);

  if (waypoints.length < 2) {
    const z0 = waypoints[0]?.z ?? 0;
    return {
      routeLengthM: 0,
      installedLengthM,
      slackM: installedLengthM,
      shortageM: 0,
      endElevationM: z0,
      maxElevationM: z0,
      crossings: [],
      valid: true,
      status: "ok",
      installedPolyline: [...waypoints],
      shortagePolyline: [],
    };
  }

  const barriers = barrierSegments(walls, "hose");
  const crossings: RouteCrossing[] = [];
  let routeLengthM = 0;
  let maxElevationM = waypoints[0].z;

  const installedPolyline: Point3D[] = [waypoints[0]];
  const shortagePolyline: Point3D[] = [];
  let remaining = installedLengthM;
  let exhausted = installedLengthM <= EPS;
  if (exhausted) shortagePolyline.push(waypoints[0]);

  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    if (b.z > maxElevationM) maxElevationM = b.z;
    const segLen = dist3D(a, b);
    routeLengthM += segLen;

    for (const bar of barriers) {
      const hit = intersectSegments2D(a, b, bar.a, bar.b);
      if (hit) {
        crossings.push({
          segmentIndex: i,
          wallId: bar.wallId,
          openingId: bar.openingId,
          kind: bar.kind,
          point: hit,
        });
      }
    }

    if (!exhausted) {
      if (segLen <= remaining + EPS) {
        installedPolyline.push(b);
        remaining = Math.max(0, remaining - segLen);
      } else {
        const frac = segLen > EPS ? remaining / segLen : 0;
        const cut: Point3D = {
          x: a.x + (b.x - a.x) * frac,
          y: a.y + (b.y - a.y) * frac,
          z: a.z + (b.z - a.z) * frac,
        };
        installedPolyline.push(cut);
        shortagePolyline.push(cut, b);
        remaining = 0;
        exhausted = true;
      }
    } else {
      shortagePolyline.push(b);
    }
  }

  const slackM = Math.max(0, installedLengthM - routeLengthM);
  const shortageM = Math.max(0, routeLengthM - installedLengthM);
  const wallBlocked = crossings.length > 0;
  const shortHose = shortageM > 1e-3;
  const status: RouteEvaluation["status"] =
    wallBlocked && shortHose
      ? "both-blocked"
      : wallBlocked
        ? "wall-blocked"
        : shortHose
          ? "short-hose"
          : "ok";

  return {
    routeLengthM,
    installedLengthM,
    slackM,
    shortageM,
    endElevationM: waypoints[waypoints.length - 1].z,
    maxElevationM,
    crossings,
    valid: status === "ok",
    status,
    installedPolyline,
    shortagePolyline,
  };
}

/**
 * Ray-casts a water jet from `origin` in `aimDeg` (0 = +x east, 90 = +y south, -90 = -y north)
 * up to `maxReachM`, stopping at the nearest solid wall or closed opening.
 */
export function raycastStreamReach(params: {
  origin: Point2D;
  aimDeg: number;
  maxReachM: number;
  walls: readonly SpatialWall[];
}): { end: Point2D; distanceM: number; blockedByWall: boolean } {
  const { origin, aimDeg, walls } = params;
  const maxReachM = Math.max(0, params.maxReachM);
  const rad = (aimDeg * Math.PI) / 180;
  const target: Point2D = {
    x: origin.x + Math.cos(rad) * maxReachM,
    y: origin.y + Math.sin(rad) * maxReachM,
  };
  if (maxReachM <= EPS) return { end: origin, distanceM: 0, blockedByWall: false };

  const barriers = barrierSegments(walls, "stream");
  let bestDist = maxReachM;
  let bestEnd = target;
  let blockedByWall = false;

  for (const bar of barriers) {
    const hit = intersectSegments2D(origin, target, bar.a, bar.b);
    if (hit) {
      const d = Math.hypot(hit.x - origin.x, hit.y - origin.y);
      if (d < bestDist) {
        bestDist = d;
        bestEnd = hit;
        blockedByWall = true;
      }
    }
  }
  return { end: bestEnd, distanceM: bestDist, blockedByWall };
}

export type FireFloor = { areaM2: number; x: number; y: number; widthM: number; depthM: number };

/**
 * The floor the NFA fire-flow convention measures (MODEL.md `extinguish.fire-flow`:
 * "one fully involved floor"): the rooms on the fire room's level, with their
 * bounding box for drawing. Every view reads its NFA area from here.
 */
export function fireFloor(preset: Pick<SpatialPlanPreset, "rooms" | "fireRoomId">): FireFloor {
  const fire = preset.rooms.find((r) => r.id === preset.fireRoomId) ?? preset.rooms[0];
  const rooms = preset.rooms.filter((r) => r.floorZ === fire.floorZ);
  const x = Math.min(...rooms.map((r) => r.x));
  const y = Math.min(...rooms.map((r) => r.y));
  return {
    areaM2: rooms.reduce((sum, r) => sum + r.widthM * r.depthM, 0),
    x,
    y,
    widthM: Math.max(...rooms.map((r) => r.x + r.widthM)) - x,
    depthM: Math.max(...rooms.map((r) => r.y + r.depthM)) - y,
  };
}

/**
 * Extracts CompartmentVent[] for every door/window serving the preset's fire room,
 * directly coupling the 2D floorplan's interactive doors/windows to the two-zone fire solver.
 */
export function fireRoomVents(walls: readonly SpatialWall[]): CompartmentVent[] {
  const vents: CompartmentVent[] = [];
  for (const w of walls) {
    const len = wallLengthM(w);
    for (const o of w.openings) {
      if (!o.servesFireRoom) continue;
      vents.push({
        id: o.id,
        kind: o.kind,
        widthM: Math.max(0.1, len * Math.max(0, o.tEnd - o.tStart)),
        sillM: o.sillM,
        soffitM: o.soffitM,
        openingFraction: o.open ? 1 : 0,
      });
    }
  }
  return vents;
}

/**
 * Authored multi-room spatial presets in physical metres (x, y, z).
 * Street sits along the bottom (y > streetY); building footprint sits above it.
 */
export const SPATIAL_PRESETS: Record<SpatialPresetId, SpatialPlanPreset> = {
  "casa-1piso": {
    id: "casa-1piso",
    name: "Casa · 1 piso (10 × 8 m)",
    subtitle: "Entrada por sala, pasillo interior y dormitorio en fuego con puerta y ventana manipulables.",
    worldWidthM: 22,
    worldDepthM: 16,
    streetY: 11.5,
    truck: { x: 4.5, y: 13.6, outletX: 6.2, outletY: 12.8 },
    hydrant: { x: 1.8, y: 12.1 },
    rooms: [
      { id: "sala", name: "Sala", x: 6, y: 5.5, widthM: 5.5, depthM: 4.5, floorZ: 0, heightM: 2.6 },
      { id: "pasillo", name: "Pasillo", x: 11.5, y: 5.5, widthM: 4.5, depthM: 4.5, floorZ: 0, heightM: 2.6 },
      { id: "cocina", name: "Cocina", x: 6, y: 2.0, widthM: 5.5, depthM: 3.5, floorZ: 0, heightM: 2.6 },
      { id: "dormitorio", name: "Dormitorio (fuego)", x: 11.5, y: 2.0, widthM: 4.5, depthM: 3.5, floorZ: 0, heightM: 2.6, isFireRoom: true },
    ],
    walls: [
      // Outer shell (6..16, 2..10)
      {
        id: "w-north",
        a: { x: 6, y: 2 },
        b: { x: 16, y: 2 },
        heightM: 2.6,
        openings: [
          { id: "win-fire", kind: "window", label: "Ventana dormitorio", tStart: 0.7, tEnd: 0.86, sillM: 1.0, soffitM: 2.1, open: false, servesFireRoom: true },
        ],
      },
      { id: "w-west", a: { x: 6, y: 2 }, b: { x: 6, y: 10 }, heightM: 2.6, openings: [] },
      { id: "w-east", a: { x: 16, y: 2 }, b: { x: 16, y: 10 }, heightM: 2.6, openings: [] },
      {
        id: "w-south",
        a: { x: 6, y: 10 },
        b: { x: 16, y: 10 },
        heightM: 2.6,
        openings: [
          { id: "door-front", kind: "door", label: "Puerta principal", tStart: 0.2, tEnd: 0.32, sillM: 0, soffitM: 2.1, open: true },
        ],
      },
      // Interior partitions
      {
        id: "w-mid-h",
        a: { x: 6, y: 5.5 },
        b: { x: 16, y: 5.5 },
        heightM: 2.6,
        openings: [
          { id: "door-kitchen", kind: "door", label: "Puerta cocina", tStart: 0.16, tEnd: 0.28, sillM: 0, soffitM: 2.0, open: true },
          { id: "door-fire", kind: "door", label: "Puerta dormitorio", tStart: 0.64, tEnd: 0.74, sillM: 0, soffitM: 2.0, open: true, servesFireRoom: true },
        ],
      },
      {
        id: "w-mid-v",
        a: { x: 11.5, y: 2 },
        b: { x: 11.5, y: 10 },
        heightM: 2.6,
        openings: [
          { id: "door-hall", kind: "door", label: "Paso a pasillo", tStart: 0.62, tEnd: 0.76, sillM: 0, soffitM: 2.1, open: true },
        ],
      },
    ],
    stairwells: [],
    defaultWaypoints: [
      { x: 6.2, y: 12.8, z: 0 },
      { x: 8.6, y: 10.7, z: 0 },
      { x: 8.6, y: 7.5, z: 0 },
      { x: 12.9, y: 7.5, z: 0 },
      { x: 12.9, y: 4.5, z: 0 },
    ],
    defaultAimDeg: -45,
    fireRoomId: "dormitorio",
    firePeakHrrKw: 3800,
    fireGrowthId: "fast",
    defaultInvolvedPct: 50,
  },

  "comercio-pasillos": {
    id: "comercio-pasillos",
    name: "Comercio · pasillos profundos (16 × 10 m)",
    subtitle: "Dos muros interiores obligan a un tendido en zigzag (~38 m): evidencia falta de manguera con 1 paño de 30 m.",
    worldWidthM: 24,
    worldDepthM: 17,
    streetY: 12.5,
    truck: { x: 4.0, y: 14.6, outletX: 5.8, outletY: 13.8 },
    hydrant: { x: 1.8, y: 13.0 },
    rooms: [
      { id: "tienda", name: "Atención", x: 4, y: 7.5, widthM: 16, depthM: 3.5, floorZ: 0, heightM: 3.0 },
      { id: "pasillo-com", name: "Exhibición / pasillo", x: 4, y: 4.5, widthM: 16, depthM: 3.0, floorZ: 0, heightM: 3.0 },
      { id: "deposito", name: "Depósito (fuego)", x: 4, y: 1.5, widthM: 16, depthM: 3.0, floorZ: 0, heightM: 3.0, isFireRoom: true },
    ],
    walls: [
      {
        id: "c-north",
        a: { x: 4, y: 1.5 },
        b: { x: 20, y: 1.5 },
        heightM: 3.0,
        openings: [
          { id: "c-win-rear", kind: "window", label: "Ventana trasera", tStart: 0.14, tEnd: 0.28, sillM: 1.1, soffitM: 2.3, open: true, servesFireRoom: true },
        ],
      },
      { id: "c-west", a: { x: 4, y: 1.5 }, b: { x: 4, y: 11.0 }, heightM: 3.0, openings: [] },
      { id: "c-east", a: { x: 20, y: 1.5 }, b: { x: 20, y: 11.0 }, heightM: 3.0, openings: [] },
      {
        id: "c-south",
        a: { x: 4, y: 11.0 },
        b: { x: 20, y: 11.0 },
        heightM: 3.0,
        openings: [
          { id: "c-door-entry", kind: "door", label: "Ingreso local", tStart: 0.08, tEnd: 0.18, sillM: 0, soffitM: 2.2, open: true },
        ],
      },
      // Baffle wall 1: doorway on far right (east)
      {
        id: "c-baffle-1",
        a: { x: 4, y: 7.5 },
        b: { x: 20, y: 7.5 },
        heightM: 3.0,
        openings: [
          { id: "c-door-b1", kind: "door", label: "Paso pasillo este", tStart: 0.82, tEnd: 0.92, sillM: 0, soffitM: 2.2, open: true },
        ],
      },
      // Baffle wall 2: doorway on far left (west) into rear storage fire room
      {
        id: "c-baffle-2",
        a: { x: 4, y: 4.5 },
        b: { x: 20, y: 4.5 },
        heightM: 3.0,
        openings: [
          { id: "c-door-fire", kind: "door", label: "Puerta depósito", tStart: 0.1, tEnd: 0.2, sillM: 0, soffitM: 2.2, open: true, servesFireRoom: true },
        ],
      },
    ],
    stairwells: [],
    defaultWaypoints: [
      { x: 5.8, y: 13.8, z: 0 },
      { x: 6.1, y: 9.2, z: 0 },
      { x: 17.9, y: 9.2, z: 0 },
      { x: 17.9, y: 6.0, z: 0 },
      { x: 6.4, y: 6.0, z: 0 },
      { x: 6.4, y: 3.2, z: 0 },
    ],
    defaultAimDeg: -10,
    fireRoomId: "deposito",
    firePeakHrrKw: 5000,
    fireGrowthId: "ultrafast",
    defaultInvolvedPct: 45,
  },

  "edificio-2piso": {
    id: "edificio-2piso",
    name: "Edificio · 2.º piso por escalera (+3 m)",
    subtitle: "Ascenso por caja de escalera (+3,0 m de desnivel) hasta departamento interior: suma longitud vertical y pérdida de carga.",
    worldWidthM: 22,
    worldDepthM: 16,
    streetY: 11.5,
    truck: { x: 4.5, y: 13.6, outletX: 6.2, outletY: 12.8 },
    hydrant: { x: 1.8, y: 12.1 },
    rooms: [
      { id: "hall-2p", name: "Hall 2.º piso (+3 m)", x: 6, y: 6.0, widthM: 10, depthM: 4.0, floorZ: 3, heightM: 2.6 },
      { id: "dpto-2p", name: "Dpto. 202 · fuego (+3 m)", x: 10.5, y: 2.0, widthM: 5.5, depthM: 4.0, floorZ: 3, heightM: 2.6, isFireRoom: true },
      { id: "dpto-201", name: "Dpto. 201 (+3 m)", x: 6, y: 2.0, widthM: 4.5, depthM: 4.0, floorZ: 3, heightM: 2.6 },
    ],
    walls: [
      {
        id: "e-north",
        a: { x: 6, y: 2 },
        b: { x: 16, y: 2 },
        heightM: 2.6,
        openings: [
          { id: "e-win-fire", kind: "window", label: "Ventana dpto. 202", tStart: 0.65, tEnd: 0.82, sillM: 1.0, soffitM: 2.1, open: true, servesFireRoom: true },
        ],
      },
      { id: "e-west", a: { x: 6, y: 2 }, b: { x: 6, y: 10 }, heightM: 2.6, openings: [] },
      { id: "e-east", a: { x: 16, y: 2 }, b: { x: 16, y: 10 }, heightM: 2.6, openings: [] },
      {
        id: "e-south",
        a: { x: 6, y: 10 },
        b: { x: 16, y: 10 },
        heightM: 2.6,
        openings: [
          { id: "e-door-lobby", kind: "door", label: "Ingreso edificio", tStart: 0.12, tEnd: 0.24, sillM: 0, soffitM: 2.2, open: true },
        ],
      },
      {
        id: "e-corridor",
        a: { x: 6, y: 6 },
        b: { x: 16, y: 6 },
        heightM: 2.6,
        openings: [
          { id: "e-door-202", kind: "door", label: "Puerta dpto. 202", tStart: 0.56, tEnd: 0.68, sillM: 0, soffitM: 2.1, open: true, servesFireRoom: true },
        ],
      },
      { id: "e-split", a: { x: 10.5, y: 2 }, b: { x: 10.5, y: 6 }, heightM: 2.6, openings: [] },
    ],
    stairwells: [
      { id: "stair-1", label: "Escalera 0 → +3 m", x: 6.4, y: 6.4, widthM: 2.8, depthM: 3.1, fromZ: 0, toZ: 3.0 },
    ],
    defaultWaypoints: [
      { x: 6.2, y: 12.8, z: 0 },
      { x: 7.8, y: 10.6, z: 0 },
      { x: 7.8, y: 7.8, z: 3.0 },
      { x: 12.2, y: 7.8, z: 3.0 },
      { x: 12.2, y: 4.5, z: 3.0 },
    ],
    defaultAimDeg: -35,
    fireRoomId: "dpto-2p",
    firePeakHrrKw: 4200,
    fireGrowthId: "fast",
    defaultInvolvedPct: 50,
  },
};

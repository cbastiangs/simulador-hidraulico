import type { Point3D } from "../../model/spatial.ts";

/**
 * Zero-dependency 3D perspective orbit camera & Painter's-algorithm face helpers
 * for the synced 3D architectural cutaway view (Act III.2).
 *
 * Coordinate convention matches `src/model/spatial.ts`:
 *   x = East (+right), y = South (+front/street), z = Up (+elevation, 0 = street).
 */

export type OrbitCamera = {
  target: Point3D;
  /** Horizontal azimuth in degrees (0 = camera due South looking North; -35 = South-West). */
  yawDeg: number;
  /** Elevation angle above horizon in degrees (12..82). */
  pitchDeg: number;
  /** Distance from target in metres. */
  distanceM: number;
  viewW: number;
  viewH: number;
};

export type ProjectedPoint = {
  x: number;
  y: number;
  depth: number;
  visible: boolean;
};

export type CameraBasis = {
  pos: Point3D;
  right: Point3D;
  up: Point3D;
  forward: Point3D;
  focalPx: number;
  halfW: number;
  halfH: number;
};

export function createCameraBasis(cam: OrbitCamera): CameraBasis {
  const yaw = (cam.yawDeg * Math.PI) / 180;
  const pitch = (cam.pitchDeg * Math.PI) / 180;
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  const pos: Point3D = {
    x: cam.target.x + cam.distanceM * cosP * sinY,
    y: cam.target.y + cam.distanceM * cosP * cosY,
    z: cam.target.z + cam.distanceM * sinP,
  };

  const forward: Point3D = { x: -cosP * sinY, y: -cosP * cosY, z: -sinP };
  const right: Point3D = { x: cosY, y: -sinY, z: 0 };
  const up: Point3D = { x: -sinP * sinY, y: -sinP * cosY, z: cosP };
  const focalPx = Math.min(cam.viewW, cam.viewH) * 1.18;

  return {
    pos,
    right,
    up,
    forward,
    focalPx,
    halfW: cam.viewW / 2,
    halfH: cam.viewH / 2,
  };
}

export function projectPoint(basis: CameraBasis, p: Point3D): ProjectedPoint {
  const vx = p.x - basis.pos.x;
  const vy = p.y - basis.pos.y;
  const vz = p.z - basis.pos.z;
  const depth = vx * basis.forward.x + vy * basis.forward.y + vz * basis.forward.z;
  if (depth <= 0.35) {
    return { x: basis.halfW, y: basis.halfH, depth, visible: false };
  }
  const cx = vx * basis.right.x + vy * basis.right.y + vz * basis.right.z;
  const cy = vx * basis.up.x + vy * basis.up.y + vz * basis.up.z;
  const scale = basis.focalPx / depth;
  return {
    x: basis.halfW + cx * scale,
    y: basis.halfH - cy * scale,
    depth,
    visible: true,
  };
}

export type Quad3D = {
  points: [Point3D, Point3D, Point3D, Point3D];
  fill: string;
  stroke?: string;
  lineWidth?: number;
  /** Optional depth bias in metres (+ draws earlier / further back; - draws later / on top). */
  bias?: number;
};

/** Helper to build the 6 faces of an axis-aligned 3D box (prism). */
export function boxQuads(params: {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  topFill: string;
  sideFill: string;
  frontFill?: string;
  bottomFill?: string;
  stroke?: string;
  lineWidth?: number;
  includeBottom?: boolean;
  bias?: number;
}): Quad3D[] {
  const { x, y, z, dx, dy, dz, topFill, sideFill, stroke, lineWidth = 1, bias = 0 } = params;
  const frontFill = params.frontFill ?? sideFill;
  const x2 = x + dx;
  const y2 = y + dy;
  const z2 = z + dz;
  const p000: Point3D = { x, y, z };
  const p100: Point3D = { x: x2, y, z };
  const p110: Point3D = { x: x2, y: y2, z };
  const p010: Point3D = { x, y: y2, z };
  const p001: Point3D = { x, y, z: z2 };
  const p101: Point3D = { x: x2, y, z: z2 };
  const p111: Point3D = { x: x2, y: y2, z: z2 };
  const p011: Point3D = { x, y: y2, z: z2 };

  const out: Quad3D[] = [
    // Top
    { points: [p001, p101, p111, p011], fill: topFill, stroke, lineWidth, bias },
    // South (front)
    { points: [p010, p110, p111, p011], fill: frontFill, stroke, lineWidth, bias },
    // North (back)
    { points: [p000, p100, p101, p001], fill: frontFill, stroke, lineWidth, bias },
    // East
    { points: [p100, p110, p111, p101], fill: sideFill, stroke, lineWidth, bias },
    // West
    { points: [p000, p010, p011, p001], fill: sideFill, stroke, lineWidth, bias },
  ];
  if (params.includeBottom) {
    out.push({
      points: [p000, p100, p110, p010],
      fill: params.bottomFill ?? topFill,
      stroke,
      lineWidth,
      bias,
    });
  }
  return out;
}

/** Builds a vertical rectangular wall quad from 2D endpoints a -> b and z0 -> z1. */
export function wallQuad(
  a: { x: number; y: number },
  b: { x: number; y: number },
  z0: number,
  z1: number,
  fill: string,
  stroke?: string,
  lineWidth = 1,
  bias = 0,
): Quad3D {
  return {
    points: [
      { x: a.x, y: a.y, z: z0 },
      { x: b.x, y: b.y, z: z0 },
      { x: b.x, y: b.y, z: z1 },
      { x: a.x, y: a.y, z: z1 },
    ],
    fill,
    stroke,
    lineWidth,
    bias,
  };
}

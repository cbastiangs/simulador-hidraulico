import { BufferAttribute, BufferGeometry, Color, ShapeUtils, Vector2 } from "three";

/**
 * Coloured solids gathered into one mesh (docs/UX.md §11): a street of a
 * hundred houses is one drawing call. Metres; colours are the street's own
 * (#rrggbb), kept per corner, so everything shares one plain material.
 */

export type P3 = readonly [x: number, y: number, z: number];

const paints = new Map<string, readonly [number, number, number]>();
function linear(hex: string) {
  const known = paints.get(hex);
  if (known) return known;
  const c = new Color(hex);
  const made = [c.r, c.g, c.b] as const;
  paints.set(hex, made);
  return made;
}

export function solids() {
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];

  const corner = (p: P3, n: P3, hex: string, tone = 1) => {
    const c = linear(hex);
    positions.push(p[0], p[1], p[2]);
    normals.push(n[0], n[1], n[2]);
    colours.push(c[0] * tone, c[1] * tone, c[2] * tone);
    return positions.length / 3 - 1;
  };
  const flat = (hex: string, points: readonly P3[], n: P3, triangles: readonly (readonly number[])[], tones?: readonly number[]) => {
    const at = points.map((p, i) => corner(p, n, hex, tones?.[i] ?? 1));
    for (const t of triangles) indices.push(at[t[0]], at[t[1]], at[t[2]]);
  };
  const across = (a: P3, b: P3, c: P3): P3 => {
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const m = Math.hypot(n[0], n[1], n[2]) || 1;
    return [n[0] / m, n[1] / m, n[2] / m];
  };

  /** A flat face; its corners go counterclockwise seen from the front. */
  const face = (hex: string, ...points: P3[]) =>
    flat(hex, points, across(points[0], points[1], points[2]), points.slice(2).map((_, i) => [0, i + 1, i + 2]));

  /** A block between two corners. `foot` darkens it towards the ground; `open` leaves faces out: t(op) b(ottom) n s e w. */
  const box = (hex: string, [x0, y0, z0]: P3, [x1, y1, z1]: P3, { foot = 1, open = "b" }: { foot?: number; open?: string } = {}) => {
    const side = (skip: string, n: P3, ...p: [P3, P3, P3, P3]) => {
      if (!open.includes(skip)) flat(hex, p, n, [[0, 1, 2], [0, 2, 3]], n[1] ? undefined : [foot, foot, 1, 1]);
    };
    side("s", [0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    side("n", [0, 0, -1], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    side("e", [1, 0, 0], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    side("w", [-1, 0, 0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    side("t", [0, 1, 0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    side("b", [0, -1, 0], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  };

  /** An outline in x and y, pushed from z0 to z1. */
  const slab = (hex: string, outline: readonly (readonly [number, number])[], z0: number, z1: number) => {
    const turn = outline.reduce((sum, [x, y], i) => sum + x * outline[(i + 1) % outline.length][1] - outline[(i + 1) % outline.length][0] * y, 0);
    const points = turn > 0 ? [...outline] : [...outline].reverse();
    const triangles = ShapeUtils.triangulateShape(points.map(([x, y]) => new Vector2(x, y)), []);
    flat(hex, points.map(([x, y]): P3 => [x, y, z1]), [0, 0, 1], triangles);
    flat(hex, points.map(([x, y]): P3 => [x, y, z0]), [0, 0, -1], triangles.map(([a, b, c]) => [a, c, b]));
    points.forEach(([x, y], i) => {
      const [u, v] = points[(i + 1) % points.length];
      if (Math.hypot(u - x, v - y) > 1e-6) face(hex, [x, y, z1], [x, y, z0], [u, v, z0], [u, v, z1]);
    });
  };

  /** A round bar from one point to another, tapering if its ends differ, with closed ends. */
  const bar = (hex: string, from: P3, to: P3, r0: number, r1 = r0, sides = 10, caps = true) => {
    const axis = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const long = Math.hypot(axis[0], axis[1], axis[2]) || 1;
    const d: P3 = [axis[0] / long, axis[1] / long, axis[2] / long];
    const aside: P3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = across([0, 0, 0], aside, d);
    const v = across([0, 0, 0], d, u);
    const lean = (r0 - r1) / long;
    const ring = Array.from({ length: sides + 1 }, (_, i) => {
      const t = (i / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(t), Math.sin(t)];
      return [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s] as P3;
    });
    const out = (p: P3, n: P3, r: number): P3 => [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r];
    const wall = ring.map((n): [number, number] => {
      const m = Math.hypot(1, lean);
      const slope: P3 = [(n[0] + d[0] * lean) / m, (n[1] + d[1] * lean) / m, (n[2] + d[2] * lean) / m];
      return [corner(out(from, n, r0), slope, hex), corner(out(to, n, r1), slope, hex)];
    });
    for (let i = 0; i < sides; i++) indices.push(wall[i][0], wall[i + 1][0], wall[i + 1][1], wall[i][0], wall[i + 1][1], wall[i][1]);
    if (!caps) return;
    for (const [p, r, n, flip] of [[from, r0, [-d[0], -d[1], -d[2]], true], [to, r1, d, false]] as [P3, number, P3, boolean][]) {
      if (r < 1e-4) continue;
      const middle = corner(p, n, hex);
      const edge = ring.map((q) => corner(out(p, q, r), n, hex));
      for (let i = 0; i < sides; i++) indices.push(middle, edge[flip ? i + 1 : i], edge[flip ? i : i + 1]);
    }
  };

  /** A profile of [x, radius] turned about the x axis, every step with its own hard edge; +x is its front. */
  const turned = (hex: string, profile: readonly (readonly [x: number, r: number])[], sides = 14) => {
    for (let i = 1; i < profile.length; i++) {
      const [[x0, r0], [x1, r1]] = [profile[i - 1], profile[i]];
      const m = Math.hypot(x1 - x0, r1 - r0);
      if (m < 1e-6) continue;
      const [nx, nr] = [(r0 - r1) / m, (x1 - x0) / m];
      const wall = Array.from({ length: sides + 1 }, (_, j) => {
        const t = (j / sides) * Math.PI * 2;
        const [c, d] = [Math.cos(t), Math.sin(t)];
        const n: P3 = [nx, nr * c, nr * d];
        return [corner([x0, r0 * c, r0 * d], n, hex), corner([x1, r1 * c, r1 * d], n, hex)];
      });
      for (let j = 0; j < sides; j++) {
        if (r1 > 0) indices.push(wall[j][0], wall[j + 1][1], wall[j][1]);
        if (r0 > 0) indices.push(wall[j][0], wall[j + 1][0], wall[j + 1][1]);
      }
    }
  };

  /** An egg: a ball with its own radius each way; `from` and `to` (0 at the top, 1 at the bottom) cut it into a cap. */
  const ball = (hex: string, at: P3, r: number | P3, { sides = 12, rows = 8, from = 0, to = 1 }: { sides?: number; rows?: number; from?: number; to?: number } = {}) => {
    const [rx, ry, rz] = typeof r === "number" ? [r, r, r] : r;
    const grid = Array.from({ length: rows + 1 }, (_, j) => {
      const phi = (from + ((to - from) * j) / rows) * Math.PI;
      return Array.from({ length: sides + 1 }, (_, i) => {
        const t = (i / sides) * Math.PI * 2;
        const n: P3 = [Math.sin(phi) * Math.cos(t), Math.cos(phi), Math.sin(phi) * Math.sin(t)];
        const m = Math.hypot(n[0] / rx, n[1] / ry, n[2] / rz) || 1;
        return corner([at[0] + n[0] * rx, at[1] + n[1] * ry, at[2] + n[2] * rz], [n[0] / rx / m, n[1] / ry / m, n[2] / rz / m], hex);
      });
    });
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < sides; i++) indices.push(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j][i], grid[j + 1][i + 1], grid[j + 1][i]);
  };

  const geometry = () => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(colours), 3));
    g.setIndex(indices);
    return g;
  };

  return { face, box, slab, bar, turned, ball, geometry, isEmpty: () => indices.length === 0 };
}

export type Solids = ReturnType<typeof solids>;

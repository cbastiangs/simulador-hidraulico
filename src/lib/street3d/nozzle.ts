import type { ScenarioNozzle } from "$hydraulics/scenario.ts";
import { anatomyOf } from "$lib/nozzle-anatomy.ts";
import type { ArtPath, ArtRole, NozzleArt } from "$lib/nozzle-art/types.ts";
import { GEAR } from "./look.ts";
import { solids, type P3, type Solids } from "./solids.ts";

/**
 * The nozzle in the crew's hands (docs/UX.md §11). Every researched model has
 * its own view from above at true scale (nozzle-art/types.ts, "TOP"), and a
 * nozzle is a turned part: that drawing spun about its axis is the model in
 * the round. The grip and the bale, which a view from above cannot give,
 * come from its anatomy. x = 0 is its inlet and +x the way the water goes.
 */

/** The top view: 14 units an inch, its axis at y = 88, its inlet from x = 36. */
const M = 0.0254 / 14;
const AXIS = 88;
const INLET = 36;

const COLOUR: Record<ArtRole, string> = {
  dark: GEAR.dark, steel: GEAR.steel, brass: GEAR.brass, grip: GEAR.dark, label: GEAR.label,
  red: GEAR.red, yellow: GEAR.yellow, orange: GEAR.orange, blue: GEAR.blue,
};

type Point = readonly [x: number, y: number];

/** The outlines of a path, its curves in short steps. */
function outlines(d: string): Point[][] {
  const found: Point[][] = [];
  let line: Point[] = [];
  let at: Point = [0, 0];
  for (const [, command, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const n = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (command === "M") {
      line = [];
      found.push(line);
    }
    if (command === "M" || command === "L") for (let i = 0; i + 1 < n.length; i += 2) line.push((at = [n[i], n[i + 1]]));
    else if (command === "Q")
      for (let i = 0; i + 3 < n.length; i += 4) {
        const [from, c, to] = [at, [n[i], n[i + 1]], [n[i + 2], n[i + 3]]];
        for (const t of [0.25, 0.5, 0.75, 1]) line.push([0, 1].map((k) => (1 - t) ** 2 * from[k] + 2 * t * (1 - t) * c[k] + t * t * to[k]) as [number, number]);
        at = [to[0], to[1]];
      }
    else if (command === "a")
      // Only half circles: the heads of pins.
      for (let i = 0; i + 6 < n.length; i += 7) {
        const [dx, dy, turn] = [n[i + 5] / 2, n[i + 6] / 2, n[i + 4] ? 1 : -1];
        const [cx, cy] = [at[0] + dx, at[1] + dy];
        for (let q = 1; q <= 4; q++) {
          const t = (turn * Math.PI * q) / 4;
          line.push([cx - dx * Math.cos(t) + dy * Math.sin(t), cy - dx * Math.sin(t) - dy * Math.cos(t)]);
        }
        at = [at[0] + 2 * dx, at[1] + 2 * dy];
      }
  }
  return found.filter((l) => l.length > 2);
}

/** One path of the top view. `order` lifts what is painted later over what it covers. */
function turnedPath(s: Solids, path: ArtPath, order: number) {
  const hex = COLOUR[path.role];
  const lines = outlines(path.d);
  const ys = lines.flat().map((p) => p[1]);
  const even = Math.abs(Math.min(...ys) + Math.max(...ys) - 2 * AXIS) < 2;
  const over = order * 0.12;
  for (const line of lines) {
    const [low, high] = [Math.min(...line.map((p) => p[1])), Math.max(...line.map((p) => p[1]))];
    if (even && low < AXIS && high > AXIS) {
      // From end to end along its upper side.
      const upper = line.filter((p) => p[1] < AXIS);
      const first = line.findIndex((p, i) => p[1] < AXIS && line[(i || line.length) - 1][1] >= AXIS);
      const chain = Array.from({ length: upper.length }, (_, i) => line[(first + i) % line.length]);
      if (chain[0][0] > chain[chain.length - 1][0]) chain.reverse();
      const profile = chain.map(([x, y]) => [(x - INLET) * M, (AXIS - y + over) * M] as const);
      s.turned(hex, [[profile[0][0], 0], ...profile, [profile[profile.length - 1][0], 0]]);
    } else if (even && high <= AXIS) {
      const ring = line.map(([x, y]) => [(x - INLET) * M, (AXIS - y + over) * M] as const);
      const turn = ring.reduce((sum, [x, r], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * r, 0);
      if (turn > 0) ring.reverse();
      s.turned(hex, [...ring, ring[0]]);
    } else if (!even) {
      // A lug, a pin or a plate at one side: as thick as it is narrow.
      const xs = line.map((p) => p[0]);
      const half = Math.min(4.5, 0.4 * Math.min(high - low, Math.max(...xs) - Math.min(...xs))) * M;
      const flat = line.map(([x, y]) => [(x - INLET) * M, (y - AXIS) * M] as const);
      const turn = flat.reduce((sum, [x, z], i) => sum + x * flat[(i + 1) % flat.length][1] - flat[(i + 1) % flat.length][0] * z, 0);
      const way = turn > 0 ? [...flat].reverse() : flat;
      way.forEach(([x, z], i) => {
        const [u, v] = way[(i + 1) % way.length];
        s.face(hex, [x, -half, z], [u, -half, v], [u, half, v], [x, half, z]);
      });
      for (let i = 1; i < way.length - 1; i++) {
        const [a, b, c] = [way[0], way[i], way[i + 1]];
        s.face(hex, [a[0], half, a[1]], [b[0], half, b[1]], [c[0], half, c[1]]);
        s.face(hex, [a[0], -half, a[1]], [c[0], -half, c[1]], [b[0], -half, b[1]]);
      }
    }
  }
}

/** The shape for a nozzle with no drawing of its own: the controls it has, in the generic drawing's order. */
function plain(s: Solids, nozzle: ScenarioNozzle) {
  const a = anatomyOf(nozzle);
  s.turned(GEAR.steel, [[0, 0], [0, 0.034], [0.03, 0.034], [0.03, 0.026], [0.1, 0.029], [0.1, 0]]);
  if (nozzle.design === "smooth-bore") {
    s.turned(GEAR.dark, [[0.1, 0], [0.1, 0.026], [0.17, 0.021], [0.17, 0.018], [0.24, 0.015], [0.24, 0.012], [0.3, 0.012], [0.3, 0]]);
    return;
  }
  s.turned(a.flow === "ring" ? GEAR.light : GEAR.dark, [[0.1, 0], [0.1, a.flow === "ring" ? 0.036 : 0.029], [0.14, a.flow === "ring" ? 0.036 : 0.029], [0.14, 0]]);
  if (a.pattern) s.turned(GEAR.dark, [[0.14, 0], [0.14, 0.03], [0.16, 0.04], [0.225, 0.042], [0.225, 0.03], [0.21, 0.018], [0.21, 0]]);
}

/**
 * The whole nozzle, in metres. `art` is null while its drawing loads and for a
 * model without one; `open` turns its shutoff.
 */
export function nozzleSolid(nozzle: ScenarioNozzle, art: NozzleArt | null, open: boolean, tape: string | null) {
  const s = solids();
  if (nozzle.design === "open-end") {
    s.turned(GEAR.light, [[-0.02, 0], [-0.02, 0.042], [0.05, 0.042], [0.05, 0.03], [0.02, 0.03], [0.02, 0]]);
    if (tape) s.turned(tape, [[-0.07, 0], [-0.07, 0.036], [-0.03, 0.036], [-0.03, 0]]);
    return s.geometry();
  }
  const anatomy = anatomyOf(nozzle);
  const top = art?.top;
  if (top) top.shell.forEach((path, i) => turnedPath(s, path, i));
  else plain(s, nozzle);
  if (tape) s.turned(tape, [[0.004, 0], [0.004, 0.046], [0.026, 0.046], [0.026, 0]]);

  const pivot = top && "pivotX" in top.shutoff ? (top.shutoff.pivotX - INLET) * M : 0.06;
  if (anatomy.grip) {
    s.bar(GEAR.dark, [pivot + 0.004, -0.02, 0], [pivot - 0.026, -0.135, 0], 0.018, 0.021, 10);
    s.ball(GEAR.dark, [pivot - 0.026, -0.135, 0], [0.021, 0.01, 0.021], { sides: 10, rows: 5 });
  }
  if (anatomy.shutoff === "bale") {
    // Pulled back is open and pushed forward is shut; the loop goes over the body.
    const arm = (top?.shutoff.kind === "bale" ? top.shutoff.arm : 46) * M;
    const lean = open ? 0.62 : 0.5;
    const tip: P3 = [pivot + (open ? -1 : 1) * arm * Math.cos(lean), 0.012 + arm * Math.sin(lean) + 0.03, 0];
    const half = 0.036;
    for (const z of [half, -half]) {
      s.bar(GEAR.steel, [pivot, 0, z * 0.6], [pivot, 0, z * 1.18], 0.011, 0.011, 9);
      s.bar(GEAR.dark, [pivot, 0, z], [tip[0], tip[1], z * 0.86], 0.009, 0.0075, 7);
    }
    s.bar(GEAR.dark, [tip[0], tip[1], -half * 0.86 - 0.006], [tip[0], tip[1], half * 0.86 + 0.006], 0.012, 0.012, 9);
  } else if (anatomy.shutoff === "slide") {
    const x = pivot + (open ? -0.03 : 0.03);
    s.bar(GEAR.dark, [x, 0.028, 0], [x, 0.05, 0], 0.01, 0.01, 8);
    s.ball(GEAR.dark, [x, 0.054, 0], [0.026, 0.013, 0.02], { sides: 10, rows: 6 });
  } else if (anatomy.shutoff === "ball") {
    s.bar(GEAR.steel, [pivot, 0.026, 0], [pivot, 0.05, 0], 0.012, 0.012, 8);
    const end: P3 = open ? [pivot - 0.1, 0.055, 0] : [pivot, 0.055, 0.1];
    s.bar(GEAR.dark, [pivot, 0.05, 0], end, 0.01, 0.012, 8);
    s.ball(GEAR.dark, end, 0.016, { sides: 8, rows: 6 });
  }
  return s.geometry();
}

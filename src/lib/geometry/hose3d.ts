/**
 * How one hose lies in the 3D street (docs/UX.md §11), in metres: along what is
 * under it, up or down a wall where one stands, and in folds beside its own
 * line where it is longer than it needs to be. A hose with length to spare is
 * drawn at its real length, so its folds are the hose that is left over.
 *
 * Pure functions, drawing only: nothing here is a hydraulic number.
 */

export type Vec3 = { x: number; y: number; z: number };

/**
 * A level the lay stands on that is not the street: a roof, or the floor of an
 * open pit when `topM` is negative. A rectangle square to the street.
 */
export type Pad = {
  id: string;
  /** Along the street, and across it (z1 is the side nearer the road). */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  topM: number;
};

/**
 * A point of the surface the hose rests on, and the way off it. The drawing
 * moves the hose `u` times its own thickness, so it lies on the street and
 * hangs in front of a wall at any thickness; in the air `u` fades to nothing.
 */
export type HosePoint = Vec3 & { ux: number; uy: number; uz: number };

export type HoseRoute = {
  a: Vec3;
  b: Vec3;
  /** The way it is laid; its chord's own unless its couplings are on top of each other. */
  headingDeg: number;
  lengthM: number;
  pads: readonly Pad[];
  /** How far the couplings at its ends are turned from it, in degrees to the right. */
  startTurnDeg: number;
  endTurnDeg: number;
  /** Where it leaves the truck's rear, for the first hose of a line. */
  outlet?: Vec3;
  /** The nozzle in the crew's hands, for the last one. */
  hands?: { at: Vec3; pitchDeg: number; headingDeg: number };
  /** The side its first fold goes to, so that neighbours do not mirror each other. */
  side: 1 | -1;
  /** What its folds keep away from on the plan: other hoses, and lines that nothing goes past. */
  beside: readonly Edge[];
};

/** A line on the plan; `shared` when what lies along it wants half of the room between. */
export type Edge = { ax: number; az: number; bx: number; bz: number; shared: boolean };

const rad = (deg: number) => (deg * Math.PI) / 180;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const smooth = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const distance = (p: Vec3, q: Vec3) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);

export function pathLength(points: readonly Vec3[]) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  return total;
}

/** Whether a place on the plan is on a pad, at least `inM` from its edges. */
export const onPad = (pad: Pad, p: { x: number; z: number }, inM = 0) =>
  p.x >= pad.x0 + inM && p.x <= pad.x1 - inM && p.z >= pad.z0 + inM && p.z <= pad.z1 - inM;

type Rect = { x0: number; x1: number; z0: number; z1: number };
/** What is left of a rectangle of ground or floor round the ones that are open. */
export function around(rect: Rect, holes: readonly Rect[]): Rect[] {
  let out = [rect];
  for (const h of holes)
    out = out.flatMap((r) => {
      const [x0, x1, z0, z1] = [Math.max(r.x0, h.x0), Math.min(r.x1, h.x1), Math.max(r.z0, h.z0), Math.min(r.z1, h.z1)];
      if (x0 >= x1 || z0 >= z1) return [r];
      return [{ ...r, x1: x0 }, { ...r, x0: x1 }, { x0, x1, z0: r.z0, z1: z0 }, { x0, x1, z0: z1, z1: r.z1 }].filter((q) => q.x1 - q.x0 > 1e-3 && q.z1 - q.z0 > 1e-3);
    });
  return out;
}

const edgesOf = ({ x0, x1, z0, z1 }: Pad): Edge[] =>
  [[x0, z0, x1, z0], [x0, z1, x1, z1], [x0, z0, x0, z1], [x1, z0, x1, z1]].map(([ax, az, bx, bz]) => ({ ax, az, bx, bz, shared: false }));

type Crossing = { s: number; nx: number; nz: number };

/** Where a line on the plan goes into a pad and out of it, as metres along it, with the side's outward normal. */
function crossings(pad: Pad, a: Vec3, dx: number, dz: number, runM: number): [Crossing, Crossing] | null {
  let into: Crossing = { s: -Infinity, nx: 0, nz: 0 };
  let out: Crossing = { s: Infinity, nx: 0, nz: 0 };
  for (const [from, by, low, high, nx, nz] of [[a.x, dx, pad.x0, pad.x1, 1, 0], [a.z, dz, pad.z0, pad.z1, 0, 1]] as const) {
    if (Math.abs(by) < 1e-9) {
      if (from < low || from > high) return null;
      continue;
    }
    const near = (by > 0 ? low - from : high - from) / by;
    const far = (by > 0 ? high - from : low - from) / by;
    const sign = by > 0 ? -1 : 1;
    if (near > into.s) into = { s: near, nx: sign * nx, nz: sign * nz };
    if (far < out.s) out = { s: far, nx: -sign * nx, nz: -sign * nz };
  }
  return into.s < out.s && out.s > 0 && into.s < runM ? [into, out] : null;
}

type Level = { s0: number; s1: number; y: number };
/** A wall between two levels; `n` points off it, towards the lower one. */
type Wall = { nx: number; nz: number };

const SAME_LEVEL_M = 0.05;
const sameLevel = (a: number, b: number) => Math.abs(a - b) <= SAME_LEVEL_M;

/** What is under a hose from `a` to `b`: levels one after another, and the walls between them. */
function levelsUnder(a: Vec3, b: Vec3, dx: number, dz: number, runM: number, pads: readonly Pad[]) {
  // A pad that holds one of its ends at another height is not under this hose, and nobody goes down into a pit to cross it.
  const under = pads.filter((pad) =>
    !(onPad(pad, a, 0.05) && !sameLevel(pad.topM, a.y)) &&
    !(onPad(pad, b, 0.05) && !sameLevel(pad.topM, b.y)) &&
    (pad.topM > 0 || (onPad(pad, a) && sameLevel(pad.topM, a.y)) || (onPad(pad, b) && sameLevel(pad.topM, b.y))));
  const spans = under.flatMap((pad) => {
    const cut = runM > 1e-6 ? crossings(pad, a, dx, dz, runM) : null;
    return cut ? [{ topM: pad.topM, into: cut[0], out: cut[1] }] : [];
  });
  const cuts = [0, runM, ...spans.flatMap((s) => [s.into.s, s.out.s])].filter((s) => s >= 0 && s <= runM).sort((p, q) => p - q);
  const levels: Level[] = [];
  for (let i = 1; i < cuts.length; i++) {
    const [s0, s1] = [cuts[i - 1], cuts[i]];
    if (s1 - s0 < 1e-6) continue;
    const mid = (s0 + s1) / 2;
    const tops = spans.filter((s) => s.into.s <= mid && s.out.s >= mid).map((s) => s.topM);
    const y = tops.some((t) => t > 0) ? Math.max(...tops) : Math.min(0, ...tops);
    const before = levels.at(-1);
    if (before && sameLevel(before.y, y)) before.s1 = s1;
    else levels.push({ s0, s1, y });
  }
  if (!levels.length) levels.push({ s0: 0, s1: runM, y: a.y });
  // Its ends are where the document says, whatever stands there.
  if (!sameLevel(levels[0].y, a.y)) {
    const s = Math.min(0.4, (levels[0].s1 - levels[0].s0) / 3);
    levels.unshift({ s0: 0, s1: s, y: a.y });
    levels[1].s0 = s;
  } else levels[0].y = a.y;
  const last = levels.at(-1)!;
  if (!sameLevel(last.y, b.y)) {
    const s = Math.max(last.s0, runM - Math.min(0.4, (last.s1 - last.s0) / 3));
    last.s1 = s;
    levels.push({ s0: s, s1: runM, y: b.y });
  } else last.y = b.y;

  const walls = levels.slice(1).map((level, i): Wall => {
    const up = level.y > levels[i].y;
    const at = spans.flatMap((s) => [s.into, s.out]).find((c) => Math.abs(c.s - level.s0) < 1e-6);
    // Towards the lower side, whichever side of the pad this is.
    const n = at ?? { nx: -dx, nz: -dz };
    const sign = (n.nx * dx + n.nz * dz) * (up ? 1 : -1) <= 0 ? 1 : -1;
    return { nx: sign * n.nx, nz: sign * n.nz };
  });
  return { levels, walls };
}

/** The low wall round a roof, which a hose lies over. */
export const PARAPET_M = 0.32;
/** A step lower than this is a plinth: no parapet, no crew standing behind one. */
export const PARAPET_FROM_M = 1.2;

/** A fold is at most twice this wide, and leans at most `FOLD_LEAN_M` to one side of the hose's own line when the other has no room. */
const FOLD_REACH_M = 2;
const FOLD_LEAN_M = 3.3;
/** It keeps this far from what is beside it, and has at least this much to either side however narrow it is. */
const FOLD_CLEAR_M = 0.3;
const FOLD_LEAST_M = 0.25;
/** Two folds never lie closer than this along the hose. */
const FOLD_GAP_M = 0.3;

/** The room beside a place on the hose's line: metres free to its left and to its right. */
type Room = { left: number; right: number };

function roomBeside(p: { x: number; z: number }, d: Vec3, edges: readonly Edge[]): Room {
  const room = { left: FOLD_LEAN_M, right: FOLD_LEAN_M };
  for (const { ax, az, bx, bz, shared } of edges) {
    // Where the line across the hose meets this one, metres to the right.
    const [ex, ez] = [bx - ax, bz - az];
    const across = -d.z * ez - d.x * ex;
    if (Math.abs(across) < 1e-6) continue;
    const t = ((p.x - ax) * d.x + (p.z - az) * d.z) / -across;
    if (t < -0.02 || t > 1.02) continue;
    const m = (ax + ex * t - p.x) * -d.z + (az + ez * t - p.z) * d.x;
    const free = Math.max(0, (shared ? 0.5 : 1) * Math.abs(m) - FOLD_CLEAR_M);
    if (m > -1e-3) room.right = Math.min(room.right, free);
    if (m < 1e-3) room.left = Math.min(room.left, free);
  }
  return room;
}

/** `count` half waves, the first to `side`; `reach` is the part of the room they use; `round` widens their bends, 0 to 1. */
type Folds = { count: number; side: 1 | -1; reach: number; round: number; spreadM: number; room: readonly Room[] };

/** A folded stretch `lenM` long: how far along and how far aside it is at `t`, 0 to 1. */
function foldAt(t: number, lenM: number, f: Folds) {
  const edge = Math.min(0.5, 1.1 / Math.max(2.2, lenM + f.spreadM));
  const window = smooth(0, edge, t) * smooth(0, edge, 1 - t);
  const phase = Math.PI * f.count * t;
  const along = lenM * t + window * (f.spreadM * (t - 0.5) - (f.round * lenM * Math.sin(2 * phase)) / (2 * Math.PI * f.count));
  // The room where the bend lies, between two of the places where it was measured.
  const place = (lenM > 0 ? clamp(along / lenM, 0, 1) : t) * (f.room.length - 1);
  const [p, q] = [f.room[Math.floor(place)], f.room[Math.ceil(place)]];
  const left = p.left + (q.left - p.left) * (place % 1);
  const right = p.right + (q.right - p.right) * (place % 1);
  const half = clamp((left + right) / 2, FOLD_LEAST_M, FOLD_REACH_M);
  // Off the hose's own line only as far as it has to; in a gap narrower than itself, in the middle.
  const middle = left + right < 2 * half ? (right - left) / 2 : clamp(0, half - left, right - half);
  return { along, aside: window * f.reach * (middle + f.side * half * Math.sin(phase)) };
}

const FOLD_STEPS = 18;
function foldedLength(lenM: number, f: Folds) {
  const steps = f.count * FOLD_STEPS;
  let total = 0;
  let before = foldAt(0, lenM, f);
  for (let i = 1; i <= steps; i++) {
    const at = foldAt(i / steps, lenM, f);
    total += Math.hypot(at.along - before.along, at.aside - before.aside);
    before = at;
  }
  return total;
}

/** The folds that make a stretch `lenM` long hold `lenM + spareM` of hose: long lazy bends first, closer ones as there is more of it. */
function foldsFor(lenM: number, spareM: number, side: 1 | -1, room: readonly Room[]): Folds {
  // With no length to lie along, the folds spread a little past both couplings.
  const spreadM = Math.max(0, 1.6 - lenM);
  const most = Math.max(2, Math.floor((lenM + spreadM) / FOLD_GAP_M));
  const wanted = lenM + spareM;
  const folds: Folds = { count: Math.max(1, Math.round(lenM / 4.5)), side, reach: 1, round: clamp((0.8 * spareM) / Math.max(1, lenM), 0, 0.85), spreadM, room };
  while (folds.count < most && foldedLength(lenM, folds) < wanted) folds.count = Math.min(most, Math.ceil(folds.count * 1.15));
  // Closest folds already, and still hose to lay: they reach further out.
  while (folds.reach < 30 && foldedLength(lenM, folds) < wanted) folds.reach *= 1.25;
  let [low, high] = [0, folds.reach];
  for (let i = 0; i < 12; i++) {
    folds.reach = (low + high) / 2;
    const over = foldedLength(lenM, folds) - wanted;
    if (Math.abs(over) < 0.02) break;
    if (over < 0) low = folds.reach;
    else high = folds.reach;
  }
  return folds;
}

const quadratic = (p: number, q: number, r: number, t: number) => (1 - t) ** 2 * p + 2 * (1 - t) * t * q + t * t * r;

function cubic(p: Vec3, q: Vec3, r: Vec3, s: Vec3, t: number): Vec3 {
  const u = 1 - t;
  const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: a * p.x + b * q.x + c * r.x + d * s.x, y: a * p.y + b * q.y + c * r.y + d * s.y, z: a * p.z + b * q.z + c * r.z + d * s.z };
}

/** A direction from a heading and a pitch, in degrees. */
export function direction(headingDeg: number, pitchDeg = 0): Vec3 {
  const [h, p] = [rad(headingDeg), rad(pitchDeg)];
  return { x: Math.cos(p) * Math.cos(h), y: Math.sin(p), z: Math.cos(p) * Math.sin(h) };
}

const along = (p: Vec3, d: Vec3, m: number): Vec3 => ({ x: p.x + d.x * m, y: p.y + d.y * m, z: p.z + d.z * m });

/** The steepest a hose turns to meet a coupling that points elsewhere. */
const MOST_TURN_DEG = 70;

function trace(route: HoseRoute, spareM: number): HosePoint[] {
  const { a, b, outlet, hands } = route;
  const d = direction(route.headingDeg);
  const runM = Math.hypot(b.x - a.x, b.z - a.z);
  const { levels, walls } = levelsUnder(a, b, d.x, d.z, runM, route.pads);
  const lens = levels.map((l) => l.s1 - l.s0);

  const corners = walls.map((wall, i) => {
    const up = levels[i + 1].y > levels[i].y;
    const [low, high] = up ? [i, i + 1] : [i + 1, i];
    const riseM = levels[high].y - levels[low].y;
    const lipM = levels[high].y > 0 && riseM > PARAPET_FROM_M ? PARAPET_M : 0;
    return {
      ...wall, up, riseM, lipM, s: levels[i].s1, lowM: levels[low].y, highM: levels[high].y,
      footM: Math.min(0.6, riseM * 0.45, lens[low] * 0.45),
      topM: Math.min(lipM ? 0.95 : 0.5, lens[high] * 0.45),
    };
  });
  /** What the corner after (or before) level `i` takes of it. */
  const taken = (i: number, corner: number) => {
    const c = corners[corner];
    return c ? ((c.up ? corner + 1 : corner) === i ? c.topM : c.footM) : 0;
  };

  const leaveM = outlet ? Math.min(1.6, 0.42 * lens[0]) : 0;
  const riseM = hands ? Math.min(1.5, 0.42 * lens.at(-1)!) : 0;
  const stretches = levels.map((level, i) => ({
    from: level.s0 + (i ? taken(i, i - 1) : leaveM),
    to: level.s1 - (i < levels.length - 1 ? taken(i, i) : riseM),
    y: level.y,
  }));

  // What it does not need lies on its longest level stretch, rather on the street than on a roof.
  const lying = stretches.map((s) => s.to - s.from + (s.y > 1 ? 0 : 1.5));
  const folded = spareM > 0 ? lying.indexOf(Math.max(...lying)) : -1;
  const folds = folded < 0 ? null : foldsOn(stretches[folded]);
  function foldsOn({ from, to, y }: (typeof stretches)[number]) {
    const lenM = Math.max(0, to - from);
    const places = Math.max(2, Math.min(24, Math.ceil(lenM) + 1));
    const edges = [...route.beside, ...route.pads.filter((pad) => pad.topM !== 0 || y !== 0).flatMap(edgesOf)];
    const room = Array.from({ length: places }, (_, i) => {
      const s = clamp(from + (lenM * i) / (places - 1), 0, runM);
      return roomBeside({ x: a.x + d.x * s, z: a.z + d.z * s }, d, edges);
    });
    return foldsFor(lenM, spareM, route.side, room);
  }

  const startTurn = Math.tan(rad(clamp(route.startTurnDeg, -MOST_TURN_DEG, MOST_TURN_DEG)));
  const endTurn = Math.tan(rad(clamp(route.endTurnDeg, -MOST_TURN_DEG, MOST_TURN_DEG)));
  const startM = Math.min(2.4, 0.5 * lens[0]);
  const endM = Math.min(2.4, 0.5 * lens.at(-1)!);
  /** Aside, so that it leaves and reaches its couplings the way they point. */
  const bend = (s: number) => {
    const end = runM - s;
    return (s < startM ? startTurn * s * (1 - s / startM) ** 2 : 0) - (end < endM ? endTurn * end * (1 - end / endM) ** 2 : 0);
  };
  const at = (s: number, y: number, aside = 0): Vec3 => ({ x: a.x + d.x * s - d.z * aside, y, z: a.z + d.z * s + d.x * aside });

  const points: HosePoint[] = [];
  const put = (p: Vec3, ux: number, uy: number, uz: number) => {
    const before = points.at(-1);
    if (!before || distance(before, p) > 1e-4) points.push({ ...p, ux, uy, uz });
  };
  const flat = (p: Vec3) => put(p, 0, 1, 0);

  /** A level stretch from `from` to `to`, straight or in folds. */
  const lay = (from: number, to: number, y: number, lie: Folds | null) => {
    const lenM = Math.max(0, to - from);
    const steps = lie ? lie.count * FOLD_STEPS : Math.max(1, Math.min(240, Math.ceil(lenM / 0.4)));
    return Array.from({ length: steps + 1 }, (_, step) => {
      const f = lie ? foldAt(step / steps, lenM, lie) : { along: (lenM * step) / steps, aside: 0 };
      return at(from + f.along, y, f.aside + bend(clamp(from + f.along, 0, runM)));
    });
  };

  stretches.forEach((stretch, i) => {
    const to = Math.max(stretch.from, stretch.to);
    const level = lay(stretch.from, to, stretch.y, i === folded ? folds : null);

    if (i === 0 && outlet) {
      // Out of the truck's rear and down to the street.
      const first = level[0];
      const reach = distance(outlet, first);
      const next = level.find((p) => distance(first, p) > 1e-3) ?? along(first, d, 1);
      const tangent = along(first, { x: first.x - next.x, y: 0, z: first.z - next.z }, (0.4 * reach) / distance(first, next));
      for (let q = 0; q < 14; q++) {
        const t = q / 14;
        put(cubic(outlet, { ...outlet, x: outlet.x + 0.42 * reach }, tangent, first, t), 0, smooth(0.3, 1, t), 0);
      }
    }
    level.forEach(flat);

    const corner = corners[i];
    if (corner) {
      const { s, up, lowM, highM, footM, topM, lipM, nx, nz } = corner;
      const edgeM = highM + lipM;
      const overM = Math.min(0.28, topM * 0.35);
      const turnM = Math.min(0.24, corner.riseM * 0.3);
      const climb: { s: number; y: number; off: number }[] = [];
      for (let q = 0; q <= 6; q++) climb.push({ s: quadratic(-footM, 0, 0, q / 6), y: quadratic(lowM, lowM, lowM + footM, q / 6), off: q / 6 });
      for (let q = 0; q <= 5; q++) climb.push({ s: quadratic(0, 0, overM, q / 5), y: quadratic(edgeM - turnM, edgeM, edgeM, q / 5), off: 1 - q / 5 });
      if (lipM) for (let q = 1; q <= 6; q++) climb.push({ s: overM + ((topM - overM) * q) / 6, y: edgeM - lipM * smooth(0, 1, q / 6), off: 0 });
      if (!up) climb.reverse();
      for (const c of climb) {
        const m = Math.hypot(c.off, 1 - c.off) || 1;
        put(at(s + (up ? c.s : -c.s), c.y), (nx * c.off) / m, (1 - c.off) / m, (nz * c.off) / m);
      }
    }

    if (i === stretches.length - 1 && hands) {
      // Off the floor and up to the crew's hands.
      const from = points.at(-1)!;
      const back = points.at(-2) ?? along(from, d, -1);
      const reach = distance(from, hands.at);
      const step = Math.max(1e-6, distance(back, from));
      const leave = along(from, { x: from.x - back.x, y: 0, z: from.z - back.z }, (0.5 * reach) / step);
      const meet = along(hands.at, direction(hands.headingDeg, hands.pitchDeg), -0.36 * reach);
      for (let q = 1; q <= 14; q++) put(cubic(from, leave, meet, hands.at, q / 14), 0, 1 - smooth(0, 0.7, q / 14), 0);
    }
  });
  return points;
}

/** The hose from coupling to coupling, on the surfaces it touches. */
export function hosePath(route: HoseRoute): HosePoint[] {
  let path = trace(route, 0);
  let spareM = 0;
  // Twice: the bends at its ends are not quite as long once it has folds.
  for (let i = 0; i < 2; i++) {
    const missing = route.lengthM - pathLength(path);
    if (Math.abs(missing) < 0.05 || spareM + missing <= 0.05) break;
    spareM += missing;
    path = trace(route, spareM);
  }
  return path;
}

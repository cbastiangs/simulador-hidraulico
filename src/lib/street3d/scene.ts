import {
  BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, SRGBColorSpace, type Material,
} from "three";
import type { FittingKind } from "$hydraulics/references.ts";
import { mix, type Taken } from "$lib/canvas/lima.ts";
import { TRUCK_BACK_M } from "$lib/canvas/street-equipment.ts";
import type { NozzleArt } from "$lib/nozzle-art/types.ts";
import { distance, pathLength, type HosePoint, type Vec3 } from "$lib/geometry/hose3d.ts";
import { STREET, type Lay3d } from "$lib/geometry/lay3d.ts";
import { eyeOf, focalPx, axes, type Orbit, type Viewport } from "$lib/geometry/orbit.ts";
import type { Stream3d } from "$lib/geometry/stream3d.ts";
import { blocksBehind, cellsOf, FAR_WALL_Z, groundOf, hills, houseRow, plots, sites } from "./city.ts";
import { adapter, BEACONS, coupling, firefighter, truck, valve, wye } from "./equipment.ts";
import { lookOf, type Look } from "./look.ts";
import { nozzleSolid } from "./nozzle.ts";
import { HIDDEN, ropeGeometry, ropeLook, ropeMaterial, ropeShadow, type RopeKind, type RopeLook } from "./rope.ts";
import type { Stage } from "./stage.ts";

/**
 * What stands on the 3D stage (docs/UX.md §11). `show` is given the whole lay
 * and what water does in it, and rebuilds only the parts that differ, so a
 * dragged coupling moves its two hoses and nothing else.
 */

/** Water in a hose or a stream: metres and seconds from drop to drop, and the hydraulic segment whose clock it keeps. */
export type Flow = { gapM: number; seconds: number; stream: string; /** Drops already in the hoses before it. */ cycles: number };
export type Jet = { stream: Stream3d; flow: Flow; /** 0 sound to 1 broken. */ weakness: number; /** 0 straight to 1 wide. */ pattern: number };
/** Water falling out of an open outlet with nothing on it. */
export type Spill = { id: string; from: Vec3; headingDeg: number; levelM: number; flow: Flow };
/** What sits at a joint beside a plain coupling. */
export type JointGear = { placed: readonly FittingKind[]; adapter: { upIn: number; downIn: number; auto: boolean } | null; missing: boolean };

export type SceneState = {
  lay: Lay3d;
  night: boolean;
  floorM: number;
  /** Metres between two numbers on the road, and the number at the i-th. */
  ruler: { stepM: number; text: string[] };
  water: ReadonlyMap<string, Flow>;
  jets: ReadonlyMap<string, Jet>;
  spills: readonly Spill[];
  /** A line's place in outlet order, by nozzle id: its colour is taped to its nozzle. Empty with one line. */
  tapes: ReadonlyMap<string, number>;
  /** By the id of the hose before the joint. */
  gear: ReadonlyMap<string, JointGear>;
  arts: ReadonlyMap<string, NozzleArt>;
  chosenHose: string | null;
  hoveredHose: string | null;
  phone: boolean;
  /** Reduced motion: hoses and streams without their moving drops. */
  still: boolean;
};

export type Street = {
  show(state: SceneState): void;
  /** Sizes and turns what depends on where it is seen from; call when the camera or the view changes. */
  see(orbit: Orbit, view: Viewport): void;
  /** Moves the water on; true while any moves. */
  flow(seconds: number): boolean;
  dispose(): void;
};

const rad = (deg: number) => (deg * Math.PI) / 180;
/** The side view's hose width in px (Canvas.svelte, `hoseWidth`), as a radius. */
const leastRadiusPx = (diameterIn: number, phone: boolean) => ((phone ? 4.6 : 5.2) * (1 + (diameterIn - 1.5) * 0.45)) / 2;
const OUTLINE_PX = 1.7;
const HALO_PX = 3.4;
const METRES_PER_INCH = 0.0254;
/** Drawn after the street, in this order: what it hides of the lay, then the lay. */
const ORDER = { hidden: 1, lay: 2 } as const;
/** Fittings are drawn as thick as their hose; a nozzle at most this many times its size, or it dwarfs its crew. */
const MOST_NOZZLE = 2.3;

/** A flat round patch that fades to nothing at its edge. */
function patchGeometry(radii: readonly [number, number][], sides = 28) {
  const position: number[] = [0, 0, 0];
  const colour: number[] = [1, 1, 1, radii[0][1]];
  const index: number[] = [];
  radii.forEach(([r, a], i) => {
    for (let j = 0; j < sides; j++) {
      const t = (j / sides) * Math.PI * 2;
      position.push(Math.cos(t) * r, 0, Math.sin(t) * r);
      colour.push(1, 1, 1, a);
      const [p, q] = [1 + i * sides + j, 1 + i * sides + ((j + 1) % sides)];
      if (!i) index.push(0, q, p);
      else index.push(p - sides, q - sides, q, p - sides, q, p);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(colour), 4));
  g.setIndex(index);
  return g;
}

const bare = (points: readonly Vec3[]): HosePoint[] => points.map((p) => ({ ...p, ux: 0, uy: 0, uz: 0 }));

export function createStreet(stage: Stage, redraw: () => void): Street {
  const root = new Group();
  stage.scene.add(root);
  const solid = new MeshLambertMaterial({ vertexColors: true });
  const glow = new MeshBasicMaterial({ vertexColors: true });
  const hidden = new MeshBasicMaterial({ vertexColors: true, ...HIDDEN });
  const lamplight = fading("#FFD27A");
  const shadow = ropeShadow();
  const shared = { coupling: coupling(), valve: valve(), puddle: patchGeometry([[0.4, 0.75], [0.8, 0.6], [1, 0]]), pool: patchGeometry([[0.25, 0.32], [0.6, 0.14], [1, 0]]) };

  let state: SceneState | null = null;
  let look: Look = lookOf(false);
  let orbit: Orbit | null = null;
  let view: Viewport = { width: 1, height: 1 };
  let shaded = "";
  /** How far the camera was when the shadows were worked out: equipment is drawn larger from further away. */
  let shadedFrom = 0;
  let reshading: ReturnType<typeof setTimeout> | undefined;

  /* --------------------------------------------------------------- parts */

  /**
   * One thing on the street: rebuilt when its key changes. Its materials stay
   * with it, because a new one is compiled again, in the middle of a drag.
   */
  type Part = { key: string; object: Object3D; paints: Map<string, { material: Material; look: RopeLook | null }> };
  const parts = new Map<string, Part>();
  /** Objects whose size or place follows the camera. */
  const followers = new Map<Object3D, () => void>();
  /** Every rope's look with its water, by part. */
  const running = new Map<string, { look: RopeLook; flow: Flow }[]>();
  /** Drops gone by, per hydraulic segment: a change of flow bends the count, it never jumps. */
  const clocks = new Map<string, number>();

  function takeDown(object: Object3D) {
    object.traverse((o) => {
      followers.delete(o);
      if (o instanceof Mesh && !Object.values(shared).includes(o.geometry)) o.geometry.dispose();
    });
    object.removeFromParent();
  }
  function part(name: string, key: string, build: (own: Part) => Object3D | null, parent: Object3D = root) {
    const old = parts.get(name);
    if (old?.key === key) return;
    if (old) takeDown(old.object);
    running.delete(name);
    const own: Part = { key, object: new Group(), paints: old?.paints ?? new Map() };
    own.object = build(own) ?? own.object;
    parts.set(name, own);
    parent.add(own.object);
  }
  function gone(name: string) {
    const { object, paints } = parts.get(name)!;
    takeDown(object);
    for (const { material } of paints.values()) {
      if ("map" in material && material.map instanceof CanvasTexture) material.map.dispose();
      material.dispose();
    }
    parts.delete(name);
    running.delete(name);
  }
  /** Takes away the parts of a kind that were not asked for again. */
  function sweep(kind: RegExp, seen: ReadonlySet<string>) {
    for (const name of [...parts.keys()]) if (kind.test(name) && !seen.has(name)) gone(name);
  }

  function fading(hex: string) {
    return new MeshBasicMaterial({ vertexColors: true, color: hex, transparent: true, depthWrite: false });
  }
  /** A flat colour of a part's own, with or without a soft edge. */
  function paint(own: Part, role: string, hex: string, soft = true) {
    const material = own.paints.get(role)?.material ?? (soft ? fading(hex) : new MeshBasicMaterial());
    own.paints.set(role, { material, look: null });
    (material as MeshBasicMaterial).color.set(hex);
    return material as MeshBasicMaterial;
  }
  /** A hose's or a stream's material and what it looks like now. */
  function rope(own: Part, role: string, kind: RopeKind, hex: string, leastPx = 0, morePx = 0) {
    let made = own.paints.get(role);
    if (!made?.look) {
      const fresh = ropeLook(leastPx, morePx);
      own.paints.set(role, (made = { material: ropeMaterial(kind, hex, fresh, stage.perPx), look: fresh }));
    }
    const { material, look: now } = made as { material: MeshBasicMaterial; look: RopeLook };
    material.color.set(hex);
    now.leastPx.value = leastPx;
    now.morePx.value = morePx;
    return { material, look: now };
  }

  function mesh(geometry: BufferGeometry, material: Material = solid, { casts = false, takes = false, order = 0 } = {}) {
    const m = new Mesh(geometry, material);
    m.castShadow = casts;
    m.receiveShadow = takes;
    m.renderOrder = order;
    return m;
  }
  /** A part of the lay: drawn over the street, and faint where the street hides it. */
  function ofLay(geometry: BufferGeometry, material: Material = solid, through: Material = hidden) {
    const m = mesh(geometry, material, { casts: true, order: ORDER.lay });
    m.add(mesh(geometry, through, { order: ORDER.hidden }));
    return m;
  }
  const lit = (made: { solid: BufferGeometry; lit: BufferGeometry | null }, shades: { casts?: boolean; takes?: boolean } = {}) => {
    const g = new Group();
    g.add(mesh(made.solid, solid, shades));
    if (made.lit) g.add(mesh(made.lit, glow));
    return g;
  };

  const depthOf = (p: Vec3) => {
    if (!orbit) return 1;
    const [eye, f] = [eyeOf(orbit), axes(orbit.yawDeg, orbit.pitchDeg).forward];
    return Math.max(0.05, (p.x - eye.x) * f.x + (p.y - eye.y) * f.y + (p.z - eye.z) * f.z);
  };
  /** A hose's radius as it is drawn at a place, metres. */
  const girthAt = (p: Vec3, diameterIn: number) =>
    Math.max((diameterIn * METRES_PER_INCH) / 2, (leastRadiusPx(diameterIn, state?.phone ?? false) * depthOf(p)) / focalPx(view));

  /** A fitting as thick as its hose, resting on what is under it. `ringM` is its own radius at the hose; `alongM` moves it down the line, in its own size. */
  function fitting(geometry: BufferGeometry, at: Vec3, headingDeg: number, diameterIn: number, { ringM = 0.045, alongM = 0 } = {}) {
    const m = ofLay(geometry);
    const r = rad(headingDeg);
    m.rotation.y = -r;
    followers.set(m, () => {
      const girth = girthAt(at, diameterIn);
      const scale = Math.max(1, (girth * 1.06) / ringM);
      m.scale.setScalar(scale);
      m.position.set(at.x + Math.cos(r) * alongM * scale, at.y + Math.max(girth, ringM * scale), at.z + Math.sin(r) * alongM * scale);
    });
    return m;
  }

  /* ---------------------------------------------------------------- city */

  /** Metres of the street that the lay needs on one side of the road. */
  function takenOn(lay: Lay3d, jets: SceneState["jets"], side: Side): Taken[] {
    const off = side === "near" ? (z: number) => z < STREET.wallZ - 0.1 : (z: number) => z > FAR_WALL_Z + 0.1;
    const spans: Taken[] = lay.pads.filter((p) => off(p.z0) || off(p.z1)).map((p) => ({ fromM: p.x0 - 0.25, toM: p.x1 + 0.25 }));
    const mark = (p: Vec3, by: number) => {
      if (off(p.z) && !lay.pads.some((pad) => p.x > pad.x0 && p.x < pad.x1)) spans.push({ fromM: p.x - by, toM: p.x + by });
    };
    for (const h of lay.hoses) h.path.forEach((p) => mark(p, 1));
    for (const n of lay.nozzles) mark(n.at, 1.5);
    for (const { stream } of jets.values()) for (const p of stream.points) if (p.y < 15) mark(p, 1.6);
    const out: Taken[] = [];
    for (const s of spans.sort((a, b) => a.fromM - b.fromM)) {
      const last = out.at(-1);
      // Whole half metres, so that a small move does not rebuild the block.
      const [fromM, toM] = [Math.floor(s.fromM * 2) / 2, Math.ceil(s.toM * 2) / 2];
      if (last && fromM < last.toM + 1.5) last.toM = Math.max(last.toM, toM);
      else out.push({ fromM, toM });
    }
    return out;
  }

  const SIDES = ["near", "far"] as const;
  type Side = (typeof SIDES)[number];
  /** A row of houses that the eye is behind, or in, is cut off just over the ground. */
  const cut: Record<Side, boolean> = { near: false, far: true };
  function cutRows() {
    if (!orbit) return false;
    const { z } = eyeOf(orbit);
    const next = { near: z < STREET.wallZ + 1, far: z > FAR_WALL_Z - 1 };
    const turned = next.near !== cut.near || next.far !== cut.far;
    Object.assign(cut, next);
    return turned;
  }
  const whole: Record<Side, Group> = { near: new Group(), far: new Group() };
  const lots: Record<Side, Group> = { near: new Group(), far: new Group() };
  root.add(...SIDES.flatMap((side) => [whole[side], lots[side]]));

  function city(s: SceneState) {
    const xs = [0, ...s.lay.couplings.map((c) => c.at.x), ...[...s.jets.values()].map((j) => j.stream.land.x)];
    const step = 60;
    const from = Math.floor((Math.min(...xs) - 150) / step) * step;
    const to = Math.ceil((Math.max(...xs) + 170) / step) * step;
    const theme = String(s.night);
    part("hills", theme, () => lit(hills(look)));
    // No tree or lamp over a hose, nor in front of a house that a line climbs.
    const clear = (x: number, z: number) =>
      !s.lay.pads.some((p) => x > p.x0 - 5 && x < p.x1 + 5) && !s.lay.hoses.some((h) => h.path.some((p) => Math.hypot(p.x - x, p.z - z) < 2));
    for (const side of SIDES) {
      whole[side].visible = !cut[side];
      lots[side].visible = cut[side];
      const seen = new Set<string>();
      const kind = cut[side] ? "lots" : "row";
      for (const [i, cell] of cellsOf(side, from, to, takenOn(s.lay, s.jets, side), clear)) {
        const name = `${kind} ${side} ${i}`;
        seen.add(name);
        part(name, `${theme} ${cell.key}`, () => {
          if (cut[side]) return mesh(plots(look, side, cell));
          const made = houseRow(look, side, cell);
          const g = lit(made, { takes: true });
          if (s.night)
            for (const [x, y, z] of made.lamps) {
              const pool = mesh(shared.pool, lamplight, { order: 1 });
              pool.position.set(x, y, z);
              pool.scale.setScalar(7);
              g.add(pool);
            }
          return g;
        }, cut[side] ? lots[side] : whole[side]);
      }
      sweep(new RegExp(`^${kind} ${side} `), seen);
      if (!cut[side]) part(`blocks ${side}`, `${theme} ${from} ${to}`, () => lit(blocksBehind(look, side, from, to)), whole[side]);
    }
    part("ground", `${theme} ${JSON.stringify(s.lay.pads.filter((p) => p.topM < 0))}`, () => mesh(groundOf(look, s.lay.pads), solid, { takes: true }));
    const walls = s.lay.hoses.flatMap((h) => h.path.filter((p) => Math.hypot(p.ux, p.uz) > 0.5).map((p) => [Math.round(p.x * 5) / 5, 0, Math.round(p.z * 5) / 5] as const));
    const climbs = [...new Map(walls.map((w) => [w.join(), w])).values()];
    part("sites", `${theme} ${s.floorM} ${JSON.stringify([s.lay.pads, climbs])}`, () =>
      s.lay.pads.length ? lit(sites(look, s.lay.pads, s.floorM, climbs), { casts: true, takes: true }) : null);
  }

  /* --------------------------------------------------------------- ruler */

  /** Lines across the road and their numbers, painted to be read from where the camera is. */
  function ruler(s: SceneState) {
    const reach = Math.max(0, ...s.lay.couplings.map((c) => c.at.x), ...[...s.jets.values()].map((j) => j.stream.land.x));
    const count = Math.min(s.ruler.text.length - 1, Math.ceil(reach / s.ruler.stepM) + 1);
    const quarter = orbit ? ((Math.round(orbit.yawDeg / 90) % 4) + 4) % 4 : 0;
    const key = `${s.night} ${s.ruler.stepM} ${s.ruler.text.slice(0, count + 1).join()} ${quarter} ${JSON.stringify(s.lay.pads.filter((p) => p.topM < 0))}`;
    part("ruler", key, (own) => {
      const g = new Group();
      const { kerbZ, farKerbZ } = STREET;
      const position: number[] = [];
      const index: number[] = [];
      const strip = (x: number, z0: number, z1: number, w: number) => {
        if (s.lay.pads.some((p) => p.topM < 0 && x > p.x0 - 0.3 && x < p.x1 + 0.3 && p.z1 > z0 && p.z0 < z1)) return;
        const n = position.length / 3;
        for (const [a, b] of [[x - w, z1], [x + w, z1], [x + w, z0], [x - w, z0]]) position.push(a, 0.014, b);
        index.push(n, n + 1, n + 2, n, n + 2, n + 3);
      };
      for (let i = 1; i <= count; i++) {
        const x = i * s.ruler.stepM;
        strip(x, kerbZ, farKerbZ, 0.05);
        strip(x - s.ruler.stepM / 2, farKerbZ - 0.7, farKerbZ, 0.05);
        strip(x - s.ruler.stepM / 2, kerbZ, kerbZ + 0.5, 0.05);
      }
      const lines = new BufferGeometry();
      lines.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
      lines.setIndex(index);
      g.add(mesh(lines, paint(own, "lines", mix(look.road, look.mark, s.night ? 0.42 : 0.5), false)));

      // The numbers, all on one sheet.
      const [w, h] = [150, 84];
      const sheet = document.createElement("canvas");
      const across = 6;
      const down = Math.max(1, Math.ceil(count / across));
      [sheet.width, sheet.height] = [w * across, h * down];
      const pen = sheet.getContext("2d");
      if (!pen || !count) return g;
      const write = () => {
        pen.clearRect(0, 0, sheet.width, sheet.height);
        pen.font = `700 76px "National Park", sans-serif`;
        pen.textAlign = "center";
        pen.textBaseline = "middle";
        pen.fillStyle = look.mark;
        for (let i = 1; i <= count; i++) pen.fillText(s.ruler.text[i], (((i - 1) % across) + 0.5) * w, (Math.floor((i - 1) / across) + 0.54) * h, w - 8);
      };
      write();
      const texture = new CanvasTexture(sheet);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 8;
      const place: number[] = [];
      const uv: number[] = [];
      const faces: number[] = [];
      // Right and up of the numbers, on the road, as the camera has them.
      const [rx, rz, ux, uz] = [[1, 0, 0, -1], [0, -1, -1, 0], [-1, 0, 0, 1], [0, 1, 1, 0]][quarter];
      const tall = 1.25;
      const wide = (tall * w) / h;
      const z = quarter === 2 ? kerbZ + 0.95 : farKerbZ - 0.95;
      for (let i = 1; i <= count; i++) {
        const x = i * s.ruler.stepM + (quarter % 2 ? 0 : (quarter === 2 ? -1 : 1) * (wide / 2 + 0.05));
        const n = place.length / 3;
        for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
          place.push(x + rx * a * wide + ux * b * tall, 0.02, z + rz * a * wide + uz * b * tall);
          uv.push((((i - 1) % across) + 0.5 + a) / across, 1 - (Math.floor((i - 1) / across) + 0.5 - b) / down);
        }
        faces.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      const numbers = new BufferGeometry();
      numbers.setAttribute("position", new BufferAttribute(new Float32Array(place), 3));
      numbers.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
      numbers.setIndex(faces);
      const ink = own.paints.get("ink")?.material as MeshBasicMaterial | undefined ?? new MeshBasicMaterial({ transparent: true, depthWrite: false });
      own.paints.set("ink", { material: ink, look: null });
      ink.map?.dispose();
      ink.map = texture;
      g.add(mesh(numbers, ink, { order: 1 }));
      // The street's own lettering may still be loading.
      if (!document.fonts.check(`700 76px "National Park"`))
        document.fonts.load(`700 76px "National Park"`).then(() => {
          if (!g.parent) return;
          write();
          texture.needsUpdate = true;
          redraw();
        }).catch(() => {});
      return g;
    });
  }

  /* ----------------------------------------------------------- equipment */

  const sameLine = (a: { line: readonly string[] }, b: { line: readonly string[] }) => a.line.join("/") === b.line.join("/");
  const samePlace = (p: Vec3, q: Vec3) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 1e-6;

  function equipment(s: SceneState) {
    const theme = String(s.night);
    part("truck", `${theme} ${JSON.stringify(s.lay.ports.map((p) => p.at))}`, (own) => {
      const g = new Group();
      const body = mesh(truck(look, s.lay.ports.map((p) => p.at)), solid, { casts: true, takes: true });
      body.position.x = -TRUCK_BACK_M;
      const crew = mesh(firefighter(look, "pump"), solid, { casts: true });
      crew.position.set(-TRUCK_BACK_M - 2.44, 0, 1.22 + 0.62);
      crew.rotation.y = rad(90);
      g.add(body, crew);
      if (s.night)
        for (const { x, colour } of BEACONS) {
          const halo = mesh(shared.pool, paint(own, colour, colour));
          halo.position.set(x - TRUCK_BACK_M, 3.13, 0);
          halo.scale.setScalar(2.4);
          g.add(halo);
        }
      return g;
    });

    const seen = new Set<string>();
    const add = (name: string, key: unknown, build: () => Object3D) => {
      seen.add(name);
      part(name, JSON.stringify([s.night, key]), build);
    };
    s.lay.couplings.forEach((c, i) => {
      if (s.lay.wyes.some((w) => samePlace(w.at, c.at))) return;
      const hose = s.lay.hoses[i];
      const next = s.lay.hoses.find((h, j) => j > i && sameLine(h, c) && samePlace(h.from, c.at));
      const gear = s.gear.get(c.id);
      const valves = gear?.placed.includes("valve") ?? false;
      // At a nozzle only a valve shows; its reducer is part of what it is held by.
      if (!next && !valves) return;
      add(`joint ${c.id}`, [c.at, c.headingDeg, hose.diameterIn, next?.diameterIn, gear], () => {
        const g = new Group();
        const thick = Math.max(hose.diameterIn, next?.diameterIn ?? 0);
        const on = (geometry: BufferGeometry, by = {}, size = thick) => g.add(fitting(geometry, c.at, c.headingDeg, size, by));
        const taper = next && gear?.adapter;
        if (next && gear?.missing) {
          // Two couplings that do not fit: they stay apart.
          on(shared.coupling, { alongM: -0.16 }, hose.diameterIn);
          on(shared.coupling, { alongM: 0.16 }, next.diameterIn);
        } else if (taper) on(adapter(taper.upIn, taper.downIn, taper.auto), { ringM: 0.022 + thick * 0.0165 });
        else if (!valves) on(shared.coupling);
        if (valves) on(shared.valve, { alongM: taper ? 0.3 : 0 });
        return g;
      });
    });
    for (const w of s.lay.wyes) {
      const feed = s.lay.hoses.findLast((h) => sameLine(h, w))?.diameterIn ?? 2.5;
      const outlets = w.outlets.map((o) => ({ angleDeg: o.headingDeg - w.headingDeg, open: o.open, empty: o.empty }));
      add(`wye ${w.id}`, [w.at, w.headingDeg, feed, outlets], () => fitting(wye(outlets), w.at, w.headingDeg, Math.min(feed, 2.5)));
    }
    for (const n of s.lay.nozzles) {
      const { specId, design, kind, open } = n.nozzle;
      const art = (specId && s.arts.get(specId)) || null;
      const order = s.tapes.get(n.id);
      const tape = order === undefined ? null : look.lines[order % look.lines.length];
      const lies = design === "open-end";
      add(`nozzle ${n.id}`, [!!art, tape, n.at, n.hands, n.headingDeg, n.aimDeg, specId, design, kind, open], () => {
        const g = new Group();
        const body = ofLay(nozzleSolid(n.nozzle, art, open, tape));
        body.rotation.order = "YZX";
        body.rotation.y = -rad(n.headingDeg);
        const hose = s.lay.hoses.findLast((h) => sameLine(h, n));
        followers.set(body, () => {
          const at = lies ? n.at : n.hands;
          const girth = girthAt(at, hose?.diameterIn ?? 1.5);
          const scale = Math.min(lies ? Infinity : MOST_NOZZLE, Math.max(1, girth / 0.024));
          body.scale.setScalar(scale);
          body.position.set(at.x, at.y + (lies ? Math.max(girth, 0.042 * scale) : 0), at.z);
        });
        g.add(body);
        if (!lies) {
          body.rotation.z = rad(n.aimDeg);
          const crew = ofLay(firefighter(look, "nozzle"));
          crew.position.set(n.at.x, n.at.y, n.at.z);
          crew.rotation.y = -rad(n.headingDeg);
          g.add(crew);
        }
        return g;
      });
    }
    sweep(/^(joint|wye|nozzle) /, seen);
  }

  /* --------------------------------------------------------------- water */

  const DRY: Flow = { gapM: 0, seconds: 0, stream: "", cycles: 0 };
  function flows(name: string, flow: Flow, shine: number) {
    for (const one of running.get(name) ?? []) {
      one.flow = flow;
      one.look.gapM.value = flow.gapM;
      one.look.shine.value = state?.still ? 0 : shine;
    }
  }

  const samePath = (a: readonly HosePoint[], b: readonly HosePoint[]) =>
    a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y && p.z === b[i].z && p.uy === b[i].uy);
  /** How each hose was last laid, and how many times that changed. */
  const laid = new Map<string, { path: readonly HosePoint[]; times: number }>();

  function hoses(s: SceneState) {
    const seen = new Set<string>();
    for (const h of s.lay.hoses) {
      const name = `hose ${h.id}`;
      seen.add(name);
      const old = laid.get(name);
      const times = !old ? 0 : samePath(old.path, h.path) ? old.times : old.times + 1;
      laid.set(name, { path: h.path, times });
      part(name, `${times} ${s.night} ${s.phone} ${h.diameterIn}`, (own) => {
        const g = new Group();
        const least = leastRadiusPx(h.diameterIn, s.phone);
        const geometry = ropeGeometry(h.path, (h.diameterIn * METRES_PER_INCH) / 2);
        const hose = rope(own, "hose", "hose", look.hose, least);
        const body = ofLay(geometry, hose.material, rope(own, "hidden", "hidden", look.hose, least).material);
        body.receiveShadow = true;
        body.customDepthMaterial = shadow;
        g.add(body);
        g.add(mesh(geometry, rope(own, "edge", "outline", look.plate, least, OUTLINE_PX).material, { order: ORDER.lay }));
        g.add(mesh(geometry, rope(own, "halo", "outline", look.ink, least, OUTLINE_PX + HALO_PX).material, { order: ORDER.lay }));
        g.traverse((m) => (m.frustumCulled = false));
        running.set(name, [{ look: hose.look, flow: DRY }]);
        return g;
      });
      const own = parts.get(name)!;
      const [ring, chosen] = [own.paints.get("halo")!.material, s.chosenHose === h.id];
      own.object.children[2].visible = chosen || s.hoveredHose === h.id;
      ring.transparent = !chosen;
      ring.opacity = chosen ? 1 : 0.4;
      flows(name, s.water.get(h.id) ?? DRY, 0.75);
    }
    sweep(/^hose /, seen);
    for (const name of laid.keys()) if (!seen.has(name)) laid.delete(name);
  }

  function puddle(own: Part, at: Vec3, radius: number) {
    const m = mesh(shared.puddle, paint(own, "puddle", mix(look.road, look.water, 0.55)), { order: 2 });
    m.position.set(at.x, at.y + 0.025, at.z);
    m.scale.setScalar(radius);
    return m;
  }

  function streams(s: SceneState) {
    const seen = new Set<string>();
    for (const [id, { stream, weakness, pattern, flow }] of s.jets) {
      const name = `jet ${id}`;
      seen.add(name);
      part(name, JSON.stringify([s.night, s.phone, weakness.toFixed(2), pattern, stream.points[0], stream.points[1], stream.top, stream.land]), (own) => {
        const g = new Group();
        const lengthM = pathLength(stream.points);
        const halfM = 0.17 * (1 - 0.4 * weakness);
        /** From the tip's own bore to what a stream spreads to. */
        const core = (m: number) => 0.022 + (halfM - 0.022) * (1 - Math.exp(-m / 9));
        const water = rope(own, "core", "core", look.water, (s.phone ? 1.5 : 1.7) * (1 - 0.4 * weakness));
        water.material.opacity = 1 - 0.45 * pattern;
        for (const piece of brokenPieces(stream.points, weakness, 4 * halfM)) {
          const geometry = ropeGeometry(bare(piece.points), (m) => core(piece.fromM + m), 9);
          // Its drops keep their place along the whole stream.
          const run = geometry.getAttribute("run") as BufferAttribute;
          for (let i = 0; i < run.count; i++) run.setX(i, run.getX(i) + piece.fromM);
          g.add(mesh(geometry, water.material, { order: 4 }));
        }
        const spray = rope(own, "spray", "spray", "#FFFFFF").material;
        spray.opacity = look.spray;
        const growth = 0.02 + 0.16 * pattern + 0.02 * weakness;
        g.add(mesh(ropeGeometry(bare(stream.points), (m) => core(m) * 1.3 + growth * m, 16), spray, { order: 5 }));
        const wide = 0.1 + growth * lengthM;
        const { land, wall } = stream;
        if (wall) g.add(mesh(ropeGeometry(bare([0, 0.3, 0.6, 0.9].map((k) => ({ x: land.x, y: land.y - k, z: land.z + 0.12 * k }))), (m) => 0.35 + 0.5 * m, 14), spray, { order: 5 }));
        else {
          g.add(puddle(own, land, Math.max(1.6, 1.5 * wide)));
          g.add(mesh(ropeGeometry(bare([0, 0.12, 0.3, 0.5, 0.75].map((y) => ({ ...land, y: land.y + y }))), (m) => Math.max(0.5, wide * 0.8) * (0.5 + m), 16), spray, { order: 5 }));
        }
        for (const m of g.children) m.frustumCulled = false;
        running.set(name, [{ look: water.look, flow }]);
        return g;
      });
      flows(name, flow, 0.8);
    }
    for (const { id, from, headingDeg, levelM, flow } of s.spills) {
      const name = `spill ${id}`;
      seen.add(name);
      part(name, JSON.stringify([s.night, from, headingDeg, levelM]), (own) => {
        const g = new Group();
        const d = { x: Math.cos(rad(headingDeg)), z: Math.sin(rad(headingDeg)) };
        const fallM = from.y - levelM;
        const outM = 1.1 + 0.7 * fallM;
        const points = Array.from({ length: 11 }, (_, i): Vec3 => {
          const t = i / 10;
          return { x: from.x + d.x * (0.22 + outM * t), y: from.y + 0.5 * t * (1 - t) - fallM * t * t, z: from.z + d.z * (0.22 + outM * t) };
        });
        const water = rope(own, "core", "core", look.water, 2.2);
        g.add(mesh(ropeGeometry(bare(points), (a) => 0.045 + 0.05 * a, 9), water.material, { order: 4 }), puddle(own, { ...points[10], y: levelM }, 1.3));
        running.set(name, [{ look: water.look, flow }]);
        return g;
      });
      flows(name, flow, 0.6);
    }
    sweep(/^(jet|spill) /, seen);
  }

  /** A weak stream's core: whole near the tip, then pieces further and further apart (canvas/stream.ts, `brokenCore`). */
  function brokenPieces(points: readonly Vec3[], weakness: number, unit: number) {
    const at = [0];
    for (let i = 1; i < points.length; i++) at.push(at[i - 1] + distance(points[i - 1], points[i]));
    const length = at[at.length - 1];
    const cutOut = (from: number, to: number) => {
      const place = (m: number): Vec3 => {
        const i = Math.max(1, at.findIndex((a) => a >= m));
        const t = (m - at[i - 1]) / (at[i] - at[i - 1] || 1);
        const [p, q] = [points[i - 1], points[i]];
        return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t };
      };
      return { fromM: from, points: [place(from), ...points.filter((_, i) => at[i] > from + 1e-6 && at[i] < to - 1e-6), place(to)] };
    };
    if (weakness < 0.01) return [cutOut(0, length)];
    const sound = length * (1 - 0.8 * weakness);
    const pieces = [cutOut(0, sound)];
    for (let done = sound; done < length && pieces.length < 80; ) {
      const along = (done - sound) / (length - sound || 1);
      const from = done + unit * (0.7 + 1.5 * along * weakness);
      const to = from + unit * (0.15 + 1.9 * (1 - along));
      if (from < length) pieces.push(cutOut(from, Math.min(length, to)));
      done = to;
    }
    return pieces;
  }

  return {
    show(next) {
      if (state?.night !== next.night) {
        look = lookOf(next.night);
        stage.setLook(look);
      }
      state = next;
      cutRows();
      city(next);
      ruler(next);
      equipment(next);
      hoses(next);
      streams(next);
      for (const place of followers.values()) place();
      // Shadows only when what casts them moved.
      const casts = JSON.stringify([next.lay.pads, next.lay.couplings.map((c) => c.at), next.lay.hoses.map((h) => h.path[h.path.length >> 1]), next.lay.nozzles.map((n) => [n.at, n.headingDeg]), next.lay.wyes.map((w) => w.at), next.night]);
      if (casts !== shaded) {
        shaded = casts;
        shadedFrom = orbit?.distanceM ?? 0;
        const at = [{ x: -TRUCK_BACK_M - 10, y: 3.2, z: 2 }, ...next.lay.couplings.map((c) => ({ ...c.at, y: c.at.y + 2 })), ...next.lay.pads.flatMap((p) => [{ x: p.x0, y: p.topM, z: p.z0 }, { x: p.x1, y: p.topM, z: p.z1 }])];
        const least = (k: keyof Vec3) => Math.min(...at.map((p) => p[k]));
        const most = (k: keyof Vec3) => Math.max(...at.map((p) => p[k]));
        stage.shade({ min: { x: least("x"), y: Math.min(0, least("y")), z: least("z") }, max: { x: most("x"), y: most("y"), z: most("z") } });
      }
      stage.draw();
    },
    see(next, size) {
      orbit = next;
      view = size;
      const turned = cutRows();
      if (state) {
        if (turned) city(state);
        ruler(state);
      }
      for (const place of followers.values()) place();
      // Shadows follow once the camera rests.
      if (shadedFrom && Math.abs(Math.log(next.distanceM / shadedFrom)) > 0.1) {
        clearTimeout(reshading);
        reshading = setTimeout(() => {
          shadedFrom = next.distanceM;
          stage.reshade();
        }, 120);
      }
    },
    flow(seconds) {
      if (state?.still) return false;
      const rates = new Map<string, number>();
      for (const ropes of running.values()) for (const { flow } of ropes) if (flow.seconds > 0) rates.set(flow.stream, 1 / flow.seconds);
      for (const [stream, rate] of rates) clocks.set(stream, ((clocks.get(stream) ?? 0) + seconds * rate) % 1);
      for (const ropes of running.values()) for (const { look: now, flow } of ropes) now.phase.value = flow.cycles - (clocks.get(flow.stream) ?? 0);
      return rates.size > 0;
    },
    dispose() {
      clearTimeout(reshading);
      for (const name of [...parts.keys()]) gone(name);
      for (const g of Object.values(shared)) g.dispose();
      for (const m of [solid, glow, hidden, lamplight, shadow]) m.dispose();
      root.removeFromParent();
    },
  };
}

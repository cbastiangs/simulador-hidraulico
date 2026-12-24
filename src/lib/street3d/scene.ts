import { BufferAttribute, BufferGeometry, CanvasTexture, Group, MeshBasicMaterial, SRGBColorSpace, type Object3D } from "three";
import type { FittingKind } from "$hydraulics/references.ts";
import { mix, type Taken } from "$lib/canvas/lima.ts";
import { TRUCK_BACK_M } from "$lib/canvas/street-equipment.ts";
import type { NozzleArt } from "$lib/nozzle-art/types.ts";
import type { HosePoint, Vec3 } from "$lib/geometry/hose3d.ts";
import { STREET, type Lay3d } from "$lib/geometry/lay3d.ts";
import { eyeOf, type Orbit, type Viewport } from "$lib/geometry/orbit.ts";
import { blocksBehind, cellsOf, FAR_WALL_Z, groundOf, hills, houseRow, plots, sites } from "./city.ts";
import { adapter, coupling, valve, wye } from "./equipment.ts";
import { crewWith, fitting, truckAt } from "./gear.ts";
import { lookOf, type Look } from "./look.ts";
import { createParts, type Flow } from "./parts.ts";
import type { Stage } from "./stage.ts";
import { hose, jet, spill, type Jet, type Spill } from "./water.ts";

/**
 * The 3D street (docs/UX.md §11). `show` is given the whole lay and what water
 * does in it, and rebuilds only the parts that differ, so a dragged coupling
 * moves its two hoses and nothing else.
 */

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

export function createStreet(stage: Stage): Street {
  const parts = createParts(stage);
  const lamplight = parts.keep(parts.fading("#FFD27A"));
  const shared = { coupling: parts.keep(coupling()), valve: parts.keep(valve()) };

  let state: SceneState | null = null;
  let look: Look = lookOf(false);
  let shaded = "";
  /** How far the camera was when the shadows were worked out: equipment is drawn larger from further away. */
  let shadedFrom = 0;
  let reshading: ReturnType<typeof setTimeout> | undefined;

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
    if (!parts.seen.orbit) return false;
    const { z } = eyeOf(parts.seen.orbit);
    const next = { near: z < STREET.wallZ + 1, far: z > FAR_WALL_Z - 1 };
    const turned = next.near !== cut.near || next.far !== cut.far;
    Object.assign(cut, next);
    return turned;
  }
  const whole: Record<Side, Group> = { near: new Group(), far: new Group() };
  const lots: Record<Side, Group> = { near: new Group(), far: new Group() };
  parts.root.add(...SIDES.flatMap((side) => [whole[side], lots[side]]));

  function city(s: SceneState) {
    const xs = [0, ...s.lay.couplings.map((c) => c.at.x), ...[...s.jets.values()].map((j) => j.stream.land.x)];
    const step = 60;
    const from = Math.floor((Math.min(...xs) - 150) / step) * step;
    const to = Math.ceil((Math.max(...xs) + 170) / step) * step;
    const theme = String(s.night);
    parts.part("hills", theme, () => parts.lit(hills(look)));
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
        parts.part(name, `${theme} ${cell.key}`, () => {
          if (cut[side]) return parts.mesh(plots(look, side, cell));
          const made = houseRow(look, side, cell);
          const g = parts.lit(made, { takes: true });
          if (s.night) for (const [x, y, z] of made.lamps) g.add(parts.glowAt(lamplight, { x, y, z }, 7, 1));
          return g;
        }, cut[side] ? lots[side] : whole[side]);
      }
      parts.sweep(new RegExp(`^${kind} ${side} `), seen);
      if (!cut[side]) parts.part(`blocks ${side}`, `${theme} ${from} ${to}`, () => parts.lit(blocksBehind(look, side, from, to)), whole[side]);
    }
    parts.part("ground", `${theme} ${JSON.stringify(s.lay.pads.filter((p) => p.topM < 0))}`, () => parts.mesh(groundOf(look, s.lay.pads), undefined, { takes: true }));
    const walls = s.lay.hoses.flatMap((h) => h.path.filter((p) => Math.hypot(p.ux, p.uz) > 0.5).map((p) => [Math.round(p.x * 5) / 5, 0, Math.round(p.z * 5) / 5] as const));
    const climbs = [...new Map(walls.map((w) => [w.join(), w])).values()];
    parts.part("sites", `${theme} ${s.floorM} ${JSON.stringify([s.lay.pads, climbs])}`, () =>
      s.lay.pads.length ? parts.lit(sites(look, s.lay.pads, s.floorM, climbs), { casts: true, takes: true }) : null);
  }

  /* --------------------------------------------------------------- ruler */

  /** Lines across the road and their numbers, painted to be read from where the camera is. */
  function ruler(s: SceneState) {
    const { orbit } = parts.seen;
    const reach = Math.max(0, ...s.lay.couplings.map((c) => c.at.x), ...[...s.jets.values()].map((j) => j.stream.land.x));
    const count = Math.min(s.ruler.text.length - 1, Math.ceil(reach / s.ruler.stepM) + 1);
    const quarter = orbit ? ((Math.round(orbit.yawDeg / 90) % 4) + 4) % 4 : 0;
    const key = `${s.night} ${s.ruler.stepM} ${s.ruler.text.slice(0, count + 1).join()} ${quarter} ${JSON.stringify(s.lay.pads.filter((p) => p.topM < 0))}`;
    parts.part("ruler", key, (own) => {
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
      g.add(parts.mesh(lines, parts.paint(own, "lines", mix(look.road, look.mark, s.night ? 0.42 : 0.5), false)));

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
      g.add(parts.mesh(numbers, ink, { order: 1 }));
      // The street's own lettering may still be loading.
      if (!document.fonts.check(`700 76px "National Park"`))
        document.fonts.load(`700 76px "National Park"`).then(() => {
          if (!g.parent) return;
          write();
          texture.needsUpdate = true;
          stage.draw();
        }).catch(() => {});
      return g;
    });
  }

  /* ------------------------------------------------------------- the lay */

  const sameLine = (a: { line: readonly string[] }, b: { line: readonly string[] }) => a.line.join("/") === b.line.join("/");
  const samePlace = (p: Vec3, q: Vec3) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 1e-6;

  function equipment(s: SceneState) {
    truckAt(parts, look, s.lay.ports.map((p) => p.at));
    const seen = new Set<string>();
    const add = (name: string, key: unknown, build: () => Object3D) => {
      seen.add(name);
      parts.part(name, JSON.stringify([s.night, key]), build);
    };
    s.lay.couplings.forEach((c, i) => {
      if (s.lay.wyes.some((w) => samePlace(w.at, c.at))) return;
      const before = s.lay.hoses[i];
      const next = s.lay.hoses.find((h, j) => j > i && sameLine(h, c) && samePlace(h.from, c.at));
      const gear = s.gear.get(c.id);
      const valves = gear?.placed.includes("valve") ?? false;
      // At a nozzle only a valve shows; its reducer is part of what it is held by.
      if (!next && !valves) return;
      add(`joint ${c.id}`, [c.at, c.headingDeg, before.diameterIn, next?.diameterIn, gear], () => {
        const g = new Group();
        const thick = Math.max(before.diameterIn, next?.diameterIn ?? 0);
        const on = (geometry: BufferGeometry, by = {}, size = thick) => g.add(fitting(parts, geometry, c.at, c.headingDeg, size, by));
        const taper = next && gear?.adapter;
        if (next && gear?.missing) {
          // Two couplings that do not fit: they stay apart.
          on(shared.coupling, { alongM: -0.16 }, before.diameterIn);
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
      add(`wye ${w.id}`, [w.at, w.headingDeg, feed, outlets], () => fitting(parts, wye(outlets), w.at, w.headingDeg, Math.min(feed, 2.5)));
    }
    for (const n of s.lay.nozzles) {
      const order = s.tapes.get(n.id);
      seen.add(`nozzle ${n.id}`);
      crewWith(parts, `nozzle ${n.id}`, look, {
        ...n,
        art: (n.nozzle.specId && s.arts.get(n.nozzle.specId)) || null,
        tape: order === undefined ? null : look.lines[order % look.lines.length],
        diameterIn: s.lay.hoses.findLast((h) => sameLine(h, n))?.diameterIn ?? 1.5,
      });
    }
    parts.sweep(/^(joint|wye|nozzle) /, seen);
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
      hose(parts, name, `${times} ${s.night} ${s.phone} ${h.diameterIn}`, look, h, { flow: s.water.get(h.id), chosen: s.chosenHose === h.id, hovered: s.hoveredHose === h.id, still: s.still });
    }
    parts.sweep(/^hose /, seen);
    for (const name of laid.keys()) if (!seen.has(name)) laid.delete(name);
  }

  function streams(s: SceneState) {
    for (const [id, one] of s.jets) jet(parts, `jet ${id}`, look, one, s.still);
    for (const one of s.spills) spill(parts, `spill ${one.id}`, look, one, s.still);
    parts.sweep(/^(jet|spill) /, new Set([...[...s.jets.keys()].map((id) => `jet ${id}`), ...s.spills.map((one) => `spill ${one.id}`)]));
  }

  /** Shadows only when what casts them moved. */
  function shade({ lay, night }: SceneState) {
    const casts = JSON.stringify([lay.pads, lay.couplings.map((c) => c.at), lay.hoses.map((h) => h.path[h.path.length >> 1]), lay.nozzles.map((n) => [n.at, n.headingDeg]), lay.wyes.map((w) => w.at), night]);
    if (casts === shaded) return;
    shaded = casts;
    shadedFrom = parts.seen.orbit?.distanceM ?? 0;
    const at = [{ x: -TRUCK_BACK_M - 10, y: 3.2, z: 2 }, ...lay.couplings.map((c) => ({ ...c.at, y: c.at.y + 2 })), ...lay.pads.flatMap((p) => [{ x: p.x0, y: p.topM, z: p.z0 }, { x: p.x1, y: p.topM, z: p.z1 }])];
    const least = (k: keyof Vec3) => Math.min(...at.map((p) => p[k]));
    const most = (k: keyof Vec3) => Math.max(...at.map((p) => p[k]));
    stage.shade({ min: { x: least("x"), y: Math.min(0, least("y")), z: least("z") }, max: { x: most("x"), y: most("y"), z: most("z") } });
  }

  return {
    show(next) {
      if (state?.night !== next.night) {
        look = lookOf(next.night);
        stage.setLook(look);
      }
      state = next;
      parts.seen.phone = next.phone;
      cutRows();
      city(next);
      ruler(next);
      equipment(next);
      hoses(next);
      streams(next);
      parts.follows();
      shade(next);
      stage.draw();
    },
    see(orbit, view) {
      Object.assign(parts.seen, { orbit, view });
      const turned = cutRows();
      if (state) {
        if (turned) city(state);
        ruler(state);
      }
      parts.follows();
      // Shadows follow once the camera rests.
      if (shadedFrom && Math.abs(Math.log(orbit.distanceM / shadedFrom)) > 0.1) {
        clearTimeout(reshading);
        reshading = setTimeout(() => {
          shadedFrom = orbit.distanceM;
          stage.reshade();
        }, 120);
      }
    },
    flow: (seconds) => !state?.still && parts.run(seconds),
    dispose() {
      clearTimeout(reshading);
      parts.dispose();
    },
  };
}

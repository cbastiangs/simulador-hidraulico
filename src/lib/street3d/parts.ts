import { BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, type Material } from "three";
import type { Vec3 } from "$lib/geometry/hose3d.ts";
import { axes, eyeOf, focalPx, type Orbit, type Viewport } from "$lib/geometry/orbit.ts";
import { HIDDEN, ropeLook, ropeMaterial, ropeShadow, type RopeKind, type RopeLook } from "./rope.ts";
import type { Stage } from "./stage.ts";

/**
 * What a 3D scene is kept in (docs/UX.md §11): a part for each thing on it,
 * rebuilt only when its key changes, the few materials they share, and the
 * clock of the water that runs in them. The street and the building section
 * are both made of these.
 */

/** Water in a hose or a stream: metres and seconds from drop to drop, and the hydraulic segment whose clock it keeps. */
export type Flow = { gapM: number; seconds: number; stream: string; /** Drops already in the hoses before it. */ cycles: number };
export const DRY: Flow = { gapM: 0, seconds: 0, stream: "", cycles: 0 };

type Paint = { material: Material; look: RopeLook | null };
/**
 * One thing on the scene. Its materials stay with it when it is rebuilt: a new
 * one is compiled again, in the middle of a drag.
 */
export type Part = { key: string; object: Object3D; paints: Map<string, Paint> };

/** Drawn after the street, in this order: what it hides of the lay, then the lay. */
export const ORDER = { hidden: 1, lay: 2 } as const;

const METRES_PER_INCH = 0.0254;
export const radiusM = (diameterIn: number) => (diameterIn * METRES_PER_INCH) / 2;
/** The side view's hose width in px (Canvas.svelte, `hoseWidth`), as a radius. */
export const leastRadiusPx = (diameterIn: number, phone: boolean) => ((phone ? 4.6 : 5.2) * (1 + (diameterIn - 1.5) * 0.45)) / 2;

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

export type Parts = ReturnType<typeof createParts>;

export function createParts(stage: Stage) {
  const root = new Group();
  stage.scene.add(root);
  /** What several parts show: it lasts as long as the scene. */
  const kept = new Set<{ dispose(): void }>();
  function keep<T extends { dispose(): void }>(one: T): T {
    kept.add(one);
    return one;
  }
  const solid = keep(new MeshLambertMaterial({ vertexColors: true }));
  const glow = keep(new MeshBasicMaterial({ vertexColors: true }));
  const hidden = keep(new MeshBasicMaterial({ vertexColors: true, ...HIDDEN }));
  const shadow = keep(ropeShadow());
  const wet = keep(patchGeometry([[0.4, 0.75], [0.8, 0.6], [1, 0]]));
  const pool = keep(patchGeometry([[0.25, 0.32], [0.6, 0.14], [1, 0]]));

  /** Where it is seen from, which sets how large the lay is drawn. */
  const seen: { orbit: Orbit | null; view: Viewport; phone: boolean } = { orbit: null, view: { width: 1, height: 1 }, phone: false };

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
      if (o instanceof Mesh && !kept.has(o.geometry)) o.geometry.dispose();
    });
    object.removeFromParent();
  }
  /** The part of that name, built again if it is no longer what `key` says. */
  function part(name: string, key: string, build: (own: Part) => Object3D | null, parent: Object3D = root): Part {
    const old = parts.get(name);
    if (old?.key === key) return old;
    if (old) takeDown(old.object);
    running.delete(name);
    const own: Part = { key, object: new Group(), paints: old?.paints ?? new Map() };
    own.object = build(own) ?? own.object;
    parts.set(name, own);
    parent.add(own.object);
    return own;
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

  const fading = (hex: string) => new MeshBasicMaterial({ vertexColors: true, color: hex, transparent: true, depthWrite: false });
  function mesh(geometry: BufferGeometry, material: Material = solid, { casts = false, takes = false, order = 0 } = {}) {
    const m = new Mesh(geometry, material);
    m.castShadow = casts;
    m.receiveShadow = takes;
    m.renderOrder = order;
    return m;
  }
  function patch(geometry: BufferGeometry, material: Material, at: Vec3, radius: number, order: number) {
    const m = mesh(geometry, material, { order });
    m.position.set(at.x, at.y, at.z);
    m.scale.setScalar(radius);
    return m;
  }
  const depthOf = (p: Vec3) => {
    if (!seen.orbit) return 1;
    const [eye, f] = [eyeOf(seen.orbit), axes(seen.orbit.yawDeg, seen.orbit.pitchDeg).forward];
    return Math.max(0.05, (p.x - eye.x) * f.x + (p.y - eye.y) * f.y + (p.z - eye.z) * f.z);
  };

  return {
    root, seen, shadow, keep, fading, mesh, part,
    perPx: stage.perPx,
    /** Takes away the parts of a kind that were not asked for again. */
    sweep(kind: RegExp, wanted: ReadonlySet<string>) {
      for (const name of [...parts.keys()]) if (kind.test(name) && !wanted.has(name)) gone(name);
    },
    /** A flat colour of a part's own, with or without a soft edge. */
    paint(own: Part, role: string, hex: string, soft = true) {
      const material = own.paints.get(role)?.material ?? (soft ? fading(hex) : new MeshBasicMaterial());
      own.paints.set(role, { material, look: null });
      (material as MeshBasicMaterial).color.set(hex);
      return material as MeshBasicMaterial;
    },
    /** A hose's or a stream's material and what it looks like now. */
    rope(own: Part, role: string, kind: RopeKind, hex: string, leastPx = 0, morePx = 0) {
      let made = own.paints.get(role);
      if (!made?.look) {
        const fresh = ropeLook(leastPx, morePx);
        own.paints.set(role, (made = { material: ropeMaterial(kind, hex, fresh, stage.perPx), look: fresh }));
      }
      const { material, look } = made as { material: MeshBasicMaterial; look: RopeLook };
      material.color.set(hex);
      look.leastPx.value = leastPx;
      look.morePx.value = morePx;
      return { material, look };
    },
    /** Something of the lay: drawn over the street, and faint where the street hides it. */
    ofLay(geometry: BufferGeometry, material: Material = solid, through: Material = hidden) {
      const m = mesh(geometry, material, { casts: true, order: ORDER.lay });
      m.add(mesh(geometry, through, { order: ORDER.hidden }));
      return m;
    },
    /** Solids, and what gives light of its own in them. */
    lit(made: { solid: BufferGeometry; lit: BufferGeometry | null }, shades: { casts?: boolean; takes?: boolean } = {}) {
      const g = new Group();
      g.add(mesh(made.solid, solid, shades));
      if (made.lit) g.add(mesh(made.lit, glow));
      return g;
    },
    /** Water lying on the ground, and light falling on it or shining round a lamp. */
    puddleAt: (material: Material, at: Vec3, radius: number) => patch(wet, material, at, radius, 2),
    glowAt: (material: Material, at: Vec3, radius: number, order = 0) => patch(pool, material, at, radius, order),

    /** Has `place` called whenever the view changes, while the object is there. */
    follow: (object: Object3D, place: () => void) => void followers.set(object, place),
    follows() {
      for (const place of followers.values()) place();
    },
    /** A hose's radius as it is drawn at a place, metres. */
    girthAt: (p: Vec3, diameterIn: number) => Math.max(radiusM(diameterIn), (leastRadiusPx(diameterIn, seen.phone) * depthOf(p)) / focalPx(seen.view)),

    /** The ropes of a part that carry water; `flows` says how much. */
    carries: (name: string, ...looks: RopeLook[]) => void running.set(name, looks.map((look) => ({ look, flow: DRY }))),
    flows(name: string, flow: Flow, shine: number) {
      for (const one of running.get(name) ?? []) {
        one.flow = flow;
        one.look.gapM.value = flow.gapM;
        one.look.shine.value = shine;
      }
    },
    /** The distance between the drops of one rope of a part, when it is not its flow's. */
    spaced(name: string, role: string, gapM: number) {
      const look = parts.get(name)?.paints.get(role)?.look;
      if (look) look.gapM.value = gapM;
    },
    /** Moves the water on; true while any moves. */
    run(seconds: number) {
      const rates = new Map<string, number>();
      for (const ropes of running.values()) for (const { flow } of ropes) if (flow.seconds > 0) rates.set(flow.stream, 1 / flow.seconds);
      for (const [stream, rate] of rates) clocks.set(stream, ((clocks.get(stream) ?? 0) + seconds * rate) % 1);
      for (const ropes of running.values()) for (const { look, flow } of ropes) look.phase.value = flow.cycles - (clocks.get(flow.stream) ?? 0);
      return rates.size > 0;
    },
    dispose() {
      for (const name of [...parts.keys()]) gone(name);
      for (const one of kept) one.dispose();
      root.removeFromParent();
    },
  };
}

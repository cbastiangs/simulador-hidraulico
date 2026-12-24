import { Group, type Mesh } from "three";
import { TRUCK_BACK_M, TRUCK_OUTLET_X, outletHeightM } from "$lib/canvas/street-equipment.ts";
import { fireRoomOf, footprint, hides, type WallStorey } from "$lib/geometry/building3d.ts";
import type { HosePoint, Vec3 } from "$lib/geometry/hose3d.ts";
import { eyeOf, type Orbit, type Viewport } from "$lib/geometry/orbit.ts";
import type { SpatialPlanPreset } from "../../model/spatial.ts";
import { hydrant, inside, smoke, tongue, wallSolid } from "./building.ts";
import { cellsOf, groundOf, plots } from "./city.ts";
import { crewWith, truckAt, type Crew } from "./gear.ts";
import { lookOf, type Look } from "./look.ts";
import { createParts, type Flow } from "./parts.ts";
import type { Stage } from "./stage.ts";
import { hose, jet, type Jet } from "./water.ts";

/**
 * A sample building with its route inside (docs/UX.md §11, "The building"), on
 * the street of the 3D view. Like the street's scene it is given everything at
 * once and rebuilds what differs. The walls between the eye and the rooms are
 * cut, so they follow the camera.
 */

export type SectionState = {
  preset: SpatialPlanPreset;
  storeys: readonly WallStorey[];
  /** Cut the walls that are in the way, or leave all of them whole. */
  cutWalls: boolean;
  hose: { path: readonly HosePoint[]; diameterIn: number; flow: Flow | undefined };
  crew: Crew;
  jet: Jet | null;
  /** The smoke layer of the fire room: where it starts over the floor, and how hot it is. */
  smoke: { fromM: number; tempC: number } | null;
  fireKw: number;
  night: boolean;
  phone: boolean;
  still: boolean;
};

/** Where the truck of a plan leaves its water, its rear beside it. */
const PORT: Vec3 = { x: TRUCK_OUTLET_X - TRUCK_BACK_M, y: outletHeightM(0, 1), z: 0 };
export const outletOf = ({ truck }: SpatialPlanPreset): Vec3 => ({ x: truck.outletX, y: PORT.y, z: truck.outletY });

/** Hotter smoke is redder: the bands of `Curvas de fuego`. */
const smokeColour = (tempC: number) => (tempC < 120 ? "#8B9299" : tempC < 280 ? "#A5815C" : tempC < 520 ? "#C2672F" : "#B3322A");
/** A fire smaller than this shows no flames. */
const LEAST_FIRE_KW = 20;
/** Tongues of one fire: where, how wide and how tall against its own height, and their colour. */
const TONGUES = [
  { x: 0, z: 0, wide: 0.95, tall: 1, hex: "#F0791E" },
  { x: -0.42, z: 0.16, wide: 0.62, tall: 0.62, hex: "#E9601A" },
  { x: 0.44, z: 0.1, wide: 0.58, tall: 0.7, hex: "#F28A22" },
  { x: 0.05, z: 0.34, wide: 0.55, tall: 0.5, hex: "#FFC83E" },
] as const;

export function createSection(stage: Stage) {
  const parts = createParts(stage);
  const flame = parts.keep(tongue());
  let state: SectionState | null = null;
  let look: Look = lookOf(false);
  let shaded = "";
  let tongues: { mesh: Mesh; tallM: number }[] = [];
  let clock = 0;

  function ground({ preset, night }: SectionState) {
    const { x0, x1, z1 } = footprint(preset);
    const across = { wallZ: z1, kerbZ: preset.streetY, farKerbZ: preset.streetY + 9, farWallZ: preset.streetY + 11.9 };
    const key = `${night} ${preset.id}`;
    parts.part("ground", key, () => parts.mesh(groundOf(look, [], across), undefined, { takes: true }));
    // The rest of the block, cut just over the ground, as the street is where it would be in the way.
    parts.part("block", key, () => {
      const g = new Group();
      for (const side of ["near", "far"] as const)
        for (const cell of cellsOf(side, x0 - 110, x1 + 110, side === "near" ? [{ fromM: x0 - 0.5, toM: x1 + 0.5 }] : [], () => false).values())
          g.add(parts.mesh(plots(look, side, cell, across)));
      return g;
    });
    parts.part("inside", key, () => parts.mesh(inside(look, preset), undefined, { casts: true, takes: true }));
    parts.part("hydrant", key, () => {
      const one = parts.mesh(hydrant(look), undefined, { casts: true });
      // The plan marks it at the kerb: it stands on the pavement.
      one.position.set(preset.hydrant.x, 0, Math.min(preset.hydrant.y, preset.streetY - 0.45));
      return one;
    });
  }

  /** Which walls are cut from here. */
  let cuts = "";
  function walls(s: SectionState) {
    const eye = parts.seen.orbit && eyeOf(parts.seen.orbit);
    cuts = cutsFor(s);
    const seen = new Set<string>();
    for (const one of s.storeys) {
      const name = `wall ${one.id}`;
      seen.add(name);
      const cut = s.cutWalls && !!eye && hides(one, eye);
      const { a, b } = one.wall;
      parts.part(name, JSON.stringify([s.night, cut, one]), () => {
        const [dx, dz] = [b.x - a.x, b.y - a.y];
        const long = Math.hypot(dx, dz) || 1;
        // The side across it that is inside; between two rooms, away from the road or to the right.
        const right = one.out ? -(-dz * one.out.x + dx * one.out.y) : Math.abs(dx) > Math.abs(dz) ? -dx : -dz;
        const m = parts.mesh(wallSolid(look, one, cut, right / long > 0 ? 1 : -1), undefined, { casts: true, takes: true });
        m.position.set(a.x, one.floorM, a.y);
        m.rotation.y = -Math.atan2(dz, dx);
        return m;
      });
    }
    parts.sweep(/^wall /, seen);
  }
  const cutsFor = ({ storeys, cutWalls }: SectionState) => {
    const eye = parts.seen.orbit && eyeOf(parts.seen.orbit);
    return cutWalls && eye ? storeys.filter((one) => hides(one, eye)).map((one) => one.id).join() : "";
  };

  function fire({ preset, fireKw, smoke: layer, night }: SectionState) {
    const room = fireRoomOf(preset);
    const at = { x: room.x + room.widthM * 0.68, y: room.floorZ, z: room.y + room.depthM * 0.35 };
    const tallM = Math.min(room.heightM * 0.85, 0.65 + Math.sqrt(fireKw) * 0.03);
    const seen = new Set<string>();
    if (fireKw > LEAST_FIRE_KW) {
      seen.add("fire");
      parts.part("fire", JSON.stringify([night, at, tallM.toFixed(2)]), (own) => {
        const g = new Group();
        g.add(parts.glowAt(parts.paint(own, "light", "#FF9A3C"), { ...at, y: at.y + 0.03 }, 2.2, 2));
        tongues = TONGUES.map((t) => {
          const mesh = parts.mesh(flame, parts.paint(own, t.hex, t.hex, false));
          mesh.position.set(at.x + t.x * 0.7, at.y + 0.02, at.z + t.z);
          mesh.scale.set(t.wide * 0.7, t.tall * tallM, t.wide * 0.7);
          g.add(mesh);
          return { mesh, tallM: t.tall * tallM };
        });
        return g;
      });
    } else tongues = [];
    if (layer) {
      seen.add("smoke");
      const fromM = Math.max(0.15, Math.min(room.heightM - 0.12, layer.fromM));
      const hex = smokeColour(layer.tempC);
      parts.part("smoke", JSON.stringify([night, room, fromM.toFixed(2), hex]), (own) => {
        const cloud = parts.mesh(smoke(room.widthM - 0.2, room.heightM - fromM - 0.02, room.depthM - 0.2), parts.paint(own, "smoke", hex), { order: 6 });
        cloud.position.set(room.x + room.widthM / 2, room.floorZ + fromM, room.y + room.depthM / 2);
        return cloud;
      });
    }
    parts.sweep(/^(fire|smoke)$/, seen);
  }

  function shade({ preset, crew, night }: SectionState) {
    const casts = JSON.stringify([preset.id, cuts, crew.at, crew.headingDeg, night]);
    if (casts === shaded) return;
    shaded = casts;
    const { x0, x1, z0 } = footprint(preset);
    const room = fireRoomOf(preset);
    stage.shade({ min: { x: Math.min(x0, preset.truck.outletX - 10), y: 0, z: z0 }, max: { x: x1, y: room.floorZ + room.heightM, z: preset.truck.outletY + 2 } });
  }

  return {
    show(next: SectionState) {
      if (state?.night !== next.night) {
        look = lookOf(next.night);
        stage.setLook(look);
      }
      state = next;
      parts.seen.phone = next.phone;
      ground(next);
      walls(next);
      fire(next);
      truckAt(parts, look, [PORT], { x: next.preset.truck.outletX - PORT.x, z: next.preset.truck.outletY });
      const { path, diameterIn, flow } = next.hose;
      hose(parts, "hose", JSON.stringify([next.night, next.phone, diameterIn, path]), look, { path, diameterIn }, { flow, chosen: false, hovered: false, still: next.still });
      crewWith(parts, "crew", look, next.crew);
      if (next.jet) jet(parts, "jet", look, next.jet, next.still);
      parts.sweep(/^jet$/, new Set(next.jet ? ["jet"] : []));
      parts.follows();
      shade(next);
      stage.draw();
    },
    /** Call when the camera or the picture's size changes. */
    see(orbit: Orbit, view: Viewport) {
      Object.assign(parts.seen, { orbit, view });
      if (state && cutsFor(state) !== cuts) {
        walls(state);
        shade(state);
      }
      parts.follows();
    },
    /** Moves water and flames on; true while any move. */
    flow(seconds: number) {
      if (!state || state.still) return false;
      const runs = parts.run(seconds);
      clock += seconds;
      tongues.forEach(({ mesh, tallM }, i) => (mesh.scale.y = tallM * (1 + 0.13 * Math.sin(clock * (6 + 1.7 * i) + 2 * i))));
      return runs || tongues.length > 0;
    },
    dispose: parts.dispose,
  };
}

// Ephemeral fireground session state (ARCHITECTURE.md §5):
// keeps Escena y Fuego (Planta 2D, Corte 3D, Curvas de fuego) coupled on ONE
// building/vent state across tab switches, and preserves special network/aerial
// scenario configs without writing to localStorage or polluting AppDocument.

import type { T2GrowthId, WallMaterialId } from "../extinguishment/compartment.ts";
import {
  DEFAULT_RELAY,
  DEFAULT_SIAMESE,
  DEFAULT_STANDPIPE,
  type RelayConfig,
  type SiameseConfig,
  type StandpipeConfig,
} from "../model/networks.ts";
import {
  SPATIAL_PRESETS,
  fireRoomVents,
  type Point3D,
  type SpatialPresetId,
  type SpatialWall,
} from "../model/spatial.ts";

export type SceneSubView = "plan" | "3d" | "fire";

export type SpecialScenarioId = "relay" | "siamese" | "standpipe" | "plt11";

export const SPECIAL_SCENARIOS: readonly {
  id: SpecialScenarioId;
  title: string;
  description: string;
  section: "networks" | "aerial";
}[] = [
  {
    id: "relay",
    title: "Relevo de bombas (2 camiones)",
    description: "El camión del hidrante le bombea agua al que ataca.",
    section: "networks",
  },
  {
    id: "siamese",
    title: "Siamesa · líneas paralelas a monitor",
    description: "Dos líneas se juntan en una siamesa; cada una lleva su parte.",
    section: "networks",
  },
  {
    id: "standpipe",
    title: "Columna húmeda · FDC y válvula PRV",
    description: "Dos camiones alimentan la columna de un edificio y una válvula regula la presión del piso.",
    section: "networks",
  },
  {
    id: "plt11",
    title: "PLT-11 · Plataforma aérea HT3S-85",
    description: "Cuánta carga aguanta según el ángulo, y cuánto se pierde al subir el agua.",
    section: "aerial",
  },
];

export function specialScenarioTitle(id: SpecialScenarioId): string {
  return SPECIAL_SCENARIOS.find((s) => s.id === id)?.title ?? "Escenario especial";
}

function initialFireRoom(id: SpatialPresetId) {
  const p = SPATIAL_PRESETS[id];
  const room = p.rooms.find((r) => r.id === p.fireRoomId) ?? p.rooms[0];
  return { p, room };
}

const init = initialFireRoom("casa-1piso");

/** The windows on the one simulation (UX.md §12). */
export type Screen = "lay" | "pump-panel" | "operate" | "scene";

export const sceneSession = $state({
  screen: "lay" as Screen,
  /** `Tendida` in 3D. */
  inSpace: false,
  subView: "plan" as SceneSubView,
  presetId: "casa-1piso" as SpatialPresetId,
  walls: structuredClone(init.p.walls) as SpatialWall[],
  waypoints: structuredClone(init.p.defaultWaypoints) as Point3D[],
  aimDeg: init.p.defaultAimDeg,
  involvedPct: init.p.defaultInvolvedPct,

  // Compartment thermodynamics coupled to the active spatial fireRoom & walls
  lengthM: init.room.widthM,
  widthM: init.room.depthM,
  heightM: init.room.heightM,
  wallMaterial: "gypsum" as WallMaterialId,
  growthId: init.p.fireGrowthId as T2GrowthId,
  peakHrrKw: init.p.firePeakHrrKw,
  doorEventSec: null as number | null,
  doorEventOpen: 1,
  attackStartSec: 120,
  tankMode: "lay" as "lay" | "500" | "hydrant",
  flowSource: "lay" as "lay" | "ref250",
  etaPct: 20,
  phaseRefId: "room-peak",
  // Land 30 s into active water application (attackStartSec=120 → t=150 s, step 2 s) so live lay edits move cooling & T_u immediately.
  sampleIdx: 75,

  // Active multi-truck / aerial scenario (null = normal single-truck lay workspace)
  specialScenario: null as SpecialScenarioId | null,
  relay: { ...DEFAULT_RELAY } as RelayConfig,
  siamese: { ...DEFAULT_SIAMESE } as SiameseConfig,
  standpipe: { ...DEFAULT_STANDPIPE } as StandpipeConfig,
});

export function loadSpatialScenePreset(id: SpatialPresetId): void {
  const { p, room } = initialFireRoom(id);
  sceneSession.presetId = id;
  sceneSession.walls = structuredClone(p.walls);
  sceneSession.waypoints = structuredClone(p.defaultWaypoints);
  sceneSession.aimDeg = p.defaultAimDeg;
  sceneSession.involvedPct = p.defaultInvolvedPct;
  sceneSession.lengthM = room.widthM;
  sceneSession.widthM = room.depthM;
  sceneSession.heightM = room.heightM;
  sceneSession.wallMaterial = "gypsum";
  sceneSession.growthId = p.fireGrowthId;
  sceneSession.peakHrrKw = p.firePeakHrrKw;
  sceneSession.doorEventSec = null;
  sceneSession.doorEventOpen = 1;
}

export function resetSpatialRoute(): void {
  const p = SPATIAL_PRESETS[sceneSession.presetId];
  sceneSession.waypoints = structuredClone(p.defaultWaypoints);
}

export function toggleSpatialOpening(wallId: string, openingId: string): void {
  sceneSession.walls = sceneSession.walls.map((w) =>
    w.id !== wallId
      ? w
      : {
          ...w,
          openings: w.openings.map((o) =>
            o.id === openingId ? { ...o, open: !o.open } : o,
          ),
        },
  );
  sceneSession.doorEventSec = null;
}

export function setFireRoomOpening(kind: "door" | "window", open: boolean): void {
  let matched = false;
  sceneSession.walls = sceneSession.walls.map((w) => ({
    ...w,
    openings: w.openings.map((o) => {
      if (o.servesFireRoom && o.kind === kind) {
        matched = true;
        return { ...o, open };
      }
      return o;
    }),
  }));
  if (matched && kind === "door") sceneSession.doorEventSec = null;
}

export function fireRoomDoorOpen(): boolean {
  const vents = fireRoomVents(sceneSession.walls);
  const doors = vents.filter((v) => v.kind === "door");
  return doors.length ? doors.some((v) => v.openingFraction > 0.5) : true;
}

export function fireRoomWindowOpen(): boolean {
  const vents = fireRoomVents(sceneSession.walls);
  const wins = vents.filter((v) => v.kind === "window");
  return wins.length ? wins.some((v) => v.openingFraction > 0.5) : false;
}

export function resetSpecialScenario(id: SpecialScenarioId): void {
  if (id === "relay") sceneSession.relay = { ...DEFAULT_RELAY };
  else if (id === "siamese") sceneSession.siamese = { ...DEFAULT_SIAMESE };
  else if (id === "standpipe") sceneSession.standpipe = { ...DEFAULT_STANDPIPE };
}

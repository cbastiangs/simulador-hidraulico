import type { Scenario } from "../hydraulics/scenario.ts";
import type { ScenarioTreeResult } from "../hydraulics/solve.ts";
import { leafPaths } from "./commands/branch.ts";
import { lineTo } from "./line.ts";
import type { Intent } from "./commands/intents.ts";

/**
 * Pure in-memory run timeline & black-box recorder (Act I.4).
 * Never mutates the saved document or undo history; scrubbing is a read-only
 * projection of recorded immutable `Scenario` + tank snapshots.
 */

export const MAX_BLACKBOX_FRAMES = 240;

export type BlackBoxFrame = {
  tSec: number;
  scenario: Scenario;
  remainingGal: number | null;
  pumpPsi: number | null;
  intakePsi: number | null;
  totalFlowGpm: number | null;
  eventLabel?: string;
};

export type FiregroundEvent = {
  id: string;
  atSec: number;
  title: string;
  detail: string;
  intent: Intent;
};

export type QuickEvent = {
  id: string;
  label: string;
  detail: string;
  intent: Intent;
};

export type LiveTimeline = {
  active: boolean;
  running: boolean;
  elapsedSec: number;
  lastTickMs: number | null;
  frames: BlackBoxFrame[];
  scrubIndex: number | null;
  scripted: FiregroundEvent[];
  firedIds: string[];
  lastEvent: { tSec: number; title: string; detail: string } | null;
};

export function emptyTimeline(): LiveTimeline {
  return {
    active: false,
    running: false,
    elapsedSec: 0,
    lastTickMs: null,
    frames: [],
    scrubIndex: null,
    scripted: [],
    firedIds: [],
    lastEvent: null,
  };
}

export function frameFromSolve(
  tSec: number,
  scenario: Scenario,
  solution: ScenarioTreeResult,
  remainingGal: number | null,
  eventLabel?: string,
): BlackBoxFrame {
  const root = solution.root.result;
  const unavailable = root.pump?.pressurePsi === null && root.pump?.status !== "empty";
  const pumpPsi = root.pump
    ? root.pump.pressurePsi
    : (root.nodes[0]?.pressurePsi ?? scenario.source.pressurePsi);
  const intakePsi = root.pump
    ? (root.pump.intakePsi ?? (scenario.source.hydrant || scenario.source.pool ? null : 0))
    : 0;
  const totalFlowGpm = root.pump?.status === "empty"
    ? 0
    : (unavailable || !solution.balanced ? null : solution.totalFlowGpm);
  return {
    tSec: Math.round(tSec * 10) / 10,
    scenario,
    remainingGal,
    pumpPsi,
    intakePsi,
    totalFlowGpm,
    ...(eventLabel ? { eventLabel } : {}),
  };
}

export function appendFrame(
  frames: readonly BlackBoxFrame[],
  frame: BlackBoxFrame,
  maxFrames = MAX_BLACKBOX_FRAMES,
): BlackBoxFrame[] {
  const next = [...frames, frame];
  return next.length > maxFrames ? next.slice(next.length - maxFrames) : next;
}

export function startTimeline(
  initialFrame: BlackBoxFrame,
  scripted: FiregroundEvent[] = [],
  nowMs?: number,
): LiveTimeline {
  return {
    active: true,
    running: nowMs !== undefined,
    elapsedSec: 0,
    lastTickMs: nowMs ?? null,
    frames: [initialFrame],
    scrubIndex: null,
    scripted,
    firedIds: [],
    lastEvent: null,
  };
}

export function dueEvents(timeline: LiveTimeline, nextElapsedSec: number): FiregroundEvent[] {
  const fired = new Set(timeline.firedIds);
  return timeline.scripted
    .filter((ev) => !fired.has(ev.id) && ev.atSec <= nextElapsedSec + 1e-6)
    .sort((a, b) => a.atSec - b.atSec);
}

/**
 * Generates realistic, one-tap manual fireground crew events for any lay so
 * operators can test pressure balance, water-hammer/reaction shifts, or supply
 * drops live from either Tendida or Panel de bomba.
 */
export function quickEventsFor(scenario: Scenario): QuickEvent[] {
  const events: QuickEvent[] = [];
  const paths = leafPaths(scenario);

  if (paths.length > 0) {
    const firstPath = paths[0];
    const line1 = lineTo(scenario, firstPath).line;
    if (line1.nozzle.design !== "open-end") {
      events.push({
        id: "crew-nozzle-1",
        label: line1.nozzle.open ? "Pitón 1 cierra manija" : "Pitón 1 abre manija",
        detail: line1.nozzle.open
          ? "La cuadrilla cierra el pitón principal durante el avance."
          : "La cuadrilla reabre el pitón principal sobre el foco.",
        intent: { kind: "set-nozzle-open", line: firstPath, open: !line1.nozzle.open },
      });
    }
    if (line1.nozzle.kind === "selectable" && line1.nozzle.settingsGpm.length >= 2) {
      const idx = line1.nozzle.settingsGpm.indexOf(line1.nozzle.ratedFlowGpm);
      const nextIdx = idx >= 0 && idx < line1.nozzle.settingsGpm.length - 1 ? idx + 1 : 0;
      const targetFlow = line1.nozzle.settingsGpm[nextIdx];
      events.push({
        id: "crew-ring-1",
        label: `Pitón 1 cambia a ${targetFlow} gpm`,
        detail: `La cuadrilla gira el anillo selector a ${targetFlow} gpm.`,
        intent: { kind: "set-nozzle-setting", line: firstPath, flowGpm: targetFlow },
      });
    }
  }

  if (scenario.discharges && scenario.discharges.length > 1) {
    const second = scenario.discharges.find((d, i) => i > 0 && d.sections.length > 0);
    if (second) {
      const opening = second.open ? (second.opening ?? 1) : 0;
      events.push({
        id: "crew-discharge-2",
        label: opening > 0.1 ? `Cierra ${second.name}` : `Abre ${second.name} al 100 %`,
        detail: opening > 0.1
          ? `Se cierra la descarga ${second.name}; observa el repunte en el manómetro.`
          : `Se abre ${second.name} en paralelo; observa la caída en la bomba.`,
        intent: { kind: "set-gate-opening", path: [second.id], opening: opening > 0.1 ? 0 : 1 },
      });
    }
  }

  if (scenario.source.hydrant) {
    const cur = scenario.source.hydrant.testFlowGpm;
    const dropped = Math.max(250, Math.round(cur * 0.65 / 50) * 50);
    if (dropped < cur) {
      events.push({
        id: "hydrant-second-engine",
        label: `2.º camión en red (${dropped} gpm)`,
        detail: `Otro camión toma agua de la misma matriz; la capacidad del hidrante cae a ${dropped} gpm.`,
        intent: { kind: "set-hydrant", changes: { testFlowGpm: dropped } },
      });
    }
  } else if (scenario.source.pool) {
    const curLift = scenario.source.pool.liftM;
    const nextLift = Math.min(3.0, Math.round((curLift + 0.6) * 10) / 10);
    if (nextLift > curLift) {
      events.push({
        id: "pool-level-drop",
        label: `Nivel de piscina baja (+0,6 m tiro)`,
        detail: `El nivel baja y la altura de aspiración sube a ${nextLift.toFixed(1)} m.`,
        intent: { kind: "set-pool", changes: { liftM: nextLift } },
      });
    }
  }

  return events;
}

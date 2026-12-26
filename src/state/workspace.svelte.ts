import { withElementIds } from "../hydraulics/scenario.ts";
import { solveScenarioTreeWithTank, type ScenarioTreeResult } from "../hydraulics/solve.ts";
import type { Tank } from "../hydraulics/tank.ts";
import { withScenario, wrapScenario, type AppDocument } from "../model/document.ts";
import {
  advanceRun,
  pauseRun,
  resumeRun,
  startRun,
  type TankRun,
} from "../model/run.ts";
import {
  appendFrame,
  dueEvents,
  emptyTimeline,
  frameFromSolve,
  startTimeline,
  type BlackBoxFrame,
  type FiregroundEvent,
  type LiveTimeline,
  type QuickEvent,
} from "../model/timeline.ts";
import { drillById, type DrillDefinition } from "../model/drills.ts";
import { intentKey, runIntent, type Intent, type IntentOutcome } from "../model/commands/intents.ts";
import { exerciseIntentKey, runExerciseIntent, type ExerciseIntent, type ExerciseOutcome } from "../model/commands/exercise.ts";
import { forgetWorking, readWorking, saveWorking, StorageError } from "./storage.ts";

export type DispatchResult = {
  outcome: IntentOutcome;
  removed: number;
  changed: boolean;
};

export type SaveState =
  | "restoring"
  | "saved"
  | "pending"
  | "restore-failed"
  | "save-failed";

/** The open lay is not being kept: the one stored before cannot be read, or this browser refuses to save. */
export type SaveTrouble = "unreadable" | "failed";

export type PracticeGuesses = {
  areaGuessM2: number | null;
  flowGuessGpm: number | null;
  exploring: boolean;
};

export type DischargeBaseline = { key: string; values: number[] };

type SessionContext = {
  base: AppDocument;
  presetId: string | null;
  practiceEpoch: number;
  revealedPracticeKey: string | null;
  dischargeBaseline: DischargeBaseline | null;
  guesses: PracticeGuesses;
};

type HistoryEntry = { document: AppDocument; context?: SessionContext };

/** The same moment of the history, with a crew's event in it. */
function afterEvent(entry: HistoryEntry, event: FiregroundEvent): HistoryEntry {
  const outcome = runIntent(entry.document.scenario, event.intent);
  if (!outcome.ok || outcome.scenario === undefined) return entry;
  return { ...entry, document: withScenario(entry.document, withElementIds(outcome.scenario)) };
}

const HISTORY_MAX = 100;
const BURST_MS = 600;
const MIN_SAVE_DELAY_MS = 100;
const SAVE_SPACING_MS = 1000;

const emptyGuesses = (): PracticeGuesses => ({
  areaGuessM2: null,
  flowGuessGpm: null,
  exploring: false,
});

const sameTank = (a: Tank | undefined, b: Tank | undefined): boolean =>
  a === undefined || b === undefined
    ? a === b
    : a.capacityGal === b.capacityGal && a.remainingGal === b.remainingGal;

const exerciseShape = (doc: AppDocument): string | null => {
  const exercise = doc.exercise;
  return exercise
    ? JSON.stringify([exercise.lengthM, exercise.widthM, exercise.involvedFraction])
    : null;
};

export class Workspace {
  private active = $state.raw<AppDocument>(undefined!);
  private baseline = $state.raw<AppDocument>(undefined!);
  private preset = $state.raw<string | null>(null);
  private past = $state.raw<HistoryEntry[]>([]);
  private future = $state.raw<HistoryEntry[]>([]);
  private runState = $state.raw<TankRun>({ remainingGal: null, running: false, lastTickMs: null });
  private liveTimeline = $state.raw<LiveTimeline>(emptyTimeline());
  private activeDrillId = $state<string | null>(null);
  private preDrillDoc: AppDocument | null = null;
  private preDrillPreset: string | null = null;
  private preDrillPast: HistoryEntry[] = [];
  private preDrillFuture: HistoryEntry[] = [];
  private epoch = $state(0);
  private revealed = $state<string | null>(null);
  private baselineDischarge = $state.raw<DischargeBaseline | null>(null);
  private bootReady = $state(false);
  private status = $state<SaveState>("restoring");
  private problem = $state<SaveTrouble | null>(null);

  readonly guesses = $state<PracticeGuesses>(emptyGuesses());

  private burstKey = "";
  private burstAt = 0;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private lastSavedAt: number | null = null;
  private dirty = false;
  private autosaveLocked = false;

  constructor(initial: AppDocument, presetId: string) {
    this.active = initial;
    this.baseline = initial;
    this.preset = presetId;
    this.runState = startRun(initial.scenario.source.tank);
  }

  get document(): AppDocument {
    return this.active;
  }

  get base(): AppDocument {
    return this.baseline;
  }

  get presetId(): string | null {
    return this.preset;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  get edited(): boolean {
    return this.active !== this.baseline;
  }

  get ready(): boolean {
    return this.bootReady;
  }

  get saveState(): SaveState {
    return this.status;
  }

  /** Set while the open lay is not being kept; unlike `saveState`, it does not change with every edit. */
  get saveTrouble(): SaveTrouble | null {
    return this.problem;
  }

  get practiceEpoch(): number {
    return this.epoch;
  }

  get revealedPracticeKey(): string | null {
    return this.revealed;
  }

  set revealedPracticeKey(key: string | null) {
    this.revealed = key;
  }

  get dischargeBaseline(): DischargeBaseline | null {
    return this.baselineDischarge;
  }

  set dischargeBaseline(baseline: DischargeBaseline | null) {
    this.baselineDischarge = baseline;
  }

  get run(): TankRun {
    return this.runState;
  }

  get timeline(): LiveTimeline {
    return this.liveTimeline;
  }

  get activeDrill(): DrillDefinition | null {
    return drillById(this.activeDrillId);
  }

  get isScrubbing(): boolean {
    return this.liveTimeline.scrubIndex !== null;
  }

  get scrubbedFrame(): BlackBoxFrame | null {
    const idx = this.liveTimeline.scrubIndex;
    return idx === null ? null : (this.liveTimeline.frames[idx] ?? null);
  }

  /** Opens the lay left here last time; false when there is none that can be read. */
  restore(): boolean {
    if (this.bootReady) return false;
    try {
      const saved = readWorking();
      if (!saved) return false;
      this.active = saved;
      this.baseline = saved;
      this.preset = null;
      this.clearHistory();
      this.clearPractice(true);
      this.runState = startRun(saved.scenario.source.tank);
      this.status = "saved";
      return true;
    } catch (error) {
      // A browser that keeps nothing has nothing to protect: the first save says so.
      if (error instanceof StorageError && error.code === "access") return false;
      this.autosaveLocked = true;
      this.status = "restore-failed";
      this.problem = "unreadable";
      return false;
    }
  }

  /** Gives up the stored lay that cannot be read, so the open one is kept from now on. */
  forgetUnreadable(): void {
    if (!this.autosaveLocked) return;
    try {
      forgetWorking();
    } catch {
      return;
    }
    this.autosaveLocked = false;
    this.problem = null;
    this.scheduleSave();
  }

  finishBoot(): void {
    if (this.bootReady) return;
    this.bootReady = true;
    if (!this.autosaveLocked) this.scheduleSave();
  }

  persist(): void {
    if (!this.bootReady || this.autosaveLocked || !this.dirty || this.activeDrillId !== null) return;
    this.clearSaveTimer();
    try {
      saveWorking(this.active);
      this.dirty = false;
      this.lastSavedAt = Date.now();
      this.status = "saved";
      this.problem = null;
    } catch {
      this.status = "save-failed";
      this.problem = "failed";
    }
  }

  /** `held`: a part still in someone's hand, whose edits are one step however long they take. */
  replace(next: AppDocument, key = "", nowMs = performance.now(), held = false): void {
    if (next === this.active) return;
    const previous = this.active;
    this.record(key, nowMs, held);
    if (!sameTank(previous.scenario.source.tank, next.scenario.source.tank)) {
      this.runState = startRun(next.scenario.source.tank);
    }
    if (exerciseShape(previous) !== exerciseShape(next)) this.resetGuesses();
    this.active = next;
    this.scheduleSave();
  }

  /** Runs one typed edit; the only path from the screen into the document. */
  dispatch(intent: Intent): DispatchResult {
    // Editing always leaves read-only black-box scrubbing behind.
    if (this.liveTimeline.scrubIndex !== null) {
      this.liveTimeline = { ...this.liveTimeline, scrubIndex: null };
    }
    const outcome = runIntent(this.active.scenario, intent);
    if (!outcome.ok || outcome.scenario === undefined) {
      return { outcome, removed: 0, changed: false };
    }
    const next = withScenario(this.active, withElementIds(outcome.scenario));
    const before = this.active.exercise?.assignments.length ?? 0;
    const after = next.exercise?.assignments.length ?? 0;
    this.replace(next, intentKey(intent), performance.now(), intent.kind === "move-coupling" && intent.drag !== undefined);
    if (this.liveTimeline.active) {
      const sol = this.solveCurrent();
      const frame = frameFromSolve(
        this.liveTimeline.elapsedSec,
        this.active.scenario,
        sol,
        this.runState.remainingGal,
      );
      this.liveTimeline = {
        ...this.liveTimeline,
        frames: appendFrame(this.liveTimeline.frames, frame),
      };
    }
    return { outcome, removed: Math.max(0, before - after), changed: true };
  }

  /** Runs one exercise edit; its document change is one history step like a lay edit. */
  dispatchExercise(intent: ExerciseIntent): ExerciseOutcome {
    const outcome = runExerciseIntent(this.active, intent);
    if (!outcome.ok) return outcome;
    this.replace(outcome.doc, exerciseIntentKey(intent));
    return outcome;
  }

  /** `keep` false: what is stored stays the lay that was open before, until this one is edited. */
  load(next: AppDocument, undoable: boolean, presetId: string | null = null, keep = true): void {
    if (!keep) this.persist();
    if (undoable) this.remember(true);
    else this.past = [];
    this.future = [];
    this.burstKey = "";
    this.burstAt = 0;
    this.active = next;
    this.baseline = next;
    this.preset = presetId;
    this.activeDrillId = null;
    this.preDrillDoc = null;
    this.preDrillPreset = null;
    this.preDrillPast = [];
    this.preDrillFuture = [];
    this.clearPractice(true);
    this.runState = startRun(next.scenario.source.tank);
    this.liveTimeline = emptyTimeline();
    if (keep) this.scheduleSave();
  }

  undo(): "context" | "edit" | null {
    this.runState = pauseRun(this.runState);
    const entry = this.past.at(-1);
    if (!entry) return null;
    const hasContext = entry.context !== undefined;
    this.future = [this.entry(hasContext), ...this.future];
    this.past = this.past.slice(0, -1);
    this.restoreEntry(entry);
    return hasContext ? "context" : "edit";
  }

  /** Puts back what this drag has moved so far, as if its part had not been touched. */
  takeBack(drag: string): void {
    const entry = this.past.at(-1);
    if (!entry || !this.burstKey.endsWith(`:${drag}`)) return;
    this.past = this.past.slice(0, -1);
    this.restoreEntry(entry);
  }

  redo(): "context" | "edit" | null {
    this.runState = pauseRun(this.runState);
    const entry = this.future[0];
    if (!entry) return null;
    const hasContext = entry.context !== undefined;
    this.remember(hasContext);
    this.future = this.future.slice(1);
    this.restoreEntry(entry);
    return hasContext ? "context" : "edit";
  }

  resetRun(): void {
    this.runState = startRun(this.active.scenario.source.tank);
  }

  private solveCurrent(): ScenarioTreeResult {
    const tankEmpty = this.runState.remainingGal === 0;
    return solveScenarioTreeWithTank(this.active.scenario, tankEmpty ? 0 : null);
  }

  private currentTankFlow(solution: ScenarioTreeResult): number | null {
    const source = this.active.scenario.source;
    if (!source.tank || source.hydrant || source.pool) return null;
    const root = solution.root.result;
    if (root.pump?.status === "empty") return 0;
    if (root.pump?.pressurePsi === null || !solution.balanced) return null;
    return solution.totalFlowGpm;
  }

  startLive(scripted: FiregroundEvent[] = [], autoPlay = true, nowMs = performance.now()): void {
    const sol = this.solveCurrent();
    const frame0 = frameFromSolve(0, this.active.scenario, sol, this.runState.remainingGal);
    this.liveTimeline = startTimeline(frame0, scripted, autoPlay ? nowMs : undefined);
    if (autoPlay) {
      const q = this.currentTankFlow(sol);
      if (q !== null && q > 0) this.runState = resumeRun(this.runState, nowMs);
    }
  }

  toggleLive(nowMs = performance.now()): void {
    if (!this.liveTimeline.active) {
      const drill = this.activeDrill;
      const scripted = drill ? drill.buildEvents() : [];
      this.startLive(scripted, true, nowMs);
      return;
    }
    if (this.liveTimeline.running) {
      this.pauseLive(nowMs);
      return;
    }
    const sol = this.solveCurrent();
    this.liveTimeline = {
      ...this.liveTimeline,
      running: true,
      scrubIndex: null,
      lastTickMs: nowMs,
    };
    const q = this.currentTankFlow(sol);
    if (q !== null && q > 0) this.runState = resumeRun(this.runState, nowMs);
  }

  pauseLive(nowMs = performance.now()): void {
    if (this.liveTimeline.running) {
      this.tickLive(nowMs);
    }
    this.liveTimeline = { ...this.liveTimeline, running: false, lastTickMs: null };
    this.runState = pauseRun(this.runState);
  }

  /** Stops the draining tank only: a mission's clock goes on, and its next tick drains the tank again if it still feeds the lay. */
  pauseTank(nowMs = performance.now()): FiregroundEvent[] {
    const fired = this.tickLive(nowMs);
    this.runState = pauseRun(this.runState);
    return fired;
  }

  stopLive(): void {
    this.liveTimeline = emptyTimeline();
    this.runState = pauseRun(this.runState);
  }

  scrubTo(index: number | null): void {
    if (index === null) {
      this.liveTimeline = { ...this.liveTimeline, scrubIndex: null };
      return;
    }
    const max = this.liveTimeline.frames.length - 1;
    if (max < 0) return;
    const clamped = Math.max(0, Math.min(max, Math.round(index)));
    this.runState = pauseRun(this.runState);
    this.liveTimeline = {
      ...this.liveTimeline,
      running: false,
      lastTickMs: null,
      scrubIndex: clamped,
    };
  }

  triggerQuickEvent(ev: QuickEvent, nowMs = performance.now()): boolean {
    if (!this.liveTimeline.active) {
      const sol0 = this.solveCurrent();
      const frame0 = frameFromSolve(0, this.active.scenario, sol0, this.runState.remainingGal);
      this.liveTimeline = startTimeline(frame0, [], undefined);
    }
    if (this.liveTimeline.scrubIndex !== null) {
      this.liveTimeline = { ...this.liveTimeline, scrubIndex: null };
    }
    const outcome = runIntent(this.active.scenario, ev.intent);
    if (!outcome.ok || outcome.scenario === undefined) return false;
    const next = withScenario(this.active, withElementIds(outcome.scenario));
    this.replace(next, "");
    const sol = this.solveCurrent();
    const nextT = Math.round((this.liveTimeline.elapsedSec + 0.5) * 10) / 10;
    const frame = frameFromSolve(nextT, this.active.scenario, sol, this.runState.remainingGal, ev.label);
    this.liveTimeline = {
      ...this.liveTimeline,
      elapsedSec: nextT,
      lastTickMs: this.liveTimeline.running ? nowMs : null,
      frames: appendFrame(this.liveTimeline.frames, frame),
      lastEvent: { tSec: nextT, title: ev.label, detail: ev.detail },
    };
    return true;
  }

  tickLive(nowMs = performance.now()): FiregroundEvent[] {
    const fired: FiregroundEvent[] = [];
    let sol = this.solveCurrent();
    if (this.runState.running) {
      const q = this.currentTankFlow(sol);
      this.runState = advanceRun(this.runState, this.active.scenario.source.tank, q, nowMs);
      sol = this.solveCurrent();
    }
    const tl = this.liveTimeline;
    if (!tl.active || !tl.running || tl.lastTickMs === null) return fired;
    const dtSec = Math.max(0, (nowMs - tl.lastTickMs) / 1000);
    if (dtSec === 0) return fired;

    const nextElapsed = Math.round((tl.elapsedSec + dtSec) * 10) / 10;
    const due = dueEvents(tl, nextElapsed);
    let nextFrames = tl.frames;
    let nextFiredIds = tl.firedIds;
    let lastEvent = tl.lastEvent;

    for (const ev of due) {
      const outcome = runIntent(this.active.scenario, ev.intent);
      if (outcome.ok && outcome.scenario !== undefined) {
        this.active = withScenario(this.active, withElementIds(outcome.scenario));
        sol = this.solveCurrent();
      }
      // The crew did it, not the user: undo and redo must not take it back.
      this.past = this.past.map((entry) => afterEvent(entry, ev));
      this.future = this.future.map((entry) => afterEvent(entry, ev));
      nextFiredIds = [...nextFiredIds, ev.id];
      lastEvent = { tSec: nextElapsed, title: ev.title, detail: ev.detail };
      fired.push(ev);
      nextFrames = appendFrame(
        nextFrames,
        frameFromSolve(nextElapsed, this.active.scenario, sol, this.runState.remainingGal, ev.title),
      );
    }

    if (due.length === 0) {
      const lastRecorded = nextFrames.at(-1)?.tSec ?? -1;
      if (nextElapsed - lastRecorded >= 0.45) {
        nextFrames = appendFrame(
          nextFrames,
          frameFromSolve(nextElapsed, this.active.scenario, sol, this.runState.remainingGal),
        );
      }
    }

    // Keep tank clock coupled to live play when tank has water & flow.
    const tankFlow = this.currentTankFlow(sol);
    if (tankFlow !== null && tankFlow > 0 && !this.runState.running && (this.runState.remainingGal ?? 0) > 0) {
      this.runState = resumeRun(this.runState, nowMs);
    }

    this.liveTimeline = {
      ...tl,
      elapsedSec: nextElapsed,
      lastTickMs: nowMs,
      frames: nextFrames,
      firedIds: nextFiredIds,
      lastEvent,
    };
    return fired;
  }

  startDrill(id: string, nowMs = performance.now()): DrillDefinition | null {
    const drill = drillById(id);
    if (!drill) return null;
    if (this.activeDrillId === null) {
      if (this.dirty) this.persist();
      else this.clearSaveTimer();
      this.preDrillDoc = this.active;
      this.preDrillPreset = this.preset;
      this.preDrillPast = this.past;
      this.preDrillFuture = this.future;
    }
    const scenario = drill.buildScenario();
    const doc = wrapScenario(scenario);
    this.past = [];
    this.future = [];
    this.burstKey = "";
    this.burstAt = 0;
    this.active = doc;
    this.baseline = doc;
    this.preset = null;
    this.activeDrillId = drill.id;
    this.clearPractice(true);
    this.runState = startRun(scenario.source.tank);
    const scripted = drill.buildEvents();
    this.startLive(scripted, drill.kind === "live", nowMs);
    return drill;
  }

  restartDrill(nowMs = performance.now()): DrillDefinition | null {
    return this.activeDrillId ? this.startDrill(this.activeDrillId, nowMs) : null;
  }

  exitDrill(): boolean {
    if (this.activeDrillId === null) return false;
    this.activeDrillId = null;
    this.liveTimeline = emptyTimeline();
    this.runState = pauseRun(this.runState);
    if (this.preDrillDoc) {
      this.active = this.preDrillDoc;
      this.baseline = this.preDrillDoc;
      this.preset = this.preDrillPreset;
      this.past = this.preDrillPast;
      this.future = this.preDrillFuture;
      this.burstKey = "";
      this.burstAt = 0;
      this.runState = startRun(this.preDrillDoc.scenario.source.tank);
      this.preDrillDoc = null;
      this.preDrillPreset = null;
      this.preDrillPast = [];
      this.preDrillFuture = [];
    }
    return true;
  }

  restartPractice(): void {
    this.epoch += 1;
    this.revealed = null;
    this.baselineDischarge = null;
    this.resetGuesses();
  }

  resetGuesses(): void {
    this.guesses.areaGuessM2 = null;
    this.guesses.flowGuessGpm = null;
    this.guesses.exploring = false;
  }

  tick(flowGpm: number | null, nowMs = performance.now()): void {
    const source = this.active.scenario.source;
    const external = !source.tank || source.hydrant || source.pool;
    this.runState = advanceRun(
      this.runState,
      source.tank,
      external ? null : flowGpm,
      nowMs,
    );
  }

  pause(flowGpm: number | null, nowMs = performance.now()): void {
    this.tick(flowGpm, nowMs);
    this.runState = pauseRun(this.runState);
  }

  resume(flowGpm: number | null, nowMs = performance.now()): void {
    const source = this.active.scenario.source;
    if (!source.tank || source.hydrant || source.pool) return;
    if (flowGpm === null || !Number.isFinite(flowGpm) || flowGpm <= 0) return;
    this.runState = resumeRun(this.runState, nowMs);
  }

  private scheduleSave(): void {
    if (!this.bootReady || this.autosaveLocked || this.activeDrillId !== null) return;
    this.dirty = true;
    this.status = "pending";
    this.clearSaveTimer();
    const now = Date.now();
    const delay =
      this.lastSavedAt === null
        ? MIN_SAVE_DELAY_MS
        : Math.max(MIN_SAVE_DELAY_MS, SAVE_SPACING_MS - (now - this.lastSavedAt));
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      this.persist();
    }, delay);
  }

  private clearSaveTimer(): void {
    if (this.saveTimer === undefined) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
  }

  private record(key: string, nowMs: number, held: boolean): void {
    const sameBurst =
      key !== "" && key === this.burstKey && (held || nowMs - this.burstAt < BURST_MS);
    if (!sameBurst) this.remember(false);
    this.burstKey = key;
    this.burstAt = nowMs;
    this.future = [];
  }

  private entry(withContext: boolean): HistoryEntry {
    if (!withContext) return { document: this.active };
    return {
      document: this.active,
      context: {
        base: this.baseline,
        presetId: this.preset,
        practiceEpoch: this.epoch,
        revealedPracticeKey: this.revealed,
        dischargeBaseline: this.copyBaseline(),
        guesses: { ...this.guesses },
      },
    };
  }

  private remember(withContext: boolean): void {
    this.past = [
      ...this.past.slice(-(HISTORY_MAX - 1)),
      this.entry(withContext),
    ];
  }

  private restoreEntry(entry: HistoryEntry): void {
    const previous = this.active;
    this.active = entry.document;
    this.burstKey = "";
    this.burstAt = 0;
    if (entry.context) {
      this.baseline = entry.context.base;
      this.preset = entry.context.presetId;
      this.epoch = entry.context.practiceEpoch;
      this.revealed = entry.context.revealedPracticeKey;
      this.baselineDischarge = entry.context.dischargeBaseline;
      Object.assign(this.guesses, entry.context.guesses);
      this.runState = startRun(entry.document.scenario.source.tank);
    } else {
      if (
        !sameTank(
          previous.scenario.source.tank,
          entry.document.scenario.source.tank,
        )
      ) {
        this.runState = startRun(entry.document.scenario.source.tank);
      }
      if (exerciseShape(previous) !== exerciseShape(entry.document)) {
        this.resetGuesses();
      }
    }
    this.scheduleSave();
  }

  private copyBaseline(): DischargeBaseline | null {
    const baseline = this.baselineDischarge;
    return baseline ? { key: baseline.key, values: [...baseline.values] } : null;
  }

  private clearHistory(): void {
    this.past = [];
    this.future = [];
    this.burstKey = "";
    this.burstAt = 0;
  }

  private clearPractice(bumpEpoch: boolean): void {
    if (bumpEpoch) this.epoch += 1;
    this.revealed = null;
    this.baselineDischarge = null;
    this.resetGuesses();
  }
}

let singleton: Workspace | undefined;

export function getWorkspace(initial: AppDocument, presetId: string): Workspace {
  return (singleton ??= new Workspace(initial, presetId));
}

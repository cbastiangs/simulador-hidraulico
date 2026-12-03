import { withElementIds } from "../hydraulics/scenario.ts";
import type { Tank } from "../hydraulics/tank.ts";
import { withScenario, type AppDocument } from "../model/document.ts";
import {
  advanceRun,
  pauseRun,
  resumeRun,
  startRun,
  type TankRun,
} from "../model/run.ts";
import { intentKey, runIntent, type Intent, type IntentOutcome } from "../model/commands/intents.ts";
import { exerciseIntentKey, runExerciseIntent, type ExerciseIntent, type ExerciseOutcome } from "../model/commands/exercise.ts";
import { readWorking, saveWorking } from "./storage.ts";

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
  private epoch = $state(0);
  private revealed = $state<string | null>(null);
  private baselineDischarge = $state.raw<DischargeBaseline | null>(null);
  private bootReady = $state(false);
  private status = $state<SaveState>("restoring");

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

  restore(useSaved = true): boolean {
    if (this.bootReady) return false;
    try {
      const saved = readWorking();
      if (!saved) return false;
      if (!useSaved) {
        this.status = "saved";
        return false;
      }
      this.active = saved;
      this.baseline = saved;
      this.preset = null;
      this.clearHistory();
      this.clearPractice(true);
      this.runState = startRun(saved.scenario.source.tank);
      this.status = "saved";
      return true;
    } catch {
      this.autosaveLocked = true;
      this.status = "restore-failed";
      return false;
    }
  }

  finishBoot(): void {
    if (this.bootReady) return;
    this.bootReady = true;
    if (!this.autosaveLocked) this.scheduleSave();
  }

  persist(): void {
    if (!this.bootReady || this.autosaveLocked || !this.dirty) return;
    this.clearSaveTimer();
    try {
      saveWorking(this.active);
      this.dirty = false;
      this.lastSavedAt = Date.now();
      this.status = "saved";
    } catch {
      this.status = "save-failed";
    }
  }

  replace(next: AppDocument, key = "", nowMs = performance.now()): void {
    if (next === this.active) return;
    const previous = this.active;
    this.record(key, nowMs);
    if (!sameTank(previous.scenario.source.tank, next.scenario.source.tank)) {
      this.runState = startRun(next.scenario.source.tank);
    }
    if (exerciseShape(previous) !== exerciseShape(next)) this.resetGuesses();
    this.active = next;
    this.scheduleSave();
  }

  /** Runs one typed edit; the only path from the screen into the document. */
  dispatch(intent: Intent): DispatchResult {
    const outcome = runIntent(this.active.scenario, intent);
    if (!outcome.ok || outcome.scenario === undefined) {
      return { outcome, removed: 0, changed: false };
    }
    const next = withScenario(this.active, withElementIds(outcome.scenario));
    const before = this.active.exercise?.assignments.length ?? 0;
    const after = next.exercise?.assignments.length ?? 0;
    this.replace(next, intentKey(intent));
    return { outcome, removed: Math.max(0, before - after), changed: true };
  }

  /** Runs one exercise edit; its document change is one history step like a lay edit. */
  dispatchExercise(intent: ExerciseIntent): ExerciseOutcome {
    const outcome = runExerciseIntent(this.active, intent);
    if (!outcome.ok) return outcome;
    this.replace(outcome.doc, exerciseIntentKey(intent));
    return outcome;
  }

  load(next: AppDocument, undoable: boolean, presetId: string | null = null): void {
    if (undoable) this.remember(true);
    else this.past = [];
    this.future = [];
    this.burstKey = "";
    this.burstAt = 0;
    this.active = next;
    this.baseline = next;
    this.preset = presetId;
    this.clearPractice(true);
    this.runState = startRun(next.scenario.source.tank);
    this.scheduleSave();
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
    if (!this.bootReady || this.autosaveLocked) return;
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

  private record(key: string, nowMs: number): void {
    const sameBurst =
      key !== "" && key === this.burstKey && nowMs - this.burstAt < BURST_MS;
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

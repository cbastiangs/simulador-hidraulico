import { feetToMeters } from "../../hydraulics/units.ts";
import { terminals, type AppDocument, type Assignment, type Exercise } from "../document.ts";

/** The NFA exercise's edits, kept apart from the lay's hydraulic intents. */
export type ExerciseIntent =
  | { kind: "add-exercise" }
  | { kind: "remove-exercise" }
  | { kind: "set-exercise-size"; field: "lengthM" | "widthM"; value: number }
  | { kind: "set-involved-fraction"; fraction: number }
  | { kind: "set-assignments"; assignments: Assignment[] };

export type ExerciseReason =
  | "no-exercise"
  | "unknown-nozzle"
  | "invalid-assignment"
  | "invalid-exercise-value";

export type ExerciseOutcome =
  | { ok: true; doc: AppDocument }
  | { ok: false; reason: ExerciseReason };

const failed = (reason: ExerciseReason): ExerciseOutcome => ({ ok: false, reason });
const withExercise = (doc: AppDocument, exercise: Exercise): ExerciseOutcome => ({ ok: true, doc: { ...doc, exercise } });

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const size = (value: number) => clamp(value, 0.1, 1000);
const fraction = (value: number) => clamp(value, 0, 1);

/** Runs one exercise edit against a parsed document. Pure. */
export function runExerciseIntent(doc: AppDocument, intent: ExerciseIntent): ExerciseOutcome {
  switch (intent.kind) {
    case "add-exercise":
      return withExercise(doc, {
        lengthM: feetToMeters(40),
        widthM: feetToMeters(30),
        involvedFraction: 0.25,
        assignments: [],
      });

    case "remove-exercise": {
      if (!doc.exercise) return { ok: true, doc };
      const { exercise: _, ...rest } = doc;
      return { ok: true, doc: rest };
    }

    case "set-exercise-size": {
      if (!doc.exercise) return failed("no-exercise");
      if (!Number.isFinite(intent.value)) return failed("invalid-exercise-value");
      return withExercise(doc, { ...doc.exercise, [intent.field]: size(intent.value) });
    }

    case "set-involved-fraction": {
      if (!doc.exercise) return failed("no-exercise");
      if (!Number.isFinite(intent.fraction)) return failed("invalid-exercise-value");
      return withExercise(doc, { ...doc.exercise, involvedFraction: fraction(intent.fraction) });
    }

    case "set-assignments": {
      if (!doc.exercise) return failed("no-exercise");
      const valid = new Set(terminals(doc.scenario).map((terminal) => terminal.nozzle.id!));
      const seen = new Set<string>();
      for (const assignment of intent.assignments) {
        if (!valid.has(assignment.nozzleId)) return failed("unknown-nozzle");
        if (!["attack", "confinement", "backup"].includes(assignment.role) || seen.has(assignment.nozzleId)) {
          return failed("invalid-assignment");
        }
        seen.add(assignment.nozzleId);
      }
      return withExercise(doc, { ...doc.exercise, assignments: intent.assignments });
    }
  }
}

/** Continuous exercise fields group as one undo step; taps do not. */
export function exerciseIntentKey(intent: ExerciseIntent): string {
  switch (intent.kind) {
    case "set-exercise-size": return `exercise:${intent.field}`;
    case "set-involved-fraction": return "exercise:fraction";
    case "add-exercise":
    case "remove-exercise":
    case "set-assignments":
      return "";
  }
}

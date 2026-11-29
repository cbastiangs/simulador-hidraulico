import type { Scenario } from "../hydraulics/scenario.ts";

/**
 * What the inspector is editing. Every element is named by its stable id;
 * a joint is the downstream coupling of a hose, and the pump owns joint 0.
 * Indexes are derived for the drawing and the current edit helpers, never
 * stored in the selection.
 */
export type Selection =
  | { kind: "section"; id: string }
  | { kind: "joint"; id: string }
  | { kind: "nozzle"; id: string; reachFirst?: boolean }
  | { kind: "pump" };

type LineLike = Pick<Scenario, "sections" | "nozzle">;

export function sectionIndex(line: LineLike, id: string): number {
  return line.sections.findIndex((section) => section.id === id);
}

/** The coupling after the hose `id`; null when the hose is no longer in the line. */
export function jointIndex(line: LineLike, id: string): number | null {
  const index = sectionIndex(line, id);
  return index < 0 ? null : index + 1;
}

/** The position the selection names in the line, or null when it no longer exists. */
export function selectionIndex(line: LineLike, selection: Selection): number | null {
  if (selection.kind === "pump") return 0;
  if (selection.kind === "section") {
    const index = sectionIndex(line, selection.id);
    return index < 0 ? null : index;
  }
  if (selection.kind === "joint") return jointIndex(line, selection.id);
  return line.nozzle.id === selection.id ? line.sections.length : null;
}

export function selectionExists(line: LineLike, selection: Selection): boolean {
  return selection.kind === "pump" || selectionIndex(line, selection) !== null;
}

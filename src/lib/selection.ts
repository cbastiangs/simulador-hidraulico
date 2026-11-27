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

export function sectionIndex(scenario: Scenario, id: string): number {
  return scenario.sections.findIndex((section) => section.id === id);
}

/** The coupling after the hose `id`; null when the hose is no longer in the line. */
export function jointIndex(scenario: Scenario, id: string): number | null {
  const index = sectionIndex(scenario, id);
  return index < 0 ? null : index + 1;
}

/** The position the selection names in the line, or null when it no longer exists. */
export function selectionIndex(scenario: Scenario, selection: Selection): number | null {
  if (selection.kind === "pump") return 0;
  if (selection.kind === "section") {
    const index = sectionIndex(scenario, selection.id);
    return index < 0 ? null : index;
  }
  if (selection.kind === "joint") return jointIndex(scenario, selection.id);
  return scenario.nozzle.id === selection.id ? scenario.sections.length : null;
}

export function selectionExists(scenario: Scenario, selection: Selection): boolean {
  return selection.kind === "pump" || selectionIndex(scenario, selection) !== null;
}

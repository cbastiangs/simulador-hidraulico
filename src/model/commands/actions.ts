import type { LineData, Scenario } from "../../hydraulics/scenario.ts";
import { insertWyeAtJoint, sectionLimit, wyeLimit, type BranchReason } from "./branch.ts";
import * as edit from "./edit.ts";
import { jointIndex, sectionIndex, type Selection } from "../selection.ts";
import { anchorAt, type LineView } from "../line.ts";

/**
 * Every verb the screen offers, defined once (UX.md §10.5). The context
 * menu, the floating toolbar and the selection panel all draw from this
 * list, so applicability, blocked reasons and what gets selected afterwards
 * cannot differ between them. The labels and their Spanish wording live at
 * the view edge (`src/lib/format/actions.ts`).
 */

/** What an action applies to: a selected element, or the whole line (empty canvas, the Línea section). */
export type Target = Selection | { kind: "line" };

export type ActionContext = {
  scenario: LineData;
  tree: Scenario;
  view: LineView;
  target: Target;
  /** The pressure the line needs at the pump, for "apply required". */
  requiredPsi: number | null;
};

export type Outcome = {
  line?: LineData;
  /**
   * The hose a line edit was made at, so a new hose joins its segment;
   * absent when the edit introduces no unassigned hose.
   */
  anchor?: string;
  /** An edit of the whole lay's tree (a new wye), not of the drawn line, and the line to draw after it. */
  tree?: { tree: Scenario; path: string[] };
  /** What to select afterwards; null clears the selection; absent keeps it. */
  select?: Selection | null;
  /** A view change: no edit, no undo step. */
  view?: "fit";
};

/** Why an action cannot run now. */
export type ActionReason =
  | BranchReason
  | "unknown-target"
  | "section-too-short"
  | "last-section"
  | "wye-separates-sections"
  | "line-needs-a-section"
  | "branch-needs-a-section"
  | "pump-outlet-joins-nothing"
  | "no-section-before-pump"
  | "open-end-has-no-bale"
  | "required-pressure-unavailable"
  | "open-end-has-no-required-pressure";

/** A closed key for the action's wording; resolved by `labelOf` at the UI edge. */
export type ActionLabel =
  | "insert-section-before"
  | "insert-section-after"
  | "split-section"
  | "split-section-short"
  | "join-next-section"
  | "lock-length"
  | "unlock-length"
  | "remove-section"
  | "insert-section-at-joint"
  | "join-sections"
  | "add-wye"
  | "add-trifurca"
  | "view-section-before"
  | "view-section-after"
  | "open-nozzle"
  | "close-nozzle"
  | "attach-nozzle"
  | "detach-nozzle"
  | "insert-section-at-outlet"
  | "apply-required-pressure"
  | "fit-line";

export type Action = {
  id: string;
  label: ActionLabel | ((c: ActionContext) => ActionLabel);
  /** The toolbar's shorter wording. */
  short?: ActionLabel | ((c: ActionContext) => ActionLabel);
  on: Target["kind"][];
  /** In the floating toolbar / sheet at peek: at most QUICK_MAX per target. */
  quick?: boolean;
  /** In the right-click / long-press menu. */
  menu?: boolean;
  /** The panel offers it as a field (a lever, a switch, a chip): no extra button there. */
  field?: boolean;
  /**
   * Adds or removes a piece, which the canvas does (the pieces strip; the
   * menu too): never in the toolbar or the panel.
   */
  placed?: boolean;
  /** Removes something: red, last. Undo covers it like every edit. */
  danger?: boolean;
  /** Why it can't run now, shown beside it; null when it can. */
  blocked?: (c: ActionContext) => ActionReason | null;
  run: (c: ActionContext) => Outcome;
};

export type Place = "quick" | "menu" | "panel";

export const QUICK_MAX = 4;

/** The target's position in the drawn line, or null when its id no longer exists. */
export function actionIndex(c: ActionContext): number | null {
  if (c.target.kind === "section") {
    const index = sectionIndex(c.view.line, c.target.id);
    return index < 0 ? null : index;
  }
  if (c.target.kind === "joint") return jointIndex(c.view.line, c.target.id);
  return 0;
}

const index = actionIndex;
const count = (c: ActionContext) => c.view.line.sections.length;
const sectionAt = (c: ActionContext) => {
  const i = index(c);
  return i === null ? undefined : c.view.line.sections[i];
};

/** Blocks a target whose selection no longer exists, before running its own check. */
const blockedAt = (c: ActionContext, check?: (c: ActionContext, i: number) => ActionReason | null): ActionReason | null => {
  const i = index(c);
  if (i === null) return "unknown-target";
  return check ? check(c, i) : null;
};

/** Runs on a target that still exists; a stale selection is a no-op. */
const runAt = (c: ActionContext, run: (i: number) => Outcome): Outcome => {
  const i = index(c);
  return i === null ? {} : run(i);
};

// A branched lay's drawn line (UX.md §2): hoses never merge across a wye,
// and each of its lines keeps at least one hose.
const acrossWye = (c: ActionContext, joint: number): ActionReason | null =>
  c.view.junctions.some((j) => j.joint === joint) ? "wye-separates-sections" : null;
function aloneInItsLine(c: ActionContext, i: number) {
  const wyes = c.view.junctions.map((j) => j.joint);
  const start = Math.max(0, ...wyes.filter((j) => j <= i));
  const end = Math.min(count(c), ...wyes.filter((j) => j > i));
  return end - start <= 1;
}

const insertAt = (c: ActionContext, at: number): Outcome => {
  const neighbor = c.view.line.sections[Math.min(at, c.view.line.sections.length - 1)] ?? c.view.line.sections.at(-1);
  return {
    line: edit.insertSection(c.view.line, at),
    anchor: anchorAt(c.view, actionIndex(c) ?? 0),
    select: neighbor?.id === undefined ? undefined : { kind: "section", id: neighbor.id },
  };
};

export const ACTIONS: Action[] = [
  // Hose
  {
    id: "hose.insert-before",
    placed: true,
    label: "insert-section-before",
    on: ["section"],
    menu: true,
    blocked: (c) => blockedAt(c, (c) => sectionLimit(c.tree)),
    run: (c) => runAt(c, (i) => insertAt(c, i)),
  },
  {
    id: "hose.insert-after",
    placed: true,
    label: "insert-section-after",
    on: ["section"],
    menu: true,
    blocked: (c) => blockedAt(c, (c) => sectionLimit(c.tree)),
    run: (c) => runAt(c, (i) => insertAt(c, i + 1)),
  },
  {
    id: "hose.split",
    label: "split-section",
    short: "split-section-short",
    on: ["section"],
    quick: true,
    menu: true,
    blocked: (c) => blockedAt(c, (c, i) => (c.view.line.sections[i].lengthM < 2 ? "section-too-short" : sectionLimit(c.tree))),
    run: (c) =>
      runAt(c, (i) => ({
        line: edit.splitSection(c.view.line, i),
        anchor: c.target.kind === "section" ? c.target.id : undefined,
        select: c.target as Selection,
      })),
  },
  {
    id: "hose.join-next",
    label: "join-next-section",
    on: ["section"],
    menu: true,
    blocked: (c) => blockedAt(c, (c, i) => (i >= count(c) - 1 ? "last-section" : acrossWye(c, i + 1))),
    run: (c) => runAt(c, (i) => ({ line: edit.mergeAtJoint(c.scenario, i + 1), select: c.target as Selection })),
  },
  {
    id: "hose.lock",
    label: (c) => (sectionAt(c)?.lengthFree ? "unlock-length" : "lock-length"),
    on: ["section"],
    menu: true,
    field: true,
    blocked: (c) => blockedAt(c),
    run: (c) => runAt(c, (i) => ({ line: edit.toggleLengthLock(c.scenario, i) })),
  },
  {
    id: "hose.remove",
    placed: true,
    label: "remove-section",
    on: ["section"],
    menu: true,
    danger: true,
    blocked: (c) =>
      blockedAt(c, (c, i) =>
        count(c) <= 1 ? "line-needs-a-section" : aloneInItsLine(c, i) ? "branch-needs-a-section" : null),
    run: (c) =>
      runAt(c, (i) => {
        const neighbor = c.scenario.sections[i - 1] ?? c.scenario.sections[i + 1];
        return {
          line: edit.removeSection(c.scenario, i),
          select: neighbor?.id === undefined ? null : { kind: "section", id: neighbor.id },
        };
      }),
  },

  // Coupling (joint 0, the pump outlet, belongs to the pump)
  {
    id: "joint.insert",
    placed: true,
    label: "insert-section-at-joint",
    on: ["joint"],
    menu: true,
    blocked: (c) => blockedAt(c, (c) => sectionLimit(c.tree)),
    run: (c) => runAt(c, (i) => insertAt(c, i)),
  },
  {
    id: "joint.join",
    label: "join-sections",
    // Not in the toolbar: its "remove" removes a plain coupling by joining the hoses.
    on: ["joint"],
    menu: true,
    blocked: (c) => blockedAt(c, (c, i) => (i === 0 ? "pump-outlet-joins-nothing" : i >= count(c) ? "last-section" : acrossWye(c, i))),
    run: (c) =>
      runAt(c, (i) => {
        const neighbor = c.scenario.sections[i - 1];
        return {
          line: edit.mergeAtJoint(c.scenario, i),
          select: neighbor?.id === undefined ? null : { kind: "section", id: neighbor.id },
        };
      }),
  },
  // A wye or trifurco at any coupling (ROADMAP §10e item 0): the line goes on through its first outlet.
  {
    id: "joint.wye",
    placed: true,
    label: "add-wye",
    on: ["joint"],
    menu: true,
    blocked: (c) => blockedAt(c, (c, i) => wyeLimit(c.tree, c.view, i, "wye")),
    run: (c) => runAt(c, (i) => ({ tree: insertWyeAtJoint(c.tree, c.view, i, "wye") })),
  },
  {
    id: "joint.trifurca",
    placed: true,
    label: "add-trifurca",
    on: ["joint"],
    menu: true,
    blocked: (c) => blockedAt(c, (c, i) => wyeLimit(c.tree, c.view, i, "trifurca")),
    run: (c) => runAt(c, (i) => ({ tree: insertWyeAtJoint(c.tree, c.view, i, "trifurca") })),
  },
  {
    id: "joint.hose-before",
    label: "view-section-before",
    on: ["joint"],
    blocked: (c) => blockedAt(c, (c, i) => (i === 0 ? "no-section-before-pump" : null)),
    run: (c) =>
      runAt(c, (i) => {
        const neighbor = c.scenario.sections[i - 1];
        return { select: neighbor?.id === undefined ? null : { kind: "section", id: neighbor.id } };
      }),
  },
  {
    id: "joint.hose-after",
    label: "view-section-after",
    on: ["joint"],
    blocked: (c) => blockedAt(c, (c, i) => (i >= count(c) ? "last-section" : null)),
    run: (c) =>
      runAt(c, (i) => {
        const neighbor = c.scenario.sections[i];
        return { select: neighbor?.id === undefined ? null : { kind: "section", id: neighbor.id } };
      }),
  },

  // Nozzle
  {
    id: "nozzle.toggle",
    label: (c) => (c.scenario.nozzle.open ? "close-nozzle" : "open-nozzle"),
    on: ["nozzle"],
    menu: true,
    field: true,
    blocked: (c) => (c.scenario.nozzle.design === "open-end" ? "open-end-has-no-bale" : null),
    run: (c) => ({ line: edit.setNozzleOpen(c.scenario, !c.scenario.nozzle.open) }),
  },
  {
    id: "nozzle.remove",
    placed: true,
    label: (c) => (c.scenario.nozzle.design === "open-end" ? "attach-nozzle" : "detach-nozzle"),
    on: ["nozzle"],
    menu: true,
    blocked: (c) => (c.view.line.sections.length ? null : "line-needs-a-section"),
    run: (c) => ({ line: c.scenario.nozzle.design === "open-end" ? edit.attachNozzle(c.scenario) : edit.removeNozzle(c.scenario) }),
  },

  // Pump
  {
    id: "pump.insert-at-outlet",
    placed: true,
    label: "insert-section-at-outlet",
    on: ["pump"],
    menu: true,
    blocked: (c) => (c.view.line.sections.length ? sectionLimit(c.tree) : "line-needs-a-section"),
    run: (c) => insertAt(c, 0),
  },
  {
    id: "pump.apply-required",
    label: "apply-required-pressure",
    on: ["pump"],
    menu: true,
    field: true,
    blocked: (c) =>
      c.requiredPsi === null ? "required-pressure-unavailable" : c.scenario.nozzle.design === "open-end" ? "open-end-has-no-required-pressure" : null,
    run: (c) => ({ line: c.requiredPsi === null ? c.scenario : edit.setSourcePressure(c.scenario, c.requiredPsi) }),
  },

  // The whole line
  {
    id: "view.fit",
    label: "fit-line",
    on: ["line"],
    menu: true,
    field: true,
    run: () => ({ view: "fit" }),
  },
];

/** The actions shown for a target in one place; danger last. */
export function actionsFor(target: Target, place: Place): Action[] {
  return ACTIONS.filter(
    (a) =>
      a.on.includes(target.kind) && (place === "panel" ? !a.field && !a.placed : place === "quick" ? a.quick && !a.placed : a.menu),
  ).sort((a, b) => Number(!!a.danger) - Number(!!b.danger));
}

// The toolbar stays one short row (UX.md §10.1).
if (import.meta.env?.DEV) {
  for (const kind of ["section", "joint", "nozzle", "pump", "line"] as const) {
    const n = ACTIONS.filter((a) => a.quick && a.on.includes(kind)).length;
    if (n > QUICK_MAX) console.error(`actions.ts: ${n} quick actions on ${kind}, at most ${QUICK_MAX}`);
  }
}

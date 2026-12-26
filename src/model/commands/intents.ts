import { HOSE_SIZES, type FittingKind, type MethodId } from "../../hydraulics/references.ts";
import type { LineData, Scenario } from "../../hydraulics/scenario.ts";
import type { WyeDevice } from "../../hydraulics/catalog.ts";
import { WATEROUS_CX } from "../../hydraulics/pump.ts";
import { CAPACITY, DEFAULT_HYDRANT, MAX_REFERENCE_PSI, parseHydrant, type HydrantSupply } from "../../hydraulics/supply.ts";
import { POOL, parsePool, type PoolSupply } from "../../hydraulics/pool.ts";
import { applyApparatus, type Apparatus, type ApparatusReason } from "./apparatus.ts";
import { ACTIONS, type ActionReason, type Target } from "./actions.ts";
import * as branch from "./branch.ts";
import * as edit from "./edit.ts";
import { place as placePiece, spotsFor, type BlockedReason, type PieceId, type Spot } from "./pieces.ts";
import { editLine, lineTo, segmentAt, type BranchPath, type LineView } from "../line.ts";
import { jointIndex, sectionIndex, type Selection } from "../selection.ts";

/**
 * The typed edit interface (ARCHITECTURE.md §5.4). A caller names the element
 * it changes and the value; the model resolves positions, applies the edit
 * and reports what should be selected next. No caller builds a whole
 * `Scenario` or calls a positional helper.
 *
 * `line` is the branch path of the line being edited. It is a list of stable
 * branch ids, not a position: a section or joint id is resolved inside that
 * line, and `editLine` writes the result back by id.
 */

export type JointTarget = { kind: "pump" } | { kind: "section"; id: string };

export type Intent =
  | {
      kind: "action";
      id: string;
      target: Target;
      line: BranchPath;
      requiredPsi: number | null;
    }
  | { kind: "place"; piece: PieceId; spot: Spot; line: BranchPath }
  | { kind: "move-coupling"; line: BranchPath; sectionId: string; runM: number; elevationM: number; headingDeg?: number | null; /** One value per press of the pointer: all that a drag does is one undo step. */ drag?: string }
  | { kind: "set-heading"; line: BranchPath; sectionId: string; headingDeg: number | null }
  | { kind: "toggle-length-lock"; line: BranchPath; sectionId: string }
  | { kind: "set-section-hose"; line: BranchPath; sectionId: string; hoseSizeId: string }
  | { kind: "set-section-c"; line: BranchPath; sectionId: string; frictionCoefficient: number }
  | { kind: "set-section-length"; line: BranchPath; sectionId: string; lengthM: number }
  | { kind: "set-end-elevation"; line: BranchPath; sectionId: string; endElevationM: number }
  | { kind: "set-outlet-size"; line: BranchPath; outletSizeIn?: number }
  | { kind: "toggle-fitting"; line: BranchPath; joint: JointTarget; fitting: FittingKind }
  | { kind: "set-nozzle-open"; line: BranchPath; open: boolean }
  | { kind: "toggle-nozzle"; line: BranchPath }
  | { kind: "set-nozzle-setting"; line: BranchPath; flowGpm: number }
  | { kind: "set-nozzle-pattern"; line: BranchPath; pattern: number }
  | { kind: "set-nozzle-aim"; line: BranchPath; aimDeg: number }
  | { kind: "set-nozzle-spec"; line: BranchPath; specId: string }
  | { kind: "set-nozzle-rating"; line: BranchPath; ratedFlowGpm?: number; ratedPressurePsi?: number }
  | { kind: "set-tank"; capacityGal: number | null }
  | { kind: "set-tank-level"; remainingGal: number }
  | { kind: "refill-tank" }
  | { kind: "set-pump-installed"; installed: boolean }
  | { kind: "set-pump-mode"; mode: "pressure" | "rpm" }
  | { kind: "set-water-source"; source: "tank" | "hydrant" | "pool" }
  | { kind: "set-hydrant"; changes: Partial<HydrantSupply> }
  | { kind: "set-pool"; changes: Partial<PoolSupply> }
  | { kind: "apply-apparatus"; apparatus: Apparatus }
  | { kind: "set-name"; name: string }
  | { kind: "set-method"; methodId: MethodId }
  | { kind: "set-floor"; floorHeightM: number }
  | { kind: "set-auto-fittings"; on: boolean }
  | { kind: "set-source-pressure"; pressurePsi: number }
  | { kind: "set-pump-speed"; speedRpm: number }
  | { kind: "toggle-gate"; path: BranchPath }
  | { kind: "set-gate-opening"; path: BranchPath; opening: number }
  | { kind: "set-device"; path: BranchPath; device: WyeDevice }
  | { kind: "connect-outlet"; path: BranchPath; hoseSizeId?: string }
  | { kind: "disconnect-outlet"; path: BranchPath };

export type IntentReason =
  | ActionReason
  | BlockedReason
  | "unknown-line"
  | "unknown-target"
  | "unknown-action"
  | "edit-refused"
  | "unknown-outlet"
  | "no-tank"
  | "invalid-tank-capacity"
  | "invalid-tank-level"
  | "no-pump"
  | "no-hydrant"
  | "no-pool"
  | "invalid-hydrant-config"
  | "invalid-pool-config"
  | ApparatusReason;

/** A command result: a new scenario, or the reason it did nothing. */
export type IntentOutcome =
  | {
      ok: true;
      scenario?: Scenario;
      /** The line to draw next after a tree edit; unchanged otherwise. */
      path?: BranchPath;
      /** What to select afterwards; null clears it; absent keeps it. */
      select?: Selection | null;
      /** A view command, not an edit. */
      view?: "fit";
      /** The document was replaced and the canvas should refit. */
      refit?: boolean;
    }
  | { ok: false; reason: IntentReason };

const failed = (reason: IntentReason): IntentOutcome => ({ ok: false, reason });
const changed = (scenario: Scenario, extra: Omit<Extract<IntentOutcome, { ok: true }>, "ok" | "scenario"> = {}): IntentOutcome =>
  ({ ok: true, scenario, ...extra });

function viewOf(scenario: Scenario, path: BranchPath): LineView | null {
  // An empty path is the root line. A nonempty path must name a segment.
  if (path.length && !segmentAt(scenario, path)) return null;
  return lineTo(scenario, path);
}

function lineEdit(
  scenario: Scenario,
  path: BranchPath,
  change: (view: LineView) => LineData,
): IntentOutcome {
  const view = viewOf(scenario, path);
  if (!view) return failed("unknown-line");
  const next = change(view);
  if (next === view.line) return failed("edit-refused");
  const tree = editLine(scenario, view, next);
  return tree === scenario ? failed("edit-refused") : changed(tree);
}

/** An edit of the line's nozzle. An outlet without a hose has none, and an open end has no bale. */
function nozzleEdit(scenario: Scenario, path: BranchPath, change: (view: LineView) => LineData, bale = false): IntentOutcome {
  const view = viewOf(scenario, path);
  if (view && !view.line.sections.length) return failed("line-needs-section");
  if (view && bale && view.line.nozzle.design === "open-end") return failed("open-end-has-no-bale");
  return lineEdit(scenario, path, change);
}

function sectionOf(view: LineView, id: string): number | null {
  const index = sectionIndex(view.line, id);
  return index < 0 ? null : index;
}

function jointOf(view: LineView, target: JointTarget): number | null {
  if (target.kind === "pump") return 0;
  return jointIndex(view.line, target.id);
}

function applyOutcome(scenario: Scenario, view: LineView, out: {
  line?: LineData;
  anchor?: string;
  tree?: { tree: Scenario; path: BranchPath };
  select?: Selection | null;
  view?: "fit";
}): IntentOutcome {
  let next = scenario;
  let path: BranchPath | undefined;
  let edited = false;
  if (out.line) {
    next = editLine(scenario, view, out.line, out.anchor);
    if (next === scenario) return failed("edit-refused");
    edited = true;
  }
  if (out.tree) {
    next = out.tree.tree;
    path = out.tree.path;
    edited = true;
  }
  const extra = {
    ...(path ? { path } : {}),
    ...(out.select !== undefined ? { select: out.select } : {}),
    ...(out.view ? { view: out.view } : {}),
  };
  return edited ? changed(next, extra) : { ok: true, ...extra };
}

function piecesBlocked(piece: PieceId, spot: Spot, view: LineView, tree: Scenario): BlockedReason | null {
  const same = (a: Spot, b: Spot) => JSON.stringify(a) === JSON.stringify(b);
  return spotsFor(piece, view, tree).find((option) => same(option.spot, spot))?.blocked ?? null;
}

/**
 * Runs one edit against a parsed scenario. Pure: no persistence, no view state.
 * Whatever the edit, none leaves more hoses than a lay may have: such a lay
 * could not be saved or opened again.
 */
export function runIntent(scenario: Scenario, intent: Intent): IntentOutcome {
  const outcome = runEdit(scenario, intent);
  if (outcome.ok && outcome.scenario && branch.totalSections(outcome.scenario) > Math.max(branch.BRANCH_LIMITS.sections, branch.totalSections(scenario))) {
    return failed("section-limit");
  }
  return outcome;
}

function runEdit(scenario: Scenario, intent: Intent): IntentOutcome {
  switch (intent.kind) {
    case "action": {
      const view = viewOf(scenario, intent.line);
      if (!view) return failed("unknown-line");
      const action = ACTIONS.find((candidate) => candidate.id === intent.id);
      if (!action || !action.on.includes(intent.target.kind)) return failed("unknown-action");
      const context = {
        scenario: view.line,
        tree: scenario,
        view,
        target: intent.target,
        requiredPsi: intent.requiredPsi,
      };
      const reason = action.blocked?.(context);
      if (reason) return failed(reason);
      return applyOutcome(scenario, view, action.run(context));
    }

    case "place": {
      const view = viewOf(scenario, intent.line);
      if (!view) return failed("unknown-line");
      const blocked = piecesBlocked(intent.piece, intent.spot, view, scenario);
      if (blocked) return failed(blocked);
      const placed = placePiece(intent.piece, intent.spot, view, scenario);
      if (!placed.line && !placed.tree && placed.select === undefined) return failed("unknown-target");
      const outcome = applyOutcome(scenario, view, placed);
      return outcome.ok && placed.tree ? { ...outcome, refit: true } : outcome;
    }

    case "move-coupling":
      return lineEdit(scenario, intent.line, (view) => {
        const i = sectionOf(view, intent.sectionId);
        return i === null ? view.line : edit.moveCoupling(view.line, i, {
          runM: intent.runM,
          elevationM: intent.elevationM,
          ...(intent.headingDeg === undefined ? {} : { headingDeg: intent.headingDeg }),
        });
      });

    case "set-heading":
      return lineEdit(scenario, intent.line, (view) => {
        const i = sectionOf(view, intent.sectionId);
        return i === null ? view.line : edit.setHeading(view.line, i, intent.headingDeg ?? undefined);
      });

    case "toggle-length-lock":
      return lineEdit(scenario, intent.line, (view) => {
        const i = sectionOf(view, intent.sectionId);
        return i === null ? view.line : edit.toggleLengthLock(view.line, i);
      });

    case "set-section-hose":
      return lineEdit(scenario, intent.line, (view) => {
        const i = sectionOf(view, intent.sectionId);
        return i === null ? view.line : edit.setSectionHose(view.line, i, intent.hoseSizeId);
      });

    case "set-section-c":
      return lineEdit(scenario, intent.line, (view) => {
        const i = sectionOf(view, intent.sectionId);
        return i === null ? view.line : edit.setSectionC(view.line, i, intent.frictionCoefficient);
      });

    case "set-section-length":
      return lineEdit(scenario, intent.line, (view) => {
        const i = sectionOf(view, intent.sectionId);
        return i === null ? view.line : edit.setSectionLength(view.line, i, intent.lengthM);
      });

    case "set-end-elevation":
      return lineEdit(scenario, intent.line, (view) => {
        const i = sectionOf(view, intent.sectionId);
        return i === null ? view.line : edit.setEndElevation(view.line, i, intent.endElevationM);
      });

    case "set-outlet-size":
      return lineEdit(scenario, intent.line, (view) => edit.setOutletSize(view.line, intent.outletSizeIn));

    case "toggle-fitting":
      return lineEdit(scenario, intent.line, (view) => {
        const joint = jointOf(view, intent.joint);
        return joint === null ? view.line : edit.toggleFitting(view.line, joint, intent.fitting);
      });

    case "set-nozzle-open":
      return nozzleEdit(scenario, intent.line, (view) => edit.setNozzleOpen(view.line, intent.open), true);

    case "toggle-nozzle":
      return nozzleEdit(scenario, intent.line, (view) => edit.setNozzleOpen(view.line, !view.line.nozzle.open), true);

    case "set-nozzle-setting":
      return lineEdit(scenario, intent.line, (view) => edit.setNozzleSetting(view.line, intent.flowGpm));

    case "set-nozzle-pattern":
      return lineEdit(scenario, intent.line, (view) => edit.setNozzlePattern(view.line, intent.pattern));

    case "set-nozzle-aim":
      return lineEdit(scenario, intent.line, (view) => edit.setNozzleAim(view.line, intent.aimDeg));

    case "set-nozzle-spec":
      return nozzleEdit(scenario, intent.line, (view) => edit.setNozzleSpec(view.line, intent.specId));

    case "set-nozzle-rating":
      return nozzleEdit(scenario, intent.line, (view) => edit.setNozzleRating(view.line, {
        ...(intent.ratedFlowGpm === undefined ? {} : { ratedFlowGpm: intent.ratedFlowGpm }),
        ...(intent.ratedPressurePsi === undefined ? {} : { ratedPressurePsi: intent.ratedPressurePsi }),
      }));

    case "set-tank": {
      if (intent.capacityGal === null) {
        const { tank: _, ...source } = scenario.source;
        return changed({ ...scenario, source });
      }
      if (!Number.isFinite(intent.capacityGal) || intent.capacityGal <= 0) return failed("invalid-tank-capacity");
      // A new tank starts full; resizing one keeps its water, capped at the new capacity.
      const before = scenario.source.tank;
      const remainingGal = before ? Math.min(intent.capacityGal, before.remainingGal) : intent.capacityGal;
      return changed({ ...scenario, source: { ...scenario.source,
        tank: { capacityGal: intent.capacityGal, remainingGal } } });
    }

    case "set-tank-level": {
      const tank = scenario.source.tank;
      if (!tank) return failed("no-tank");
      if (!Number.isFinite(intent.remainingGal)) return failed("invalid-tank-level");
      const remainingGal = Math.min(tank.capacityGal, Math.max(0, intent.remainingGal));
      return changed({ ...scenario, source: { ...scenario.source, tank: { ...tank, remainingGal } } });
    }

    case "refill-tank": {
      const tank = scenario.source.tank;
      if (!tank) return failed("no-tank");
      return changed({ ...scenario, source: { ...scenario.source, tank: { ...tank, remainingGal: tank.capacityGal } } });
    }

    case "set-pump-installed":
      return changed({
        ...scenario,
        source: intent.installed
          ? { ...scenario.source, pump: { curve: structuredClone(WATEROUS_CX), mode: "pressure", speedRpm: WATEROUS_CX.referenceRpm } }
          : { ...scenario.source, pump: undefined, pool: undefined, hydrant: undefined },
      });

    case "set-pump-mode": {
      const pump = scenario.source.pump;
      if (!pump) return failed("no-pump");
      return changed({ ...scenario, source: { ...scenario.source, pump: { ...pump, mode: intent.mode } } });
    }

    case "set-water-source": {
      const source = scenario.source;
      const pump = source.pump ?? (intent.source === "tank"
        ? undefined
        : { curve: structuredClone(WATEROUS_CX), mode: "rpm" as const, speedRpm: WATEROUS_CX.referenceRpm });
      const base = { ...source, pump };
      if (intent.source === "tank") return changed({ ...scenario, source: { ...base, hydrant: undefined, pool: undefined } });
      if (intent.source === "hydrant") {
        return changed({ ...scenario, source: { ...base, hydrant: { ...DEFAULT_HYDRANT }, pool: undefined } });
      }
      return changed({ ...scenario, source: { ...base, hydrant: undefined, pool: { liftM: 1.5 } } });
    }

    case "set-hydrant": {
      const current = scenario.source.hydrant;
      if (!current) return failed("no-hydrant");
      const merged = { ...current, ...intent.changes };
      try {
        const hydrant = parseHydrant({
          ...merged,
          testFlowGpm: Math.min(CAPACITY.max, Math.max(CAPACITY.min, merged.testFlowGpm)),
          intakeRefPsi: Math.min(MAX_REFERENCE_PSI, Math.max(0, merged.intakeRefPsi)),
          siameseRefPsi: Math.min(MAX_REFERENCE_PSI, Math.max(0, merged.siameseRefPsi)),
        });
        return changed({ ...scenario, source: { ...scenario.source, hydrant, pool: undefined } });
      } catch {
        return failed("invalid-hydrant-config");
      }
    }

    case "set-pool": {
      const current = scenario.source.pool;
      if (!current) return failed("no-pool");
      const merged = { ...current, ...intent.changes };
      try {
        const pool = parsePool({
          ...merged,
          liftM: Math.min(POOL.maxLiftM, Math.max(POOL.minLiftM, merged.liftM)),
        });
        return changed({ ...scenario, source: { ...scenario.source, hydrant: undefined, pool } });
      } catch {
        return failed("invalid-pool-config");
      }
    }

    case "apply-apparatus": {
      const outcome = applyApparatus(scenario, intent.apparatus);
      return outcome.ok ? changed(outcome.scenario, { refit: true }) : failed(outcome.reason);
    }

    case "set-name":
      return changed(edit.setName(scenario, intent.name));

    case "set-method":
      return changed(edit.setMethod(scenario, intent.methodId));

    case "set-floor":
      return changed(edit.setFloorHeight(scenario, intent.floorHeightM));

    case "set-auto-fittings":
      return changed(edit.setAutoFittings(scenario, intent.on));

    case "set-source-pressure":
      return changed(edit.setSourcePressure(scenario, intent.pressurePsi));

    case "set-pump-speed": {
      const pump = scenario.source.pump;
      if (!pump) return failed("no-pump");
      const speedRpm = intent.speedRpm <= 0
        ? 0
        : Math.min(pump.curve.maxRpm, Math.max(pump.curve.minRpm, intent.speedRpm));
      return changed({ ...scenario, source: { ...scenario.source, pump: { ...pump, speedRpm } } });
    }

    case "toggle-gate": {
      if (!intent.path.length) return failed("unknown-outlet");
      const next = branch.toggleGate(scenario, intent.path);
      return next === scenario ? failed("unknown-outlet") : changed(next);
    }

    case "set-gate-opening": {
      if (!intent.path.length) return failed("unknown-outlet");
      const next = branch.setGateOpening(scenario, intent.path, intent.opening);
      return next === scenario ? failed("unknown-outlet") : changed(next);
    }

    case "set-device": {
      const reason = branch.deviceLimit(scenario, intent.path, intent.device);
      if (reason) return failed(reason);
      const next = branch.setDevice(scenario, intent.path, intent.device);
      return next === scenario ? failed("unknown-outlet") : changed(next);
    }

    case "connect-outlet": {
      const segment = branch.segmentAt(scenario, intent.path);
      if (!segment || !branch.isEmptyOutlet(segment)) return failed("unknown-outlet");
      if (intent.hoseSizeId !== undefined && !HOSE_SIZES.some((size) => size.id === intent.hoseSizeId)) return failed("unknown-target");
      const next = branch.connectOutlet(scenario, intent.path, intent.hoseSizeId);
      return next === scenario ? failed("unknown-outlet") : changed(next, { path: intent.path, select: null, refit: true });
    }

    case "disconnect-outlet": {
      const reason = branch.disconnectLimit(scenario, intent.path);
      if (reason) return failed(reason);
      const next = branch.disconnectOutlet(scenario, intent.path);
      return next === scenario ? failed("unknown-outlet") : changed(next, { refit: true });
    }
  }
}

/**
 * The workspace's undo grouping. Only continuous input (a drag, a slider, a
 * typed field) shares a key, so a burst of it is one undo step. A tap (a
 * toggle, a choice, an action) returns "" and is always its own step: two
 * quick taps on a gate must not collapse into one step that changes nothing.
 */
export function intentKey(intent: Intent): string {
  switch (intent.kind) {
    case "set-tank":
    case "refill-tank":
    case "set-pump-installed":
    case "set-pump-mode":
    case "set-water-source":
    case "apply-apparatus":
      return "";
    case "set-tank-level":
      return "set-tank-level";
    case "set-hydrant": {
      const fields = Object.keys(intent.changes).sort();
      if (fields.length === 1 && (fields[0] === "layout" || fields[0] === "outlet")) return "";
      return `set-hydrant:${fields.join(",")}`;
    }
    case "set-pool": {
      const fields = Object.keys(intent.changes).sort();
      if (fields.length === 1 && fields[0] === "diameterIn") return "";
      return `set-pool:${fields.join(",")}`;
    }
    case "move-coupling":
      return `move-coupling:${intent.sectionId}${intent.drag === undefined ? "" : `:${intent.drag}`}`;
    case "set-heading":
    case "set-section-length":
    case "set-end-elevation":
    case "set-section-c":
      return `${intent.kind}:${intent.sectionId}`;
    case "set-nozzle-pattern":
    case "set-nozzle-aim":
    case "set-nozzle-rating":
      return `${intent.kind}:${JSON.stringify(intent.line)}`;
    case "set-gate-opening":
      return `set-gate-opening:${JSON.stringify(intent.path)}`;
    case "set-name":
    case "set-floor":
    case "set-source-pressure":
    case "set-pump-speed":
      return intent.kind;
    case "action":
    case "place":
    case "toggle-length-lock":
    case "set-section-hose":
    case "set-outlet-size":
    case "toggle-fitting":
    case "set-nozzle-open":
    case "toggle-nozzle":
    case "set-nozzle-setting":
    case "set-nozzle-spec":
    case "set-method":
    case "set-auto-fittings":
    case "toggle-gate":
    case "set-device":
    case "connect-outlet":
    case "disconnect-outlet":
      return "";
  }
}

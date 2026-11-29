import type { WyeDevice } from "../../hydraulics/catalog.ts";
import { HOSE_SIZES } from "../../hydraulics/references.ts";
import { joints, type LineData, type Scenario } from "../../hydraulics/scenario.ts";
import * as branch from "./branch.ts";
import * as edit from "./edit.ts";
import { jointIndex, sectionIndex, type Selection } from "../selection.ts";
import { anchorAt, type LineView } from "../line.ts";

/**
 * The "Piezas" strip (UX.md §2 "Pieces"): pick a piece, then tap one of the
 * spots it lights on the drawing. Each piece knows where it can go on the
 * drawn line and what dropping it there does; the canvas only draws the
 * spots and the page applies the outcome. Placing is one undo step, like
 * every edit. "Quitar" is the eraser: its spots are what can be taken away.
 *
 * This module holds the behaviour and semantic descriptors; the Spanish
 * labels live in `lib/format/pieces.ts`. Everything works on the drawn line's
 * `LineView` (model/line.ts), so a spot's index is counted along that line;
 * edits that change the lay itself (a wye, an outlet) go through the tree it
 * was drawn from.
 */

export type PieceId = "hose-1-1/2" | "hose-2-1/2" | "wye" | "trifurca" | "fog" | "smooth-bore" | "eraser";

/**
 * Where a piece can go, along the drawn line. `joint` 0 is the pump outlet
 * and `joint` = sections.length the nozzle end; at a wye, a hose goes in
 * before it (the hoses after it are reached at the next coupling).
 * `outlet` is an empty outlet of a wye on the line, the `slot`-th spout
 * behind the drawn one.
 */
export type Spot =
  | { kind: "joint"; index: number }
  | { kind: "section"; index: number }
  | { kind: "outlet"; path: string[]; joint: number; slot: number };

/** Where a joint lies along the drawn line, for the formatter to name. */
export type JointPosition =
  | { at: "pump-outlet" }
  | { at: "line-end" }
  | { at: "before-nozzle" }
  | { at: "before-wye" }
  | { at: "coupling"; index: number };

/** What a tap on a spot does, as data. */
export type SpotLabel =
  | { kind: "add-hose"; position: JointPosition }
  | { kind: "connect-hose"; outlet: string }
  | { kind: "connect-line" }
  | { kind: "add-device"; device: WyeDevice; position: JointPosition }
  | { kind: "add-nozzle"; design: "fog" | "smooth-bore"; replacing: boolean }
  | { kind: "disconnect-discharge" }
  | { kind: "remove-section"; index: number; detail: "plain" | "numbered" | "disconnect" }
  | { kind: "remove-wye"; device: WyeDevice; connected: number }
  | { kind: "remove-fitting"; fitting: "valve" | "adapter"; position: JointPosition }
  | { kind: "remove-nozzle" }
  | { kind: "join-coupling" }
  | { kind: "remove" };

/** Why a spot is closed now: a branch limit, or one of the palette's own rules. */
export type BlockedReason =
  | branch.BranchReason
  | "nozzle-already"
  | "line-needs-section"
  | "same-hose-size"
  | "nozzle-is-line-end"
  | "joint-fixed"
  | "pump-fixed";

export type SpotOption = {
  spot: Spot;
  /** What a tap does. */
  label: SpotLabel;
  /** Why it can't go here now, or null. A blocked spot is drawn dimmed and a tap says why. */
  blocked: BlockedReason | null;
};

/** A placement's result: a line edit (`anchor` is the hose it was made at), or a tree edit. */
export type Placed = {
  line?: LineData;
  anchor?: string;
  tree?: { tree: Scenario; path: string[] };
  /** What to select afterwards; null clears the selection. */
  select?: Selection | null;
};

const HOSE_OF: Partial<Record<PieceId, string>> = { "hose-1-1/2": "1-1/2", "hose-2-1/2": "2-1/2" };
const DEVICE_OF: Partial<Record<PieceId, WyeDevice>> = { wye: "wye", trifurca: "trifurca" };

export const isAdding = (piece: PieceId) => piece !== "eraser";

const sectionsFull = (tree: Scenario): branch.BranchReason | null =>
  branch.totalSections(tree) >= branch.BRANCH_LIMITS.sections ? "section-limit" : null;

/** The line's hoses between wyes: the first and one-past-last section of the run holding section `i`. */
function runOf(view: LineView, i: number) {
  const wyes = view.junctions.map((j) => j.joint);
  return { start: Math.max(0, ...wyes.filter((j) => j <= i)), end: Math.min(view.line.sections.length, ...wyes.filter((j) => j > i)) };
}

function jointPosition(view: LineView, j: number): JointPosition {
  const line = view.line;
  const n = line.sections.length;
  if (j === 0) return { at: "pump-outlet" };
  if (j === n) return line.nozzle.design === "open-end" ? { at: "line-end" } : { at: "before-nozzle" };
  if (view.junctions.some((x) => x.joint === j)) return { at: "before-wye" };
  return { at: "coupling", index: j };
}

/** Every spot the piece can go to on the drawn line, blocked ones included. */
export function spotsFor(piece: PieceId, view: LineView, tree: Scenario): SpotOption[] {
  const line = view.line;
  const n = line.sections.length;
  const junctions = view.junctions;
  const out: SpotOption[] = [];
  const hose = HOSE_OF[piece];
  const device = DEVICE_OF[piece];
  if (hose) {
    const full = sectionsFull(tree);
    for (let j = 0; j <= n; j++) out.push({ spot: { kind: "joint", index: j }, label: { kind: "add-hose", position: jointPosition(view, j) }, blocked: full });
    for (const jn of junctions) {
      const behind = jn.outlets.filter((o) => !o.active);
      behind.forEach((o, k) => {
        if (o.empty) out.push({ spot: { kind: "outlet", path: o.path, joint: jn.joint, slot: k + 1 }, label: jn.pump ? { kind: "connect-hose", outlet: o.name } : { kind: "connect-line" }, blocked: full });
      });
    }
  } else if (device) {
    for (let j = 1; j <= n; j++) {
      if (junctions.some((x) => x.joint === j)) continue;
      out.push({ spot: { kind: "joint", index: j }, label: { kind: "add-device", device, position: j === n ? { at: "line-end" } : { at: "coupling", index: j } }, blocked: branch.wyeLimit(tree, view, j, device) });
    }
  } else if (piece === "fog" || piece === "smooth-bore") {
    const id = edit.defaultNozzleId(line.sections, piece);
    const same = line.nozzle.design !== "open-end" && line.nozzle.specId === id;
    out.push({ spot: { kind: "joint", index: n }, label: { kind: "add-nozzle", design: piece, replacing: line.nozzle.design !== "open-end" }, blocked: same ? "nozzle-already" : null });
  } else {
    // The eraser: hoses, wyes, hand-placed fittings, the nozzle.
    line.sections.forEach((_, i) => {
      const { start, end } = runOf(view, i);
      const alone = end - start <= 1;
      const pump = junctions.find(j => j.pump);
      if (alone && start === 0 && pump) {
        const path = pump.outlets.find(o => o.active)!.path;
        out.push({ spot: { kind: "section", index: i }, label: { kind: "disconnect-discharge" }, blocked: branch.disconnectLimit(tree, path) });
      }
      else if (n <= 1) out.push({ spot: { kind: "section", index: i }, label: { kind: "remove-section", index: i, detail: "plain" }, blocked: "line-needs-section" });
      else if (alone && start === 0) out.push({ spot: { kind: "section", index: i }, label: { kind: "remove-section", index: i, detail: "plain" }, blocked: "wye-needs-hose" });
      else if (alone) {
        const path = junctions.find((x) => x.joint === start)!.outlets.find((o) => o.active)!.path;
        out.push({ spot: { kind: "section", index: i }, label: { kind: "remove-section", index: i, detail: "disconnect" }, blocked: branch.disconnectLimit(tree, path) });
      } else out.push({ spot: { kind: "section", index: i }, label: { kind: "remove-section", index: i, detail: "numbered" }, blocked: null });
    });
    for (const jn of junctions) {
      if (jn.pump) continue;
      const connected = jn.outlets.filter((o) => !o.empty).length;
      out.push({ spot: { kind: "joint", index: jn.joint }, label: { kind: "remove-wye", device: jn.device, connected }, blocked: null });
    }
    for (const j of joints(line)) {
      if (j.index === n || junctions.some((x) => x.joint === j.index) || j.placed.length === 0) continue;
      out.push({ spot: { kind: "joint", index: j.index }, label: { kind: "remove-fitting", fitting: j.placed.includes("valve") ? "valve" : "adapter", position: jointPosition(view, j.index) }, blocked: null });
    }
    if (line.nozzle.design !== "open-end") out.push({ spot: { kind: "joint", index: n }, label: { kind: "remove-nozzle" }, blocked: null });
  }
  return out;
}

/**
 * Quitar on a plain coupling, which the eraser's spots leave out (it would
 * light every coupling beside every hose): removing it joins the two hoses.
 * Only hoses of one size join; anything else would quietly resize one.
 */
function couplingRemoval(view: LineView, j: number): SpotOption | null {
  const line = view.line;
  if (j <= 0 || j >= line.sections.length || view.junctions.some((x) => x.joint === j) || joints(line)[j].placed.length) return null;
  const [a, b] = [line.sections[j - 1], line.sections[j]];
  const blocked: BlockedReason | null = a.hoseSizeId !== b.hoseSizeId || a.diameterIn !== b.diameterIn ? "same-hose-size" : null;
  return { spot: { kind: "joint", index: j }, label: { kind: "join-coupling" }, blocked };
}

export type RemovalOption = SpotOption | { spot: null; label: SpotLabel; blocked: BlockedReason };

/**
 * What "Quitar" does to the selection (UX.md §2 "Pieces": every selectable
 * thing offers it, where it is). Quitar's own spots where it has one, the
 * coupling's join, else a refusal that says why (`spot` null).
 */
export function removalFor(selection: Selection, view: LineView, tree: Scenario): RemovalOption {
  const line = view.line;
  const n = line.sections.length;
  const hose = selection.kind === "section" ? sectionIndex(line, selection.id) : -1;
  const joint = selection.kind === "joint" ? jointIndex(line, selection.id) : null;
  const spot: Spot | null =
    selection.kind === "section" && hose >= 0 ? { kind: "section", index: hose }
    : selection.kind === "joint" && joint !== null ? { kind: "joint", index: joint }
    : selection.kind === "nozzle" && line.nozzle.id === selection.id ? { kind: "joint", index: n }
    : null;
  const key = JSON.stringify(spot);
  const choice = spot && (spotsFor("eraser", view, tree).find((c) => JSON.stringify(c.spot) === key) ?? (spot.kind === "joint" ? couplingRemoval(view, spot.index) : null));
  if (choice) return choice;
  if (selection.kind === "nozzle") return { spot: null, label: { kind: "remove" }, blocked: "nozzle-is-line-end" };
  if (selection.kind === "joint") return { spot: null, label: { kind: "remove" }, blocked: "joint-fixed" };
  return { spot: null, label: { kind: "remove" }, blocked: "pump-fixed" };
}

/** The hose's published size on section `i`, by the piece's catalog id. */
const sized = (line: LineData, i: number, hoseSizeId: string) => edit.setSectionHose(line, i, hoseSizeId);

/** Drops the piece on the spot. A spot `spotsFor` didn't offer, or offered blocked, changes nothing. */
export function place(piece: PieceId, spot: Spot, view: LineView, tree: Scenario): Placed {
  const line = view.line;
  const same = (a: Spot, b: Spot) => JSON.stringify(a) === JSON.stringify(b);
  const choice = spotsFor(piece, view, tree).find((c) => same(c.spot, spot)) ?? (piece === "eraser" && spot.kind === "joint" ? couplingRemoval(view, spot.index) : null);
  if (!choice || choice.blocked) return {};
  const n = line.sections.length;
  const hose = HOSE_OF[piece];
  const device = DEVICE_OF[piece];
  if (hose && spot.kind === "joint") {
    const j = spot.index;
    // At a wye the hose goes before it, into the run that ends there.
    const wye = view.junctions.find((x) => x.joint === j);
    const at = wye && !wye.pump ? j - 1 : j;
    const next = sized(edit.insertSection(line, j), j, hose);
    const neighbor = line.sections[Math.min(j, line.sections.length - 1)] ?? line.sections.at(-1);
    return { line: next, anchor: anchorAt(view, at), select: neighbor?.id === undefined ? undefined : { kind: "section", id: neighbor.id } };
  }
  if (hose && spot.kind === "outlet") {
    const connected = branch.connectOutlet(tree, spot.path);
    const next = branch.editSegment(connected, spot.path, (s) => {
      const size = HOSE_SIZES.find((h) => h.id === hose)!;
      return { ...s, sections: s.sections.map((x) => ({ ...x, hoseSizeId: size.id, diameterIn: size.nominalDiameterIn, frictionCoefficient: size.frictionCoefficient })) };
    });
    const segment = branch.segmentAt(next, spot.path);
    return { tree: { tree: next, path: spot.path }, select: segment?.nozzle.id === undefined ? undefined : { kind: "nozzle", id: segment.nozzle.id } };
  }
  if (device && spot.kind === "joint") {
    const upstream = line.sections[spot.index - 1];
    return { tree: branch.insertWyeAtJoint(tree, view, spot.index, device), select: upstream?.id === undefined ? undefined : { kind: "joint", id: upstream.id } };
  }
  if ((piece === "fog" || piece === "smooth-bore") && spot.kind === "joint") {
    return { line: edit.setNozzleSpec(line, edit.defaultNozzleId(line.sections, piece)), select: line.nozzle.id === undefined ? undefined : { kind: "nozzle", id: line.nozzle.id } };
  }
  if (piece !== "eraser") return {};
  if (spot.kind === "section") {
    const { start, end } = runOf(view, spot.index);
    if (end - start > 1) {
      const next = edit.removeSection(line, spot.index);
      const neighbor = line.sections[spot.index - 1] ?? line.sections[spot.index + 1];
      return { line: next, anchor: anchorAt(view, spot.index), select: neighbor?.id === undefined ? null : { kind: "section", id: neighbor.id } };
    }
    const jn = view.junctions.find((x) => x.joint === start)!;
    const next = branch.disconnectOutlet(tree, jn.outlets.find((o) => o.active)!.path);
    return { tree: { tree: next, path: jn.owner }, select: null };
  }
  if (spot.kind !== "joint") return {};
  const jn = view.junctions.find((x) => x.joint === spot.index);
  if (jn && !jn.pump) {
    // One line connected: it rejoins and stays drawn; more: they all go, and the owner's line is drawn.
    const drawn = view.path;
    const rejoins = jn.outlets.filter((o) => !o.empty).length === 1;
    const path = rejoins ? [...drawn.slice(0, jn.owner.length), ...drawn.slice(jn.owner.length + 1)] : jn.owner;
    return { tree: { tree: branch.removeWye(tree, jn.owner), path }, select: null };
  }
  if (spot.index === n) return { line: edit.removeNozzle(line), select: null };
  const placed = joints(line)[spot.index].placed;
  if (placed.length === 0) {
    const neighbor = line.sections[spot.index - 1];
    return { line: edit.mergeAtJoint(line, spot.index), anchor: anchorAt(view, spot.index), select: neighbor?.id === undefined ? null : { kind: "section", id: neighbor.id } };
  }
  return { line: placed.reduce((s, kind) => edit.toggleFitting(s, spot.index, kind), line), select: null };
}

import type { Vec3 } from "$lib/geometry/hose3d.ts";
import { turnDeg, type Lay3d } from "$lib/geometry/lay3d.ts";
import { focalPx, pointOn, type ScreenPoint, type Viewport } from "$lib/geometry/orbit.ts";
import { snapHeightM } from "$lib/geometry/world.ts";
import type { Intent } from "../../model/commands/intents.ts";
import type { StreetCamera } from "./camera.svelte.ts";
import { partAt, type Hit, type Mark, type Project } from "./pick.ts";
import type { LineIn } from "./state.ts";
import { createTurning, localTo } from "./turn.svelte.ts";

/**
 * The hand on the 3D street (docs/UX.md §11). A tap opens a part, and a part
 * in the hand goes over the ground or up. A mouse shows what it is on, so it
 * takes any stop at once; a finger moves only the part that is open, by its
 * grips, so that turning the view never edits. The hand asks for selections
 * and typed edits; it changes nothing itself.
 */

export type HandDeps = {
  box(): HTMLElement | undefined;
  view(): Viewport;
  camera: StreetCamera;
  project(): Project;
  lay(): Lay3d;
  lines(): readonly LineIn[];
  marks(): readonly Mark[];
  spots(): ReadonlyMap<string, ScreenPoint>;
  floorM(): number;
  phone(): boolean;
  chosen(mark: Mark): boolean;
  /** A piece is picked up: a press off its lit spots puts it back. */
  armed(): boolean;
  onDisarm(): void;
  onChoose(hit: Hit): void;
  onEmpty(): void;
  onMenu(hit: Hit | null, at: { x: number; y: number }): void;
  onIntent(intent: Intent): void;
  /** Puts back everything one drag has moved. */
  onTakeBack(drag: string): void;
};

export type Grip = {
  kind: "ground" | "height";
  pointerId: number;
  /** Names this drag in the history. */
  drag: string;
  mark: Mark;
  /** Where its hose starts, and its run when it was taken. */
  start: Vec3;
  runM: number;
  /** From the pointer to the part, on the ground; and the metres one pixel of height is worth. */
  off: { x: number; z: number };
  y: number;
  perPx: number;
  /** The drawing's own direction for it, which a drag falls back into; null once someone had turned it. */
  ownDeg: number | null;
  /** The last thing asked for; empty while it has not left its place. */
  sent: string;
  /** The paths that move with it, as they were. */
  was: readonly (readonly Vec3[])[];
};

/** A hose goes back to the drawing's own direction this close to it, and turns in steps of 5°. */
const TURN_STEP_DEG = 5;
const MOST_RUN_M = 400;
const HEIGHTS_M = { least: -15, most: 150 } as const;

export function createHand(deps: HandDeps) {
  const { camera } = deps;
  let hovered = $state.raw<Hit | null>(null);
  let hoverFrame = 0;
  let grip = $state.raw<Grip | null>(null);
  let constrained = $state(false);

  const under = (e: PointerEvent) => {
    const { x, y } = localTo(deps.box()!, e);
    return partAt(x, y, deps.phone() ? 24 : 17, deps.marks().map((mark) => ({ mark, spot: deps.spots().get(mark.key)! })), deps.lines(), deps.lay(), deps.project());
  };

  const turning = createTurning({
    box: deps.box,
    camera,
    grasp(e) {
      const mark = deps.armed() ? null : under(e)?.mark;
      return mark?.index
        ? (from, now) => {
            if (!deps.chosen(mark)) deps.onChoose(mark);
            take(from, mark, "ground");
            drag(now);
          }
        : null;
    },
    onTap(e) {
      if (deps.armed()) deps.onDisarm();
      else {
        const hit = under(e);
        if (!hit) {
          deps.onEmpty();
          return false;
        }
        deps.onChoose(hit);
      }
      return true;
    },
    onMenu: (e) => deps.onMenu(under(e), { x: e.clientX, y: e.clientY }),
    onHover(e) {
      cancelAnimationFrame(hoverFrame);
      if (!e || deps.armed()) return void (hovered &&= null);
      hoverFrame = requestAnimationFrame(() => {
        const hit = under(e);
        if (JSON.stringify(hit?.selection) !== JSON.stringify(hovered?.selection)) hovered = hit;
      });
    },
  });
  $effect(() => () => cancelAnimationFrame(hoverFrame));

  /* ---------------------------------------------------- a part in the hand */

  const sectionOf = (m: Mark) => m.line.view.line.sections[m.index - 1];

  /** From here on the part follows the pointer. */
  function take(e: PointerEvent, mark: Mark, kind: Grip["kind"]) {
    const { hoses } = deps.lay();
    const hose = hoses.find((h) => h.id === mark.key);
    if (!hose || grip) return;
    camera.stop();
    const { x, y } = localTo(deps.box()!, e);
    const { at } = mark;
    const ground = pointOn(camera.orbit, deps.view(), x, y, at.y) ?? at;
    grip = {
      kind, pointerId: e.pointerId, drag: String(e.timeStamp), mark, start: hose.from, runM: hose.runM, y,
      off: { x: at.x - ground.x, z: at.z - ground.z },
      perPx: deps.project()(at).depthM / focalPx(deps.view()) / Math.max(0.35, Math.cos((camera.orbit.pitchDeg * Math.PI) / 180)),
      ownDeg: hose.turned ? null : hose.headingDeg,
      sent: "",
      was: hoses.filter((h) => h === hose || (h.from.x === at.x && h.from.y === at.y && h.from.z === at.z)).map((h) => h.path),
    };
  }

  function drag(e: PointerEvent) {
    const g = grip!;
    if (e.pointerId !== g.pointerId) return;
    const { x, y } = localTo(deps.box()!, e);
    let [runM, elevationM, headingDeg]: [number, number, number | null | undefined] = [g.runM, g.mark.at.y, undefined];
    if (g.kind === "height") elevationM = snapHeightM(Math.max(HEIGHTS_M.least, Math.min(HEIGHTS_M.most, elevationM + (g.y - y) * g.perPx)), deps.floorM());
    else {
      const p = pointOn(camera.orbit, deps.view(), x, y, elevationM);
      if (!p) return;
      const [dx, dz] = [p.x + g.off.x - g.start.x, p.z + g.off.z - g.start.z];
      runM = Math.round(Math.min(MOST_RUN_M, Math.hypot(dx, dz)) * 2) / 2;
      if (runM >= 0.5) {
        const deg = (Math.atan2(dz, dx) * 180) / Math.PI;
        headingDeg = g.ownDeg !== null && Math.abs(turnDeg(g.ownDeg, deg)) < TURN_STEP_DEG ? null : Math.round(deg / TURN_STEP_DEG) * TURN_STEP_DEG;
      }
    }
    const s = sectionOf(g.mark);
    constrained = !s.lengthFree && Math.hypot(runM, elevationM - g.start.y) > s.lengthM + 0.05;
    const ask = JSON.stringify([runM, elevationM, headingDeg]);
    if (ask === g.sent) return;
    // Pressed and hardly moved: it stays where it was.
    if (!g.sent && Math.abs(runM - g.runM) < 0.3 && elevationM === g.mark.at.y && (headingDeg ?? undefined) === s.headingDeg) return;
    grip = { ...g, sent: ask };
    deps.onIntent({ kind: "move-coupling", line: g.mark.line.path, sectionId: g.mark.key, runM, elevationM, drag: g.drag, ...(headingDeg === undefined ? {} : { headingDeg }) });
  }

  /** `back` puts the part where it was. */
  function letGo(back = false) {
    const g = grip;
    grip = null;
    constrained = false;
    if (back && g?.sent) deps.onTakeBack(g.drag);
  }

  return {
    down: (e: PointerEvent) => { if (!grip) turning.down(e); },
    move: (e: PointerEvent) => (grip ? drag(e) : turning.move(e)),
    up(e: PointerEvent) {
      if (!grip) return turning.up(e);
      if (e.pointerId === grip.pointerId) letGo();
    },
    leave: () => (hovered = null),
    /** A press on one of the open part's own grips. */
    grab(e: PointerEvent, mark: Mark, kind: Grip["kind"]) {
      if (e.button !== 0 || turning.pressed) return;
      e.preventDefault();
      take(e, mark, kind);
    },
    letGo,
    keyOnPicture: turning.key,
    /** Keys on a stop: Enter opens it, the arrows move it, and with Shift turn its hose. */
    keyOnStop(e: KeyboardEvent, mark: Mark) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        return deps.onChoose(mark);
      }
      const hose = deps.lay().hoses.find((h) => h.id === mark.key);
      if (!hose || !mark.index || !mark.line.edited || !e.key.startsWith("Arrow")) return;
      e.preventDefault();
      e.stopPropagation();
      const [line, sectionId] = [mark.line.path, mark.key];
      const side = e.key === "ArrowRight" ? 1 : -1;
      const up = e.key === "ArrowUp" ? 0.5 : e.key === "ArrowDown" ? -0.5 : 0;
      if (e.shiftKey && !up) deps.onIntent({ kind: "set-heading", line, sectionId, headingDeg: (Math.round(hose.headingDeg / TURN_STEP_DEG) + side) * TURN_STEP_DEG });
      else deps.onIntent({ kind: "move-coupling", line, sectionId, runM: up ? hose.runM : Math.max(0, hose.runM + side), elevationM: mark.at.y + up });
    },
    /** What the pointer is on; null for a finger. */
    get hovered() { return hovered; },
    /** The view is being turned or moved. */
    get grabbing() { return turning.grabbing; },
    get grip() { return grip; },
    /** The part in the hand is at the end of its hose. */
    get constrained() { return constrained; },
  };
}

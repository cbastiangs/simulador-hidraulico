import { TAP_PX, TOUCH_TAP_PX } from "$lib/canvas/gestures.svelte.ts";
import type { Vec3 } from "$lib/geometry/hose3d.ts";
import { turnDeg, type Lay3d } from "$lib/geometry/lay3d.ts";
import { focalPx, pointOn, type ScreenPoint, type Viewport } from "$lib/geometry/orbit.ts";
import { snapHeightM } from "$lib/geometry/world.ts";
import type { Intent } from "../../model/commands/intents.ts";
import type { StreetCamera } from "./camera.svelte.ts";
import { partAt, type Hit, type Mark, type Project } from "./pick.ts";
import type { LineIn } from "./state.ts";

/**
 * What a pointer, fingers and the keyboard do on the 3D street (docs/UX.md
 * §11). One finger turns the view, two move and zoom it, a tap opens a part,
 * and a part in the hand goes over the ground or up. A mouse shows what it is
 * on, so it takes any stop at once; a finger moves only the part that is open,
 * by its grips, so that turning the view never edits. The hand asks for
 * selections and typed edits; it changes nothing itself.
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

const HOLD_MS = 500;
const DOUBLE_MS = 350;
/** A hose goes back to the drawing's own direction this close to it, and turns in steps of 5°. */
const TURN_STEP_DEG = 5;
const MOST_RUN_M = 400;
const HEIGHTS_M = { least: -15, most: 150 } as const;

type At = { clientX: number; clientY: number };
/** One finger or the pointer: a tap until it moves, then a turn, a slide along the street, or a part that is dragged. */
type One = { kind: "one"; from: PointerEvent; tapPx: number; slide: boolean; mark: Mark | null; moved: boolean; held: boolean; hold?: ReturnType<typeof setTimeout> };

export function createHand(deps: HandDeps) {
  const { camera } = deps;
  const fingers = new Map<number, { x: number; y: number }>();
  let gesture: One | { kind: "two" } | null = null;
  let grabbing = $state(false);
  let hovered = $state.raw<Hit | null>(null);
  let hoverFrame = 0;
  let lastEmpty = 0;
  let grip = $state.raw<Grip | null>(null);
  let constrained = $state(false);

  const local = (e: At) => {
    const r = deps.box()!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const under = (e: At) => {
    const { x, y } = local(e);
    return partAt(x, y, deps.phone() ? 24 : 17, deps.marks().map((mark) => ({ mark, spot: deps.spots().get(mark.key)! })), deps.lines(), deps.lay(), deps.project());
  };
  const two = () => {
    const [a, b] = [...fingers.values()];
    return { clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2, apart: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) };
  };
  const release = () => { if (gesture?.kind === "one") clearTimeout(gesture.hold); };
  const menu = (e: At) => deps.onMenu(under(e), { x: e.clientX, y: e.clientY });

  /* ------------------------------------------------------------ pointers */

  function down(e: PointerEvent) {
    // A grip or a lit spot has its own press, unless it is the second finger of two.
    if (grip || (!fingers.size && (e.target as Element).closest("[data-own]"))) return;
    hovered = null;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    camera.stop();
    release();
    if (fingers.size > 1) return void (gesture = { kind: "two" });
    const touch = e.pointerType === "touch";
    const slide = e.button === 2 || e.shiftKey;
    const mark = touch || slide || e.button !== 0 || deps.armed() ? null : under(e)?.mark ?? null;
    const one: One = { kind: "one", from: e, tapPx: touch ? TOUCH_TAP_PX : TAP_PX, slide, mark: mark?.index ? mark : null, moved: false, held: false };
    gesture = one;
    if (e.pointerType !== "mouse")
      one.hold = setTimeout(() => {
        one.held = true;
        menu(e);
      }, HOLD_MS);
  }

  function move(e: PointerEvent) {
    if (grip) return drag(e);
    const last = fingers.get(e.pointerId);
    if (!last || !gesture) return hover(e);
    if (gesture.kind === "two") {
      if (fingers.size !== 2) return;
      const before = two();
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = two();
      const { x, y } = local(after);
      camera.move(after.clientX - before.clientX, after.clientY - before.clientY);
      camera.zoom(before.apart / after.apart, x, y);
      return;
    }
    if (gesture.held) return;
    if (!gesture.moved) {
      const { from, mark } = gesture;
      if (Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) < gesture.tapPx) return;
      release();
      if (mark) {
        gesture = null;
        fingers.clear();
        if (!deps.chosen(mark)) deps.onChoose(mark);
        take(from, mark, "ground");
        return drag(e);
      }
      gesture.moved = true;
      grabbing = true;
    }
    const [dx, dy] = [e.clientX - last.x, e.clientY - last.y];
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture.slide) camera.move(dx, dy);
    else camera.turn(dx, dy);
  }

  function up(e: PointerEvent) {
    if (grip) return void (e.pointerId === grip.pointerId && letGo());
    if (!fingers.delete(e.pointerId)) return;
    const ended = gesture;
    release();
    if (fingers.size) {
      // One finger of two is lifted: the other goes on turning, and is no tap.
      gesture = { kind: "one", from: e, tapPx: 0, slide: false, mark: null, moved: true, held: false };
      return;
    }
    gesture = null;
    grabbing = false;
    if (e.type === "pointercancel" || ended?.kind !== "one" || ended.moved || ended.held) return;
    if (ended.from.button === 2) return menu(e);
    if (ended.from.button !== 0) return;
    if (deps.armed()) return deps.onDisarm();
    const hit = under(e);
    if (hit) return deps.onChoose(hit);
    deps.onEmpty();
    if (e.timeStamp - lastEmpty < DOUBLE_MS) camera.showWhole(camera.orbit);
    lastEmpty = e.timeStamp;
  }

  function hover(e: PointerEvent) {
    cancelAnimationFrame(hoverFrame);
    if (e.pointerType !== "mouse" || deps.armed() || !deps.box()?.contains(e.target as Node)) return void (hovered &&= null);
    hoverFrame = requestAnimationFrame(() => {
      const hit = under(e);
      if (JSON.stringify(hit?.selection) !== JSON.stringify(hovered?.selection)) hovered = hit;
    });
  }

  $effect(() => {
    const box = deps.box();
    if (!box) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const px = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      const { x, y } = local(e);
      if (e.shiftKey) camera.move(-(px || e.deltaX), 0);
      else camera.zoom(Math.exp(Math.max(-240, Math.min(240, px)) * (e.ctrlKey ? 0.01 : 0.0016)), x, y);
    };
    box.addEventListener("wheel", wheel, { passive: false });
    return () => {
      box.removeEventListener("wheel", wheel);
      cancelAnimationFrame(hoverFrame);
      release();
    };
  });

  /* ---------------------------------------------------- a part in the hand */

  const sectionOf = (m: Mark) => m.line.view.line.sections[m.index - 1];

  /** From here on the part follows the pointer. */
  function take(e: PointerEvent, mark: Mark, kind: Grip["kind"]) {
    const { hoses } = deps.lay();
    const hose = hoses.find((h) => h.id === mark.key);
    if (!hose || grip) return;
    camera.stop();
    const { x, y } = local(e);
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
    const { x, y } = local(e);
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
    down,
    move,
    up,
    leave: () => (hovered = null),
    /** A press on one of the open part's own grips. */
    grab(e: PointerEvent, mark: Mark, kind: Grip["kind"]) {
      if (e.button !== 0 || fingers.size) return;
      e.preventDefault();
      take(e, mark, kind);
    },
    letGo,
    /** Keys on a stop: Enter opens it, the arrows move it, and with Shift turn its hose. */
    key(e: KeyboardEvent, mark: Mark) {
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
    get grabbing() { return grabbing; },
    get grip() { return grip; },
    /** The part in the hand is at the end of its hose. */
    get constrained() { return constrained; },
  };
}

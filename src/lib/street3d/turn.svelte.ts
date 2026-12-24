import { TAP_PX, TOUCH_TAP_PX } from "$lib/canvas/gestures.svelte.ts";
import type { StreetCamera } from "./camera.svelte.ts";

/**
 * Pointers on a 3D picture (docs/UX.md §11, "The camera"): a mouse or one
 * finger turns it, two fingers move and zoom it, the wheel zooms where the
 * pointer is. Everything that is not a turn is handed on: a tap, a hold or a
 * right click, and a press that takes hold of something.
 */

export type TurnDeps = {
  box(): HTMLElement | undefined;
  camera: StreetCamera;
  /** What a press of the mouse takes hold of; it is told once the pointer moves, and the press is then its own. */
  grasp?(e: PointerEvent): ((from: PointerEvent, now: PointerEvent) => void) | null;
  /** A tap; false when nothing is there. Two of those in a row show the whole lay. */
  onTap(e: PointerEvent): boolean;
  onMenu?(e: PointerEvent): void;
  /** The mouse moves over the picture with nothing pressed; null when it leaves it. */
  onHover?(e: PointerEvent | null): void;
};

const HOLD_MS = 500;
const DOUBLE_MS = 350;

/** One finger or the pointer: a tap until it moves, then a turn, a slide along the street, or something it takes. */
type One = { kind: "one"; from: PointerEvent; tapPx: number; slide: boolean; takes: ReturnType<NonNullable<TurnDeps["grasp"]>>; moved: boolean; held: boolean; hold?: ReturnType<typeof setTimeout> };

/** Where a pointer is on the picture. */
export function localTo(box: HTMLElement, e: { clientX: number; clientY: number }) {
  const r = box.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

export function createTurning(deps: TurnDeps) {
  const { camera } = deps;
  const fingers = new Map<number, { x: number; y: number }>();
  let gesture: One | { kind: "two" } | null = null;
  let grabbing = $state(false);
  let lastEmpty = 0;

  const two = () => {
    const [a, b] = [...fingers.values()];
    return { clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2, apart: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) };
  };
  const release = () => { if (gesture?.kind === "one") clearTimeout(gesture.hold); };

  function down(e: PointerEvent) {
    // What is drawn over the picture has its own press, unless it is the second finger of two.
    if (!fingers.size && (e.target as Element).closest("[data-own]")) return;
    deps.onHover?.(null);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    camera.stop();
    release();
    if (fingers.size > 1) return void (gesture = { kind: "two" });
    const touch = e.pointerType === "touch";
    const slide = e.button === 2 || e.shiftKey;
    const one: One = {
      kind: "one", from: e, tapPx: touch ? TOUCH_TAP_PX : TAP_PX, slide, moved: false, held: false,
      takes: touch || slide || e.button !== 0 ? null : deps.grasp?.(e) ?? null,
    };
    gesture = one;
    if (e.pointerType !== "mouse" && deps.onMenu)
      one.hold = setTimeout(() => {
        one.held = true;
        deps.onMenu!(e);
      }, HOLD_MS);
  }

  function move(e: PointerEvent) {
    const last = fingers.get(e.pointerId);
    if (!last || !gesture) return deps.onHover?.(e.pointerType === "mouse" && deps.box()?.contains(e.target as Node) ? e : null);
    if (gesture.kind === "two") {
      if (fingers.size !== 2) return;
      const before = two();
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = two();
      const { x, y } = localTo(deps.box()!, after);
      camera.move(after.clientX - before.clientX, after.clientY - before.clientY);
      camera.zoom(before.apart / after.apart, x, y);
      return;
    }
    if (gesture.held) return;
    if (!gesture.moved) {
      const { from, takes } = gesture;
      if (Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) < gesture.tapPx) return;
      release();
      if (takes) {
        gesture = null;
        fingers.clear();
        return takes(from, e);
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
    if (!fingers.delete(e.pointerId)) return;
    const ended = gesture;
    release();
    if (fingers.size) {
      // One finger of two is lifted: the other goes on turning, and is no tap. Of three, two go on.
      gesture = fingers.size > 1 ? { kind: "two" } : { kind: "one", from: e, tapPx: 0, slide: false, takes: null, moved: true, held: false };
      return;
    }
    gesture = null;
    grabbing = false;
    if (e.type === "pointercancel" || ended?.kind !== "one" || ended.moved || ended.held) return;
    if (ended.from.button === 2) return deps.onMenu?.(e);
    if (ended.from.button !== 0 || deps.onTap(e)) return;
    if (e.timeStamp - lastEmpty < DOUBLE_MS) camera.showWhole(camera.orbit);
    lastEmpty = e.timeStamp;
  }

  $effect(() => {
    const box = deps.box();
    if (!box) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const px = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      const { x, y } = localTo(box, e);
      if (e.shiftKey) camera.move(-(px || e.deltaX), 0);
      else camera.zoom(Math.exp(Math.max(-240, Math.min(240, px)) * (e.ctrlKey ? 0.01 : 0.0016)), x, y);
    };
    box.addEventListener("wheel", wheel, { passive: false });
    return () => {
      box.removeEventListener("wheel", wheel);
      release();
    };
  });

  return {
    down,
    move,
    up,
    /** The keys of the picture itself: arrows turn it, + and − zoom, 0 shows it whole. */
    key(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const [dx, dy] = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] }[e.key] ?? [0, 0];
      if (e.key === "+" || e.key === "=") camera.zoom(1 / 1.25);
      else if (e.key === "-") camera.zoom(1.25);
      else if (e.key === "0") camera.showWhole(camera.orbit);
      else if (e.target === deps.box() && (dx || dy)) {
        e.preventDefault();
        camera.turn(dx, dy);
      }
    },
    /** The view is being turned or moved. */
    get grabbing() { return grabbing; },
    /** A finger or the pointer is down on the picture. */
    get pressed() { return fingers.size > 0; },
  };
}

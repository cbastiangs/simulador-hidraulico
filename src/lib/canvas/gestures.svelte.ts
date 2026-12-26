/**
 * Pan and pinch on the canvas (UX.md §8.1). One finger on empty canvas or a
 * hose pans, two fingers pan and pinch; a mouse wheel zooms, a trackpad swipe
 * or Shift + wheel pans. Pointers are followed on the window, not captured, so
 * a tap still reaches the hose or engine under it.
 *
 * DOM binding and hit tests stay in Canvas: the factory receives accessors for
 * the camera, the zoom anchor, the hold, the empty tap and the handle checks.
 */

export const TAP_PX = 6;
export const TOUCH_TAP_PX = 12;

export type ZoomAnchor = { x: number; y: number; px: number; py: number };

export type GestureDeps = {
  /** Current camera offset in screen px. */
  camera(): { x: number; y: number };
  moveCamera(x: number, y: number): void;
  unlockCamera(): void;
  /** Current zoom factor, and the mapping that zooms around a world anchor. */
  zoom(): number;
  anchorAt(clientX: number, clientY: number): ZoomAnchor;
  zoomAround(zoom: number, anchor: ZoomAnchor): void | Promise<void>;
  /** The scroller's client rect origin, to turn a pointer centre into local px. */
  viewport(): { left: number; top: number } | null;
  /** A handle press owns the touch; a press already dragging owns it too. */
  isHandle(target: Element): boolean;
  isBusy(): boolean;
  /** A second finger came down: what the first one pressed is let go. False when it is already on its way, and stays in the hand. */
  yields(): boolean;
  /** Stops a gliding street where it is painted. */
  freeze(): void;
  isHeld(): boolean;
  /** Nothing to select under the press: the sky, the ground, a floor. */
  isEmpty(target: Element): boolean;
  isArmed(): boolean;
  clearArmed(): void;
  onTapEmpty(): void;
  onDoubleEmptyTap(): void;
};

export function createCanvasGestures(deps: GestureDeps) {
  /** Fingers down now, on a part or not. */
  const pointers = new Map<number, { x: number; y: number }>();
  let gesture:
    | { kind: "pan"; x: number; y: number; left: number; top: number; moved: boolean; empty: boolean; tapPx: number }
    | { kind: "pinch"; distance: number; zoom: number; anchor: ZoomAnchor }
    | null = null;
  /** A pan or pinch happened: the click that ends it must not select anything. */
  let panned = false;
  let grabbing = $state(false);
  let lastEmptyTap = 0;

  const centre = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  function startGesture(empty: boolean, tapPx = TAP_PX) {
    deps.freeze();
    if (pointers.size === 1) {
      const [p] = [...pointers.values()];
      const camera = deps.camera();
      gesture = { kind: "pan", x: p.x, y: p.y, left: camera.x, top: camera.y, moved: false, empty, tapPx };
    } else if (pointers.size === 2) {
      panned = true;
      const c = centre();
      gesture = { kind: "pinch", distance: c.distance, zoom: deps.zoom(), anchor: deps.anchorAt(c.x, c.y) };
    }
  }

  /** Before any part sees it: two fingers are the street's, whatever they land on. */
  function downFirst(event: PointerEvent) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (pointers.size === 0) panned = false;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size < 2 || !deps.yields()) return;
    startGesture(false);
    event.stopPropagation();
  }

  /** The first finger, once the part under it has had its say: a pressed part owns it. */
  function down(event: PointerEvent) {
    const el = event.target as Element;
    if (pointers.size !== 1 || deps.isHandle(el) || deps.isBusy()) return;
    startGesture(deps.isEmpty(el), event.pointerType === "touch" ? TOUCH_TAP_PX : TAP_PX);
  }

  function move(event: PointerEvent) {
    if (!pointers.has(event.pointerId) || !gesture) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (gesture.kind === "pan") {
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      if (!gesture.moved && Math.hypot(dx, dy) < gesture.tapPx) return;
      gesture.moved = true;
      panned = true;
      grabbing = true;
      deps.unlockCamera();
      deps.moveCamera(gesture.left - dx, gesture.top - dy);
    } else if (pointers.size === 2) {
      const c = centre();
      const rect = deps.viewport();
      if (!rect || gesture.distance <= 0) return;
      // Two fingers: the point first under them follows their centre (pan) at the pinched zoom.
      deps.zoomAround(gesture.zoom * (c.distance / gesture.distance), { ...gesture.anchor, px: c.x - rect.left, py: c.y - rect.top });
    }
  }

  function up(event: PointerEvent) {
    if (!pointers.delete(event.pointerId)) return;
    if (gesture?.kind === "pan" && !gesture.moved && gesture.empty && pointers.size === 0 && !deps.isHeld()) {
      const now = performance.now();
      if (now - lastEmptyTap < 300) {
        deps.onDoubleEmptyTap();
        lastEmptyTap = 0;
      } else if (deps.isArmed()) {
        // A tap beside the spots puts the piece back.
        deps.clearArmed();
      } else {
        lastEmptyTap = now;
        deps.onTapEmpty();
      }
    }
    const pinched = gesture?.kind === "pinch";
    gesture = null;
    grabbing = false;
    // One finger left of a pinch carries on panning from where it is.
    if (pinched && pointers.size > 0) startGesture(false);
  }

  function swallowClick(event: MouseEvent) {
    if (!panned) return;
    panned = false;
    event.stopPropagation();
    event.preventDefault();
  }

  // A mouse wheel zooms around the pointer, like a map (owner, 2026-10-16);
  // so does a trackpad pinch, which browsers send as Ctrl + wheel. A trackpad
  // swipe and Shift + wheel pan. A trackpad is told apart by sideways motion
  // or fine, fractional steps: a wheel notch is a whole line or a coarse step.
  // A handle press owns the touch: wheel is ignored.
  const isTrackpad = (e: WheelEvent) =>
    e.deltaMode === 0 && (e.deltaX !== 0 || !Number.isInteger(e.deltaY) || Math.abs(e.deltaY) < 40);

  function wheel(event: WheelEvent) {
    event.preventDefault();
    if (deps.isBusy()) return;
    const step = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
    if (event.ctrlKey) deps.zoomAround(deps.zoom() * Math.exp(-step * 0.002), deps.anchorAt(event.clientX, event.clientY));
    else if (!event.shiftKey && !isTrackpad(event)) deps.zoomAround(deps.zoom() * Math.exp(-step * 0.0015), deps.anchorAt(event.clientX, event.clientY));
    else {
      const camera = deps.camera();
      deps.unlockCamera();
      deps.moveCamera(camera.x + (event.shiftKey ? event.deltaY : event.deltaX), camera.y + (event.shiftKey ? 0 : event.deltaY));
    }
  }

  return {
    downFirst,
    down,
    move,
    up,
    wheel,
    swallowClick,
    get grabbing() {
      return grabbing;
    },
  };
}

/**
 * The canvas camera (UX.md §2, §10.8): one offset over the drawn stage, a
 * lock that follows the selection, and the zoom the lay is fitted at. A
 * programmatic move glides; a finger or wheel moves it directly and a press
 * interrupts the glide where the stage was painted.
 *
 * DOM binding and the selection stay in Canvas: the factory receives
 * accessors for the world and view sizes, the fitted and filled bounds, the
 * frozen press zoom, the scroller rect and the reduced-motion preference.
 */

import { tick, untrack } from "svelte";
import { PX_PER_M, type Bounds } from "$lib/geometry/world.ts";

/** Below this the constant-size signs crowd each other. */
const MIN_FIT_ZOOM = 0.12;
/** The opening view never starts smaller: about 4 px a metre, a floor 13 px tall. */
const MIN_START_ZOOM = 0.3;
/** Unless the lay climbs so high that its top sign would be cut off. */
const MIN_TALL_ZOOM = 0.18;

export type CameraAnchor = { x: number; y: number; px: number; py: number };

export type CameraDeps = {
  /** The drawn stage's size at zoom 1, in px. */
  world(): { width: number; height: number };
  /** The visible viewport, in px. */
  viewport(): { width: number; height: number };
  /** The fitted world bounds and the box they must fit into. */
  fitBounds(): Bounds;
  fitViewport(): { width: number; height: number };
  /** The highest coupling, metres, and the room its sign needs above it, px. */
  headroom(): { topM: number; px: number };
  /** What the opening view must hold: truck and nozzle, and the landing point on a computer. */
  startBounds(): Bounds;
  /** The filled world bounds: the mapping a zoom anchor holds. */
  filled(): Bounds;
  /** A press's frozen zoom, if one is in progress. */
  frozenZoom(): number | null;
  /** Optional vertical exaggeration multiplier (1 = 1:1 uniform scale). */
  vScale?: () => number;
  reducedMotion(): boolean;
  viewRect(): DOMRect;
  resetKey(): string;
  fitSignal(): number;
  isBusy(): boolean;
};

export function createCanvasCamera(deps: CameraDeps) {
  /**
   * No native scrolling. x / y are the stage's offset in screen px, free to
   * move past the world's edges (see moveCamera). `locked` makes the camera
   * follow the selection, or the truck.
   */
  let x = $state(0);
  let y = $state(0);
  let locked = $state(false);
  /** Programmatic moves glide; a finger or wheel moves it directly. */
  let glide = $state(false);
  let glideTimer: ReturnType<typeof setTimeout> | undefined;
  /** Set by − / +, the wheel or a pinch; null means automatic. */
  let manualZoom = $state<number | null>(null);
  /** "Ver todo" and a double tap show the whole lay instead of the opening view. */
  let showAll = $state(false);

  const vs = $derived(deps.vScale?.() ?? 1);
  const zoomFor = (bounds: Bounds, least: number) => {
    const view = deps.fitViewport();
    if (view.width === 0) return 1;
    const w = (bounds.maxX - bounds.minX) * PX_PER_M;
    const h = (bounds.maxY - bounds.minY) * PX_PER_M * vs;
    const { topM, px } = deps.headroom();
    const signs = topM > bounds.minY ? Math.max(20, view.height - px) / ((topM - bounds.minY) * PX_PER_M * vs) : Infinity;
    const floor = Math.min(least, Math.max(MIN_TALL_ZOOM, signs));
    return Math.min(2.2, Math.max(floor, Math.min(view.width / w, view.height / h, signs)));
  };
  const fitZoom = $derived(zoomFor(deps.fitBounds(), MIN_FIT_ZOOM));

  /**
   * The view opens on the truck and the nozzle, and the landing point on a
   * computer (UX.md §6, "Start view"). A longer lay opens at a readable size
   * from the truck and the rest is a pan away. "Ver todo" and a double tap
   * show the whole lay instead.
   */
  const autoZoom = $derived(showAll ? fitZoom : zoomFor(deps.startBounds(), MIN_START_ZOOM));
  const zoom = $derived(deps.frozenZoom() ?? manualZoom ?? autoZoom);

  /**
   * Move the camera, kept inside the world (owner, 2026-10-16: zooming out
   * showed empty space above and left of the truck). The world always fills
   * the view (fillViewport), so the view never shows past its edges.
   */
  function moveCamera(nextX: number, nextY: number, smooth = false) {
    const world = deps.world();
    const view = deps.viewport();
    const stageW = world.width * zoom;
    const stageH = world.height * zoom;
    x = Math.min(Math.max(0, stageW - view.width), Math.max(0, nextX));
    y = Math.min(Math.max(0, stageH - view.height), Math.max(0, nextY));
    clearTimeout(glideTimer);
    glide = smooth && !deps.reducedMotion();
    if (glide) glideTimer = setTimeout(() => (glide = false), 300);
  }

  let lastHeight = 0;
  let lastMaxY = 0;
  // A zoom or resize that shrinks the world pulls the camera back inside it.
  $effect(() => {
    const world = deps.world();
    const view = deps.viewport();
    const maxX = Math.max(0, world.width * zoom - view.width);
    const maxY = Math.max(0, world.height * zoom - view.height);
    untrack(() => {
      // The street keeps its foot when its height changes, as when a phone's layout settles.
      if (view.height !== lastHeight && Math.abs(y - lastMaxY) < 2) y = maxY;
      lastHeight = view.height;
      lastMaxY = maxY;
      if (x < 0 || x > maxX) x = Math.min(maxX, Math.max(0, x));
      if (y < 0 || y > maxY) y = Math.min(maxY, Math.max(0, y));
    });
  });

  /** The home view: the truck at the canvas's left edge, the ground at the foot. */
  async function home() {
    await tick();
    if (deps.isBusy()) return;
    const world = deps.world();
    const view = deps.viewport();
    moveCamera(0, Math.max(0, world.height * zoom - view.height), true);
  }

  /** "Ver todo" and a double tap: the whole lay, however small. */
  function showWhole() {
    manualZoom = null;
    showAll = true;
    locked = false;
    void home();
  }

  let fittedFor = "";
  $effect(() => {
    const resetKey = deps.resetKey();
    if (resetKey !== fittedFor) {
      fittedFor = resetKey;
      manualZoom = null;
      showAll = false;
      // Start at the truck: the line reads from the pump (UX.md §8.1).
      requestAnimationFrame(() => {
        void home();
      });
    }
  });
  let fitSeen = 0;
  $effect(() => {
    const signal = deps.fitSignal();
    if (signal !== fitSeen) {
      fitSeen = signal;
      manualZoom = null;
      showAll = true;
      void home();
    }
  });

  function setManualZoom(z: number) {
    manualZoom = Math.min(3, Math.max(0.1, z));
  }

  /** The world point (metres) under a window point, to hold it still while zooming. */
  function anchorAt(clientX: number, clientY: number): CameraAnchor {
    const rect = deps.viewRect();
    const filled = deps.filled();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    return {
      x: filled.minX + (x + px) / (PX_PER_M * zoom),
      y: filled.maxY - (y + py) / (PX_PER_M * vs * zoom),
      px,
      py,
    };
  }

  async function zoomAround(z: number, anchor: CameraAnchor) {
    setManualZoom(z);
    await tick();
    const filled = deps.filled();
    moveCamera((anchor.x - filled.minX) * PX_PER_M * zoom - anchor.px, (filled.maxY - anchor.y) * PX_PER_M * vs * zoom - anchor.py);
  }

  /** The rendered stage transform is captured before a press, so interrupting a glide cannot jump. */
  function freeze(stage: HTMLElement | undefined) {
    clearTimeout(glideTimer);
    glide = false;
    if (!stage) return;
    const t = getComputedStyle(stage).transform;
    if (t && t !== "none") {
      const m = new DOMMatrixReadOnly(t);
      x = -m.m41;
      y = -m.m42;
    }
  }

  /** Move the camera so a world point sits in the middle of the visible canvas; only if it is near an edge, unless `always`. */
  function centreOn(p: { x: number; y: number }, always = false) {
    const view = deps.viewport();
    const sx = p.x * zoom;
    const sy = p.y * zoom;
    const margin = 40;
    const outY = sy < y + margin || sy > y + view.height - margin;
    const outX = sx < x + margin || sx > x + view.width - margin;
    if (always || outX || outY) moveCamera(always || outX ? sx - view.width / 2 : x, always || outY ? sy - view.height / 2 : y, true);
  }

  return {
    get x() {
      return x;
    },
    get y() {
      return y;
    },
    get zoom() {
      return zoom;
    },
    get fitZoom() {
      return fitZoom;
    },
    get manualZoom() {
      return manualZoom;
    },
    get showAll() {
      return showAll;
    },
    get locked() {
      return locked;
    },
    set locked(value: boolean) {
      locked = value;
    },
    get glide() {
      return glide;
    },
    moveCamera,
    setManualZoom,
    showWhole,
    anchorAt,
    zoomAround,
    freeze,
    centreOn,
  };
}

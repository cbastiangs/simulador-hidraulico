<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { tick, untrack } from "svelte";
  import { HOSE_SIZES, type FittingKind } from "$hydraulics/references.ts";
  import { joints, type Scenario } from "$hydraulics/scenario.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import {
    PX_PER_M,
    drawnHose,
    fillViewport,
    fitBounds,
    growBounds,
    jointAngle,
    streamBounds,
    layoutWorld,
    snapHeightM,
    type Bounds,
    type PathAttachment,
  } from "$lib/geometry/world.ts";
  import { hoseSizeName, jointName, jointNameIn } from "$lib/names.ts";
  import { junctionsOf, type Junction } from "$lib/branch-edit.ts";
  import { jointIndex, sectionIndex, type Selection } from "$lib/selection.ts";
  import { pathKey } from "$lib/document.ts";
    import ContextMenu from "./ContextMenu.svelte";
  import Actions from "./Actions.svelte";
  import type { Action, Target } from "$lib/actions.ts";
  import Gauge from "./Gauge.svelte";
  import { rearOutletY, rearTruckHeight } from "$lib/geometry/rear-truck";
  import RearTruck from "./RearTruck.svelte";
  import JointControls from "./JointControls.svelte";
  import NozzleDrawing from "./NozzleDrawing.svelte";
  import { lineColor } from "$lib/line-colors.ts";
  import * as edit from "$lib/edit.ts";
  import WyeDrawing from "./WyeDrawing.svelte";
  import PieceStrip from "./PieceStrip.svelte";
  import { PIECES, isAdding, removalFor, spotsFor, type PieceId, type Spot } from "$lib/pieces.ts";
  import { hoseVelocityMps, nozzleExitVelocityMps } from "$hydraulics/velocity.ts";
  import { reachTableFor, streamReach } from "$hydraulics/reach.ts";
  import { smoothBoreFlowGpm } from "$hydraulics/nozzle.ts";
  import { createWaterMotion, type WaterMotion } from "$lib/water-motion.ts";
  import { jointFlowGpm, deliveredFlow, pumpLimitMessage, reachLabel } from "$lib/readings.ts";

  // The canvas (UX.md §2, polish §10.8): one uniform scale, the lay auto-fitted
  // to the space available; gauges, labels, handles and the nozzle keep their
  // screen size at any zoom. A press that moves under 6 px is a tap (select; on
  // the coupling, open its fittings; the bale is its own target); more is a drag
  // (move the coupling). Right click, or a long press on touch, opens a context
  // menu for what is under it. The canvas owns its touches (UX.md §8.1): one
  // finger on empty canvas or a hose pans, two fingers pan and pinch; a mouse
  // wheel zooms, a trackpad swipe or Shift + wheel pans; the page never
  // scrolls from here.
  //
  // A drag freezes the whole mapping for its duration: bounds, filled bounds,
  // zoom and camera are captured at press start, and the pointer's *deltas* map
  // to run and height. Nothing re-fits or re-centres between press and release.
  let {
    scenario,
    result,
    selection,
    floorM = 3,
    resetKey,
    initialOverview = false,
    onShowReach,
    onToggleLock,
    onSelect,
    onMove,
    onToggleNozzle,
    onEdit,
    onHoseSize,
    onLength,
    onToggleFitting,
    onAction,
    fitSignal = 0,
    phone = false,
    landscape = false,
    shortPortrait = false,
    wide = false,
    visibleBottom = Infinity,
    topInsetPx = 0,
    bottomInsetPx = 70,
    onTapEmpty,
    onDeselect,
    others = [],
    onPick,
    onOtherNozzle,
    onGate,
    editedPath = [],
    editedName = "",
    linePaths = [],
    outletFlows = {},
    onPlace,
    showGauges = true,
    trueScale = false,
  }: {
    scenario: Scenario;
    result: SeriesResult;
    selection: Selection | null;
    floorM?: number;
    /** Changes when a new lay is loaded: auto-fit is restored. */
    resetKey: string;
    initialOverview?: boolean;
    onShowReach?: () => void;
    /** Lock or unlock the length of section `i` (UX.md §2). */
    onToggleLock: (i: number) => void;
    /** Select; `open` false when a drag selects, so the phone's sheet stays shut over the canvas. */
    onSelect: (s: Selection, open?: boolean) => void;
    /** Move the coupling at the end of a section to a horizontal run and height (edit.moveCoupling). */
    onMove: (sectionIndex: number, runM: number, elevationM: number) => void;
    onToggleNozzle: () => void;
    /** An edit of the edited line from a canvas toolbar (lib/edit.ts); `key` merges a run of steps into one undo. */
    onEdit: (next: Scenario, key?: string) => void;
    onHoseSize: (sectionIndex: number, hoseSizeId: string) => void;
    onLength: (sectionIndex: number, lengthM: number) => void;
    /** Place or remove a fitting at a joint (0 = pump outlet). */
    onToggleFitting: (joint: number, kind: FittingKind) => void;
    /** Run an action from lib/actions.ts (toolbars, menu). */
    onAction: (action: Action, target: Target) => void;
    /** Changes when "Ver toda la línea" runs from the action list: the whole lay is shown. */
    fitSignal?: number;
    /** Touch layout below 1024 px: the sheet replaces floating toolbars (UX.md §10.9). */
    phone?: boolean;
    landscape?: boolean;
    shortPortrait?: boolean;
    /** Desktop three-column layout (UX.md §4): the canvas takes the window's height. */
    wide?: boolean;
    /** Viewport y-coordinate of the sheet’s top edge (UX.md §10.9). */
    visibleBottom?: number;
    /** Space occupied by the compact practice summary above the desktop canvas. */
    topInsetPx?: number;
    /** Measured desktop pressure dock, including its wrapping legend. */
    bottomInsetPx?: number;
    /** A tap on empty canvas (the phone's sheet closes). */
    onTapEmpty?: () => void;
    /** The floating toolbars' ×. */
    onDeselect: () => void;
    /**
     * A branched lay's other lines (owner, 2026-10-17: every line drawn), each
     * as its own one-line scenario and reading; drawn from `from`, the joint of
     * the wye it leaves the edited line at, in its own lane below.
     */
    others?: { path: string[]; name: string; scenario: Scenario; result: SeriesResult; from: number; shut: boolean }[];
    /** A tap on another line: edit that line, with this selected (its own coordinates). */
    /** Edit another line of a branched lay; `open` false when a drag picks it, as for `onSelect`. */
    onPick?: (path: string[], selection: Selection, open?: boolean) => void;
    onOtherNozzle?: (path: string[]) => void;
    /** Open or shut a wye outlet's valve (its lever on the side-view wye). */
    onGate?: (path: string[]) => void;
    /** The edited line's path and name, and every line's path in outlet order. */
    editedPath?: string[];
    editedName?: string;
    linePaths?: string[][];
    /** Each wye outlet's flow, by path joined with "/": an open empty outlet's spill. */
    outletFlows?: Record<string, number | null>;
    /** Drop the picked piece on a spot (lib/pieces.ts); the page applies it as one undo step. */
    /** `path` names another line of a branched lay, which becomes the edited one; the spot is in its numbering. */
    onPlace?: (piece: PieceId, spot: Spot, path?: string[]) => void;
    /** Ajustes › Vista (UX.md §10.1): changes no number; the page remembers them per browser. */
    showGauges?: boolean;
    trueScale?: boolean;
  } = $props();

  const TAP_PX = 6;
  /** Below this the constant-size gauges crowd each other. */
  const MIN_FIT_ZOOM = 0.12;

  let viewWidth = $state(0);
  let viewHeight = $state(0);
  // Leave room above the truck for its fixed-size gauge in shallow drawings.
  const groundInset = $derived(phone ? Math.min(64, Math.max(14, viewHeight - 136)) : 64);
  let windowHeight = $state(800);
  let scroller: HTMLDivElement | undefined = $state();
  let svg: SVGSVGElement | undefined = $state();
  let stage: HTMLDivElement | undefined = $state();
  // The sheet also covers the view toolbar. Only its actual overlap with the
  // drawing belongs in the camera's visible-height calculation.
  const coverPx = $derived.by(() => {
    void viewHeight;
    void viewWidth;
    const bottom = scroller?.getBoundingClientRect().bottom ?? windowHeight;
    return phone ? Math.max(0, bottom - visibleBottom) : 0;
  });


  // Mounted markup and bind:clientWidth start at 0: measure on mount so the first fit is right.
  $effect(() => {
    if (scroller && viewWidth === 0) viewWidth = scroller.clientWidth;
  });

  // Reduced motion: camera glides and CSS transitions are presentation only (§10.8).
  let reducedMotion = $state(false);
  $effect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotion = mq.matches;
    const on = () => (reducedMotion = mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  });

  /**
   * The camera (owner, 2026-10-16): no native scrolling. camX / camY are the
   * stage's offset in screen px, free to move past the world's edges (see
   * moveCamera). `locked` makes it follow the selection, or the truck.
   */
  let camX = $state(0);
  let camY = $state(0);
  let locked = $state(false);
  /** Programmatic moves glide; a finger or wheel moves it directly. */
  let glide = $state(false);
  let glideTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * Move the camera, kept inside the world (owner, 2026-10-16: zooming out
   * showed empty space above and left of the truck). The world always fills
   * the view (fillViewport), so the view never shows past its edges.
   */
  function moveCamera(x: number, y: number, smooth = false) {
    const stageW = layout.widthPx * zoom;
    const stageH = layout.heightPx * zoom + coverPx;
    camX = Math.min(Math.max(0, stageW - viewWidth), Math.max(0, x));
    camY = Math.min(Math.max(0, stageH - viewHeight), Math.max(0, y));
    clearTimeout(glideTimer);
    glide = smooth && !reducedMotion;
    if (glide) glideTimer = setTimeout(() => (glide = false), 300);
  }

  // A zoom or resize that shrinks the world pulls the camera back inside it.
  $effect(() => {
    const maxX = Math.max(0, layout.widthPx * zoom - viewWidth);
    const maxY = Math.max(0, layout.heightPx * zoom + coverPx - viewHeight);
    untrack(() => {
      if (camX < 0 || camX > maxX) camX = Math.min(maxX, Math.max(0, camX));
      if (camY < 0 || camY > maxY) camY = Math.min(maxY, Math.max(0, camY));
    });
  });

  /** The home view: the truck at the canvas's left edge, the ground at the foot. */
  async function goHome() {
    await tick();
    if (press || dragging !== null) return;
    moveCamera(0, Math.max(0, layout.heightPx * zoom - viewHeight), true);
  }
  /** "Ver todo" and a double tap: the whole lay, however small. */
  function showWhole() {
    manualZoom = null;
    showAll = true;
    locked = false;
    goHome();
  }

  let fittedFor = "";
  $effect(() => {
    if (resetKey !== fittedFor) {
      fittedFor = resetKey;
      manualZoom = null;
      showAll = initialOverview;
      // Start at the truck: the line reads from the pump (UX.md §8.1).
      requestAnimationFrame(() => {
        goHome();
      });
    }
  });
  let fitSeenHere = 0;
  $effect(() => {
    if (fitSignal !== fitSeenHere) {
      fitSeenHere = fitSignal;
      goHome();
    }
  });

  /** Drawn thickness over real thickness: the default exaggerates so a 1½″ hose is visible at a fitted zoom. */
  const EXAGGERATION = Math.round(4 / (0.0254 * PX_PER_M));
  const hoseWidth = (thicknessPx: number, diameterIn: number) =>
    trueScale ? Math.max(diameterIn * 0.0254 * PX_PER_M, k) : Math.max(thicknessPx, 3 * k);

  /** A thin black outline around every hose (screen px) so stacked lays read apart. */
  const HOSE_BORDER = 1.

  // A gauge tapped for its reading (Inspect, UX.md §10.1): read-only.
  let inspected = $state<number | null>(null);
  $effect(() => {
    void selection;
    inspected = null;
  });

  let fitSeen = 0;
  $effect(() => {
    if (fitSignal !== fitSeen) {
      fitSeen = fitSignal;
      manualZoom = null;
      showAll = true;
    }
  });

  /**
   * The world makes room for each stream at its nozzle's rating, not its
   * solved flow, so working the pump doesn't refit the view (UX.md §10.10).
   */
  function ratedStream(line: Scenario) {
    const n = line.nozzle;
    const design = n.design;
    if (design === "open-end") return streamReach(n, 250, 50);
    const gpm = design === "smooth-bore" ? smoothBoreFlowGpm(n.tipIn!, n.ratedPressurePsi) : n.ratedFlowGpm;
    return streamReach({ ...n, pattern: 0 }, gpm, n.ratedPressurePsi);
  }
  const hoseBounds = $derived(others.reduce(
    (bounds, line) => growBounds(bounds, line.scenario.sections, floorM),
    fitBounds(scenario.sections, floorM),
  ));
  const fitted = $derived(
    others.reduce(
      (b, o) => streamBounds(b, o.scenario.sections, ratedStream(o.scenario)),
      streamBounds(hoseBounds, scenario.sections, ratedStream(scenario)),
    ),
  );
  let toolbarHeight = $state(82);

  // The canvas takes the height the window has (UX.md §2). Open space above
  // the lay is available for raising a hose. On desktop, reserve the header and measured toolbar
  // and pressure dock so wrapping controls never cover the drawing tools.
  const canvasHeight = $derived(
    phone ? viewHeight : Math.max(260, wide ? windowHeight - 68 - toolbarHeight - 8 - Math.max(70, bottomInsetPx) - topInsetPx : windowHeight * 0.5),
  );
  // Display-only ruler: the geometry remains in metres, including in feet mode.
  const horizontalTicks = $derived.by(() => {
    const perUnit = PX_PER_M * zoom * u.from(1, "m");
    const wanted = Math.min(72, Math.max(40, (viewWidth - 116) / 3)) / perUnit;
    const power = 10 ** Math.floor(Math.log10(wanted));
    const step = ([1, 2, 5, 10].find(n => n * power >= wanted) ?? 10) * power;
    const left = Math.max(0, u.to(layout.distanceAt(camX / zoom), "m"));
    const right = u.to(layout.distanceAt((camX + viewWidth) / zoom), "m");
    const ticks: { value: number; x: number; label: string }[] = [];
    for (let value = Math.ceil(left / step) * step; value <= right && ticks.length < 100; value += step) {
      const x = layout.xAt(u.from(value, "m")) * zoom - camX;
      if (x >= 18 && x <= viewWidth - 18) ticks.push({ value, x, label: value.toFixed(Math.max(0, -Math.floor(Math.log10(step)))) });
    }
    return ticks;
  });

  const fitZoom = $derived.by(() => {
    if (viewWidth === 0) return 1;
    const w = fitted.maxX * PX_PER_M;
    const h = (fitted.maxY - fitted.minY) * PX_PER_M;
    // Fit inside the usable height: the bottom inset keeps the ground caption clear.
    const avail = Math.max(80, (phone ? canvasHeight : canvasHeight - 40) - groundInset);
    return Math.min(2.2, Math.max(MIN_FIT_ZOOM, Math.min(Math.max(80, viewWidth - 140) / w, avail / h)));
  });

  // A drag or a press freezes the mapping: bounds, filled bounds and zoom are
  // captured at press start and held until release (§10.8). No fit, follow or
  // centring runs inside that window.
  type Press = {
    node: number;
    pointerId: number;
    x: number;
    y: number;
    runM: number;
    elevationM: number;
    upElevationM: number;
    zoom: number;
    bounds: Bounds;
    filled: Bounds;
    /** Followed on the window: pressed on another line (redrawn as the edited one) or outside a handle circle. */
    detached?: boolean;
  };
  let press = $state.raw<Press | null>(null);
  let dragging = $state<number | null>(null);
  let frozen = $state<{ bounds: Bounds; filled: Bounds; zoom: number } | null>(null);
  /** The requested coupling is past its hose's reach: show "Límite de manguera" (§10.8). */
  let constrained = $state(false);
  /** Set by − / +, the wheel or a pinch; null means automatic. */
  let manualZoom = $state<number | null>(null);
  /**
   * The automatic zoom starts close enough that every floor is named (owner,
   * 2026-10-16: a phone fitting the whole lay opened at 29 %, a floor 18 px
   * tall); the lay then reads from the truck and the rest is a pan away.
   * "Ver todo" and a double tap show the whole lay instead.
   */
  let showAll = $state(false);
  const readableZoom = $derived(24 / (floorM * PX_PER_M));
  const autoZoom = $derived(showAll ? fitZoom : Math.min(2.2, Math.max(fitZoom, readableZoom)));

  const bounds = $derived(frozen?.bounds ?? fitted);
  const zoom = $derived(frozen?.zoom ?? manualZoom ?? autoZoom);
  /** Multiply screen-size things by k so they stay the same size at any zoom. */
  const k = $derived(1 / zoom);
  /**
   * Gauges shrink with the zoom below 80 %, down to 75 % of their size, so
   * they never cover the equipment at a fitted zoom yet stay readable.
   */
  const gaugeK = $derived(k * Math.min(1, Math.max(0.75, zoom / 0.8)));
  /**
   * Nozzles shrink further, to 30 %, from zoom 1.2 down (owner, 2026-10-17: "comically big" zoomed
   * out): a drawing, not a control. Their handles keep full size, so they stay
   * as easy to grab.
   */
  const nozzleK = $derived(k * Math.min(1, Math.max(0.3, zoom / 1.2)));
  /** Under 70 % of full size the bale's target is under 31 px: too small for a finger (UX.md §8.1). */
  const nozzleSmall = $derived(nozzleK * zoom < 0.7);
  /** Floor labels are constant-size: every Nth floor is named so two labels are never under 22 px apart. */
  const labelEvery = $derived.by(() => {
    const need = Math.ceil(22 / (floorM * PX_PER_M * zoom));
    return [1, 2, 5, 10, 20, 50].find((n) => n >= need) ?? 100;
  });

  // The fill reserves the bottom inset for the ground caption (§10.8); during a
  // press the frozen fill is used so the mapping cannot shift under the pointer.
  // Half a view of building past the nozzle, so centring on it (the start
  // view no longer fits a long lay) never shows the world's edge.
  const filled = $derived.by(() => {
    if (frozen) return frozen.filled;
    // Reserve screen space for the schematic source without changing hose coordinates.
    const sourceBounds = { ...bounds, minX: Math.min(bounds.minX, -116 / (PX_PER_M * zoom)) };
    const f = fillViewport(sourceBounds, viewWidth, viewHeight, zoom, groundInset);
    return { ...f, maxX: Math.max(f.maxX, bounds.maxX + viewWidth / (2 * PX_PER_M * zoom)) };
  });
  const layout = $derived(
    layoutWorld(
      scenario.sections,
      result.nodes.map((n) => n.pressurePsi),
      filled,
      floorM,
      hoseBounds.maxY,
    ),
  );
  const last = $derived(layout.nodes.length - 1);
  const authoredId = (i: number) => scenario.sections[i]?.id ?? "";
  const selectedSectionIndex = $derived(selection?.kind === "section" ? sectionIndex(scenario, selection.id) : -1);
  const selectedJointIndex = $derived(selection?.kind === "joint" ? jointIndex(scenario, selection.id) : null);
  const isSection = (i: number) => selection?.kind === "section" && selection.id === authoredId(i);
  const outletIn = $derived(scenario.source.outletSizeIn);
  // A wye on a branched lay's drawn path (UX.md §2) is drawn by itself, not as an adapter.
  const pumpJunction = $derived(junctionsOf(scenario).find(j => j.pump));
  const truckPorts = $derived(pumpJunction?.outlets ?? [{ name: 'Salida', open: true, active: true, empty: false }]);
  const truckHeight = $derived(rearTruckHeight(truckPorts.length));
  const truckX = $derived(layout.nodes[0].x - 89 * k);
  const truckY = $derived(layout.groundY - (truckHeight + 3) * k);
  const junctions = $derived(junctionsOf(scenario).filter(j => !j.pump));
  const junctionAtJoint = (i: number): Junction | undefined => junctions.find((j) => j.joint === i);
  // The other lines of a branched lay, each laid out like the edited one: the
  // shared feed lands on the same pixels and every line sits at its true
  // height, so lines on one floor overlap like hoses lying together (owner,
  // 2026-10-17). What hides behind is reached by hover (desktop), a second
  // tap on the same spot, the long-press list, or the "×2" badge.
  const otherLines = $derived(
    others.map((o) => ({ ...o, key: pathKey(o.path), layout: layoutWorld(o.scenario.sections, o.result.nodes.map((n) => n.pressurePsi), filled, floorM, hoseBounds.maxY) })),
  );
  const editedKey = $derived(pathKey(editedPath));
  const lineOrder = $derived(linePaths.map((p) => pathKey(p)));
  /** A line's colour dot (line-colors.ts), by its place in outlet order. */
  const colorOf = (key: string) => lineColor(Math.max(0, lineOrder.indexOf(key)));
  const nameOf = (key: string) => (key === editedKey ? editedName : (otherLines.find((o) => o.key === key)?.name ?? ""));
  const pathOf = (key: string) => (key === editedKey ? editedPath : (otherLines.find((o) => o.key === key)?.path ?? []));

  /** The lines under a point, front first, with the hose under it in each line's own numbering. */
  function linesAt(x: number, y: number) {
    const out: { key: string; index: number }[] = [];
    for (const el of document.elementsFromPoint(x, y)) {
      const key = (el as HTMLElement).dataset?.line;
      if (key !== undefined && !out.some((o) => o.key === key)) out.push({ key, index: Number((el as HTMLElement).dataset.index) });
    }
    return out;
  }

  // Hover (mouse only): where lines overlap, the one behind comes forward
  // with a tag; a click then edits it. Kept while the pointer stays on it.
  let peek = $state<{ key: string; x: number; y: number } | null>(null);
  /** What the mouse is over, for a light halo (never the only cue; selection keeps its own). */
  let hovered = $state<Selection | null>(null);
  const hoverOn = (e: PointerEvent, target: Selection) => {
    if (e.pointerType === "mouse" && !press && dragging === null && !armed) hovered = target;
  };
  function hoverLines(e: PointerEvent) {
    if (e.pointerType !== "mouse" || !otherLines.length || press || dragging !== null || armed) return;
    const stack = linesAt(e.clientX, e.clientY);
    const rect = scroller!.getBoundingClientRect();
    const at = { x: e.clientX - rect.left + camX, y: e.clientY - rect.top + camY };
    if (stack.length < 2) peek = null;
    else if (peek && stack.some((l) => l.key === peek!.key)) peek = { key: peek.key, ...at };
    else {
      const behind = stack.find((l) => l.key !== editedKey);
      peek = behind ? { key: behind.key, ...at } : null;
    }
  }

  // A second tap on the same overlap edits the next line there, in outlet
  // order. "Same" means the same hoses, not the same pixels: on a phone the
  // first tap opens the sheet and the drawing moves up.
  let lastTap: { spot: string; t: number } | null = null;
  let toast = $state("");
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function say(text: string) {
    toast = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = ""), 2500);
  }
  function cycleClick(e: MouseEvent) {
    if (!otherLines.length || armed) return;
    const stack = linesAt(e.clientX, e.clientY);
    if (stack.length < 2) return void (lastTap = null);
    const spot = stack.map((l) => `${l.key}#${l.index}`).sort().join(",");
    const repeat = lastTap !== null && lastTap.spot === spot && e.timeStamp - lastTap.t < 4000;
    lastTap = { spot, t: e.timeStamp };
    const here = lineOrder.filter((k) => stack.some((l) => l.key === k));
    if (!repeat) {
      if (!peek) say(`${here.length} líneas aquí · toca de nuevo para la siguiente`);
      return;
    }
    const next = here[(here.indexOf(editedKey) + 1) % here.length];
    if (next === editedKey) return;
    e.stopPropagation();
    e.preventDefault();
    const line = next === editedKey ? scenario : otherLines.find((o) => o.key === next)?.scenario;
    const id = line?.sections[stack.find((l) => l.key === next)!.index]?.id;
    onPick?.(pathOf(next), id === undefined ? { kind: "pump" } : { kind: "section", id });
    say(`${nameOf(next)} · toca de nuevo para la siguiente`);
  }

  /** Line ends that coincide on screen: a "×n" badge there picks the next line's nozzle. */
  const endGroups = $derived.by(() => {
    const ends = [
      { key: editedKey, x: layout.nodes[layout.nodes.length - 1].x, y: layout.nodes[layout.nodes.length - 1].y },
      ...otherLines.map((o) => ({ key: o.key, x: o.layout.nodes.at(-1)!.x, y: o.layout.nodes.at(-1)!.y })),
    ];
    const groups: (typeof ends)[] = [];
    for (const e of ends) {
      const g = groups.find((g) => Math.hypot(g[0].x - e.x, g[0].y - e.y) * zoom < 10);
      if (g) g.push(e);
      else groups.push([e]);
    }
    return groups.filter((g) => g.length > 1);
  });
  function nextNozzle(group: { key: string }[]) {
    const keys = lineOrder.filter((k) => group.some((g) => g.key === k));
    const next = keys[(keys.indexOf(editedKey) + 1) % keys.length];
    const line = next === editedKey ? scenario : otherLines.find((o) => o.key === next)?.scenario;
    onPick?.(pathOf(next), line?.nozzle.id === undefined ? { kind: "pump" } : { kind: "nozzle", id: line.nozzle.id });
    say(`Pitón de ${nameOf(next)}`);
  }

  const js = $derived(joints(scenario).map((j) => (junctionAtJoint(j.index) ? { ...j, mismatch: false, auto: false, missing: false, placed: [] } : j)));
  const missing = $derived(js.filter((j) => j.missing));

  // Context menu (UX.md §2): right click, or a press held still for 0.5 s on touch.
  const HOLD_MS = 500;
  let menu = $state<{ target: Target; x: number; y: number; choices: { label: string; run: () => void }[] } | null>(null);
  let hold: { timer: ReturnType<typeof setTimeout>; x: number; y: number } | null = null;
  /** The press that opened the menu must not also count as a tap when it lifts. */
  let held = false;

  /** Where lines overlap, the menu also lists the others under the finger. */
  const overlapChoices = (x: number, y: number) =>
    linesAt(x, y)
      .filter((l) => l.key !== editedKey)
      .map((l) => {
        const line = l.key === editedKey ? scenario : otherLines.find((o) => o.key === l.key)?.scenario;
        const id = line?.sections[l.index]?.id;
        return { label: `Editar ${nameOf(l.key)}`, run: () => onPick?.(pathOf(l.key), id === undefined ? { kind: "pump" } : { kind: "section", id }) };
      });

  function openMenu(event: MouseEvent, target: Target) {
    event.preventDefault();
    event.stopPropagation();
    // On touch, browsers that fire contextmenu on a long press beat our timer.
    held = hold !== null;
    cancelHold();
    press = null;
    dragging = null;
    frozen = null;
    constrained = false;
    menu = { target, x: event.clientX, y: event.clientY, choices: overlapChoices(event.clientX, event.clientY) };
    if (target.kind !== "line") onSelect(target);
  }

  function holdStart(event: PointerEvent, target: Target) {
    if (hold || press) return;
    held = false;
    if (event.pointerType === "mouse") return;
    const { clientX: x, clientY: y } = event;
    hold = {
      x,
      y,
      timer: setTimeout(() => {
        hold = null;
        held = true;
        press = null;
        dragging = null;
        frozen = null;
        constrained = false;
        menu = { target, x, y, choices: overlapChoices(x, y) };
        if (target.kind !== "line") onSelect(target);
      }, HOLD_MS),
    };
  }

  function holdMove(event: PointerEvent) {
    if (hold && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) >= TAP_PX) cancelHold();
  }

  function cancelHold() {
    if (hold) clearTimeout(hold.timer);
    hold = null;
  }

  /** A tap, unless it was the end of a long press. */
  const tap = (run: () => void) => () => {
    if (held) held = false;
    else run();
  };

  function targetAt(line: Scenario, node: number): Selection {
    if (node <= 0) return { kind: "pump" };
    if (node >= line.sections.length) return line.nozzle.id === undefined ? { kind: "pump" } : { kind: "nozzle", id: line.nozzle.id };
    const id = line.sections[node - 1].id;
    return id === undefined ? { kind: "pump" } : { kind: "joint", id };
  }
  const nodeTarget = (node: number): Selection => targetAt(scenario, node);

  function setManualZoom(z: number) {
    manualZoom = Math.min(3, Math.max(0.1, z));
  }

  // Pan and zoom (UX.md §8.1). Pointers are followed on the window, not
  // captured, so a tap still reaches the hose or engine under it.
  const pointers = new Map<number, { x: number; y: number }>();
  let gesture:
    | { kind: "pan"; x: number; y: number; left: number; top: number; moved: boolean; empty: boolean }
    | { kind: "pinch"; distance: number; zoom: number; anchor: { x: number; y: number } }
    | null = null;
  /** A pan or pinch happened: the click that ends it must not select anything. */
  let panned = false;
  let grabbing = $state(false);
  let lastEmptyTap = 0;

  /** Nothing to select under the press: the sky, the ground, a floor. */
  const isEmpty = (el: Element) => {
    const hit = el.closest("[role], button, .hose-bar");
    return !hit || hit === svg || hit === scroller;
  };
  const centre = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  /** The world point (metres) under a window point, to hold it still while zooming. */
  function anchorAt(clientX: number, clientY: number) {
    const rect = scroller!.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    return {
      x: filled.minX + (camX + px) / (PX_PER_M * zoom),
      y: filled.maxY - (camY + py) / (PX_PER_M * zoom),
      px,
      py,
    };
  }

  async function zoomAround(z: number, anchor: { x: number; y: number; px: number; py: number }) {
    setManualZoom(z);
    await tick();
    if (!scroller) return;
    moveCamera((anchor.x - filled.minX) * PX_PER_M * zoom - anchor.px, (filled.maxY - anchor.y) * PX_PER_M * zoom - anchor.py);
  }

  function startGesture(empty: boolean) {
    if (pointers.size === 1) {
      const [p] = [...pointers.values()];
      gesture = { kind: "pan", x: p.x, y: p.y, left: camX, top: camY, moved: false, empty };
    } else if (pointers.size === 2) {
      cancelHold();
      panned = true;
      const c = centre();
      gesture = { kind: "pinch", distance: c.distance, zoom, anchor: anchorAt(c.x, c.y) };
    }
  }

  function gestureDown(event: PointerEvent) {
    const el = event.target as Element;
    // Handles drag couplings; a press already dragging one owns the touch.
    if (el.closest(".handle") || press || dragging !== null) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (pointers.size === 0) panned = false;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    startGesture(isEmpty(el));
  }

  function gestureMove(event: PointerEvent) {
    if (!pointers.has(event.pointerId) || !gesture || !scroller) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (gesture.kind === "pan") {
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      if (!gesture.moved && Math.hypot(dx, dy) < TAP_PX) return;
      gesture.moved = true;
      panned = true;
      grabbing = true;
      locked = false;
      moveCamera(gesture.left - dx, gesture.top - dy);
    } else if (pointers.size === 2) {
      const c = centre();
      const rect = scroller.getBoundingClientRect();
      // Two fingers: the point first under them follows their centre (pan) at the pinched zoom.
      zoomAround(gesture.zoom * (c.distance / gesture.distance), { ...gesture.anchor, px: c.x - rect.left, py: c.y - rect.top });
    }
  }

  function gestureUp(event: PointerEvent) {
    if (!pointers.delete(event.pointerId)) return;
    if (gesture?.kind === "pan" && !gesture.moved && gesture.empty && pointers.size === 0 && !held) {
      const now = performance.now();
      if (now - lastEmptyTap < 300) {
        showWhole();
        lastEmptyTap = 0;
      } else if (armed) {
        // A tap beside the spots puts the piece back.
        armed = null;
      } else {
        lastEmptyTap = now;
        onTapEmpty?.();
      }
    }
    gesture = null;
    grabbing = false;
    // One finger left of a pinch carries on panning from where it is.
    if (pointers.size > 0) startGesture(false);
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
  $effect(() => {
    if (!scroller) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (press || dragging !== null) return;
      const step = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
      if (event.ctrlKey) zoomAround(zoom * Math.exp(-step * 0.002), anchorAt(event.clientX, event.clientY));
      else if (!event.shiftKey && !isTrackpad(event)) zoomAround(zoom * Math.exp(-step * 0.0015), anchorAt(event.clientX, event.clientY));
      else {
        locked = false;
        moveCamera(camX + (event.shiftKey ? event.deltaY : event.deltaX), camY + (event.shiftKey ? 0 : event.deltaY));
      }
    };
    scroller.addEventListener("wheel", wheel, { passive: false });
    return () => scroller?.removeEventListener("wheel", wheel);
  });

  /** The rendered stage transform is captured into camX/Y before a press, so interrupting a glide cannot jump. */
  function freezeCamera() {
    clearTimeout(glideTimer);
    glide = false;
    if (!stage) return;
    const t = getComputedStyle(stage).transform;
    if (t && t !== "none") {
      const m = new DOMMatrixReadOnly(t);
      camX = -m.m41;
      camY = -m.m42;
    }
  }

  /**
   * The joint handle nearest the pointer centre, on rendered screen positions
   * (overlapping handles, §10.8). Node 0 is included so a short hose can't hide
   * the outlet; `preferred` (the handle actually pressed) wins a tie within
   * 0.5 screen px, so a coupling folded exactly onto the outlet can be dragged
   * back out — while a short-but-distinct span still selects the nearer one.
   */
  function nearestNode(cx: number, cy: number, rect: DOMRect, preferred: number) {
    let best: number | null = null;
    let bestD = Infinity;
    let preferredD = Infinity;
    for (let i = 0; i < layout.nodes.length; i++) {
      const n = layout.nodes[i];
      const d = Math.hypot(cx - (n.x * zoom - camX + rect.left), cy - (n.y * zoom - camY + rect.top));
      if (i === preferred) preferredD = d;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return preferredD <= bestD + 0.5 ? preferred : best;
  }

  /** `viaWindow`: pressed outside the handle circles (the nozzle's body), so the press is followed on the window. */
  function down(event: PointerEvent, node: number, viaWindow = false) {
    if (event.button !== 0) return;
    // The first press owns the pointer: a second touch must not start a drag.
    if (press) return;
    freezeCamera();
    const rect = scroller!.getBoundingClientRect();
    // Resolve the nearest handle (including the outlet) before arming hold/menu.
    // The nozzle's body is the nozzle, wherever along it the press lands.
    const i = viaWindow ? node : (nearestNode(event.clientX, event.clientY, rect, node) ?? node);
    holdStart(event, nodeTarget(i));
    const movable = i > 0;
    press = {
      node: i,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      // Node 0 (the outlet) is fixed: harmless dummy run/height.
      runM: movable ? layout.nodes[i].distanceM - layout.nodes[i - 1].distanceM : 0,
      elevationM: movable ? layout.nodes[i].elevationM : layout.nodes[0].elevationM,
      upElevationM: movable ? layout.nodes[i - 1].elevationM : layout.nodes[0].elevationM,
      zoom,
      bounds: fitted,
      filled,
      detached: viaWindow,
    };
    // Freeze the mapping from the press itself, not from the first movement.
    frozen = { bounds: press.bounds, filled: press.filled, zoom: press.zoom };
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
  }

  /**
   * A press on another line's coupling or nozzle (owner, 2026-10-17): no need
   * to pick the line first. It becomes the edited line at once and the same
   * press drags; its layout is the edited one's to the pixel (same bounds and
   * floors), so the press is measured on it. A tap still just selects.
   */
  function downOther(event: PointerEvent, o: (typeof otherLines)[number], node: number) {
    if (event.button !== 0 || press) return;
    freezeCamera();
    const nodes = o.layout.nodes;
    const target: Selection = targetAt(o.scenario, node);
    holdStart(event, target);
    press = {
      node,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      runM: nodes[node].distanceM - nodes[node - 1].distanceM,
      elevationM: nodes[node].elevationM,
      upElevationM: nodes[node - 1].elevationM,
      zoom,
      bounds: fitted,
      filled,
      detached: true,
    };
    frozen = { bounds: press.bounds, filled: press.filled, zoom: press.zoom };
    onPick?.(o.path, target, false);
  }

  function move(event: PointerEvent) {
    if (!press || event.pointerId !== press.pointerId) return;
    const dx = event.clientX - press.x;
    const dy = event.clientY - press.y;
    // The outlet doesn't move: a drag there is a no-select drag, not an edit.
    if (press.node === 0) {
      if (Math.hypot(dx, dy) < TAP_PX) return;
      cancelHold();
      press = null;
      frozen = null;
      constrained = false;
      return;
    }
    if (dragging === null) {
      if (Math.hypot(dx, dy) < TAP_PX) return;
      cancelHold();
      dragging = press.node;
      const id = dragging === last ? scenario.nozzle.id : scenario.sections[dragging - 1]?.id;
      if (id !== undefined) onSelect(dragging === last ? { kind: "nozzle", id } : { kind: "section", id }, false);
    }
    const i = dragging - 1;
    // Pointer deltas over the pressed zoom: the mapping never moves mid-drag.
    const run = Math.max(0, Math.round((press.runM + dx / (press.zoom * PX_PER_M)) * 2) / 2);
    // The upper reach is the visible canvas (many floors above), not the fitted bounds.
    const height = snapHeightM(
      Math.max(press.bounds.minY, Math.min(press.filled.maxY, press.elevationM - dy / (press.zoom * PX_PER_M))),
      floorM,
    );
    // A locked hose can't reach past its own length from its upstream coupling.
    const section = scenario.sections[i];
    constrained = !section.lengthFree && Math.hypot(run, height - press.upElevationM) > section.lengthM + 0.05;
    const node = layout.nodes[dragging];
    if (run !== Math.round((node.distanceM - layout.nodes[i].distanceM) * 2) / 2 || height !== node.elevationM) {
      onMove(i, run, height);
    }
  }

  function endPress(select: boolean) {
    cancelHold();
    const p = press;
    const wasDragging = dragging;
    press = null;
    dragging = null;
    frozen = null;
    constrained = false;
    held = false;
    // A cancellation (pointercancel, long press) must not select or toggle.
    if (select && p && wasDragging === null) onSelect(nodeTarget(p.node));
  }

  function up(event: PointerEvent) {
    // A second pointer's release must not end the owning drag.
    if (press && event.pointerId !== press.pointerId) return;
    endPress(!held);
  }

  /** Root/window cancellation: clean up without selecting. */
  function cancelPress(event?: PointerEvent) {
    if (press && event && event.pointerId !== press.pointerId) return;
    endPress(false);
  }

  function keyMove(event: KeyboardEvent, node: number) {
    const i = node - 1;
    const run = layout.nodes[node].distanceM - layout.nodes[i].distanceM;
    const height = layout.nodes[node].elevationM;
    const moves: Record<string, [number, number]> = {
      ArrowUp: [run, height + 0.5],
      ArrowDown: [run, height - 0.5],
      ArrowRight: [run + 1, height],
      ArrowLeft: [Math.max(0, run - 1), height],
    };
    const step = moves[event.key];
    if (step) {
      event.preventDefault();
      onMove(i, step[0], step[1]);
    } else if (event.key === "Enter") {
      onSelect(nodeTarget(node));
    }
  }

  /** "piso 4 · 9 m": the floor first, since its label hides at a fitted zoom (UX.md §10.3 T3). */
  const floorName = (m: number) => {
    const n = Math.round((m / floorM) * 1000) / 1000;
    if (!Number.isInteger(n)) return m <= 0 ? `${u.l(m)} ${u.length}` : n < 1 ? `sobre piso 1 · ${u.l(m)} ${u.length}` : `sobre piso ${Math.floor(n) + 1} · ${u.l(m)} ${u.length}`;
    return n < 0 ? `${u.l(m)} ${u.length}` : `piso ${n + 1} · ${u.l(m)} ${u.length}`;
  };
  const sizeLabel = (d: number) => `${d.toString().replace(".5", "½").replace(".75", "¾")}″`;
  // Water particles (MODEL.md §3.7): one per GALLONS_PER_PARTICLE, moving at
  // the real mean velocity v = Q/A. Their spacing, gallons / A, doesn't depend
  // on Q: a narrow hose shows faster, sparser particles for the same flow.
  const GALLONS_PER_PARTICLE = 1.25;
  function particles(diameterIn: number, flowGpm = result.flowGpm) {
    const seconds = (60 * GALLONS_PER_PARTICLE) / flowGpm;
    return { gapPx: hoseVelocityMps(flowGpm, diameterIn) * seconds * PX_PER_M, seconds };
  }
  /**
   * How a particle is drawn (UX.md §10.10): a streak 45 % of its spacing long,
   * at most 60 % of the hose wide, centred on its place in the stream, so its
   * phase still carries across a size change. A round dot 30 % of the hose
   * wide measured ~1.3 px at a fitted zoom: moving, but unseen. Capping the
   * width by the spacing keeps a 5″ hose's dense particles from merging.
   */
  function streak(hoseWidthPx: number, gapPx: number, offsetPx: number) {
    const width = Math.min(0.6 * hoseWidthPx, 0.4 * gapPx);
    // Round caps add `width` to the drawn length.
    const dash = Math.max(0, 0.45 * gapPx - width);
    return { width, dasharray: `${dash} ${gapPx - dash}`, offsetPx: offsetPx + dash / 2 };
  }
  /** A hose's own flow: on a branched lay the feed carries every open line's water. */
  const sectionFlow = (r: SeriesResult, i: number) => {
    const t = r.terms.find((t) => t.lawId === "hose.friction" && t.sectionIndex === i);
    return t?.lawId === "hose.friction" ? t.inputs.flowGpm : r.flowGpm;
  };

  // A flattened path retains its junction metadata. Use the owning segment,
  // not the selected leaf, so switching leaves keeps the feed's clock.
  function streamKey(line: Scenario, index: number) {
    const upstream = junctionsOf(line).filter((j) => j.joint <= index).at(-1);
    return JSON.stringify(upstream?.outlets.find((o) => o.active)?.path ?? []);
  }
  const waterPhase = createWaterMotion();

  // The stream out of the nozzle (MODEL.md §3.14, UX.md §10.10): an arc in
  // world metres at the selected aim, returning to nozzle height, and
  // drops along it at the jet's exit speed (§3.7). A drop is 1/10 of a hose
  // particle, so a handline shows a dozen or more along its arc.
  const GALLONS_PER_DROP = GALLONS_PER_PARTICLE / 10;
  const nozzleTestAngle = (n: Scenario["nozzle"]) =>
    reachTableFor(n)?.testAngleDeg;
  const selectedTestAngle = $derived(nozzleTestAngle(scenario.nozzle));
  function jetOf(line: Scenario, r: Pick<SeriesResult, "flowGpm" | "nozzlePressurePsi">) {
    const psi = r.nozzlePressurePsi ?? 0;
    const reach = streamReach(line.nozzle, r.flowGpm, psi);
    const unitsPerM = PX_PER_M / nozzleK;
    const seconds = r.flowGpm > 0 ? (60 * GALLONS_PER_DROP) / r.flowGpm : 0;
    const drops: WaterMotion = {
      scope: resetKey,
      stream: `${streamKey(line, line.sections.length)}|jet`,
      gapPx: nozzleExitVelocityMps(psi) * seconds * unitsPerM,
      seconds,
      offsetPx: 0,
      reduced: reducedMotion,
    };
    return { ...reach, unitsPerM, screen: k / nozzleK, label: reachLabel(reach), drops };
  }
  /** The visible canvas's edges from a nozzle at world (x, y), in its icon units (NozzleDrawing `view`). */
  const jetView = (x: number, y: number) => ({
    right: ((camX + viewWidth) / zoom - x) / nozzleK,
    top: (camY / zoom - y) / nozzleK,
  });

  const selectedHose = $derived(selectedSectionIndex >= 0 ? layout.hoses[selectedSectionIndex] : undefined);
  // The nozzle joint's fittings are edited in the inspector: its handle works the bale.
  const selectedJoint = $derived(selectedJointIndex !== null && selectedJointIndex < last && !junctionAtJoint(selectedJointIndex) ? layout.nodes[selectedJointIndex] : undefined);
  /** Where a selection is drawn, in world px. */
  function selectionPoint(sel: Selection) {
    if (sel.kind === "section") {
      const h = layout.hoses[sectionIndex(scenario, sel.id)];
      return h ? { x: h.labelX, y: h.labelY } : null;
    }
    if (sel.kind === "joint") {
      const index = jointIndex(scenario, sel.id);
      return index === null ? null : layout.nodes[index] ?? null;
    }
    if (sel.kind === "nozzle") return { x: layout.nodes[last].x + 40 * k, y: layout.nodes[last].y };
    return { x: layout.xAt(-5.75), y: layout.groundY - 1.6 * PX_PER_M };
  }

  /** Move the camera so a world point sits in the middle of the visible canvas; only if it is near an edge, unless `always`. */
  function centreOn(p: { x: number; y: number }, cover: number, always = false) {
    const x = p.x * zoom;
    const y = p.y * zoom;
    const visible = viewHeight - cover;
    const margin = 40;
    const outY = y < camY + margin || y > camY + visible - margin;
    const outX = x < camX + margin || x > camX + viewWidth - margin;
    if (always || outX || outY) moveCamera(always || outX ? x - viewWidth / 2 : camX, always || outY ? y - visible / 2 : camY, true);
  }

  /** Reveal the equipment and its gauge with the smallest camera movement. */
  function frameSelection(sel: Selection, cover: number) {
    const p = selectionPoint(sel);
    if (!p) return;
    const index = sel.kind === "nozzle" ? last : sel.kind === "pump" ? 0 : sel.kind === "section" ? sectionIndex(scenario, sel.id) + 1 : jointIndex(scenario, sel.id) ?? 0;
    const g = showGauges ? gaugeAt(index) : null;
    const left = Math.min(p.x * zoom - 36, g ? g.x * zoom - 38 * gaugeK * zoom : Infinity);
    const right = Math.max(p.x * zoom + 60, g ? g.x * zoom + 38 * gaugeK * zoom : -Infinity);
    const top = Math.min(p.y * zoom - 28, g ? g.y * zoom - 44 * gaugeK * zoom : Infinity);
    const bottom = Math.max(p.y * zoom + 38, g ? g.y * zoom + 40 * gaugeK * zoom : -Infinity);
    const visible = Math.max(80, viewHeight - cover);
    const reveal = (start: number, end: number, camera: number, size: number) =>
      end - start > size - 16 ? start - 8 : Math.max(end - size + 8, Math.min(camera, start - 8));
    moveCamera(reveal(left, right, camX, viewWidth), reveal(top, bottom, camY, visible), true);
  }

  // Locked: the camera stays on the selection, or on the truck when nothing is
  // selected. Suppressed for the whole press/drag (§10.8).
  $effect(() => {
    if (!locked || press || dragging !== null) return;
    const sel = selection;
    void layout;
    void zoom;
    untrack(() => {
      const p = selectionPoint(sel ?? { kind: "pump" } as Selection);
      if (p) centreOn(p, coverPx, true);
    });
  });

  // Keep the selection in sight above the phone's sheet: the stage grows by
  // the covered height so it can scroll up, and a selection under the sheet
  // (or off screen) is scrolled to the middle of what stays visible. Queued
  // centring is cancelled on cleanup and re-checks the press (§10.8).
  $effect(() => {
    const sel = selection;
    const cover = coverPx;
    void press;
    void dragging;
    if (!sel || !scroller || locked || press || dragging !== null) return;
    const raf = requestAnimationFrame(() => {
      if (press || dragging !== null) return;
      frameSelection(sel, cover);
    });
    return () => cancelAnimationFrame(raf);
  });

  // Nothing selected: an opening sheet lifts the drawing by what it covers, so
  // the ground and the line stay above it (UX.md §8.2); closing lowers it back.
  let lastCover = 0;
  $effect(() => {
    const cover = coverPx;
    untrack(() => {
      const delta = cover - lastCover;
      lastCover = cover;
      if (delta !== 0 && !selection && !locked) moveCamera(camX, camY + delta, true);
    });
  });

  /** "Enfocar", acercar a la selección: about 1.5 times closer than the fit, at least 100 %, centred on it. */
  async function zoomToSelection() {
    if (!selection) return;
    setManualZoom(Math.max(1, fitZoom * 1.5, zoom));
    await tick();
    const p = selectionPoint(selection);
    if (p) centreOn(p, coverPx, true);
  }

  /** A gauge's centre: above its coupling; the pump's above the truck, its reading clear of the roof (UX.md §8.1). */
  const gauges = $derived.by(() => {
    const truckTop = truckY;
    const at = layout.nodes.map((n, i) => {
      const x = i === 0 ? truckX + 10 * k : n.x;
      let y = i === 0 ? Math.min(layout.groundY - 4.6 * PX_PER_M, truckTop - 42 * gaugeK) : n.y - GAUGE_RISE * gaugeK;
      // The nozzle gauge clears the bale above it (§10.8).
      if (i === last) y = n.y - nozzleGaugeRise * gaugeK;
      return { x, y };
    });
    // Greedy clearance: while its dial-and-reading box covers a sampled hose
    // contour point, lift it a whole gauge height and retry; then step it
    // sideways clear of the gauges already placed. The box and the step are in
    // gauge units, like the dial: in `k` they outgrew a zoomed-out gauge and
    // reached down to its coupling, lifting it off any gently rising hose.
    // Bounded by the node count, so a coil can't loop forever.
    const hosePts = layout.hoses.flatMap((h) => h.geom.points);
    const onHose = (g: { x: number; y: number }) =>
      hosePts.some(
        (p) => Math.abs(p.x - g.x) <= CLEAR_HALF_W * gaugeK && p.y >= g.y - CLEAR_ABOVE * gaugeK && p.y <= g.y + CLEAR_BELOW * gaugeK,
      );
    const placed: { x: number; y: number }[] = [];
    for (const g of at) {
      let guard = at.length + 1;
      while (guard-- > 0 && onHose(g)) g.y -= LIFT_STEP * gaugeK;
      Object.assign(g, besideClear(g, placed));
      placed.push({ x: g.x, y: g.y });
    }
    return at;
  });
  const nozzleSpots = $derived([layout.nodes[last], ...otherLines.map((o) => o.layout.nodes.at(-1)!)]);
  /** The right edge of the fitted view ("Ver todo"): past it a gauge would be cut off. */
  const viewEndX = $derived(layout.xAt(fitted.maxX));
  /** Gauge footprint in gauge units (scaled by `gaugeK`), the line's name above the dial included. */
  const gaugeWidth = $derived(otherLines.length ? (u.flow === "L/min" ? 112 : 92) : 76);
  const gaugeHeight = $derived(otherLines.length ? 104 : 84);
  /** How high a gauge's centre starts above its coupling; a nozzle's goes higher to clear the bale (§10.8). */
  const GAUGE_RISE = 72;
  const nozzleGaugeRise = $derived(GAUGE_RISE + 34 + (otherLines.length ? 25 : 0));
  /** A hose inside this box around the dial's centre (gauge units) lifts the gauge by `LIFT_STEP`; the reading ends about 36 below. */
  const CLEAR_HALF_W = 36;
  const CLEAR_ABOVE = 24;
  const CLEAR_BELOW = 40;
  const LIFT_STEP = 68;
  /**
   * Gauges that would overlap sit in a row, not a column (owner, 2026-10-17):
   * the nearest free slot left or right of the coupling, one gauge width apart.
   * Left first: a lay runs left to right, so past its nozzle the view ends.
   * A slot stays inside the fitted view and next to its coupling. Besides its own height, a gauge may
   * join the row of a gauge already placed just above it, beside that gauge
   * (owner, 2026-10-17: two nozzles a floor apart, the lower one a little
   * ahead, read as one row, not one gauge shot up over the other). Of the
   * free slots the nearest wins; lifted rows are the last resort.
   */
  function besideClear(g: { x: number; y: number }, placed: { x: number; y: number }[]) {
    const w = gaugeWidth * gaugeK;
    const h = gaugeHeight * gaugeK;
    // The dial and its name (about 32 either side of its centre) stay inside the frame; the spacing may not.
    const inside = (x: number) => x - 32 * gaugeK >= 0 && x + 32 * gaugeK <= viewEndX;
    // 1 % slack: a slot exactly one width away is free, whatever the rounding.
    // A dial is drawn over everything, so it must also keep off every nozzle (its body and bale, not its spray).
    const onNozzle = (x: number, y: number) =>
      nozzleSpots.some((n) => x + w / 2 > n.x - 30 * nozzleK && x - w / 2 < n.x + 50 * nozzleK && y + h / 2 > n.y - 30 * nozzleK && y - h / 2 < n.y + 16 * nozzleK);
    const hits = (x: number, y: number) => onNozzle(x, y) || placed.some((p) => Math.abs(p.x - x) < w * 0.99 && Math.abs(p.y - y) < h);
    const free = (x: number, y: number) => (x === g.x || inside(x)) && !hits(x, y);
    const cost = (x: number, y: number) => Math.hypot(x - g.x, y - g.y);
    // Own height and the rows of nearby gauges up to one row above: the next slot either side of
    // the coupling, and beside each gauge on that row. Farther out a dial loses its coupling.
    // A nozzle's gauge counts even before it is placed: whichever line is drawn first, both find the same row.
    const near = (p: { x: number; y: number }) => p.y < g.y - 1 && g.y - p.y <= h && Math.abs(p.x - g.x) <= 2 * w;
    const neighbours = [...placed, ...nozzleSpots.map((n) => ({ x: n.x, y: n.y - nozzleGaugeRise * gaugeK }))];
    const rows = [g.y, ...neighbours.filter(near).map((p) => p.y)];
    const slots = rows.flatMap((y) => [
      ...[g.x, g.x - w, g.x + w].map((x) => ({ x, y })),
      ...neighbours.filter((p) => Math.abs(p.y - y) < h && Math.abs(p.x - g.x) <= 2 * w).flatMap((p) => [{ x: p.x - w, y }, { x: p.x + w, y }]),
    ]);
    // A row in reach is joined exactly: two gauges a few pixels apart in height read as a mistake.
    const joins = (s: { y: number }) => (s.y !== g.y ? 0 : 1);
    const best = slots.filter((s) => free(s.x, s.y)).sort((a, b) => joins(a) - joins(b) || cost(a.x, a.y) - cost(b.x, b.y))[0];
    if (best) return best;
    for (let row = 1; row <= placed.length + nozzleSpots.length; row++) {
      const y = g.y - row * h;
      for (const x of [g.x, g.x - w, g.x + w]) if (free(x, y)) return { x, y };
    }
    return g;
  }
  const gaugeAt = (i: number) => gauges[i];
  /** Every line's gauges (owner, 2026-10-17: none hidden), beside those already placed and tagged with the line. */
  const otherGauges = $derived.by(() => {
    const placed = gauges.map((g) => ({ x: g.x, y: g.y }));
    return otherLines.map((o) =>
      o.layout.nodes.map((n, i) => {
        if (i <= o.from || !Number.isFinite(o.result.nodes[i]?.pressurePsi)) return null;
        const g = { x: n.x, y: n.y - (i === o.layout.nodes.length - 1 ? nozzleGaugeRise : GAUGE_RISE) * gaugeK };
        Object.assign(g, besideClear(g, placed));
        placed.push(g);
        return g;
      }),
    );
  });
  /** On a branched lay the edited line's gauges past its first wye carry its name too. */
  const firstWye = $derived(pumpJunction ? 0 : junctions[0]?.joint ?? Infinity);

  const nodeName = (i: number) => (i === 0 ? "la bomba" : jointNameIn(scenario, i));

  // ── One cached list of joint drawings and hose contours (UX.md §10.8) ──────
  // A joint's rigid parts are laid out along a single axis; internal joints use
  // the bisector (`jointAngle`), the pump and nozzle keep a horizontal port.
  // Every hose is drawn once from the exact faces they meet, and that same path
  // drives the hose, its particles, its selection outline and its hit target.

  type JointPart =
    | { kind: "adapter"; x: number; len: number; l: number; r: number; auto: boolean; upIn: number; downIn: number }
    | { kind: "coupling" }
    | { kind: "valve"; x: number }
    | { kind: "missing"; upIn: number; downIn: number };
  type JointDrawing = { x: number; y: number; angle: number; beforeX: number; afterX: number; axialScale: number; parts: JointPart[] };

  /** Half the drawn thickness, in the joint's local (screen) units. */
  const halfWidth = (h: number) => {
    const hose = layout.hoses[h];
    return hose ? hoseWidth(hose.thicknessPx, scenario.sections[h].diameterIn) / 2 / k : 3;
  };

  /**
   * The rigid fitting at joint i: one axis, a before/after envelope along it, and
   * the parts that fill it. Adapter cones and rings keep their radius cues; the
   * body compresses along the axis when the neighbouring spans are very short so
   * envelopes never cross a neighbouring joint.
   */
  function buildJoint(i: number): JointDrawing {
    const n = layout.nodes[i];
    const j = js[i];
    const angle = i === 0 || i === last ? 0 : jointAngle(layout.hoses, i);
    const parts: JointPart[] = [];
    let beforeX = 0;
    let afterX = 0;
    if (junctionAtJoint(i)) {
      // The wye's side view: inlet swivel to outlet couplings (WyeDrawing).
      beforeX = -19;
      afterX = 24;
    } else if (j.auto || j.placed.includes("adapter")) {
      const ratio = (j.upIn ?? 1) / (j.downIn || 1);
      const l = i > 0 ? halfWidth(i - 1) : halfWidth(i) * ratio;
      const r = i < last ? halfWidth(i) : l / ratio;
      // Long enough for the taper to read as a cone (screen px); radii never shrink.
      const len = Math.max(12, 2 * (l + r));
      // Pump adapter starts at the outlet; nozzle adapter ends at x = −2 so its right ring reaches x = 0.
      const x = i === 0 ? 0 : i === last ? -len - 2 : -len / 2;
      parts.push({ kind: "adapter", x, len, l, r, auto: j.auto, upIn: j.upIn ?? 0, downIn: j.downIn ?? 0 });
      beforeX = x - 2;
      afterX = x + len + 2;
    } else if (i > 0 && i < last) {
      // A plain coupling joins the two hoses: 7 screen px wide, faces at ±3.5.
      parts.push({ kind: "coupling" });
      beforeX = -3.5;
      afterX = 3.5;
    }
    if (j.placed.includes("valve")) {
      // Inline: downstream of the adapter/coupling, or upstream at the nozzle; never over the cone.
      const vx = i === last ? beforeX - 6 : afterX + 6;
      parts.push({ kind: "valve", x: vx });
      if (i === last) beforeX = vx - 6;
      else afterX = vx + 6;
    }
    if (j.missing) parts.push({ kind: "missing", upIn: j.upIn ?? 0, downIn: j.downIn ?? 0 });

    // Compress the whole body along its axis so the full envelope (coupling,
    // valve, rings and all) stays within ~0.35 of each adjacent screen span.
    // Radii keep their size; the axial scale is applied to the whole group.
    const chordPrev = i > 0 ? Math.hypot(n.x - layout.nodes[i - 1].x, n.y - layout.nodes[i - 1].y) : Infinity;
    const chordNext = i < last ? Math.hypot(layout.nodes[i + 1].x - n.x, layout.nodes[i + 1].y - n.y) : Infinity;
    const capBefore = Number.isFinite(chordPrev) ? Math.max(0.5, 0.35 * chordPrev * zoom) : Infinity;
    const capAfter = Number.isFinite(chordNext) ? Math.max(0.5, 0.35 * chordNext * zoom) : Infinity;
    let axialScale = 1;
    if (beforeX < 0) axialScale = Math.min(axialScale, capBefore / -beforeX);
    if (afterX > 0) axialScale = Math.min(axialScale, capAfter / afterX);
    // Finite, never zero: a degenerate span still draws a hairline, not NaN.
    axialScale = Math.max(0.02, Math.min(1, axialScale));
    return { x: n.x, y: n.y, angle, beforeX, afterX, axialScale, parts };
  }

  /** A face at `offset` along a joint's axis (local units → world px via k·axialScale), with the axis as its tangent. */
  function attachment(j: JointDrawing, offset: number): PathAttachment {
    const rad = (j.angle * Math.PI) / 180;
    const w = offset * j.axialScale * k;
    return { point: { x: j.x + w * Math.cos(rad), y: j.y + w * Math.sin(rad) }, angle: j.angle };
  }

  const drawing = $derived.by(() => {
    const jn = layout.nodes.map((_, i) => buildJoint(i));
    // Particle phase in dimensionless cycles, so it stays continuous across a
    // diameter (and therefore spacing) change: offset = gap · frac(cycles).
    let cycles = 0;
    let previousStream = "";
    const hoses = layout.hoses.map((h, idx) => {
      const stream = streamKey(scenario, h.index);
      if (stream !== previousStream) cycles = 0;
      previousStream = stream;
      const s = scenario.sections[h.index];
      const width = hoseWidth(h.thicknessPx, s.diameterIn);
      const start = attachment(jn[idx], jn[idx].afterX);
      const end = attachment(jn[idx + 1], jn[idx + 1].beforeX);
      const startTrim = Math.hypot(h.geom.a.x - start.point.x, h.geom.a.y - start.point.y);
      const endTrim = Math.hypot(h.geom.b.x - end.point.x, h.geom.b.y - end.point.y);
      const { d, lengthPx } = drawnHose(h.geom, startTrim, endTrim, start, end);
      const q = sectionFlow(result, h.index);
      const p = q > 0 ? particles(s.diameterIn, q) : { gapPx: 0, seconds: 0 };
      // Phase on the shared stream: whole particle cycles already travelled, so
      // inserted paths read as one continuous stream even across a size change.
      const offsetPx = p.gapPx > 0 ? p.gapPx * (((cycles % 1) + 1) % 1) : 0;
      if (p.gapPx > 0) cycles += lengthPx / p.gapPx;
      return { index: idx, d, lengthPx, width, gapPx: p.gapPx, seconds: p.seconds, offsetPx };
    });
    return { joints: jn, hoses };
  });

  /** Continuous spacing along each visible branch, just as on the edited path. */
  function branchHoses(o: (typeof otherLines)[number]) {
    let cycles = 0;
    let previousStream = "";
    return o.layout.hoses.filter((h) => h.index >= o.from).map((h) => {
      const stream = streamKey(o.scenario, h.index);
      if (stream !== previousStream) cycles = 0;
      previousStream = stream;
      const sec = o.scenario.sections[h.index];
      const { d, lengthPx } = drawnHose(h.geom, h.index === o.from && o.from > 0 ? 24 * k : 0);
      const q = sectionFlow(o.result, h.index);
      const p = q > 0 ? particles(sec.diameterIn, q) : null;
      const offsetPx = p ? p.gapPx * (((cycles % 1) + 1) % 1) : 0;
      if (p) cycles += lengthPx / p.gapPx;
      return { h, sec, d, p, offsetPx };
    });
  }

  function flowLabel(r: SeriesResult, nozzle: Scenario["nozzle"]) {
    if (r.pump?.status === "empty") return `tanque vacío · 0 ${u.flow}`;
    if (r.pump?.pressurePsi === null) return `— ${u.flow}`;
    if (r.state === "unbalanced") return "sin caudal exacto";
    if (r.flowGpm > 0) return `${u.q(r.flowGpm, r.flowGpm < 1 ? 1 : 0)} ${u.flow}`;
    if (r.state === "isolated") return "línea aislada";
    if (!nozzle.open && nozzle.design !== "open-end") return "pitón cerrado";
    if (r.state === "no-pressure") return "presión insuficiente";
    return "sin caudal";
  }

  // Hose labels (UX.md §10.8): screen-aware placement, so a coiled or short
  // section's caption never covers another, never leaves the canvas, and never
  // steals a tap. Text is formatted once here, from the same values the
  // inspector shows; the DOM only renders it.
  const LABEL_PX_PER_CHAR = 7;
  const hoseLabelText = (s: Scenario["sections"][number], slackM: number) =>
    `${s.lengthFree ? "🔓" : "🔒"} ${u.l(s.lengthM)} ${u.length} · ${sizeLabel(s.diameterIn)}${slackM >= 0.5 ? ` · holgura ${u.l(slackM, 1)} ${u.length}` : ""}`;
  // Shorter captions a crowded hose falls back to, longest first; the inspector keeps the rest.
  const hoseLabelShort = (s: Scenario["sections"][number]) => [`${u.l(s.lengthM)} ${u.length} · ${sizeLabel(s.diameterIn)}`, `${u.l(s.lengthM)} ${u.length}`];
  const measureLabel = (text: string) => LABEL_PX_PER_CHAR * text.length + 8;

  type HoseLabel = { index: number; text: string; x: number; y: number; angle: number };

  const hoseLabels = $derived.by(() => {
    const out: HoseLabel[] = [];
    const boxes: { x: number; y: number; w: number; h: number }[] = [];
    const maxW = Math.max(0, viewWidth - 16);
    for (const h of layout.hoses) {
      const s = scenario.sections[h.index];
      const full = hoseLabelText(s, h.slackM);
      let text = full;
      let w = measureLabel(full);
      if (w > maxW) {
        // Too wide for the canvas: compact, and let the inspector keep the rest.
        text = `Tramo ${h.index + 1} · ${u.l(s.lengthM)} ${u.length}`;
        w = measureLabel(text);
      }
      const chord = Math.hypot(h.geom.b.x - h.geom.a.x, h.geom.b.y - h.geom.a.y);
      const low = h.geom.piled || chord * zoom < 44;
      // A scene point in view: only then is the label clamped inside the canvas,
      // so an offscreen hose keeps its own place rather than pinning to the edge.
      const inView = [
        [h.geom.a.x, h.geom.a.y],
        [h.geom.b.x, h.geom.b.y],
        [h.labelX, h.labelY],
      ].some(([wx, wy]) => {
        const sx = wx * zoom - camX;
        const sy = wy * zoom - camY;
        return sx >= -40 && sx <= viewWidth + 40 && sy >= -40 && sy <= viewHeight + 40;
      });
      // A coiled or very short hose labels on the ground lane, horizontal; a
      // regular hose keeps its chord angle only when that fits the canvas.
      let angle = !low && Math.abs(h.angle) <= 60 ? h.angle : 0;
      const spanOf = (a: number) => {
        const r = (a * Math.PI) / 180;
        return Math.abs(w * Math.cos(r)) + Math.abs(16 * Math.sin(r));
      };
      if (angle !== 0 && spanOf(angle) > maxW) angle = 0;
      const rad = (angle * Math.PI) / 180;
      const boxOf = (width: number) => ({
        bw: Math.abs(width * Math.cos(rad)) + Math.abs(16 * Math.sin(rad)),
        bh: Math.abs(width * Math.sin(rad)) + Math.abs(16 * Math.cos(rad)),
      });
      let { bw, bh } = boxOf(w);
      const baseX = h.labelX * zoom - camX;
      const labelY = (low ? layout.groundY : h.labelY) * zoom - camY + 32;
      // Horizontal SVG text is positioned by its baseline. Use the bottom row
      // in a shallow view so the hose caption stays below the nozzle flow.
      const bottomMargin = shortPortrait && angle === 0 ? 4 : 8;
      const baseY = shortPortrait && inView && angle === 0 ? Math.min(labelY, viewHeight - bottomMargin) : labelY;
      const clampX = (sx: number, half: number) => (inView ? Math.max(8 + half, Math.min(viewWidth - 8 - half, sx)) : sx);
      const clear = (sx: number, sy: number, bw: number, bh: number) => {
        if (inView && (sy < 8 || sy > viewHeight - bottomMargin)) return false;
        return !boxes.some((b) => sx - bw / 2 < b.x + b.w && sx + bw / 2 > b.x && sy - bh / 2 < b.y + b.h && sy + bh / 2 > b.y);
      };
      // Coiled hoses sit side by side on the ground: lanes step down below it.
      const offsets = low ? [0, 18, 36] : [0, 18, -18, 36, -36];
      // Each place is tried with the whole caption before a shorter one.
      const texts = [text, ...hoseLabelShort(s).filter((t) => t !== text)];
      let sx = clampX(baseX, bw / 2);
      let sy = baseY;
      let found = false;
      search: for (const candidate of texts) {
        const box = boxOf(measureLabel(candidate));
        for (const off of offsets) {
          const cx = clampX(baseX, box.bw / 2);
          if (clear(cx, baseY + off, box.bw, box.bh)) {
            ({ bw, bh } = box);
            text = candidate;
            sx = cx;
            sy = baseY + off;
            found = true;
            break search;
          }
        }
      }
      // Nothing clear: keep it in view, but never off the canvas.
      if (!found && inView) sy = Math.max(8 + bh / 2, Math.min(viewHeight - 8 - bh / 2, baseY));
      boxes.push({ x: sx - bw / 2, y: sy - bh / 2, w: bw, h: bh });
      out.push({ index: h.index, text, x: (sx + camX) / zoom, y: (sy + camY) / zoom, angle });
    }
    return out;
  });

  // Floating overlays are clamped to the visible canvas in screen space, then
  // mapped back into stage coordinates (§10.8, UX-05). The old translate(-50%)
  // let a bar clip past x = 0.
  let hoseBarW = $state(0);
  let hoseBarH = $state(0);
  let jointBarW = $state(0);
  let jointBarH = $state(0);
  let wyeBarW = $state(0);
  let wyeBarH = $state(0);
  let nozzleBarW = $state(0);
  let nozzleBarH = $state(0);
  /** The pattern collar's three stops on the toolbar; the panel's slider sets anything between. */
  const PATTERN_STOPS = [
    { label: "Directo", value: 0 },
    { label: "Medio", value: 0.5 },
    { label: "Neblina", value: 1 },
  ];
  let readingW = $state(0);
  let readingH = $state(0);
  function overlayPos(sx: number, sy: number, w: number, h: number, prefer: "above" | "below") {
    const margin = 8;
    const maxW = Math.max(120, viewWidth - margin * 2);
    const bw = Math.min(w || maxW, maxW);
    const bh = h || 120;
    type Box = { left: number; top: number; right: number; bottom: number };
    const box = (x: number, y: number, left: number, above: number, right: number, below: number): Box => ({
      left: x * zoom - camX - left, right: x * zoom - camX + right,
      top: y * zoom - camY - above, bottom: y * zoom - camY + below,
    });
    const anchors: Box[] = [
      ...[layout, ...otherLines.map((o) => o.layout)].flatMap((lay) => [
        ...lay.nodes.map((n, i) => box(n.x, n.y, 30, 30, i === lay.nodes.length - 1 ? 130 : 30, 45)),
      ]),
      box(truckX, layout.groundY, 29, truckHeight + 12, 74, 24),
      ...hoseLabels.map((l) => box(l.x, l.y, measureLabel(l.text) / 2, 12, measureLabel(l.text) / 2, 12)),
      ...(showGauges ? [...gauges, ...otherGauges.flat().filter((g) => g !== null)].map((g) =>
        box(g.x, g.y, 38 * gaugeK * zoom, 44 * gaugeK * zoom, 38 * gaugeK * zoom, 40 * gaugeK * zoom)) : []),
    ];
    const obstacles = [...anchors, ...[layout, ...otherLines.map((o) => o.layout)].flatMap((lay) =>
      lay.hoses.flatMap((hose) => hose.geom.points.map((p) => box(p.x, p.y, 10, 10, 10, 10))))];
    const clampX = (x: number) => Math.max(margin, Math.min(viewWidth - bw - margin, x));
    const clampY = (y: number) => Math.max(margin, Math.min(viewHeight - bh - margin, y));
    const idealY = prefer === "above" ? sy - bh - margin : sy + margin;
    const xs = [sx - bw / 2, margin, viewWidth - bw - margin];
    const ys = [idealY, sy - bh - margin, margin, ...anchors.flatMap((o) => [o.top - bh - margin, o.bottom + margin])];
    const overlap = (left: number, top: number) => obstacles.reduce((sum, o) => sum +
      Math.max(0, Math.min(left + bw, o.right) - Math.max(left, o.left)) *
      Math.max(0, Math.min(top + bh, o.bottom) - Math.max(top, o.top)), 0);
    const candidates = xs.flatMap((x) => ys.map((y) => {
      const left = clampX(x), top = clampY(y);
      return { left, top, overlap: overlap(left, top), distance: Math.hypot(left + bw / 2 - sx, top - idealY) };
    }));
    candidates.sort((a, b) => a.overlap - b.overlap || a.distance - b.distance);
    const best = candidates[0];
    return { left: best.left + camX, top: best.top + camY, maxWidth: maxW };
  }

  // ── Pieces (UX.md §2 "Pieces"): pick one in the strip, tap a lit spot ──────
  // Tap-then-tap only; dragging a piece is deferred (ROADMAP §10e). A piece
  // goes back after one placement; the eraser stays picked until put back.
  let armed = $state<PieceId | null>(null);
  /** The phone's tray of pieces, opened from the toolbar. */
  let tray = $state(false);
  let viewDialog = $state<HTMLDialogElement>();
  const reachText = $derived(result.state === "flowing" ? jetOf(scenario, result).label : result.pump?.flowGpm === null ? "Alcance · sin lectura" : "Alcance · sin chorro");
  const compactToolbar = $derived(landscape || shortPortrait);
  const armedPiece = $derived(PIECES.find((p) => p.id === armed));
  async function pick(piece: PieceId | null) {
    if (piece) onDeselect();
    armed = piece;
    tray = false;
    // No spot in view (zoomed in on empty sky, say): show the whole lay; otherwise the camera stays.
    await tick();
    const seen = (p: { x: number; y: number }) => {
      const [x, y] = [p.x * zoom - camX, p.y * zoom - camY];
      return x >= 0 && x <= viewWidth && y >= 0 && y <= viewHeight - coverPx;
    };
    if (spots.length && !spots.some((c) => seen(c.at))) showWhole();
  }
  // Selecting something by hand puts the piece back.
  $effect(() => {
    if (selection) untrack(() => (armed = null));
  });
  /** Rotates and scales a point in a joint's local (screen) units into world px. */
  function local(jd: JointDrawing, x: number, y: number) {
    const rad = (jd.angle * Math.PI) / 180;
    return { x: jd.x + (x * Math.cos(rad) - y * Math.sin(rad)) * k, y: jd.y + (x * Math.sin(rad) + y * Math.cos(rad)) * k };
  }
  /** Where a spot is drawn, in world px; `from` draws a leader to it (an empty outlet's spout). */
  function spotPoint(spot: Spot, piece: PieceId): { x: number; y: number; from?: { x: number; y: number } } {
    if (spot.kind === "section") {
      const h = layout.hoses[spot.index];
      return { x: h.labelX, y: h.labelY };
    }
    const jd = drawing.joints[spot.kind === "joint" ? spot.index : spot.joint];
    if (spot.kind === "outlet") {
      if (spot.joint === 0 && pumpJunction) {
        const index = pumpJunction.outlets.findIndex(o => pathKey(o.path) === pathKey(spot.path));
        const y = truckY + rearOutletY(Math.max(0, index)) * k;
        return { x: layout.nodes[0].x + 28 * k, y: layout.groundY - (24 + Math.max(0, index) * 44) * k,
          from: { x: truckX + 68 * k, y } };
      }
      // Above and ahead of its far spout, clear of the wye's own spot.
      const spout = local(jd, 24, -4 * spot.slot);
      return { ...local(jd, 44, -4 * spot.slot - 34 - 34 * (spot.slot - 1)), from: spout };
    }
    // At a wye a hose goes in before it: the spot sits on its inlet side.
    if (isAdding(piece) && piece.startsWith("hose") && junctionAtJoint(spot.index)) return local(jd, -40, 0);
    // A nozzle piece, or the eraser on the nozzle: on the nozzle's body.
    if (spot.index === last && !piece.startsWith("hose")) return { x: jd.x + 18 * nozzleK, y: jd.y };
    return { x: jd.x, y: jd.y };
  }
  /**
   * Where a spot is drawn on another line (owner, 2026-10-18: a sandbox, not
   * a line to switch to first). Those lines are drawn without fittings, so a
   * spot sits on the line itself; an empty outlet is reached from the line
   * that draws its wye.
   */
  function otherSpotPoint(o: (typeof otherLines)[number], spot: Spot, piece: PieceId) {
    if (spot.kind === "section") {
      const h = o.layout.hoses[spot.index];
      return { x: h.labelX, y: h.labelY };
    }
    const i = spot.kind === "joint" ? spot.index : spot.joint;
    const n = o.layout.nodes[i];
    if (piece.startsWith("hose") && junctionsOf(o.scenario).some((j) => !j.pump && j.joint === i)) {
      const p = o.layout.nodes[i - 1];
      const len = Math.hypot(n.x - p.x, n.y - p.y) || 1;
      return { x: n.x - ((n.x - p.x) / len) * 40 * k, y: n.y - ((n.y - p.y) / len) * 40 * k };
    }
    if (i === o.layout.nodes.length - 1 && !piece.startsWith("hose")) return { x: n.x + 18 * nozzleK, y: n.y };
    return { x: n.x, y: n.y };
  }
  /** An other line's own part: past the wye where it leaves the edited line, which owns the rest. */
  const ownPart = (spot: Spot, from: number) => (spot.kind === "joint" ? spot.index > from : spot.kind === "section" ? spot.index >= from : false);
  const spots = $derived.by(() => {
    if (!armed) return [];
    const piece = armed;
    const all = [
      ...spotsFor(piece, scenario).map((c) => ({ ...c, line: editedKey, path: null as string[] | null, at: spotPoint(c.spot, piece) })),
      ...otherLines.flatMap((o) =>
        spotsFor(piece, o.scenario)
          .filter((c) => ownPart(c.spot, o.from))
          .map((c) => ({ ...c, label: `${o.name}: ${c.label}`, line: o.key, path: o.path, at: otherSpotPoint(o, c.spot, piece) })),
      ),
    ];
    // Lines lying together put their spots on one point: later ones step down, a leader back to the point.
    const out: ((typeof all)[number] & { key: string; at: { x: number; y: number; from?: { x: number; y: number } } })[] = [];
    for (const c of all) {
      const under = out.filter((d) => Math.hypot((d.at.from ?? d.at).x - c.at.x, (d.at.from ?? d.at).y - c.at.y) * zoom < 24).length;
      const at = under ? { x: c.at.x, y: c.at.y + 32 * under * k, from: { x: c.at.x, y: c.at.y } } : c.at;
      out.push({ ...c, key: `${c.line}|${JSON.stringify(c.spot)}`, at });
    }
    return out;
  });
  /**
   * Removing what is selected, where it is (owner, 2026-10-18: "we should be
   * able to remove stuff while there"): a × on the selection, by Quitar's
   * own rules (lib/pieces.ts), so it removes and refuses the same things.
   * Delete or Backspace does the same.
   */
  const removable = $derived.by(() => {
    if (!selection || armed || dragging !== null) return null;
    const c = removalFor(selection, scenario);
    // Above the thing, never on it: the tap that selected it must not land on the ×.
    const at = c.spot ? spotPoint(c.spot, "eraser") : selectionPoint(selection) ?? layout.nodes[0];
    return { ...c, at: { x: at.x, y: at.y - 34 * k } };
  });
  /**
   * The button just says "Quitar": the selection is highlighted beside it
   * (owner, 2026-10-18). It says more only when more goes than what is
   * highlighted, a wye taking its lines; the full sentence is its tooltip
   * and the notice afterwards.
   */
  const removeShort = $derived.by(() => {
    const lines = removable && /y sus (\d+) líneas/.exec(removable.label);
    return lines ? `Quitar con sus ${lines[1]} líneas` : "Quitar";
  });
  // A touch selects on the way down and clicks on the way up: a click this
  // soon after the × appeared belongs to the tap that made it appear.
  let removableSince = 0;
  $effect(() => {
    if (removable) untrack(() => (removableSince = performance.now()));
  });
  function removeSelected(e?: Event) {
    if (!removable) return;
    if (e?.type === "click" && performance.now() - removableSince < 400) return;
    if (removable.blocked) return say(removable.blocked);
    // Read before placing: the removal clears the selection, and with it `removable`.
    const { spot, label } = removable;
    if (!spot) return;
    onPlace?.("eraser", spot);
    say(label);
  }
  function hitSpot(c: (typeof spots)[number]) {
    if (!armed) return;
    if (c.blocked) return say(c.blocked);
    const piece = armed;
    if (isAdding(piece)) armed = null;
    onPlace?.(piece, c.spot, c.path ?? undefined);
    say(c.label);
  }
</script>

{#snippet aimControl()}
  <label class="canvas-aim">Inclinación {scenario.nozzle.aimDeg}°
    <input type="range" min="0" max="90" step="1" value={scenario.nozzle.aimDeg}
      aria-label="Inclinación del chorro" aria-valuetext={`${scenario.nozzle.aimDeg} grados sobre la horizontal`}
      oninput={e => onEdit(edit.setNozzleAim(scenario, e.currentTarget.valueAsNumber), "nozzle:aim")} />
    <small>{selectedTestAngle != null ? `Ensayo a ${selectedTestAngle}°` : "Sin ángulo de ensayo registrado"}</small>
  </label>
{/snippet}

{#snippet cameraButtons()}
  <button type="button" aria-label="Alejar" onclick={() => setManualZoom(zoom / 1.25)}>−</button>
  <button type="button" aria-label="Acercar" onclick={() => setManualZoom(zoom * 1.25)}>+</button>
  {#if !phone}
    <button type="button" onclick={showWhole}>Ver todo</button>
  {/if}
  <button type="button" class="camera-lock" class:on={locked} aria-pressed={locked} aria-label="Seguir la pieza seleccionada" title="Seguir la pieza seleccionada (Y)" onclick={() => (locked = !locked)}>Seguir</button>
  <button type="button" disabled={!selection} title="Acercar a la selección" onclick={() => { viewDialog?.close(); zoomToSelection(); }}>Enfocar</button>
{/snippet}

{#snippet removeButton()}
  {#if removable}
    <button type="button" class="bar-remove" class:blocked={removable.blocked !== null} title={removable.blocked ?? `${removable.label} (Supr)`} aria-label={removable.label} onclick={removeSelected}>{removeShort}</button>
  {/if}
{/snippet}

<svelte:window
  onkeydown={(e) => {
    const t = e.target as Element;
    if (document.querySelector("dialog[open]")) return;
    if (e.key === "Escape" && armed) armed = null;
    if ((e.key === "Delete" || e.key === "Backspace") && removable && !t.closest("input, textarea, select, [contenteditable], dialog")) {
      e.preventDefault();
      removeSelected();
    }
    if (e.key.toLowerCase() === "y" && !e.ctrlKey && !e.metaKey && !t.closest("input, textarea, select, [contenteditable]")) locked = !locked;
  }}
  bind:innerHeight={windowHeight}
  onpointermove={(e) => (gestureMove(e), press?.detached && move(e))}
  onpointerup={(e) => (press?.detached && up(e), gestureUp(e))}
  onpointercancel={(e) => {
    if (press && press.pointerId === e.pointerId) cancelPress();
    gestureUp(e);
  }}
/>

<div class="canvas" class:phone style:--k={k}>
  <div class="body" style:height={phone ? undefined : `${canvasHeight}px`}>
  {#if !phone}<PieceStrip {armed} onPick={pick} />{/if}
  <div class="drawing">
  <div class="distance-axis" class:compact-axis={shortPortrait} role="img" aria-label={`Distancia horizontal en ${u.length}; cero en la salida de la bomba`}>
    <span title="Cero en la salida de la bomba">{shortPortrait ? `Dist. (${u.length})` : `Horizontal · ${u.length} · 0 = salida de bomba`}</span>
    <svg width="100%" height="24" aria-hidden="true">
      <line x1="0" y1="23" x2="100%" y2="23" />
      {#each horizontalTicks as tick (tick.value)}
        <g transform={`translate(${tick.x} 0)`}><line y1="18" y2="24" />{#if !shortPortrait || tick.x > 68}<text y="13" text-anchor="middle">{tick.label}</text>{/if}</g>
      {/each}
    </svg>
  </div>
  <div
    class="scroller"
    class:grabbing
    role="group"
    aria-label="Lienzo: un dedo o arrastrar desplaza, dos dedos acercan"
    style:height={phone ? undefined : `${canvasHeight - 40}px`}
    style:--ground-screen={`${layout.groundY * zoom - camY}px`}
    bind:this={scroller}
    bind:clientWidth={viewWidth}
    bind:clientHeight={viewHeight}
    onpointerdown={gestureDown}
    onclickcapture={swallowClick}
  >
    <div class="ground-back" aria-hidden="true"></div>
    <div
      class="stage"
      class:glide
      style:width={`${layout.widthPx * zoom}px`}
      style:height={`${layout.heightPx * zoom + coverPx}px`}
      style:transform={`translate(${-camX}px, ${-camY}px)`}
      bind:this={stage}
    >
      <svg
        bind:this={svg}
        width={layout.widthPx * zoom}
        height={layout.heightPx * zoom}
        viewBox={`0 0 ${layout.widthPx} ${layout.heightPx}`}
        role="application"
        aria-label="Vista lateral de la línea"
        oncontextmenu={(e) => openMenu(e, { kind: "line" })}
        onpointerdown={(e) => holdStart(e, { kind: "line" })}
        onpointerleave={() => (peek = null)}
        onclickcapture={cycleClick}
        onpointermove={(e) => (holdMove(e), hoverLines(e))}
        onpointerup={cancelHold}
        onpointercancel={cancelHold}
      >
        <!-- Floors: bands, lines, labels -->
        {#each layout.floors as f (f.elevationM)}
          {#if f.above > 0 && f.above % 2 === 0}
            <rect class="band" x="0" y={f.y} width={layout.widthPx} height={floorM * PX_PER_M} />
          {/if}
        {/each}
        <rect class="ground" x="0" y={layout.groundY} width={layout.widthPx} height={layout.heightPx - layout.groundY} />
        {#each layout.floors as f (f.elevationM)}
          {#if f.above > 0}
            <line class="floor" x1="0" x2={layout.widthPx} y1={f.y} y2={f.y} stroke-width={k} />
          {/if}
        {/each}
        <line class="ground-line" x1="0" x2={layout.widthPx} y1={layout.groundY} y2={layout.groundY} stroke-width={1.5 * k} />
        <!-- The ground caption sits on its own lance, pinned near the visible right edge (§10.8). -->
        <text
          class="floor-label caption"
          x={(camX + viewWidth) / zoom - 12 * k}
          y={layout.groundY + groundInset * k}
          text-anchor="end"
        >Piso 1 · 0 {u.length}</text>

        <!-- Engine: tap to select the pump -->
        <g
          class="pump"
          role="button"
          tabindex="0"
          aria-label="Bomba: elegir salida"
          onclick={tap(() => onSelect({ kind: "pump" }))}
          onkeydown={(e) => e.key === "Enter" && onSelect({ kind: "pump" })}
          oncontextmenu={(e) => openMenu(e, { kind: "pump" })}
          onpointerdown={(e) => holdStart(e, { kind: "pump" })}
        >
          <g transform={`translate(${truckX} ${truckY}) scale(${k})`}>
            <rect class="truck-hit" x="-28" y="-4" width="100" height={truckHeight + 12} rx="8" />
            <RearTruck ports={truckPorts} selected={selection?.kind === "pump"} />
          </g>
        </g>
        <!-- Connections are diagram leaders, not hose length or port elevation. -->
        {#each truckPorts as port, i}
          {@const y = truckY + rearOutletY(i) * k}
          <path class="source-link" class:active={port.active} class:closed={!port.open}
            d={port.empty ? `M ${truckX + 69 * k} ${y} h ${12 * k}` : `M ${truckX + 69 * k} ${y} H ${layout.nodes[0].x - (16 - i * 2) * k} V ${layout.nodes[0].y} H ${layout.nodes[0].x}`}
            stroke-width={(port.active ? 2.5 : 1) * k} />
        {/each}
        <text class="tag" x={truckX + 10 * k} y={layout.groundY + 16 * k}>Bomba</text>

        <!-- The other lines (owner, 2026-10-17): hoses, couplings and nozzle at their true height.
             A tap makes that line the edited one; the edited line draws on top with its handles. -->
        <!-- What leaves each nozzle (owner, 2026-10-17): the header's gpm is the pump's total. -->
        {#snippet flowTag(at: { x: number; y: number }, r: SeriesResult, nozzle: Scenario["nozzle"])}
          <text class="flow-tag" class:idle={r.flowGpm <= 0} x={at.x + 24 * nozzleK} y={at.y + 18 * nozzleK + 12 * k}>
            {#if r.pump?.flowGpm === null}<title>{pumpLimitMessage(r.pump)}</title>{/if}
            {flowLabel(r, nozzle)}
          </text>
        {/snippet}
        {#snippet otherLine(o: (typeof otherLines)[number], peeked: boolean)}
          {@const end = o.layout.nodes[o.layout.nodes.length - 1]}
          {@const lastSection = o.scenario.sections.length - 1}
          <g class="other-line" class:peeked>
            {#each branchHoses(o) as { h, sec, d, p, offsetPx } (sec.id)}
              {#if peeked}<path class="peek-outline" {d} stroke-width={hoseWidth(h.thicknessPx, sec.diameterIn) + 6 * k} />{/if}
              <path class="hose-outline" {d} stroke-width={hoseWidth(h.thicknessPx, sec.diameterIn) + 2 * HOSE_BORDER * k} />
              <path class="hose" class:idle={!p} {d} stroke-width={hoseWidth(h.thicknessPx, sec.diameterIn)} />
              {#if p}
                {@const st = streak(hoseWidth(h.thicknessPx, sec.diameterIn), p.gapPx, offsetPx)}
                <path class="particles" {d} stroke-width={st.width} stroke-dasharray={st.dasharray} use:waterPhase={{ scope: resetKey, stream: streamKey(o.scenario, h.index), ...p, offsetPx: st.offsetPx, reduced: reducedMotion }} />
              {/if}
              <path
                class="hit"
                {d}
                data-line={o.key}
                data-index={h.index}
                stroke-width={36 * k}
                role="button"
                tabindex="0"
                aria-label={`${o.name}, tramo ${h.index - o.from + 1}: ${u.l(sec.lengthM)} ${u.length} de ${sizeLabel(sec.diameterIn)}. Tocar para editar esta línea`}
                onclick={tap(() => onPick?.(o.path, { kind: "section", id: sec.id! }))}
                onkeydown={(e) => e.key === "Enter" && onPick?.(o.path, { kind: "section", id: sec.id! })}
                oncontextmenu={(e) => (onPick?.(o.path, { kind: "section", id: sec.id! }), openMenu(e, { kind: "section", id: sec.id! }))}
              />
            {/each}
            {#each o.layout.nodes as n, i (i)}
              {#if i > o.from && i <= lastSection}<circle class="lane-coupling" cx={n.x} cy={n.y} r={4 * k} />{/if}
            {/each}
            <!-- Its couplings and nozzle drag at once, picking the line on the way (owner, 2026-10-17). -->
            {#each o.layout.nodes as n, i (i)}
              {#if i > o.from}
                <circle
                  class="handle lane-handle"
                  cx={n.x}
                  cy={n.y}
                  r={18 * k}
                  role="slider"
                  tabindex="-1"
                  aria-label={`${o.name}: arrastrar mueve`}
                  aria-valuenow={n.elevationM}
                  onpointerdown={(e) => downOther(e, o, i)}
                />
              {/if}
            {/each}
            <g transform={`translate(${end.x} ${end.y}) rotate(${-(o.scenario.nozzle.aimDeg)}) scale(${nozzleK})`}>
              <NozzleDrawing
                jet={jetOf(o.scenario, o.result)}
                view={jetView(end.x, end.y)}
                {waterPhase}
                small={nozzleSmall}
                nozzle={o.scenario.nozzle}
                flowGpm={o.result.flowGpm}
                x={0}
                y={0}
                selected={false}
                color={colorOf(o.key)}
                onToggle={() => onOtherNozzle?.(o.path)}
                onGrab={(e) => downOther(e, o, o.layout.nodes.length - 1)}
              />
            </g>
            {#if o.result.flowGpm <= 0 || !Number.isFinite(o.result.nodes.at(-1)?.pressurePsi)}{@render flowTag(end, o.result, o.scenario.nozzle)}{/if}
          </g>
        {/snippet}
        {#each otherLines.filter((o) => o.key !== peek?.key) as o (o.key)}{@render otherLine(o, false)}{/each}

        <!-- Hoses: one contour for the hose, the particles, the selection and the hit path -->
        {#each drawing.hoses as hd (scenario.sections[hd.index].id)}
          {@const s = scenario.sections[hd.index]}
          {@const lbl = hoseLabels[hd.index]}
          <path class="hose-outline" d={hd.d} stroke-width={hd.width + 2 * HOSE_BORDER * k} />
          <path class="hose" class:idle={hd.gapPx <= 0} d={hd.d} stroke-width={hd.width} />
          {#if hd.gapPx > 0}
            {@const st = streak(hd.width, hd.gapPx, hd.offsetPx)}
            <path
              class="particles"
              d={hd.d}
              stroke-width={st.width}
              stroke-dasharray={st.dasharray}
              use:waterPhase={{ scope: resetKey, stream: streamKey(scenario, hd.index), gapPx: hd.gapPx, seconds: hd.seconds, offsetPx: st.offsetPx, reduced: reducedMotion }}
            />
          {/if}
          {#if isSection(hd.index)}<path class="hose-selected" d={hd.d} stroke-width={hd.width + 6 * k} />
          {:else if hovered?.kind === "section" && hovered.id === authoredId(hd.index)}<path class="hose-hover" d={hd.d} stroke-width={hd.width + 3 * k} />{/if}
          <path
            class="hit"
            d={hd.d}
            data-line={editedKey}
            data-tour="hose"
            data-index={hd.index}
            stroke-width={44 * k}
            role="button"
            tabindex="0"
            aria-label={`Tramo ${hd.index + 1}: ${u.l(s.lengthM)} ${u.length} de ${sizeLabel(s.diameterIn)}`}
            onclick={tap(() => onSelect({ kind: "section", id: authoredId(hd.index) }))}
            onkeydown={(e) => e.key === "Enter" && onSelect({ kind: "section", id: authoredId(hd.index) })}
            oncontextmenu={(e) => openMenu(e, { kind: "section", id: authoredId(hd.index) })}
            onpointerdown={(e) => holdStart(e, { kind: "section", id: authoredId(hd.index) })}
            onpointerenter={(e) => hoverOn(e, { kind: "section", id: authoredId(hd.index) })}
            onpointerleave={() => (hovered = null)}
          />
          <text class="tag" transform={`translate(${lbl.x} ${lbl.y}) rotate(${lbl.angle})`}>{lbl.text}</text>
        {/each}

        <!-- Hovered: the line behind comes forward over the edited one. -->
        {#each otherLines.filter((o) => o.key === peek?.key) as o (o.key)}{@render otherLine(o, true)}{/each}

        <!-- Couplings and their fittings (MODEL.md §3.10): adapters where coupling sizes differ, valves -->
        {#each drawing.joints as jd, i (i)}
          <g
            class="fittings"
            aria-hidden="true"
            transform={`translate(${jd.x} ${jd.y}) rotate(${jd.angle}) scale(${k * jd.axialScale} ${k})`}
            onpointerdown={(e) => down(e, i)}
            onpointermove={move}
            onpointerup={up}
            onpointercancel={cancelPress}
            oncontextmenu={(e) => openMenu(e, nodeTarget(i))}
          >
            {#each jd.parts as part}
              {#if part.kind === "adapter"}
                <path class="adapter" class:auto={part.auto} d={`M ${part.x} ${-part.l} L ${part.x + part.len} ${-part.r} L ${part.x + part.len} ${part.r} L ${part.x} ${part.l} Z`}>
                  <title>{part.auto ? "Adaptador automático" : "Adaptador"} {sizeLabel(part.upIn)} → {sizeLabel(part.downIn)}</title>
                </path>
                {#if i > 0 && i < last}
                  <!-- The steel coupling rings sit on the cone's outer faces, each as tall as the hose it meets -->
                  <rect class="coupling" x={part.x - 2} y={-part.l - 2} width="3.5" height={2 * part.l + 4} rx="1.5" />
                  <rect class="coupling" x={part.x + part.len - 1.5} y={-part.r - 2} width="3.5" height={2 * part.r + 4} rx="1.5" />
                {/if}
              {:else if part.kind === "coupling"}
                <rect class="coupling" x="-3.5" y="-9" width="7" height="18" rx="1.5" />
              {:else if part.kind === "valve"}
                <g class="valve" transform={`translate(${part.x} 0)`}>
                  <path d="M -6 -6 L 6 6 L 6 -6 L -6 6 Z" />
                  <line x1="0" y1="0" x2="0" y2="-11" />
                  <line x1="-5" y1="-11" x2="5" y2="-11" />
                  <title>Válvula en línea</title>
                </g>
              {:else if part.kind === "missing"}
                <g class="missing">
                  <circle cx="0" cy="0" r="10" />
                  <text x="0" y="4.5">!</text>
                  <title>Falta adaptador {sizeLabel(part.upIn)} → {sizeLabel(part.downIn)}</title>
                </g>
              {/if}
            {/each}
          </g>
        {/each}

        <!-- The pump outlet's joint: tap only (the outlet doesn't move) -->
        <circle
          class="handle joint0"
          class:selected={selection?.kind === "pump"}
          cx={layout.nodes[0].x}
          cy={layout.nodes[0].y}
          r={22 * k}
          stroke-width={1.5 * k}
          role="button"
          tabindex="0"
          aria-label="Salida de la bomba: accesorios"
          onclick={tap(() => onSelect({ kind: "pump" }))}
          onkeydown={(e) => e.key === "Enter" && onSelect({ kind: "pump" })}
          oncontextmenu={(e) => openMenu(e, { kind: "pump" })}
          onpointerdown={(e) => holdStart(e, { kind: "pump" })}
        />

        <!-- Handles: tap selects, drag moves. The three states read apart. -->
        {#each layout.nodes as n, i (i)}
          {#if i > 0}
            <circle
              class="handle"
              class:selected={i === last ? selection?.kind === "nozzle" && selection.id === scenario.nozzle.id : selection?.kind === "joint" && selectedJointIndex === i}
              class:active={dragging === i}
              class:constrained={dragging === i && constrained}
              cx={n.x}
              cy={n.y}
              r={22 * k}
              stroke-width={1.5 * k}
              role="slider"
              tabindex="0"
              aria-label={i === last ? "Pitón: tocar selecciona, arrastrar mueve" : `${jointName(scenario, i)}: tocar selecciona, arrastrar mueve`}
              data-tour={i === last ? "nozzle-handle" : "coupling"}
              aria-valuenow={n.elevationM}
              aria-valuetext={`${u.l(scenario.sections[i - 1].lengthM)} ${u.length} de largo, ${u.l(n.elevationM)} ${u.length} de altura`}
              onpointerdown={(e) => down(e, i)}
              onpointermove={move}
              onpointerup={up}
              onpointercancel={cancelPress}
              oncontextmenu={(e) => openMenu(e, nodeTarget(i))}
              onkeydown={(e) => keyMove(e, i)}
            />
            {#if dragging === i}
              <text class="drag-label" class:constrained x={n.x} y={n.y + 40 * k}>
                {i === last ? "" : `${u.l(scenario.sections[i - 1].lengthM)} ${u.length} · `}{floorName(n.elevationM)}{constrained ? " · Límite de manguera" : ""}
              </text>
              {#if i === last}<text class="drag-label secondary" x={n.x + 30 * k} y={n.y + 5 * k}>{u.l(scenario.sections[i - 1].lengthM)} {u.length}</text>{/if}
            {/if}
          {/if}
        {/each}

        <!-- Wyes (UX.md §2 "Branched lays"): the body at its coupling; a gate handle on every outlet
             (along the hose: open; across: shut); the drawn outlet continues as the line, the others
             are stubs whose label draws that line instead. Stubs are symbols, not to scale. -->
        {#each junctions as wye (wye.joint)}
          {@const jd = drawing.joints[wye.joint]}
          {#if jd}
            <g transform={`translate(${jd.x} ${jd.y}) scale(${k}) rotate(${jd.angle})`}>
              <WyeDrawing outlets={wye.outlets} flows={outletFlows} onGate={(path: string[]) => tap(() => onGate?.(path))()} />
            </g>
          {/if}
        {/each}

                <!-- The height axis (owner, 2026-10-16): pinned to the view's left edge, over the drawing (a halo keeps it legible on the truck), under the gauges, which float above it. -->
        {#each layout.floors as f (f.elevationM)}
          {#if f.above > 0 && f.above % labelEvery === 0 && !(f.y > truckY - 78 * k && f.y < layout.groundY && truckX * zoom - camX < 110)}<text class="floor-label axis" x={camX / zoom + 8 * k} y={f.y + 14 * k}>Piso {f.above + 1} · {u.l(f.elevationM)} {u.length}</text>{/if}
        {/each}
        <!-- Gauge tap targets stay under the nozzle, so its bale takes the tap; the dials are drawn after it (below). -->
        {#if showGauges}
          {#each layout.nodes as n, i (i)}
            {@const g = gaugeAt(i)}
            {#if n.pressurePsi !== null && Number.isFinite(n.pressurePsi)}
            <g class="gauge" transform={`translate(${g.x} ${g.y}) scale(${gaugeK})`}>
              <circle
                class="gauge-hit"
                r={Math.max(24, 22 / (gaugeK * zoom))}
                role="button"
                tabindex="0"
                aria-label={`Manómetro: ${u.p(n.pressurePsi, 0)} ${u.pressure}, ver lectura`}
                onclick={tap(() => (inspected = inspected === i ? null : i))}
                onkeydown={(e) => e.key === "Enter" && (inspected = i)}
              />
            </g>
            {/if}
          {/each}
        {/if}
        <!-- Where line ends coincide: "×n", a tap edits the next line's nozzle. -->
        {#each endGroups as group, gi (gi)}
          <g
            class="stack-badge"
            role="button"
            tabindex="0"
            aria-label={`${group.length} pitones aquí: elegir el siguiente`}
            transform={`translate(${group[0].x - 6 * k} ${group[0].y + 22 * k}) scale(${k})`}
            onclick={tap(() => nextNozzle(group))}
            onkeydown={(e) => e.key === "Enter" && nextNozzle(group)}
          >
            <rect x="-15" y="-11" width="30" height="22" rx="11" />
            <text y="4.5">×{group.length}</text>
          </g>
        {/each}
        <!-- The nozzle above its handle and the gauges: the highest event layer -->
        <g data-tour="nozzle" transform={`translate(${layout.nodes[last].x} ${layout.nodes[last].y}) rotate(${-(scenario.nozzle.aimDeg)}) scale(${nozzleK})`}>
          <NozzleDrawing
            measureSpan
            jet={jetOf(scenario, result)}
            view={jetView(layout.nodes[last].x, layout.nodes[last].y)}
            {waterPhase}
            small={nozzleSmall}
            nozzle={scenario.nozzle}
            flowGpm={result.flowGpm}
            x={0}
            y={0}
            selected={selection?.kind === "nozzle"}
            color={otherLines.length ? colorOf(editedKey) : null}
            onToggle={onToggleNozzle}
            onGrab={(e) => down(e, last, true)}
          />
        </g>
        {#if !otherLines.length || result.flowGpm <= 0 || !Number.isFinite(result.nodes[last]?.pressurePsi)}{@render flowTag(layout.nodes[last], result, scenario.nozzle)}{/if}
        {#snippet gaugeReading(g: {x: number; y: number}, psi: number | null, mark: number | undefined, name: string, key: string, flow: string)}
          {#if showGauges || flow}
            <g class="gauge" transform={`translate(${g.x} ${g.y}) scale(${gaugeK})`}>
              {#if showGauges}<Gauge {psi} {mark} />{/if}
              {#if name}<text class="gauge-tag" y={showGauges ? -32 : 12}><tspan class="gauge-dot" fill={colorOf(key)}>●</tspan> {name}</text>{/if}
              {#if flow}<text class="gauge-tag gauge-flow" y={showGauges ? 53 : 30}>{flow}</text>{/if}
            </g>
          {/if}
        {/snippet}
        <!-- Keep the branch name, pressure and flow together above the streams. -->
        {#each layout.nodes as n, i (i)}
          {#if n.pressurePsi !== null && Number.isFinite(n.pressurePsi)}
            {@render gaugeReading(gaugeAt(i), n.pressurePsi,
              i === last && scenario.nozzle.design !== "open-end" ? scenario.nozzle.ratedPressurePsi : undefined,
              i > firstWye ? editedName : "", editedKey,
              i === last && otherLines.length && result.flowGpm > 0 ? flowLabel(result, scenario.nozzle) : "")}
          {/if}
        {/each}
        {#each otherLines as o, li (o.key)}
          {#each otherGauges[li] as g, i (i)}
            {#if g}
              {@const end = i === o.layout.nodes.length - 1}
              {@render gaugeReading(g, o.result.nodes[i].pressurePsi,
                end && o.scenario.nozzle.design !== "open-end" ? o.scenario.nozzle.ratedPressurePsi : undefined,
                o.name, o.key, end && o.result.flowGpm > 0 ? flowLabel(o.result, o.scenario.nozzle) : "")}
            {/if}
          {/each}
        {/each}

        <!-- Remove the selection, where it is (Quitar's rules): the phone's ×, as it has no floating toolbar; not a placement prompt, so it doesn't pulse. -->
        {#if removable && phone}
          <g
            class="spot erase remove"
            class:blocked={removable.blocked !== null}
            transform={`translate(${removable.at.x} ${removable.at.y}) scale(${k})`}
            role="button"
            tabindex="0"
            aria-label={removable.blocked ? `${removable.label}: ${removable.blocked}` : `${removable.label} (Supr)`}
            onclick={(e) => (e.stopPropagation(), removeSelected(e))}
            onkeydown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), removeSelected())}
          >
            <title>{removable.blocked ?? `${removable.label} (Supr)`}</title>
            <circle class="spot-hit" r="20" />
            <circle class="spot-ring" r="11" />
            <path class="spot-mark" d="M -4 -4 L 4 4 M 4 -4 L -4 4" />
          </g>
        {/if}
        <!-- Where the picked piece can go (lib/pieces.ts), over everything. -->
        {#each spots as c (c.key)}
          {#if c.at.from}<line class="spot-leader" x1={c.at.from.x} y1={c.at.from.y} x2={c.at.x} y2={c.at.y} stroke-width={1.5 * k} />{/if}
          <g
            class="spot"
            class:erase={armed === "eraser"}
            class:blocked={c.blocked !== null}
            transform={`translate(${c.at.x} ${c.at.y}) scale(${k})`}
            role="button"
            tabindex="0"
            aria-label={c.blocked ? `${c.label}: ${c.blocked}` : c.label}
            onclick={(e) => (e.stopPropagation(), hitSpot(c))}
            onkeydown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), hitSpot(c))}
          >
            <title>{c.blocked ?? c.label}</title>
            <circle class="spot-hit" r="22" />
            {#if otherLines.length}<circle class="spot-line" r="17" style:stroke={colorOf(c.line)} />{/if}
            <circle class="spot-ring" r="13" />
            <path class="spot-mark" d={armed === "eraser" ? "M -5 -5 L 5 5 M 5 -5 L -5 5" : "M -6 0 L 6 0 M 0 -6 L 0 6"} />
          </g>
        {/each}
      </svg>
      {#if peek}
        <div class="peek-tag" style:left={`${peek.x + 14}px`} style:top={`${peek.y - 34}px`}><span class="line-dot" style:background={colorOf(peek.key)}></span>{nameOf(peek.key)} · clic para editarla</div>
      {/if}

      {#if selectedHose && dragging === null && !phone}
        {@const i = selectedHose.index}
        {@const s = scenario.sections[i]}
        {@const pos = overlayPos(selectedHose.labelX * zoom - camX, selectedHose.labelY * zoom - camY, hoseBarW, hoseBarH, "below")}
        <div
          class="hose-bar"
          style:left={`${pos.left}px`}
          style:top={`${pos.top}px`}
          style:max-width={`${pos.maxWidth}px`}
          bind:clientWidth={hoseBarW}
          bind:clientHeight={hoseBarH}
        >
          <button type="button" class="bar-close" aria-label="Quitar selección (Esc)" title="Quitar selección (Esc)" onclick={onDeselect}>×</button>
          <div class="chips" role="radiogroup" aria-label="Diámetro del tramo">
            {#each HOSE_SIZES as size (size.id)}
              <button type="button" role="radio" aria-checked={s.hoseSizeId === size.id} class:on={s.hoseSizeId === size.id} onclick={() => onHoseSize(i, size.id)}>{hoseSizeName(size)}</button>
            {/each}
          </div>
          <div class="chips">
            <button type="button" aria-label={`Acortar ${u.l(15)} ${u.length}`} onclick={() => onLength(i, s.lengthM - 15)}>−{u.l(15, 0)} {u.length}</button>
            <span class="len">{u.l(s.lengthM)} {u.length}</span>
            <button type="button" aria-label={`Alargar ${u.l(15)} ${u.length}`} onclick={() => onLength(i, s.lengthM + 15)}>+{u.l(15, 0)} {u.length}</button>
            <button type="button" class="lock" class:on={!s.lengthFree} aria-pressed={!s.lengthFree} onclick={() => onToggleLock(i)}>{s.lengthFree ? "🔓 Libre" : "🔒 Largo fijo"}</button>
          </div>
          <Actions target={{ kind: "section", id: s.id! }} {scenario} requiredPsi={result.requiredPumpPressurePsi} place="quick" {onAction} />
          {@render removeButton()}
        </div>
      {/if}

      {#if selectedJoint && dragging === null && selection?.kind === "joint" && !phone}
        {@const pos = overlayPos(selectedJoint.x * zoom - camX, selectedJoint.y * zoom - camY, jointBarW, jointBarH, "below")}
        <div
          class="hose-bar joint-bar"
          style:left={`${pos.left}px`}
          style:top={`${pos.top}px`}
          style:max-width={`${pos.maxWidth}px`}
          bind:clientWidth={jointBarW}
          bind:clientHeight={jointBarH}
        >
          <button type="button" class="bar-close" aria-label="Quitar selección (Esc)" title="Quitar selección (Esc)" onclick={onDeselect}>×</button>
          {#if selectedJointIndex !== null}
            <JointControls {scenario} flowGpm={jointFlowGpm(result, selectedJointIndex)} joint={selectedJointIndex} onToggle={(kind) => onToggleFitting(selectedJointIndex!, kind)} />
          {/if}
          <Actions target={selection} {scenario} requiredPsi={result.requiredPumpPressurePsi} place="quick" {onAction} />
          {@render removeButton()}
        </div>
      {/if}
      <!-- A wye's and the pump's controls are their panels'; on the canvas they only offer Quitar, like everything else. -->
      {#if ((selection?.kind === "joint" && selectedJointIndex !== null && junctionAtJoint(selectedJointIndex)) || selection?.kind === "pump") && removable && dragging === null && !phone}
        {@const at = selection?.kind === "joint" && selectedJointIndex !== null ? layout.nodes[selectedJointIndex] : selectionPoint(selection!)!}
        {@const pos = overlayPos(at.x * zoom - camX, (at.y + 30 * k) * zoom - camY, wyeBarW, wyeBarH, "below")}
        <div class="hose-bar" style:left={`${pos.left}px`} style:top={`${pos.top}px`} style:max-width={`${pos.maxWidth}px`} bind:clientWidth={wyeBarW} bind:clientHeight={wyeBarH}>
          <button type="button" class="bar-close" aria-label="Quitar selección (Esc)" title="Quitar selección (Esc)" onclick={onDeselect}>×</button>
          {@render removeButton()}
        </div>
      {/if}
      <!-- The nozzle's shortcuts on the canvas (owner, 2026-10-17), like the hose's: operating it, not configuring it. -->
      {#if selection?.kind === "nozzle" && dragging === null && !phone}
        {@const n = scenario.nozzle}
        {@const at = layout.nodes[last]}
        {@const pos = overlayPos(at.x * zoom - camX, (at.y + 18 * nozzleK + 20 * k) * zoom - camY, nozzleBarW, nozzleBarH, "below")}
        <div
          class="hose-bar"
          style:left={`${pos.left}px`}
          style:top={`${pos.top}px`}
          style:max-width={`${pos.maxWidth}px`}
          bind:clientWidth={nozzleBarW}
          bind:clientHeight={nozzleBarH}
        >
          <button type="button" class="bar-close" aria-label="Quitar selección (Esc)" title="Quitar selección (Esc)" onclick={onDeselect}>×</button>
          {#if n.design === "open-end"}
            <div class="chips"><span class="len">Sin pitón · {u.q(deliveredFlow(result), 0)} {u.flow}</span></div>
          {:else}
            <div class="chips" role="radiogroup" aria-label="Manija" data-tour="manija">
              <button type="button" role="radio" aria-checked={!n.open} class:on={!n.open} onclick={() => onEdit(edit.setNozzleOpen(scenario, false))}>Cerrado</button>
              <button type="button" role="radio" aria-checked={n.open} class:on={n.open} onclick={() => onEdit(edit.setNozzleOpen(scenario, true))}>Abierto</button>
            </div>
            {#if n.kind === "selectable"}
              <div class="chips" role="radiogroup" aria-label={`Caudal (anillo), ${u.flow}`}>
                {#each n.settingsGpm as q (q)}
                  <button type="button" role="radio" aria-checked={q === n.ratedFlowGpm} class:on={q === n.ratedFlowGpm} onclick={() => onEdit(edit.setNozzleSetting(scenario, q))}>{u.q(q, 0)}</button>
                {/each}
              </div>
            {/if}
            {#if n.design === "fog"}
              <div class="chips" role="radiogroup" aria-label="Patrón">
                {#each PATTERN_STOPS as stop (stop.value)}
                  {@const on = stop.value === 0 ? n.pattern === 0 : Math.abs(n.pattern - stop.value) < 0.13}
                  <button type="button" role="radio" aria-checked={on} class:on onclick={() => onEdit(edit.setNozzlePattern(scenario, stop.value))}>{stop.label}</button>
                {/each}
              </div>
            {/if}
          {/if}
          <Actions target={{ kind: "nozzle", id: scenario.nozzle.id ?? "" }} {scenario} requiredPsi={result.requiredPumpPressurePsi} place="quick" {onAction} />
          {@render removeButton()}
        </div>
      {/if}
      {#if inspected !== null && showGauges && inspected < layout.nodes.length}
        {@const i = inspected}
        {@const currentPressure = result.nodes[i].pressurePsi}
        {@const previousPressure = result.nodes[i - 1]?.pressurePsi}
        {@const g = gaugeAt(i)}
        {@const friction = result.terms.find((t) => t.lawId === "hose.friction" && t.sectionIndex === i - 1)}
        {@const pos = overlayPos(g.x * zoom - camX, (g.y - 30 * gaugeK) * zoom - camY, readingW, readingH, "above")}
        <div
          class="reading"
          role="status"
          style:left={`${pos.left}px`}
          style:top={`${pos.top}px`}
          style:max-width={`${pos.maxWidth}px`}
          bind:clientWidth={readingW}
          bind:clientHeight={readingH}
        >
          <button type="button" class="bar-close" aria-label="Cerrar lectura" onclick={() => (inspected = null)}>×</button>
          <span>Presión en {nodeName(i)}</span>
          <b>{u.p(currentPressure)} {u.pressure}</b>
          {#if i > 0 && previousPressure != null && currentPressure !== null}
            <span>{u.p(previousPressure - currentPressure)} {u.pressure} menos que en {nodeName(i - 1)}</span>
            {#if friction}<span>Fricción del tramo {i}: {u.p(friction.valuePsi, 1)} {u.pressure}; el resto, desnivel y accesorios</span>{/if}
          {/if}
          {#if i === last}<span>Nominal del pitón: {u.p(scenario.nozzle.ratedPressurePsi)} {u.pressure} (marca en el dial)</span>{/if}
        </div>
      {/if}
    </div>
  </div>
  </div>
  </div>
  {#if phone && tray}<PieceStrip {armed} onPick={pick} row />{/if}
  <!-- The picked piece, then the last message, stacked at the top of the drawing. -->
  <div class="notes">
    {#if armedPiece}
      <div class="armed" class:erase={armed === "eraser"} role="status">
        <span>{armed === "eraser" ? "Quitar: toca lo que quieras quitar" : `${armedPiece.name}: toca un punto marcado`}</span>
        <button type="button" onclick={() => (armed = null)}>{armed === "eraser" ? "Listo" : "Cancelar"}</button>
      </div>
    {/if}
    {#if toast}<div class="toast" role="status">{toast}</div>{/if}
  </div>
  <!-- Controls live below the drawing, never over it. -->
  <div class="toolbar" class:compact={compactToolbar} bind:clientHeight={toolbarHeight}>
  {#if missing.length > 0}
    <button type="button" class="missing-note" onclick={() => onSelect(missing[0].index === 0 ? { kind: "pump" } : { kind: "joint", id: scenario.sections[missing[0].index - 1]!.id! })}>
      ⚠ Falta adaptador en {missing.map((j) => (j.index === 0 ? "la salida" : j.index === last ? "el pitón" : `el acople ${j.index}`)).join(", ")}
    </button>
  {/if}
  {#if phone}<button type="button" class="pieces-toggle" class:on={tray || !!armed} aria-expanded={tray} onclick={() => (tray ? (tray = false) : armed ? (armed = null) : (tray = true))}>{tray ? "× Piezas" : armed ? "× Pieza" : "+ Piezas"}</button>{/if}
  <button type="button" class="reach-control" aria-label={reachText} title="Ver alcance y detalles del pitón" onclick={() => onShowReach ? onShowReach() : onSelect({ kind: "nozzle", id: scenario.nozzle.id ?? "" })}>{compactToolbar ? "Alcance" : `${reachText} ›`}</button>
  {#if !compactToolbar}{@render aimControl()}{/if}
  {#if !phone}<span class="badge">{Math.round(zoom * 100)} %{manualZoom === null ? (showAll ? " · todo" : " · auto") : ""}{trueScale ? "" : ` · grosor ×${EXAGGERATION}`}</span>{/if}
  {#if phone}
    <button type="button" class="view-toggle" aria-haspopup="dialog" onclick={() => viewDialog?.showModal()}>Vista</button>
    <button type="button" class="fit" onclick={showWhole}>Ver todo</button>
  {:else}
    <div class="zoom">{@render cameraButtons()}</div>
  {/if}
  </div>
</div>

{#if phone}
  <dialog class="view-dialog" class:landscape bind:this={viewDialog} aria-labelledby="view-title"
    onclick={event => { if (event.target === viewDialog) viewDialog?.close(); }}>
    <div class="view-content">
      <header><h2 id="view-title">Vista</h2><button type="button" aria-label="Cerrar vista" onclick={() => viewDialog?.close()}>×</button></header>
      {#if compactToolbar}{@render aimControl()}{/if}
      <div class="zoom">{@render cameraButtons()}</div>
    </div>
  </dialog>
{/if}

{#if menu}
  <ContextMenu target={menu.target} x={menu.x} y={menu.y} choices={menu.choices} {scenario} requiredPsi={result.requiredPumpPressurePsi} {onAction} onClose={() => (menu = null)} />
{/if}

<style>
  .canvas { position: relative; background: var(--surface); border-radius: var(--radius); overflow: hidden; }
  /* Background sky/ground continue behind the stage when the camera pans (§10.8). */
  .scroller {
    position: relative;
    width: 100%;
    overflow: hidden;
    transition: height 0.2s ease;
    touch-action: none;
    overscroll-behavior: contain;
    cursor: grab;
    background: linear-gradient(to bottom, var(--surface) 0, var(--surface) var(--ground-screen, 100%), var(--ground) var(--ground-screen, 100%), var(--ground) 100%);
  }
  .scroller.grabbing { cursor: grabbing; }
  .ground-back { position: absolute; left: 0; right: 0; top: var(--ground-screen, 0px); height: 1.5px; background: var(--ink); opacity: 0.35; pointer-events: none; }
  .canvas.phone { height: 100%; display: flex; flex-direction: column; }
  .body { display: flex; min-width: 0; }
  .drawing { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
  .body .scroller { flex: 1; min-width: 0; min-height: 0; }
  .distance-axis { height: 40px; flex: none; overflow: hidden; background: var(--surface); color: var(--muted); pointer-events: none; }
  .distance-axis span { display: block; height: 16px; padding: 0 8px; font-size: 11px; line-height: 16px; }
  .compact-axis { position: relative; height: 24px; }
  .compact-axis span { position: absolute; top: 0; left: 0; }
  .distance-axis svg { display: block; }
  .distance-axis line { stroke: var(--line); }
  .distance-axis text { fill: var(--ink); font-size: 11px; font-variant-numeric: tabular-nums; }
  .canvas.phone .body { flex: 1; min-height: 0; }
  .spot { cursor: pointer; outline: none; }
  .spot-hit { fill: transparent; }
  .spot-line { fill: none; stroke-width: 3; }
  .spot-ring { fill: var(--accent); stroke: var(--surface); stroke-width: 2.5; }
  .spot-mark { stroke: #fff; stroke-width: 2.6; stroke-linecap: round; fill: none; pointer-events: none; }
  .spot.erase .spot-ring { fill: var(--warn); }
  .spot.blocked .spot-ring { fill: var(--muted); opacity: 0.45; }
  .spot:not(.blocked):not(.remove) .spot-ring { animation: spot 1.4s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
  .spot:hover:not(.blocked) .spot-ring, .spot:focus-visible .spot-ring { stroke: var(--ink); }
  .spot-leader { stroke: var(--accent); stroke-dasharray: 3 3; pointer-events: none; }
  @keyframes spot { 50% { transform: scale(1.15); } }
  @media (prefers-reduced-motion: reduce) { .spot .spot-ring { animation: none; } }
  .armed { pointer-events: auto; display: flex; align-items: center; gap: 10px; padding: 4px 4px 4px 12px; border-radius: 10px; background: var(--accent); color: #fff; font-size: 13px; font-weight: 600; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2); }
  .armed.erase { background: var(--warn); }
  .armed button { min-height: 44px; padding: 0 12px; border: 0; border-radius: 8px; background: rgba(255, 255, 255, 0.2); color: #fff; font-weight: 700; cursor: pointer; white-space: nowrap; }
  .reach-control { min-height: 44px; padding: 6px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: var(--accent); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
  .canvas-aim { display: grid; align-content: center; min-height: 44px; width: 96px; flex: none; font-size: 12px; color: var(--ink); font-variant-numeric: tabular-nums; }
  .canvas-aim small { font-size: 10px; line-height: 1.1; color: var(--muted); }
  .canvas-aim input { width: 100%; margin: 0; accent-color: var(--accent); cursor: pointer; }
  .pieces-toggle { min-height: 44px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--accent); background: var(--surface); color: var(--accent); font-weight: 700; font-size: 14px; cursor: pointer; }
  .pieces-toggle.on { background: var(--accent-soft); }
  .canvas.phone .scroller { flex: 1; min-height: 0; transition: none; }
  .canvas.phone .toolbar { padding: 6px 8px; }
  .stage { position: relative; will-change: transform; }
  .stage.glide { transition: transform 0.25s ease; }
  svg { display: block; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .band { fill: var(--band); }
  .ground { fill: var(--ground); }
  .floor { stroke: var(--line); stroke-dasharray: 4 4; }
  .ground-line { stroke: var(--ink); }
  .floor-label, .tag { font-size: calc(11px * var(--k)); fill: var(--muted); pointer-events: none; }
  .axis { paint-order: stroke; stroke: var(--bg); stroke-width: calc(3px * var(--k)); stroke-linejoin: round; }
  .tag { text-anchor: middle; font-size: calc(12px * var(--k)); paint-order: stroke; stroke: var(--ground); stroke-width: calc(3px * var(--k)); stroke-linejoin: round; }
  .pump { cursor: pointer; outline: none; }
  .truck-hit { fill: transparent; }
  .pump:focus-visible .truck-hit, .pump:hover .truck-hit { stroke: var(--accent); stroke-width: 2; }
  .source-link { fill: none; stroke: var(--steel); pointer-events: none; }
  .source-link.active { stroke: var(--water); }
  .source-link.closed { stroke-dasharray: 3 3; }
  .coupling, .lane-coupling { fill: var(--equipment-metal); stroke: var(--equipment-edge); stroke-width: 1; }
  .gauge { pointer-events: none; }
  /* Painted fittings are real targets (the ≥44 px handle circle stays as padding & keyboard focus). */
  .fittings { pointer-events: visiblePainted; }
  .gauge-hit { fill: transparent; pointer-events: auto; cursor: pointer; outline: none; }
  .gauge-hit:focus-visible { stroke: var(--accent); stroke-width: 2; }
  .reading { position: absolute; z-index: 3; min-width: 200px; display: grid; gap: 2px; padding: 8px 34px 8px 10px; background: var(--surface); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.15); font-size: 13px; color: var(--muted); }
  .reading b { color: var(--ink); font-size: 15px; }
  .fittings title { pointer-events: auto; }
  .adapter { fill: var(--fitting); stroke: var(--fitting); stroke-width: 1; }
  .adapter.auto { fill: color-mix(in srgb, var(--fitting) 55%, transparent); stroke-dasharray: 2 2; }
  .valve path { fill: var(--fitting); }
  .valve line { stroke: var(--fitting); stroke-width: 2; }
  .missing circle { fill: var(--warn); }
  .hose.idle { opacity: 0.55; }
  .lane-coupling { pointer-events: none; }
  .peek-outline { fill: none; stroke: var(--accent); opacity: 0.55; pointer-events: none; }
  .gauge-dot { font-size: 13px; }
  .flow-tag { font-size: calc(12px * var(--k)); font-weight: 700; text-anchor: middle; fill: var(--water); paint-order: stroke; stroke: var(--bg); stroke-width: calc(3px * var(--k)); pointer-events: none; }
  .flow-tag.idle { fill: var(--muted); font-weight: 600; }
  .gauge-tag { font-size: 11px; font-weight: 700; text-anchor: middle; fill: var(--ink); paint-order: stroke; stroke: var(--bg); stroke-width: 3px; pointer-events: none; }
  .gauge-flow { fill: var(--water); font-size: 14px; }
  .stack-badge { cursor: pointer; outline: none; }
  .stack-badge rect { fill: var(--ink); }
  .stack-badge text { fill: var(--bg); font-size: 12px; font-weight: 700; text-anchor: middle; }
  .stack-badge:focus-visible rect { stroke: var(--accent); stroke-width: 3; }
  .peek-tag { position: absolute; z-index: 6; padding: 4px 8px; border-radius: 6px; background: var(--ink); color: var(--bg); font-size: 12px; font-weight: 600; white-space: nowrap; pointer-events: none; }
  .notes { position: absolute; z-index: 8; top: 10px; left: 12px; right: 12px; display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: none; }
  .toast { padding: 6px 12px; border-radius: 8px; background: var(--ink); color: var(--bg); font-size: 13px; pointer-events: none; }
  .missing text { fill: #fff; font-size: 14px; font-weight: 800; text-anchor: middle; }
  .hose { stroke: var(--hose); stroke-linecap: butt; fill: none; }
  .hose-outline { stroke: var(--equipment-edge); stroke-linecap: butt; fill: none; pointer-events: none; }
  .particles { fill: none; stroke: #fff; stroke-opacity: 0.95; stroke-linecap: round; pointer-events: none; }
  @media (prefers-reduced-motion: reduce) { .particles { display: none; } .stage.glide { transition: none; } }
  .hose-selected { fill: none; stroke: var(--accent); stroke-opacity: 0.35; stroke-linecap: round; pointer-events: none; }
  .hose-hover { fill: none; stroke: var(--accent); stroke-opacity: 0.22; pointer-events: none; }
  .hit { fill: none; stroke: transparent; cursor: pointer; outline: none; }
  .hit:focus-visible { stroke: var(--accent); stroke-opacity: 0.2; }
  /* Desktop hover (mouse only, never the only cue): the target lights up where it will take a click. A hose
     is a halo drawn by script (.hose-hover). */
  @media (hover: hover) {
    .handle:hover:not(.active):not(.constrained) { stroke: var(--accent); stroke-opacity: 0.8; }

    .gauge-hit:hover { stroke: var(--accent); stroke-width: 2; }
    .stack-badge:hover rect { stroke: var(--accent); stroke-width: 3; }
  }
  .handle { fill: transparent; stroke: var(--ink); stroke-opacity: 0.3; stroke-dasharray: 3 3; cursor: grab; touch-action: none; outline: none; }
  .handle.selected { stroke: var(--accent); stroke-opacity: 0.7; }
  .handle.active, .handle:focus-visible { stroke: var(--accent); stroke-opacity: 1; cursor: grabbing; }
  .handle.lane-handle { stroke: none; }
  .handle.constrained { stroke: var(--warn); stroke-opacity: 1; stroke-width: 3px; }
  .drag-label { font-size: calc(13px * var(--k)); font-weight: 700; text-anchor: middle; fill: var(--accent); pointer-events: none; }
  .drag-label.secondary { font-size: calc(11px * var(--k)); font-weight: 500; text-anchor: start; fill: var(--muted); }
  .drag-label.constrained { fill: var(--warn); }
  .hose-bar { position: absolute; display: grid; gap: 4px; justify-items: center; background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 6px; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.15); z-index: 2; }
  .chips { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; justify-content: center; }
  .chips button { min-height: 36px; min-width: 40px; padding: 0 8px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); font-weight: 600; font-size: 13px; cursor: pointer; }
  .chips button:disabled { opacity: 0.4; cursor: default; }
  .chips .on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .len { font-weight: 700; min-width: 3.5rem; text-align: center; }
  .toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 10px; border-top: 1px solid var(--line); }
  .badge { font-size: 12px; color: var(--muted); margin-left: auto; }
  .missing-note { min-height: 44px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); font-weight: 600; font-size: 13px; cursor: pointer; }
  .missing-note { border-color: var(--warn); color: var(--warn); }
  .joint-bar { justify-items: stretch; padding: 10px; }
  .hose-bar { padding-right: 34px; }
  .bar-close { position: absolute; top: 2px; right: 2px; width: 30px; height: 30px; border: 0; border-radius: 6px; background: transparent; font-size: 18px; color: var(--muted); cursor: pointer; }
  .bar-close:hover { background: var(--band); color: var(--ink); }
  .joint0 { cursor: pointer; }
  .lock.on { background: var(--surface); border-color: var(--accent); }
  .zoom { display: flex; gap: 4px; }
  .zoom button { min-width: 44px; height: 44px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; }
  .bar-remove { justify-self: center; min-height: 36px; padding: 0 12px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--warn) 40%, var(--line)); background: var(--surface); color: var(--warn); font-weight: 600; font-size: 13px; cursor: pointer; }
  .bar-remove:hover:not(.blocked) { background: color-mix(in srgb, var(--warn) 10%, var(--surface)); }
  .bar-remove.blocked { opacity: 0.5; }
  .zoom button:disabled { opacity: 0.4; cursor: default; }
  .camera-lock.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .canvas.phone .toolbar {
    display: grid; flex: none; grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-template-areas: "reach reach aim" "pieces view fit"; align-items: stretch; gap: 4px;
  }
  .canvas.phone .toolbar.compact {
    grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-areas: "pieces reach view fit"; padding: 4px;
  }
  .toolbar .pieces-toggle { grid-area: pieces; }
  .toolbar .reach-control { grid-area: reach; }
  .toolbar .canvas-aim { grid-area: aim; width: auto; }
  .toolbar .fit { grid-area: fit; }
  .toolbar .view-toggle { grid-area: view; }
  .toolbar .missing-note { grid-column: 1 / -1; }
  .toolbar.compact button { min-width: 0; padding: 2px; font-size: 13px; }
  .fit, .view-toggle, .view-content header button {
    min-height: 44px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); cursor: pointer;
  }
  .view-dialog {
    position: fixed; inset: auto 8px max(8px, env(safe-area-inset-bottom)); margin: 0 auto;
    width: min(340px, calc(100% - 16px)); max-height: calc(100dvh - 16px); overflow: auto;
    border: 1px solid var(--line); border-radius: var(--radius); padding: 0; background: var(--surface); color: var(--ink);
    box-shadow: 0 4px 18px rgb(0 0 0 / .2);
  }
  .view-dialog.landscape { margin-right: 0; }
  .view-dialog::backdrop { background: rgb(0 0 0 / .15); }
  .view-content { display: grid; gap: 8px; padding: 8px 12px 12px; }
  .view-content header { display: flex; align-items: center; justify-content: space-between; }
  .view-content h2 { margin: 0; font-size: 16px; }
  .view-content header button { width: 44px; font-size: 20px; }
  .view-content .zoom button { flex: 1; }
  .view-content .canvas-aim { width: 100%; }
</style>

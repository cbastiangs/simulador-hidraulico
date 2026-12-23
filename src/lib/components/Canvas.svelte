<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { tick, untrack } from "svelte";
  import { joints, resolvedNozzle, type LineData, type Scenario } from "$hydraulics/scenario.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { readingsById } from "$hydraulics/solve.ts";
  import type { LineView } from "../../model/line.ts";
  import {
    PX_PER_M,
    climbLeadM,
    fillViewport,
    layoutWorld,
    runsOf,
    snapHeightM,
    type Bounds,
    type WorldLayout,
  } from "$lib/geometry/world.ts";
  import { jointName, jointNameIn } from "$lib/names.ts";
  import { jointIndex, sectionIndex, type Selection } from "../../model/selection.ts";
  import { pathKey } from "../../model/document.ts";
  import type { Intent, JointTarget } from "../../model/commands/intents.ts";
  import type { Target } from "../../model/commands/actions.ts";
  import ContextMenu from "./ContextMenu.svelte";
  import NozzleDrawing from "./NozzleDrawing.svelte";
  import { lineColor } from "$lib/line-colors.ts";
  import WyeDrawing from "./WyeDrawing.svelte";
  import PieceStrip from "./PieceStrip.svelte";
  import XRayOverlay from "./XRayOverlay.svelte";
  import { hglProfile, type PinnedSnapshot } from "../../model/selectors/xray.ts";
  import { PIECES, isAdding, removalFor, spotsFor, type PieceId, type Spot } from "$lib/format/pieces.ts";
  import { nozzleExitVelocityMps } from "$hydraulics/velocity.ts";
  import { reachTableFor, streamReach } from "$hydraulics/reach.ts";
  import { createWaterMotion, type WaterMotion } from "$lib/water-motion.ts";
  import { isUnderRated, pumpLimitMessage, reachLabel } from "$lib/readings.ts";
  import { viewPrefs } from "../../state/prefs.svelte.ts";
  import { createCanvasGestures, TAP_PX } from "$lib/canvas/gestures.svelte.ts";
  import { createCanvasCamera } from "$lib/canvas/camera.svelte.ts";
  import CanvasHose from "$lib/canvas/CanvasHose.svelte";
  import Firefighter from "$lib/canvas/Firefighter.svelte";
  import Street from "$lib/canvas/Street.svelte";
  import StreetSign from "$lib/canvas/StreetSign.svelte";
  import StreetTruck from "$lib/canvas/StreetTruck.svelte";
  import type { Site } from "$lib/canvas/scenery.ts";
  import { placeSigns, signSize, type SignRow } from "$lib/canvas/signs.ts";
  import { HANDS, TRUCK_BACK_M, TRUCK_HEIGHT_M, TRUCK_LENGTH_M, TRUCK_OUTLET_X, outletHeightM } from "$lib/canvas/street-equipment.ts";
  import { placeReachLabels, type Box, type ReachStream } from "$lib/canvas/labels.ts";
  import {
    GALLONS_PER_PARTICLE,
    branchHoseLayout,
    buildDrawing,
    layBounds,
    layoutPressures,
    overlayPosition,
    ratedStream,
    rulerTicks,
    streamKey,
    type JointDrawing,
  } from "$lib/canvas/layout.ts";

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
    view,
    tree,
    result,
    readings,
    selection,
    floorM = 3,
    resetKey,
    onShowReach,
    onFocusMissing,
    onSelect,
    onIntent,
    fitSignal = 0,
    phone = false,
    landscape = false,
    shortPortrait = false,
    wide = false,
    visibleBottom = Infinity,
    headerHeightPx = 68,
    topInsetPx = 0,
    bottomInsetPx = 70,
    onTapEmpty,
    onDeselect,
    others = [],
    onPick,
    editedPath = [],
    editedName = "",
    linePaths = [],
    outletFlows = {},
    showGauges = true,
    trueScale = true,
    showXRay = false,
    pinnedA = null,
    onToggleXRay,
    onPinA,
    onToggleScale,
  }: {
    scenario: LineData;
    /** The edited line as a view of `tree` (model/line.ts). */
    view: LineView;
    /** The whole lay; a single line's tree is itself. */
    tree: Scenario;
    result: SeriesResult;
    /** The tree's reading by element id (`readingsById`): the canvas draws parts by their ids. */
    readings: ReturnType<typeof readingsById>;
    selection: Selection | null;
    floorM?: number;
    /** Changes when a new lay is loaded: auto-fit is restored. */
    resetKey: string;
    onShowReach?: () => void;
    onFocusMissing?: (jointIndex: number) => void;
    /** Select; `open` false when a drag selects, so the phone's sheet stays shut over the canvas. */
    onSelect: (s: Selection, open?: boolean) => void;
    /** Run one typed edit; the canvas never builds a whole scenario or calls an edit helper. */
    onIntent: (intent: Intent) => void;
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
    /** Measured top app header height so desktop canvas never slips beneath the bottom dock. */
    headerHeightPx?: number;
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
     * as its own line data and reading; drawn from `from`, the joint of
     * the wye it leaves the edited line at, in its own lane below.
     */
    others?: { path: string[]; name: string; view: LineView; result: SeriesResult; from: number; shut: boolean }[];
    /** A tap on another line: edit that line, with this selected (its own coordinates). */
    /** Edit another line of a branched lay; `open` false when a drag picks it, as for `onSelect`. */
    onPick?: (path: string[], selection: Selection, open?: boolean) => void;
    /** The edited line's path and name, and every line's path in outlet order. */
    editedPath?: string[];
    editedName?: string;
    linePaths?: string[][];
    /** Each wye outlet's flow, by path joined with "/": an open empty outlet's spill. */
    outletFlows?: Record<string, number | null>;
    /** Ajustes › Vista (UX.md §10.1): changes no number; the page remembers them per browser. */
    showGauges?: boolean;
    trueScale?: boolean;
    showXRay?: boolean;
    pinnedA?: PinnedSnapshot | null;
    onToggleXRay?: () => void;
    onPinA?: () => void;
    onToggleScale?: () => void;
  } = $props();

  let viewWidth = $state(0);
  let viewHeight = $state(0);
  // The road under the lay holds the ruler and the hose captions; a shallow drawing keeps its room for the signs.
  const groundInset = $derived(phone ? Math.min(58, Math.max(30, viewHeight - 136)) : 84);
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

  /** Ease-of-navigation scaling: opt-in enlargement of truck, nozzle and hose thickness (~7×). Default is true 1:1 physical metres. */
  const navScale = $derived(!trueScale);
  const EXAGGERATION = Math.round(2.5 / (0.0254 * PX_PER_M));
  /** Hoses are drawn thicker than life, at a steady size on screen, so they read from the truck to the nozzle; 2½″ stays wider than 1½″ (UX.md §5). */
  const hoseWidth = (thicknessPx: number, diameterIn: number) => {
    const drawn = Math.max(diameterIn * 0.0254 * PX_PER_M, (phone ? 4.6 : 5.2) * (1 + (diameterIn - 1.5) * 0.45) * k);
    return trueScale ? drawn : Math.max(drawn, thicknessPx);
  };

  /** The thin pale outline around every hose (screen px). */
  const HOSE_BORDER = 1.7;

  /** The street by day or by night: the theme, or the device when it is `Auto`. */
  let deviceNight = $state(false);
  $effect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => (deviceNight = mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  });
  const night = $derived(viewPrefs.theme === "auto" ? deviceNight : viewPrefs.theme === "dark");

  /** Optional labelled vertical scale exaggeration (1 = 1:1 true scale; 2 = 2× vertical for multi-floor clarity). */
  let vScale = $state<1 | 2>(1);

  // A gauge tapped for its reading (Inspect, UX.md §10.1): read-only.
  let inspected = $state<number | null>(null);
  $effect(() => {
    void selection;
    inspected = null;
  });

  const layBox = $derived(layBounds(scenario, others.map((o) => o.view.line), floorM));
  const hoseBounds = $derived(layBox.hoseBounds);
  const fitted = $derived(layBox.fitted);
  /** The opening view (UX.md §6): the truck and every nozzle, and on a computer where the water lands. */
  const startBounds = $derived({
    ...fitted,
    maxX: phone ? Math.max(20, ...[scenario, ...others.map((o) => o.view.line)].map((line) => runsOf(line.sections).reduce((a, b) => a + b, 0) + (others.length ? 11 : 7))) : fitted.maxX,
  });
  let toolbarHeight = $state(82);

  // The canvas takes the height the window has (UX.md §2). Open space above
  // the lay is available for raising a hose. On desktop, reserve the measured header,
  // toolbar, gaps, and pressure dock so wrapping controls never slip beneath the dock.
  const canvasHeight = $derived(
    phone ? viewHeight : Math.max(196, wide ? windowHeight - headerHeightPx - toolbarHeight - 28 - Math.max(70, bottomInsetPx) - topInsetPx : windowHeight * 0.5),
  );
  // Display-only ruler: the geometry remains in metres, including in feet mode.
  const horizontalTicks = $derived.by(() =>
    rulerTicks({
      layout,
      camX,
      viewWidth,
      zoom,
      toDisplay: (meters) => u.to(meters, "m"),
      fromDisplay: (value) => u.from(value, "m"),
    }),
  );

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
  /** The paths the dragged coupling's hoses had when it was picked up: a dashed line. */
  let before = $state.raw<string[]>([]);

  const camera = createCanvasCamera({
    world: () => ({ width: layout.widthPx, height: layout.heightPx }),
    viewport: () => ({ width: viewWidth, height: viewHeight }),
    cover: () => coverPx,
    fitBounds: () => fitted,
    startBounds: () => startBounds,
    // Fit inside the usable height: the bottom inset keeps the ground caption clear.
    fitViewport: () => ({ width: viewWidth, height: Math.max(80, canvasHeight - groundInset) }),
    filled: () => filled,
    frozenZoom: () => frozen?.zoom ?? null,
    vScale: () => vScale,
    reducedMotion: () => reducedMotion,
    viewRect: () => scroller!.getBoundingClientRect(),
    resetKey: () => resetKey,
    fitSignal: () => fitSignal,
    isBusy: () => !!press || dragging !== null,
  });
  const { moveCamera, setManualZoom, showWhole, anchorAt, zoomAround, centreOn } = camera;
  const camX = $derived(camera.x);
  const camY = $derived(camera.y);
  const zoom = $derived(camera.zoom);

  const bounds = $derived(frozen?.bounds ?? fitted);
  /** Multiply screen-size things by k so they stay the same size at any zoom. */
  const k = $derived(1 / zoom);
  /**
   * Everything is at true 1:1 scale in world metres by default: the truck, the
   * crew and the nozzle in their hands (0.25 × ~36 drawing units ≈ 0.64 m).
   * `navScale` enlarges them towards screen size, for scanning long lays.
   */
  const NOZZLE_WORLD_SCALE = 0.25;
  /** World px per metre of truck, and of firefighter. */
  const truckM = $derived(trueScale ? PX_PER_M : Math.max(PX_PER_M, 19 * k * Math.min(1, Math.max(0.64, zoom / 0.55))));
  const nozzleK = $derived(trueScale ? NOZZLE_WORLD_SCALE : Math.max(NOZZLE_WORLD_SCALE, k * Math.min(1, Math.max(0.3, zoom / 1.2))));
  const crewM = $derived((nozzleK / NOZZLE_WORLD_SCALE) * PX_PER_M);
  /** Wyes draw at the nozzles' scale, but never under 40 % of their screen size. */
  const wyeK = $derived(Math.max(nozzleK, 0.4 * k));
  /** Under this a wye is a stop like any coupling: its gates are too small to tap. */
  const wyeSmall = $derived(wyeK * zoom < 0.7);
  /** Under 70 % of full size the bale's target is under 31 px: too small for a finger (UX.md §8.1). */
  const nozzleSmall = $derived(nozzleK * zoom < 0.7);
  /** The hoses lie on the street and the floors, not half sunk in them: everything they rest on is drawn this much lower. */
  const seat = $derived(4 * k);

  // The fill reserves the bottom inset for the ground caption (§10.8); during a
  // press the frozen fill is used so the mapping cannot shift under the pointer.
  // Half a view of building past the nozzle, so centring on it (the start
  // view no longer fits a long lay) never shows the world's edge.
  const filled = $derived.by(() => {
    if (frozen) return frozen.filled;
    // Reserve space for the apparatus without shifting hose coordinates.
    const truckMarginM = ((TRUCK_BACK_M + TRUCK_LENGTH_M + 0.4) * truckM) / PX_PER_M;
    const sourceBounds = { ...bounds, minX: Math.min(bounds.minX, -truckMarginM) };
    const f = fillViewport(sourceBounds, viewWidth, viewHeight, zoom, groundInset, vScale);
    return { ...f, maxX: Math.max(f.maxX, bounds.maxX + viewWidth / (2 * PX_PER_M * zoom)) };
  });
  const layout = $derived(
    layoutWorld(
      scenario.sections,
      layoutPressures(scenario, result, readings.hoses),
      filled,
      floorM,
      filled.maxY,
      vScale,
    ),
  );
  const last = $derived(layout.nodes.length - 1);
  const authoredId = (i: number) => scenario.sections[i]?.id ?? "";
  const intentSection = (i: number) => scenario.sections[i]?.id;
  const intentJoint = (joint: number): JointTarget => joint === 0
    ? { kind: "pump" }
    : { kind: "section", id: scenario.sections[joint - 1].id! };
  const selectedSectionIndex = $derived(selection?.kind === "section" ? sectionIndex(scenario, selection.id) : -1);
  const selectedJointIndex = $derived(selection?.kind === "joint" ? jointIndex(scenario, selection.id) : null);
  const isSection = (i: number) => selection?.kind === "section" && selection.id === authoredId(i);
  const outletIn = $derived(scenario.source.outletSizeIn);
  // A wye on a branched lay's drawn path (UX.md §2) is drawn by itself, not as an adapter.
  const pumpJunction = $derived(view.junctions.find((j) => j.pump));
  const truckPorts = $derived(pumpJunction?.outlets ?? [{ name: 'Salida', open: true, active: true, empty: false }]);
  const streetY = $derived(layout.groundY + seat);
  const truckHeight = $derived(TRUCK_HEIGHT_M * truckM);
  /** The truck's rear, world px. */
  const truckX = $derived(layout.nodes[0].x - TRUCK_BACK_M * truckM);
  const portAt = (i: number) => ({ x: truckX + TRUCK_OUTLET_X * truckM, y: streetY - outletHeightM(i, truckPorts.length) * truckM });
  const junctions = $derived(view.junctions.filter((j) => !j.pump));
  const junctionAtJoint = (i: number) => view.junctions.find((j) => !j.pump && j.joint === i);
  // The other lines of a branched lay, each laid out like the edited one: the
  // shared feed lands on the same pixels and every line sits at its true
  // height, so lines on one floor overlap like hoses lying together (owner,
  // 2026-10-17). What hides behind is reached by hover (desktop), a second
  // tap on the same spot, the long-press list, or the "×2" badge.
  const otherLines = $derived(
    others.map((o) => ({ ...o, key: pathKey(o.path), layout: layoutWorld(o.view.line.sections, layoutPressures(o.view.line, o.result, readings.hoses), filled, floorM, filled.maxY, vScale) })),
  );
  /**
   * The buildings the lay climbs (canvas/scenery.ts): one under each stretch of
   * raised couplings, from where its hose climbs to past its last coupling, up
   * to the highest one. Lines that share a building share its drawing.
   */
  const sites = $derived.by((): Site[] => {
    const found: Site[] = [];
    for (const { nodes } of [layout, ...otherLines.map((o) => o.layout)]) {
      const raised = (i: number) => i < nodes.length && nodes[i].elevationM > 0.5;
      for (let i = 1; i < nodes.length; i++) {
        if (!raised(i)) continue;
        const start = i;
        while (raised(i + 1)) i++;
        const wall = (low: number, high: number) => {
          const run = Math.abs(nodes[high].distanceM - nodes[low].distanceM);
          return run < 4 ? run - 0.3 : climbLeadM(run, (nodes[high].elevationM - nodes[low].elevationM) * vScale);
        };
        const fromM = Math.max(0.5, nodes[start].distanceM - wall(start - 1, start));
        const past = i + 1 < nodes.length ? wall(i + 1, i) : 1.4;
        const top = Math.max(...nodes.slice(start, i + 1).map((n) => n.elevationM));
        found.push({ fromM, toM: Math.max(fromM + 5, nodes[i].distanceM + past), floor: Math.ceil(top / floorM - 0.01) + 1 });
      }
    }
    const out: Site[] = [];
    for (const s of found.sort((a, b) => a.fromM - b.fromM)) {
      const before = out.at(-1);
      if (before && s.fromM < before.toM + 1) Object.assign(before, { toM: Math.max(before.toM, s.toM), floor: Math.max(before.floor, s.floor) });
      else out.push({ ...s });
    }
    return out;
  });
  /**
   * Where a coupling's mark stands: on it, except the nozzle's, which sits a
   * little back along its hose so that it never covers the firefighter.
   */
  function marksOf(lay: WorldLayout) {
    return lay.nodes.map((n, i) => {
      const points = i === lay.nodes.length - 1 ? lay.hoses[i - 1]?.geom.points : undefined;
      if (!points) return { x: n.x, y: n.y };
      let left = (phone ? 19 : 27) * k;
      for (let q = points.length - 1; q > points.length / 2; q--) {
        const step = Math.hypot(points[q].x - points[q - 1].x, points[q].y - points[q - 1].y);
        if (step >= left) return { x: points[q].x + ((points[q - 1].x - points[q].x) * left) / step, y: points[q].y + ((points[q - 1].y - points[q].y) * left) / step };
        left -= step;
      }
      return points[Math.floor(points.length / 2)];
    });
  }
  const marks = $derived(marksOf(layout));
  /** The nozzle's inlet, in the firefighter's hands. */
  const handsAt = (n: { x: number; y: number }) => ({ x: n.x + HANDS.x * crewM, y: n.y + seat - HANDS.y * crewM });
  /** The last of the hose, from the floor up to those hands. */
  function handsPath(n: { x: number; y: number }) {
    const to = handsAt(n);
    return `M ${n.x} ${n.y} C ${n.x + 0.3 * crewM} ${n.y} ${n.x - 0.05 * crewM} ${to.y + 0.1 * crewM} ${to.x} ${to.y}`;
  }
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
    const line = next === editedKey ? scenario : otherLines.find((o) => o.key === next)?.view.line;
    const id = line?.sections[stack.find((l) => l.key === next)!.index]?.id;
    onPick?.(pathOf(next), id === undefined ? { kind: "pump" } : { kind: "section", id });
    say(`${nameOf(next)} · toca de nuevo para la siguiente`);
  }

  /** Drawn as a plain stop: too small to work its gates, unless one of them is spilling. */
  const wyeShut = (i: number) => wyeSmall && !junctionAtJoint(i)?.outlets.some((o) => o.empty && o.open);
  /** Beside the nozzle's building, how many floors up it is (a computer only: a phone has the panel). */
  const floorBar = $derived.by(() => {
    const n = layout.nodes[last];
    const text = floorTag(n?.elevationM ?? 0);
    if (phone || dragging !== null || !text || n.elevationM < 0.5) return null;
    const site = sites.find((one) => n.distanceM >= one.fromM && n.distanceM <= one.toM);
    const x = layout.xAt(Math.max(n.distanceM + 2.4, (site?.toM ?? 0) + 1.8));
    const levels = Array.from({ length: Math.floor(n.elevationM / floorM + 0.01) }, (_, i) => layout.yAt((i + 1) * floorM) + seat);
    const y = n.y + seat;
    const place = (label: string, at: number) => ({ text: label, x: x + (16 + label.length * 4.15 + 9) * k, y: at + 17 * k });
    const half = Math.floor(levels.length / 2);
    return {
      d: `M ${x} ${streetY - 2 * k} V ${y} M ${x - 5 * k} ${y} h ${10 * k}${levels.map((l) => `M ${x - 5 * k} ${l} h ${10 * k}`).join("")}`,
      tags: [place(text, y), ...(levels.length > 5 ? [place(`Piso ${half + 1}`, layout.yAt(half * floorM) + seat)] : [])],
    };
  });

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
    const line = next === editedKey ? scenario : otherLines.find((o) => o.key === next)?.view.line;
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
        const line = l.key === editedKey ? scenario : otherLines.find((o) => o.key === l.key)?.view.line;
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

  function targetAt(line: LineData, node: number): Selection {
    if (node <= 0) return { kind: "pump" };
    if (node >= line.sections.length) return line.nozzle.id === undefined ? { kind: "pump" } : { kind: "nozzle", id: line.nozzle.id };
    const id = line.sections[node - 1].id;
    return id === undefined ? { kind: "pump" } : { kind: "joint", id };
  }
  const nodeTarget = (node: number): Selection => targetAt(scenario, node);

  // Pan and zoom (UX.md §8.1). Pointers are followed on the window, not
  // captured, so a tap still reaches the hose or engine under it.
  /** Nothing to select under the press: the sky, the ground, a floor. */
  const isEmpty = (el: Element) => {
    const hit = el.closest("[role], button, .hose-bar");
    return !hit || hit === svg || hit === scroller;
  };

  const gestures = createCanvasGestures({
    camera: () => ({ x: camX, y: camY }),
    moveCamera,
    unlockCamera: () => (camera.locked = false),
    zoom: () => zoom,
    anchorAt,
    zoomAround,
    viewport: () => scroller?.getBoundingClientRect() ?? null,
    isHandle: (el) => !!el.closest(".handle"),
    isBusy: () => !!press || dragging !== null,
    cancelHold,
    isHeld: () => held,
    isEmpty,
    isArmed: () => !!armed,
    clearArmed: () => (armed = null),
    onTapEmpty: () => onTapEmpty?.(),
    onDoubleEmptyTap: showWhole,
  });

  // The wheel listener is bound here; its zoom/pan policy lives in the gesture state machine.
  $effect(() => {
    if (!scroller) return;
    const wheel = (event: WheelEvent) => gestures.wheel(event);
    scroller.addEventListener("wheel", wheel, { passive: false });
    return () => scroller?.removeEventListener("wheel", wheel);
  });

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
      const n = marks[i];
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
    camera.freeze(stage);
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
    camera.freeze(stage);
    const nodes = o.layout.nodes;
    const target: Selection = targetAt(o.view.line, node);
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
      // The view is frozen for the whole press, so the old hose can be drawn where it lay.
      before = drawing.hoses.filter((h) => h.index === press!.node - 1 || h.index === press!.node).map((h) => h.d);
      const id = dragging === last ? scenario.nozzle.id : scenario.sections[dragging - 1]?.id;
      if (id !== undefined) onSelect(dragging === last ? { kind: "nozzle", id } : { kind: "section", id }, false);
    }
    const i = dragging - 1;
    // Pointer deltas over the pressed zoom: the mapping never moves mid-drag.
    const run = Math.max(0, Math.round((press.runM + dx / (press.zoom * PX_PER_M)) * 2) / 2);
    // The upper reach is the visible canvas (many floors above), not the fitted bounds.
    const height = snapHeightM(
      Math.max(press.bounds.minY, Math.min(press.filled.maxY, press.elevationM - dy / (press.zoom * PX_PER_M * vScale))),
      floorM,
    );
    // A locked hose can't reach past its own length from its upstream coupling.
    const section = scenario.sections[i];
    constrained = !section.lengthFree && Math.hypot(run, height - press.upElevationM) > section.lengthM + 0.05;
    const node = layout.nodes[dragging];
    if (run !== Math.round((node.distanceM - layout.nodes[i].distanceM) * 2) / 2 || height !== node.elevationM) {
      onIntent({ kind: "move-coupling", line: view.path, sectionId: intentSection(i)!, runM: run, elevationM: height });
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
      onIntent({ kind: "move-coupling", line: view.path, sectionId: intentSection(i)!, runM: step[0], elevationM: step[1] });
    } else if (event.key === "Enter") {
      onSelect(nodeTarget(node));
    }
  }

  /** A number without a pointless ",0": 9 m, 4.5 m. */
  const plain = (m: number) => u.l(m).replace(/\.0+$/, "");
  /** "Piso 4", or the floor below it when it stands between two; null under the street. */
  const floorTag = (m: number) => {
    const n = Math.round((m / floorM) * 1000) / 1000;
    return n < 0 ? null : Number.isInteger(n) ? `Piso ${n + 1}` : `Sobre piso ${Math.floor(n) + 1}`;
  };
  const heightText = (m: number) => {
    const tag = floorTag(m);
    return tag === null ? `A ${plain(m)} ${u.length}` : m === 0 ? tag : `${tag}, a ${plain(m)} ${u.length}`;
  };
  const sizeLabel = (d: number) => `${d.toString().replace(".5", "½").replace(".75", "¾")}″`;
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
  /** The water path's stroke and its place in the shared clock, or none when it has no flow. */
  function hoseParticles(width: number, gapPx: number, seconds: number, offsetPx: number, stream: string) {
    if (gapPx <= 0) return null;
    const st = streak(width, gapPx, offsetPx);
    const motion: WaterMotion = { scope: resetKey, stream, gapPx, seconds, offsetPx: st.offsetPx, reduced: reducedMotion };
    return { width: st.width, dasharray: st.dasharray, motion };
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
  /** The nozzle's reading in the solved tree, by the line's nozzle id. */
  const nozzleReading = (line: LineView) => readings.nozzles.get(line.nozzleId);
  /** The nozzle's flow by id; the path reading only stands in when the tree has no entry. */
  const nozzleFlowGpm = (line: LineView, r: SeriesResult) => nozzleReading(line)?.flowGpm ?? r.flowGpm;
  /** The aim as drawn: V×2 stretches heights, and the water still has to leave along the barrel. */
  const tiltOf = (aimDeg: number) => (Math.atan2(vScale * Math.sin((aimDeg * Math.PI) / 180), Math.cos((aimDeg * Math.PI) / 180)) * 180) / Math.PI;
  function jetOf(line: LineView, r: Pick<SeriesResult, "flowGpm" | "nozzlePressurePsi">) {
    const nozzle = nozzleReading(line);
    const flowGpm = nozzle ? nozzle.flowGpm : r.flowGpm;
    const psi = (nozzle ? nozzle.pressurePsi : r.nozzlePressurePsi) ?? 0;
    const reach = streamReach(line.line.nozzle, flowGpm, psi);
    const unitsPerM = PX_PER_M / nozzleK;
    const seconds = flowGpm > 0 ? (60 * GALLONS_PER_DROP) / flowGpm : 0;
    const drops: WaterMotion = {
      scope: resetKey,
      stream: `${streamKey(line, line.line.sections.length)}|jet`,
      gapPx: nozzleExitVelocityMps(psi) * seconds * unitsPerM,
      seconds,
      offsetPx: 0,
      reduced: reducedMotion,
    };
    const { aimDeg } = line.line.nozzle;
    const heightM = line.line.sections.at(-1)?.endElevationM ?? 0;
    return {
      ...reach,
      unitsPerM,
      screen: k / nozzleK,
      drops,
      vScale,
      tiltDeg: tiltOf(aimDeg),
      // Under the street there is no ground to fall to.
      groundUnits: heightM < 0 ? null : (heightM * PX_PER_M * vScale + HANDS.y * crewM) / nozzleK,
    };
  }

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

  /** Reveal the equipment and its gauge with the smallest camera movement. */
  function frameSelection(sel: Selection, cover: number) {
    const p = selectionPoint(sel);
    if (!p) return;
    const index = sel.kind === "nozzle" ? last : sel.kind === "pump" ? 0 : sel.kind === "section" ? sectionIndex(scenario, sel.id) + 1 : jointIndex(scenario, sel.id) ?? 0;
    const g = showGauges ? gaugeAt(index) : null;
    const left = Math.min(p.x * zoom - 36, g ? g.x * zoom - 56 : Infinity);
    const right = Math.max(p.x * zoom + 60, g ? g.x * zoom + 56 : -Infinity);
    const top = Math.min(p.y * zoom - 28, g ? g.y * zoom - 34 : Infinity);
    const bottom = Math.max(p.y * zoom + 38, g ? g.y * zoom + 34 : -Infinity);
    const visible = Math.max(80, viewHeight - cover);
    const reveal = (start: number, end: number, camera: number, size: number) =>
      end - start > size - 16 ? start - 8 : Math.max(end - size + 8, Math.min(camera, start - 8));
    moveCamera(reveal(left, right, camX, viewWidth), reveal(top, bottom, camY, visible), true);
  }

  // Locked: the camera stays on the selection, or on the truck when nothing is
  // selected. Suppressed for the whole press/drag (§10.8).
  $effect(() => {
    if (!camera.locked || press || dragging !== null) return;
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
    if (!sel || !scroller || camera.locked || press || dragging !== null) return;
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
      if (delta !== 0 && !selection && !camera.locked) moveCamera(camX, camY + delta, true);
    });
  });

  /** "Enfocar", acercar a la selección: about 1.5 times closer than the fit, at least 100 %, centred on it. */
  async function zoomToSelection() {
    if (!selection) return;
    setManualZoom(Math.max(1, camera.fitZoom * 1.5, zoom));
    await tick();
    const p = selectionPoint(selection);
    if (p) centreOn(p, coverPx, true);
  }

  /** What each sign says (UX.md §6, "States"): the pressure, and one line when its part needs a word. */
  type Sign = { line: string; index: number; mark: { x: number; y: number }; value: string; rows: SignRow[]; warn: boolean; on: boolean; end: boolean; label: string };
  const SIGN_SIZE = $derived(phone ? 21 : 26);
  /** Post between a sign and its hose. */
  const SIGN_RISE = $derived(phone ? 25 : 46);
  const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

  function signsOf(line: LineView, r: SeriesResult, lay: WorldLayout, at: { x: number; y: number }[], key: string, name: string, from: number): Sign[] {
    const edited = key === editedKey;
    const end = lay.nodes.length - 1;
    return lay.nodes.flatMap((n, i) => {
      if (i < from) return [];
      const psi = n.pressurePsi !== null && Number.isFinite(n.pressurePsi) ? n.pressurePsi : null;
      const rows: SignRow[] = [];
      let warn = false;
      const wrong = (text: string) => {
        rows.push({ text });
        warn = true;
      };
      if (i === end) {
        const nozzle = line.line.nozzle;
        const flowGpm = nozzleFlowGpm(line, r);
        const flows = flowGpm > 0 && psi !== null;
        // On a branched lay the sign also says which line it is and what it gives.
        if (otherLines.length) rows.push({ dot: colorOf(key), text: flows ? `${name} · ${u.q(flowGpm, 0)} ${u.flow}` : name });
        if (!flows) {
          const text = capital(flowLabel(r, nozzle));
          if (r.state === "isolated" || r.state === "nozzle-closed" || r.pump?.status === "stopped") rows.push({ text });
          else wrong(text);
        } else if (isUnderRated(nozzle, r.state, psi))
          wrong(`Da ${u.q(flowGpm, 0)} ${u.flow}, no ${u.q(resolvedNozzle(line.line.sections, nozzle).ratedFlowGpm, 0)}`);
      }
      if (i === 0 && r.pump?.pressurePsi === null) wrong(pumpLimitMessage(r.pump, u, true));
      if (psi !== null && psi < 0) wrong("Presión negativa");
      if (edited && missing.some((j) => j.index === i)) wrong("Falta adaptador");
      const on = edited && (i === 0 ? selection?.kind === "pump" : i === end ? selection?.kind === "nozzle" : selection?.kind === "joint" && selectedJointIndex === i);
      return [{ line: key, index: i, mark: at[i], value: psi === null ? "—" : u.p(psi, 0), rows, warn, on, end: i === end, label: edited && i < end ? nodeName(i) : name }];
    });
  }
  const signs = $derived([
    ...signsOf(view, result, layout, marks, editedKey, editedName, 0),
    ...otherLines.flatMap((o) => signsOf(o.view, o.result, o.layout, marksOf(o.layout), o.key, o.name, o.from + 1)),
  ]);
  const signBoxes = $derived(signs.map((s) => signSize(s.value, u.pressure, SIGN_SIZE, s.rows, s.warn)));
  const allEnds = $derived([layout.nodes[last], ...otherLines.map((o) => o.layout.nodes.at(-1)!)]);
  /** The plates' centres, world px. Measured in screen px, so they only move with the zoom and the lay. */
  const signSpots = $derived(
    placeSigns(
      signs.map((s, i) => ({ x: s.mark.x * zoom, y: s.mark.y * zoom, ...signBoxes[i], first: s.end })),
      SIGN_RISE,
      [
        { x1: (truckX - TRUCK_LENGTH_M * truckM) * zoom, x2: truckX * zoom, y1: (streetY - truckHeight) * zoom, y2: streetY * zoom },
        ...allEnds.map((n) => ({ x1: (n.x - 0.5 * crewM) * zoom, x2: (n.x + 1.4 * crewM) * zoom, y1: (n.y - 2.1 * crewM) * zoom, y2: n.y * zoom })),
      ],
      [layout, ...otherLines.map((o) => o.layout)].flatMap((l) => l.hoses.flatMap((h) => h.geom.points.map((q) => ({ x: q.x * zoom, y: q.y * zoom })))),
      6,
      layout.xAt(filled.maxX) * zoom - 6,
    ).map((at, i) => {
      // At the edge of the view a plate slides along its post to stay whole, while its coupling is in view.
      const mark = signs[i].mark.x * zoom;
      const half = signBoxes[i].w / 2;
      const inView = mark > camX && mark < camX + viewWidth;
      const slid = inView ? Math.max(mark - half + 8, Math.min(mark + half - 8, Math.max(camX + half + 4, Math.min(camX + viewWidth - half - 4, at.x)))) : at.x;
      return { x: slid / zoom, y: at.y / zoom };
    }),
  );
  const gauges = $derived(signSpots.slice(0, layout.nodes.length));
  const gaugeAt = (i: number) => gauges[i];
  /**
   * Where the X-Ray band note pins: the top-centre of the visible canvas,
   * stepping left / right / down a row around the lifted gauges' name tags and
   * the floor badges. When a whole-lay view lifts gauge rows into the whole
   * top band, the note drops below the drawing instead — the ground band the
   * gauges never enter — beside (never over) the ground-lane captions.
   * Screen-space freedom test against the same boxes overlays avoid.
   */
  const xrayPin = $derived.by(() => {
    const wS = 228;
    const hS = 24;
    const maxY = Math.max(6, viewHeight - coverPx - hS - 6);
    const boxes: Box[] = [...gaugeBoxes];
    for (const l of hoseLabels) {
      const half = measureLabel(l.text) / 2 + 16;
      boxes.push({ x1: l.x * zoom - camX - half, x2: l.x * zoom - camX + half, y1: l.y * zoom - camY - 9, y2: l.y * zoom - camY + 9 });
    }
    const free = (cx: number, cy: number) =>
      cy >= 6 && cy <= maxY && cx - wS / 2 >= 6 && cx + wS / 2 <= viewWidth - 6 &&
      !boxes.some((b) => cx - wS / 2 < b.x2 && cx + wS / 2 > b.x1 && cy < b.y2 && cy + hS > b.y1);
    const xs = [viewWidth / 2, viewWidth - wS / 2 - 10, wS / 2 + 10, viewWidth * 0.35, viewWidth * 0.65];
    for (const row of [8, 36, 64, 92, Math.max(8, maxY - 26)]) {
      const cx = xs.find((x) => free(x, row));
      if (cx !== undefined) return { left: camX / zoom, center: (camX + cx) / zoom, top: (camY + row) / zoom };
    }
    return { left: camX / zoom, center: (camX + Math.min(viewWidth - wS / 2 - 8, Math.max(wS / 2 + 8, viewWidth / 2))) / zoom, top: (camY + 8) / zoom };
  });
  /** Every sign on the visible canvas, in screen px: labels keep off them. */
  const gaugeBoxes = $derived.by((): Box[] =>
    showGauges
      ? signSpots.map((at, i) => {
          const x = at.x * zoom - camX;
          const y = at.y * zoom - camY;
          return { x1: x - signBoxes[i].w / 2, x2: x + signBoxes[i].w / 2, y1: y - signBoxes[i].h / 2, y2: y + signBoxes[i].h / 2 };
        })
      : [],
  );

  /**
   * Every flowing stream and what its label says (readings.ts): metres only where a table backs them.
   */
  const streams = $derived(
    [
      { key: editedKey, view, result, node: layout.nodes[last] },
      ...otherLines.map((o) => ({ key: o.key, view: o.view, result: o.result, node: o.layout.nodes.at(-1)! })),
    ].flatMap(({ key, view: line, result: r, node }) => {
      const jet = jetOf(line, r);
      const { aimDeg } = line.line.nozzle;
      if (Math.max(jet.reachM, jet.riseScaleM) * PX_PER_M * zoom < 1) return [];
      const tilt = (jet.tiltDeg * Math.PI) / 180;
      const color = otherLines.length ? colorOf(key) : null;
      const text = reachLabel(jet, aimDeg, u);
      const texts = [...new Set([text, text.replace(/^Dibujo i/, "I")])];
      // The nozzle drawings are 47 to 66 units long: the tip, near enough to seat a label.
      const hands = handsAt(node);
      const tip = { x: hands.x + 56 * nozzleK * Math.cos(tilt), y: hands.y - 56 * nozzleK * Math.sin(tilt) };
      return [{ key, node, tip, color, texts, fitted: jet.fitted, widths: texts.map((t) => t.length * 8.9 + (color ? 30 : 16)), reach: jet.reachM * PX_PER_M, rise: jet.riseScaleM * PX_PER_M * vScale }];
    }),
  );
  /** Each stream's reach label, placed together (canvas/labels.ts); one with no clear place is left to the reach button and its panel. */
  const reachLabels = $derived.by(() => {
    const top = Math.min(...streams.map((st) => st.node.y));
    // The edited line's reach sits on its own measure at nozzle height; a phone, where the landing is out of view, keeps it in the corner.
    const own = streams.find((st) => st.key === editedKey);
    const ownSpot = (() => {
      if (!own || armed) return null;
      const w = own.widths[0];
      const from = Math.max(8, own.tip.x * zoom - camX + 10);
      const to = Math.min(viewWidth - 8, (own.tip.x + own.reach) * zoom - camX - 8);
      const at = phone ? { x: viewWidth - w / 2 - 8, y: 21 } : to - from >= w + 16 ? { x: (from + to) / 2, y: own.tip.y * zoom - camY } : null;
      if (!at || at.y < 16 || at.y > viewHeight - 16) return null;
      return gaugeBoxes.some((b) => at.x - w / 2 < b.x2 && at.x + w / 2 > b.x1 && at.y - 13 < b.y2 && at.y + 13 > b.y1) ? null : at;
    })();
    const sx = (x: number) => x * zoom - camX;
    const sy = (y: number) => y * zoom - camY;
    const free = ownSpot ? streams.filter((st) => st !== own) : streams;
    const arcs = free.map((st): ReachStream => ({
      key: st.key, widths: st.widths, x: sx(st.tip.x), y: sy(st.tip.y), reach: st.reach * zoom, rise: st.rise * zoom, above: st.node.y <= top + 1,
    }));
    const nozzles = streams.map((st): Box => ({
      x1: sx(Math.min(st.node.x, st.tip.x)) - 8, x2: sx(Math.max(st.node.x, st.tip.x)) + 8,
      y1: sy(st.tip.y) - 8, y2: sy(st.node.y) + 8,
    }));
    const inside: Box = { x1: 4, x2: viewWidth - 4, y1: 15, y2: viewHeight - coverPx - 3 };
    const taken: Box[] = ownSpot && own ? [{ x1: ownSpot.x - own.widths[0] / 2, x2: ownSpot.x + own.widths[0] / 2, y1: ownSpot.y - 13, y2: ownSpot.y + 13 }] : [];
    const spots = placeReachLabels(arcs, inside, [...gaugeBoxes, ...nozzles, ...taken], []);
    return streams.flatMap((st) => {
      const spot = st === own && ownSpot ? { ...ownSpot, wording: 0 } : spots.get(st.key);
      return spot ? [{ ...st, text: st.texts[spot.wording], w: st.widths[spot.wording], x: (spot.x + camX) / zoom, y: (spot.y + camY) / zoom }] : [];
    });
  });
  const nodeName = (i: number) => (i === 0 ? "la bomba" : jointNameIn(scenario, i, view.junctions));
  const hgl = $derived(hglProfile(scenario, result, layout.nodes.map((n) => layout.distanceAt(n.x))));

  // ── One cached list of joint drawings and hose contours (UX.md §10.8) ──────
  // The layout math lives in canvas/layout.ts; the component measures, draws
  // and binds events. Every hose is drawn once from the exact faces they meet,
  // and that same path drives the hose, its particles, its selection outline
  // and its hit target.
  const drawing = $derived(
    buildDrawing({
      layout,
      sections: scenario.sections,
      joints: js,
      isWye: (i) => Boolean(junctionAtJoint(i)),
      last,
      zoom,
      k,
      wyeScale: wyeK * zoom,
      hoseWidth,
      view,
      result,
      hoses: readings.hoses,
    }),
  );

  /** Continuous spacing along each visible branch, just as on the edited path. */
  function branchHoses(o: (typeof otherLines)[number]) {
    return branchHoseLayout({ layout: o.layout, view: o.view, result: o.result, from: o.from, k, hoses: readings.hoses });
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

  // Hose captions (UX.md §10.8), on the road under each hose until the drawer
  // lists them: length, size and friction, the number the hose's panel shows
  // (owner, 2026-12-22). A crowded hose shortens its caption or goes without.
  const LABEL_PX_PER_CHAR = 7;
  const hoseLabelTexts = (s: Scenario["sections"][number], frictionPsi: number) => {
    const size = `${plain(s.lengthM)} ${u.length} de ${sizeLabel(s.diameterIn)}`;
    const loss = frictionPsi >= 0.5 ? `, −${u.p(frictionPsi, 0)} ${u.pressure}` : "";
    return [...new Set([`${size}${s.lengthFree ? ", largo libre" : ""}${loss}`, `${size}${loss}`, ...(loss ? [`${sizeLabel(s.diameterIn)}${loss}`] : []), size, `${plain(s.lengthM)} ${u.length}`])];
  };
  const measureLabel = (text: string) => LABEL_PX_PER_CHAR * text.length + 8;

  type HoseLabel = { index: number; text: string; x: number; y: number };
  const hoseLabels = $derived.by(() => {
    const taken: { x1: number; x2: number; row: number }[] = [];
    const rows = groundInset < 50 ? 0 : phone ? 1 : 2;
    return layout.hoses.map((h): HoseLabel => {
      const s = scenario.sections[h.index];
      const [hoseL, hoseR] = [h.geom.a.x, h.geom.b.x].map((x) => x * zoom).sort((p, q) => p - q);
      const middle = (hoseL + hoseR) / 2;
      for (const text of hoseLabelTexts(s, readings.hoses.get(authoredId(h.index))?.frictionLossPsi ?? 0)) {
        const w = measureLabel(text);
        // Wider than its hose it would read as a neighbour's, except the shortest one.
        if (w > hoseR - hoseL + 40 && text.includes("″")) continue;
        for (let row = 0; row < rows; row++) {
          const box = { x1: middle - w / 2 - 6, x2: middle + w / 2 + 6, row };
          if (taken.some((b) => b.row === row && b.x1 < box.x2 && b.x2 > box.x1)) continue;
          taken.push(box);
          return { index: h.index, text, x: middle / zoom, y: streetY + (47 + 18 * row) * k };
        }
      }
      return { index: h.index, text: "", x: middle / zoom, y: streetY };
    });
  });

  // Floating overlays are clamped to the visible canvas in screen space, then
  // mapped back into stage coordinates (§10.8, UX-05). The old translate(-50%)
  // let a bar clip past x = 0.
  let readingW = $state(0);
  let readingH = $state(0);
  const overlayGeometry = $derived.by(() => ({
    viewWidth,
    viewHeight,
    camX,
    camY,
    zoom,
    truck: { x1: truckX - TRUCK_LENGTH_M * truckM, x2: truckX + TRUCK_BACK_M * truckM, y1: streetY - truckHeight, y2: streetY },
    layouts: [layout, ...otherLines.map((o) => o.layout)],
    hoseLabels,
    labelWidth: measureLabel,
    signs: gaugeBoxes,
  }));
  function overlayPos(sx: number, sy: number, w: number, h: number, prefer: "above" | "below") {
    return overlayPosition(overlayGeometry, sx, sy, w, h, prefer);
  }

  // ── Pieces (UX.md §2 "Pieces"): pick one in the strip, tap a lit spot ──────
  // Tap-then-tap only; dragging a piece is deferred (ROADMAP §10e). A piece
  // goes back after one placement; the eraser stays picked until put back.
  let armed = $state<PieceId | null>(null);
  /** The phone's tray of pieces, opened from the toolbar. */
  let tray = $state(false);
  let viewDialog = $state<HTMLDialogElement>();
  const reachText = $derived(result.state === "flowing" ? reachLabel(jetOf(view, result), scenario.nozzle.aimDeg, u) : result.pump?.flowGpm === null ? "Alcance · sin lectura" : "Alcance · sin chorro");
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
        return { x: layout.nodes[0].x + 34 * k, y: streetY - (28 + Math.max(0, index) * 44) * k, from: portAt(Math.max(0, index)) };
      }
      // Above and ahead of its far spout, clear of the wye's own spot.
      const spout = local(jd, 24 * wyeK * zoom, -4 * spot.slot * wyeK * zoom);
      return { ...local(jd, 44, -4 * spot.slot - 34 - 34 * (spot.slot - 1)), from: spout };
    }
    // At a wye a hose goes in before it: the spot sits on its inlet side.
    if (isAdding(piece) && piece.startsWith("hose") && junctionAtJoint(spot.index)) return local(jd, -40, 0);
    // A nozzle piece, or the eraser on the nozzle: on the nozzle's body.
    if (spot.index === last && !piece.startsWith("hose")) return handsAt(layout.nodes[last]);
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
    if (piece.startsWith("hose") && o.view.junctions.some((j) => !j.pump && j.joint === i)) {
      const p = o.layout.nodes[i - 1];
      const len = Math.hypot(n.x - p.x, n.y - p.y) || 1;
      return { x: n.x - ((n.x - p.x) / len) * 40 * k, y: n.y - ((n.y - p.y) / len) * 40 * k };
    }
    if (i === o.layout.nodes.length - 1 && !piece.startsWith("hose")) return handsAt(n);
    return { x: n.x, y: n.y };
  }
  /** An other line's own part: past the wye where it leaves the edited line, which owns the rest. */
  const ownPart = (spot: Spot, from: number) => (spot.kind === "joint" ? spot.index > from : spot.kind === "section" ? spot.index >= from : false);
  const spots = $derived.by(() => {
    if (!armed) return [];
    const piece = armed;
    const all = [
      ...spotsFor(piece, view, tree).map((c) => ({ ...c, line: editedKey, path: null as string[] | null, at: spotPoint(c.spot, piece) })),
      ...otherLines.flatMap((o) =>
        spotsFor(piece, o.view, tree)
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
   * own rules (model/commands/pieces.ts), so it removes and refuses the same things.
   * Delete or Backspace does the same.
   */
  const removable = $derived.by(() => {
    if (!selection || armed || dragging !== null) return null;
    const c = removalFor(selection, view, tree);
    // Beside the thing, never on it: the tap that selected it must not land on the ×. A coupling's sign stands above it.
    if (selection.kind === "nozzle" || (selection.kind === "joint" && selectedJointIndex !== null)) {
      const mark = marks[selection.kind === "nozzle" ? last : selectedJointIndex!] ?? layout.nodes[0];
      return { ...c, at: { x: mark.x - 40 * k, y: mark.y - 24 * k } };
    }
    const at = c.spot ? spotPoint(c.spot, "eraser") : selectionPoint(selection) ?? layout.nodes[0];
    return { ...c, at: { x: at.x, y: at.y - 34 * k } };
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
    onIntent({ kind: "place", piece: "eraser", spot, line: view.path });
    say(label);
  }
  function hitSpot(c: (typeof spots)[number]) {
    if (!armed) return;
    if (c.blocked) return say(c.blocked);
    const piece = armed;
    if (isAdding(piece)) armed = null;
    onIntent({ kind: "place", piece, spot: c.spot, line: c.path ?? view.path });
    say(c.label);
  }
</script>

{#snippet aimControl()}
  <label class="canvas-aim"><span class="aim-name">{phone ? `Inclinación ${scenario.nozzle.aimDeg}°` : `Ángulo ${scenario.nozzle.aimDeg}°`}</span>
    <input type="range" min="0" max="90" step="1" value={scenario.nozzle.aimDeg}
      aria-label="Inclinación del chorro" aria-valuetext={`${scenario.nozzle.aimDeg} grados sobre la horizontal`}
      title={selectedTestAngle != null ? `Inclinación del chorro · Ensayo a ${selectedTestAngle}°` : "Inclinación del chorro"}
      oninput={(e) => onIntent({ kind: "set-nozzle-aim", line: view.path, aimDeg: e.currentTarget.valueAsNumber })} />
    <small>{selectedTestAngle != null ? `Ensayo a ${selectedTestAngle}°` : "Sin ángulo de ensayo registrado"}</small>
  </label>
{/snippet}

{#snippet cameraButtons()}
  <button type="button" aria-label="Alejar" onclick={() => setManualZoom(zoom / 1.25)}>−</button>
  <button type="button" aria-label="Acercar" onclick={() => setManualZoom(zoom * 1.25)}>+</button>
  {#if !phone}
    <button type="button" onclick={showWhole}>Ver todo</button>
  {/if}
  <button type="button" class="camera-lock" class:on={camera.locked} aria-pressed={camera.locked} aria-label="Seguir la pieza seleccionada" title="Seguir la pieza seleccionada (Y)" onclick={() => (camera.locked = !camera.locked)}>Seguir</button>
  <button type="button" disabled={!selection} title="Acercar a la selección" onclick={() => { viewDialog?.close(); zoomToSelection(); }}>Enfocar</button>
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
    if (e.key.toLowerCase() === "y" && !e.ctrlKey && !e.metaKey && !t.closest("input, textarea, select, [contenteditable]")) camera.locked = !camera.locked;
  }}
  bind:innerHeight={windowHeight}
  onpointermove={(e) => (gestures.move(e), press?.detached && move(e))}
  onpointerup={(e) => (press?.detached && up(e), gestures.up(e))}
  onpointercancel={(e) => {
    if (press && press.pointerId === e.pointerId) cancelPress();
    gestures.up(e);
  }}
/>

<div class="canvas" class:phone style:--k={k}>
  <div class="body" style:height={phone ? undefined : `${canvasHeight}px`}>
  {#if !phone}<PieceStrip {armed} onPick={pick} />{/if}
  <div class="drawing">
  <div
    class="scroller"
    class:grabbing={gestures.grabbing}
    role="group"
    aria-label="Lienzo: un dedo o arrastrar desplaza, dos dedos acercan"
    style:height={phone ? undefined : `${canvasHeight}px`}
    style:--ground-screen={`${streetY * zoom - camY}px`}
    bind:this={scroller}
    bind:clientWidth={viewWidth}
    bind:clientHeight={viewHeight}
    onpointerdown={gestures.down}
    onclickcapture={gestures.swallowClick}
  >
    <div
      class="stage"
      class:glide={camera.glide}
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
        <Street {night} x0={layout.xAt(0)} groundY={streetY} width={layout.widthPx} height={layout.heightPx} {vScale} {sites} {floorM} dashY={phone ? null : Math.max(7.6 * PX_PER_M, 76 * k)} />
        <!-- The road is the ruler (UX.md §5): distance from the pump's outlet. -->
        <g class="ruler" role="img" aria-label={`Distancia horizontal en ${u.length}; cero en la salida de la bomba`}>
          {#each horizontalTicks.filter((t) => !t.minor) as tick, i (tick.value)}
            {@const x = (tick.x + camX) / zoom}
            <path d={`M ${x} ${streetY + 3 * k} v ${8 * k}`} stroke-width={2.4 * k} />
            <text {x} y={streetY + 26 * k}>{tick.label}{i === horizontalTicks.filter((t) => !t.minor).length - 1 ? ` ${u.length}` : ""}</text>
          {/each}
        </g>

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
          <rect
            class="truck-hit"
            x={Math.min(truckX - TRUCK_LENGTH_M * truckM, truckX - 48 * k)}
            y={streetY - Math.max(truckHeight + 0.2 * truckM, 48 * k)}
            width={Math.max(TRUCK_LENGTH_M * truckM, 48 * k)}
            height={Math.max(truckHeight + 0.4 * truckM, 48 * k)}
            rx={6 * k}
          />
          <g transform={`translate(${truckX} ${streetY}) scale(${truckM})`}>
            <StreetTruck ports={truckPorts} selected={selection?.kind === "pump"} {night} />
            <g transform="translate(-1.35 .05)"><Firefighter pump /></g>
          </g>
        </g>
        <!-- From each rear outlet down to where the lay starts. An empty outlet has no hose. -->
        {#each truckPorts as port, i}
          {#if !port.empty}
            {@const from = portAt(i)}
            {@const to = layout.nodes[0]}
            {@const w = hoseWidth(layout.hoses[0]?.thicknessPx ?? 0, scenario.sections[0]?.diameterIn ?? 1.5)}
            {@const d = `M ${from.x} ${from.y} C ${from.x + 0.75 * truckM} ${from.y} ${to.x - 1.1 * truckM} ${to.y} ${to.x} ${to.y}`}
            <path class="source-outline" {d} stroke-width={w + 2 * HOSE_BORDER * k} />
            <path class="source-link" class:closed={!port.open} {d} stroke-width={w} />
          {/if}
        {/each}

        <!-- The other lines (owner, 2026-10-17): hoses, couplings and nozzle at their true height.
             A tap makes that line the edited one; the edited line draws on top with its handles. -->
        <!-- One stop on the hose: a ring; the selected one that moves is a grip (UX.md §6). -->
        {#snippet stop(at: { x: number; y: number }, on: boolean, grips: boolean, heldNow: boolean)}
          <g class="stop" class:on transform={`translate(${at.x} ${at.y}) scale(${k})`}>
            {#if grips}
              {@const size = phone ? 13 : 17}
              {#if heldNow}<circle class="halo" r={size + 8} />{/if}
              <circle class="grip" r={size} />
              <path class="arrows" transform={`scale(${size / 16})`} d="M0 -10.5V10.5M-10.5 0H10.5M-3.2 -7.3L0 -10.5L3.2 -7.3M-3.2 7.3L0 10.5L3.2 7.3M-7.3 -3.2L-10.5 0L-7.3 3.2M7.3 -3.2L10.5 0L7.3 3.2" />
            {:else}
              <circle class="ring" r={phone ? 5.5 : 6.5} />
            {/if}
          </g>
        {/snippet}
        <!-- The last of the hose and the firefighter holding the nozzle: the nozzle itself is drawn over them. -->
        {#snippet crew(line: LineView, lay: WorldLayout)}
          {@const n = lay.nodes[lay.nodes.length - 1]}
          {@const section = line.line.sections[line.line.sections.length - 1]}
          {@const w = Math.min(hoseWidth(lay.hoses[lay.hoses.length - 1]?.thicknessPx ?? 0, section?.diameterIn ?? 1.5), Math.max(0.3 * crewM, 2.6 * k))}
          <g class="hands">
            <path class="source-outline" d={handsPath(n)} stroke-width={w + 2 * k} />
            <path class="source-link" d={handsPath(n)} stroke-width={w} />
            <g transform={`translate(${n.x} ${n.y + seat}) scale(${crewM})`}><Firefighter /></g>
          </g>
        {/snippet}
        {#snippet otherLine(o: (typeof otherLines)[number], peeked: boolean)}
          {@const end = o.layout.nodes[o.layout.nodes.length - 1]}
          {@const inlet = handsAt(end)}
          {@const lineMarks = marksOf(o.layout)}
          {@const lastSection = o.view.line.sections.length - 1}
          <g class="other-line" class:peeked>
            {#each branchHoses(o) as { h, sec, d, p, offsetPx } (sec.id)}
              {@const w = hoseWidth(h.thicknessPx, sec.diameterIn)}
              <CanvasHose
                {d}
                width={w}
                {k}
                border={HOSE_BORDER}
                {peeked}
                particle={p ? hoseParticles(w, p.gapPx, p.seconds, offsetPx, streamKey(o.view, h.index)) : null}
                {waterPhase}
              />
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
              {#if i > o.from && i <= lastSection}{@render stop(n, false, false, false)}{/if}
            {/each}
            <!-- Its couplings and nozzle drag at once, picking the line on the way (owner, 2026-10-17). -->
            {@render crew(o.view, o.layout)}
            {@render stop(lineMarks[lineMarks.length - 1], false, false, false)}
            {#each o.layout.nodes as n, i (i)}
              {#if i > o.from}
                <circle
                  class="handle lane-handle"
                  cx={lineMarks[i].x}
                  cy={lineMarks[i].y}
                  r={18 * k}
                  role="slider"
                  tabindex="-1"
                  aria-label={`${o.name}: arrastrar mueve`}
                  aria-valuenow={n.elevationM}
                  onpointerdown={(e) => downOther(e, o, i)}
                />
              {/if}
            {/each}
            <g transform={`translate(${inlet.x} ${inlet.y}) rotate(${-tiltOf(o.view.line.nozzle.aimDeg)}) scale(${nozzleK})`}>
              <NozzleDrawing
                jet={jetOf(o.view, o.result)}
                {waterPhase}
                small={nozzleSmall}
                nozzle={o.view.line.nozzle}
                x={0}
                y={0}
                color={colorOf(o.key)}
                onToggle={() => onIntent({ kind: "toggle-nozzle", line: o.path })}
                onGrab={(e) => downOther(e, o, o.layout.nodes.length - 1)}
              />
            </g>
          </g>
        {/snippet}
        {#each otherLines.filter((o) => o.key !== peek?.key) as o (o.key)}{@render otherLine(o, false)}{/each}

        <!-- Hoses: one contour for the hose, the particles, the selection and the hit path -->
        {#each drawing.hoses as hd (scenario.sections[hd.index].id)}
          {@const s = scenario.sections[hd.index]}
          {@const lbl = hoseLabels[hd.index]}
          {@const sel = isSection(hd.index)}
          <CanvasHose
            d={hd.d}
            width={hd.width}
            {k}
            border={HOSE_BORDER}
            selected={sel}
            hovered={!sel && hovered?.kind === "section" && hovered.id === authoredId(hd.index)}
            particle={hoseParticles(hd.width, hd.gapPx, hd.seconds, hd.offsetPx, streamKey(view, hd.index))}
            {waterPhase}
          />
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
          {#if lbl.text}<text class="caption" x={lbl.x} y={lbl.y}>{lbl.text}</text>{/if}
        {/each}

        <!-- Hovered: the line behind comes forward over the edited one. -->
        {#each otherLines.filter((o) => o.key === peek?.key) as o (o.key)}{@render otherLine(o, true)}{/each}

        {#if showXRay || pinnedA}
          <XRayOverlay showHgl={showXRay} profile={hgl} nodes={layout.nodes} xAt={layout.xAt} groundY={layout.groundY} {k} {vScale} {pinnedA} pin={xrayPin} />
        {/if}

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
                {#if !part.auto}
                  <!-- Milled top edge: the cone reads as machined metal (UX.md §5). -->
                  <line class="adapter-hi" x1={part.x + 1.5} y1={-part.l + 1.2} x2={part.x + part.len - 1.5} y2={-part.r + 1.2} />
                {/if}
              {:else if part.kind === "valve"}
                <g class="valve" transform={`translate(${part.x} 0)`}>
                  <path d="M -6 -6 L 6 6 L 6 -6 L -6 6 Z" />
                  <line x1="0" y1="0" x2="0" y2="-11" />
                  <line x1="-5" y1="-11" x2="5" y2="-11" />
                  <title>Válvula en línea</title>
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

        <!-- Where the hoses lay before this drag. -->
        {#if dragging !== null}
          {#each before as d, i (i)}<path class="was" {d} stroke-width={2.4 * k} stroke-dasharray={`${7 * k} ${5 * k}`} />{/each}
        {/if}

        <!-- The marks on the hose: rings, and a grip on the selected one that can move. -->
        {#each marks as at, i (i)}
          {@const chosen = i === 0 ? selection?.kind === "pump" : i === last ? selection?.kind === "nozzle" && selection.id === scenario.nozzle.id : selection?.kind === "joint" && selectedJointIndex === i}
          {#if i !== last && !(junctionAtJoint(i) && !wyeShut(i))}{@render stop(at, chosen, i > 0 && (chosen || dragging === i), dragging === i)}{/if}
        {/each}

        <!-- Handles: tap selects, drag moves. -->
        {#each layout.nodes as n, i (i)}
          {#if i > 0}
            <circle
              class="handle"
              class:selected={i === last ? selection?.kind === "nozzle" && selection.id === scenario.nozzle.id : selection?.kind === "joint" && selectedJointIndex === i}
              class:active={dragging === i}
              class:constrained={dragging === i && constrained}
              cx={marks[i].x}
              cy={marks[i].y}
              r={22 * k}
              stroke-width={1.5 * k}
              role="slider"
              tabindex="0"
              aria-label={i === last ? "Pitón: tocar selecciona, arrastrar mueve" : `${jointName(scenario, i, view.junctions)}: tocar selecciona, arrastrar mueve`}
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
          {/if}
        {/each}

        <!-- Wyes (UX.md §2 "Branched lays"): the body at its coupling; a gate handle on every outlet
             (along the hose: open; across: shut); the drawn outlet continues as the line, the others
             are stubs whose label draws that line instead. Stubs are symbols, not to scale. -->
        {#each junctions as wye (wye.joint)}
          {@const jd = drawing.joints[wye.joint]}
          {#if jd && !wyeShut(wye.joint)}
            <g transform={`translate(${jd.x} ${jd.y}) scale(${wyeK}) rotate(${jd.angle})`}>
              <WyeDrawing scale={wyeK * zoom} outlets={wye.outlets} flows={outletFlows} onGate={(path: string[]) => tap(() => onIntent({ kind: "toggle-gate", path }))()} />
            </g>
          {/if}
        {/each}

        <!-- Gauge tap targets stay under the nozzle, so its bale takes the tap; the dials are drawn after it (below). -->
        {#if showGauges}
          {#each gauges as g, i (i)}
            {@const n = layout.nodes[i]}
            {@const box = signBoxes[i]}
            {#if n && box && n.pressurePsi !== null && Number.isFinite(n.pressurePsi)}
              <rect
                class="gauge-hit"
                x={g.x - (box.w / 2) * k}
                y={g.y - (Math.max(44, box.h) / 2) * k}
                width={box.w * k}
                height={Math.max(44, box.h) * k}
                role="button"
                tabindex="0"
                aria-label={`Manómetro: ${u.p(n.pressurePsi, 0)} ${u.pressure}, ver lectura`}
                onclick={tap(() => (inspected = inspected === i ? null : i))}
                onkeydown={(e) => e.key === "Enter" && (inspected = i)}
              />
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
        {@render crew(view, layout)}
        <!-- The whole firefighter drags the nozzle, like its body. Pointer only: the mark is the keyboard slider. -->
        <rect class="crew-grab" role="presentation" x={layout.nodes[last].x - 0.4 * crewM} y={layout.nodes[last].y - 2 * crewM} width={0.9 * crewM} height={2.1 * crewM} onpointerdown={(e) => down(e, last, true)} />
        <g data-tour="nozzle" transform={`translate(${handsAt(layout.nodes[last]).x} ${handsAt(layout.nodes[last]).y}) rotate(${-tiltOf(scenario.nozzle.aimDeg)}) scale(${nozzleK})`}>
          <NozzleDrawing
            measureSpan={!phone}
            jet={jetOf(view, result)}
            {waterPhase}
            small={nozzleSmall}
            nozzle={scenario.nozzle}
            x={0}
            y={0}
            color={otherLines.length ? colorOf(editedKey) : null}
            onToggle={() => onIntent({ kind: "set-nozzle-open", line: view.path, open: !scenario.nozzle.open })}
            onGrab={(e) => down(e, last, true)}
          />
        </g>
        <!-- The nozzle's mark goes over its hose, the crew and the water. -->
        {@render stop(marks[last], selection?.kind === "nozzle", selection?.kind === "nozzle" || dragging === last, dragging === last)}
        {#if floorBar}
          <path class="floor-bar" d={floorBar.d} stroke-width={2.2 * k} />
          {#each floorBar.tags as t (t.text)}{@render tag(t.x, t.y, t.text, "")}{/each}
        {/if}
        {#each reachLabels as l (l.key)}{@render tag(l.x, l.y, l.text, "water", l.color)}{/each}
        <!-- Something written on the street: a small plain sign, constant in size. -->
        {#snippet tag(x: number, y: number, text: string, kind: "" | "water" | "held" | "light" | "warn", dot: string | null = null)}
          {@const w = text.length * 8.9 + 18 + (dot ? 14 : 0)}
          <g class={`tag ${kind}`} transform={`translate(${x} ${y}) scale(${k})`}>
            <rect x={-w / 2} y="-13" width={w} height="26" rx="3" />
            {#if dot}<circle cx={-w / 2 + 12} cy="0" r="4" fill={dot} />{/if}
            <text x={dot ? 7 : 0} y="6">{text}</text>
          </g>
        {/snippet}
        <!-- The signs, over the water, with their posts on the hose. -->
        {#snippet eachSign(post: boolean)}
          {#each signs as s, i (`${s.line}|${s.index}`)}
            {@const at = signSpots[i]}
            {#if at && (showGauges || s.warn || (s.end && s.rows.length))}
              {@const foot = at.y + (signBoxes[i].h / 2) * k}
              {@const top = s.mark.y - (s.on && s.index > 0 ? (phone ? 13 : 17) : 6) * k}
              {#if !post}<g transform={`translate(${at.x} ${at.y}) scale(${k})`}><StreetSign value={s.value} unit={u.pressure} size={SIGN_SIZE} rows={s.rows} on={s.on} warn={s.warn} /></g>
              {:else if top > foot}<line class="post" x1={s.mark.x} y1={foot} x2={s.mark.x} y2={top} stroke-width={3 * k} />{/if}
            {/if}
          {/each}
        {/snippet}
        {@render eachSign(true)}
        {@render eachSign(false)}
        <!-- While a part is held: where it is, and its hose. -->
        {#if dragging !== null && dragging > 0}
          {@const at = marks[dragging]}
          {@const n = layout.nodes[dragging]}
          {@const text = heightText(n.elevationM)}
          {@const half = text.length * 4.45 + 9}
          <!-- On a phone the finger covers what is under the grip: it goes over the sign. -->
          {@const y = phone && signSpots[dragging] ? signSpots[dragging].y - (signBoxes[dragging].h / 2 + 20) * k : at.y + 34 * k}
          {@const x = (camX + Math.max(half + 6, Math.min(viewWidth - half - 6, at.x * zoom - camX + 26 + half))) / zoom}
          {@render tag(x, y, text, "held")}
          {#if constrained}{@render tag(x, y + (phone ? -30 : 30) * k, "Límite de manguera", "warn")}
          {:else if !phone}{@render tag(x, y + 30 * k, `Manguera ${plain(scenario.sections[dragging - 1].lengthM)} ${u.length}`, "light")}{/if}
        {/if}

        <!-- Remove the selection, where it is (Quitar's rules): the phone's ×, as it has no floating toolbar; not a placement prompt, so it doesn't pulse. -->
        {#if removable}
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
        <!-- Where the picked piece can go (model/commands/pieces.ts), over everything. -->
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

      {#if inspected !== null && showGauges && inspected < layout.nodes.length}
        {@const i = inspected}
        {@const currentPressure = result.nodes[i].pressurePsi}
        {@const previousPressure = result.nodes[i - 1]?.pressurePsi}
        {@const g = gaugeAt(i)}
        {@const friction = result.terms.find((t) => t.lawId === "hose.friction" && t.sectionIndex === i - 1)}
        {@const pos = overlayPos(g.x * zoom - camX, (g.y - 24 * k) * zoom - camY, readingW, readingH, "above")}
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
    <button type="button" class="missing-note" onclick={() => onFocusMissing ? onFocusMissing(missing[0].index) : onSelect(missing[0].index === 0 ? { kind: "pump" } : { kind: "joint", id: scenario.sections[missing[0].index - 1]!.id! })}>
      ⚠ Falta adaptador en {missing.map((j) => (j.index === 0 ? "la salida" : j.index === last ? "el pitón" : `el acople ${j.index}`)).join(", ")} · colocar
    </button>
  {/if}
  {#if phone}<button type="button" class="pieces-toggle" class:on={tray || !!armed} aria-expanded={tray} onclick={() => (tray ? (tray = false) : armed ? (armed = null) : (tray = true))}>{tray ? "× Piezas" : armed ? "× Pieza" : "+ Piezas"}</button>{/if}
  <button type="button" class="reach-control" aria-label={reachText} title="Ver alcance y detalles del pitón" onclick={() => onShowReach ? onShowReach() : onSelect({ kind: "nozzle", id: scenario.nozzle.id ?? "" })}>{compactToolbar ? "Alcance" : phone ? `${reachText} ›` : `${reachText} ›`}</button>
  {#if !compactToolbar}{@render aimControl()}{/if}
  {#if !phone}
    {#if onToggleXRay}
      <button type="button" class="xray-toggle" class:on={showXRay} aria-pressed={showXRay} title="Mostrar línea de carga hidráulica (HGL) y cuña de fricción" onclick={onToggleXRay}>Rayos X</button>
    {/if}
    {#if onPinA}
      <button type="button" class="pin-toggle" class:on={!!pinnedA} aria-pressed={!!pinnedA} title={pinnedA ? "Quitar referencia A" : "Fijar estado actual como referencia A para comparar"} onclick={onPinA}>{pinnedA ? "A ✓" : "Fijar A"}</button>
    {/if}
    {#if onToggleScale}
      <button type="button" class="vscale-toggle" class:on={navScale} aria-pressed={navScale} title={navScale ? "Escala de navegación activa (equipo y mangueras ampliados). Tocar para volver a escala real 1:1" : "Escala real 1:1 en metros. Tocar para ampliar equipo y mangueras al navegar"} onclick={onToggleScale}>Nav</button>
    {/if}
    <button type="button" class="vscale-toggle" class:on={vScale === 2} aria-pressed={vScale === 2} title="Escala vertical ×2 para leer mejor ataques en altura (solo dibujo, no altera la hidráulica)" onclick={() => (vScale = vScale === 1 ? 2 : 1)}>V×2</button>
  {/if}
  {#if !phone}<span class="badge" title={`${Math.round(zoom * 100)} %${trueScale ? " · 1:1 real" : ` · escala de navegación (grosor ×${EXAGGERATION})`}${vScale === 2 ? " · vertical ×2" : ""}`}>{Math.round(zoom * 100)}%</span>{/if}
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
      {#if onToggleXRay || onPinA}
        <div class="view-xray">
          {#if onToggleXRay}
            <button type="button" class="xray-toggle" class:on={showXRay} aria-pressed={showXRay} onclick={() => { onToggleXRay(); viewDialog?.close(); }}>Rayos X (HGL)</button>
          {/if}
          {#if onPinA}
            <button type="button" class="pin-toggle" class:on={!!pinnedA} aria-pressed={!!pinnedA} onclick={() => { onPinA(); viewDialog?.close(); }}>{pinnedA ? "Quitar ref. A" : "Fijar ref. A"}</button>
          {/if}
          {#if onToggleScale}
            <button type="button" class="vscale-toggle" class:on={navScale} aria-pressed={navScale} onclick={() => { onToggleScale(); viewDialog?.close(); }}>Escala de navegación</button>
          {/if}
          <button type="button" class="vscale-toggle" class:on={vScale === 2} aria-pressed={vScale === 2} onclick={() => { vScale = vScale === 1 ? 2 : 1; viewDialog?.close(); }}>Escala vertical ×2</button>
        </div>
      {/if}
      <div class="zoom">{@render cameraButtons()}</div>
    </div>
  </dialog>
{/if}

{#if menu}
  <ContextMenu target={menu.target} x={menu.x} y={menu.y} choices={menu.choices} {scenario} {view} {tree} requiredPsi={result.requiredPumpPressurePsi} {onIntent} onClose={() => (menu = null)} />
{/if}

<style>
  .canvas { position: relative; background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-card); overflow: hidden; }
  /* The street's own colours and lettering (UX.md §5), by day and by night, for everything drawn on it. */
  .drawing {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    --bg: var(--street-sky);
    --surface: var(--street-sign);
    --ink: var(--street-ink);
    --muted: color-mix(in srgb, var(--street-ink) 70%, var(--street-sign));
    --line: color-mix(in srgb, var(--street-ink) 30%, var(--street-sign));
    --line-strong: color-mix(in srgb, var(--street-ink) 55%, var(--street-sign));
    --band: color-mix(in srgb, var(--street-ink) 8%, var(--street-sign));
    --hose: var(--street-hose);
    --water: var(--street-water);
    --accent: var(--street-ink);
    --accent-soft: color-mix(in srgb, var(--street-ink) 12%, var(--street-sign));
    color: var(--ink);
    font-family: var(--font-street);
  }
  .scroller {
    position: relative;
    width: 100%;
    overflow: hidden;
    transition: height 0.2s ease;
    touch-action: none;
    overscroll-behavior: contain;
    cursor: grab;
    background: linear-gradient(to bottom, var(--street-sky) var(--ground-screen, 100%), var(--street-road) var(--ground-screen, 100%));
  }
  .scroller.grabbing { cursor: grabbing; }
  .canvas.phone { height: 100%; display: flex; flex-direction: column; }
  .body { display: flex; min-width: 0; }
  .body .scroller { flex: 1; min-width: 0; min-height: 0; }
  .canvas.phone .body { flex: 1; min-height: 0; }
  .spot { cursor: pointer; outline: none; }
  .spot-hit { fill: transparent; }
  .spot-line { fill: none; stroke-width: 3; }
  .spot-ring { fill: var(--accent); stroke: var(--surface); stroke-width: 2.5; }
  .spot-mark { stroke: var(--surface); stroke-width: 2.6; stroke-linecap: round; fill: none; pointer-events: none; }
  .spot.erase .spot-ring { fill: var(--ink); }
  .spot.blocked .spot-ring { fill: var(--muted); opacity: 0.45; }
  .spot:not(.blocked):not(.remove) .spot-ring { animation: spot 1.4s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
  .spot:hover:not(.blocked) .spot-ring, .spot:focus-visible .spot-ring { stroke: var(--ink); }
  .spot-leader { stroke: var(--accent); stroke-dasharray: 3 3; pointer-events: none; }
  @keyframes spot { 50% { transform: scale(1.15); } }
  @media (prefers-reduced-motion: reduce) { .spot .spot-ring { animation: none; } }
  .armed { pointer-events: auto; display: flex; align-items: center; gap: 10px; padding: 4px 4px 4px 12px; border-radius: 10px; background: var(--accent); color: #fff; font-size: 13px; font-weight: 600; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2); }
  .armed.erase { background: var(--warn); }
  .armed button { min-height: 44px; padding: 0 12px; border: 0; border-radius: 8px; background: rgba(255, 255, 255, 0.2); color: #fff; font-weight: 700; cursor: pointer; white-space: nowrap; }
  .reach-control { min-height: 44px; padding: 6px 10px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); color: var(--accent); font: inherit; font-size: 13px; font-weight: 650; cursor: pointer; }
  .xray-toggle, .pin-toggle, .vscale-toggle { min-height: 44px; padding: 0 11px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font: inherit; font-size: 13px; font-weight: 650; cursor: pointer; white-space: nowrap; }
  .xray-toggle.on { border-color: var(--water); background: color-mix(in srgb, var(--water) 14%, var(--surface)); color: var(--water); }
  .pin-toggle.on, .vscale-toggle.on { border-color: var(--elevation); background: color-mix(in srgb, var(--elevation) 14%, var(--surface)); color: var(--elevation); }
  .view-xray { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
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
  .street-text, .ruler text, .caption, .tag text { font-family: var(--font-street); }
  .ruler { pointer-events: none; }
  .ruler path { stroke: #fff; stroke-opacity: 0.85; }
  .ruler text { fill: #fff; font-size: calc(14px * var(--k)); font-weight: 600; text-anchor: middle; }
  .caption { fill: #fff; font-size: calc(14px * var(--k)); font-weight: 500; text-anchor: middle; pointer-events: none; }
  .tag { pointer-events: none; }
  .tag rect { fill: var(--surface); }
  .tag text { fill: var(--ink); font-size: 17px; font-weight: 700; text-anchor: middle; }
  .tag.water text { fill: var(--water); }
  .tag.light text { font-weight: 500; }
  .tag.held rect { fill: var(--ink); }
  .tag.held text { fill: var(--surface); }
  .tag.warn rect { fill: var(--street-warn); stroke: var(--ink); stroke-width: 2; }
  .tag.warn text { fill: var(--street-on-warn); }
  .floor-bar { fill: none; stroke: var(--ink); pointer-events: none; }
  .post { stroke: var(--ink); pointer-events: none; }
  .was { fill: none; stroke: var(--ink); pointer-events: none; }
  .stop { pointer-events: none; }
  .ring { fill: var(--surface); stroke: var(--ink); stroke-width: 3; }
  .stop.on .ring { fill: var(--ink); }
  .grip { fill: var(--ink); stroke: var(--surface); stroke-width: 2.5; }
  .halo { fill: var(--ink); opacity: 0.28; }
  .arrows { fill: none; stroke: var(--surface); stroke-width: 2.3; stroke-linecap: round; stroke-linejoin: round; }
  .hands { pointer-events: none; }
  .crew-grab { fill: transparent; cursor: grab; touch-action: none; }
  .pump { cursor: pointer; outline: none; }
  .truck-hit { fill: transparent; }
  .pump:focus-visible .truck-hit, .pump:hover .truck-hit { stroke: var(--accent); stroke-width: 2; }
  .source-link, .source-outline { fill: none; pointer-events: none; }
  .source-link { stroke: var(--hose); }
  .source-link.closed { opacity: 0.6; }
  .source-outline { stroke: var(--surface); }
  .adapter-hi { stroke: #fff; stroke-width: 1; stroke-linecap: round; pointer-events: none; }
  /* Painted fittings are real targets (the ≥44 px handle circle stays as padding & keyboard focus). */
  .fittings { pointer-events: visiblePainted; }
  .gauge-hit { fill: transparent; pointer-events: auto; cursor: pointer; outline: none; }
  .gauge-hit:focus-visible { stroke: var(--accent); stroke-width: 2; }
  .reading { position: absolute; z-index: 3; min-width: 200px; display: grid; gap: 2px; padding: 8px 34px 8px 10px; background: var(--surface); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.15); font-size: 13px; color: var(--muted); }
  .reading b { color: var(--ink); font-size: 15px; }
  .fittings title { pointer-events: auto; }
  .adapter { fill: #aeb8c0; stroke: var(--ink); stroke-width: 1; }
  .valve path { fill: #aeb8c0; stroke: var(--ink); stroke-width: 1; }
  .valve line { stroke: var(--ink); stroke-width: 2.4; }
  .stack-badge { cursor: pointer; outline: none; }
  .stack-badge rect { fill: var(--ink); }
  .stack-badge text { fill: var(--bg); font-size: 12px; font-weight: 700; text-anchor: middle; }
  .stack-badge:focus-visible rect { stroke: var(--accent); stroke-width: 3; }
  .peek-tag { position: absolute; z-index: 6; padding: 4px 8px; border-radius: 6px; background: var(--ink); color: var(--bg); font-size: 12px; font-weight: 600; white-space: nowrap; pointer-events: none; }
  .notes { position: absolute; z-index: 8; top: 10px; left: 12px; right: 12px; display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: none; }
  .toast { padding: 6px 12px; border-radius: 8px; background: var(--ink); color: var(--bg); font-size: 13px; pointer-events: none; }
  @media (prefers-reduced-motion: reduce) { .stage.glide { transition: none; } }
  .hit { fill: none; stroke: transparent; cursor: pointer; outline: none; }
  .hit:focus-visible { stroke: var(--accent); stroke-opacity: 0.2; }
  /* Desktop hover (mouse only, never the only cue): the target lights up where it will take a click. A hose
     is a halo drawn by script (.hose-hover). */
  @media (hover: hover) {
    .handle:hover:not(.active):not(.constrained) { stroke: var(--accent); stroke-opacity: 0.8; }

    .gauge-hit:hover { stroke: var(--accent); stroke-width: 2; }
    .stack-badge:hover rect { stroke: var(--accent); stroke-width: 3; }
  }
  .handle { fill: transparent; stroke: transparent; stroke-dasharray: 3 3; cursor: grab; touch-action: none; outline: none; transition: stroke 0.14s ease, stroke-opacity 0.14s ease; }
  .handle.selected { stroke: transparent; }
  .handle.active { cursor: grabbing; }
  .handle:focus-visible { stroke: var(--accent); stroke-opacity: 1; stroke-dasharray: none; }
  .handle.lane-handle { stroke: none; }
  .toolbar { display: flex; flex-wrap: wrap; gap: 5px 6px; align-items: center; padding: 6px 8px; border-top: 1px solid var(--line); background: var(--surface-2); }
  /* The view tools under the street wear its colours until `Vista` gathers them (UX.md §6). */
  .canvas:not(.phone) .toolbar {
    --surface: var(--street-sign);
    --ink: var(--street-ink);
    --line: color-mix(in srgb, var(--street-ink) 35%, var(--street-sign));
    --accent: var(--street-ink);
    background: var(--street-sign);
    border-top: 0;
    color: var(--street-ink);
    font-family: var(--font-street);
  }
  .canvas:not(.phone) .toolbar button { color: var(--street-ink); font-family: inherit; }
  .canvas:not(.phone) .toolbar button.on { background: var(--street-ink); border-color: var(--street-ink); color: var(--street-sign); }
  .canvas:not(.phone) .toolbar .badge { color: inherit; font-family: inherit; }
  /* Desktop (≥1024 px): one compact instrument row that fits inside 1024 px without
     clipping any button (2026-12-18). Missing-adapter notice still wraps cleanly. */
  @media (min-width: 1024px) {
    .canvas:not(.phone) .toolbar:not(.compact):not(:has(.missing-note)) { flex-wrap: nowrap; gap: 3px; padding: 5px 5px; }
    .canvas:not(.phone) .toolbar:not(.compact) > * { flex: none; }
    .canvas:not(.phone) .toolbar:not(.compact) .reach-control,
    .canvas:not(.phone) .toolbar:not(.compact) .xray-toggle,
    .canvas:not(.phone) .toolbar:not(.compact) .pin-toggle,
    .canvas:not(.phone) .toolbar:not(.compact) .vscale-toggle { min-height: 32px; padding: 0 5px; font-size: 11px; }
    .canvas:not(.phone) .toolbar:not(.compact) .canvas-aim { flex: 1 1 52px; min-width: 50px; max-width: 96px; width: auto; min-height: 32px; align-content: center; gap: 1px; }
    .canvas:not(.phone) .toolbar:not(.compact) .canvas-aim small { display: none; }
    .canvas:not(.phone) .toolbar:not(.compact) .canvas-aim .aim-name { font-size: 10.5px; line-height: 12px; white-space: nowrap; }
    .canvas:not(.phone) .toolbar:not(.compact) .badge { font-size: 10px; }
    .canvas:not(.phone) .toolbar:not(.compact) .zoom { gap: 2px; }
    .canvas:not(.phone) .toolbar:not(.compact) .zoom button { height: 32px; min-width: 24px; padding: 0 4px; font-size: 11px; }
  }
  .badge { font-family: var(--font-mono); font-size: 11px; color: var(--muted); margin-left: auto; white-space: nowrap; }
  .missing-note { min-height: 44px; padding: 0 12px; border-radius: var(--radius-sm); border: 1px solid var(--warn); background: color-mix(in srgb, var(--warn) 8%, var(--surface)); color: var(--warn); font-weight: 700; font-size: 13px; cursor: pointer; }
  .bar-close { position: absolute; top: 2px; right: 2px; min-width: 44px; min-height: 44px; border: 0; border-radius: 6px; background: transparent; font-size: 18px; color: var(--muted); cursor: pointer; }
  .bar-close:hover { background: var(--band); color: var(--ink); }
  .joint0 { cursor: pointer; }
  .zoom { display: flex; gap: 3px; }
  .zoom button { min-width: 34px; height: 36px; padding: 0 7px; border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--surface); font-size: 12px; font-weight: 650; cursor: pointer; white-space: nowrap; }
  .zoom button:hover:not(:disabled) { border-color: var(--line-strong); background: var(--accent-soft); color: var(--accent); }
  .canvas:not(.phone) .reach-control,
  .canvas:not(.phone) .xray-toggle,
  .canvas:not(.phone) .pin-toggle,
  .canvas:not(.phone) .vscale-toggle { min-height: 36px; padding: 0 8px; font-size: 12px; white-space: nowrap; }
  .canvas:not(.phone) .canvas-aim { min-height: 36px; width: 88px; font-size: 11px; }
  .canvas.phone .zoom button { min-width: 44px; height: 44px; font-size: 13px; }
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

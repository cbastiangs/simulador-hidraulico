<script lang="ts">
  import { tick, untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import type { LineData, Scenario } from "$hydraulics/scenario.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { readingsById } from "$hydraulics/solve.ts";
  import { u } from "$lib/display-units.svelte.ts";
  import StreetNotes from "$lib/canvas/StreetNotes.svelte";
  import StreetSign from "$lib/canvas/StreetSign.svelte";
  import StreetTag from "$lib/canvas/StreetTag.svelte";
  import { tagWidth } from "$lib/canvas/tag.svelte.ts";
  import type { CanvasTools } from "$lib/canvas/tools.ts";
  import { isAdding, removalFor, type PieceId } from "$lib/format/pieces.ts";
  import { headingText, lengthText, standsAt } from "$lib/format/place.ts";
  import type { Vec3 } from "$lib/geometry/hose3d.ts";
  import { layOut } from "$lib/geometry/lay3d.ts";
  import { projector, scaleAt, type ScreenPoint } from "$lib/geometry/orbit.ts";
  import { PX_PER_M } from "$lib/geometry/world.ts";
  import { lineColor } from "$lib/line-colors.ts";
  import { jointName } from "$lib/names.ts";
  import { artSpecOf, loadNozzleArt } from "$lib/nozzle-art/index.ts";
  import type { NozzleArt } from "$lib/nozzle-art/types.ts";
  import { createStreetCamera } from "$lib/street3d/camera.svelte.ts";
  import { createHand } from "$lib/street3d/hand.svelte.ts";
  import { createLabels } from "$lib/street3d/labels.svelte.ts";
  import { marksOf, TRUCK_CORNERS, type Hit, type Mark } from "$lib/street3d/pick.ts";
  import { createPicture } from "$lib/street3d/picture.svelte.ts";
  import { spotsIn, type StreetSpot } from "$lib/street3d/spots.ts";
  import { gearOf, jetsOf, spillsOf, waterIn } from "$lib/street3d/state.ts";
  import { pathKey } from "../../model/document.ts";
  import type { Target } from "../../model/commands/actions.ts";
  import type { Intent } from "../../model/commands/intents.ts";
  import { tautRunM, type LineView } from "../../model/line.ts";
  import type { Selection } from "../../model/selection.ts";
  import { viewPrefs } from "../../state/prefs.svelte.ts";
  import ContextMenu from "./ContextMenu.svelte";

  // The street in 3D (UX.md §11): a second drawing of the same lay. It takes
  // what the side view takes and answers with the same selections and typed
  // edits; it solves nothing and stores nothing. The picture, the camera, the
  // hand and the words over it are in lib/street3d/. Signs, marks, grips and
  // lit spots are drawn over the picture, so they stay upright, sharp and
  // within reach of the keyboard.
  let {
    scenario, view, tree, result, readings, selection, floorM = 3, resetKey, fitSignal = 0, phone = false,
    others = [], editedPath = [], editedName = "", linePaths = [], outletFlows = {}, showGauges = true,
    onSelect, onIntent, onTakeBack, onTapEmpty, onDeselect, onPick, onFlat,
  }: {
    scenario: LineData;
    view: LineView;
    tree: Scenario;
    result: SeriesResult;
    readings: ReturnType<typeof readingsById>;
    selection: Selection | null;
    floorM?: number;
    resetKey: string;
    fitSignal?: number;
    phone?: boolean;
    others?: { path: string[]; name: string; view: LineView; result: SeriesResult; from: number; shut: boolean }[];
    editedPath?: string[];
    editedName?: string;
    linePaths?: string[][];
    outletFlows?: Record<string, number | null>;
    showGauges?: boolean;
    onSelect: (s: Selection, open?: boolean) => void;
    onIntent: (intent: Intent) => void;
    /** Puts back everything one drag has moved. */
    onTakeBack: (drag: string) => void;
    onTapEmpty?: () => void;
    onDeselect: () => void;
    onPick?: (path: string[], selection: Selection, open?: boolean) => void;
    /** Back to the side view: the way out when a browser cannot draw this one. */
    onFlat: () => void;
  } = $props();

  let box: HTMLDivElement | undefined = $state();
  let canvas: HTMLCanvasElement | undefined = $state();
  let width = $state(0);
  let height = $state(0);
  const size = $derived({ width, height });
  const dark = new MediaQuery("(prefers-color-scheme: dark)", false);
  const calm = new MediaQuery("(prefers-reduced-motion: reduce)", false);
  const night = $derived(viewPrefs.theme === "auto" ? dark.current : viewPrefs.theme === "dark");

  /* ------------------------------------------------------------- the lay */

  const lines = $derived([
    { key: pathKey(editedPath), path: editedPath, name: editedName, view, result, edited: true, from: 0 },
    ...others.map((o) => ({ key: pathKey(o.path), path: o.path, name: o.name, view: o.view, result: o.result, edited: false, from: o.from })),
  ]);
  const branched = $derived(lines.length > 1);
  const lineOrder = $derived(linePaths.map((p) => pathKey(p)));
  const placeOf = (key: string) => Math.max(0, lineOrder.indexOf(key));
  const lay = $derived(layOut(tree));
  const jets = $derived(jetsOf(lines, readings, lay));
  const marks = $derived(marksOf(lines, lay));
  const chosen = (m: Mark) => m.line.edited && JSON.stringify(m.selection) === JSON.stringify(selection);
  /** The open coupling, wye or nozzle: the part with the grips. */
  const open = $derived(marks.find((m) => m.index > 0 && chosen(m)) ?? null);

  // Each model's own drawing arrives in its own chunk; until then its nozzle is a plain one.
  let arts = $state.raw<ReadonlyMap<string, NozzleArt>>(new Map());
  $effect(() => {
    for (const { nozzle } of lay.nozzles) {
      const spec = artSpecOf(nozzle);
      if (spec && !untrack(() => arts.has(spec))) void loadNozzleArt(spec).then((art) => { if (art) arts = new Map([...arts, [spec, art]]); });
    }
  });

  /** Metres between two numbers on the road, in whole tens of the person's unit. */
  const ruler = $derived.by(() => {
    const step = u.length === "ft" ? 50 : 10;
    return { stepM: u.from(step, "m"), text: Array.from({ length: 81 }, (_, i) => `${i * step} ${u.length}`) };
  });

  /* ---------------------------------------------------------- the camera */

  const wanted = $derived([
    ...TRUCK_CORNERS,
    ...lay.couplings.map((c) => c.at),
    ...lay.nozzles.map((n) => ({ ...n.at, y: n.at.y + 2.2 })),
    ...lay.pads.flatMap((p) => [p.x0, p.x1].flatMap((x) => [{ x, y: Math.max(0, p.topM), z: p.z1 }, { x, y: p.topM, z: (p.z0 + p.z1) / 2 }])),
    // A phone opens on the lay and the start of its streams; a computer has room for where the water lands.
    ...[...jets.values()].flatMap(({ stream }) => (phone ? [stream.points[Math.floor(stream.points.length * 0.3)]] : [stream.land, stream.top])),
  ]);
  /** From behind the truck, on the side of its pump: the lay is near and its streams go away. The narrower the picture, the more along the street. */
  const home = () => ({ yawDeg: -30 - Math.max(0, Math.min(24, (1.9 - width / height) * 18)), pitchDeg: 23 });
  const camera = createStreetCamera({
    view: () => size,
    lay: () => wanted,
    insets: () => (phone ? { left: 18, right: 18, top: 62, bottom: 14 } : { left: 34, right: 40, top: 96, bottom: 26 }),
    home,
    resetKey: () => resetKey,
    fitSignal: () => fitSignal,
    still: () => calm.current,
  });
  const orbit = $derived(camera.orbit);
  const project = $derived(projector(orbit, size));

  /* ---------------------------------------- the picture and what is on it */

  const picture = createPicture(() => canvas);
  const labels = createLabels({
    view: () => size,
    orbit: () => orbit,
    project: () => project,
    lay: () => lay,
    lines: () => lines,
    marks: () => marks,
    jets: () => jets,
    readings: () => readings,
    chosen,
    colourOf: (line) => (branched ? lineColor(placeOf(line.key)) : null),
    floorM: () => floorM,
    phone: () => phone,
    still: () => calm.current,
    all: () => showGauges,
    holding: () => hand.grip !== null,
  });
  const { inView } = labels;

  /** The same part opens as in the side view; one of another line makes that line the edited one. */
  function choose({ line, selection: s }: Hit) {
    if (line.edited) onSelect(s);
    else onPick?.(line.path, s);
  }
  let menu = $state<{ target: Target; x: number; y: number } | null>(null);
  const hand = createHand({
    box: () => box,
    view: () => size,
    camera,
    project: () => project,
    lay: () => lay,
    lines: () => lines,
    marks: () => marks,
    spots: () => labels.spots,
    floorM: () => floorM,
    phone: () => phone,
    chosen,
    armed: () => armed !== null,
    onDisarm: () => (armed = null),
    onChoose: choose,
    onEmpty: () => onTapEmpty?.(),
    onMenu(hit, at) {
      if (hit) choose(hit);
      void tick().then(() => (menu = { target: hit?.selection ?? { kind: "line" }, ...at }));
    },
    onIntent: (intent) => onIntent(intent),
    onTakeBack: (drag) => onTakeBack(drag),
  });

  $effect(() => { if (width) picture.stage?.resize(size); });
  $effect(() => {
    if (!picture.stage || !picture.street || !width) return;
    picture.street.see(orbit, size);
    picture.stage.look(orbit);
  });
  $effect(() => {
    const { hovered } = hand;
    picture.street?.show({
      lay, night, floorM, ruler, phone, arts, jets,
      water: waterIn(lines, readings, lay),
      spills: spillsOf(lay, outletFlows),
      gear: gearOf(lines),
      tapes: new Map(branched ? lines.map((l) => [l.view.nozzleId, placeOf(l.key)]) : []),
      chosenHose: selection?.kind === "section" ? selection.id : null,
      hoveredHose: hovered?.selection.kind === "section" ? hovered.selection.id : null,
      still: calm.current,
    });
  });

  /** The held part as it is now, and what its tags say. */
  const held = $derived.by(() => {
    if (!hand.grip) return null;
    const { kind, mark: { key } } = hand.grip;
    const [mark, hose] = [marks.find((m) => m.key === key), lay.hoses.find((h) => h.id === key)];
    if (!mark || !hose) return null;
    const spare = hose.runM < tautRunM(hose.lengthM, hose.to.y - hose.from.y) - 0.3;
    return {
      mark,
      text: kind === "height" ? standsAt(mark.at.y, floorM, u) : `${lengthText(hose.runM, u)}, ${headingText(hose.headingDeg)}`,
      hose: `Manguera ${lengthText(hose.lengthM, u)}${spare ? ", con sobra" : ""}`,
    };
  });

  /* -------------------------------------------------------------- pieces */

  let toast = $state("");
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function say(text: string) {
    toast = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = ""), 2500);
  }

  // Tap-then-tap, as in the side view: a piece goes back after one placement; the eraser stays picked.
  let armed = $state<PieceId | null>(null);
  $effect(() => {
    if (selection) untrack(() => (armed = null));
  });
  const spots = $derived(armed ? spotsIn(armed, lines, tree, lay, project, 1 / scaleAt(orbit, size)) : []);
  async function pick(piece: PieceId | null) {
    if (piece) onDeselect();
    armed = piece;
    await tick();
    if (spots.length && !spots.some((s) => inView(s))) camera.showWhole(orbit);
  }
  function hitSpot(s: StreetSpot) {
    if (!armed) return;
    if (s.blocked) return say(s.blocked);
    const piece = armed;
    if (isAdding(piece)) armed = null;
    onIntent({ kind: "place", piece, spot: s.spot, line: s.line.path });
    say(s.label);
  }
  /** Delete removes the open part, by the same rules as the drawer's `Quitar`. */
  function removeOpen() {
    if (!selection || armed || hand.grip) return;
    const { spot, label, blocked } = removalFor(selection, view, tree);
    if (blocked !== null) return say(blocked);
    if (!spot) return;
    onIntent({ kind: "place", piece: "eraser", spot, line: view.path });
    say(label);
  }

  /* --------------------------------------------------------------- tools */

  let following = $state(false);
  function pointOf(s: Selection): Vec3 | null {
    if (s.kind === "pump") return { x: -5, y: 1.4, z: 0 };
    if (s.kind === "nozzle") return lay.nozzles.find((n) => n.id === s.id)?.hands ?? null;
    if (s.kind === "joint") return lay.couplings.find((c) => c.id === s.id)?.at ?? null;
    const path = lay.hoses.find((h) => h.id === s.id)?.path;
    return path ? path[path.length >> 1] : null;
  }
  // `Seguir lo elegido`: the camera keeps the open part in the middle.
  $effect(() => {
    if (!following || hand.grip) return;
    const at = pointOf(selection ?? { kind: "pump" });
    if (at) untrack(() => camera.go({ ...orbit, target: at }));
  });
  /** Over the followed crew's shoulder, looking where its stream goes. */
  function behindNozzle() {
    const n = lay.nozzles.find((one) => one.id === view.nozzleId) ?? lay.nozzles[0];
    if (!n) return;
    const r = (n.headingDeg * Math.PI) / 180;
    camera.go({
      target: { x: n.at.x + 5 * Math.cos(r), y: n.at.y + 1.6, z: n.at.z + 5 * Math.sin(r) },
      yawDeg: (Math.atan2(-Math.cos(r), -Math.sin(r)) * 180) / Math.PI + 14, pitchDeg: 14, distanceM: 18,
    });
  }
  const PLACES = [
    { name: "La esquina", go: () => camera.showWhole(home()) },
    { name: "El frente", go: () => camera.showWhole({ yawDeg: 0, pitchDeg: 8 }) },
    { name: "Arriba", go: () => camera.showWhole({ yawDeg: 0, pitchDeg: 89 }) },
    { name: "El pitón", go: behindNozzle },
  ];
  /** What `Vista` and `Agregar pieza` in the drawer read and work. */
  export const tools: CanvasTools = {
    get zoomPct() { return Math.round((scaleAt(orbit, size) / PX_PER_M) * 100); },
    zoomBy: (factor) => camera.zoom(1 / factor),
    showWhole: () => camera.showWhole(orbit),
    showSelection() {
      const at = selection && pointOf(selection);
      if (at) camera.go({ ...orbit, target: at, distanceM: Math.min(orbit.distanceM, 24) });
    },
    get following() { return following; },
    set following(on) { following = on; },
    pick: (piece) => void pick(piece),
    space: {
      places: PLACES,
      headingOf(id) {
        const hose = lay.hoses.find((h) => h.id === id);
        return hose ? { deg: hose.headingDeg, chosen: hose.turned } : null;
      },
    },
  };

  function keys(e: KeyboardEvent) {
    const t = e.target as Element;
    if (document.querySelector("dialog[open]") || t.closest("input, textarea, select, [contenteditable]")) return;
    if (e.key === "Escape" && (hand.grip || armed)) {
      // Before the page closes the open part: first what is in the hand.
      e.stopImmediatePropagation();
      if (hand.grip) hand.letGo(true);
      else armed = null;
    } else if (e.key === "Delete" || e.key === "Backspace") {
      if (selection) e.preventDefault();
      removeOpen();
    } else if (e.ctrlKey || e.metaKey || e.altKey || !box?.contains(t)) return;
    else if (e.key === "+" || e.key === "=") camera.zoom(1 / 1.25);
    else if (e.key === "-") camera.zoom(1.25);
    else if (e.key === "0") camera.showWhole(orbit);
    else if (t === box && e.key.startsWith("Arrow")) {
      e.preventDefault();
      const [dx, dy] = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] }[e.key]!;
      camera.turn(dx, dy);
    }
  }
  $effect(() => {
    // Ahead of the page's own Esc.
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  });

  /* --------------------------------------------------------------- words */

  const stopLabel = (m: Mark) => {
    if (m.index === 0) return "Bomba: Enter la abre";
    const name = m.end ? (branched ? `Pitón de ${m.line.name}` : "Pitón") : jointName(m.line.view.line, m.index, m.line.view.junctions);
    return `${name}: Enter lo abre${m.line.edited ? ", las flechas lo mueven y con Mayús lo giran" : ""}`;
  };
  const stopText = (m: Mark) => {
    const s = m.index ? m.line.view.line.sections[m.index - 1] : null;
    return s ? `${u.l(s.lengthM)} ${u.length} de largo, ${u.l(m.at.y)} ${u.length} de altura` : "En el camión";
  };
  const poly = (points: readonly ScreenPoint[]) => points.filter((p) => p.depthM > 0.5).map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");
</script>

<svelte:window onpointermove={hand.move} onpointerup={hand.up} onpointercancel={hand.up} />

<div class="scene on-street" class:phone>
  <!-- The picture; its parts are the buttons drawn over it. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    class="view"
    class:grabbing={hand.grabbing}
    class:over={!!hand.hovered}
    class:holds={!!hand.grip || !!hand.hovered?.mark?.index}
    class:away={picture.away}
    role="application"
    aria-label="La tendida en 3D: arrastra para girar, dos dedos o la rueda acercan"
    tabindex="0"
    bind:this={box}
    bind:clientWidth={width}
    bind:clientHeight={height}
    onpointerdown={hand.down}
    oncontextmenu={(e) => e.preventDefault()}
    onpointerleave={hand.leave}
  >
    {#key picture.attempt}<canvas bind:this={canvas} aria-hidden="true"></canvas>{/key}
    {#if width && !picture.trouble}
      <svg {width} {height} class:settling={labels.settling}>
        {#if hand.grip}{#each hand.grip.was as path, i (i)}<path class="was" d={poly(path.map(project))} />{/each}{/if}
        {#if labels.floorBar}
          <path class="floor-bar" d={labels.floorBar.d} />
          {#each labels.floorBar.tags as t (t.text)}<StreetTag {...t} />{/each}
        {/if}

        <!-- Posts first, so that no post crosses a plate. -->
        {#each labels.plates as p (p.mark.key)}
          {@const foot = p.y + p.box.h / 2}
          {@const top = p.spot.y - (p.on && p.mark.index > 0 ? (phone ? 13 : 17) : 6)}
          {#if top > foot}<line class="post" x1={p.spot.x} y1={foot} x2={p.spot.x} y2={top} />{/if}
        {/each}
        {#each marks as m (m.key)}
          {@const at = labels.spots.get(m.key)}
          {@const on = chosen(m)}
          {#if inView(at, 10)}
            <g
              class="stop"
              class:on
              class:over={JSON.stringify(hand.hovered?.selection) === JSON.stringify(m.selection)}
              role="slider"
              tabindex="0"
              aria-label={stopLabel(m)}
              aria-valuenow={m.at.y}
              aria-valuetext={stopText(m)}
              transform={`translate(${at.x} ${at.y})`}
              onkeydown={(e) => hand.key(e, m)}
            >
              {#if !(m === open || (m.wye && !on))}<circle class="ring" r={phone ? 5.5 : 6.5} />{/if}
              <circle class="focus" r="20" />
            </g>
          {/if}
        {/each}
        {#each lay.hoses as h, i (h.id)}
          {@const at = project(h.path[h.path.length >> 1])}
          {@const line = lines.find((l) => l.view.line.sections.some((s) => s.id === h.id))}
          {#if line && inView(at)}
            <circle
              class="focus"
              cx={at.x}
              cy={at.y}
              r="16"
              role="button"
              tabindex="0"
              aria-label={`${branched ? `${line.name}, ` : ""}Tramo ${i + 1}: ${lengthText(h.lengthM, u)}, ${headingText(h.headingDeg)}`}
              onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose({ line, selection: { kind: "section", id: h.id } }); } }}
            />
          {/if}
        {/each}

        {#if !armed}{#each labels.reaches as r (r.id)}<StreetTag x={r.x} y={r.y} text={r.text} kind="water" dot={r.dot} />{/each}{/if}
        {#each labels.plates as p (p.mark.key)}
          <g class="plate" style:transform={`translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`}><StreetSign value={p.value} unit={u.pressure} size={labels.signPx} rows={p.rows} on={p.on} warn={p.warn} /></g>
        {/each}

        <!-- The open part's grips: over the ground, and up. -->
        {#if open && inView(labels.spots.get(open.key), 20)}
          {@const at = labels.spots.get(open.key)!}
          {@const r = phone ? 13 : 17}
          {@const side = at.x > width - 90 ? -1 : 1}
          <g class="grip" data-own role="presentation" transform={`translate(${at.x} ${at.y})`} onpointerdown={(e) => hand.grab(e, open, "ground")}>
            <circle class="hit" r="23" />
            {#if hand.grip?.kind === "ground"}<circle class="halo" r={r + 8} />{/if}
            <circle class="body" {r} />
            <path class="arrows" transform={`scale(${r / 16})`} d="M0 -10.5V10.5M-10.5 0H10.5M-3.2 -7.3L0 -10.5L3.2 -7.3M-3.2 7.3L0 10.5L3.2 7.3M-7.3 -3.2L-10.5 0L-7.3 3.2M7.3 -3.2L10.5 0L7.3 3.2" />
          </g>
          <g class="grip" data-own role="presentation" transform={`translate(${at.x + side * (phone ? 47 : 48)} ${at.y})`} onpointerdown={(e) => hand.grab(e, open, "height")}>
            <rect class="hit" x="-23" y="-28" width="46" height="56" />
            {#if hand.grip?.kind === "height"}<rect class="halo" x={-r * 0.8 - 7} y={-r * 1.3 - 7} width={r * 1.6 + 14} height={r * 2.6 + 14} rx={r} />{/if}
            <rect class="body" x={-r * 0.8} y={-r * 1.3} width={r * 1.6} height={r * 2.6} rx={r * 0.8} />
            <path class="arrows" transform={`scale(${r / 16})`} d="M0 -14V14M-4.4 -9.6L0 -14L4.4 -9.6M-4.4 9.6L0 14L4.4 9.6" />
          </g>
        {/if}

        <!-- While a part is held: where it is, and its hose. On a phone the finger covers what is under it, so they go over the sign. -->
        {#if held}
          {@const at = labels.spots.get(held.mark.key)!}
          {@const half = tagWidth(held.text) / 2}
          {@const plate = labels.plates.find((p) => p.mark.key === held.mark.key)}
          {@const y = phone && plate ? plate.y - plate.box.h / 2 - 20 : at.y + 42}
          {@const x = Math.max(half + 6, Math.min(width - half - 6, phone ? at.x : at.x + 20 + half))}
          <StreetTag {x} {y} text={held.text} kind="held" />
          {#if hand.constrained}<StreetTag {x} y={y + (phone ? -30 : 30)} text="Límite de manguera" kind="warn" />
          {:else if !phone}<StreetTag {x} y={y + 30} text={held.hose} kind="light" />{/if}
        {/if}

        <!-- Where the picked piece can go, over everything. -->
        {#each spots as s (s.key)}
          {#if s.from}<line class="spot-leader" x1={s.from.x} y1={s.from.y} x2={s.x} y2={s.y} />{/if}
          <g
            class="spot"
            class:blocked={s.blocked !== null}
            data-own
            transform={`translate(${s.x} ${s.y})`}
            role="button"
            tabindex="0"
            aria-label={s.blocked ? `${s.label}: ${s.blocked}` : s.label}
            onclick={() => hitSpot(s)}
            onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); hitSpot(s); } }}
          >
            <title>{s.blocked ?? s.label}</title>
            <circle class="spot-hit" r="22" />
            {#if branched}<circle class="spot-line" r="17" style:stroke={lineColor(placeOf(s.line.key))} />{/if}
            <circle class="spot-ring" r="13" />
            <path class="spot-mark" d="M -6 0 L 6 0 M 0 -6 L 0 6" />
          </g>
        {/each}
      </svg>
    {/if}
  </div>

  {#if picture.trouble}
    <div class="sorry" role="status">
      <p>{picture.trouble === "lost" ? "La vista 3D se detuvo." : "Este navegador no puede dibujar la vista 3D."}</p>
      <div>
        {#if picture.trouble === "lost"}<button type="button" class="st-pill" onclick={picture.retry}>Reintentar</button>{/if}
        <button type="button" class="st-pill" onclick={onFlat}>Volver a Tendida</button>
      </div>
    </div>
  {/if}
  <StreetNotes {armed} {toast} onCancel={() => (armed = null)} />
</div>

{#if menu}
  <ContextMenu target={menu.target} x={menu.x} y={menu.y} {scenario} {view} {tree} requiredPsi={result.requiredPumpPressurePsi} {onIntent} onClose={() => (menu = null)} />
{/if}

<style>
  .scene { position: relative; height: 100%; overflow: hidden; background: var(--street-sky); }
  .view { position: absolute; inset: 0; overflow: hidden; touch-action: none; overscroll-behavior: contain; cursor: grab; outline: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .view.over { cursor: pointer; }
  .view.holds { cursor: move; }
  .view.grabbing { cursor: grabbing; }
  .view:focus-visible::after { content: ""; position: absolute; inset: 3px; border: 3px solid var(--street-water); border-radius: 4px; pointer-events: none; }
  canvas { display: block; width: 100%; height: 100%; }
  .away canvas { visibility: hidden; }
  svg { position: absolute; inset: 0; pointer-events: none; }
  .plate { will-change: transform; }
  .settling .plate { transition: transform 0.18s ease; }
  .post { stroke: var(--ink); stroke-width: 3; }
  .was { fill: none; stroke: var(--ink); stroke-width: 2.4; stroke-dasharray: 7 5; }
  .floor-bar { fill: none; stroke: var(--ink); stroke-width: 2.2; }
  .ring { fill: var(--surface); stroke: var(--ink); stroke-width: 3; }
  .stop.on .ring { fill: var(--ink); }
  .stop.over .ring { stroke-width: 5; }
  .stop, .focus { outline: none; }
  .focus { fill: none; stroke: transparent; stroke-width: 3; }
  .stop:focus-visible .focus, circle.focus:focus-visible { stroke: var(--street-water); }
  .grip { cursor: grab; pointer-events: auto; touch-action: none; }
  .grip:active { cursor: grabbing; }
  .grip .hit, .spot-hit { fill: transparent; }
  .grip .body { fill: var(--ink); stroke: var(--surface); stroke-width: 2.5; }
  .halo { fill: var(--ink); opacity: 0.28; }
  .arrows { fill: none; stroke: var(--surface); stroke-width: 2.3; stroke-linecap: round; stroke-linejoin: round; }
  .spot { cursor: pointer; outline: none; pointer-events: auto; }
  .spot-line { fill: none; stroke-width: 3; }
  .spot-ring { fill: var(--accent); stroke: var(--surface); stroke-width: 2.5; }
  .spot-mark { stroke: var(--surface); stroke-width: 2.6; stroke-linecap: round; fill: none; pointer-events: none; }
  .spot.blocked .spot-ring { fill: var(--muted); opacity: 0.45; }
  .spot:not(.blocked) .spot-ring { animation: spot 1.4s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
  .spot:hover:not(.blocked) .spot-ring, .spot:focus-visible .spot-ring { stroke: var(--ink); }
  .spot-leader { stroke: var(--accent); stroke-width: 1.5; stroke-dasharray: 3 3; }
  @keyframes spot { 50% { transform: scale(1.15); } }
  .sorry { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 16px; text-align: center; font-size: 19px; font-weight: 600; background: var(--street-sky); }
  .sorry p { margin: 0; }
  .sorry div { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  @media (prefers-reduced-motion: reduce) {
    .spot .spot-ring { animation: none; }
    .settling .plate { transition: none; }
  }
</style>

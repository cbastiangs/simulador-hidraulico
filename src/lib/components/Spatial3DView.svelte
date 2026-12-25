<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import type { ScenarioNozzle } from "$hydraulics/scenario.ts";
  import { jetFrom } from "$lib/canvas/jet.ts";
  import { particles } from "$lib/canvas/layout.ts";
  import { HANDS } from "$lib/canvas/street-equipment.ts";
  import StreetTag from "$lib/canvas/StreetTag.svelte";
  import { tagWidth } from "$lib/canvas/tag.svelte.ts";
  import { u } from "$lib/display-units.svelte.ts";
  import { fireRoomOf, footprint, hoseAlong, standing, storeysOf, streamTo, hides } from "$lib/geometry/building3d.ts";
  import { direction, type Vec3 } from "$lib/geometry/hose3d.ts";
  import { eyeOf, frame, projector, type ScreenPoint } from "$lib/geometry/orbit.ts";
  import { PX_PER_M } from "$lib/geometry/world.ts";
  import { artSpecOf, loadNozzleArt } from "$lib/nozzle-art/index.ts";
  import type { NozzleArt } from "$lib/nozzle-art/types.ts";
  import { CUT_M } from "$lib/street3d/building.ts";
  import { createStreetCamera } from "$lib/street3d/camera.svelte.ts";
  import { createPicture } from "$lib/street3d/picture.svelte.ts";
  import { createSection, outletOf } from "$lib/street3d/section.ts";
  import Sorry from "$lib/street3d/Sorry.svelte";
  import { createTurning } from "$lib/street3d/turn.svelte.ts";
  import { pointOnWall, type Point2D, type Point3D, type RouteEvaluation, type SpatialPlanPreset, type SpatialWall } from "../../model/spatial.ts";
  import { viewPrefs } from "../../state/prefs.svelte.ts";

  // `Corte 3D` (UX.md §11, "The building"): the building of `Planta 2D` in
  // space, on the renderer, camera and gestures of the 3D street. It works out
  // nothing: the route, what it crosses, where the stream ends, the smoke and
  // the fire are given. A door or a window opens and shuts here as on the plan.
  let { preset, walls, route, nozzleAt, nozzle, hoseIn, flowGpm, pressurePsi, aimDeg, stream, smoke, fireKw, onToggle, onPlan }: {
    preset: SpatialPlanPreset;
    walls: readonly SpatialWall[];
    route: RouteEvaluation;
    /** Where the route ends: the crew's place. */
    nozzleAt: Point3D;
    nozzle: ScenarioNozzle;
    hoseIn: number;
    flowGpm: number;
    pressurePsi: number;
    /** On the plan: 0 along the street, 90 towards the road. */
    aimDeg: number;
    stream: { end: Point2D; distanceM: number; blockedByWall: boolean };
    /** Where the smoke starts over the floor of the fire room, and its heat. */
    smoke: { fromM: number; tempC: number };
    fireKw: number;
    onToggle: (wallId: string, openingId: string) => void;
    /** Back to the plan: the way out when a browser cannot draw this. */
    onPlan: () => void;
  } = $props();

  let box: HTMLDivElement | undefined = $state();
  let canvas: HTMLCanvasElement | undefined = $state();
  let width = $state(0);
  let height = $state(0);
  const size = $derived({ width, height });
  const phone = $derived(width < 560);
  const dark = new MediaQuery("(prefers-color-scheme: dark)", false);
  const calm = new MediaQuery("(prefers-reduced-motion: reduce)", false);
  const night = $derived(viewPrefs.theme === "auto" ? dark.current : viewPrefs.theme === "dark");
  let cutWalls = $state(true);
  let showSmoke = $state(true);

  /* --------------------------------------------------- the route in space */

  const room = $derived(fireRoomOf(preset));
  const storeys = $derived(storeysOf(preset, walls));
  /** Water gets there only by a route that a hose can take. */
  const flows = $derived(route.valid && flowGpm > 0);
  const crew = $derived.by(() => {
    const at = standing(preset, nozzleAt);
    const d = direction(aimDeg);
    const hands = { x: at.x + d.x * HANDS.x, y: at.y + HANDS.y, z: at.z + d.z * HANDS.x };
    const tip = { x: hands.x + d.x * 0.3, y: hands.y + 0.04, z: hands.z + d.z * 0.3 };
    const arc = flows ? streamTo(tip, stream.end, nozzle.aimDeg, { floorM: at.y, heightM: room.heightM }, stream.blockedByWall) : null;
    const [p, q] = arc?.points ?? [tip, tip];
    return { at, hands, arc, pitchDeg: arc ? (Math.atan2(q.y - p.y, Math.hypot(q.x - p.x, q.z - p.z)) * 180) / Math.PI : 6 };
  });
  const jet = $derived.by(() => {
    if (!crew.arc) return null;
    const { weakness, gapM, seconds } = jetFrom(nozzle, flowGpm, pressurePsi);
    return { stream: crew.arc, weakness, pattern: nozzle.design === "fog" ? nozzle.pattern : 0, flow: { gapM, seconds, stream: "jet", cycles: 0 } };
  });
  const reaches = $derived(route.shortageM < 0.01);
  const path = $derived(hoseAlong(preset, route.installedPolyline, {
    outlet: outletOf(preset),
    ...(reaches ? { hands: { at: crew.hands, pitchDeg: crew.pitchDeg, headingDeg: aimDeg } } : {}),
  }));
  const missing = $derived(reaches ? [] : hoseAlong(preset, route.shortagePolyline));
  const water = $derived.by(() => {
    if (!flows) return undefined;
    const { gapPx, seconds } = particles(hoseIn, flowGpm);
    return { gapM: gapPx / PX_PER_M, seconds, stream: "hose", cycles: 0 };
  });

  let art = $state.raw<{ spec: string; art: NozzleArt } | null>(null);
  $effect(() => {
    const spec = artSpecOf(nozzle);
    if (spec) void loadNozzleArt(spec).then((loaded) => { if (loaded) art = { spec, art: loaded }; });
  });

  /* ---------------------------------------------------------- the camera */

  const corners = ({ x0, x1, z0, z1 }: ReturnType<typeof footprint>, low: number, high: number) =>
    [x0, x1].flatMap((x) => [z0, z1].flatMap((z) => [{ x, y: low, z }, { x, y: high, z }]));
  const wanted = $derived([...corners(footprint(preset), 0, room.floorZ + room.heightM), { ...outletOf(preset), x: preset.truck.outletX - (phone ? 1 : 3) }]);
  const insets = $derived(phone ? { left: 8, right: 8, top: 52, bottom: 12 } : { left: 22, right: 22, top: 40, bottom: 20 });
  /** From the side of the truck's rear: its hose is in front of it, and it is out of the way. A narrow picture looks further down, to fill its height. */
  const home = () => ({ yawDeg: 32, pitchDeg: phone ? 46 : 34 });
  const camera = createStreetCamera({
    view: () => size, lay: () => wanted, insets: () => insets, home, resetKey: () => preset.id, fitSignal: () => 0, still: () => calm.current,
  });
  const orbit = $derived(camera.orbit);
  const project = $derived(projector(orbit, size));
  const turning = createTurning({ box: () => box, camera, onTap: () => false });
  const PLACES = [
    { name: "La esquina", go: () => camera.showWhole(home()) },
    { name: "El frente", go: () => camera.showWhole({ yawDeg: 0, pitchDeg: 16 }) },
    { name: "El fuego", go: () => {
      const { x, y, widthM, depthM, floorZ, heightM } = room;
      const all = footprint(preset);
      camera.go(frame(corners({ x0: x, x1: x + widthM, z0: y, z1: y + depthM }, floorZ, floorZ + heightM), size, x + widthM / 2 > (all.x0 + all.x1) / 2 ? 28 : -28, 36, insets));
    } },
    { name: "Arriba", go: () => camera.showWhole({ yawDeg: 0, pitchDeg: 89 }) },
  ];

  /* --------------------------------------------------------- the picture */

  const picture = createPicture(() => canvas, createSection);
  $effect(() => { if (width) picture.stage?.resize(size); });
  $effect(() => {
    if (!picture.stage || !picture.scene || !width) return;
    picture.scene.see(orbit, size);
    picture.stage.look(orbit);
  });
  $effect(() => {
    picture.scene?.show({
      preset, storeys, cutWalls, jet, fireKw, night, phone,
      hose: { path, diameterIn: hoseIn, flow: water },
      crew: { nozzle, art: art && art.spec === artSpecOf(nozzle) ? art.art : null, tape: null, at: crew.at, hands: crew.hands, headingDeg: aimDeg, aimDeg: crew.pitchDeg, diameterIn: hoseIn },
      smoke: showSmoke ? smoke : null,
      still: calm.current,
    });
  });

  /* -------------------------------------------------------- what it says */

  /** Doors and windows, as buttons where they are; over the cut of a wall that is cut. */
  const openings = $derived.by(() => {
    const eye = eyeOf(orbit);
    return storeys.flatMap((s) => s.openings.map((o) => {
      const at = pointOnWall(s.wall, (o.tStart + o.tEnd) / 2);
      const middle = (o.sillM + o.soffitM) / 2;
      return { o, wallId: s.wall.id, p: project({ x: at.x, y: s.floorM + (cutWalls && hides(s, eye) ? Math.min(CUT_M, middle) : middle), z: at.y }) };
    })).filter(({ p }) => p.depthM > 1);
  });
  /** The drawn hose where it goes over a place of the plan. */
  const onHose = (p: Point2D) => [...path, ...missing].reduce((a, b) => (Math.hypot(b.x - p.x, b.z - p.y) < Math.hypot(a.x - p.x, a.z - p.y) ? b : a));
  const CROSSES = { "intact-wall": "Cruza un muro", "closed-door": "Puerta cerrada", "window-barrier": "Cruza una ventana" } as const;
  /** What is wrong first; each goes up until it covers no button and none before it. */
  const tags = $derived.by(() => {
    const said: { text: string; kind: "" | "light" | "warn"; at: Vec3; upM: number }[] = [
      ...route.crossings.slice(0, 3).map((c) => ({ text: CROSSES[c.kind], kind: "warn" as const, at: onHose(c.point), upM: 1.4 })),
      ...(missing.length ? [{ text: `Faltan ${u.l(route.shortageM, 1)} ${u.length}`, kind: "warn" as const, at: missing[missing.length >> 1], upM: 0.6 }] : []),
      { text: flows ? `Pitón · ${u.q(flowGpm, 0)} ${u.flow}` : "Pitón", kind: "", at: crew.at, upM: 2.15 },
      ...(showSmoke ? [{ text: `Humo desde ${u.l(smoke.fromM, 1)} ${u.length} · ${Math.round(smoke.tempC)} °C`, kind: "light" as const, at: { x: room.x + room.widthM / 2, y: room.floorZ, z: room.y + room.depthM / 2 }, upM: room.heightM + 0.3 }] : []),
    ];
    const placed: { text: string; kind: "" | "light" | "warn"; x: number; y: number; half: number }[] = [];
    const taken = openings.map(({ p }) => ({ x: p.x, y: p.y, half: phone ? 11 : 14, tall: phone ? 11 : 14 }));
    for (const { text, kind, at, upM } of said) {
      const p = project({ ...at, y: at.y + upM });
      const half = tagWidth(text) / 2;
      if (p.depthM < 1 || p.x < 0 || p.x > width || p.y < 0 || p.y > height) continue;
      const x = Math.max(half + 4, Math.min(width - half - 4, p.x));
      let y = Math.min(height - 17, p.y - 13);
      for (let on; (on = taken.find((q) => Math.abs(q.x - x) < q.half + half + 3 && Math.abs(q.y - y) < q.tall + 14)); ) y = on.y - on.tall - 15;
      placed.push({ text, kind, x, y: Math.max(17, y), half });
      taken.push({ x, y, half, tall: 13 });
    }
    return placed;
  });
  const poly = (points: readonly ScreenPoint[]) => points.filter((p) => p.depthM > 0.5).map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");
</script>

<svelte:window onpointermove={turning.move} onpointerup={turning.up} onpointercancel={turning.up} />

<div class="view3d">
  <div class="bar">
    <div class="group" role="group" aria-label="Mirar desde">
      {#each PLACES as { name, go } (name)}<button type="button" class="cbtn" onclick={go}>{name}</button>{/each}
    </div>
    <div class="group">
      <button type="button" class="cbtn" class:on={cutWalls} aria-pressed={cutWalls} onclick={() => (cutWalls = !cutWalls)}>Muros cortados</button>
      <button type="button" class="cbtn" class:on={showSmoke} aria-pressed={showSmoke} onclick={() => (showSmoke = !showSmoke)}>Humo</button>
      <button type="button" class="cbtn sq" aria-label="Acercar" onclick={() => camera.zoom(1 / 1.25)}>+</button>
      <button type="button" class="cbtn sq" aria-label="Alejar" onclick={() => camera.zoom(1.25)}>−</button>
    </div>
  </div>

  <div class="scene on-street" class:phone>
    <!-- The picture; what can be touched on it are the buttons drawn over it. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      class="view"
      class:grabbing={turning.grabbing}
      class:away={picture.away}
      role="application"
      aria-label="El edificio en 3D: arrastra para girar, dos dedos o la rueda acercan"
      tabindex="0"
      bind:this={box}
      bind:clientWidth={width}
      bind:clientHeight={height}
      onpointerdown={turning.down}
      onkeydown={turning.key}
      oncontextmenu={(e) => e.preventDefault()}
    >
      {#key picture.attempt}<canvas bind:this={canvas} aria-hidden="true"></canvas>{/key}
      {#if width && !picture.trouble}
        <svg {width} {height}>
          {#if missing.length}<path class="missing under" d={poly(missing.map(project))} /><path class="missing" d={poly(missing.map(project))} />{/if}
          {#each openings as { o, wallId, p } (o.id)}
            <g
              class="opening"
              class:shut={!o.open}
              data-own
              role="button"
              tabindex="0"
              aria-label={`${o.open ? "Cerrar" : "Abrir"}: ${o.label}`}
              transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}
              onclick={() => onToggle(wallId, o.id)}
              onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(wallId, o.id); } }}
            >
              <title>{o.open ? "Cerrar" : "Abrir"}: {o.label}</title>
              <circle class="hit" r="22" />
              <circle class="body" r={phone ? 9.5 : 12} />
              <text y={phone ? 4.5 : 5.5}>{o.kind === "door" ? "P" : "V"}</text>
            </g>
          {/each}
          {#each tags as t (t.text)}<StreetTag x={t.x} y={t.y} text={t.text} kind={t.kind} />{/each}
        </svg>
      {/if}
    </div>
    {#if picture.trouble}<Sorry trouble={picture.trouble} onRetry={picture.retry} back={{ text: "Volver a Planta 2D", go: onPlan }} />{/if}
  </div>

  <p class="hint">
    Arrastra para girar · dos dedos o la rueda acercan · toca <b>P</b> o <b>V</b> para abrir o cerrar una puerta o una ventana.
  </p>
</div>

<style>
  .view3d { display: grid; gap: 8px; }
  .bar { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; }
  .group { display: flex; flex-wrap: wrap; gap: 4px; }
  .cbtn {
    min-height: 44px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: 12px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .cbtn.sq { min-width: 44px; padding: 0; font-size: 16px; }
  .cbtn.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .scene { position: relative; height: min(clamp(320px, 58vh, 620px), 100vw); border-radius: var(--radius-sm); overflow: hidden; background: var(--street-sky); }
  .view { position: absolute; inset: 0; overflow: hidden; touch-action: none; overscroll-behavior: contain; cursor: grab; outline: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .view.grabbing { cursor: grabbing; }
  .view:focus-visible::after { content: ""; position: absolute; inset: 3px; border: 3px solid var(--street-water); border-radius: 4px; pointer-events: none; }
  canvas { display: block; width: 100%; height: 100%; }
  .away canvas { visibility: hidden; }
  svg { position: absolute; inset: 0; pointer-events: none; }
  .missing { fill: none; stroke: var(--street-warn); stroke-width: 5; stroke-dasharray: 11 8; }
  .missing.under { stroke: var(--ink); stroke-width: 8; stroke-dasharray: none; opacity: 0.55; }
  .opening { cursor: pointer; outline: none; pointer-events: auto; }
  .opening .hit { fill: transparent; }
  .opening .body { fill: var(--surface); stroke: var(--ink); stroke-width: 2.5; }
  .opening text { fill: var(--ink); font-size: 15px; font-weight: 700; text-anchor: middle; }
  .phone .opening text { font-size: 12px; }
  .opening.shut .body { fill: var(--ink); stroke: var(--surface); }
  .opening.shut text { fill: var(--surface); }
  .opening:hover .body, .opening:focus-visible .body { stroke: var(--street-water); stroke-width: 4; }
  .hint { margin: 0; font-size: 12px; color: var(--muted); }
  .hint b { color: var(--ink); }
</style>

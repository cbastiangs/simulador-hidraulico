<script lang="ts">
  import { Tween } from "svelte/motion";
  import type { ScenarioNozzle } from "$hydraulics/scenario.ts";
  import { anatomyOf } from "$lib/nozzle-anatomy.ts";
  import { artSpecOf, watchNozzleArt } from "$lib/nozzle-art/index.ts";
  import type { NozzleArt } from "$lib/nozzle-art/types.ts";
  import type { WaterMotion } from "$lib/water-motion.ts";
  import { beside, brokenCore, coreShare, drawnStream, dropShare, polyline, sprayLanes, sprayLeft, sprayOutline, sprayRadiusM, wetAt } from "$lib/canvas/stream.ts";

  // The nozzle on the canvas (UX.md §3): the model's own side view
  // (nozzle-art/, owner 2026-10-19) when one is drawn — its shell, its shutoff
  // in its two poses, where its stream leaves — and the generic drawing
  // before 2026-10-19 for anything else: a shutoff it really has (bale, slide
  // or ball), its pistol grip, gallonage ring, pressure ring, pattern collar
  // and teeth. Beyond the tip is the stream in world metres (MODEL.md §3.14),
  // drawn in the canvas's frame, which tilts the nozzle to the selected aim.
  let {
    nozzle,
    x,
    y,
    onToggle,
    onGrab,
    color = null,
    small = false,
    measureSpan = false,
    jet = null,
    waterPhase,
  }: {
    nozzle: ScenarioNozzle;
    x: number;
    y: number;
    onToggle: () => void;
    /** A press on the nozzle's body: the canvas drags it like its coupling handle. */
    onGrab?: (e: PointerEvent) => void;
    /** The line's colour on a branched lay (line-colors.ts): a band at the inlet, like tape on a coupling. */
    color?: string | null;
    /** Drawn too small to aim a finger at: on touch screens the bale is drawing only (UX.md §8.1). */
    small?: boolean;
    measureSpan?: boolean;
    /** The stream (Canvas.svelte jetOf): the engine's span, how far below the inlet the ground is and icon units per metre. The canvas places its label (canvas/labels.ts). */
    jet?: { levelSpanM: number; weakness: number; groundUnits: number | null; vScale: number; tiltDeg: number; fitted: boolean; unitsPerM: number; screen: number; drops: WaterMotion } | null;
    /** The canvas's shared water clock (water-motion.ts). */
    waterPhase?: (node: SVGPathElement, value: WaterMotion) => { update(v: WaterMotion): void; destroy(): void };
  } = $props();

  const design = $derived(nozzle.design);
  const anatomy = $derived(anatomyOf(nozzle));
  // The model's own side view arrives in its own chunk, keyed by spec id so
  // opening, aiming or selecting the nozzle never drops the loaded artwork;
  // the generic drawing shows until it lands and for unknown/open-end models.
  const artSpec = $derived(artSpecOf(nozzle));
  let loadedArt = $state<NozzleArt | null>(null);
  $effect(() => watchNozzleArt(artSpec, (loaded) => (loadedArt = loaded)));
  const art = $derived(loadedArt?.side ?? null);
  const fog = $derived(design !== "open-end" && design !== "smooth-bore");
  // One 0 → 1 tween; each shutoff reads its own motion out of it.
  const motion = Tween.of(() => (nozzle.open ? 1 : 0), { duration: 220 });
  const aim = $derived(nozzle.aimDeg);
  // Ease the size as flow changes. Read aim directly so the water always
  // leaves along the barrel while the operator moves the angle control.
  const levelSpan = Tween.of(() => jet?.levelSpanM ?? 0, { duration: 300 });
  const weakness = Tween.of(() => jet?.weakness ?? 0, { duration: 300 });
  const pattern = Tween.of(() => (fog && anatomy.pattern ? nozzle.pattern : 0), { duration: 200 });

  /** The ways a fog's drops take. */
  const LANES = sprayLanes(20);

  // Stations along the axis, hose at 0: valve body to 22, the gallonage ring
  // (or a plain barrel when the model has none), then the collar.
  const ringEnd = $derived(anatomy.flow === "ring" ? 32 : 22);
  const barrelEnd = $derived(anatomy.flow === "ring" ? ringEnd : ringEnd + 14);
  const collarEnd = $derived(anatomy.pattern ? barrelEnd + 18 : barrelEnd + 2);
  /** Where the water leaves the drawing. */
  const exit = $derived(
    art
      ? art.exit
      : design === "open-end"
        ? { x: 6 }
        : design === "smooth-bore"
          ? { x: 44 }
          : { x: collarEnd },
  );
  /** The drawing's own length: the model's, or the generic shape's. */
  const length = $derived(art ? art.length : design === "open-end" ? 14 : collarEnd);

  /**
   * The stream, in a level frame at the tip: the arc back to nozzle height,
   * then its fall to the ground (MODEL.md §3.14, canvas/stream.ts). Its shape
   * is illustrative; only a fitted reach at nozzle height is ever given in metres.
   */
  const stream = $derived.by(() => {
    if (!jet || levelSpan.current * jet.unitsPerM < 1) return null;
    const { unitsPerM, vScale } = jet;
    const ground = jet.groundUnits === null ? null : jet.groundUnits + exit.x * Math.sin((jet.tiltDeg * Math.PI) / 180);
    const drawn = drawnStream(levelSpan.current, aim, ground === null ? 0 : ground / (unitsPerM * vScale));
    const points = drawn.points.map((p) => ({ x: p.x * unitsPerM, y: p.y * unitsPerM * vScale }));
    if (points.length < 2) return null;
    // A fog pattern is a cone of drops with no core in it (MODEL.md §3.14).
    const weak = weakness.current;
    const wide = pattern.current;
    const radius = (travelled: number) => sprayRadiusM(travelled / unitsPerM, wide, weak) * unitsPerM;
    const spray = sprayOutline(points, radius);
    const core = Math.max(0.36 * unitsPerM, 3.4 * jet.screen) * (1 - 0.4 * weak);
    // Drops: a streak a third of their spacing, centred on their place.
    const gap = jet.drops.gapPx;
    const w = Math.min(1.8 * jet.screen, 0.4 * gap);
    const dash = Math.max(0, 0.33 * gap - w);
    const fogGap = gap * dropShare(wide);
    const far = points.reduce((a, b) => (Math.hypot(b.x, b.y) > Math.hypot(a.x, a.y) ? b : a));
    return {
      d: polyline(points),
      spray,
      far,
      fog: wide > 0.02 && gap > 0
        ? LANES.map(({ turn, out, seed }) => ({
            d: polyline(beside(points, (travelled) => out * Math.cos(turn) * radius(travelled))),
            // Drops nearer the eye are larger.
            w: (1.5 + 0.8 * Math.sin(turn)) * jet!.screen * (1 - 0.25 * wide),
            drops: { ...jet!.drops, gapPx: fogGap, offsetPx: seed * fogGap },
          }))
        : [],
      fogDash: 0.16 * fogGap,
      fogGap,
      wet: 0.8 * radius(drawn.spanM * unitsPerM) * wide,
      core,
      // Lengths in the core's own widths, so pieces stay apart at any zoom.
      broken: brokenCore(points, weak, 2 * core),
      ground: drawn.landM === null ? null : ground,
      land: drawn.landM === null ? null : drawn.landM * unitsPerM,
      span: drawn.spanM * unitsPerM,
      px: jet.screen,
      w,
      dasharray: `${dash} ${gap - dash}`,
      drops: { ...jet.drops, offsetPx: dash / 2 },
    };
  });

  const shutoffLabel = $derived(
    nozzle.open
      ? `${anatomy.shutoff === "bale" ? "Manija" : "Palanca"} abierta: tocar para cerrar`
      : `${anatomy.shutoff === "bale" ? "Manija" : "Palanca"} cerrada: tocar para abrir`,
  );

  /** Unique ids: several nozzles share a page (branched lays). */
  const own = Math.random().toString(36).slice(2, 7);
  const groundId = `ground-${own}`;
</script>

<g transform={`translate(${x} ${y})`}>
  {#if jet && stream}
    <g class="jet" transform={`translate(${exit.x} 0) rotate(${jet.tiltDeg})`}>
      {#if stream.ground !== null}
        <clipPath id={groundId}><rect x={-stream.span - 1000} y={-20 * stream.span - 1000} width={12 * stream.span + 4000} height={20 * stream.span + 1000 + stream.ground} /></clipPath>
        <ellipse class="splash" cx={stream.land! * wetAt(pattern.current)} cy={stream.ground} rx={2.4 * jet.unitsPerM + stream.wet} ry={0.34 * jet.unitsPerM} opacity={1 - 0.6 * pattern.current} />
      {/if}
      {#if stream.fog.length}
        <!-- A fog fades as its drops slow and fall. -->
        {#each ["mist", "drops"] as part (part)}
          <linearGradient id={`${part}-${own}`} class={`fade-${part}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={stream.far.x} y2={stream.far.y}>
            <stop offset="0" /><stop offset="0.45" stop-opacity={1 - 0.3 * pattern.current} /><stop offset="1" stop-opacity={sprayLeft(pattern.current)} />
          </linearGradient>
        {/each}
      {/if}
      <g clip-path={stream.ground !== null ? `url(#${groundId})` : undefined}>
        <path class="spray" d={stream.spray} style:fill={stream.fog.length ? `url(#mist-${own})` : undefined} />
        {#if waterPhase}
          {#each stream.fog as lane, i (i)}
            <path class="fog" d={lane.d} stroke={`url(#drops-${own})`} stroke-width={lane.w} stroke-dasharray={`${stream.fogDash} ${stream.fogGap - stream.fogDash}`} use:waterPhase={lane.drops} />
          {/each}
        {/if}
        {#if coreShare(pattern.current) > 0}
          <g opacity={coreShare(pattern.current)}>
            <path class="stream" d={stream.d} stroke-width={stream.core} stroke-dasharray={stream.broken} />
            {#if waterPhase && stream.drops.gapPx > 0}
              <path class="drops" d={stream.d} stroke-width={stream.w} stroke-dasharray={stream.dasharray} use:waterPhase={stream.drops} />
            {/if}
          </g>
        {/if}
      </g>
      {#if measureSpan && jet.fitted && stream.span > 30 * stream.px}
        <path class="span-measure" d={`M ${8 * stream.px} 0 H ${stream.span} M ${stream.span} ${-7 * stream.px} v ${14 * stream.px}`} />
      {/if}
    </g>
  {/if}
  {#if art}
    <!-- The model's own shell, then the line's colour band at the inlet. -->
    {#each art.shell as p, i (i)}
      <path class={p.role} d={p.d} transform={p.t} opacity={p.opacity ?? 1} />
    {/each}
    {#if color}<rect class="band" x="-1" y="-10" width="7" height="20" rx="2" fill={color} />{/if}
    {#if art.flowLabel && nozzle.kind === "selectable"}
      <text class="ring-label" x={art.flowLabel.x} y={art.flowLabel.y}>{nozzle.ratedFlowGpm}</text>
    {/if}
  {:else if design === "open-end"}
    <!-- Only the hose's own coupling. -->
    <rect class="ring" x="-2" y="-10" width="8" height="20" rx="2" />
    {#if color}<rect class="band" x="-8" y="-9" width="6" height="18" rx="2" fill={color} />{/if}
  {:else}
    <path class="body" d="M 0 -7 L 22 -9 L 22 9 L 0 7 Z" />
    {#if color}<rect class="band" x="-1" y="-10" width="7" height="20" rx="2" fill={color} />{/if}
    {#if design === "smooth-bore"}
      <!-- The stacked tip: a cone narrowing to the bore. -->
      <path class="tip" d="M 22 -9 L 44 -3.5 L 44 3.5 L 22 9 Z" />
    {:else}
      {#if anatomy.flow === "ring"}
        <rect class="ring" x="22" y="-11" width="10" height="22" rx="2" />
        {#if nozzle.kind === "selectable"}<text class="ring-label" x="27" y="-15">{nozzle.ratedFlowGpm}</text>{/if}
      {:else if nozzle.kind === "automatic"}
        <!-- Automatic constant-pressure baffle housing: spring-regulated cyan collar + pressure badge -->
        <rect class="auto-housing" x="22" y="-10" width="14" height="20" rx="2" />
        <rect class="auto-band" x="25" y="-10.5" width="4" height="21" rx="1" />
        <line class="auto-rib" x1="31.5" y1="-8" x2="31.5" y2="8" />
        <text class="ring-label auto-tag" x="29" y="-14">AUTO</text>
      {:else}
        <!-- No gallonage ring: a plain barrel where it would sit. -->
        <rect class="barrel" x="22" y="-9" width="14" height="18" />
      {/if}
      {#if anatomy.pressureRing}
        <!-- The pressure-selection ring (POK: 50/100 psi), a band of the body. -->
        <rect class="pressure" x={ringEnd + 2} y="-10" width="3" height="20" rx="1" />
      {/if}
      {#if anatomy.pattern}
        <rect class="collar" x={barrelEnd} y="-12" width="18" height="24" rx="3" />
        {#if anatomy.teeth !== "none"}
          {#each [-8, -4, 0, 4, 8] as ty (ty)}
            {#if anatomy.teeth === "metal"}
              <path class="tooth" d={`M ${collarEnd - 5} ${ty - 2.4} L ${collarEnd - 0.5} ${ty} L ${collarEnd - 5} ${ty + 2.4} Z`} />
            {:else}
              <rect class="tooth-rubber" x={collarEnd - 5} y={ty - 1.8} width="4.5" height="3.6" rx="1.8" />
            {/if}
          {/each}
        {/if}
      {:else}
        <rect class="barrel" x={barrelEnd} y="-9" width={collarEnd - barrelEnd} height="18" />
      {/if}
    {/if}
    {#if anatomy.grip}
      <!-- Pistol grip, under the valve body. -->
      <path class="grip" d="M 7 8 L 15 8 L 13 17 Q 11 18.5 9 17 Z" />
    {/if}
    {#if anatomy.flow === "slide-index"}
      <!-- The slide valve's own index marks (POK: 20/40/60/80/100%). -->
      {#each [6, 11, 16, 21] as tx (tx)}<line class="index" x1={tx} y1="-8.5" x2={tx} y2="-13" />{/each}
    {/if}
  {/if}
  <!-- The whole body drags (owner, 2026-10-17); the bale above it still takes its tap. Pointer only: the coupling handle is the keyboard slider. -->
  {#if onGrab}<rect class="grab" role="presentation" x="-12" y="-14" width={length + 12} height="28" rx="6" onpointerdown={onGrab} />{/if}
  <!-- The shutoff: tap to open or shut. An open end has none. -->
  {#if design !== "open-end" && anatomy.shutoff !== "none"}
  <g
    class="bale"
    class:small
    role="switch"
    tabindex="0"
    aria-checked={nozzle.open}
    aria-label={shutoffLabel}
    onclick={onToggle}
    onkeydown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onToggle())}
  >
    {#if art?.shutoff}
      <!-- The model's own moving part, crossfaded between its end poses. -->
      <circle class="hit" cx={art.shutoff.hit.x} cy={art.shutoff.hit.y} r={art.shutoff.hit.r} />
      <g class="pose" class:on={!nozzle.open}>{#each art.shutoff.closed as p, i (i)}<path class={p.role} d={p.d} transform={p.t} opacity={p.opacity ?? 1} />{/each}</g>
      <g class="pose" class:on={nozzle.open}>{#each art.shutoff.open as p, i (i)}<path class={p.role} d={p.d} transform={p.t} opacity={p.opacity ?? 1} />{/each}</g>
    {:else if anatomy.shutoff === "bale"}
      <circle class="hit" cx="10" cy="-32" r="22" />
      <g transform={`rotate(${8 - 70 * motion.current} 10 -6)`}>
        <line class="lever" x1="10" y1="-6" x2="10" y2="-30" />
        <circle class="knob" cx="10" cy="-30" r="4" />
      </g>
    {:else if anatomy.shutoff === "slide"}
      <circle class="hit" cx="4" cy="-14" r="17" />
      <g transform={`translate(${6 - 12 * motion.current} 0)`}>
        <rect class="slider" x="0" y="-17" width="14" height="7" rx="3.5" />
        <line class="stem" x1="7" y1="-10" x2="7" y2="-2" />
      </g>
    {:else}
      <circle class="hit" cx="10" cy="-22" r="18" />
      <g transform={`rotate(${-76 * motion.current} 10 -6)`}>
        <line class="lever" x1="10" y1="-6" x2="10" y2="-25" />
        <circle class="knob" cx="10" cy="-25" r="4" />
      </g>
    {/if}
  </g>
  {/if}
</g>

<style>
  /* Only the shutoff takes pointer input; the rest lets drags reach the coupling handle beneath. */
  .jet, .body, .ring, .ring-label, .collar, .tip, .barrel, .pressure, .tooth, .tooth-rubber, .grip, .index,
  .dark, .steel, .brass, .label, .red, .yellow, .orange, .blue, .pose { pointer-events: none; }
  /* The product's own colours, fixed in both themes: a black nozzle stays black (the art palette, nozzle-art/types.ts). */
  .dark { fill: #2b2f33; }
  .steel { fill: #8f989f; }
  .brass { fill: #b08d57; }
  .label { fill: #e8eaec; }
  .red { fill: #c0392b; }
  .yellow { fill: #e8c02a; }
  .orange { fill: #e07f2a; }
  .blue { fill: #2aa7c4; }
  .tip, .ring, .barrel { fill: var(--equipment-metal); stroke: var(--equipment-edge); }

  .spray { fill: var(--street-spray); }
  .splash { fill: color-mix(in srgb, var(--water) 60%, var(--street-road)); }
  .stream { fill: none; stroke: var(--water); stroke-linecap: round; stroke-linejoin: round; }
  /* With reduced motion these stay, still: they are the shape of the fog. */
  .fog { fill: none; stroke-linecap: round; stroke-opacity: 0.8; }
  .fade-mist stop { stop-color: var(--street-spray); }
  .fade-drops stop { stop-color: var(--water); }
  .span-measure { fill: none; stroke: var(--water); stroke-width: 2.2; vector-effect: non-scaling-stroke; }
  .drops { fill: none; stroke: #fff; stroke-linecap: round; stroke-opacity: 0.8; }
  .auto-housing { fill: var(--equipment-metal); stroke: var(--equipment-edge); }
  .auto-band { fill: var(--water); }
  .auto-rib { stroke: var(--equipment-edge); stroke-width: 1.2; }
  .auto-tag { fill: var(--water); font-size: 8.5px; letter-spacing: 0.04em; }
  @media (prefers-reduced-motion: reduce) { .drops { display: none; } }
  .body { fill: var(--equipment-paint); stroke: var(--equipment-edge); }

  .ring-label { font-size: 10px; font-weight: 700; text-anchor: middle; fill: var(--ink); }
  .collar { fill: var(--equipment-rubber); stroke: var(--equipment-metal); }
  .pressure { fill: var(--steel); }
  .tooth { fill: var(--steel); }
  .tooth-rubber { fill: var(--equipment-seam); }
  .grip { fill: var(--equipment-rubber); }
  .index { stroke: var(--steel); stroke-width: 1.5; }
  .lever { stroke: var(--ink); stroke-width: 4; stroke-linecap: round; }
  .knob { fill: var(--ink); }
  .slider { fill: var(--ink); }
  .stem { stroke: var(--ink); stroke-width: 3; stroke-linecap: round; }
  .pose { opacity: 0; transition: opacity 180ms ease; }
  .pose.on { opacity: 1; }
  @media (prefers-reduced-motion: reduce) { .pose { transition: none; } }
  .bale { cursor: pointer; outline: none; }
  /* A finger's tap near a tiny bale is a tap on the nozzle: touch adjustment would otherwise snap it to the bale. */
  @media (pointer: coarse) { .bale.small { pointer-events: none; } }
  .bale:focus-visible .lever, .bale:focus-visible .stem { stroke: var(--accent); }
  .bale:focus-visible .slider { fill: var(--accent); }
  /* The focus ring rides the hit area, so it shows over every model's own art too. */
  .bale:focus-visible .hit { fill: none; stroke: var(--accent); stroke-width: 2; stroke-dasharray: 4 3; }
  .hit { fill: transparent; }
  .grab { fill: transparent; cursor: grab; touch-action: none; }
  .band { stroke: var(--surface); stroke-width: 1.5; pointer-events: none; }
</style>

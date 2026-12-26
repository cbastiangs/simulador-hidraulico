<script lang="ts">
  import { untrack } from "svelte";
  import { PX_PER_M } from "$lib/geometry/world.ts";
  import { BLOCK, RIDGE, stretchesBetween, type Stretch } from "./lima.ts";
  import { blockPlace, buildings, farBlock, frontBlock, hills, hillsPlace, type Site } from "./scenery.ts";

  // The street the lay stands on (UX.md §5): sky, hills, houses, the buildings
  // the hoses climb and the road. Background only: no pointer, no reading.
  let {
    night,
    x0,
    groundY,
    width,
    height,
    vScale = 1,
    sites,
    floorM,
    dashY,
    seen,
  }: {
    night: boolean;
    /** World px of the pump's outlet and of the road's surface. */
    x0: number;
    groundY: number;
    /** The whole drawing's size, world px. */
    width: number;
    height: number;
    vScale?: number;
    sites: readonly Site[];
    floorM: number;
    /** The road's lane line, world px under its surface; null where the road is too shallow for it. */
    dashY: number | null;
    /** The metres of street in view. */
    seen: readonly [fromM: number, toM: number];
  } = $props();

  const glowId = `lamp-${Math.random().toString(36).slice(2, 7)}`;
  // Whole tens of metres: panning room added while a hose is raised must not redraw the city.
  const fromM = $derived(Math.floor(-x0 / PX_PER_M / 10) * 10);
  const toM = $derived(Math.ceil((width - x0) / PX_PER_M / 10) * 10);

  // A lay can be kilometres long. The city is drawn where the view has been, a little ahead of it, and stays drawn.
  const CELL_M = 100;
  const cells = (from: number, to: number) => {
    const first = Math.floor(from / CELL_M);
    return Array.from({ length: Math.floor(to / CELL_M) - first + 1 }, (_, i) => first + i);
  };
  let been = $state.raw<ReadonlySet<number>>(new Set());
  $effect.pre(() => {
    const now = cells(seen[0] - CELL_M, seen[1] + CELL_M);
    untrack(() => {
      if (now.some((cell) => !been.has(cell))) been = new Set([...been, ...now]);
    });
  });
  const drawn = (kind: Stretch) =>
    stretchesBetween(kind, fromM, toM).filter((i) => {
      const start = kind.startM + i * kind.lengthM;
      return cells(start, start + kind.lengthM).some((cell) => been.has(cell));
    });
  const ridges = $derived(drawn(RIDGE));
  const blocks = $derived(drawn(BLOCK));

  const ridge = $derived(hills(night));
  const behind = $derived(farBlock(night));
  const climbed = $derived(buildings(night, sites, floorM));
</script>

<g class="street" aria-hidden="true">
  <defs>
    <radialGradient id={glowId}><stop offset="0" stop-color="#FFD98A" stop-opacity=".42" /><stop offset="1" stop-color="#FFD98A" stop-opacity="0" /></radialGradient>
  </defs>
  <rect class="sky" x="0" y="0" {width} {height} />
  <g transform={`translate(${x0} ${groundY}) scale(${PX_PER_M} ${PX_PER_M * vScale})`}>
    {#each ridges as i (i)}<g transform={hillsPlace(i)}>{@html ridge}</g>{/each}
    {#each blocks as i (i)}<g transform={blockPlace(i)}>{@html behind}</g>{/each}
    {#each blocks as i (i)}<g>{@html frontBlock(i, night, fromM, toM, sites, glowId)}</g>{/each}
    <g>{@html climbed}</g>
    <rect class="walk" x={fromM} y="-.24" width={toM - fromM} height=".26" />
  </g>
  <rect class="road" x="0" y={groundY} {width} height={Math.max(0, height - groundY)} />
  {#if dashY !== null}<path class="dash" transform={`translate(${x0} ${groundY + dashY}) scale(${PX_PER_M})`} d={`M${fromM} 0H${toM}`} />{/if}
</g>

<style>
  .street { pointer-events: none; }
  .sky { fill: var(--street-sky); }
  .road { fill: var(--street-road); }
  .walk { fill: var(--street-walk); }
  .dash { fill: none; stroke: color-mix(in srgb, var(--street-road) 78%, #fff); stroke-width: 0.34; stroke-dasharray: 3.6 3.4; }
</style>

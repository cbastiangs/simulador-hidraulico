<script lang="ts">
  import { PX_PER_M } from "$lib/geometry/world.ts";
  import { backdrop, streetFront, type Site } from "./scenery.ts";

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
  } = $props();

  const glowId = `lamp-${Math.random().toString(36).slice(2, 7)}`;
  // Whole tens of metres: panning room added while a hose is raised must not redraw the city.
  const fromM = $derived(Math.floor(-x0 / PX_PER_M / 10) * 10);
  const toM = $derived(Math.ceil((width - x0) / PX_PER_M / 10) * 10);
  const far = $derived(backdrop(night, fromM, toM));
  const front = $derived(streetFront(night, fromM, toM, sites, floorM, glowId));
  const dashes = $derived(Array.from({ length: Math.ceil((toM - fromM) / 7) }, (_, i) => `M${fromM + i * 7} 0h3.6`).join(""));
</script>

<g class="street" aria-hidden="true">
  <defs>
    <radialGradient id={glowId}><stop offset="0" stop-color="#FFD98A" stop-opacity=".42" /><stop offset="1" stop-color="#FFD98A" stop-opacity="0" /></radialGradient>
  </defs>
  <rect class="sky" x="0" y="0" {width} {height} />
  <g transform={`translate(${x0} ${groundY}) scale(${PX_PER_M} ${PX_PER_M * vScale})`}>
    <g>{@html far}</g>
    <g>{@html front}</g>
    <rect class="walk" x={fromM} y="-.24" width={toM - fromM} height=".26" />
  </g>
  <rect class="road" x="0" y={groundY} {width} height={Math.max(0, height - groundY)} />
  {#if dashY !== null}<path class="dash" transform={`translate(${x0} ${groundY + dashY}) scale(${PX_PER_M})`} d={dashes} />{/if}
</g>

<style>
  .street { pointer-events: none; }
  .sky { fill: var(--street-sky); }
  .road { fill: var(--street-road); }
  .walk { fill: var(--street-walk); }
  .dash { fill: none; stroke: color-mix(in srgb, var(--street-road) 78%, #fff); stroke-width: 0.34; }
</style>

<script lang="ts">
  import type { WaterMotion } from "$lib/water-motion.ts";

  // The passive half of a hose (UX.md §10.8): its contour, its water, and the
  // peek/selection/hover halos. The canvas keeps the hit path, the caption and
  // the couplings, so selection and gestures still key on its own DOM.
  let {
    d,
    width,
    k,
    border,
    peeked = false,
    selected = false,
    hovered = false,
    particle = null,
    waterPhase,
  }: {
    d: string;
    /** The hose body's stroke width (screen px). */
    width: number;
    /** The canvas's screen scale, for the halos. */
    k: number;
    /** HOSE_BORDER: the outline's thickness before scaling. */
    border: number;
    peeked?: boolean;
    selected?: boolean;
    hovered?: boolean;
    /** The water streak's geometry and its place in the shared clock. */
    particle?: { width: number; dasharray: string; motion: WaterMotion } | null;
    waterPhase: (node: SVGPathElement, value: WaterMotion) => { update(v: WaterMotion): void; destroy(): void };
  } = $props();
</script>

{#if selected}<path class="hose-selected" {d} stroke-width={width + 2 * border * k + 7 * k} />
{:else if peeked || hovered}<path class="hose-hover" {d} stroke-width={width + 2 * border * k + 5 * k} />{/if}
<!-- One flat red with a thin pale outline (UX.md §5): plain red on the road has a contrast of 1.1. -->
<path class="hose-outline" {d} stroke-width={width + 2 * border * k} />
<path class="hose" {d} stroke-width={width} />
{#if particle}
  <path class="particles" {d} stroke-width={particle.width} stroke-dasharray={particle.dasharray} use:waterPhase={particle.motion} />
{/if}

<style>
  path { fill: none; pointer-events: none; }
  .hose { stroke: var(--hose); }
  .hose-outline { stroke: var(--surface); }
  .particles { stroke: #fff; stroke-opacity: 0.75; stroke-linecap: round; }
  @media (prefers-reduced-motion: reduce) { .particles { display: none; } }
  .hose-selected { stroke: var(--ink); }
  .hose-hover { stroke: var(--ink); stroke-opacity: 0.4; }
</style>

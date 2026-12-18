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
    idle = false,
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
    idle?: boolean;
    peeked?: boolean;
    selected?: boolean;
    hovered?: boolean;
    /** The water streak's geometry and its place in the shared clock. */
    particle?: { width: number; dasharray: string; motion: WaterMotion } | null;
    waterPhase: (node: SVGPathElement, value: WaterMotion) => { update(v: WaterMotion): void; destroy(): void };
  } = $props();
</script>

{#if peeked}<path class="peek-outline" {d} stroke-width={width + 6 * k} />{/if}
<path class="hose-outline" {d} stroke-width={width + 2 * border * k} />
<path class="hose" class:idle={idle} {d} stroke-width={width} />
<path class="hose-sheen" class:idle={idle} {d} stroke-width={Math.max(1.2 * k, width * 0.28)} />
{#if particle}
  <path class="particles" {d} stroke-width={particle.width} stroke-dasharray={particle.dasharray} use:waterPhase={particle.motion} />
{/if}
{#if selected}
  <path class="hose-selected" {d} stroke-width={width + 6 * k} />
{:else if hovered}
  <path class="hose-hover" {d} stroke-width={width + 3 * k} />
{/if}

<style>
  .hose { stroke: var(--hose); stroke-linecap: butt; fill: none; }
  .hose.idle { opacity: 0.55; }
  .hose-sheen { stroke: #fff; stroke-opacity: 0.22; stroke-linecap: butt; fill: none; pointer-events: none; }
  .hose-sheen.idle { stroke-opacity: 0.08; }
  .hose-outline { stroke: var(--equipment-edge); stroke-linecap: butt; fill: none; pointer-events: none; }
  .peek-outline { fill: none; stroke: var(--accent); opacity: 0.55; pointer-events: none; }
  .particles { fill: none; stroke: #fff; stroke-opacity: 0.95; stroke-linecap: round; pointer-events: none; }
  @media (prefers-reduced-motion: reduce) { .particles { display: none; } }
  .hose-selected { fill: none; stroke: var(--accent); stroke-opacity: 0.35; stroke-linecap: round; pointer-events: none; }
  .hose-hover { fill: none; stroke: var(--accent); stroke-opacity: 0.22; pointer-events: none; }
</style>

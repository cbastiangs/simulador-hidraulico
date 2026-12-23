<script lang="ts">
  import { POOL } from "$hydraulics/pool.ts";

  // Where the water comes from, beside the intake gauge on a computer: a tank
  // with its level, a hydrant, or a pool with the height it is lifted.
  let { kind, level = 1, liftM = 0 }: { kind: "tank" | "hydrant" | "pool"; /** 0 to 1. */ level?: number; liftM?: number } = $props();
  const id = $props.id();
  const top = $derived(16 + 68 * (1 - Math.min(1, Math.max(0, level))));
  /** The pool's surface: lower as the lift grows. The pump's intake is at 50. */
  const surface = $derived(60 + ((liftM - POOL.minLiftM) / (POOL.maxLiftM - POOL.minLiftM)) * 24);
</script>

<svg viewBox="0 0 72 100" aria-hidden="true">
  {#if kind === "tank"}
    <clipPath {id}><rect x="6" y="16" width="60" height="68" rx="5" /></clipPath>
    <rect class="body" x="6" y="16" width="60" height="68" rx="5" />
    <rect class="water" clip-path={`url(#${id})`} x="6" y={top} width="60" height={84 - top} />
    {#each [33, 50, 67] as y (y)}<path class="line thin" d={`M6 ${y}h9`} />{/each}
    <rect class="edge" x="6" y="16" width="60" height="68" rx="5" />
    <rect class="paint" x="26" y="9" width="20" height="7" rx="2" />
  {:else if kind === "hydrant"}
    <path class="paint" d="M22 86V36a14 14 0 0 1 28 0V86Z" />
    <rect class="paint" x="16" y="84" width="40" height="8" rx="2" />
    <rect class="paint" x="31" y="13" width="10" height="9" rx="2" />
    <rect class="paint" x="18" y="33" width="36" height="7" rx="2" />
    <rect class="paint" x="8" y="46" width="14" height="12" rx="2" />
    <rect class="paint" x="50" y="44" width="20" height="14" rx="2" />
    <circle class="cap" cx="36" cy="53" r="8" />
  {:else}
    <path class="water" d={`M4 ${surface}H58V94H4Z`} />
    <path class="edge" d="M4 40V94H58V58" />
    <path class="pipe-edge" d="M72 50H34a4 4 0 0 0 -4 4V86" /><path class="pipe" d="M72 50H34a4 4 0 0 0 -4 4V85" />
    <rect class="strainer" x="24" y="82" width="12" height="9" rx="2" />
    <path class="line thin" d={`M14 50V${surface}M10 50h8M10 ${surface}h8`} />
  {/if}
</svg>

<style>
  svg { display: block; width: 100%; height: 100%; }
  * { stroke-linejoin: round; stroke-linecap: round; }
  .body { fill: var(--street-sign); }
  .water { fill: var(--street-water); }
  .paint { fill: var(--street-hose); stroke: var(--street-ink); stroke-width: 2.6; }
  .cap { fill: var(--street-hose-dark); stroke: var(--street-ink); stroke-width: 2.6; }
  .edge, .line { fill: none; stroke: var(--street-ink); stroke-width: 2.6; }
  .thin { stroke-width: 2; }
  .pipe-edge { fill: none; stroke: var(--street-ink); stroke-width: 10; stroke-linecap: butt; }
  .pipe { fill: none; stroke: var(--street-water); stroke-width: 5; stroke-linecap: butt; }
  .strainer { fill: var(--gauge-black); stroke: var(--street-ink); stroke-width: 2; }
</style>

<script lang="ts">
  import { tagWidth } from "./tag.svelte.ts";

  // Something written on the street (UX.md §6): a small plain sign, centred on
  // its place. `k` keeps it the same size on a drawing that is scaled.
  let { x, y, text, kind = "", dot = null, k = 1 }: {
    x: number;
    y: number;
    text: string;
    kind?: "" | "water" | "held" | "light" | "warn";
    /** The colour of the line it speaks of, where there are several. */
    dot?: string | null;
    k?: number;
  } = $props();
  const w = $derived(tagWidth(text, !!dot));
</script>

<g class={kind} transform={`translate(${x} ${y}) scale(${k})`}>
  <rect x={-w / 2} y="-13" width={w} height="26" rx="3" />
  {#if dot}<circle cx={-w / 2 + 12} cy="0" r="4" fill={dot} />{/if}
  <text x={dot ? 7 : 0} y="6">{text}</text>
</g>

<style>
  g { pointer-events: none; }
  rect { fill: var(--surface); }
  text { fill: var(--ink); font-family: var(--font-street); font-size: 17px; font-weight: 700; text-anchor: middle; }
  .water text { fill: var(--water); }
  .light text { font-weight: 500; }
  .held rect { fill: var(--ink); }
  .held text { fill: var(--surface); }
  .warn rect { fill: var(--street-warn); stroke: var(--ink); stroke-width: 2; }
  .warn text { fill: var(--street-on-warn); }
</style>

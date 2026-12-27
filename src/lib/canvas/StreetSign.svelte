<script lang="ts">
  import { numberCells, signSize, type SignRow } from "./signs.ts";

  // A pressure on its post, standing on the hose (UX.md §5 and §6), in screen
  // px around the plate's centre; the canvas scales it, so it reads at any
  // zoom. Filled: its part is selected. Amber with a triangle: something is
  // wrong there, and its last row says what.
  let {
    value,
    unit,
    size,
    rows = [],
    on = false,
    warn = false,
  }: { value: string; unit: string; size: number; rows?: readonly SignRow[]; on?: boolean; warn?: boolean } = $props();

  const box = $derived(signSize(value, unit, size, rows, warn));
  const left = $derived(-box.w / 2 + size * 0.4);
  const number = $derived(left + (warn ? size * 1.1 : 0));
  const baseline = $derived(-box.h / 2 + (size * 1.5) / 2 + size * 0.36);
  const cells = $derived(numberCells(value));
  const digits = $derived(cells.middles.map((middle) => (number + size * middle).toFixed(1)).join(" "));
</script>

<g class="sign" class:on class:warn>
  <rect x={-box.w / 2} y={-box.h / 2} width={box.w} height={box.h} rx="3" />
  {#if warn}
    {@const q = size * 0.8}
    <g transform={`translate(${left + size * 0.42} ${baseline - size * 0.36})`}>
      <path class="triangle" d={`M0 ${-q * 0.46}L${q * 0.54} ${q * 0.46}H${-q * 0.54}Z`} />
      <path class="bang" d={`M0 ${-q * 0.16}v${q * 0.26}M0 ${q * 0.31}v.1`} stroke-width={q * 0.15} />
    </g>
  {/if}
  <text class="value" x={digits} y={baseline} font-size={size}>{value}</text>
  <text class="unit" x={number + size * cells.width + 4} y={baseline}>{unit}</text>
  {#each rows as row, i (i)}
    {#if row.dot}<circle cx={left + 5} cy={baseline + 19 * (i + 1) - 5} r="4.5" fill={row.dot} />{/if}
    <text class="row" x={left + (row.dot ? 15 : 0)} y={baseline + 19 * (i + 1)}>{row.text}</text>
  {/each}
</g>

<style>
  .sign { pointer-events: none; --plate: var(--surface); --text: var(--ink); }
  .sign.on { --plate: var(--ink); --text: var(--surface); }
  .sign.warn { --plate: var(--street-warn); --text: var(--street-on-warn); }
  rect { fill: var(--plate); stroke: var(--ink); stroke-width: 2.5; }
  text { fill: var(--text); font-family: var(--font-street); }
  .value { font-weight: 700; text-anchor: middle; }
  .unit { font-size: 14px; font-weight: 600; }
  .row { font-size: 14px; font-weight: 700; }
  .triangle { fill: var(--street-on-warn); stroke: var(--street-on-warn); stroke-width: 2.4; stroke-linejoin: round; }
  .bang { fill: none; stroke: var(--street-warn); stroke-linecap: round; }
</style>

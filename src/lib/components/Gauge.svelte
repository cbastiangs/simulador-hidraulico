<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { Tween } from "svelte/motion";

  // A pressure gauge (UX.md §3): 0–300 psi over 270°, a major tick every
  // 50 psi with minors between, a red overpressure arc over 200–300 psi, and
  // the reading below in a tabular-nums pill. The dial shares the pump deck's
  // dark-bezel instrument materials (app.css panel tokens). Pressure is always
  // a gauge, never hose thickness.
  let {
    psi,
    x = 0,
    y = 0,
    r = 20,
    dark = false,
    label = true,
    mark,
    markTitle = "Nominal",
  }: {
    psi: number | null;
    x?: number;
    y?: number;
    r?: number;
    dark?: boolean;
    label?: boolean;
    /** A pressure to mark on the dial: the nozzle's rating (UX.md §10.3 T5), the pump's ideal pressure. */
    mark?: number;
    /** What the mark is, for its tooltip. */
    markTitle?: string;
  } = $props();

  const MAX = 300;
  const reduced =
    typeof matchMedia !== "undefined" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  const shown = Tween.of(() => psi ?? 0, { duration: reduced ? 0 : 250 });
  const over = $derived(psi !== null && psi > MAX);
  const angle = $derived(-135 + (Math.min(Math.max(shown.current, 0), MAX) / MAX) * 270);
  const ticks = [-135, -90, -45, 0, 45, 90, 135];
  /** Minor ticks every 25 psi between the labelled majors. */
  const minors = [-112.5, -67.5, -22.5, 22.5, 67.5, 112.5];
  const readingText = $derived(`${over ? "▲ " : ""}${u.p(psi, 0)} ${u.pressure}`);
  const pillW = $derived(Math.max(48, readingText.length * 7.4 + 10));
  /** The overpressure arc, 200–300 psi, on the dial's right side. */
  const highArc = $derived.by(() => {
    const rr = r - 5;
    const a = (rr * Math.SQRT1_2).toFixed(2);
    return `M ${a} ${-a} A ${rr} ${rr} 0 0 1 ${a} ${a}`;
  });
</script>

<g transform={`translate(${x} ${y})`} class:dark class:negative={psi !== null && psi < 0} class:over>
  {#if over}<title>Sobrepresión: {u.p(psi, 0)} {u.pressure} (supera el tope de escala {u.p(MAX, 0)} {u.pressure})</title>{/if}
  <circle class="face" {r} />
  <circle class="bezel" r={r - 1.5} />
  <circle class="bezel-in" r={r - 3.4} />
  <path class="high-arc" d={highArc} stroke-width={Math.max(1.6, r * 0.055)} />
  {#each ticks as t (t)}
    <line class="tick" class:high={t >= 45} x1="0" y1={-(r - 3)} x2="0" y2={-(r - 7.5)} transform={`rotate(${t})`} />
  {/each}
  {#each minors as t (t)}
    <line class="tick minor" x1="0" y1={-(r - 3.5)} x2="0" y2={-(r - 6)} transform={`rotate(${t})`} />
  {/each}
  {#if mark !== undefined}
    <path class="mark" d={`M 0 ${-(r + 1)} L -3 ${-(r + 6)} L 3 ${-(r + 6)} Z`} transform={`rotate(${-135 + (Math.min(Math.max(mark, 0), MAX) / MAX) * 270})`}><title>{markTitle} {u.p(mark, 0)} {u.pressure}</title></path>
  {/if}
  {#if psi !== null}
    <path class="needle" d={`M 0 ${-(r - 4.5)} L 1.25 0 L 0.85 ${r * 0.15} L -0.85 ${r * 0.15} L -1.25 0 Z`} transform={`rotate(${angle})`} />
    <circle class="hub" r={r / 7} />
    <circle class="hub-dot" r={r / 14} />
  {:else}
    <text class="unknown" text-anchor="middle" dominant-baseline="central">—</text>
  {/if}
  {#if over}
    <text class="over-tag" y={r * 0.56} text-anchor="middle">+{u.p(MAX, 0)}</text>
  {/if}
  {#if label}
    <rect class="pill" x={-pillW / 2} y={r + 4} width={pillW} height="17" rx="5" />
    <text class="value" y={r + 16.5}>{readingText}</text>
  {/if}
</g>

<style>
  /* Gauges float above the drawing and the height axis (owner, 2026-10-16): crisp instrument face matching Panel de bomba & drafting shell. */
  .face { fill: var(--surface); stroke: var(--equipment-edge); stroke-width: 2; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.22)); }
  .unknown { fill: var(--ink); font-weight: bold; }
  .dark .unknown { fill: var(--panel-ink); }
  /* Double-ring metallic bezel: a dark outer rim and a bright inner ring. */
  .bezel { fill: none; stroke: var(--equipment-metal); stroke-width: 1.4; }
  .bezel-in { fill: none; stroke: color-mix(in srgb, var(--equipment-metal) 45%, transparent); stroke-width: 0.9; }
  .tick { stroke: var(--ink); stroke-width: 1.5; stroke-linecap: round; }
  .tick.minor { stroke-width: 1; stroke-opacity: 0.6; }
  .tick.high { stroke: var(--warn); }
  .high-arc { fill: none; stroke: var(--warn); stroke-opacity: 0.8; stroke-linecap: round; }
  .needle { fill: var(--needle); }
  .hub { fill: var(--ink); }
  .hub-dot { fill: color-mix(in srgb, var(--ink) 40%, var(--surface)); }
  .pill { fill: color-mix(in srgb, var(--surface) 92%, transparent); stroke: var(--line); stroke-width: 1; }
  .value { font-family: var(--font-mono); font-size: 11.5px; font-weight: 750; text-anchor: middle; fill: var(--ink); font-variant-numeric: tabular-nums; }
  .dark .face { fill: var(--panel-well); stroke: var(--panel-line); stroke-width: 2; filter: none; }
  .dark .bezel { stroke: var(--panel-muted); }
  .dark .bezel-in { stroke: color-mix(in srgb, var(--panel-muted) 40%, transparent); }
  .dark .needle { fill: #fa816b; }
  .dark .tick { stroke: var(--panel-ink); }
  .dark .tick.high { stroke: #f87171; }
  .dark .high-arc { stroke: #f87171; }
  .dark .hub { fill: var(--panel-ink); }
  .dark .hub-dot { fill: var(--panel-2); }
  .dark .pill { fill: var(--panel-well); stroke: var(--panel-line); }
  .dark .value { fill: var(--panel-ink); }
  .negative .face, .over .face { stroke: var(--warn); }
  .negative .pill, .over .pill { stroke: var(--warn); }
  .negative .value, .over .value { fill: var(--warn); }
  .over-tag { font-family: var(--font-mono); font-size: 7.5px; font-weight: 800; fill: var(--warn); }
  .dark.over .face { stroke: #f87171; }
  .dark.over .pill { stroke: #f87171; }
  .dark.over .value, .dark .over-tag { fill: #f87171; }
  .mark { fill: var(--accent); }
</style>

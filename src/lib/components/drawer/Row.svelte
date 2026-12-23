<script lang="ts">
  import type { Snippet } from "svelte";

  // One row of the route list (UX.md §6): the hose runs down the left as a
  // rail, and a part that is a stop has its circle on it.
  let { up = 0, down = up, node, edge = false, water = false, side = false, wet = false, hook = "pale", beside = "stop", height = 44, onpress, open, label, tour, children }: {
    /** The rail's thickness above and below the row's middle, px; 0 leaves a gap. */
    up?: number;
    down?: number;
    node?: "stop" | "open" | "warn";
    /** The open hose: a dark edge along its rail. */
    edge?: boolean;
    /** Past an open nozzle: drops instead of hose. */
    water?: boolean;
    /** Another line's stop, beside the rail; "own" is indented without a hook. */
    side?: boolean | "own";
    /** The rail carries the pump's supply: blue all along, or only above the stop. */
    wet?: boolean | "above";
    /** The hose to a side stop: full colour with water in it, grey without. */
    hook?: "pale" | "live" | "dry";
    beside?: "stop" | "open" | "warn";
    height?: number;
    /** The whole row opens its part. */
    onpress?: () => void;
    open?: boolean;
    label?: string;
    tour?: string;
    children: Snippet;
  } = $props();
</script>

<div class="row" class:side={!!side} style:min-height={`${height}px`} data-tour={tour}>
  <div class="rail" aria-hidden="true">
    {#if up && up === down && !node}<i class:edge class:wet={!!wet} class="whole" style:--w={`${up}px`}></i>
    {:else}
    {#if up}<i class:edge class:wet={!!wet} class="above" style:--w={`${up}px`}></i>{/if}
    {#if down}<i class:edge class:wet={wet === true} class="below" style:--w={`${down}px`}></i>{/if}
    {/if}
    {#if water}<b></b>{/if}
    {#if side === true}<s class={hook}></s><em class={["beside", beside]}></em>{/if}
    {#if node}<em class={node}></em>{/if}
  </div>
  {#if onpress}
    <button type="button" class="body" onclick={onpress} aria-expanded={open} aria-label={label}>{@render children()}</button>
  {:else}
    <div class="body">{@render children()}</div>
  {/if}
</div>

<style>
  .row { position: relative; display: flex; padding: 0 var(--drawer-right) 0 var(--rail); }
  .rail { position: absolute; left: 0; top: 0; bottom: 0; width: var(--rail); }
  .rail i { position: absolute; left: var(--rail-mid); width: var(--w); margin-left: calc(var(--w) / -2); background: var(--street-hose); }
  .rail i.wet { background: var(--street-water); }
  .whole { top: -0.5px; bottom: -0.5px; }
  .above { top: -0.5px; height: calc(50% + 1px); }
  .below { top: 50%; height: calc(50% + 0.5px); }
  .rail i.edge { box-shadow: -3.5px 0 0 var(--street-ink), 3.5px 0 0 var(--street-ink); }
  .rail b { position: absolute; top: 0; bottom: 0; left: calc(var(--rail-mid) - 4px); width: 8px; background: radial-gradient(circle at 4px 7px, var(--street-water) 3.8px, transparent 4.2px) 0 0 / 8px 14px no-repeat round; }
  em { position: absolute; left: var(--rail-mid); top: 50%; width: 28px; height: 28px; margin: -14px 0 0 -14px; border: 5px solid var(--street-ink); border-radius: 50%; background: var(--street-sign); }
  em.open { background: var(--street-ink); }
  em.warn { background: var(--street-warn); }
  /* Another line leaving here: a pale hose to its own small stop. */
  s { position: absolute; left: calc(var(--rail-mid) - 4.5px); top: 0; width: calc(var(--rail) - var(--rail-mid) + 6px); height: calc(50% + 4.5px); border: solid color-mix(in srgb, var(--street-hose) 55%, var(--street-sign)); border-width: 0 0 9px 9px; border-bottom-left-radius: 20px; z-index: -1; }
  s.live { border-color: var(--street-hose); }
  s.dry { border-color: color-mix(in srgb, var(--street-ink) 30%, var(--street-sign)); }
  .row.side { isolation: isolate; }
  em.beside { left: calc(var(--rail) + 6px); width: 20px; height: 20px; margin: -10px 0 0 -10px; border-width: 4.5px; }
  .body { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .side .body { padding-left: 22px; }
  button.body { border: 0; background: none; text-align: left; font-size: 17px; padding-block: 0; padding-right: 0; padding-left: 0; }
  .side button.body { padding-left: 22px; }
  @media (hover: hover) { button.body:hover { background: linear-gradient(to right, transparent, color-mix(in srgb, var(--street-ink) 8%, transparent) 12px); } }
</style>

<script lang="ts">
  import type { PieceId } from "$lib/format/pieces.ts";
  let { id }: { id: PieceId } = $props();
</script>

<svg viewBox="0 0 36 24" width="36" height="24" aria-hidden="true">
  {#if id === "hose-1-1/2" || id === "hose-2-1/2"}
    {@const w = id === "hose-1-1/2" ? 5 : 8}
    {@const axis = 'M4 13 C12 13 12 9 19 10 S26 13 32 12'}
    <path class="outline" d={axis} stroke-width={w + 1.8} />
    <path class="hose" d={axis} stroke-width={w} />
    {#each [4, 32] as x}
      <rect class="steel" x={x-2.5} y={(x === 4 ? 13 : 12) - w / 2 - 2} width="5" height={w + 4} rx="1" />
    {/each}
  {:else if id === "wye" || id === "trifurca"}
    {#each (id === 'trifurca' ? [-29, 0, 29] : [-29, 29]) as angle}
      <g transform={`rotate(${angle} 13 12)`}>
        <path class="steel" d="M12 9h17v6H12z"/>
        <rect class="steel" x="27" y="8.2" width="4" height="7.6" rx=".8"/>
        <path class="handle" d="M18 10h6"/>
      </g>
    {/each}
    <path class="steel" d="M4 9h5q3-3 7-1l3 4-3 4q-4 2-7-1H4Z"/>
    <rect class="steel" x="2" y="7" width="5" height="10" rx="1"/>
  {:else if id === "fog" || id === "smooth-bore"}
    {#if id === "fog"}
      <path class="spray" d="m24 11 11-5v14l-11-5Z"/>
      <rect class="rubber" x="17" y="8" width="8" height="10" rx="2"/>
    {:else}
      <path class="jet" d="M25 13h9"/>
      <path class="steel" d="m16 9 10 2.5v3L16 17Z"/>
    {/if}
    <path class="steel" d="m5 10 12-1v8L5 16Z"/>
    <path class="bale" d="M8 10 6 5q0-1 2-1h6l3 5"/>
    <rect class="steel" x="2" y="8.5" width="4" height="9" rx="1"/>
  {:else}
    <circle class="erase" cx="18" cy="12" r="9" />
    <path class="erase-x" d="M 14 8 L 22 16 M 22 8 L 14 16" />
  {/if}
</svg>

<style>
  svg { stroke-linejoin: round; flex: none; }
  .hose { stroke: var(--street-hose); fill: none; stroke-linecap: butt; }
  .outline { fill: none; stroke: var(--street-sign); }
  .steel { fill: #9fb0c2; stroke: #23303f; stroke-width: 1.1; }
  .rubber { fill: #334150; stroke: #9fb0c2; stroke-width: 1; }
  .handle { stroke: var(--street-hose); stroke-width: 2.1; stroke-linecap: round; }
  .bale { fill: none; stroke: currentColor; stroke-width: 1.8; }
  .spray { fill: var(--street-water); opacity: 0.65; }
  .jet { stroke: var(--street-water); stroke-width: 3; stroke-linecap: round; }
  .erase { fill: none; stroke: currentColor; stroke-width: 2; }
  .erase-x { stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; }
</style>

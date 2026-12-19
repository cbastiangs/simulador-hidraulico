<script lang="ts">
  import { PIECES, type PieceId, type Piece } from "$lib/format/pieces.ts";

  // The "Piezas" strip (UX.md §2 "Pieces"): a column on the canvas's left
  // edge on wider screens, a row in the phone's tray. Tapping a piece picks
  // it (the canvas lights where it can go); tapping it again puts it back.
  let {
    armed,
    onPick,
    row = false,
    available = PIECES,
  }: {
    armed: PieceId | null;
    onPick: (piece: PieceId | null) => void;
    /** The phone's tray: one scrolling row instead of a column. */
    row?: boolean;
    available?: readonly Piece[];
  } = $props();
</script>

{#snippet icon(id: PieceId)}
  <svg viewBox="0 0 36 24" width="36" height="24" aria-hidden="true">
    {#if id === "hose-1-1/2" || id === "hose-2-1/2"}
      {@const w = id === "hose-1-1/2" ? 5 : 8}
      {@const axis = 'M4 13 C12 13 12 9 19 10 S26 13 32 12'}
      <path class="outline" d={axis} stroke-width={w + 1.8} />
      <path class="hose" d={axis} stroke-width={w} />
      <path class="sheen" d={axis} stroke-width={Math.max(1, w * 0.16)} transform="translate(0 -1.6)" />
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
{/snippet}

<div class="strip" style:--piece-count={available.length} class:row role="toolbar" aria-label="Piezas: elige una y toca dónde ponerla">
  {#if !row}<span class="title">Piezas</span>{/if}
  {#each available as p (p.id)}
    <button
      type="button"
      class="piece"
      class:on={armed === p.id}
      class:eraser={p.id === "eraser"}
      aria-pressed={armed === p.id}
      title={p.id === "eraser" ? "Quitar: toca lo que quieras quitar" : `${p.name}: toca dónde ponerlo`}
      onclick={() => onPick(armed === p.id ? null : p.id)}
    >
      {@render icon(p.id)}
      <span>{p.label}</span>
    </button>
  {/each}
</div>

<style>
  /* Desktop CAD rail: sleek single-column dark-bezel strip matching Panel de bomba
     and the dark Perfil stage, reclaiming +44 px of horizontal drawing width while
     fitting all seven 44 px pieces without clipping. */
  .strip {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 5px 4px;
    width: 72px;
    flex: none;
    overflow-y: auto;
    border-right: 1px solid #263445;
    background: #131c28;
    color: #e2e8f0;
  }
  .title { font-size: 9px; font-weight: 750; text-transform: uppercase; letter-spacing: 0.08em; color: #8da0b5; text-align: center; padding: 1px 0 3px; }
  /* The phone's tray: every piece in one row, no scrolling (390 px fits seven). */
  .strip.row { display: grid; grid-template-columns: repeat(var(--piece-count, 7), minmax(0, 1fr)); width: auto; overflow: hidden; padding: 6px 4px; border-right: 0; border-top: 1px solid var(--line); background: var(--surface-2); color: var(--ink); }
  .row .piece { min-width: 0; font-size: 10px; padding: 4px 0; color: var(--ink); }
  .row .piece:hover { background: var(--surface); border-color: var(--line); }
  .row svg { width: 32px; }
  .piece { display: grid; justify-items: center; align-content: center; gap: 1px; min-height: 44px; min-width: 0; padding: 3px 2px; border-radius: var(--radius-sm); border: 1px solid transparent; background: transparent; color: #dbe5f0; font-size: 10px; font-weight: 650; cursor: pointer; flex: none; }
  .piece:hover { background: #1c2838; border-color: #33465c; }
  .piece.on { border-color: #4c9aff; background: rgba(76, 154, 255, 0.16); color: #7db8ff; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25); }
  .piece.eraser { color: #f87171; }
  .piece.eraser.on { border-color: #f87171; background: rgba(248, 113, 113, 0.16); }
  .piece:focus-visible { outline: 2px solid #4c9aff; outline-offset: 1px; }
  svg { stroke-linejoin: round; }
  .strip:not(.row) svg { width: 32px; height: 20px; }
  .hose { stroke: #e06d53; fill: none; stroke-linecap: butt; }
  .outline { fill: none; stroke: #0d131a; }
  .sheen { fill: none; stroke: #fff; stroke-opacity: 0.35; stroke-width: 1.4; }
  .steel { fill: #9fb0c2; stroke: #23303f; stroke-width: 1.1; }
  .rubber { fill: #334150; stroke: #9fb0c2; stroke-width: 1; }
  .handle { stroke: #e06d53; stroke-width: 2.1; stroke-linecap: round; }
  .bale { fill: none; stroke: #e2e8f0; stroke-width: 1.8; }
  .row .bale { stroke: var(--ink); }
  .spray { fill: #38bdf8; opacity: 0.65; }
  .jet { stroke: #38bdf8; stroke-width: 3; stroke-linecap: round; }
  .erase { fill: none; stroke: #f87171; stroke-width: 2; }
  .erase-x { stroke: #f87171; stroke-width: 2.4; stroke-linecap: round; }
</style>

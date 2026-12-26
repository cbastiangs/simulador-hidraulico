<script lang="ts">
  import PieceIcon from "./PieceIcon.svelte";
  import { PIECES, type PieceId } from "$lib/format/pieces.ts";
  import Icon from "./Icon.svelte";

  // `Agregar pieza` (UX.md §6): choose a piece here, then tap where it goes on the street.
  let { onPick, onClose }: { onPick: (piece: PieceId) => void; onClose: () => void } = $props();
  let heading: HTMLHeadingElement | undefined = $state();
  $effect(() => heading?.focus({ preventScroll: true }));
</script>

<section class="popup" data-over aria-labelledby="pieces-title">
  <header><h2 id="pieces-title" tabindex="-1" bind:this={heading}>Agregar pieza</h2><button type="button" class="st-icon" aria-label="Cerrar" onclick={onClose}><Icon name="close" size={24} /></button></header>
  <p>Elige una y toca dónde va en la calle.</p>
  {#each PIECES.filter((p) => p.id !== "eraser") as p (p.id)}
    <button type="button" class="st-menu" onclick={() => onPick(p.id)}><span class="name"><PieceIcon id={p.id} />{p.name}</span></button>
  {/each}
</section>

<style>
  h2 { outline: none; }
  p { margin: 0 0 4px; font-size: 14px; font-weight: 500; }
  .st-menu { font-size: 17px; }
  .name { display: inline-flex; align-items: center; gap: 12px; }
</style>

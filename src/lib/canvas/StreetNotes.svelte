<script lang="ts">
  import { PIECES, type PieceId } from "$lib/format/pieces.ts";

  // Over the top of the street, in 2D and in 3D: the piece that is picked up,
  // then the last message.
  let { armed, toast, onCancel }: { armed: PieceId | null; toast: string; onCancel: () => void } = $props();
  const piece = $derived(PIECES.find((p) => p.id === armed));
</script>

<div class="notes">
  {#if piece}
    <div class="armed" role="status">
      <span>{piece.name}: toca un punto marcado</span>
      <button type="button" onclick={onCancel}>Cancelar</button>
    </div>
  {/if}
  {#if toast}<div class="toast" role="status">{toast}</div>{/if}
</div>

<style>
  .notes { position: absolute; z-index: 8; top: 10px; left: 12px; right: 12px; display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: none; }
  .armed { pointer-events: auto; display: flex; align-items: center; gap: 10px; padding: 3px 3px 3px 12px; border: 3px solid var(--street-ink); border-radius: 4px; background: var(--street-sign); color: var(--street-ink); font-family: var(--font-street); font-size: 17px; font-weight: 600; }
  .armed button { min-height: 44px; padding: 0 15px; border: 3px solid var(--street-ink); border-radius: 22px; background: var(--street-sign); color: inherit; font-family: inherit; font-weight: 700; cursor: pointer; white-space: nowrap; }
  .toast { padding: 7px 12px; border-radius: 4px; background: var(--street-ink); color: var(--street-sign); font-family: var(--font-street); font-size: 17px; font-weight: 600; pointer-events: none; }
</style>

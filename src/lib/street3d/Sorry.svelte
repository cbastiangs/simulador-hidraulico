<script lang="ts">
  import type { Trouble } from "./picture.svelte.ts";

  // In place of a 3D picture that cannot be drawn (UX.md §11, "States"): what
  // happened, and every way out there is.
  let { trouble, onRetry, back }: {
    trouble: Trouble;
    onRetry: () => void;
    back?: { text: string; go: () => void };
  } = $props();
</script>

<div class="sorry st" role="status">
  <p>{trouble === "lost" ? "La vista 3D se detuvo." : "Este navegador no puede dibujar la vista 3D."}</p>
  <div>
    {#if trouble === "lost"}<button type="button" class="st-pill" onclick={onRetry}>Reintentar</button>{/if}
    {#if back}<button type="button" class="st-pill" onclick={back.go}>{back.text}</button>{/if}
  </div>
</div>

<style>
  .sorry { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 16px; text-align: center; font-size: 19px; font-weight: 600; background: var(--street-sky); }
  p { margin: 0; }
  div div { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
</style>

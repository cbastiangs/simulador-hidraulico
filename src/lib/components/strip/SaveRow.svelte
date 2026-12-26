<script lang="ts">
  import type { SaveTrouble } from "../../../state/workspace.svelte.ts";
  import Icon from "../drawer/Icon.svelte";

  // The open lay is not being kept (UX.md §10.13): why, and the way to keep it.
  let { trouble, onDownload, onForget, onSave, onHide }: {
    trouble: SaveTrouble;
    /** The stored lay that cannot be read, as a file. */
    onDownload: () => void;
    onForget: () => void;
    /** The open lay, as a file. */
    onSave: () => void;
    onHide: () => void;
  } = $props();
</script>

<div class="line">
  <p class="st-warn" role="status"><Icon name="warn" /><span>
    {#if trouble === "unreadable"}<b>No pudimos abrir tu tendida anterior.</b> Sigue guardada, pero lo que hagas ahora no se guarda.
    {:else}<b>Tu tendida no se está guardando.</b> Este navegador no lo permite: se pierde al cerrar la página.{/if}
  </span></p>
  <div class="acts">
    {#if trouble === "unreadable"}
      <button type="button" class="st-pill" onclick={onDownload}>Descargarla</button>
      <button type="button" class="st-pill" onclick={onForget}>Olvidarla</button>
    {:else}
      <button type="button" class="st-pill" onclick={onSave}>Guardar en un archivo</button>
    {/if}
    <button type="button" class="st-icon" aria-label="Ocultar el aviso" onclick={onHide}><Icon name="close" size={22} /></button>
  </div>
</div>

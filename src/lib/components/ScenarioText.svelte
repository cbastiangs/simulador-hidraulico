<script lang="ts">
  import Icon from "./drawer/Icon.svelte";

  // A lay as text, a page of the ☰ menu (UX.md §6; lib/share.ts): "paste"
  // takes a copied lay or a link; "copy" shows the text to copy by hand where
  // the browser keeps the clipboard closed (an http address on the station's
  // network, an older phone).
  let { mode, text = "", onOpen }: {
    mode: "copy" | "paste";
    /** What to copy. */
    text?: string;
    /** Opens a pasted text; why it could not, or null. */
    onOpen: (text: string) => Promise<string | null>;
  } = $props();

  let area: HTMLTextAreaElement | undefined = $state();
  let draft = $state("");
  let error = $state("");
  $effect(() => {
    if (mode === "copy") area?.select();
    else area?.focus();
  });
  async function open(event: SubmitEvent) {
    event.preventDefault();
    error = (await onOpen(draft)) ?? "";
  }
</script>

{#if mode === "copy"}
  <div class="page">
    <p id="text-help">El navegador no dejó copiar solo. Selecciona el texto y cópialo.</p>
    <textarea bind:this={area} value={text} readonly rows="9" spellcheck="false" aria-label="Tendida para copiar" aria-describedby="text-help"></textarea>
  </div>
{:else}
  <form class="page" onsubmit={open}>
    <p id="text-help">Pega aquí un enlace o una tendida copiada como texto. Reemplaza la de ahora; vuelves con Deshacer.</p>
    <textarea bind:this={area} bind:value={draft} oninput={() => (error = "")} rows="9" spellcheck="false" aria-label="Tendida para pegar" aria-describedby="text-help"></textarea>
    {#if error}<p class="st-warn" role="alert"><Icon name="warn" size={20} />{error}</p>{/if}
    <button type="submit" class="st-pill on" disabled={!draft.trim()}>Abrir</button>
  </form>
{/if}

<style>
  .page { display: grid; gap: 12px; justify-items: start; padding-top: 6px; }
  p { margin: 0; font-size: 17px; font-weight: 500; }
  textarea { box-sizing: border-box; width: 100%; padding: 10px 12px; border: 3px solid var(--street-ink); border-radius: 4px; background: var(--street-sign); color: inherit; font: 500 16px/1.4 ui-monospace, monospace; resize: vertical; }
  textarea:focus-visible { outline: 3px solid var(--street-water); outline-offset: 2px; }
</style>

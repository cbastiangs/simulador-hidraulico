<script lang="ts">
  import WaterHammerLab, { type WaterHammerSeed } from "./WaterHammerLab.svelte";

  let {
    open = false,
    seed = null,
    onClose,
    onOpenManual,
  }: {
    open: boolean;
    seed?: WaterHammerSeed | null;
    onClose: () => void;
    onOpenManual?: () => void;
  } = $props();

  let dialog: HTMLDialogElement | undefined = $state();

  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  });
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="wh-dialog-title"
  onclose={() => { if (open) onClose(); }}
  onclick={(e) => { if (e.target === dialog) onClose(); }}
>
  <header class="head">
    <div class="title-block">
      <span class="badge">Osciloscopio 1D · MOC</span>
      <h2 id="wh-dialog-title">Golpe de ariete al cerrar el pitón</h2>
    </div>
    <div class="head-actions">
      {#if onOpenManual}
        <button type="button" class="manual-btn" onclick={onOpenManual}>? Manual</button>
      {/if}
      <button type="button" class="close-btn" aria-label="Cerrar osciloscopio de golpe de ariete" onclick={onClose}>✕</button>
    </div>
  </header>

  <div class="body">
    {#if open}
      <WaterHammerLab {seed} />
    {/if}
  </div>
</dialog>

<style>
  dialog {
    width: min(980px, calc(100vw - 20px));
    max-height: calc(100dvh - 20px);
    padding: 0;
    border: 1px solid var(--panel-line);
    border-radius: 14px;
    background: var(--panel);
    color: var(--panel-ink);
    box-shadow: var(--shadow-float);
    overflow: hidden;
  }
  dialog[open] {
    display: flex;
    flex-direction: column;
  }
  dialog::backdrop {
    background: rgba(5, 10, 18, 0.72);
    backdrop-filter: blur(2px);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--panel-line);
    background: var(--panel-well);
  }
  .title-block {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
    min-width: 0;
  }
  .badge {
    padding: 3px 8px;
    border-radius: 4px;
    background: rgba(239, 68, 68, 0.16);
    border: 1px solid rgba(239, 68, 68, 0.45);
    color: #fca5a5;
    font-size: 11px;
    font-weight: 750;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .title-block h2 {
    margin: 0;
    font-size: 17px;
    color: #fff;
  }
  .head-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .manual-btn,
  .close-btn {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid var(--panel-line);
    background: var(--panel-2);
    color: var(--panel-ink);
    font: inherit;
    font-size: 13px;
    font-weight: 650;
    cursor: pointer;
  }
  .close-btn {
    min-width: 44px;
    padding: 0;
    font-size: 16px;
  }
  .manual-btn:hover,
  .close-btn:hover {
    border-color: var(--accent);
    color: #fff;
  }
  .body {
    min-height: 0;
    overflow: auto;
    padding: 14px;
    overscroll-behavior: contain;
  }
</style>

<script lang="ts">
  import Icon from "./drawer/Icon.svelte";
  import Round from "./drawer/Round.svelte";

  // Undo, redo and ☰: atop the drawer on a computer, in the header elsewhere.
  let { canUndo, canRedo, onUndo, onRedo, onMenu, live = false, redo = true, history = true, spread = false }: {
    canUndo: boolean;
    canRedo: boolean;
    onUndo: () => void;
    onRedo: () => void;
    onMenu: () => void;
    /** A drill or live run is on: a dot on ☰. */
    live?: boolean;
    redo?: boolean;
    history?: boolean;
    spread?: boolean;
  } = $props();
</script>

<div class="tools" class:spread>
  {#if history}
    <Round icon="undo" label="Deshacer (Ctrl+Z)" disabled={!canUndo} onpress={onUndo} />
    {#if redo}<Round icon="redo" label="Rehacer (Ctrl+Shift+Z)" disabled={!canRedo} onpress={onRedo} />{/if}
  {/if}
  <button type="button" class="st-icon menu" data-tour="help" aria-haspopup="dialog" aria-label={`Menú${live ? ", hay un simulacro en marcha" : ""}`} title="Menú" onclick={onMenu}><Icon name="menu" size={26} />{#if live}<i></i>{/if}</button>
</div>

<style>
  .tools { display: flex; align-items: center; gap: 10px; }
  .spread .menu { margin-left: auto; }
  .menu { position: relative; }
  i { position: absolute; right: 5px; top: 7px; width: 11px; height: 11px; border: 2px solid var(--street-sign); border-radius: 50%; background: var(--street-ink); }
</style>

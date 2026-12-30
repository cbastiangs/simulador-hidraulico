<script lang="ts">
  import { DRILLS, type DrillDefinition } from "../../model/drills.ts";
  import Icon from "./drawer/Icon.svelte";

  // `Simulacros` (UX.md §6): what the radio says is wrong, never why.
  let { open, live, activeDrillId = null, onStartDrill, onStartLiveCurrent, onOperate, onClose }: {
    open: boolean;
    /** The missions with a clock are offered too (availability.ts). */
    live: boolean;
    activeDrillId?: string | null;
    onStartDrill: (drill: DrillDefinition) => void;
    onStartLiveCurrent: () => void;
    /** The practices with a clock are on the truck's own controls. */
    onOperate: () => void;
    onClose: () => void;
  } = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  const groups = $derived([
    { name: "¿Qué está fallando?", drills: DRILLS.filter((d) => d.kind === "fault") },
    ...(live ? [{ name: "Operar en vivo", drills: DRILLS.filter((d) => d.kind === "live") }] : []),
  ]);

  $effect(() => {
    if (open && !dialog?.open) dialog?.showModal();
    else if (!open && dialog?.open) dialog.close();
  });
  function start(drill: DrillDefinition) {
    onClose();
    onStartDrill(drill);
  }
</script>

<dialog class="st" bind:this={dialog} aria-labelledby="drills-title" onclose={onClose} onclick={(e) => e.target === dialog && onClose()}>
  <div class="inside">
    <header>
      <h2 id="drills-title">Simulacros</h2>
      <button type="button" class="st-icon" aria-label="Cerrar los simulacros" onclick={onClose}><Icon name="close" size={24} /></button>
    </header>
    <p>Una cuadrilla llama por radio. Busca qué falla y arréglalo en la tendida o en el panel. Tu tendida queda guardada y vuelve al salir.</p>
    {#each groups as group (group.name)}
      <h3>{group.name}</h3>
      {#each group.drills as drill (drill.id)}
        <button type="button" class="drill" aria-current={drill.id === activeDrillId || undefined} onclick={() => start(drill)}>
          <b>{drill.title}</b><span>{drill.symptom}</span><small>{drill.difficulty}{drill.id === activeDrillId ? ", abierto ahora" : ""}</small>
        </button>
      {/each}
    {/each}
    {#if live}<button type="button" class="st-link" onclick={() => { onClose(); onStartLiveCurrent(); }}>Grabar la tendida abierta en vivo</button>{/if}
    <h3>Con reloj</h3>
    <button type="button" class="st-link" onclick={() => { onClose(); onOperate(); }}>Prácticas en Operar <Icon name="right" size={18} /></button>
  </div>
</dialog>

<style>
  dialog { width: min(560px, calc(100vw - 24px)); max-height: min(86dvh, 780px); padding: 0; border: 3px solid var(--street-ink); border-radius: 6px; overflow: hidden; }
  dialog::backdrop { background: rgb(16 33 63 / 0.35); }
  .inside { max-height: inherit; overflow-y: auto; padding: 8px 18px 14px; }
  header { display: flex; align-items: center; margin-right: -10px; }
  h2 { flex: 1; margin: 0; font-size: 26px; }
  h3 { margin: 14px 0 0; padding-top: 10px; border-top: 2.5px solid var(--street-ink); font-size: 14px; font-weight: 600; }
  p { margin: 2px 0 0; }
  .drill { display: grid; gap: 3px; width: 100%; padding: 11px 0; border: 0; border-bottom: 1.5px solid color-mix(in srgb, var(--street-ink) 22%, transparent); background: none; text-align: left; font-size: 16px; line-height: 1.3; }
  .drill b { font-size: 19px; }
  .drill small { font-size: 14px; }
  .drill:last-of-type { border-bottom: 0; }
  @media (hover: hover) { .drill:hover b { text-decoration: underline; text-underline-offset: 3px; } }
</style>

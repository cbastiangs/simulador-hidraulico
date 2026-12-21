<script lang="ts">
  import { resolve } from "$app/paths";
  import { readLibraryDetailed, type SavedLay } from "$lib/library.ts";
  import type { AppDocument } from "../../model/document.ts";
  import {
    CONTENT_GROUP_LABELS,
    PRACTICE_SECTION_LABELS,
    type ContentGroup,
    type ExampleEntry,
    type PracticeEntry,
    type PracticeSection,
  } from "../../model/content/catalog.ts";
  import { SPECIAL_SCENARIOS, type SpecialScenarioId } from "../../state/session.svelte.ts";

  export type PickerGroup = ContentGroup | "special" | "saved";

  const PRACTICE_SECTION_NOTES: Readonly<Record<PracticeSection, string>> = {
    editor: "Carga una tendida guiada en el editor (puedes volver con Deshacer).",
    independent: "Abre un banco aparte; al volver recuperas tu tendida actual.",
  };

  let {
    examples,
    practices,
    current,
    activeSpecial = null,
    onPick,
    onPickSpecial,
    onOpenSaved,
    onManageSaved,
  }: {
    examples: readonly ExampleEntry[];
    practices: readonly PracticeEntry[];
    current: string | null;
    activeSpecial?: SpecialScenarioId | null;
    onPick: (id: string) => void;
    onPickSpecial: (id: SpecialScenarioId) => void;
    onOpenSaved: (doc: AppDocument) => void;
    onManageSaved: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let group = $state<PickerGroup>("examples");
  let content: HTMLDivElement;
  let savedRows = $state<SavedLay[]>([]);
  let quarantinedCount = $state(0);
  let savedError = $state(false);

  function loadSaved() {
    try {
      const snap = readLibraryDetailed();
      savedRows = snap.rows;
      quarantinedCount = snap.quarantined.length;
      savedError = false;
    } catch {
      savedRows = [];
      quarantinedCount = 0;
      savedError = true;
    }
  }

  export function show(next: PickerGroup) {
    loadSaved();
    group = next;
    dialog.showModal();
    content.scrollTop = 0;
  }

  function switchGroup(next: PickerGroup) {
    if (next === "saved") loadSaved();
    group = next;
    content.scrollTop = 0;
  }

  function pick(id: string) {
    dialog.close();
    onPick(id);
  }

  function pickSpecial(id: SpecialScenarioId) {
    dialog.close();
    onPickSpecial(id);
  }

  function openSaved(doc: AppDocument) {
    dialog.close();
    onOpenSaved(doc);
  }

  function manageSaved() {
    dialog.close();
    onManageSaved();
  }
</script>

<dialog bind:this={dialog} onclick={(e) => e.target === dialog && dialog.close()} aria-labelledby="picker-title">
  <header>
    <h2 id="picker-title">Cambiar escenario</h2>
    <button class="close" type="button" aria-label="Cerrar selector de escenarios" onclick={() => dialog.close()}>✕</button>
  </header>
  <div class="groups" role="group" aria-label="Tipo de tendida">
    <button type="button" aria-pressed={group === "examples"} onclick={() => switchGroup("examples")}>{CONTENT_GROUP_LABELS.examples}</button>
    <button type="button" aria-pressed={group === "practices"} onclick={() => switchGroup("practices")}>{CONTENT_GROUP_LABELS.practices}</button>
    <button type="button" aria-pressed={group === "special"} onclick={() => switchGroup("special")}>Redes y torre</button>
    <button type="button" aria-pressed={group === "saved"} onclick={() => switchGroup("saved")}>Mis líneas{savedRows.length ? ` (${savedRows.length})` : ""}</button>
  </div>
  <div class="choices" bind:this={content}>
    {#if group === "examples"}
      {#each examples as item (item.id)}
        <button type="button" class="option" aria-current={!activeSpecial && item.id === current} onclick={() => pick(item.id)}>
          <strong>{item.title}</strong>
          {#if item.description}<span>{item.description}</span>{/if}
          {#if !activeSpecial && item.id === current}<span class="current">Tendida actual</span>{/if}
        </button>
      {/each}
    {:else if group === "practices"}
      {#each practices as item, index (item.id)}
        {#if index === 0 || practices[index - 1]?.section !== item.section}
          <h3>{PRACTICE_SECTION_LABELS[item.section]}</h3>
          <p class="section-note">{PRACTICE_SECTION_NOTES[item.section]}</p>
        {/if}
        {#if item.kind === "route"}
          <a class="option practice-link" href={resolve(item.path)}>
            <strong>{item.title}</strong>
            {#if item.description}<span>{item.description}</span>{/if}
            <span class="route-note">Abre banco aparte ↗</span>
          </a>
        {:else}
          <button type="button" class="option" aria-current={!activeSpecial && item.id === current} onclick={() => pick(item.id)}>
            <strong>{item.title}</strong>
            {#if item.description}<span>{item.description}</span>{/if}
            {#if !activeSpecial && item.id === current}<span class="current">Tendida actual</span>{/if}
          </button>
        {/if}
      {/each}
    {:else if group === "special"}
      <p class="section-note">Escenarios de varios camiones o plataforma aérea. Tu tendida principal se mantiene guardada para volver en un toque.</p>
      <h3>Redes multi-camión (Solver GGA)</h3>
      {#each SPECIAL_SCENARIOS.filter((s) => s.section === "networks") as item (item.id)}
        <button type="button" class="option" aria-current={activeSpecial === item.id} onclick={() => pickSpecial(item.id)}>
          <strong>{item.title}</strong>
          <span>{item.description}</span>
          {#if activeSpecial === item.id}<span class="current">Escenario activo</span>{/if}
        </button>
      {/each}
      <h3>Aparatos especiales</h3>
      {#each SPECIAL_SCENARIOS.filter((s) => s.section === "aerial") as item (item.id)}
        <button type="button" class="option" aria-current={activeSpecial === item.id} onclick={() => pickSpecial(item.id)}>
          <strong>{item.title}</strong>
          <span>{item.description}</span>
          {#if activeSpecial === item.id}<span class="current">Escenario activo</span>{/if}
        </button>
      {/each}
    {:else}
      <p class="section-note">Tu tendida actual se guarda sola en este navegador. Aquí aparecen tus copias con nombre.</p>
      <button type="button" class="manage" onclick={manageSaved}>Guardar copia o administrar Mis líneas…</button>
      {#if savedError}
        <p class="saved-alert" role="alert">No se pudieron leer las líneas guardadas. Puedes exportar la tendida actual; no se sobrescribirá la biblioteca.</p>
      {:else}
        {#if quarantinedCount > 0}
          <p class="saved-alert" role="status">
            ⚠ {quarantinedCount === 1 ? "1 copia guardada está en cuarentena" : `${quarantinedCount} copias guardadas están en cuarentena`} (no se pudo leer). Ábrela en «Mis líneas» para descargar respaldo o limpiarla.
          </p>
        {/if}
        {#if !savedRows.length}
          <p class="section-note">Todavía no tienes copias guardadas.</p>
        {:else}
          {#each savedRows as row (row.id)}
            <button type="button" class="option" onclick={() => openSaved(row.scenario)}>
              <strong>{row.name}</strong>
              <span>Copia guardada · {new Date(row.updatedAt).toLocaleDateString("es-PE")}</span>
            </button>
          {/each}
        {/if}
      {/if}
    {/if}
  </div>
</dialog>

<style>
  dialog { width: min(540px, calc(100% - 24px)); max-height: calc(100dvh - 24px); padding: 0; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); color: var(--ink); }
  dialog[open] { display: flex; flex-direction: column; }
  dialog::backdrop { background: #0007; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px 6px; }
  h2 { font-size: 20px; margin: 0; }
  button { min-height: 44px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); cursor: pointer; }
  .close { min-width: 44px; }
  .groups { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 14px 10px; }
  .groups button { flex: 1 1 110px; padding: 5px 8px; font-weight: 600; font-size: 13px; }
  .groups button[aria-pressed=true], .option[aria-current=true] { border-color: var(--accent); background: var(--accent-soft); }
  .choices { min-height: 0; overflow: auto; display: grid; grid-auto-rows: max-content; gap: 6px; padding: 2px 14px 14px; overscroll-behavior: contain; }
  h3 { margin: 8px 0 0; font-size: 15px; }
  .section-note { margin: 0 0 4px; color: var(--muted); font-size: 13px; line-height: 1.4; }
  .saved-alert { margin: 0; color: var(--warn); font-size: 13px; line-height: 1.4; }
  .manage { padding: 8px 12px; font-weight: 600; color: var(--accent); border-color: var(--accent); background: var(--accent-soft); text-align: left; }
  .option { display: grid; gap: 2px; min-width: 0; padding: 8px 12px; text-align: left; overflow-wrap: anywhere; }
  .practice-link { min-height: 44px; color: inherit; background: var(--surface); border: 1px solid var(--line); border-radius: 8px; text-decoration: none; }
  .option:hover { background: var(--accent-soft); }
  .option span { color: var(--muted); font-size: 13px; }
  .option .current, .option .route-note { font-weight: 600; color: var(--accent); }
</style>

<script lang="ts">
  import { tick } from "svelte";
  import type { AppDocument } from "../../model/document.ts";
  import { changeLibrary, readLibraryDetailed, downloadScenario, downloadQuarantinedRows, type LibrarySnapshot, type QuarantinedRow, type SavedLay } from "$lib/library.ts";
  import { layPicture } from "$lib/lay-picture.ts";
  import { onOtherTab } from "../../state/storage.ts";
  import Icon from "./drawer/Icon.svelte";
  import LayPicture from "./LayPicture.svelte";

  // `Mis tendidas` (UX.md §6): saving, opening and tidying named copies, in the
  // picker's last tab. It reads the list as it opens, and again when another tab
  // of the browser changes it.
  let { scenario, onOpen }: { scenario: AppDocument; onOpen: (doc: AppDocument) => void } = $props();

  function read(): LibrarySnapshot | null {
    try { return readLibraryDetailed(); } catch { return null; }
  }
  /** Null when it cannot be read: then nothing is written over it. */
  let found = $state.raw(read());
  const ready = $derived(found !== null);
  const rows = $derived<SavedLay[]>(found?.rows ?? []);
  const quarantined = $derived<QuarantinedRow[]>(found?.quarantined ?? []);
  $effect(() => onOtherTab("library", () => (found = read())));
  // svelte-ignore state_referenced_locally
  let name = $state(scenario.scenario.name);
  let message = $state("");
  let failed = $state(false);
  /** The row whose actions are open, and whether its name is being typed. */
  let openId = $state<string | null>(null);
  let renaming = $state(false);
  let removed = $state.raw<{ row: SavedLay; index: number } | null>(null);
  let list: HTMLDivElement;

  const date = (iso: string) => new Date(iso).toLocaleDateString("es-PE", { day: "numeric", month: "short", year: "numeric" });
  const newId = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join("-");
  const named = (doc: AppDocument, title: string): AppDocument => ({ ...doc, scenario: { ...doc.scenario, name: title } });
  const focus = async (selector: string) => {
    await tick();
    list.querySelector<HTMLElement>(selector)?.focus();
  };

  function store(change: (list: LibrarySnapshot) => LibrarySnapshot, text: string) {
    try {
      found = changeLibrary(change);
      message = text;
      failed = false;
      return true;
    } catch {
      message = "No se pudo guardar en este navegador. Exporta un archivo para no perder la tendida.";
      failed = true;
      return false;
    }
  }
  function save(doc: AppDocument, title: string, text: string) {
    const clean = title.trim();
    if (!clean) return;
    removed = null;
    const row = { id: newId(), name: clean, updatedAt: new Date().toISOString(), scenario: named(doc, clean) };
    store((list) => ({ ...list, rows: [row, ...list.rows] }), text);
  }
  function rename(row: SavedLay, title: string) {
    const clean = title.trim();
    if (clean && clean !== row.name) store((list) => ({ ...list, rows: list.rows.map((r) => (r.id === row.id ? { ...r, name: clean, scenario: named(r.scenario, clean), updatedAt: new Date().toISOString() } : r)) }), "Nombre cambiado.");
    renaming = false;
    void focus(`[data-more="${row.id}"]`);
  }
  function remove(row: SavedLay) {
    const index = rows.indexOf(row);
    if (!store((list) => ({ ...list, rows: list.rows.filter((r) => r.id !== row.id) }), "")) return;
    removed = { row, index };
    openId = null;
    void focus("[data-undo]");
  }
  function restore() {
    if (!removed) return;
    const { row, index } = removed;
    if (!store((list) => ({ ...list, rows: list.rows.toSpliced(index, 0, row) }), "")) return;
    removed = null;
    void focus(`[data-more="${row.id}"]`);
  }
  function toggle(id: string) {
    openId = openId === id ? null : id;
    renaming = false;
  }
</script>

{#snippet gone()}
  <div class="gone"><p role="status">Eliminaste «{removed?.row.name}».</p><button type="button" class="st-pill" data-undo onclick={restore}>Deshacer</button></div>
{/snippet}

<form class="save" onsubmit={(e) => { e.preventDefault(); save(scenario, name, "Guardada en este navegador."); }}>
  <label for="lay-name">Guardar la tendida de ahora</label>
  <input id="lay-name" type="text" bind:value={name} maxlength="80" autocomplete="off" required />
  <button type="submit" class="st-pill on" disabled={!ready || !name.trim()}>Guardar</button>
</form>
<div class="under">
  {#if !ready}
    <p class="st-warn" role="alert"><Icon name="warn" /> No se pudieron leer tus tendidas guardadas. No se borra ni se cambia nada; exporta la de ahora para no perderla.</p>
  {:else if failed}
    <p class="st-warn" role="alert"><Icon name="warn" /> {message}</p>
  {:else}
    <p role="status">{message || "Quedan solo en este navegador."}</p>
  {/if}
  <button type="button" class="st-link" onclick={() => downloadScenario(scenario)}>Exportar la de ahora</button>
</div>

{#if quarantined.length}
  <div class="unread">
    <p class="st-warn" role="alert"><Icon name="warn" /> {quarantined.length === 1 ? "Una tendida guardada no se pudo leer. Sigue guardada aparte." : `${quarantined.length} tendidas guardadas no se pudieron leer. Siguen guardadas aparte.`}</p>
    <div class="actions">
      <button type="button" class="st-pill" onclick={() => downloadQuarantinedRows(quarantined)}>Descargar respaldo</button>
      <button type="button" class="st-pill" onclick={() => store(({ rows }) => ({ rows, quarantined: [] }), "Descartadas.")}>Descartar</button>
    </div>
  </div>
{/if}

<div class="list" bind:this={list}>
  {#each rows as row, i (row.id)}
    {#if removed?.index === i}{@render gone()}{/if}
    <article>
      <button type="button" class="open" onclick={() => onOpen(row.scenario)}>
        <span class="pic"><LayPicture picture={layPicture(row.scenario.scenario)} /></span>
        <span class="text"><strong>{row.name}</strong><small>{date(row.updatedAt)}</small></span>
      </button>
      <button type="button" class="st-icon" data-more={row.id} aria-expanded={openId === row.id} aria-label={`Más opciones de ${row.name}`} onclick={() => toggle(row.id)}><Icon name={openId === row.id ? "up" : "more"} size={openId === row.id ? 22 : 26} /></button>
      {#if openId === row.id}
        {#if renaming}
          <form class="actions rename" onsubmit={(e) => { e.preventDefault(); rename(row, new FormData(e.currentTarget).get("name") as string); }}>
            <input type="text" name="name" aria-label="Nombre nuevo" value={row.name} maxlength="80" autocomplete="off" required />
            <button type="submit" class="st-pill on">Listo</button>
          </form>
        {:else}
          <div class="actions">
            <button type="button" class="st-pill" onclick={() => { renaming = true; void focus("[name=name]"); }}>Cambiar nombre</button>
            <button type="button" class="st-pill" onclick={() => { save(row.scenario, `${row.name.slice(0, 72)} (copia)`, "Copia creada arriba."); openId = null; void focus("[data-more]"); }}>Duplicar</button>
            <button type="button" class="st-pill" onclick={() => downloadScenario(row.scenario)}>Exportar</button>
            <button type="button" class="st-pill" onclick={() => remove(row)}>Eliminar</button>
          </div>
        {/if}
      {/if}
    </article>
  {/each}
  {#if removed && removed.index >= rows.length}{@render gone()}{/if}
  {#if ready && !rows.length && !removed}<p class="empty">Todavía no guardas ninguna. Ponle nombre a la de ahora y toca «Guardar».</p>{/if}
</div>

<style>
  p { margin: 0; }
  .save { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 5px 12px; }
  label { grid-column: 1 / -1; font-weight: 600; }
  input { min-width: 0; min-height: 44px; padding: 0 12px; border: 2.5px solid var(--street-ink); border-radius: 4px; background: var(--street-sign); font-size: 19px; font-weight: 600; }
  .under { display: flex; align-items: center; justify-content: space-between; gap: 4px 16px; padding: 4px 0 6px; border-bottom: 2.5px solid var(--street-ink); font-weight: 500; }
  .under .st-link { flex: none; text-decoration: underline; text-underline-offset: 4px; }
  .unread { display: grid; gap: 8px; padding: 12px 0; border-bottom: 2.5px solid var(--street-ink); font-weight: 600; }
  article { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; border-bottom: 2px solid color-mix(in srgb, var(--street-ink) 22%, var(--street-sign)); }
  .open { display: grid; grid-template-columns: var(--picture) minmax(0, 1fr); align-items: center; gap: var(--picture-gap); padding: 10px; border: 0; border-radius: 4px; background: none; text-align: left; }
  strong { display: block; font-size: var(--title); line-height: 1.12; text-wrap: balance; overflow-wrap: anywhere; }
  small { display: block; margin-top: 4px; font-size: 16px; font-weight: 500; }
  .actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; padding: 0 10px 12px; }
  .unread .actions { padding: 0; }
  .rename input { flex: 1; }
  .gone { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 64px; padding: 0 10px; border-bottom: 2px solid color-mix(in srgb, var(--street-ink) 22%, var(--street-sign)); font-weight: 600; overflow-wrap: anywhere; }
  .empty { padding: 20px 0; font-size: 19px; font-weight: 500; }
  @media (hover: hover) { .open:hover { background: color-mix(in srgb, var(--street-ink) 10%, var(--street-sign)); } }
</style>

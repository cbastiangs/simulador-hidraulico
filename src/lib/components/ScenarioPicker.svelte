<script lang="ts">
  import { resolve } from "$app/paths";
  import {
    CONTENT_GROUP_LABELS,
    PRACTICE_SECTION_LABELS,
    type ContentGroup,
    type ExampleEntry,
    type PracticeEntry,
  } from "../../model/content/catalog.ts";

  let { examples, practices, current, onPick }: {
    examples: readonly ExampleEntry[];
    practices: readonly PracticeEntry[];
    current: string | null;
    onPick: (id: string) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let group = $state<ContentGroup>("examples");
  let content: HTMLDivElement;

  export function show(next: ContentGroup) {
    group = next;
    dialog.showModal();
    content.scrollTop = 0;
  }

  function switchGroup(next: ContentGroup) {
    group = next;
    content.scrollTop = 0;
  }

  function pick(id: string) {
    dialog.close();
    onPick(id);
  }
</script>

<dialog bind:this={dialog} aria-labelledby="picker-title">
  <header>
    <h2 id="picker-title">Cambiar escenario</h2>
    <button class="close" type="button" aria-label="Cerrar selector de escenarios" onclick={() => dialog.close()}>✕</button>
  </header>
  <div class="groups" role="group" aria-label="Tipo de tendida">
    <button type="button" aria-pressed={group === "examples"} onclick={() => switchGroup("examples")}>{CONTENT_GROUP_LABELS.examples}</button>
    <button type="button" aria-pressed={group === "practices"} onclick={() => switchGroup("practices")}>{CONTENT_GROUP_LABELS.practices}</button>
  </div>
  <div class="choices" bind:this={content}>
    {#if group === "examples"}
      {#each examples as item (item.id)}
        <button type="button" class="option" aria-current={item.id === current} onclick={() => pick(item.id)}>
          <strong>{item.title}</strong>
          {#if item.description}<span>{item.description}</span>{/if}
          {#if item.id === current}<span class="current">Tendida actual</span>{/if}
        </button>
      {/each}
    {:else}
      {#each practices as item, index (item.id)}
        {#if index === 0 || practices[index - 1]?.section !== item.section}
          <h3>{PRACTICE_SECTION_LABELS[item.section]}</h3>
        {/if}
        {#if item.kind === "route"}
          <a class="option practice-link" href={resolve(item.path)}>
            <strong>{item.title}</strong>
            {#if item.description}<span>{item.description}</span>{/if}
          </a>
        {:else}
          <button type="button" class="option" aria-current={item.id === current} onclick={() => pick(item.id)}>
            <strong>{item.title}</strong>
            {#if item.description}<span>{item.description}</span>{/if}
            {#if item.id === current}<span class="current">Tendida actual</span>{/if}
          </button>
        {/if}
      {/each}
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
  .groups { display: flex; gap: 6px; padding: 0 14px 10px; }
  .groups button { flex: 1; padding: 5px; font-weight: 600; }
  .groups button[aria-pressed=true], .option[aria-current=true] { border-color: var(--accent); background: var(--accent-soft); }
  .choices { min-height: 0; overflow: auto; display: grid; grid-auto-rows: max-content; gap: 6px; padding: 2px 14px 14px; overscroll-behavior: contain; }
  h3 { margin: 8px 0 2px; font-size: 15px; }
  .option { display: grid; gap: 2px; min-width: 0; padding: 8px 12px; text-align: left; overflow-wrap: anywhere; }
  .practice-link { min-height: 44px; color: inherit; background: var(--surface); border: 1px solid var(--line); border-radius: 8px; text-decoration: none; }
  .option:hover { background: var(--accent-soft); }
  .option span { color: var(--muted); font-size: 13px; }
  .option .current { font-weight: 600; }
</style>

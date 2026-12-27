<script lang="ts">
  import { tick } from "svelte";
  import { resolve } from "$app/paths";
  import type { AppDocument } from "../../model/document.ts";
  import { PRACTICE_SECTION_LABELS, type ContentGroup, type ExampleEntry, type PracticeEntry, type PracticeSection } from "../../model/content/catalog.ts";
  import { SPECIAL_SCENARIOS, type SpecialScenarioId } from "../../state/session.svelte.ts";
  import { FIXED_PICTURES, layPicture, type LayPicture as Picture } from "$lib/lay-picture.ts";
  import { offers } from "$lib/availability.ts";
  import Icon from "./drawer/Icon.svelte";
  import LayPicture from "./LayPicture.svelte";
  import SavedLays from "./SavedLays.svelte";

  // Every lay a person can open (UX.md §6): under the lay's name, over the
  // street, with the drawer dimmed beside it; the whole screen on a phone.
  export type PickerGroup = ContentGroup | "special" | "saved";
  const ALL_TABS: readonly { id: PickerGroup; label: string; short: string }[] = [
    { id: "examples", label: "Ejemplos", short: "Ejemplos" },
    { id: "practices", label: "Prácticas guiadas", short: "Prácticas" },
    { id: "special", label: "Redes y torre", short: "Redes" },
    { id: "saved", label: "Mis tendidas", short: "Mis tendidas" },
  ];
  const TABS = ALL_TABS.filter((t) => t.id !== "special" || offers("networks"));
  const PRACTICE_NOTES: Readonly<Record<PracticeSection, string>> = {
    editor: "Reemplaza la tendida de ahora. Vuelves con Deshacer.",
    independent: "Se abre en otra página. Tu tendida queda como está.",
  };
  const SPECIAL_SECTIONS = [
    { id: "networks", title: "Varios camiones" },
    { id: "aerial", title: "Plataforma aérea" },
  ] as const;

  let {
    examples,
    practices,
    documentOf,
    document: openDocument,
    current,
    activeSpecial = null,
    full,
    beside,
    open = $bindable(false),
    onPick,
    onPickSpecial,
    onOpenSaved,
  }: {
    examples: readonly ExampleEntry[];
    practices: readonly PracticeEntry[];
    /** The lay behind a catalog entry, for its picture. */
    documentOf: (id: string) => AppDocument | undefined;
    /** The lay on the street, which `Mis tendidas` saves. */
    document: AppDocument;
    current: string | null;
    activeSpecial?: SpecialScenarioId | null;
    /** A phone: fills the screen. */
    full: boolean;
    /** The drawer is in view and stays beside it. */
    beside: boolean;
    open?: boolean;
    onPick: (id: string) => void;
    onPickSpecial: (id: SpecialScenarioId) => void;
    onOpenSaved: (doc: AppDocument) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let content: HTMLDivElement;
  let group = $state<PickerGroup>("examples");
  /** Where the header ends: the sheet hangs from it. */
  let top = $state(0);

  function place() {
    if (open) top = Math.max(0, Math.round(document.querySelector("header.top")?.getBoundingClientRect().bottom ?? 0));
  }
  // The title takes another row once its lettering loads, or on a narrower window.
  $effect(() => {
    const header = document.querySelector("header.top");
    if (!open || !header) return;
    const watcher = new ResizeObserver(place);
    watcher.observe(header);
    return () => watcher.disconnect();
  });
  export async function show(next: PickerGroup) {
    group = next;
    open = true;
    place();
    dialog.showModal();
    await tick();
    content.scrollTop = 0;
    dialog.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
  }
  function switchGroup(next: PickerGroup) {
    group = next;
    content.scrollTop = 0;
  }
  function choose(run: () => void) {
    dialog.close();
    run();
  }
  const pictureOf = (id: string): Picture | null => {
    const doc = documentOf(id);
    return doc ? layPicture(doc.scenario) : null;
  };
</script>

<svelte:window onresize={place} onscroll={place} />

{#snippet inside(title: string, description: string | undefined, picture: Picture | null, on: boolean)}
  <span class="pic">{#if picture}<LayPicture {picture} />{/if}</span>
  <span class="text"><strong>{title}</strong>{#if description}<small>{description}</small>{/if}{#if on}<em>Abierta ahora</em>{/if}</span>
{/snippet}
{#snippet option(title: string, description: string | undefined, picture: Picture | null, on: boolean, run: () => void)}
  <button type="button" class="option" class:on aria-current={on} onclick={() => choose(run)}>{@render inside(title, description, picture, on)}</button>
{/snippet}
{#snippet heading(title: string, note?: string)}
  <div class="heading"><h3>{title}</h3>{#if note}<p>{note}</p>{/if}</div>
{/snippet}

<dialog class="st" class:full class:beside bind:this={dialog} style:--top={`${top}px`} aria-labelledby="picker-title" onclose={() => (open = false)} onclick={(e) => e.target === dialog && dialog.close()}>
  <!-- The dialog's own edge counts as outside, so its content sits in a box. -->
  <div class="box">
    {#if full}<h2 id="picker-title">Tendidas</h2>{:else}<h2 id="picker-title" class="st-hidden">Tendidas</h2>{/if}
    <div class="tabs" role="group" aria-label="Qué tendidas ver">
      {#each TABS as t (t.id)}<button type="button" aria-pressed={group === t.id} onclick={() => switchGroup(t.id)}>{full ? t.short : t.label}</button>{/each}
    </div>
    <button type="button" class="st-icon close" aria-label="Cerrar tendidas" onclick={() => dialog.close()}><Icon name="close" size={24} /></button>
    <div class="scroll" bind:this={content}>
      {#if !open}
        <!-- Nothing is drawn until it opens. -->
      {:else if group === "saved"}
        <SavedLays scenario={openDocument} onOpen={(doc) => choose(() => onOpenSaved(doc))} />
      {:else}
        <div class="grid">
          {#if group === "examples"}
            {#each examples as item (item.id)}
              {@render option(item.title, item.description, pictureOf(item.id), !activeSpecial && item.id === current, () => onPick(item.id))}
            {/each}
          {:else if group === "practices"}
            {#each practices as item, i (item.id)}
              {#if practices[i - 1]?.section !== item.section}{@render heading(PRACTICE_SECTION_LABELS[item.section], PRACTICE_NOTES[item.section])}{/if}
              {#if item.kind === "route"}
                <a class="option" href={resolve(item.path)}>{@render inside(item.title, item.description, FIXED_PICTURES[item.id as "hidrante" | "piscina"], false)}</a>
              {:else}
                {@render option(item.title, item.description, pictureOf(item.id), !activeSpecial && item.id === current, () => onPick(item.id))}
              {/if}
            {/each}
          {:else}
            {#each SPECIAL_SECTIONS as section, i (section.id)}
              {@render heading(section.title, i ? undefined : "Tu tendida queda guardada. Vuelves con «Volver a mi tendida».")}
              {#each SPECIAL_SCENARIOS.filter((s) => s.section === section.id) as item (item.id)}
                {@render option(item.title, item.description, FIXED_PICTURES[item.id], activeSpecial === item.id, () => onPickSpecial(item.id))}
              {/each}
            {/each}
          {/if}
        </div>
      {/if}
    </div>
  </div>
</dialog>

<style>
  dialog { position: fixed; inset: var(--top) 0 0; width: auto; max-width: none; height: auto; max-height: none; margin: 0; padding: 0; border: 0; border-top: 3px solid var(--street-ink); overflow: hidden; }
  dialog.beside { right: 336px; }
  dialog.full { inset: 0; width: 100%; height: 100dvh; border-top: 0; }
  /* The header stays clear, and a tap on it closes; the drawer is dimmed. */
  dialog::backdrop { background: none; }
  dialog.beside::backdrop { background: linear-gradient(to left, color-mix(in srgb, var(--street-sign) 65%, transparent) 333px, transparent 333px); }
  .box { --picture: 200px; --picture-gap: 16px; --title: 21px; position: relative; display: flex; flex-direction: column; height: 100%; padding: 14px 20px 0; container-type: inline-size; }
  .full .box { --picture: 112px; --picture-gap: 12px; --title: 18px; padding: 0 max(12px, env(safe-area-inset-right)) 0 max(12px, env(safe-area-inset-left)); }
  h2 { margin: 0; font-size: 26px; }
  .full h2 { min-height: 60px; line-height: 60px; }
  .close { position: absolute; top: 13px; right: 12px; }
  .full .close { top: 7px; right: 4px; }
  .tabs { display: flex; flex: none; align-self: flex-start; border: 2.5px solid var(--street-ink); border-radius: 4px; overflow: hidden; }
  .tabs button { min-height: 44px; padding: 0 18px; border: 0; background: none; font-weight: 600; white-space: nowrap; }
  .tabs button + button { border-left: 2.5px solid var(--street-ink); }
  .tabs button[aria-pressed="true"] { background: var(--street-ink); color: var(--street-sign); }
  .tabs button:focus-visible { outline-offset: -5px; }
  .full .tabs { align-self: stretch; }
  .full .tabs button { flex: 1 1 auto; padding: 0 6px; font-size: 16px; }

  .scroll { flex: 1; min-height: 0; margin: 10px -20px 0; padding: 4px 20px max(20px, env(safe-area-inset-bottom)); overflow-y: auto; overscroll-behavior: contain; }
  .full .scroll { margin-inline: -12px; padding-inline: 12px; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 28px; align-content: start; }
  .heading { grid-column: 1 / -1; padding: 12px 0 8px; border-bottom: 2.5px solid var(--street-ink); }
  h3 { margin: 0; font-size: 19px; }
  .heading p { margin: 2px 0 0; font-size: 16px; font-weight: 500; }
  .option { display: grid; grid-template-columns: var(--picture) minmax(0, 1fr); align-items: center; gap: var(--picture-gap); min-width: 0; padding: 10px; border: 0; border-bottom: 2px solid color-mix(in srgb, var(--street-ink) 22%, var(--street-sign)); background: none; color: inherit; text-align: left; text-decoration: none; }
  .option.on { border-color: transparent; border-radius: 4px; background: var(--street-ink); color: var(--street-sign); }
  .option.on :global(svg) { border-color: var(--street-sign); }
  strong { display: block; font-size: var(--title); line-height: 1.12; text-wrap: balance; }
  small { display: block; margin-top: 5px; font-size: 16px; text-wrap: pretty; line-height: 1.25; font-weight: 500; }
  .full small { margin-top: 3px; font-size: 15px; }
  em { display: block; margin-top: 6px; font-style: normal; font-weight: 700; font-size: 16px; }
  @media (hover: hover) { .option:not(.on):hover { background: color-mix(in srgb, var(--street-ink) 10%, var(--street-sign)); } }
  /* A narrow street: one column, smaller pictures. */
  @container (max-width: 760px) {
    .grid { grid-template-columns: minmax(0, 1fr); }
  }
  /* A phone on its side: the tabs take the title's row. */
  @media (max-height: 500px) {
    .full h2 { position: absolute; width: 1px; min-height: 0; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .full .tabs { margin: 6px 44px 0 0; }
  }
  @media (min-width: 1024px) and (max-width: 1180px) { .box { --picture: 132px; } }
</style>

<script lang="ts">
  import { tick } from "svelte";
  import type { Guide } from "../../../model/document.ts";
  import { guidePages, type GuideRun } from "$lib/guide-run.svelte.ts";
  import { guideText } from "$lib/format/guide.ts";
  import { u } from "$lib/display-units.svelte.ts";
  import Icon from "../drawer/Icon.svelte";

  // A lay's guide, one step at a time (UX.md §6). With a question the guess
  // comes first and the answer waits for the last page ("Predict first").
  let { guide, run, first = 0, stacked = false }: {
    guide: Guide;
    run: GuideRun;
    /** The first page shown on this screen. */
    first?: number;
    stacked?: boolean;
  } = $props();

  const pages = $derived(guidePages(guide));
  const page = $derived(pages[Math.min(run.page, pages.length - 1)]);
  const predict = $derived(guide.predict);
  const t = (text: string) => guideText(text, u);
  let root: HTMLElement | undefined = $state();

  async function go(to: number) {
    run.page = to;
    if (pages[to].kind === "result") run.revealed = true;
    await tick();
    if (!root) return;
    // The pressed button may be gone; the keyboard goes on from the new page.
    if (root.contains(document.activeElement) && !(document.activeElement as HTMLButtonElement).disabled) return;
    for (const next of ["[data-next]:not(:disabled)", ".choices button:not(:disabled)", "[data-back]:not(:disabled)"]) {
      const button = root.querySelector<HTMLElement>(next);
      if (button) return button.focus();
    }
  }
</script>

{#snippet hide()}
  <button type="button" class="st-icon" aria-label="Ocultar la guía" onclick={() => (run.hidden = true)}><Icon name="close" size={22} /></button>
{/snippet}
{#snippet arrows()}
  <button type="button" class="st-round" data-back aria-label="Anterior" disabled={run.page <= first} onclick={() => go(run.page - 1)}><Icon name="left" /></button>
  <button type="button" class="st-round" data-next aria-label={pages[run.page + 1]?.kind === "result" ? "Ver el resultado" : "Paso siguiente"} disabled={run.page >= pages.length - 1} onclick={() => go(run.page + 1)}><Icon name="right" /></button>
{/snippet}

<div class="line" class:ask={page.kind === "ask"} class:start={page.kind === "start"} class:pinned={stacked && page.kind === "step"} data-pinned={stacked && page.kind === "step" ? "" : undefined} role="group" aria-label="Guía de la tendida" bind:this={root}>
  {#if page.kind === "start"}
    <p><b>Guía</b>&ensp;{t(guide.purpose)}</p>
    <div class="acts"><button type="button" class="st-pill" data-next onclick={() => go(1)}>Empezar</button>{@render hide()}</div>
  {:else if page.kind === "ask" && predict}
    <p><b>{t(predict.question)}</b></p>
    <div class="choices" role="group" aria-label="Tu respuesta">
      {#each predict.choices as choice, i (i)}
        <button type="button" aria-pressed={run.pick === i} disabled={run.revealed} onclick={() => (run.pick = i)}>{t(choice)}</button>
      {/each}
    </div>
    <div class="acts"><button type="button" class="st-pill" data-next disabled={run.pick === null} onclick={() => go(run.page + 1)}>Probarlo</button>{@render hide()}</div>
  {:else if page.kind === "step"}
    {#if !stacked}<b class="count">Paso {page.index + 1} de {guide.steps.length}</b>{/if}
    <p role="status">{t(guide.steps[page.index])}</p>
    <div class="acts">{#if stacked}<b class="count">Paso {page.index + 1} de {guide.steps.length}</b>{/if}{@render arrows()}{@render hide()}</div>
  {:else}
    <p role="status">
      {#if predict && run.pick !== null}<b>{run.pick === predict.answer ? "Acertaste." : `No era esa. Era: «${t(predict.choices[predict.answer])}».`}</b>{:else}<b>Qué deberías ver</b>&ensp;{/if}
      {guide.expect ? t(guide.expect) : ""}
    </p>
    <div class="acts">{#if stacked}<b class="count">Fin de la guía</b>{/if}{@render arrows()}{@render hide()}</div>
  {/if}
</div>

<style>
  .count { white-space: nowrap; }
  .acts .count { margin-right: auto; }
  .choices { display: flex; flex-wrap: wrap; gap: 8px; }
  .choices button { flex: 1 1 200px; min-height: 44px; padding: 4px 12px; border: 2.5px solid var(--street-ink); border-radius: 4px; background: none; font-weight: 600; text-align: left; }
  .choices button[aria-pressed="true"] { background: var(--street-ink); color: var(--street-sign); opacity: 1; }
  .line.ask { flex-wrap: wrap; padding-block: 8px; }
  .line.ask p { flex: 1 0 100%; }
  .ask .choices { flex: 1; }
  .pinned { position: sticky; top: 0; z-index: 3; }
  /* A phone's first page asks for one tap and gets out of the way: it is one row, unless that squeezes the text. */
  :global(.strip.stacked) .line.start { flex-flow: wrap; align-items: center; justify-content: flex-end; }
  :global(.strip.stacked) .line.start p { flex: 1 1 200px; }
  :global(.strip.stacked) .line.ask { flex-wrap: nowrap; }
  :global(.strip.stacked) .line.ask p { flex: none; }
  :global(.stacked) .ask .choices { flex-direction: column; }
  :global(.stacked) .ask .choices button { flex: none; }
</style>

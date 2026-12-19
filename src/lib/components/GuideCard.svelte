<script lang="ts">
  import type { Guide } from "../../model/document.ts";
  import { guideText } from "$lib/format/guide.ts";
  import { u } from "$lib/display-units.svelte.ts";

  // One card per guided lay (UX.md "Guided scenarios and a realistic pump"):
  // the purpose in one line, the steps and the expected result on demand.
  // With a prediction (UX.md "Predict first") the person picks a choice
  // before the steps, and the result waits for "Ver resultado".
  // Open, the pick and the reveal are view state; the guide is document content.
  let { guide, onHide }: { guide: Guide; onHide: () => void } = $props();
  let open = $state(false);
  let pick = $state<number | null>(null);
  let revealed = $state(false);
  const t = (text: string) => guideText(text, u);
  const predict = $derived(guide.predict);
  const asking = $derived(!!predict && pick === null);
  const showSteps = $derived(!predict || pick !== null);
  const showExpect = $derived(!predict || revealed);
</script>

<section class="guide" aria-label="Guía de la tendida">
  <div class="head">
    <p class="purpose" class:clamped={!open}>{t(guide.purpose)}</p>
    <button type="button" class="toggle" aria-expanded={open} onclick={() => (open = !open)}>{open ? "Cerrar" : asking ? "Predecir" : "Pasos"}</button>
    <button type="button" class="hide" aria-label="Ocultar la guía" title="Ocultar la guía" onclick={onHide}>✕</button>
  </div>
  {#if open}
    {#if predict}
      <fieldset class="predict" disabled={revealed}>
        <legend>{t(predict.question)}</legend>
        {#each predict.choices as choice, i (i)}
          <button type="button" class="choice" class:right={revealed && i === predict.answer} class:wrong={revealed && pick === i && i !== predict.answer} aria-pressed={pick === i} onclick={() => (pick = i)}>{revealed && i === predict.answer ? "✓ " : ""}{t(choice)}</button>
        {/each}
      </fieldset>
    {/if}
    {#if showSteps}
      <ol>
        {#each guide.steps as step, i (i)}<li>{t(step)}</li>{/each}
      </ol>
    {/if}
    {#if predict && pick !== null && !revealed}
      <button type="button" class="reveal" onclick={() => (revealed = true)}>Ver resultado</button>
    {/if}
    {#if predict && revealed}
      <p class="verdict" role="status">{pick === predict.answer ? "Acertaste." : `No era esa: ${t(predict.choices[predict.answer])}.`}</p>
    {/if}
    {#if showExpect && guide.expect}<p class="expect"><b>Qué deberías ver:</b> {t(guide.expect)}</p>{/if}
  {/if}
</section>

<style>
  .guide { background: var(--surface); border: 1px solid var(--line); border-left: 4px solid var(--accent); border-radius: var(--radius); box-shadow: 0 1px 2px rgba(15, 23, 34, 0.05); color: var(--ink); }
  .head { display: grid; grid-template-columns: minmax(0, 1fr) max-content 44px; align-items: center; gap: 6px; padding: 0 0 0 12px; }
  .purpose { margin: 6px 0; padding: 0; font-size: 13px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
  /* Closed, the card stays small on a phone: two lines, the rest with the steps.
     On wide desktop, collapse to a single compact line to give the canvas vertical breathing room. */
  .clamped { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  @media (min-width: 1024px) {
    .clamped { -webkit-line-clamp: 1; line-clamp: 1; }
    .purpose { margin: 4px 0; font-size: 12.5px; }
    .head button { min-height: 34px; }
  }
  button { min-height: 44px; border: 0; background: transparent; color: var(--accent); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
  .toggle { padding: 0 8px; }
  .hide { min-width: 44px; color: var(--muted); }
  .predict { margin: 0; padding: 0 12px 8px; border: 0; display: grid; gap: 6px; min-width: 0; }
  legend { padding: 0 0 6px; font-size: 13px; line-height: 1.45; }
  .choice { text-align: left; padding: 6px 12px; background: var(--surface); color: var(--ink); border: 1px solid var(--line); border-radius: 8px; font-weight: 500; }
  .choice[aria-pressed=true] { border-color: var(--accent); color: var(--accent); font-weight: 700; }
  .choice.right { border: 2px solid var(--accent); color: var(--accent); font-weight: 700; }
  .choice.wrong { border-color: var(--warn); color: var(--warn); }
  .predict:disabled .choice { cursor: default; }
  .reveal { margin: 0 12px 8px; padding: 0 14px; border: 1px solid var(--accent); border-radius: 8px; background: var(--surface); }
  .verdict { margin: 0; padding: 0 12px 4px; font-size: 14px; font-weight: 700; }
  ol { margin: 0; padding: 0 14px 6px 32px; font-size: 13px; line-height: 1.45; max-height: 40vh; overflow-y: auto; }
  li + li { margin-top: 4px; }
  .expect { margin: 0; padding: 4px 12px 10px; font-size: 13px; line-height: 1.45; }
</style>

<script lang="ts">
  import type { Guide } from "../../model/document.ts";
  import { guideText } from "$lib/format/guide.ts";
  import { u } from "$lib/display-units.svelte.ts";

  // One card per guided lay (UX.md "Guided scenarios and a realistic pump"):
  // the purpose in one line, the steps and the expected result on demand.
  // Open and hidden are view state; the guide itself is document content.
  let { guide, onHide }: { guide: Guide; onHide: () => void } = $props();
  let open = $state(false);
  const t = (text: string) => guideText(text, u);
</script>

<section class="guide" aria-label="Guía de la tendida">
  <div class="head">
    <p class="purpose" class:clamped={!open}>{t(guide.purpose)}</p>
    <button type="button" class="toggle" aria-expanded={open} onclick={() => (open = !open)}>{open ? "Cerrar pasos" : "Pasos"}</button>
    <button type="button" class="hide" aria-label="Ocultar la guía" title="Ocultar la guía" onclick={onHide}>✕</button>
  </div>
  {#if open}
    <ol>
      {#each guide.steps as step, i (i)}<li>{t(step)}</li>{/each}
    </ol>
    {#if guide.expect}<p class="expect"><b>Qué deberías ver:</b> {t(guide.expect)}</p>{/if}
  {/if}
</section>

<style>
  .guide { background: var(--accent-soft); border: 1px solid var(--line); border-left: 3px solid var(--accent); border-radius: var(--radius); color: var(--ink); }
  .head { display: grid; grid-template-columns: minmax(0, 1fr) max-content 44px; align-items: center; gap: 6px; padding: 0 0 0 12px; }
  .purpose { margin: 0; padding: 6px 0; font-size: 13px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
  /* Closed, the card stays small on a phone: two lines, the rest with the steps. */
  .clamped { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  button { min-height: 44px; border: 0; background: transparent; color: var(--accent); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
  .toggle { padding: 0 8px; }
  .hide { min-width: 44px; color: var(--muted); }
  ol { margin: 0; padding: 0 14px 6px 32px; font-size: 13px; line-height: 1.45; max-height: 40vh; overflow-y: auto; }
  li + li { margin-top: 4px; }
  .expect { margin: 0; padding: 4px 12px 10px; font-size: 13px; line-height: 1.45; }
</style>

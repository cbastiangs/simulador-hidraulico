<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Guide } from "../../../model/document.ts";
  import type { OperatingCliff } from "../../../model/selectors/xray.ts";
  import type { GuideRun } from "$lib/guide-run.svelte.ts";
  import { limitText } from "$lib/format/xray.ts";
  import { u } from "$lib/display-units.svelte.ts";
  import Icon from "../drawer/Icon.svelte";
  import GuideRow from "./GuideRow.svelte";

  // What there is to say about the lay (UX.md §6), a row each: its guide, the
  // comparison, and a limit that is close. Joined under the cards on a
  // computer; at the top of the list on a phone.
  let { saving, guide = null, run = null, first = 0, compare = null, limits = [], stacked = false, extra, onSaveAgain, onStopComparing, onLimit }: {
    /** The open lay is not being kept. */
    saving?: Snippet;
    guide?: Guide | null;
    run?: GuideRun | null;
    /** The guide's first page on this screen. */
    first?: number;
    compare?: { with: string; text: string } | null;
    limits?: readonly OperatingCliff[];
    /** A phone: the text above its buttons. */
    stacked?: boolean;
    /** A practice's own row. */
    extra?: Snippet;
    onSaveAgain: () => void;
    onStopComparing: () => void;
    onLimit: (limit: OperatingCliff) => void;
  } = $props();
</script>

<section class="strip st" class:stacked aria-label="Guía, comparación y límites">
  {@render saving?.()}
  {#if guide && run}<GuideRow {guide} {run} {first} {stacked} />{/if}
  {@render extra?.()}
  {#if compare}
    <div class="line">
      <p role="status"><b>{compare.with}</b> {compare.text}</p>
      <div class="acts">
        <button type="button" class="st-pill" onclick={onSaveAgain}>Guardar de nuevo</button>
        <button type="button" class="st-pill" onclick={onStopComparing}>Quitar</button>
      </div>
    </div>
  {/if}
  {#each limits as limit (limit.code)}
    {@const t = limitText(limit, u)}
    <div class="line inline">
      <p role="status" class:st-warn={limit.severity === "active"}>{#if limit.severity === "active"}<Icon name="warn" />{/if}<span><b>{t.lead}</b> {t.text}</span></p>
      <button type="button" class="st-link" onclick={() => onLimit(limit)}>{t.go} <Icon name="right" size={18} /></button>
    </div>
  {/each}
</section>

<style>
  .strip { border: 2.5px solid var(--street-ink); border-top: 0; border-radius: 0 0 4px 4px; }
  .strip :global(.line) { display: flex; align-items: center; gap: 6px 14px; min-height: 52px; padding: 4px 6px 4px 12px; font-weight: 500; }
  .strip :global(.line + .line) { border-top: 2px solid color-mix(in srgb, var(--street-ink) 22%, var(--street-sign)); }
  .strip :global(.line p) { flex: 1; min-width: 0; margin: 0; line-height: 1.22; text-wrap: pretty; }
  .strip :global(.line b) { font-weight: 700; }
  .strip :global(.acts) { flex: none; display: flex; align-items: center; gap: 6px; }
  .st-link { flex: none; padding-right: 8px; }
  /* A phone: each row spans the list, and a guide under way can stay at the top while the list moves. */
  .stacked { display: contents; }
  .stacked :global(.line) { flex-direction: column; align-items: stretch; padding: 9px 14px 7px; background: var(--street-sign); border-bottom: 2.5px solid var(--street-ink); }
  .stacked :global(.line + .line) { border-top: 0; }
  .stacked :global(.line p) { flex: none; }
  .stacked :global(.acts) { flex-wrap: wrap; justify-content: space-between; min-height: 46px; }
  .stacked .inline { flex-direction: row; align-items: center; }
  .stacked .inline p { flex: 1; }
</style>

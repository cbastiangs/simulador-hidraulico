<script lang="ts">
  import type { LineData, Scenario } from "$hydraulics/scenario.ts";
  import { actionsFor, type Target } from "../../model/commands/actions.ts";
  import { actionReasonText, labelOf } from "$lib/format/actions.ts";
  import type { Intent } from "../../model/commands/intents.ts";
  import { u } from "$lib/display-units.svelte.ts";
  import type { LineView } from "../../model/line.ts";

  // A target's actions as a row of buttons (model/commands/actions.ts): "quick" for the
  // floating toolbar, "panel" for the selection panel and the Línea section.
  // A blocked action stays visible, disabled, with its reason beside it.
  let {
    target,
    scenario,
    view,
    tree,
    requiredPsi,
    place,
    onIntent,
  }: {
    target: Target;
    scenario: LineData;
    view: LineView;
    tree: Scenario;
    requiredPsi: number | null;
    place: "quick" | "panel";
    onIntent: (intent: Intent) => void;
  } = $props();

  const ctx = $derived({ scenario, tree, view, target, requiredPsi });
  const items = $derived(actionsFor(target, place).map((a) => {
    const blocked = a.blocked?.(ctx) ?? null;
    return { a, label: labelOf(a, ctx, u, place), why: blocked === null ? null : actionReasonText(blocked, u) };
  }));
  const reasons = $derived(items.filter((i) => i.why).map((i) => `${labelOf(i.a, ctx, u)}: ${i.why}`));
</script>

{#if items.length > 0}
  <div class="actions {place}">
    <div class="row">
      {#each items as { a, label, why } (a.id)}
        <button type="button" class:danger={a.danger} disabled={why !== null} title={why ?? undefined} onclick={() => onIntent({ kind: "action", id: a.id, target, line: view.path, requiredPsi })}>{label}</button>
      {/each}
    </div>
    {#if place === "panel" && reasons.length > 0}
      {#each reasons as r (r)}<p class="why">{r}</p>{/each}
    {/if}
  </div>
{/if}

<style>
  .actions { display: grid; gap: 4px; }
  .row { display: flex; flex-wrap: wrap; gap: 6px; }
  button { min-height: 44px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; font-size: 14px; }
  .quick .row { gap: 4px; justify-content: center; }
  .quick button { min-height: 36px; min-width: 40px; padding: 0 8px; font-weight: 600; font-size: 13px; }
  button:disabled { opacity: 0.45; cursor: default; }
  .danger { color: var(--warn); }
  .why { margin: 0; font-size: 12px; color: var(--muted); }
</style>

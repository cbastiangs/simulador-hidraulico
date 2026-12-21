<script lang="ts">
  import { KILOGRAMS_PER_POUND } from "$hydraulics/units.ts";
  import { u } from "$lib/display-units.svelte.ts";
  import { cliffText, signed } from "$lib/format/xray.ts";
  import type {
    CliffTarget,
    CompareDelta,
    OperatingCliff,
    PinnedSnapshot,
  } from "../../model/selectors/xray.ts";

  // Compact A/B ghost delta bar + clickable operating-cliff pills (Act I.2).
  // Pure view state; never edits the document or writes history.
  let {
    pinnedA = null,
    delta = null,
    cliffs = [],
    onUpdateA,
    onClearA,
    onSelectCliff,
  }: {
    pinnedA?: PinnedSnapshot | null;
    delta?: CompareDelta | null;
    cliffs?: readonly OperatingCliff[];
    onUpdateA?: () => void;
    onClearA?: () => void;
    onSelectCliff?: (target: CliffTarget) => void;
  } = $props();

  const fmt1 = (v: number) => v.toLocaleString("es-PE", { maximumFractionDigits: 1 });
  const fmt0 = (v: number) => Math.round(v).toLocaleString("es-PE");
  const pctLabel = (p: number | null) => {
    if (p === null || !Number.isFinite(p) || Math.abs(p) < 0.5) return "";
    return ` (${p > 0 ? "+" : "−"}${Math.round(Math.abs(p))} %)`;
  };
  const flowTone = (v: number | null) => (v === null || Math.abs(v) < 0.5 ? "flat" : v > 0 ? "good" : "bad");
  const frictionTone = (v: number | null) => (v === null || Math.abs(v) < 0.1 ? "flat" : v < 0 ? "good" : "bad");
</script>

{#if pinnedA || cliffs.length > 0}
  <section class="xray-bar" aria-label="Comparación A/B y límites de operación">
    {#if pinnedA && delta}
      <div class="compare-row" role="status" aria-live="polite">
        <div class="compare-head">
          <div class="ref-tag">
            <span class="dot"></span>
            <span>Ref. A · <strong>{pinnedA.label}</strong></span>
          </div>
          <div class="actions">
            {#if onUpdateA}<button type="button" onclick={onUpdateA}>Actualizar A</button>{/if}
            {#if onClearA}<button type="button" class="clear" onclick={onClearA} aria-label="Quitar referencia A">Quitar A</button>{/if}
          </div>
        </div>
        <div class="deltas">
          <span class={`chip ${flowTone(delta.flowGpm)}`}>
            Caudal <b>{signed(delta.flowGpm !== null ? u.to(delta.flowGpm, "gpm") : null, fmt0, u.flow)}{pctLabel(delta.flowPct)}</b>
          </span>
          <span class={`chip ${frictionTone(delta.frictionPsi)}`}>
            Fricción <b>{signed(delta.frictionPsi !== null ? u.to(delta.frictionPsi, "psi") : null, fmt1, u.pressure)}</b>
          </span>
          <span class={`chip ${flowTone(delta.nozzlePsi)}`}>
            Pitón <b>{signed(delta.nozzlePsi !== null ? u.to(delta.nozzlePsi, "psi") : null, fmt1, u.pressure)}</b>
          </span>
          {#if delta.reachM !== null}
            <span class={`chip ${flowTone(delta.reachM)}`}>
              Alcance <b>{signed(u.to(delta.reachM, "m"), fmt1, u.length)}</b>
            </span>
          {/if}
          {#if delta.reactionLbf !== null}
            <span class="chip flat">
              Reacción <b>{signed(delta.reactionLbf, fmt0, "lbf")}</b> · {signed(delta.reactionLbf * KILOGRAMS_PER_POUND, fmt0, "kgf")}
            </span>
          {/if}
        </div>
      </div>
    {/if}

    {#if cliffs.length > 0}
      <div class="cliffs" role="status" aria-label="Límites de operación activos o cercanos">
        {#each cliffs as cliff (cliff.code + cliff.severity)}
          {@const copy = cliffText(cliff, u)}
          <button
            type="button"
            class="cliff"
            class:active={cliff.severity === "active"}
            title={copy.detail}
            onclick={() => onSelectCliff?.(cliff.target)}
          >
            <span class="badge-icon" aria-hidden="true">{cliff.severity === "active" ? "▲" : "◆"}</span>
            <span>{copy.title}</span>
          </button>
        {/each}
      </div>
    {/if}
  </section>
{/if}

<style>
  .xray-bar {
    display: grid;
    gap: 6px;
  }
  .compare-row {
    display: grid;
    gap: 5px;
    padding: 6px 10px;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid color-mix(in srgb, var(--elevation) 45%, var(--line));
    box-shadow: 0 1px 2px rgba(15, 23, 34, 0.06);
  }
  .compare-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }
  .ref-tag {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--muted);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ref-tag span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ref-tag strong { color: var(--ink); }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--elevation);
    flex: none;
  }
  .deltas {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 6px;
    min-width: 0;
  }
  .chip {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
    padding: 2px 8px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--surface-2);
    font-size: 11.5px;
    color: var(--muted);
    white-space: nowrap;
  }
  .chip b { font-family: var(--font-mono); color: var(--ink); font-weight: 750; }
  .chip.good { border-color: color-mix(in srgb, var(--line-1) 50%, var(--line)); }
  .chip.good b { color: var(--line-1); }
  .chip.bad { border-color: color-mix(in srgb, var(--warn) 45%, var(--line)); }
  .chip.bad b { color: var(--warn); }
  .actions {
    display: flex;
    gap: 4px;
    flex: none;
  }
  .actions button {
    min-height: 44px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--surface-2);
    color: var(--ink);
    font-size: 11.5px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .actions button:hover { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
  .actions .clear:hover { border-color: var(--warn); color: var(--warn); background: color-mix(in srgb, var(--warn) 10%, var(--surface)); }

  .cliffs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .cliff {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 4px 10px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--friction) 55%, var(--line));
    background: color-mix(in srgb, var(--friction) 12%, var(--surface));
    color: var(--ink);
    font-size: 12px;
    font-weight: 650;
    cursor: pointer;
    text-align: left;
  }
  .cliff .badge-icon { color: var(--friction); font-size: 10px; }
  .cliff.active {
    border-color: color-mix(in srgb, var(--warn) 65%, var(--line));
    background: color-mix(in srgb, var(--warn) 12%, var(--surface));
    color: var(--warn);
  }
  .cliff.active .badge-icon { color: var(--warn); }
  .cliff:hover { filter: brightness(0.97); }
  @media (max-width: 1023px) {
    .actions button, .cliff { min-height: 44px; }
  }
</style>

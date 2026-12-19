<script lang="ts">
  import { reactionAt, type LineData } from "$hydraulics/scenario.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { Tank } from "$hydraulics/tank.ts";
  import { u } from "$lib/display-units.svelte.ts";
  import { deliveredFlow, enduranceLabel } from "$lib/readings.ts";
  import type { Selection } from "../../model/selection.ts";

  // Explicitly scoped at-a-glance telemetry (UX.md "Precision instrument shell"):
  // separates whole-pump output from the edited line's nozzle, friction, and
  // reaction/tank readouts. Clicking a cell selects its element (never edits).
  let {
    lineScenario,
    result,
    pumpResult,
    branched = false,
    line = null,
    totalFlow = null,
    tank = null,
    enduranceMin = null,
    selection = null,
    onSelect,
    onOpenTank,
  }: {
    lineScenario: LineData;
    result: SeriesResult;
    pumpResult: SeriesResult;
    branched?: boolean;
    line?: { name: string; color: string } | null;
    totalFlow?: number | null;
    tank?: Tank | null;
    enduranceMin?: number | null;
    selection?: Selection | null;
    onSelect: (s: Selection) => void;
    onOpenTank?: () => void;
  } = $props();

  const unavailable = $derived(pumpResult.pump?.pressurePsi === null && pumpResult.pump?.status !== "empty");
  const pumpPsi = $derived(pumpResult.pump ? pumpResult.pump.pressurePsi : lineScenario.source.pressurePsi);
  const pumpFlow = $derived(branched ? totalFlow : deliveredFlow(pumpResult));
  const hasLine = $derived(lineScenario.sections.length > 0);
  const openEnd = $derived(lineScenario.nozzle.design === "open-end");
  const flowing = $derived(hasLine && result.state === "flowing" && !unavailable);

  const nozzleFlow = $derived(flowing ? result.flowGpm : 0);
  const nozzlePsi = $derived(hasLine && !unavailable ? result.nozzlePressurePsi : null);
  const frictionPsi = $derived(
    flowing ? result.terms.filter((t) => t.lawId === "hose.friction").reduce((sum, t) => sum + t.valuePsi, 0) : 0,
  );
  const frictionPct = $derived(
    flowing && pumpPsi !== null && pumpPsi > 0 ? Math.round((frictionPsi / pumpPsi) * 100) : null,
  );
  const reaction = $derived(
    hasLine && !unavailable
      ? reactionAt(lineScenario, { flowGpm: nozzleFlow, nozzlePressurePsi: nozzlePsi }, lineScenario.methodId)
      : null,
  );

  const nozzleStateLabel = $derived.by(() => {
    if (!hasLine) return "Sin manguera conectada";
    if (unavailable) return "Sin equilibrio";
    if (result.state === "isolated") return "Línea aislada";
    if (result.state === "no-pressure") return "Sin presión suficiente";
    if (result.state === "nozzle-closed") return nozzlePsi === null ? "Pitón cerrado" : `Cerrado · ${u.p(nozzlePsi, 0)} ${u.pressure}`;
    if (result.state === "unbalanced") return "Sin equilibrio exacto";
    return nozzlePsi === null ? "—" : `${u.p(nozzlePsi, 0)} ${u.pressure}`;
  });

  const pumpStateLabel = $derived.by(() => {
    if (pumpResult.pump?.status === "empty") return "Tanque vacío";
    if (unavailable) return "Fuera de curva / límite";
    if (pumpResult.pump?.status === "stopped") return "Bomba detenida";
    if (pumpResult.pump?.status === "limited") return `${u.p(pumpPsi, 0)} ${u.pressure} · límite`;
    return `${u.p(pumpPsi, 0)} ${u.pressure}`;
  });

  const pumpWarn = $derived(unavailable || pumpResult.pump?.status === "limited" || pumpResult.pump?.status === "empty");
  const nozzleWarn = $derived(unavailable || (hasLine && (result.state === "isolated" || result.state === "no-pressure" || result.state === "unbalanced")));
  const showTank = $derived(tank !== null && !lineScenario.source.hydrant && !lineScenario.source.pool);
  const fmtInt = (x: number) => Math.round(x).toLocaleString("es-PE");
</script>

<section class="telemetry" aria-label="Lecturas clave de la tendida">
  <button
    type="button"
    class="cell pump"
    class:active={selection?.kind === "pump"}
    class:warn={pumpWarn}
    onclick={() => onSelect({ kind: "pump" })}
  >
    <span class="kicker">{branched ? "Bomba · total salidas" : "Bomba · descarga"}</span>
    <strong class="value">
      {#if unavailable}—{:else}{u.q(pumpFlow, 0)} <small>{u.flow}</small>{/if}
    </strong>
    <span class="sub">{pumpStateLabel}</span>
  </button>

  <button
    type="button"
    class="cell nozzle"
    class:active={selection?.kind === "nozzle"}
    class:warn={nozzleWarn}
    disabled={!hasLine}
    onclick={() => { if (hasLine && lineScenario.nozzle.id) onSelect({ kind: "nozzle", id: lineScenario.nozzle.id }); }}
  >
    <span class="kicker">
      {#if line}<span class="line-dot" style:background={line.color}></span>{line.name}{:else}{openEnd ? "Punta abierta" : "Pitón · entrega"}{/if}
    </span>
    <strong class="value">
      {#if !hasLine || unavailable}—{:else}{u.q(nozzleFlow, 0)} <small>{u.flow}</small>{/if}
    </strong>
    <span class="sub">{nozzleStateLabel}</span>
  </button>

  <button
    type="button"
    class="cell friction"
    class:active={selection?.kind === "section"}
    disabled={!hasLine}
    onclick={() => { const first = lineScenario.sections[0]?.id; if (first) onSelect({ kind: "section", id: first }); }}
  >
    <span class="kicker">{branched ? "Fricción · esta línea" : "Fricción · mangueras"}</span>
    <strong class="value">
      {#if !hasLine || unavailable}—{:else}{u.p(frictionPsi, 1)} <small>{u.pressure}</small>{/if}
    </strong>
    <span class="sub">
      {#if !hasLine}Sin tramos{:else if unavailable}Sin calcular{:else if !flowing}Sin flujo{:else if frictionPct !== null}{frictionPct}% bomba{:else}Acumulada{/if}
    </span>
  </button>

  {#if showTank && tank}
    <button
      type="button"
      class="cell tank"
      class:warn={tank.remainingGal === 0}
      onclick={() => onOpenTank ? onOpenTank() : onSelect({ kind: "pump" })}
    >
      <span class="kicker">Tanque · autonomía</span>
      <strong class="value">{fmtInt(tank.remainingGal)} <small>gal</small></strong>
      <span class="sub">
        {tank.remainingGal === 0 ? "Tanque vacío" : pumpFlow === null ? "Autonomía —" : pumpFlow === 0 ? "Sin consumo" : enduranceMin !== null ? enduranceLabel(enduranceMin) : "—"}
      </span>
    </button>
  {:else}
    <button
      type="button"
      class="cell reaction"
      class:active={selection?.kind === "nozzle"}
      disabled={!hasLine}
      onclick={() => { if (hasLine && lineScenario.nozzle.id) onSelect({ kind: "nozzle", id: lineScenario.nozzle.id }); }}
    >
      <span class="kicker">Reacción · {openEnd ? "punta" : "pitón"}</span>
      <strong class="value">
        {#if !reaction || !flowing}0 <small>lbf</small>{:else}{fmtInt(reaction.lbf)} <small>lbf</small>{/if}
      </strong>
      <span class="sub">
        {#if !hasLine}Sin pitón{:else if unavailable}Sin calcular{:else if !flowing || !reaction}0 kgf{:else}{fmtInt(reaction.kgf)} kgf{/if}
      </span>
    </button>
  {/if}
</section>

<style>
  .telemetry {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
  }
  .cell {
    position: relative;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: auto auto;
    column-gap: 6px;
    row-gap: 0;
    align-items: baseline;
    min-height: 40px;
    padding: 4px 8px 4px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface);
    box-shadow: 0 1px 2px rgba(15, 23, 34, 0.05);
    text-align: left;
    cursor: pointer;
    overflow: hidden;
    min-width: 0;
  }
  .cell::before {
    content: "";
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 3px;
    background: var(--steel);
  }
  .cell.pump::before { background: var(--signal); }
  .cell.nozzle::before { background: var(--water); }
  .cell.friction::before { background: var(--friction); }
  .cell.reaction::before { background: var(--elevation); }
  .cell.tank::before { background: var(--fitting); }
  .cell.warn::before { background: var(--warn); }
  .cell:hover:not(:disabled) {
    border-color: var(--line-strong);
    background: var(--surface-2);
  }
  .cell.active {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .cell:disabled {
    opacity: 0.65;
    cursor: default;
  }
  .kicker {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .value {
    font-family: var(--font-mono);
    font-size: 15.5px;
    font-weight: 800;
    line-height: 1.15;
    color: var(--ink);
    white-space: nowrap;
  }
  .value small {
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
  }
  .sub {
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .cell.warn .sub {
    color: var(--warn);
    font-weight: 600;
  }
  @media (max-width: 1180px) {
    .value { font-size: 14.5px; }
    .kicker { font-size: 9px; }
    .sub { font-size: 10.5px; }
  }
  @media (max-width: 900px) {
    .telemetry { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
</style>

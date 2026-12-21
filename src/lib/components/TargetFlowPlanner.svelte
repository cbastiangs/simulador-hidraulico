<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import type { LineData } from "$hydraulics/scenario.ts";
  import type { PumpConfig } from "$hydraulics/pump.ts";
  import { planTargetFlow } from "../../model/selectors/planning.ts";

  // Target-Flow & Capacity Planner: P_required(Q_target) on any single line (Act I.5).
  let {
    line,
    pump,
    currentPumpPsi = null,
    onApplyPressure,
  }: {
    line: LineData;
    pump?: PumpConfig;
    currentPumpPsi?: number | null;
    onApplyPressure: (pressurePsi: number) => void;
  } = $props();

  let targetGpm = $state(150);
  let lastNozzleKey = $state("");
  $effect(() => {
    const key = `${line.nozzle.specId}:${line.nozzle.ratedFlowGpm}:${line.nozzle.kind}`;
    if (key === lastNozzleKey) return;
    lastNozzleKey = key;
    targetGpm = Math.max(30, Math.round(line.nozzle.ratedFlowGpm));
  });

  const quickFlows = $derived.by(() => {
    const n = line.nozzle;
    if (n.kind === "selectable" && n.settingsGpm && n.settingsGpm.length >= 2) {
      return [...new Set(n.settingsGpm.map((v) => Math.round(v)))].slice(0, 5);
    }
    if (n.kind === "automatic" && n.minFlowGpm && n.maxFlowGpm && n.maxFlowGpm > n.minFlowGpm) {
      const span = n.maxFlowGpm - n.minFlowGpm;
      const steps = [0, 0.33, 0.67, 1].map((t) => Math.round((n.minFlowGpm! + span * t) / 5) * 5);
      return [...new Set(steps)];
    }
    if (n.ratedFlowGpm >= 220) return [150, 200, 250, 350, 500];
    return [95, 125, 150, 185, 250];
  });

  const plan = $derived(planTargetFlow(line, targetGpm, pump));
  const deltaPsi = $derived(
    plan && currentPumpPsi !== null && Number.isFinite(currentPumpPsi)
      ? plan.requiredPumpPsi - currentPumpPsi
      : null,
  );
  const atTarget = $derived(deltaPsi !== null && Math.abs(deltaPsi) < 0.6);
  const canApply = $derived(
    plan !== null &&
      !plan.gravityOverPressure &&
      !plan.belowInlet &&
      plan.supplyLimit === null &&
      !plan.overMaxControl &&
      plan.withinPumpCurve &&
      !atTarget,
  );
  const signedDelta = $derived.by(() => {
    if (deltaPsi === null) return "";
    if (Math.abs(deltaPsi) < 0.6) return "En objetivo";
    const sign = deltaPsi > 0 ? "+" : "−";
    return `${sign}${u.p(Math.abs(deltaPsi), 0)} ${u.pressure} vs actual`;
  });
</script>

<details class="planner">
  <summary>
    <span class="sum-left">
      <span class="sum-title">Caudal objetivo</span>
      <span class="sum-tag" aria-hidden="true">Q → P</span>
    </span>
    <span class="chevron" aria-hidden="true">▸</span>
  </summary>
  <div class="body">
    <div class="target-row">
      <div class="target-label">
        <label for="target-flow-gpm">Caudal deseado</label>
        <small>Calcula la descarga requerida</small>
      </div>
      <div class="num-wrap">
        <input
          id="target-flow-gpm"
          type="number"
          inputmode="decimal"
          min="10"
          max="1500"
          step="5"
          value={Math.round(u.to(targetGpm, "gpm"))}
          oninput={(e) => {
            const v = e.currentTarget.valueAsNumber;
            if (Number.isFinite(v) && v > 0) targetGpm = u.from(v, "gpm");
          }}
        />
        <span class="unit">{u.flow}</span>
      </div>
    </div>

    <div class="chips" role="group" aria-label={`Caudales frecuentes (${u.flow})`}>
      {#each quickFlows as q (q)}
        <button
          type="button"
          class="chip"
          class:on={Math.abs(targetGpm - q) < 1}
          onclick={() => (targetGpm = q)}
        >
          {u.q(q, 0)}
        </button>
      {/each}
    </div>

    {#if plan}
      <div class="readout" aria-live="polite">
        <div class="hero">
          <div>
            <span class="kicker">Bomba requerida</span>
            <strong class="big" class:warn={!plan.withinPumpCurve || plan.overWorkingPressure}>
              {u.p(plan.requiredPumpPsi, 0)} <small>{u.pressure}</small>
            </strong>
          </div>
          {#if signedDelta}
            <span class="delta-pill" class:ok={atTarget} class:up={deltaPsi !== null && deltaPsi > 0.6}>
              {signedDelta}
            </span>
          {/if}
        </div>

        <dl class="metrics">
          <div>
            <dt>Pitón</dt>
            <dd>{u.p(plan.nozzlePsi, 0)} <small>{u.pressure}</small></dd>
          </div>
          <div>
            <dt>Fricción</dt>
            <dd>{u.p(plan.frictionPsi, 1)} <small>{u.pressure}</small></dd>
          </div>
          <div>
            <dt>Desnivel</dt>
            <dd>{plan.elevationPsi >= 0 ? "" : "−"}{u.p(Math.abs(plan.elevationPsi), 1)} <small>{u.pressure}</small></dd>
          </div>
          <div>
            <dt>Reacción</dt>
            <dd>{Math.round(plan.reactionLbf)} <small>lbf</small> · {Math.round(plan.reactionKgf)} <small>kgf</small></dd>
          </div>
        </dl>
        {#if plan.fittingPsi > 0.05}
          <p class="fittings-note">Incluye {u.p(plan.fittingPsi, 1)} {u.pressure} por accesorios.</p>
        {/if}
      </div>

      {#if plan.gravityOverPressure}
        <p class="flag warn" role="status">
          ⚠ La gravedad ya supera la demanda del pitón por {u.p(plan.gravityExcessPsi, 1)} {u.pressure}: incluso con la bomba en 0 {u.pressure}, el caudal excederá {u.q(plan.targetFlowGpm, 0)} {u.flow} salvo estrangulamiento.
        </p>
      {:else if plan.supplyLimit === "test-flow"}
        <p class="flag warn" role="status">
          ⚠ Supera el caudal probado del hidrante ({u.q(line.source.hydrant?.testFlowGpm ?? 0, 0)} {u.flow}).
        </p>
      {:else if plan.supplyLimit === "intake-zero"}
        <p class="flag warn" role="status">
          ⚠ La admisión del hidrante cae por debajo de 0 {u.pressure} a {u.q(plan.targetFlowGpm, 0)} {u.flow}.
        </p>
      {:else if plan.supplyLimit === "pool-envelope"}
        <p class="flag warn" role="status">
          ⚠ {u.q(plan.targetFlowGpm, 0)} {u.flow} queda fuera del rango de succión de piscina ({u.q(250, 0)}–{u.q(1000, 0)} {u.flow}).
        </p>
      {:else if plan.belowInlet}
        <p class="flag warn" role="status">
          ⚠ La admisión del hidrante ({u.p(plan.intakePsi, 1)} {u.pressure}) ya supera la descarga requerida ({u.p(plan.requiredPumpPsi, 0)} {u.pressure}); bajar por debajo de la admisión requiere regulación externa.
        </p>
      {:else if !plan.withinPumpCurve}
        <p class="flag warn" role="status">
          ⚠ Supera la curva de la bomba{plan.pumpCeilingPsi !== null ? ` (techo de descarga a ${u.q(plan.targetFlowGpm, 0)} ${u.flow}: ${u.p(plan.pumpCeilingPsi, 0)} ${u.pressure})` : " a ese caudal"}.
        </p>
      {:else if plan.overMaxControl}
        <p class="flag warn" role="status">⚠ Excede el límite de control de {u.p(400, 0)} {u.pressure}. Reduce fricción con mayor diámetro.</p>
      {:else if plan.overWorkingPressure}
        <p class="flag warn" role="status">⚠ Supera {u.p(250, 0)} {u.pressure}: fricción elevada, considera manguera de mayor diámetro.</p>
      {:else if pump && plan.pumpCeilingPsi !== null}
        <p class="flag ok">
          ✓ Dentro de la curva CX (techo de descarga: {u.p(plan.pumpCeilingPsi, 0)} {u.pressure}{#if plan.intakePsi !== null && Math.abs(plan.intakePsi) > 0.05}, con admisión {plan.intakePsi > 0 ? "+" : "−"}{u.p(Math.abs(plan.intakePsi), 1)} {u.pressure}{/if}).
        </p>
      {/if}

      {#if plan.highPointLimited}
        <p class="flag warn">⚠ Un punto alto intermedio fija la presión mínima de la bomba.</p>
      {/if}

      <button
        type="button"
        class="apply-btn"
        class:applied={atTarget}
        disabled={!canApply}
        onclick={() => onApplyPressure(Math.round(plan.requiredPumpPsi * 10) / 10)}
      >
        {#if atTarget}
          ✓ Bomba ya está en {u.p(plan.requiredPumpPsi, 0)} {u.pressure}
        {:else}
          Aplicar {u.p(plan.requiredPumpPsi, 0)} {u.pressure} a la bomba
        {/if}
      </button>
    {/if}
  </div>
</details>

<style>
  .planner {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow-card);
  }
  .planner > summary {
    list-style: none;
    min-height: 44px;
    padding: 0 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    cursor: pointer;
    user-select: none;
  }
  .planner > summary::-webkit-details-marker { display: none; }
  .planner > summary:hover .sum-title { color: var(--accent); }
  .sum-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .sum-title {
    font-size: 13px;
    font-weight: 700;
    color: var(--ink);
  }
  .sum-tag {
    padding: 2px 6px;
    border-radius: 5px;
    background: var(--accent-soft);
    color: var(--accent);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.02em;
  }
  .chevron {
    color: var(--muted);
    font-size: 13px;
    transition: transform 0.16s ease;
  }
  .planner[open] .chevron { transform: rotate(90deg); color: var(--accent); }
  @media (prefers-reduced-motion: reduce) { .chevron { transition: none; } }

  .body {
    display: grid;
    gap: 10px;
    padding: 8px 12px 12px;
    border-top: 1px solid var(--line);
  }
  .target-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .target-label { display: grid; gap: 1px; min-width: 0; }
  .target-label label { font-size: 12.5px; font-weight: 700; color: var(--ink); }
  .target-label small { font-size: 11px; color: var(--muted); }
  .num-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 9px;
    min-height: 44px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line-strong);
    background: var(--surface-2);
  }
  .num-wrap:focus-within { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }
  .num-wrap input {
    width: 64px;
    min-height: 44px;
    border: 0;
    background: transparent;
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: 16px;
    font-weight: 750;
    text-align: right;
    outline: none;
  }
  .num-wrap .unit {
    font-family: var(--font-mono);
    font-size: 11.5px;
    font-weight: 650;
    color: var(--muted);
  }

  .chips {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(52px, 1fr));
    gap: 5px;
  }
  .chip {
    min-height: 44px;
    padding: 0 6px;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: var(--surface-2);
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
  }
  .chip:hover { border-color: var(--line-strong); }
  .chip.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }

  .readout {
    display: grid;
    gap: 8px;
    padding: 10px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    border: 1px solid var(--line);
  }
  .hero {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line);
  }
  .kicker {
    display: block;
    font-size: 10.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }
  .big {
    font-family: var(--font-mono);
    font-size: 22px;
    font-weight: 750;
    line-height: 1.1;
    color: var(--accent);
    font-variant-numeric: tabular-nums;
  }
  .big.warn { color: var(--warn); }
  .big small { font-family: var(--font-ui); font-size: 12px; font-weight: 600; color: var(--muted); }

  .delta-pill {
    padding: 3px 7px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--surface);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 650;
    color: var(--muted);
    white-space: nowrap;
  }
  .delta-pill.ok { border-color: color-mix(in srgb, #15803d 45%, var(--line)); color: #15803d; }
  .delta-pill.up { border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); color: var(--accent); }
  @media (prefers-color-scheme: dark) { .delta-pill.ok { color: #86efac; } }

  .metrics {
    margin: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 10px;
  }
  .metrics div { display: grid; gap: 1px; min-width: 0; }
  .metrics dt { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
  .metrics dd { margin: 0; font-family: var(--font-mono); font-size: 13.5px; font-weight: 700; color: var(--ink); font-variant-numeric: tabular-nums; }
  .metrics small { font-family: var(--font-ui); font-size: 11px; font-weight: 600; color: var(--muted); }
  .fittings-note { margin: 0; font-size: 11.5px; color: var(--muted); }

  .flag { margin: 0; font-size: 12px; font-weight: 600; line-height: 1.35; }
  .flag.warn { color: var(--warn); }
  .flag.ok { color: #15803d; }
  @media (prefers-color-scheme: dark) { .flag.ok { color: #86efac; } }

  .apply-btn {
    min-height: 44px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--accent);
    background: var(--accent);
    color: #fff;
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .apply-btn:disabled { opacity: 0.5; cursor: default; }
  .apply-btn.applied {
    opacity: 1;
    border-color: color-mix(in srgb, #15803d 45%, var(--line));
    background: color-mix(in srgb, #15803d 12%, var(--surface));
    color: #15803d;
  }
  @media (prefers-color-scheme: dark) { .apply-btn.applied { color: #86efac; } }
</style>

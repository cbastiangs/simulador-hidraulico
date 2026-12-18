<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import type { LineData } from "$hydraulics/scenario.ts";
  import type { PumpConfig } from "$hydraulics/pump.ts";
  import { planTargetFlow } from "../../model/selectors/planning.ts";

  // Target-Flow & Capacity Planner: P_required(Q_target) on any single line (Act I.5).
  let {
    line,
    pump,
    onApplyPressure,
  }: {
    line: LineData;
    pump?: PumpConfig;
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

  const plan = $derived(planTargetFlow(line, targetGpm, pump));
  const quickFlows = [95, 125, 150, 185, 250];
  const canApply = $derived(plan !== null && !plan.overMaxControl && plan.withinPumpCurve);
</script>

<details class="planner">
  <summary>Planificar caudal objetivo · P<sub>bomba</sub>(Q)</summary>
  <div class="body">
    <p class="desc">Calcula qué presión en bomba exige esta tendida para entregar cualquier caudal objetivo.</p>

    <div class="target-row">
      <label for="target-flow-gpm">Caudal objetivo ({u.flow})</label>
      <input
        id="target-flow-gpm"
        type="number"
        min="10"
        max="1500"
        step="5"
        value={Math.round(u.to(targetGpm, "gpm"))}
        oninput={(e) => {
          const v = e.currentTarget.valueAsNumber;
          if (Number.isFinite(v) && v > 0) targetGpm = u.from(v, "gpm");
        }}
      />
    </div>

    <div class="chips" role="group" aria-label="Caudales objetivo frecuentes">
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
      <dl class="metrics" aria-live="polite">
        <div class="hero">
          <dt>Bomba requerida</dt>
          <dd class:warn={!plan.withinPumpCurve || plan.overWorkingPressure}>
            {u.p(plan.requiredPumpPsi, 0)} <small>{u.pressure}</small>
          </dd>
        </div>
        <div>
          <dt>Presión en pitón</dt>
          <dd>{u.p(plan.nozzlePsi, 0)} <small>{u.pressure}</small></dd>
        </div>
        <div>
          <dt>Fricción total</dt>
          <dd>{u.p(plan.frictionPsi, 1)} <small>{u.pressure}</small></dd>
        </div>
        <div>
          <dt>Reacción</dt>
          <dd>{Math.round(plan.reactionLbf)} <small>lbf</small> · {Math.round(plan.reactionKgf)} <small>kgf</small></dd>
        </div>
      </dl>

      {#if !plan.withinPumpCurve}
        <p class="flag warn" role="status">
          ⚠ Supera la curva de la bomba{plan.pumpCeilingPsi !== null ? ` (techo a ${u.q(plan.targetFlowGpm, 0)} ${u.flow}: ${u.p(plan.pumpCeilingPsi, 0)} ${u.pressure})` : " a ese caudal"}.
        </p>
      {:else if plan.overMaxControl}
        <p class="flag warn" role="status">⚠ Excede el límite de control de 400 psi ({u.p(400, 0)} {u.pressure}). Reduce fricción con mayor diámetro.</p>
      {:else if plan.overWorkingPressure}
        <p class="flag warn" role="status">⚠ Supera {u.p(250, 0)} {u.pressure}: fricción elevada, considera manguera de mayor diámetro.</p>
      {:else if pump && plan.pumpCeilingPsi !== null}
        <p class="flag ok">✓ Dentro de la curva CX (techo: {u.p(plan.pumpCeilingPsi, 0)} {u.pressure}).</p>
      {/if}

      {#if plan.highPointLimited}
        <p class="flag warn">⚠ Un punto alto intermedio fija la presión mínima de la bomba.</p>
      {/if}

      <button
        type="button"
        class="apply-btn"
        disabled={!canApply}
        onclick={() => onApplyPressure(Math.round(plan.requiredPumpPsi * 10) / 10)}
      >
        Aplicar {u.p(plan.requiredPumpPsi, 0)} {u.pressure} a la bomba
      </button>
    {/if}
  </div>
</details>

<style>
  .planner {
    background: var(--surface);
    border-radius: var(--radius);
    box-shadow: var(--shadow-card);
    padding: 4px 14px;
  }
  .planner > summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    cursor: pointer;
    font-size: 13.5px;
    font-weight: 700;
    color: var(--accent);
  }
  .body {
    display: grid;
    gap: 10px;
    padding: 2px 0 12px;
  }
  .desc { margin: 0; font-size: 12.5px; color: var(--muted); line-height: 1.4; }
  .target-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 104px;
    align-items: center;
    gap: 8px;
  }
  .target-row label { font-size: 13px; font-weight: 650; }
  .target-row input {
    min-height: 44px;
    width: 100%;
    box-sizing: border-box;
    padding: 0 8px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--surface-2);
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: 15px;
    font-weight: 700;
    text-align: right;
  }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .chip {
    min-height: 44px;
    padding: 0 10px;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: var(--surface-2);
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
  }
  .chip.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .metrics {
    margin: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    padding: 10px;
    border-radius: 8px;
    background: var(--surface-2);
    border: 1px solid var(--line);
  }
  .metrics div { display: grid; gap: 2px; }
  .metrics .hero { grid-column: 1 / -1; padding-bottom: 6px; border-bottom: 1px solid var(--line); }
  .metrics dt { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
  .metrics dd { margin: 0; font-family: var(--font-mono); font-size: 15px; font-weight: 750; color: var(--ink); font-variant-numeric: tabular-nums; }
  .metrics .hero dd { font-size: 22px; color: var(--accent); }
  .metrics .hero dd.warn { color: var(--warn); }
  .metrics small { font-family: var(--font-ui); font-size: 11.5px; font-weight: 600; color: var(--muted); }
  .flag { margin: 0; font-size: 12.5px; font-weight: 600; line-height: 1.35; }
  .flag.warn { color: var(--warn); }
  .flag.ok { color: #15803d; }
  @media (prefers-color-scheme: dark) { .flag.ok { color: #86efac; } }
  .apply-btn {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid var(--accent);
    background: var(--accent);
    color: #fff;
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .apply-btn:disabled { opacity: 0.45; cursor: default; }
</style>

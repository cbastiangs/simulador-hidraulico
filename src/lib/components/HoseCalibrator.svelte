<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { HOSE_SIZES, type MethodId } from "$hydraulics/references.ts";
  import type { ScenarioSection } from "$hydraulics/scenario.ts";
  import { calibrateHoseC } from "../../model/selectors/planning.ts";

  // Station Hose Flow-Test Calibrator (Act I.5).
  // Computes real measured C from a crew's flow test and applies it to the
  // selected hose section without modifying the catalog.
  let {
    section,
    riseM,
    methodId,
    onApplyC,
    onResetHose,
  }: {
    section: ScenarioSection;
    riseM: number;
    methodId: MethodId;
    onApplyC: (c: number) => void;
    onResetHose: (hoseSizeId: string) => void;
  } = $props();

  const matchingCatalog = $derived(
    HOSE_SIZES.find((h) => h.id === section.hoseSizeId) ??
      HOSE_SIZES.find((h) => Math.abs(h.nominalDiameterIn - section.diameterIn) < 0.05),
  );
  const referenceC = $derived(matchingCatalog?.frictionCoefficient);

  // Flow-test inputs seeded once from the selected section, editable freely.
  let testPumpPsi = $state(140);
  let testEndPsi = $state(100);
  let testFlowGpm = $state(150);
  let testLengthM = $state(30);
  let testElevationM = $state(0);
  let directC = $state(15.5);

  let seededId = $state<string | undefined>(undefined);
  $effect(() => {
    if (section.id === seededId) return;
    seededId = section.id;
    testLengthM = section.lengthM;
    testElevationM = riseM;
    directC = section.frictionCoefficient;
  });

  const calibration = $derived(
    calibrateHoseC({
      pumpPsi: testPumpPsi,
      endPsi: testEndPsi,
      flowGpm: testFlowGpm,
      lengthM: testLengthM,
      elevationM: testElevationM,
      methodId,
      referenceC,
    }),
  );
</script>

<details class="calibrator">
  <summary>Calibrar C de manguera (prueba de caudal)</summary>
  <div class="cal-body">
    <p class="cal-note">
      La tabla genérica (C = {referenceC ?? section.frictionCoefficient}) es un promedio de entrenamiento.
      Si tu estación midió su manguera en prueba de caudal, calcula aquí su <strong>C real</strong>.
    </p>

    <div class="cal-grid">
      <label>
        <span>P bomba ({u.pressure})</span>
        <input
          type="number"
          inputmode="decimal"
          min="0"
          step="1"
          value={Number(u.p(testPumpPsi, 1))}
          oninput={(e) => { const v = e.currentTarget.valueAsNumber; if (Number.isFinite(v)) testPumpPsi = u.from(v, "psi"); }}
        />
      </label>
      <label>
        <span>P pitón / final ({u.pressure})</span>
        <input
          type="number"
          inputmode="decimal"
          min="0"
          step="1"
          value={Number(u.p(testEndPsi, 1))}
          oninput={(e) => { const v = e.currentTarget.valueAsNumber; if (Number.isFinite(v)) testEndPsi = u.from(v, "psi"); }}
        />
      </label>
      <label>
        <span>Caudal medido ({u.flow})</span>
        <input
          type="number"
          inputmode="decimal"
          min="1"
          step="5"
          value={Number(u.q(testFlowGpm, 0))}
          oninput={(e) => { const v = e.currentTarget.valueAsNumber; if (Number.isFinite(v)) testFlowGpm = u.from(v, "gpm"); }}
        />
      </label>
      <label>
        <span>Largo probado ({u.length})</span>
        <input
          type="number"
          inputmode="decimal"
          min="1"
          step="1"
          value={Number(u.l(testLengthM, 1))}
          oninput={(e) => { const v = e.currentTarget.valueAsNumber; if (Number.isFinite(v)) testLengthM = u.from(v, "m"); }}
        />
      </label>
      <label>
        <span>Desnivel ({u.length})</span>
        <input
          type="number"
          inputmode="decimal"
          step="0.5"
          value={Number(u.l(testElevationM, 1))}
          oninput={(e) => { const v = e.currentTarget.valueAsNumber; if (Number.isFinite(v)) testElevationM = u.from(v, "m"); }}
        />
      </label>
    </div>

    {#if calibration.ok}
      <div class="cal-result" role="status">
        <div class="cal-main">
          <span>C medido</span>
          <strong>{calibration.measuredC}</strong>
        </div>
        <div class="cal-sub">
          FL = {u.p(calibration.frictionLossPsi, 1)} {u.pressure}
          {#if calibration.deltaPct !== null}
            · {calibration.deltaPct >= 0 ? `+${calibration.deltaPct.toFixed(0)} %` : `${calibration.deltaPct.toFixed(0)} %`} vs tabla ({referenceC})
          {/if}
        </div>
        <button type="button" class="apply-c" onclick={() => onApplyC(calibration.measuredC)}>
          Aplicar C = {calibration.measuredC} a este tramo
        </button>
      </div>
    {:else}
      <p class="cal-err" role="status">
        {calibration.reason === "no-friction-drop"
          ? "La presión de bomba debe superar la presión final más el desnivel para calcular fricción."
          : "Revisa los valores de prueba: caudal y largo deben ser mayores que cero."}
      </p>
    {/if}

    <div class="direct-row">
      <label>
        <span>O ingresa C directo</span>
        <input type="number" inputmode="decimal" min="0.01" max="200" step="0.1" bind:value={directC} />
      </label>
      <button type="button" class="mini" onclick={() => { if (Number.isFinite(directC) && directC > 0) onApplyC(directC); }}>
        Fijar C
      </button>
    </div>

    {#if section.hoseSizeId === null && matchingCatalog}
      <button type="button" class="reset-c" onclick={() => onResetHose(matchingCatalog.id)}>
        Volver al C de tabla ({matchingCatalog.frictionCoefficient})
      </button>
    {/if}
  </div>
</details>

<style>
  .calibrator {
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface-2);
    padding: 4px 10px;
  }
  .calibrator > summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    cursor: pointer;
    font-size: 13px;
    font-weight: 700;
    color: var(--accent);
  }
  .cal-body {
    display: grid;
    gap: 10px;
    padding: 4px 0 10px;
  }
  .cal-note {
    margin: 0;
    font-size: 12.5px;
    color: var(--muted);
    line-height: 1.4;
  }
  .cal-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  label {
    display: grid;
    gap: 4px;
    font-size: 12px;
    color: var(--muted);
    font-weight: 600;
  }
  input {
    width: 100%;
    min-height: 44px;
    box-sizing: border-box;
    padding: 0 8px;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-family: var(--font-mono);
    font-size: 14px;
  }
  .cal-result {
    display: grid;
    gap: 6px;
    padding: 10px;
    border-radius: 8px;
    background: var(--surface);
    border: 1px solid var(--line-strong);
  }
  .cal-main {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: 13px;
    color: var(--muted);
  }
  .cal-main strong {
    font-family: var(--font-mono);
    font-size: 20px;
    color: var(--ink);
  }
  .cal-sub {
    font-size: 12px;
    color: var(--muted);
    font-family: var(--font-mono);
  }
  .apply-c {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 7px;
    border: 1px solid var(--accent);
    background: var(--accent);
    color: #fff;
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .cal-err {
    margin: 0;
    padding: 8px 10px;
    border-radius: 7px;
    background: rgba(245, 158, 11, 0.14);
    color: var(--warn);
    font-size: 12.5px;
    font-weight: 600;
  }
  .direct-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
    align-items: end;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }
  .mini, .reset-c {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
  }
  .reset-c { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
</style>

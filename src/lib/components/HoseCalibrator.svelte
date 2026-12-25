<script lang="ts">
  import { untrack } from "svelte";
  import { u } from "$lib/display-units.svelte.ts";
  import { HOSE_SIZES, type MethodId } from "$hydraulics/references.ts";
  import type { ScenarioSection } from "$hydraulics/scenario.ts";
  import { calibrateHoseC } from "../../model/selectors/planning.ts";
  import Icon from "./drawer/Icon.svelte";
  import Stepper from "./drawer/Stepper.svelte";

  // `Fricción C`, open (UX.md §6): the hose's C by hand, or worked out from a
  // flow test at the station. The readings start empty, so no result is ever
  // offered that nobody measured. Mounted anew for each hose and unit.
  let { section, riseM, methodId, onApplyC, onResetHose }: {
    section: ScenarioSection;
    riseM: number;
    methodId: MethodId;
    onApplyC: (c: number) => void;
    onResetHose: (hoseSizeId: string) => void;
  } = $props();

  const MIN = 0.01, MAX = 200;
  const table = $derived(
    HOSE_SIZES.find((h) => h.id === section.hoseSizeId) ?? HOSE_SIZES.find((h) => Math.abs(h.nominalDiameterIn - section.diameterIn) < 0.05),
  );
  const c = $derived(section.frictionCoefficient);
  function step(d: 1 | -1) {
    const by = c >= 10 ? 1 : c >= 1 ? 0.1 : 0.01;
    onApplyC(Math.min(MAX, Math.max(MIN, Math.round((c + d * by) * 100) / 100)));
  }

  // As typed, in the units on screen.
  let pump = $state<number | null>(null);
  let end = $state<number | null>(null);
  let flow = $state<number | null>(null);
  let length = $state<number | null>(untrack(() => Number(u.l(section.lengthM, 1))));
  let rise = $state<number | null>(untrack(() => Number(u.l(riseM, 1))));
  const test = $derived(
    pump === null || end === null || flow === null || length === null || rise === null
      ? null
      : calibrateHoseC({ pumpPsi: u.from(pump, "psi"), endPsi: u.from(end, "psi"), flowGpm: u.from(flow, "gpm"), lengthM: u.from(length, "m"), elevationM: u.from(rise, "m"), methodId, referenceC: table?.frictionCoefficient }),
  );
  /** Three figures: the station's gauges give no more. */
  const measured = $derived(test?.ok ? Number(test.measuredC.toPrecision(3)) : null);
  const against = $derived.by(() => {
    if (!test?.ok || test.deltaPct === null) return "";
    const pct = Math.round(test.deltaPct);
    return pct === 0 ? ", igual que la tabla" : `, ${Math.abs(pct)} % ${pct > 0 ? "más" : "menos"} que la tabla`;
  });
  const problem = $derived(
    !test ? "" : test.ok
      ? measured! < MIN || measured! > MAX ? `Da C ${measured}, que ninguna manguera tiene. Revisa los números.` : ""
      : test.reason === "no-friction-drop"
        ? `La presión en la bomba debe ser mayor que la del final${rise ? ", contando la altura" : ""}.`
        : "El caudal y el largo deben ser mayores que cero.",
  );
</script>

{#snippet reading(label: string, hint: string, unit: string, get: () => number | null, set: (v: number | null) => void)}
  <label class="row">
    <span>{label}{#if hint}<small>{hint}</small>{/if}</span>
    <span class="field"><input type="number" inputmode="decimal" step="any" bind:value={get, set} /><i>{unit}</i></span>
  </label>
{/snippet}

<div class="row">
  <span>Valor{#if table}<small>la tabla dice {table.frictionCoefficient}</small>{/if}</span>
  <Stepper label="Fricción C" text={String(c)} value={c} atMin={c <= MIN} atMax={c >= MAX} onstep={step} ontype={(v) => v > 0 && onApplyC(Math.min(MAX, Math.max(MIN, v)))} />
</div>
{#if section.hoseSizeId === null && table}
  <button type="button" class="st-pill" onclick={() => onResetHose(table.id)}>Volver a {table.frictionCoefficient}</button>
{/if}
<section aria-label="Calcular C con una prueba">
  <h4>Con una prueba en tu estación</h4>
  {@render reading("Bomba", "", u.pressure, () => pump, (v) => (pump = v))}
  {@render reading("Final", "donde termina la manguera", u.pressure, () => end, (v) => (end = v))}
  {@render reading("Caudal", "", u.flow, () => flow, (v) => (flow = v))}
  {@render reading("Largo", "", u.length, () => length, (v) => (length = v))}
  {@render reading("Desnivel", "sobre la bomba", u.length, () => rise, (v) => (rise = v))}
  <div class="result" role="status">
    {#if problem}<p class="st-warn"><Icon name="warn" size={20} />{problem}</p>
    {:else if test?.ok}
      <div class="row">
        <span><b>C {measured}</b><small>{u.p(test.frictionLossPsi, 0)} {u.pressure} de fricción{against}</small></span>
        <button type="button" class="st-pill on" disabled={measured === c} onclick={() => onApplyC(measured!)}>{measured === c ? "En uso" : `Usar ${measured}`}</button>
      </div>
    {:else}<p>{pump === null || end === null || flow === null ? "Escribe las dos presiones y el caudal que mediste." : "Escribe el largo y el desnivel."}</p>{/if}
  </div>
</section>

<style>
  .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 50px; font-weight: 500; }
  .row > span:first-child { min-width: 0; }
  small { display: block; margin-top: 1px; font-size: 14px; line-height: 1.15; font-weight: 500; }
  h4 { margin: 8px 0 2px; padding-top: 9px; border-top: 2.5px solid var(--street-ink); font-size: 14px; font-weight: 600; }
  .field { flex: none; display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 600; }
  input { box-sizing: border-box; width: 76px; height: 44px; padding: 0 4px; border: 2.5px solid var(--street-ink); border-radius: 4px; background: var(--street-sign); font-size: 17px; font-weight: 700; text-align: center; appearance: textfield; -moz-appearance: textfield; }
  input::-webkit-outer-spin-button, input::-webkit-inner-spin-button { appearance: none; margin: 0; }
  i { min-width: 30px; font-style: normal; }
  p { margin: 8px 0 4px; font-size: 14px; line-height: 1.3; font-weight: 500; }
  .result { margin-top: 6px; }
  b { font-size: 21px; }
</style>

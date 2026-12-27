<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { u } from "$lib/display-units.svelte.ts";
  import { pumpNoteText } from "$lib/readings.ts";
  import type { Scenario } from "$hydraulics/scenario.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { ScenarioTreeResult } from "$hydraulics/solve.ts";
  import type { Intent } from "../../../model/commands/intents.ts";
  import Digits from "./Digits.svelte";
  import Icon from "./Icon.svelte";
  import Round from "./Round.svelte";
  import Row from "./Row.svelte";
  import Typed from "./Typed.svelte";

  // The pump (UX.md §6): always in the list, open or not, with its pressure or
  // speed and the pressure the nozzle asks for. The same in both screens.
  let { up = 0, down, open, portrait = false, tree, pumpResult, network, ideal, low, supplyBelow = true, onOpen, onIntent }: {
    /** The supply's rail above; 0 where the pump is the first stop. */
    up?: number;
    down: number;
    open: boolean;
    portrait?: boolean;
    tree: Scenario;
    pumpResult: SeriesResult;
    network: ScenarioTreeResult | null;
    ideal: number | null;
    /** The nozzle gets less than it needs, so `Ideal` is the button that fixes it. */
    low: boolean;
    /** Say here what is wrong with the water too; `Panel de bomba` says it at `Agua`. */
    supplyBelow?: boolean;
    onOpen: () => void;
    onIntent: (intent: Intent) => void;
  } = $props();

  const pump = $derived(tree.source.pump);
  const rpm = $derived(pump?.mode === "rpm");
  const control = $derived(rpm ? pump!.speedRpm : tree.source.pressurePsi);
  const shown = $derived(rpm ? control : u.to(control, "psi"));
  const step = $derived(rpm ? 50 : u.pressure === "bar" ? 0.1 : 1);
  const setShown = (v: number) => onIntent(rpm ? { kind: "set-pump-speed", speedRpm: Math.max(0, v) } : { kind: "set-source-pressure", pressurePsi: Math.max(0, u.from(v, "psi")) });
  const stepPump = (d: 1 | -1) => setShown(d > 0 ? (Math.floor(shown / step + 1e-6) + 1) * step : (Math.ceil(shown / step - 1e-6) - 1) * step);
  const actualPsi = $derived(pumpResult.pump ? pumpResult.pump.pressurePsi : tree.source.pressurePsi);
  const atIdeal = $derived(ideal !== null && Math.abs((actualPsi ?? -Infinity) - ideal) < 0.5);
  const note = $derived(pumpNoteText(tree, pumpResult, network, u, supplyBelow));
  /** A phone too narrow for the name, the pressure and `Ideal` on one row. */
  const tight = $derived(new MediaQuery(`max-width: ${u.pressure === "psi" ? 359 : 401}px`));
  // Beside the name when it fits: on nearly every phone, elsewhere when there is no `Ideal`.
  const inline = $derived(portrait ? !tight.current || (ideal === null && !rpm) : up > 0 && ideal === null && !rpm);
  const packed = $derived(portrait && inline);
</script>

{#snippet pressure()}
  <div class="pressure" class:inline class:packed role="group" aria-label={rpm ? "Giro de la bomba" : "Presión de la bomba"}>
    <Round icon="minus" label={rpm ? "Bajar el giro" : "Bajar la presión"} hold disabled={control <= 0} onpress={() => stepPump(-1)} />
    <Typed big text={rpm ? String(Math.round(control)) : u.p(control, 0)} unit={rpm ? "rpm" : u.pressure} value={Number(shown.toFixed(rpm ? 0 : 1))} label={rpm ? "Giro de la bomba" : "Presión de la bomba"} ontype={setShown} />
    <Round icon="plus" label={rpm ? "Subir el giro" : "Subir la presión"} hold onpress={() => stepPump(1)} />
  </div>
{/snippet}

<Row {up} {down} wet="above" node={open ? "open" : "stop"} height={54}>
  <button type="button" class="name" aria-expanded={open} onclick={onOpen}>Bomba</button>
  {#if inline}{@render pressure()}{/if}
  {#if ideal !== null}
    <button type="button" class="st-pill ideal" data-tour="ideal" class:packed class:on={atIdeal} class:fix={low} aria-pressed={atIdeal} aria-label={`Presión ideal ${u.p(ideal, 0)} ${u.pressure}${atIdeal ? ", la bomba ya está ahí" : ", poner"}`} onclick={() => onIntent({ kind: "set-source-pressure", pressurePsi: ideal })}>
      {#if low}<Icon name="warn" size={18} />{/if}<span>Ideal</span><Digits text={u.p(ideal, 0)} />
    </button>
  {/if}
</Row>
{#if !inline}<Row up={down} height={52}>{@render pressure()}</Row>{/if}
{#if note}<Row up={down}><span class="st-warn why"><Icon name="warn" size={20} />{note}</span></Row>{/if}

<style>
  .pressure { flex: 1; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .inline { flex: none; gap: 2px; }
  .ideal.packed { flex-direction: column; gap: 0; min-height: 46px; padding: 0 12px; line-height: 1; }
  .ideal.packed span:first-of-type { font-size: 14px; font-weight: 600; }
  .ideal.packed :global(svg) { display: none; }
  @media (max-width: 379.98px) { .pressure.packed { gap: 0; } .ideal.packed { padding: 0 6px; } .pressure.packed :global(.big) { min-width: 66px; } }
</style>

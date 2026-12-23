<script lang="ts">
  import { jetBreakEven, type PumpOperation } from "$hydraulics/pump.ts";
  import { assistedDraft } from "$hydraulics/jet-draft.ts";
  import type { Scenario } from "$hydraulics/scenario.ts";
  import { u } from "$lib/display-units.svelte.ts";
  import Scale from "../drawer/Scale.svelte";
  import Typed from "../drawer/Typed.svelte";

  // What a 1½″ jet at the strainer would have to give (MODEL.md §3.9). A
  // comparison: it changes no number of the lay.
  let { tree, operation }: { tree: Scenario; operation?: PumpOperation } = $props();
  const pump = $derived(tree.source.pump);
  let differentialPsi = $state(50);
  let measuredPsi = $state<number | null>(null);
  const comparison = $derived(pump && operation ? jetBreakEven(pump, operation, differentialPsi) : null);
  const assisted = $derived(measuredPsi === null ? null : assistedDraft(tree, measuredPsi, differentialPsi));
</script>

{#snippet line(label: string, value: string)}<div class="line"><span>{label}</span><b>{value}</b></div>{/snippet}

<section class="jet" aria-label="Ayuda de un chorro de 1½″">
  <h4>Ayuda de un chorro de 1½″</h4>
  {#if pump?.mode !== "rpm"}
    <p>Pon la bomba en RPM fijas para comparar a la misma velocidad.</p>
  {:else}
    <p>Boquilla de 1″: diferencia de {u.p(differentialPsi, 0)} {u.pressure}</p>
    <Scale min={0} max={150} step={1} value={differentialPsi} marks={[0, 50, 100, 150].map((at) => ({ at, text: u.p(at, 0) }))} label="Diferencia de presión en la boquilla" says={`${u.p(differentialPsi, 0)} ${u.pressure}`} onset={(v) => (differentialPsi = v)} />
    {#if comparison}
      {@render line("Ataque a mantener", `${u.q(comparison.attackGpm, 0)} ${u.flow}`)}
      {@render line("Vuelve por el chorro", `${u.q(comparison.returnGpm, 0)} ${u.flow}`)}
      {@render line("Mueve la bomba", `${u.q(comparison.grossGpm, 0)} ${u.flow}`)}
      {@render line("Admisión sin chorro", `${u.p(operation?.intakePsi)} ${u.pressure}`)}
      {@render line("Admisión necesaria", `${u.p(comparison.requiredIntakePsi)} ${u.pressure}`)}
    {:else}<p>No hay un punto válido para comparar: falta caudal o el total sale de las curvas.</p>{/if}
    <div class="line"><span>Admisión medida, {u.pressure}</span><Typed text={measuredPsi === null ? "Poner" : u.p(measuredPsi)} value={measuredPsi === null ? 0 : Number(u.p(measuredPsi, 2))} label={`Admisión medida con chorro, ${u.pressure}`} ontype={(v) => (measuredPsi = u.from(v, "psi"))} /></div>
    {#if assisted}
      {@render line("Ataque con esa admisión", `${u.q(assisted.attackGpm, 0)} ${u.flow}`)}
      {@render line("Total con chorro", `${u.q(assisted.grossGpm, 0)} ${u.flow}`)}
      {@render line("Descarga con chorro", `${u.p(assisted.dischargePsi, 0)} ${u.pressure}`)}
    {:else if measuredPsi !== null}<p>Con esa lectura no hay un punto dentro de las curvas.</p>{/if}
    <p>La admisión que se logra de verdad solo la dice un ensayo con el equipo conectado.</p>
  {/if}
</section>

<style>
  .jet { width: 100%; padding-bottom: 8px; font-size: 14px; font-weight: 500; line-height: 1.3; }
  h4 { margin: 4px 0; font-size: 17px; font-weight: 700; line-height: 1.2; }
  p { margin: 4px 0; }
  .line { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 28px; }
  b { font-size: 17px; white-space: nowrap; }
</style>

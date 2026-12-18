<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { jointName, jointNameIn } from "$lib/names.ts";
  import type { LineData } from "$hydraulics/scenario.ts";
  import type { Junction } from "../../model/line.ts";
  import { LAWS, type Term } from "$hydraulics/laws.ts";
  import { METHODS, type MethodId, type SourceId } from "$hydraulics/references.ts";

  // Each applied law, with the engine's own inputs substituted (MODEL.md §7).
  // Nothing here computes hydraulics: every number comes from a Term.
  let { terms, methodId, scenario, junctions = [] }: { terms: Term[]; methodId: MethodId; scenario: LineData; junctions?: readonly Junction[] } = $props();

  const SOURCE_LABELS: Record<SourceId, string> = {
    cgbvpManual2019: "Manual de Hidráulica CGBVP 2019",
    coloradoPumperChart: "Colorado DFPC, Pumper chart 2020",
    tftGf3c2s: "TFT G-Force GF3C2S",
    tftGf3d2s: "TFT G-Force GF3D2S",
    akron439: "Akron 439",
    akron2393: "Akron 2393",
    akron1720: "Akron Turbojet 1720",
    akron48634028: "Akron Assault 48634028",
    akron1723p: "Akron Mid-Range Turbojet 1723P",
    protek368: "Protek 368",
    mafcoSs402: "MAFCO SS402",
    tftReaction: "Task Force Tips, reacción del pitón",
    temeculaFireFlow: "Temecula Fire Prevention Bureau (NFPA 291)",
  };

  const f = (n: number, digits = 1) => n.toFixed(digits);

  function sources(term: Term) {
    if (term.lawId === "nozzle.fixed-orifice") return "Ley del orificio (física): Q ∝ √P";
    if (term.lawId === "nozzle.automatic") return "Pitón automático de presión constante (modelo ideal por tramos; MODEL.md §3.5)";
    if (term.lawId === "valve.partial") return "Válvula parcialmente abierta (modelo ilustrativo de enseñanza, no curva medida; MODEL.md §3.5b)";
    if (term.lawId === "appliance.fixed") {
      return term.inputs.lossPsi === null
        ? "Sin dato publicado para el modelo base (MODEL.md §3.10)"
        : `${SOURCE_LABELS.cgbvpManual2019}, p. 45 (aproximación de entrenamiento)`;
    }
    if (term.lawId === "appliance.step") {
      return `${SOURCE_LABELS.coloradoPumperChart}, p. 1: «Appliances + 10 psi > 350 gpm» (convención de entrenamiento IFSTA para operadores de bomba, no una medición; contar acoples como «appliances» es criterio del simulador)`;
    }
    if (term.lawId !== "elevation") return LAWS[term.lawId].sources.map((id) => SOURCE_LABELS[id]).join(" · ");
    const source = METHODS[methodId].source;
    return source ? `${SOURCE_LABELS[source]}, p. 44` : "Hidrostática: ρ·g·h";
  }
</script>

<p class="source">Fórmulas en las unidades de su fuente: Q en US gpm, presión en psi, longitudes en ft o m según se indica. El resultado también se muestra en tus unidades.</p>
<ol class="terms">
  {#each terms as term, i (i)}
    <li>
      {#if term.lawId === "hose.friction"}
        {@const { frictionCoefficient: c, flowGpm: q, lengthFt: l } = term.inputs}
        <span class="name">Fricción, tramo {term.sectionIndex + 1}</span>
        <span class="formula">
          FL = C × (Q/100)<sup>2</sup> × (L/100) = {f(c, c < 1 ? 3 : 1)} × ({f(q)} gpm/100)<sup>2</sup> × ({f(l)} ft/100)
          = <strong>{f(term.valuePsi)} psi</strong>
        </span>
      {:else if term.lawId === "elevation"}
        {@const { psiPerMeter: k, heightM: h } = term.inputs}
        <span class="name">Desnivel</span>
        <span class="formula">
          EP = k × h = {f(k, 3)} psi/m × {f(h)} m = <strong>{f(term.valuePsi)} psi</strong>
        </span>
      {:else if term.lawId === "appliance.fixed" || term.lawId === "appliance.step"}
        <span class="name">{term.kind === "wye" ? "Bifurco · caudal total de entrada" : term.kind === "adapter" && term.joint > 0 && term.joint < scenario.sections.length ? jointName(scenario, term.joint, junctions) : `${term.kind === "valve" ? "Válvula en línea" : "Adaptador"}, ${jointNameIn(scenario, term.joint, junctions)}`}</span>
        {#if term.lawId === "appliance.step"}
          {@const { aboveGpm: qs, stepPsi: dp, flowGpm: q } = term.inputs}
          <span class="formula">
            AL = 0 si Q ≤ {qs} gpm; {f(dp, 0)} psi si Q > {qs} gpm · Q = {f(q)} gpm → <strong>{f(term.valuePsi)} psi</strong>
          </span>
        {:else}
        <span class="formula">
          AL = {term.inputs.lossPsi === null ? "sin dato → " : ""}<strong>{f(term.valuePsi)} psi</strong>{term.inputs.lossPsi === null ? "" : " (fija mientras fluye)"}
        </span>
        {/if}
      {:else if term.lawId === "valve.partial"}
        {@const { opening, boreIn, flowGpm: q } = term.inputs}
        <span class="name">Compuerta regulada ({Math.round(opening * 100)} % abierta · {boreIn.toString().replace(".5", "½")}″)</span>
        <span class="formula">
          ΔP = R(x, d) × Q<sup>2</sup> · x = {f(opening, 2)}, d = {boreIn}″, Q = {f(q)} gpm → <strong>{f(term.valuePsi)} psi</strong>
        </span>
      {:else if term.lawId === "nozzle.automatic"}
        {@const { ratedPressurePsi: nps, minFlowGpm: qmin, maxFlowGpm: qmax, flowGpm: q, regime } = term.inputs}
        <span class="name">Pitón automático · {regime === "regulating" ? "regulando presión constante" : regime === "below-min" ? "por debajo del mínimo" : "por encima del máximo"}</span>
        <span class="formula">
          {#if regime === "regulating"}
            NP = NP<sub>set</sub> = <strong>{f(term.valuePsi)} psi</strong> (Q = {f(q)} gpm dentro de {f(qmin, 0)}–{f(qmax, 0)} gpm)
          {:else if regime === "below-min"}
            NP = {f(nps, 0)} × ({f(q)}/{f(qmin, 0)})<sup>2</sup> = <strong>{f(term.valuePsi)} psi</strong> (orificio mínimo, Q &lt; {f(qmin, 0)} gpm)
          {:else}
            NP = {f(nps, 0)} × ({f(q)}/{f(qmax, 0)})<sup>2</sup> = <strong>{f(term.valuePsi)} psi</strong> (orificio máximo, Q &gt; {f(qmax, 0)} gpm)
          {/if}
        </span>
      {:else}
        {@const { ratedPressurePsi: npr, ratedFlowGpm: qr, flowGpm: q } = term.inputs}
        <span class="name">Pitón</span>
        <span class="formula">
          NP = NPr × (Q/Qr)<sup>2</sup> = {f(npr, 0)} × ({f(q)}/{f(qr, 0)})<sup>2</sup> = <strong>{f(term.valuePsi)} psi</strong>
        </span>
      {/if}
      {#if u.pressure !== "psi"}<span>Resultado: <strong>{u.p(term.valuePsi)} {u.pressure}</strong></span>{/if}
      <span class="source">Fuente: {sources(term)}</span>
    </li>
  {/each}
</ol>

<style>
  .terms { list-style: none; padding: 0; margin: 0; display: grid; gap: 0.6rem; }
  li { display: grid; gap: 0.1rem; }
  .name { font-weight: 600; font-size: 0.85rem; }
  .formula { font-variant-numeric: tabular-nums; }
  .source { font-size: 0.75rem; color: var(--muted); }
</style>

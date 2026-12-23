<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { jointName, sizeLabel } from "$lib/names.ts";
  import type { LineData } from "$hydraulics/scenario.ts";
  import type { Junction } from "../../../model/line.ts";
  import type { FittingTerm, NozzleTerm, Step } from "../../../model/selectors/calculation.ts";

  // The applied laws in the order the water meets them, with the engine's own
  // inputs (MODEL.md §7). Nothing here computes hydraulics.
  let { steps, scenario, junctions = [] }: { steps: Step[]; scenario: LineData; junctions?: readonly Junction[] } = $props();

  const f = (n: number, digits = 1) => n.toFixed(digits);
  /** The formula works in psi; in other units its own result is said too. */
  const inPsi = (psi: number) => (u.pressure === "psi" ? "" : ` = ${f(psi)} psi`);
  const taken = (psi: number | null) => {
    if (psi === null) return "—";
    const text = u.p(Math.abs(psi));
    return `${!/[1-9]/.test(text) ? "0" : `${psi > 0 ? "−" : "+"}${text}`} ${u.pressure}`;
  };
  const held = (psi: number | null) => (psi === null ? "—" : `${u.p(psi)} ${u.pressure}`);
  const fittingName = (t: FittingTerm) =>
    t.lawId === "valve.partial" ? `Válvula al ${Math.round(t.inputs.opening * 100)} %`
      : t.kind === "wye" ? (junctions.find((j) => j.joint === t.joint)?.pump ? "Salidas de la bomba" : jointName(scenario, t.joint, junctions).split(" ·")[0])
        : t.kind === "valve" ? "Válvula en la línea"
          : t.joint > 0 && t.joint < scenario.sections.length ? jointName(scenario, t.joint, junctions).split(" ")[0] : "Adaptador";
  const fittingText = (t: FittingTerm) =>
    t.lawId === "valve.partial" ? `Paso de ${sizeLabel(t.inputs.boreIn)} con ${f(t.inputs.flowGpm)} gpm; modelo de enseñanza${inPsi(t.valuePsi)}`
      : t.lawId === "appliance.fixed" ? (t.inputs.lossPsi === null ? "Sin dato publicado: cuenta 0" : `${f(t.inputs.lossPsi, 0)} psi fijos mientras corre agua`)
        : t.valuePsi > 0 ? `Resta ${f(t.inputs.stepPsi, 0)} psi al pasar de ${t.inputs.aboveGpm} gpm: van ${f(t.inputs.flowGpm)}` : `No resta hasta pasar de ${t.inputs.aboveGpm} gpm`;
</script>

{#snippet nozzle(t: NozzleTerm)}
  {#if t.lawId === "nozzle.fixed-orifice"}
    {f(t.inputs.ratedPressurePsi, 0)} psi × ({f(t.inputs.flowGpm)} gpm ÷ {f(t.inputs.ratedFlowGpm, 0)} gpm)<sup>2</sup>{inPsi(t.valuePsi)}
  {:else if t.inputs.regime === "regulating"}
    El pitón automático mantiene {f(t.inputs.ratedPressurePsi, 0)} psi entre {f(t.inputs.minFlowGpm, 0)} y {f(t.inputs.maxFlowGpm, 0)} gpm
  {:else}
    {@const limit = t.inputs.regime === "below-min" ? t.inputs.minFlowGpm : t.inputs.maxFlowGpm}
    {t.inputs.regime === "below-min" ? "Bajo su mínimo" : "Sobre su máximo"}: {f(t.inputs.ratedPressurePsi, 0)} psi × ({f(t.inputs.flowGpm)} gpm ÷ {f(limit, 0)} gpm)<sup>2</sup>{inPsi(t.valuePsi)}
  {/if}
{/snippet}

<ol>
  {#each steps as s, i (i)}
    <li class:stop={s.kind !== "hose" && s.kind !== "rise"} class:first={i === 0} class:last={i === steps.length - 1}>
      {#if s.kind === "pump"}<b>Bomba</b><b>{held(s.psi)}</b>
      {:else if s.kind === "hose"}
        {@const hose = scenario.sections[s.index]}
        <b>{u.l(hose.lengthM, 0)} {u.length} de {sizeLabel(hose.diameterIn)}</b><b>{taken(s.psi)}</b>
        {#if s.term && s.term.inputs.flowGpm > 0}{@const { frictionCoefficient: c, flowGpm: q, lengthFt: l } = s.term.inputs}<p>C {c < 1 ? f(c, 3) : Number(f(c))} × ({f(q)} gpm ÷ 100)<sup>2</sup> × ({f(l)} ft ÷ 100){inPsi(s.term.valuePsi)}</p>
        {:else if s.psi === 0}<p>Sin caudal no hay fricción</p>{/if}
      {:else if s.kind === "rise"}
        <b>{s.heightM > 0 ? "Sube" : "Baja"} {u.l(Math.abs(s.heightM), 1).replace(/\.0$/, "")} {u.length}</b><b>{taken(s.psi)}</b>
        <p>{Number(f(s.psiPerMeter, 3))} psi por metro × {Number(f(Math.abs(s.heightM), 2))} m{inPsi(Math.abs(s.psi))}</p>
      {:else if s.kind === "fitting"}<b>{fittingName(s.term)}</b><b>{taken(s.psi)}</b><p>{fittingText(s.term)}</p>
      {:else}<b>{scenario.nozzle.design === "open-end" ? "Punta abierta" : "Pitón"}</b><b>{held(s.psi)}</b>{#if s.term}<p>{@render nozzle(s.term)}</p>{/if}
      {/if}
    </li>
  {/each}
</ol>

<style>
  ol { margin: 0; padding: 0; list-style: none; }
  li { position: relative; display: grid; grid-template-columns: 1fr auto; gap: 1px 12px; padding: 9px 0 9px 36px; }
  li::before { content: ""; position: absolute; left: 8px; top: 0; bottom: 0; width: 8px; background: var(--street-hose); }
  .first::before { top: 20px; }
  .last::before { bottom: auto; height: 20px; }
  .stop::after { content: ""; position: absolute; left: 1px; top: 8px; width: 22px; height: 22px; box-sizing: border-box; border: 3.5px solid var(--street-ink); border-radius: 50%; background: var(--street-sign); }
  b { font-weight: 700; }
  b + b { text-align: right; white-space: nowrap; }
  p { grid-column: 1 / -1; margin: 0; font-size: 16px; font-weight: 500; }
  sup { font-size: 0.7em; line-height: 0; }
</style>

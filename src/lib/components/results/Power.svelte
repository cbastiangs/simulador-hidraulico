<script lang="ts">
  import { kilowatts, type PowerSplit } from "$hydraulics/power.ts";
  import { GPM_PSI_PER_HORSEPOWER } from "$hydraulics/units.ts";

  // The pump's work in hp and kW, with what power is: never a bare "hp" (owner, 2026-10-17; MODEL.md §3.8).
  let { split, spilledHp = 0, flowGpm, pumpPsi }: { split: PowerSplit; /** The streams' part that runs onto the ground. */ spilledHp?: number; flowGpm: number; pumpPsi: number } = $props();
  const hp = (v: number) => v.toFixed(1);
  const rows = $derived([
    { name: "Chorros", hp: split.streamsHp - spilledHp },
    { name: "Al suelo", hp: spilledHp },
    { name: "Fricción", hp: split.frictionHp },
    { name: "Accesorios", hp: split.fittingsHp },
    { name: "Altura", hp: split.heightHp },
    { name: "La bajada devuelve", hp: -split.creditHp },
  ].filter((r) => Math.abs(r.hp) >= 0.05));
</script>

<p><b>Potencia = caudal × presión.</b> La presión dice con cuánta fuerza empuja la bomba y el caudal, cuánta agua mueve. La potencia es las dos cosas juntas.</p>
<p>Las presiones de dos líneas no se suman, porque cada una gasta toda la presión de la bomba en su camino. La potencia sí se suma. Por eso la barra de toda la tendida va en partes del trabajo.</p>
<table>
  <tbody>{#each rows as r (r.name)}<tr><th scope="row">{r.name}</th><td>{hp(r.hp)} hp</td><td>{hp(kilowatts(r.hp))} kW</td></tr>{/each}</tbody>
  <tfoot><tr><th scope="row">Bomba</th><td>{hp(split.pumpHp)} hp</td><td>{hp(kilowatts(split.pumpHp))} kW</td></tr></tfoot>
</table>
<p>{flowGpm.toFixed(1)} gpm × {pumpPsi.toFixed(1)} psi ÷ {GPM_PSI_PER_HORSEPOWER.toFixed(0)} = {hp(split.pumpHp)} hp. Con un hidrante, la presión de descarga incluye lo que él aporta.{#if Math.abs(split.residualHp) > 0.01} Con la regla de 350 gpm las partes no suman exacto la bomba.{/if}</p>

<style>
  p { margin: 0 0 10px; font-size: 16px; line-height: 1.3; }
  table { width: 100%; margin-bottom: 10px; border-collapse: collapse; }
  :is(th, td) { padding: 7px 0; font-weight: 500; text-align: right; }
  th { text-align: left; }
  tr + tr :is(th, td), tfoot :is(th, td) { border-top: 2px solid color-mix(in srgb, var(--street-ink) 22%, var(--street-sign)); }
  tfoot :is(th, td) { font-weight: 700; }
</style>

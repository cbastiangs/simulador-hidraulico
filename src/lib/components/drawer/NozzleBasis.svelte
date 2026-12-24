<script lang="ts">
  import { resolve } from "$app/paths";
  import { u } from "$lib/display-units.svelte.ts";
  import { reachLabel } from "$lib/readings.ts";
  import { NOZZLE_SPECS } from "$hydraulics/catalog.ts";
  import { SOURCES, type Source } from "$hydraulics/references.ts";
  import { reachTableFor, streamReach } from "$hydraulics/reach.ts";
  import { reactionAt, type LineData } from "$hydraulics/scenario.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";

  // "Cómo se calcula": where the nozzle's reach and reaction figures come
  // from, and the maker's sheet. The numbers are the engine's.
  let { scenario, result, flowGpm, nozzlePsi }: { scenario: LineData; result: SeriesResult; flowGpm: number; nozzlePsi: number | null } = $props();

  const nozzle = $derived(scenario.nozzle);
  const flowing = $derived(result.state === "flowing");
  const reach = $derived(streamReach(nozzle, flowGpm, nozzlePsi ?? 0));
  const table = $derived(reachTableFor(nozzle));
  const reaction = $derived(reactionAt(scenario, { flowGpm, nozzlePressurePsi: nozzlePsi }, scenario.methodId));
  const spec = $derived(NOZZLE_SPECS.find((s) => s.id === nozzle.specId));
  const maker: Source | null = $derived(spec?.manufacturerSource ? SOURCES[spec.manufacturerSource] : null);
  const fmt = (x: number, digits = 2) => x.toLocaleString("es-PE", { maximumFractionDigits: digits });
</script>

<div class="basis">
  <h4>Alcance</h4>
  {#if !flowing}<p>Aparece cuando esta línea entrega agua.</p>
  {:else}
    <p><b>{reachLabel(reach, nozzle.aimDeg, u)}</b></p>
    {#if reach.fitted}<p>Distancia horizontal hasta donde caen las últimas gotas, en chorro directo y aire quieto. La forma del arco es ilustrativa.</p>
    {:else if reach.angleProjectionM !== null}<p>La tabla solo documenta el ensayo a {table?.testAngleDeg}°. A otro ángulo la curva es un dibujo, sin distancia.</p>
    {:else if reach.referenceM !== null}<p>En directo{table?.testAngleDeg != null ? ` a ${table.testAngleDeg}°` : " (ángulo sin indicar)"} se estiman {u.l(reach.referenceM, 0)} {u.length} al caudal y presión actuales.</p>
    {:else}<p>{table ? "La presión del pitón está fuera del intervalo de ensayo." : "Este pitón no tiene tabla de alcance."}</p>{/if}
    {#if !reach.testPoint}<p>A baja presión el dibujo se acorta como en los ensayos de otros pitones: Elkhart de {u.p(40, 0)} a {u.p(75, 0)} {u.pressure}, y Freeman desde {u.p(20, 0)}.</p>{/if}
    {#if reach.testPoint && table}
      <p>Ensayo más cercano: directo a {table.testAngleDeg}°, {u.p(reach.testPoint.pressurePsi, 0)} {u.pressure}, {u.q(reach.testPoint.flowGpm, 0)} {u.flow}. Alcance total {u.l(reach.testPoint.overallM, 0)} {u.length}, efectivo {u.l(reach.testPoint.effectiveM, 0)} {u.length}.</p>
    {/if}
    {#if table}<p>Ensayado entre {u.p(table.psi[0], 0)} y {u.p(table.psi[1], 0)} {u.pressure}. {#if reach.referenceM !== null}{table.maxTableDeviationPct !== null ? `La fórmula se aparta hasta ${fmt(table.maxTableDeviationPct)} % de los ${table.fitRows} puntos de la tabla.` : "La fórmula se ajustó a solo dos puntos."}{/if}</p>{/if}
    <p>El error en campo no se conoce: no cuenta el viento.</p>
  {/if}
  <p><a href={resolve("/acerca-de") + "#alcance"}>Cómo se estima el alcance</a></p>

  <h4>Reacción</h4>
  <p><b>{fmt(reaction.lbf, 0)} lbf, {fmt(reaction.kgf, 0)} kgf</b></p>
  <p>
    {#if reaction.law === "smooth-bore"}1.57 × d² × PP = 1.57 × {fmt(reaction.inputs.tipIn, 4)}² × {fmt(reaction.inputs.nozzlePressurePsi, 1)}. Task Force Tips.
    {:else if reaction.law === "fog"}0.0505 × Q × √PP = 0.0505 × {fmt(reaction.inputs.flowGpm, 1)} × √{fmt(reaction.inputs.nozzlePressurePsi, 1)}. Task Force Tips.
    {:else if reaction.law === "fog-kg-per-gpm"}{fmt(reaction.inputs.kgfPerGpm)} kg × Q = {fmt(reaction.inputs.kgfPerGpm)} × {fmt(reaction.inputs.flowGpm, 1)}. Manual de Hidráulica CGBVP 2019, p. 46, válida a {u.p(reaction.inputs.atPsi)} {u.pressure}.
    {:else}1.57 × c × d² × p = 1.57 × {fmt(reaction.inputs.coefficient)} × {fmt(reaction.inputs.boreIn, 3)}² × {fmt(reaction.inputs.pressurePsi, 1)}. Cantidad de movimiento del chorro.{/if}
    Diámetros en pulgadas, Q en gpm y presión en psi.{#if reaction.law === "smooth-bore" || reaction.law === "fog"} PP es la presión en el pitón.{/if}
  </p>

  {#if maker && spec && nozzle.design !== "open-end"}
    <h4>Ficha del fabricante</h4>
    <p><a href={maker.url} target="_blank" rel="noreferrer">{maker.publisher}: {maker.title}</a></p>
    <p>Fuera del punto nominal el caudal sigue la raíz de la presión; no es una curva medida de este pitón. El patrón solo cambia el dibujo.{#if nozzle.kind === "selectable"} Al elegir el modelo se empieza en {u.q(95, 0)} {u.flow}; no es una posición de fábrica.{/if} El acople compara diámetros, no el tipo de rosca.</p>
  {:else if nozzle.design === "open-end"}
    <h4>Punta abierta</h4>
    <p>La manguera misma limita el caudal: 29.84 × c × d² × √p, con c = 0.90 supuesto (boca de hidrante, NFPA 291; no hay coeficiente publicado para una manguera abierta).</p>
  {:else if nozzle.design === "smooth-bore"}
    <h4>Caudal</h4>
    <p>Sale de la boquilla: 29.7 × d² × √PP.</p>
  {/if}
</div>

<style>
  .basis { width: 100%; padding-bottom: 8px; font-size: 14px; line-height: 1.35; font-weight: 500; }
  h4 { margin: 8px 0 2px; font-size: 17px; font-weight: 700; }
  p { margin: 0 0 6px; }
  a { color: inherit; text-underline-offset: 3px; }
</style>

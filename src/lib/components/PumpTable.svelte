<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { heightText, lengthText } from "$lib/format/place.ts";
  import { sizeLabel } from "$lib/names.ts";
  import { resolvedNozzle, type LineData } from "$hydraulics/scenario.ts";
  import { CHART_FLOORS, pumpChart } from "../../model/pump-chart.ts";
  import { planTargetFlow } from "../../model/selectors/planning.ts";
  import Icon from "./drawer/Icon.svelte";

  // `Tabla de bomba` (UX.md §6), a page of the ☰ menu: the pump pressure each
  // usual lay needs, floor by floor, to read, print or copy.
  let { line, idealPsi }: {
    /** The lay on the street, or one of its lines. */
    line: LineData;
    /** What the pump's own `Ideal` says; null where it says nothing, and the lay has no row. */
    idealPsi: number | null;
  } = $props();

  const rows = $derived(pumpChart({ methodId: line.methodId, floorHeightM: line.floorHeightM, pump: line.source.pump }));
  const what = (sizes: number[], lengthM: number, flowGpm: number) =>
    `${[...new Set(sizes)].map(sizeLabel).join(" y ")}, ${lengthText(lengthM, u, 0)}, ${u.q(flowGpm, 0)} ${u.flow}`;
  const own = $derived.by(() => {
    if (idealPsi === null) return null;
    const flowGpm = resolvedNozzle(line.sections, line.nozzle).ratedFlowGpm;
    const lengthM = line.sections.reduce((sum, s) => sum + s.lengthM, 0);
    const heightM = line.sections.at(-1)?.endElevationM ?? 0;
    const floor = Math.round((heightM / line.floorHeightM) * 1000) / 1000;
    return {
      /** Its column, or null when it stands between floors or off the table. */
      floor: Number.isInteger(floor) && floor >= 0 && floor < CHART_FLOORS ? floor : null,
      what: what(line.sections.map((s) => s.diameterIn), lengthM, flowGpm),
      place: heightText(heightM, line.floorHeightM, u),
      withinPump: planTargetFlow(line, flowGpm, line.source.pump)?.withinPumpCurve ?? true,
    };
  });
  const beyond = $derived(own?.withinPump === false || rows.some((r) => r.floors.some((f) => !f.withinPump)));
  const basis = $derived(
    `Con el ${line.methodId === "cgbvp-2019" ? "manual CGBVP 2019" : "modelo base"} y pisos de ${lengthText(line.floorHeightM, u)}. Para practicar: no reemplaza la tabla de tu camión.`,
  );

  let copied = $state("");
  /** Tabs between cells: it pastes as a table in a spreadsheet and reads in a message. */
  async function copy() {
    const text = [
      ["Tendida", "Manguera y caudal", ...Array.from({ length: CHART_FLOORS }, (_, i) => `Piso ${i + 1}, ${u.pressure}`)],
      ...(own ? [["Tu tendida", own.floor === null ? `${own.what}, ${own.place}` : own.what, ...Array<string>(own.floor ?? 0).fill(""), u.p(idealPsi, 0)]] : []),
      ...rows.map((r) => [r.label, what([r.diameterIn], r.lengthM, r.flowGpm), ...r.floors.map((f) => u.p(f.pumpPsi, 0))]),
      [basis],
    ].map((cells) => cells.join("\t")).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      copied = "Tabla copiada.";
    } catch {
      copied = "El navegador no dejó copiar. Puedes imprimirla.";
    }
  }
</script>

{#snippet cell(psi: number | null, withinPump: boolean)}
  {u.p(psi, 0)}{#if !withinPump}<span class="beyond"><Icon name="warn" size={16} /><span class="st-hidden">más de lo que da la bomba</span></span>{/if}
{/snippet}

<div class="pump-table">
  <h1>Tabla de bomba</h1>
  <table class:bar={u.pressure === "bar"}>
    <thead>
      <tr>
        <th scope="col">Bomba, {u.pressure}</th>
        {#each { length: CHART_FLOORS }, i (i)}<th scope="col" aria-label={`Piso ${i + 1}`}>{i ? i + 1 : "Piso 1"}</th>{/each}
      </tr>
    </thead>
    <tbody>
      {#if own}
        <tr class="own">
          <th scope="row">Tu tendida<small>{own.what}</small></th>
          {#if own.floor === null}
            <td colspan={CHART_FLOORS}>{@render cell(idealPsi, own.withinPump)}<small>{own.place}</small></td>
          {:else}
            {#each { length: CHART_FLOORS }, i (i)}<td>{#if i === own.floor}{@render cell(idealPsi, own.withinPump)}{/if}</td>{/each}
          {/if}
        </tr>
      {/if}
      {#each rows as r (r.id)}
        <tr>
          <th scope="row">{r.label}<small>{what([r.diameterIn], r.lengthM, r.flowGpm)}</small></th>
          {#each r.floors as f, i (i)}<td>{@render cell(f.pumpPsi, f.withinPump)}</td>{/each}
        </tr>
      {/each}
    </tbody>
  </table>
  {#if beyond}<p class="st-warn"><Icon name="warn" size={20} />Es más de lo que da la bomba de tu tendida a ese caudal.</p>{/if}
  <p>{basis}</p>
  <div class="actions">
    <button type="button" class="st-pill on" onclick={() => window.print()}>Imprimir</button>
    <button type="button" class="st-pill" onclick={copy}>Copiar tabla</button>
  </div>
  <p role="status">{copied}</p>
</div>

<style>
  h1 { display: none; }
  table { width: 100%; margin-top: 4px; border-collapse: collapse; }
  th, td { padding: 6px 0 5px 10px; text-align: right; vertical-align: middle; font-weight: 600; }
  thead th { padding: 0 0 4px 6px; font-size: 14px; white-space: nowrap; }
  th:first-child { padding-left: 0; text-align: left; }
  td { font-size: 19px; font-variant-numeric: tabular-nums; }
  tbody th { font-size: 17px; line-height: 1.15; }
  tbody tr { border-top: 2px solid color-mix(in srgb, var(--street-ink) 22%, var(--street-sign)); }
  tbody tr:first-child { border-top: 2.5px solid var(--street-ink); }
  tbody .own { border-bottom: 2.5px solid var(--street-ink); }
  small { display: block; margin-top: 2px; font-size: 14px; font-weight: 500; }
  .beyond { display: block; height: 16px; }
  .beyond :global(svg) { display: inline-block; }
  p { margin: 9px 0 0; font-size: 14px; font-weight: 500; }
  p:empty { display: none; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  /* The menu's column on a computer: 293 px for five columns. */
  :global(dialog:not(.full)) td { padding-left: 8px; font-size: 17px; }
  :global(dialog:not(.full)) tbody th { font-size: 16px; }
  table.bar td { padding-left: 7px; font-size: 16px; }

  /* On paper only the table: black on white in either theme, the page's width. */
  @media print {
    :global(body:has(.pump-table)) { background: #fff; }
    :global(body:has(.pump-table) *:not(:has(.pump-table), .pump-table, .pump-table *)) { display: none !important; }
    :global(dialog:has(.pump-table)) { position: absolute; inset: 0; width: 100%; height: auto; border: 0; overflow: visible; background: #fff; }
    :global(dialog:has(.pump-table)::backdrop) { display: none; }
    :global(:has(> .pump-table)) { height: auto; padding: 0; overflow: visible; }
    .pump-table { --street-ink: #000; --street-sign: #fff; background: #fff; color: #000; }
    h1 { display: block; margin: 0 0 10px; font-size: 24px; }
    tr { break-inside: avoid; }
    .actions, p[role="status"] { display: none; }
    @page { margin: 14mm; }
  }
</style>

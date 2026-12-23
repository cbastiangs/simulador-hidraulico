<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import Icon from "../drawer/Icon.svelte";

  // Every line of the lay at once, read-only (UX.md §6). A line is opened from the list or the street.
  export type LineRow = { key: string; name: string; color: string; /** Water running out of an outlet with no hose. */ spill?: boolean; shut: boolean; flowGpm: number | null; inletPsi: number | null; nozzlePsi: number | null; share: string };
  let { lines, totalGpm, pumpPsi, approx = "" }: { lines: LineRow[]; totalGpm: number | null; pumpPsi: number | null; approx?: string } = $props();
</script>

{#snippet value(text: string, unit: string)}{text}{#if text !== "—"}<small>&nbsp;{unit}</small>{/if}{/snippet}

<div class="lines">
  <table>
    <thead><tr><th scope="col">Línea</th><th scope="col">Caudal<small class="unit">{u.flow}</small></th><th scope="col"><span class="long">Entrada de la línea</span><span class="short">Entrada</span><small class="unit">{u.pressure}</small></th><th scope="col"><span class="long">En el pitón</span><span class="short">Pitón</span><small class="unit">{u.pressure}</small></th><th scope="col" class="long">Parte del trabajo</th></tr></thead>
    <tbody>
      {#each lines as l (l.key)}
        <tr>
          <th scope="row"><span class="name">{#if l.spill}<Icon name="warn" size={18} />{:else}<i style:background={l.color}></i>{/if}<span>{l.name}</span></span></th>
          {#if l.shut}<td>Cerrada</td><td>—</td><td>—</td><td class="long">—</td>
          {:else}
            <td>{@render value(u.q(l.flowGpm, 0), u.flow)}</td>
            <td>{@render value(u.p(l.inletPsi, 0), u.pressure)}</td>
            <td>{#if l.spill}al suelo{:else}{@render value(u.p(l.nozzlePsi, 0), u.pressure)}{/if}</td>
            <td class="long">{l.share}</td>
          {/if}
        </tr>
      {/each}
    </tbody>
    <tfoot><tr><th scope="row">Bomba</th><td>{approx}{@render value(u.q(totalGpm, 0), u.flow)}</td><td>{@render value(u.p(pumpPsi, 0), u.pressure)}</td><td></td><td class="long"></td></tr></tfoot>
  </table>
</div>

<style>
  .lines { padding: 10px var(--pad) 6px; border-top: 2.5px solid var(--street-ink); }
  table { width: 100%; border-collapse: collapse; }
  :is(th, td) { padding: 11px 0; font-weight: 500; text-align: right; }
  :is(th, td) + :is(th, td) { padding-left: 10px; }
  :is(th, td):first-child { text-align: left; }
  thead th { padding-block: 0 5px; font-size: 16px; vertical-align: bottom; }
  tbody :is(th, td) { border-top: 2px solid color-mix(in srgb, var(--street-ink) 22%, var(--street-sign)); }
  tbody th { font-weight: 700; }
  tfoot :is(th, td) { border-top: 2.5px solid var(--street-ink); font-weight: 700; }
  td { white-space: nowrap; }
  small { font-size: 15px; font-weight: 500; }
  .name { display: flex; align-items: center; gap: 9px; }
  .name i { flex: none; width: 12px; height: 12px; border-radius: 50%; }
  .unit, .short { display: none; }
  @container (max-width: 640px) { .long { display: none; } .short { display: inline; } }
  /* Too narrow for a unit in every cell: once, under each heading. */
  @container (max-width: 370px) { td small { display: none; } .unit { display: block; } }
</style>

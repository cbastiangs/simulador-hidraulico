<script lang="ts">
  // The same lay with the other set of rules beside it ("Comparar con", UX.md §10.2).
  export type MethodRow = { name: string; here: string; there: string; unit: string };
  let { rows, here, there }: { rows: MethodRow[]; here: string; there: string } = $props();
</script>

<table>
  <thead><tr><th scope="col">Con otras reglas</th><th scope="col">{here}</th><th scope="col">{there}</th></tr></thead>
  <tbody>
    {#each rows as r (r.name)}<tr><th scope="row">{r.name}</th>{#each [r.here, r.there] as v, i (i)}<td>{v}{#if v !== "—"}&nbsp;<small>{r.unit}</small>{/if}</td>{/each}</tr>{/each}
  </tbody>
</table>

<style>
  table { width: 100%; border-collapse: collapse; }
  :is(th, td) { padding: 10px 0; font-weight: 500; text-align: right; }
  :is(th, td) + :is(th, td) { padding-left: 12px; }
  :is(th, td):first-child { text-align: left; }
  thead th { padding-block: 9px 5px; font-size: 16px; vertical-align: bottom; }
  tbody :is(th, td) { border-top: 2px solid color-mix(in srgb, var(--street-ink) 22%, var(--street-sign)); }
  tbody th { font-weight: 700; }
  td { white-space: nowrap; }
  small { font-size: 15px; }
</style>

<script lang="ts">
  // One quantity cut into parts (UX.md §6). The names sit beside the bar, not
  // in it, so a thin part still has its name and number.
  export type Part = { name: string; text: string; size: number; tone: "water" | "hose" | "height" | "fittings" | "spill" };
  let { title, parts, note = "" }: { title: string; parts: Part[]; note?: string } = $props();
</script>

<div class="split">
  <div class="head">
    <h2>{title}</h2>
    <ul>{#each parts as p (p.tone)}<li><i class={p.tone}></i>{p.name} <b>{p.text}</b></li>{/each}</ul>
  </div>
  <div class="bar" aria-hidden="true">{#each parts as p (p.tone)}<i class={p.tone} style:flex-grow={p.size}></i>{/each}</div>
  {#if note}<p>{note}</p>{/if}
</div>

<style>
  .split { padding: 11px var(--pad) 13px; }
  .head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 24px; }
  h2 { margin: 0; font-size: 19px; font-weight: 700; }
  ul { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 0; padding: 0; list-style: none; }
  li { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
  li i { width: 15px; height: 15px; border: 2px solid var(--street-ink); border-radius: 3px; }
  .bar { display: flex; height: 26px; margin-top: 8px; border: 2.5px solid var(--street-ink); border-radius: 4px; overflow: hidden; }
  .bar i { flex: 1 1 0; }
  .bar i + i { border-left: 2.5px solid var(--street-ink); }
  .water { background: var(--street-water); }
  .hose { background: var(--street-hose); }
  .height { background: var(--street-walk); }
  .fittings { background: var(--street-road); }
  .spill { background: var(--street-warn); }
  p { margin: 8px 0 0; }
  @container (max-width: 560px) {
    .split { display: flex; flex-direction: column; }
    .head { display: contents; }
    ul { order: 1; margin-top: 9px; }
    p { order: 2; }
  }
</style>

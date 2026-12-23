<script lang="ts">
  import { PICTURE, type LayPicture } from "$lib/lay-picture.ts";

  // Decoration beside a lay's name (UX.md §6): the name says it all to a screen reader.
  let { picture }: { picture: LayPicture } = $props();
  const { width, height } = PICTURE;
</script>

<svg viewBox="0 0 {width} {height}" aria-hidden="true">
  <rect class="road" y={picture.ground} {width} height={height - picture.ground} />
  {#each picture.shapes as s, i (i)}
    {#if s.kind === "truck"}
      <path class="truck" d="M{s.x} {s.y + s.h}V{s.y + 5}q0 -5 5 -5H{s.x + s.w}V{s.y + s.h}Z" />
      <circle class="wheel" cx={s.x + 9} cy={s.y + s.h} r="4.5" /><circle class="wheel" cx={s.x + s.w - 8} cy={s.y + s.h} r="4.5" />
    {:else if s.kind === "building"}
      <rect class="wall" x={s.x} y={s.y} width={s.w} height={s.h} />
    {:else if s.kind === "hydrant"}
      <path class="truck" d="M{s.x} {s.y + s.h}V{s.y + 7}a7 7 0 0 1 {s.w} 0V{s.y + s.h}Z" />
    {:else if s.kind === "pool"}
      <rect class="pool" x={s.x} y={s.y + 5} width={s.w} height={s.h - 5} /><path class="edge" d="M{s.x} {s.y}v{s.h}h{s.w}v{-s.h}" />
    {:else}
      <path class="edge ladder" d="M{s.x} {s.y}L{s.x + s.w} {s.y - s.h}" />
    {/if}
  {/each}
  {#each picture.hoses as h, i (i)}
    <path class="outline" d={h.d} stroke-width={h.width + 3} /><path class={h.water ? "supply" : "hose"} d={h.d} stroke-width={h.width} />
  {/each}
  {#each picture.streams as d, i (i)}<path class="stream" {d} />{/each}
  {#each picture.joints as j, i (i)}<circle class="joint" cx={j.x} cy={j.y} r="5.5" />{/each}
</svg>

<style>
  svg { display: block; width: 100%; border: 2.5px solid var(--street-ink); border-radius: 4px; background: var(--street-sky); }
  path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .road { fill: var(--street-road); }
  .outline { stroke: var(--street-ink); }
  .hose { stroke: var(--street-hose); }
  .supply { stroke: var(--street-water); }
  .stream { stroke: var(--street-water); stroke-width: 3; }
  .joint { fill: var(--street-sign); stroke: var(--street-ink); stroke-width: 2.5; }
  .truck { fill: var(--street-hose); stroke: var(--street-ink); stroke-width: 2.5; }
  .wheel { fill: var(--street-sign); stroke: var(--street-ink); stroke-width: 2.5; }
  .wall { fill: var(--street-walk); stroke: var(--street-ink); stroke-width: 2.5; }
  .pool { fill: var(--street-water); }
  .edge { stroke: var(--street-ink); stroke-width: 2.5; }
  .ladder { stroke-width: 5; }
</style>

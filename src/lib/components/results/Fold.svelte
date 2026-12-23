<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "../drawer/Icon.svelte";

  // A row that opens what is under it.
  let { title, main = false, children }: { title: string; main?: boolean; children: Snippet } = $props();
</script>

<details class:main>
  <summary><span>{title}</span><Icon name="down" /></summary>
  <div class="inside">{@render children()}</div>
</details>

<style>
  details { border-top: 2px solid color-mix(in srgb, var(--street-ink) 22%, var(--street-sign)); }
  summary { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 48px; font-weight: 600; list-style: none; cursor: pointer; }
  summary::-webkit-details-marker { display: none; }
  summary:focus-visible { outline: 3px solid var(--street-water); outline-offset: -3px; }
  details[open] > summary :global(svg) { transform: rotate(180deg); }
  .inside { padding-bottom: 14px; }
  .main { border-top: 2.5px solid var(--street-ink); padding: 0 var(--pad); }
  .main > summary { min-height: 54px; font-size: 19px; font-weight: 700; }
</style>

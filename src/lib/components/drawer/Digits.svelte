<script lang="ts">
  // A number whose digits keep fixed-width cells (UX.md §5, "Lettering"):
  // National Park's figures have different widths and no tabular set.
  let { text }: { text: string } = $props();
</script>

<span class="digits"><span aria-hidden="true">{#each text as c, i (i)}{#if /[\d−]/.test(c)}<i>{c}</i>{:else}{c}{/if}{/each}</span><span class="st-hidden">{text}</span></span>

<style>
  .digits { position: relative; white-space: nowrap; }
  i { display: inline-block; width: 0.61em; text-align: center; font-style: normal; }
</style>

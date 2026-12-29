<script lang="ts" module>
  const PATHS = {
    minus: "M5 12h14",
    plus: "M12 5v14M5 12h14",
    down: "m6 9 6 6 6-6",
    up: "m6 15 6-6 6 6",
    right: "m9 6 6 6-6 6",
    left: "m15 6-6 6 6 6",
    undo: "M8 5 3 10l5 5M3.5 10H15a5.5 5.5 0 0 1 0 11h-4",
    redo: "m16 5 5 5-5 5M20.5 10H9a5.5 5.5 0 0 0 0 11h4",
    menu: "M4 6h16M4 12h16M4 18h16",
    close: "M6 6l12 12M18 6 6 18",
    check: "m5 12.5 4.5 4.5L19 7.5",
    more: "M5 12h.01M12 12h.01M19 12h.01",
  } as const;
  export type IconName = keyof typeof PATHS | "warn";
</script>

<script lang="ts">
  let { name, size = 22 }: { name: IconName; size?: number } = $props();
</script>

{#if name === "warn"}
  <!-- The warning triangle (UX.md §5): always beside its one line of text. -->
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path class="tri" d="M12 2.5 23 21.5H1Z" /><path class="bang" d="M12 9v6" /><circle class="dot" cx="12" cy="18.4" r="1.5" />
  </svg>
{:else}
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={name === "more" ? 5 : 2.8} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
{/if}

<style>
  svg { flex: none; display: block; }
  .tri { fill: var(--street-warn); stroke: var(--street-on-warn); stroke-width: 1.6; stroke-linejoin: round; }
  .bang { fill: none; stroke: var(--street-on-warn); stroke-width: 2.4; stroke-linecap: round; }
  .dot { fill: var(--street-on-warn); }
</style>

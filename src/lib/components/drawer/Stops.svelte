<script lang="ts" generics="T">
  // A setting with a few values, as stops on a line (UX.md §5): the ring's
  // positions stand in the order it turns.
  let { label, options, onpick, width, id }: {
    label: string;
    options: { value: T; text: string; on: boolean; name?: string; disabled?: boolean }[];
    onpick: (value: T) => void;
    /** Room for the widest labels, px. */
    width?: number;
    id?: string;
  } = $props();

  let group: HTMLDivElement | undefined = $state();
  const current = $derived(options.findIndex((o) => o.on));
  function key(e: KeyboardEvent, i: number) {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = i + d;
    if (!options[next] || options[next].disabled) return;
    onpick(options[next].value);
    (group?.children[next] as HTMLElement | undefined)?.focus();
  }
</script>

<div class="stops" role="radiogroup" aria-label={label} {id} tabindex="-1" bind:this={group} style:--n={options.length} style:width={width ? `${width}px` : undefined}>
  {#each options as o, i (o.text)}
    <button type="button" role="radio" aria-checked={o.on} aria-label={o.name} class:on={o.on} disabled={o.disabled} tabindex={i === Math.max(0, current) ? 0 : -1} onkeydown={(e) => key(e, i)} onclick={() => !o.on && onpick(o.value)}>{o.text}</button>
  {/each}
</div>

<style>
  .stops { position: relative; display: flex; flex: 0 1 auto; height: 50px; outline-offset: 2px; }
  .stops::before { content: ""; position: absolute; left: calc(50% / var(--n)); right: calc(50% / var(--n)); top: 12px; height: 6px; background: var(--street-hose); }
  button { position: relative; flex: 1 1 0; min-width: 44px; display: flex; align-items: flex-end; justify-content: center; padding: 0; border: 0; background: none; font-size: 16px; font-weight: 500; line-height: 1.15; white-space: nowrap; }
  button::before { content: ""; position: absolute; left: 50%; top: 2px; box-sizing: border-box; width: 26px; height: 26px; margin-left: -13px; border: 4px solid var(--street-ink); border-radius: 50%; background: var(--street-sign); }
  .on { font-weight: 700; }
  .on::before { background: var(--street-ink); }
  button:disabled { opacity: 1; color: color-mix(in srgb, var(--street-ink) 45%, var(--street-sign)); }
  button:disabled::before { border-color: color-mix(in srgb, var(--street-ink) 35%, var(--street-sign)); }
</style>

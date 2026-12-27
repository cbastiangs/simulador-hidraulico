<script lang="ts">
  import { tick, untrack, type Snippet } from "svelte";

  // The drawer's frame (UX.md §6), shared by `Tendida` and `Panel de bomba`:
  // it scrolls by itself with a thin bar, and opening a part brings that part
  // into view. The drawing stays where it is, or on a short window goes up
  // with the list (`over`).
  let { portrait = false, landscape = false, label, openKey, top, over, after, children }: {
    portrait?: boolean;
    landscape?: boolean;
    label: string;
    /** Names what is open; null when nothing is. */
    openKey: string | null;
    /** Undo, redo and ☰, where the drawer reaches the top of the window. */
    top?: Snippet;
    /** A drawing that goes up with the list, on a window too short for both. */
    over?: Snippet;
    /** Under or over the list, outside its scroll. */
    after?: Snippet;
    children: Snippet;
  } = $props();

  let scroller: HTMLDivElement | undefined = $state();
  let content: HTMLDivElement | undefined = $state();
  let bar = $state({ top: 0, size: 0 });
  function measure() {
    if (!scroller) return;
    const { scrollTop, scrollHeight, clientHeight } = scroller;
    bar = scrollHeight > clientHeight + 4 ? { top: (scrollTop / scrollHeight) * clientHeight, size: (clientHeight / scrollHeight) * clientHeight } : { top: 0, size: 0 };
  }
  $effect(() => {
    if (!content || !scroller) return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(content);
    watcher.observe(scroller);
    return () => watcher.disconnect();
  });
  $effect(() => {
    // Also when a drawing joins the list above what is open.
    void [openKey, over];
    untrack(async () => {
      if (openKey === null) return;
      await tick();
      const part = scroller?.querySelector<HTMLElement>("[data-open]");
      if (!part || !scroller) return;
      const box = scroller.getBoundingClientRect();
      // A guide under way stays at the top of a phone's list.
      const ceiling = box.top + (scroller.querySelector<HTMLElement>("[data-pinned]")?.offsetHeight ?? 0);
      const { top, bottom } = part.getBoundingClientRect();
      const move = top < ceiling || bottom - top > box.bottom - ceiling ? top - ceiling - 6 : bottom > box.bottom ? bottom - box.bottom + 6 : 0;
      if (move) scroller.scrollBy({ top: move, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  });
</script>

<aside class="drawer st" class:portrait class:landscape aria-label={label}>
  {#if top}<div class="top">{@render top()}</div>{/if}
  <div class="scroll" bind:this={scroller} onscroll={measure}>
    <div bind:this={content}>{@render over?.()}{@render children()}</div>
  </div>
  {#if bar.size}<div class="bar" aria-hidden="true" style:height={`${bar.size}px`} style:transform={`translateY(${bar.top}px)`}></div>{/if}
  {@render after?.()}
</aside>

<style>
  .drawer { --rail: 66px; --rail-mid: 36px; --drawer-right: 20px; position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; }
  .drawer.portrait { --rail: 52px; --rail-mid: 26px; --drawer-right: 14px; }
  .drawer.landscape { --rail: 56px; --rail-mid: 28px; --drawer-right: 16px; }
  @media (max-width: 639.98px) { .drawer.landscape { --rail: 46px; --rail-mid: 22px; --drawer-right: 10px; } .drawer.landscape :global(.row .body) { flex-wrap: wrap; row-gap: 0; } .drawer.landscape :global(.row.side .body) { flex-wrap: nowrap; } .drawer.landscape :global(.row.side .st-pill) { padding-inline: 9px; } }
  .top { flex: none; padding: 14px 12px 8px 20px; }
  .landscape .top { padding: 4px 8px 2px 16px; }
  .scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }
  .scroll::-webkit-scrollbar { display: none; }
  .bar { position: absolute; right: 3px; width: 4px; border-radius: 2px; background: color-mix(in srgb, var(--street-ink) 45%, var(--street-sign)); pointer-events: none; }
  .drawer:has(.top) .bar { top: 68px; }
  .landscape:has(.top) .bar { top: 52px; }
  .portrait .bar { top: 0; }

  /* Shared by the parts' rows. */
  .drawer :global(.row .name) { font-size: 21px; font-weight: 700; }
  .drawer :global(.row button.name) { min-height: 44px; padding: 0; border: 0; background: none; text-align: left; }
  .drawer :global(.row .name small) { display: block; font-size: 14px; font-weight: 500; }
  .drawer :global(.label) { font-weight: 500; line-height: 1.08; min-width: 0; }
  .drawer :global(.label small) { display: block; margin-top: 2px; font-size: 14px; line-height: 1.15; white-space: normal; }
  .drawer :global(.loss) { flex: none; font-size: 21px; font-weight: 700; white-space: nowrap; }
  .drawer :global(.note) { font-size: 14px; font-weight: 500; line-height: 1.2; }
  .drawer :global(.why) { font-weight: 500; line-height: 1.2; padding: 5px 0; }
  .drawer :global(.wide) { width: 100%; min-width: 0; padding: 4px 0 8px; }
  /* Tools kept from the older style sit in the drawer as they are. */
  .drawer :global(.older) { font-family: var(--font-ui); font-size: 14px; font-weight: 400; }
  .drawer :global(.popup) { position: absolute; z-index: 5; left: 12px; right: 12px; bottom: 82px; max-height: calc(100% - 94px); overflow-y: auto; padding: 6px 14px 12px; border: 3px solid var(--street-ink); border-radius: 6px; background: var(--street-sign); }
  .portrait :global(.popup), .landscape :global(.popup) { left: 0; right: 0; bottom: 0; max-height: 100%; border-width: 3px 0 0; border-radius: 0; padding-bottom: max(14px, env(safe-area-inset-bottom)); }
  .drawer :global(.popup header) { display: flex; align-items: center; justify-content: space-between; min-height: 46px; }
  .drawer :global(.popup h2) { margin: 0; font-size: 26px; font-weight: 700; }
</style>

<script module lang="ts">
  import { readText, writeText } from "../../state/storage.ts";

  /** Whether this browser has seen (or skipped) the welcome tour; unreadable storage counts as not seen. */
  export function tourSeen() {
    try {
      return readText("tourSeen") === "1";
    } catch {
      return false;
    }
  }
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { u } from "$lib/display-units.svelte.ts";
  import { TOUR, type TourHands, type TourStep, type TourView } from "$lib/tour-steps.ts";
  import Icon from "./drawer/Icon.svelte";

  // The welcome tour (UX.md §8.4): a card that stays at the bottom and a ring
  // around what it speaks of. The page is neither dimmed nor locked, so the
  // numbers are seen changing. A step goes on by itself once it is done;
  // `Siguiente` does it for who cannot, or does not want to.
  let { now, hands, invite, covered, tall = $bindable(0), onDeselect, onEnd }: {
    now: TourView;
    hands: TourHands;
    /** Asks first; someone who called the tour from `Ayuda` has already said yes. */
    invite: boolean;
    /** Another screen or the keyboard is over the street: the tour waits. */
    covered: boolean;
    /** The card's height, px, for the list to end above it. */
    tall?: number;
    /** Closes the open part, so the whole list is in sight. */
    onDeselect: () => void;
    onEnd: () => void;
  } = $props();

  let steps = $state.raw<readonly TourStep[]>([]);
  let at = $state(-1);
  const step = $derived<TourStep | undefined>(steps[at]);
  const first = untrack(() => now);
  let since = $state.raw(first);
  let before = $state.raw(first);

  function begin() {
    steps = TOUR.filter((s) => s.applies?.(now) ?? true);
    go(0);
  }
  function go(next: number) {
    before = since;
    since = now;
    while (steps[next]?.idle?.(now)) next += 1;
    if (next >= steps.length) return end();
    at = next;
    onDeselect();
  }
  function next() {
    if (!step) return begin();
    if (step?.act && !step.done?.(now, since) && step.act(now, hands)) return;
    go(at + 1);
  }
  if (!untrack(() => invite)) begin();
  function end() {
    try {
      writeText("tourSeen", "1");
    } catch {}
    onEnd();
  }

  /** A hand on the page: what a step asks for is done once the hand lets go, and the street has heard it too. */
  let held = $state(false);
  $effect(() => {
    if (held || !step?.done?.(now, since)) return;
    const timer = setTimeout(() => go(at + 1));
    return () => clearTimeout(timer);
  });
  /** Someone who started on their own does not need to be asked. */
  $effect(() => {
    if (at < 0 && !held && (now.hoses.map((h) => h.id).join() !== first.hoses.map((h) => h.id).join() || now.nozzleHeightM !== first.nozzleHeightM || now.pumpPsi !== first.pumpPsi)) untrack(end);
  });

  // A row of the list may be out of sight. The street is never scrolled.
  const target = $derived(step && !covered ? step.title(now) : null);
  $effect(() => {
    if (target === null) return;
    const frame = requestAnimationFrame(() => {
      const el = untrack(() => step?.at(now)[0]);
      if (el?.closest("aside")) el.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  });

  // What is ringed moves with the street and the list and is drawn anew, so it is looked up on every frame.
  type Box = { left: number; top: number; right: number; bottom: number };
  const GAP = 5;
  let rings = $state.raw<readonly Box[]>([]);
  function ringOf(el: Element | null | undefined): Box[] {
    if (!el) return [];
    const box = el.getBoundingClientRect();
    // A row scrolled out of the list has no ring over what is above it.
    const list = el.closest(".scroll")?.getBoundingClientRect();
    if (list && (box.top < list.top - 2 || box.bottom > list.bottom + 2)) return [];
    return [{ left: Math.max(3, box.left - GAP), top: Math.max(3, box.top - GAP), right: Math.min(innerWidth - 3, box.right + GAP), bottom: Math.min(innerHeight - 3, box.bottom + GAP) }];
  }
  $effect(() => {
    if (!step || covered) return void (rings = []);
    let frame = 0;
    const look = () => {
      const found = step.at(now).flatMap(ringOf);
      if (JSON.stringify(found) !== JSON.stringify(rings)) rings = found;
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  });

  function onkeydown(e: KeyboardEvent) {
    // What is open closes first: a dialog, a menu, a part.
    if (e.key === "Escape" && !covered && !now.selection && !document.querySelector("dialog[open], [role=menu], [data-over], .popup")) end();
  }
</script>

<svelte:window onkeydowncapture={onkeydown} onpointerdowncapture={() => (held = true)} onpointerupcapture={() => (held = false)} onpointercancelcapture={() => (held = false)} />

{#each rings as r, i (i)}<div class="ring" style:left={`${r.left}px`} style:top={`${r.top}px`} style:width={`${r.right - r.left}px`} style:height={`${r.bottom - r.top}px`}></div>{/each}
{#if !covered}
  <section class="card st" aria-labelledby="tour-title" bind:offsetHeight={tall}>
    <div aria-live="polite">
      <h2 id="tour-title">{step ? step.title(now) : "¿Primera vez aquí?"}</h2>
      <p>{step ? step.text(now, since, before, u) : "Mueve un pitón, corrige la presión y cambia una manguera. Un minuto."}</p>
    </div>
    {#if step}<button type="button" class="st-icon close" aria-label="Terminar el recorrido" onclick={end}><Icon name="close" size={24} /></button>{/if}
    <footer>
      {#if step}
        <span class="dots" role="img" aria-label={`Paso ${at + 1} de ${steps.length}`}>{#each steps as _, i (i)}<i class:on={i <= at}></i>{/each}</span>
      {:else}<button type="button" class="later" onclick={end}>Ahora no</button>{/if}
      <!-- One button all along, so the keyboard stays on it. -->
      <button type="button" class="st-pill" class:on={!step?.act} onclick={next}>{!step ? "Empezar" : at === steps.length - 1 ? "Listo" : "Siguiente"}</button>
    </footer>
  </section>
{/if}

<style>
  /* Over the page and its lists, under the notices and the dialogs. */
  .ring, .card { position: fixed; z-index: 50; }
  .ring { box-sizing: border-box; border: 5px solid var(--street-water); border-radius: 10px; box-shadow: 0 0 0 3px var(--street-sign), inset 0 0 0 2px var(--street-sign); pointer-events: none; }
  .card { left: 20px; bottom: max(20px, env(safe-area-inset-bottom)); box-sizing: border-box; width: 440px; padding: 12px 14px 10px; border: 3px solid var(--street-sign); border-radius: 6px; background: var(--street-ink); color: var(--street-sign); }
  h2 { margin: 0 44px 3px 0; font-size: 22px; font-weight: 700; line-height: 1.15; }
  p { margin: 0; font-weight: 500; line-height: 1.3; text-wrap: pretty; }
  .close { position: absolute; top: 0; right: 0; }
  footer { display: flex; align-items: center; justify-content: end; gap: 8px; margin-top: 10px; }
  .dots { display: flex; gap: 6px; margin-right: auto; }
  .dots i { width: 11px; height: 11px; border: 2.5px solid var(--street-sign); border-radius: 50%; }
  .dots i.on { background: var(--street-sign); }
  .card .st-pill { min-height: 44px; border-color: var(--street-sign); background: none; }
  .card .st-pill.on { background: var(--street-sign); color: var(--street-ink); }
  .later { min-height: 44px; padding: 0 8px; border: 0; background: none; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
  .card :global(:focus-visible) { outline-color: var(--street-sign); }
  @media (hover: hover) { .card :is(.st-pill:not(.on), .st-icon):hover { background: color-mix(in srgb, var(--street-sign) 18%, var(--street-ink)) !important; } }
  /* A phone: the list ends above it. On its side the list is at the right, and the street stays clear. */
  @media (max-width: 1023.98px) { .card { left: 10px; right: 10px; bottom: max(10px, env(safe-area-inset-bottom)); width: auto; } }
  @media (max-width: 1023.98px) and (orientation: landscape) { .card { left: auto; right: max(8px, env(safe-area-inset-right)); bottom: 8px; width: min(320px, 50vw - 16px); padding: 8px 12px; } h2 { font-size: 19px; } footer { margin-top: 4px; } }
</style>

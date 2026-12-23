<script lang="ts">
  // An outlet's valve on the pump panel: up is open. It moves in steps of
  // 5 %; taking hold of the handle changes nothing until it moves.
  let { opening, label, onset, ongrab }: {
    /** 0 to 1. */
    opening: number;
    label: string;
    onset: (opening: number) => void;
    /** The hand is on it: the list can open this outlet. */
    ongrab: () => void;
  } = $props();

  const KNOB = 28;
  const pct = $derived(Math.round(opening * 100));
  let slot: HTMLDivElement | undefined = $state();
  let grip: { id: number; offset: number } | null = null;

  const set = (v: number) => {
    const next = Math.min(100, Math.max(0, Math.round(v / 5) * 5));
    if (next !== pct) onset(next / 100);
  };
  function follow(y: number) {
    const box = slot!.getBoundingClientRect();
    set(((box.bottom - KNOB / 2 - y) / (box.height - KNOB)) * 100);
  }
  function down(e: PointerEvent) {
    if (e.button !== 0 || grip) return;
    const box = slot!.getBoundingClientRect();
    const middle = box.bottom - KNOB / 2 - (box.height - KNOB) * opening;
    const onKnob = Math.abs(e.clientY - middle) <= KNOB / 2 + 6;
    grip = { id: e.pointerId, offset: onKnob ? e.clientY - middle : 0 };
    slot!.setPointerCapture(e.pointerId);
    ongrab();
    if (!onKnob) follow(e.clientY);
  }
  const move = (e: PointerEvent) => grip?.id === e.pointerId && follow(e.clientY - grip.offset);
  const up = (e: PointerEvent) => grip?.id === e.pointerId && (grip = null);
  function key(e: KeyboardEvent) {
    const to = { ArrowUp: pct + 5, ArrowRight: pct + 5, ArrowDown: pct - 5, ArrowLeft: pct - 5, PageUp: pct + 25, PageDown: pct - 25, Home: 0, End: 100 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    set(to);
  }
</script>

<div class="lever" class:open={pct > 0} bind:this={slot} role="slider" tabindex="0" aria-orientation="vertical" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
  aria-valuetext={pct === 0 ? "cerrada" : pct === 100 ? "abierta" : `abierta al ${pct} %`} style:--at={opening}
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key}><i>{pct}%</i></div>

<style>
  .lever { position: relative; width: 44px; height: var(--lever, 104px); touch-action: none; cursor: grab; user-select: none; -webkit-user-select: none; }
  .lever:active { cursor: grabbing; }
  .lever::before { content: ""; position: absolute; inset: 0 15px; border: 2.5px solid var(--street-ink); border-radius: 8px; background: linear-gradient(to top, var(--street-water) calc(var(--at) * 100%), var(--lever-slot) calc(var(--at) * 100%)); }
  i { position: absolute; left: 0; bottom: calc((100% - 28px) * var(--at)); display: grid; place-items: center; width: 44px; height: 28px; border: 3.5px solid var(--street-ink); border-radius: 14px; background: var(--street-sign); font-size: 13px; font-style: normal; font-weight: 700; letter-spacing: -0.2px; }
  .open i { background: var(--street-ink); color: var(--street-sign); }
</style>

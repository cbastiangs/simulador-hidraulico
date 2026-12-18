<script lang="ts">
  import { untrack } from "svelte";

  // A scale that slides under a fixed pointer (UX.md "Pump control: tape and
  // presets"). Works in the shown unit; the parent converts. Only sideways
  // drags move it (touch-action: pan-y), so scrolling through it changes nothing.
  let {
    label,
    value,
    min,
    max,
    step,
    major,
    px = 8,
    dark = false,
    format = (v: number) => String(v),
    onchange,
  }: {
    label: string;
    /** In the shown unit. */
    value: number;
    min: number;
    max: number;
    step: number;
    /** A labelled tick every `major`. */
    major: number;
    /** Screen pixels per step. */
    px?: number;
    dark?: boolean;
    format?: (v: number) => string;
    onchange: (value: number) => void;
  } = $props();

  const count = $derived(Math.round((max - min) / step));
  const snap = (v: number) => Math.min(max, Math.max(min, min + Math.round((v - min) / step) * step));
  // Ticks and labels sit on round values (3000, 3500 rpm), not on counts from `min`.
  const on = (v: number, each: number) => Math.abs(v / each - Math.round(v / each)) < 1e-6;
  const ticks = $derived.by(() => {
    let d = "";
    for (let i = 0; i <= count; i++) {
      const v = min + i * step;
      d += `M${i * px} 0V${on(v, major) ? 30 : on(v, major / 2) ? 20 : 12}`;
    }
    return d;
  });
  const labels = $derived(Array.from({ length: count + 1 }, (_, i) => min + i * step).filter(v => on(v, major)).map(v => Number(v.toFixed(6))));

  // Where the tape sits, in the shown unit; follows `value` unless the person is moving it.
  let at = $state(untrack(() => value));
  let moving = $state(false);
  $effect(() => { const v = value; if (!moving) at = Math.min(max, Math.max(min, v)); });

  const calm = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  let pointer: number | null = null;
  let lastX = 0, lastT = 0, velocity = 0, raf = 0, frame = 0, sent = NaN;

  // One change per frame at most: every change re-solves the lay.
  function emit() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const v = snap(at);
      if (v !== sent) { sent = v; onchange(v); }
    });
  }
  function shift(dx: number) {
    at = Math.min(max, Math.max(min, at - (dx / px) * step));
    emit();
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    moving = false;
  }
  function down(e: PointerEvent) {
    if (pointer !== null || e.button > 0) return;
    stop();
    pointer = e.pointerId;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    moving = true; sent = snap(at);
    lastX = e.clientX; lastT = e.timeStamp; velocity = 0;
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    const dx = e.clientX - lastX, dt = Math.max(1, e.timeStamp - lastT);
    velocity = 0.6 * (dx / dt) + 0.4 * velocity;
    lastX = e.clientX; lastT = e.timeStamp;
    shift(dx);
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    pointer = null;
    const fling = e.type === "pointerup" && !calm?.matches && Math.abs(velocity) > 0.35 && e.timeStamp - lastT < 60;
    if (!fling) { at = snap(at); emit(); moving = false; return; }
    let then = performance.now();
    const glide = (now: number) => {
      const dt = Math.min(40, now - then); then = now;
      shift(velocity * dt);
      velocity *= Math.exp(-dt / 180);
      if (Math.abs(velocity) > 0.04 && at > min && at < max) raf = requestAnimationFrame(glide);
      else { raf = 0; at = snap(at); emit(); moving = false; }
    };
    raf = requestAnimationFrame(glide);
  }
  function key(e: KeyboardEvent) {
    const d = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 } as Record<string, number>)[e.key];
    let next: number | null = d ? snap(value) + d * step : e.key === "Home" ? min : e.key === "End" ? max : null;
    if (next === null) return;
    e.preventDefault();
    stop();
    onchange(snap(next));
  }
  $effect(() => () => { stop(); if (frame) cancelAnimationFrame(frame); });
</script>

<div
  class="tape"
  class:dark
  role="slider"
  tabindex="0"
  aria-label={label}
  aria-valuemin={min}
  aria-valuemax={max}
  aria-valuenow={snap(value)}
  aria-valuetext={format(snap(value))}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onkeydown={key}
>
  <svg width="1" height="56" aria-hidden="true" style:transform={`translateX(${-((at - min) / step) * px}px)`}>
    <path d={ticks} />
    {#each labels as v (v)}<text x={((v - min) / step) * px} y="47">{format(v)}</text>{/each}
  </svg>
</div>

<style>
  .tape { position: relative; height: 56px; overflow: hidden; border-radius: 8px; background: var(--band); border: 1px solid var(--line); touch-action: pan-y; cursor: grab; user-select: none; -webkit-user-select: none; }
  .tape:active { cursor: grabbing; }
  .tape::after { content: ""; position: absolute; left: 50%; top: 0; width: 4px; margin-left: -2px; height: 34px; background: #ff4f00; border-radius: 0 0 2px 2px; }
  svg { position: absolute; left: 50%; top: 0; overflow: visible; }
  path { stroke: var(--muted); stroke-width: 1.5; fill: none; }
  text { font-size: 13px; font-weight: 600; fill: var(--ink); text-anchor: middle; font-variant-numeric: tabular-nums; }
  .dark { background: var(--panel-well); border-color: var(--panel-line); }
  .dark path { stroke: var(--panel-muted); }
  .dark text { fill: var(--panel-ink); }
</style>

<script lang="ts">
  // A scale to drag: a round thumb on a track with its marks under it. The
  // thumb is 22 px wide, so the track's ends sit 11 px in and the marks follow.
  let { min, max, step, value, marks, ideal = null, label, says, onset }: {
    min: number;
    max: number;
    step: number;
    value: number;
    marks: { at: number; text: string }[];
    /** A tick above the track, named `Ideal`. */
    ideal?: number | null;
    label: string;
    /** The value in words, for a screen reader. */
    says: string;
    onset: (value: number) => void;
  } = $props();
  /** Words at the ends stay inside the track; numbers stand under their tick. */
  const words = $derived(marks.some((m) => m.text.length > 5));
  const place = (v: number) => `${((v - min) / (max - min)) * 100}%`;
</script>

<div class="scale">
  {#if ideal !== null && ideal <= max}<span class="ideal" class:left={ideal > max * 0.8} style:left={place(ideal)}>Ideal</span>{/if}
  <input type="range" {min} {max} {step} {value} style:--at={place(Math.min(max, Math.max(min, value)))} aria-label={label} aria-valuetext={says} oninput={(e) => onset(e.currentTarget.valueAsNumber)} />
  {#each marks as m, i (m.at)}<span class="mark" class:first={words && i === 0} class:last={words && i === marks.length - 1} style:left={place(m.at)}>{m.text}</span>{/each}
</div>

<style>
  .scale { position: relative; flex: 1; height: 62px; margin: 0 11px; }
  input { position: absolute; left: -11px; top: 7px; width: calc(100% + 22px); height: 44px; margin: 0; background: none; appearance: none; -webkit-appearance: none; cursor: pointer; }
  input::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: linear-gradient(to right, var(--street-water) var(--at), color-mix(in srgb, var(--street-ink) 18%, var(--street-sign)) var(--at)); }
  input::-moz-range-track { height: 6px; border-radius: 3px; background: linear-gradient(to right, var(--street-water) var(--at), color-mix(in srgb, var(--street-ink) 18%, var(--street-sign)) var(--at)); }
  input::-webkit-slider-thumb { appearance: none; -webkit-appearance: none; width: 22px; height: 22px; margin-top: -8px; border: 2.5px solid var(--street-sign); border-radius: 50%; background: var(--street-ink); }
  input::-moz-range-thumb { width: 17px; height: 17px; border: 2.5px solid var(--street-sign); border-radius: 50%; background: var(--street-ink); }
  .mark { position: absolute; bottom: 0; transform: translateX(-50%); font-size: 14px; font-weight: 500; line-height: 1; white-space: nowrap; }
  .mark.first { transform: translateX(-11px); }
  .mark.last { transform: translateX(calc(-100% + 11px)); }
  .ideal { position: absolute; top: 0; padding-left: 7px; border-left: 3px solid var(--street-ink); margin-left: -1.5px; height: 12px; font-size: 14px; font-weight: 600; line-height: 12px; }
  .ideal.left { transform: translateX(-100%); padding: 0 7px 0 0; border-left: 0; border-right: 3px solid var(--street-ink); margin-left: 1.5px; }
</style>

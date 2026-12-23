<script lang="ts">
  import Round from "./Round.svelte";
  import Typed from "./Typed.svelte";

  // The stream's angle (UX.md §6, "Angle"): −, a quarter circle with the
  // nozzle at its tilt and a mark at the tested angle, the number, +. Steps
  // go to the next multiple of 5° and always stop at the tested angle.
  let { aimDeg, testDeg, onaim }: { aimDeg: number; testDeg: number | null; onaim: (deg: number) => void } = $props();

  const next = (d: 1 | -1) => {
    const five = d > 0 ? Math.floor(aimDeg / 5) * 5 + 5 : Math.ceil(aimDeg / 5) * 5 - 5;
    const stop = testDeg !== null && (d > 0 ? testDeg > aimDeg && testDeg < five : testDeg < aimDeg && testDeg > five) ? testDeg : five;
    return Math.min(90, Math.max(0, stop));
  };
  const at = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(9 + r * Math.cos(a)).toFixed(2)} ${(47 - r * Math.sin(a)).toFixed(2)}`;
  };
</script>

<div class="aim" role="group" aria-label="Ángulo del chorro">
  <Round icon="minus" label="Bajar el ángulo" hold disabled={aimDeg <= 0} onpress={() => onaim(next(-1))} />
  <svg width="46" height="50" viewBox="5 4 49 50" aria-hidden="true">
    <path class="face" d="M9 47H45A36 36 0 0 0 9 11Z" />
    {#if testDeg !== null}<path class="mark" d={`M${at(testDeg, 33)}L${at(testDeg, 43)}`} />{/if}
    <path class="jet" d={`M${at(aimDeg, 21)}L${at(aimDeg, 33)}`} />
    <path class="barrel" d={`M${at(aimDeg, 0)}L${at(aimDeg, 20)}`} />
    <path class="band" d={`M${at(aimDeg, 9)}L${at(aimDeg, 13)}`} />
  </svg>
  <Typed text={`${aimDeg}°`} value={aimDeg} label="Ángulo del chorro en grados" ontype={(v) => onaim(Math.min(90, Math.max(0, Math.round(v))))} />
  <Round icon="plus" label="Subir el ángulo" hold disabled={aimDeg >= 90} onpress={() => onaim(next(1))} />
</div>

<style>
  .aim { display: flex; align-items: center; gap: 1px; flex: none; }
  .aim :global(button:not(.st-round)), .aim :global(input) { min-width: 44px; width: 44px; }
  svg { flex: none; }
  .face { fill: color-mix(in srgb, var(--street-ink) 8%, var(--street-sign)); stroke: var(--street-ink); stroke-width: 2.5; stroke-linejoin: round; }
  .mark { stroke: var(--street-ink); stroke-width: 3.4; }
  .jet { stroke: var(--street-water); stroke-width: 4; }
  .barrel { stroke: var(--street-ink); stroke-width: 7.5; }
  .band { stroke: var(--street-hose); stroke-width: 9; }
</style>

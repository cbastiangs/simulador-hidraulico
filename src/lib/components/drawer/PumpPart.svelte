<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import type { LineData, Scenario } from "$hydraulics/scenario.ts";
  import type { Intent } from "../../../model/commands/intents.ts";
  import type { LineView } from "../../../model/line.ts";
  import Icon from "./Icon.svelte";
  import JointPart from "./JointPart.svelte";
  import Row from "./Row.svelte";
  import Stops from "./Stops.svelte";

  // The open pump: a scale to drag, the outlet's size, and the way to
  // `Panel de bomba` for the truck, its water and its curve.
  let { scenario, view, tree, up, idealPsi, outletLossPsi, onIntent, onPumpPanel }: {
    scenario: LineData;
    view: LineView;
    tree: Scenario;
    up: number;
    idealPsi: number | null;
    outletLossPsi: number | null;
    onIntent: (intent: Intent) => void;
    onPumpPanel: () => void;
  } = $props();

  const pump = $derived(tree.source.pump);
  const rpm = $derived(pump?.mode === "rpm");
  const bar = $derived(!rpm && u.pressure === "bar");
  const scale = $derived(
    rpm
      ? { min: pump!.curve.minRpm, max: pump!.curve.maxRpm, step: 50, marks: [3000, 4000, 5000].filter((v) => v <= pump!.curve.maxRpm), unit: "rpm" }
      : bar
        ? { min: 0, max: 27.5, step: 0.1, marks: [0, 5, 10, 15, 20, 25], unit: "bar" }
        : { min: 0, max: 400, step: 1, marks: [0, 100, 200, 300, 400], unit: "psi" },
  );
  const value = $derived(rpm ? pump!.speedRpm : u.to(tree.source.pressurePsi, "psi"));
  const place = (v: number) => `${((v - scale.min) / (scale.max - scale.min)) * 100}%`;
  const ideal = $derived(rpm || idealPsi === null ? null : u.to(idealPsi, "psi"));
  const set = (v: number) => onIntent(rpm ? { kind: "set-pump-speed", speedRpm: v } : { kind: "set-source-pressure", pressurePsi: u.from(v, "psi") });

  const outlet = $derived(scenario.source.outletSizeIn);
  const setOutlet = (outletSizeIn: number | undefined) => onIntent({ kind: "set-outlet-size", line: view.path, outletSizeIn });
  const sizes = $derived([
    ...(tree.discharges ? [] : [{ value: undefined as number | undefined, text: "Auto", on: outlet === undefined, name: "Igual a la manguera" }]),
    ...[1.5, 2.5, 3].map((d) => ({ value: d as number | undefined, text: `${String(d).replace(".5", "½")}″`, on: outlet === d })),
  ]);
</script>

<Row {up} height={66}>
  <div class="scale">
    {#if ideal !== null && ideal <= scale.max}<span class="ideal" class:left={ideal > scale.max * 0.8} style:left={place(ideal)}>Ideal</span>{/if}
    <input type="range" min={scale.min} max={scale.max} step={scale.step} {value} style:--at={place(Math.min(scale.max, value))} aria-label={rpm ? "Giro de la bomba" : "Presión de la bomba"} aria-valuetext={`${bar ? value.toFixed(1) : Math.round(value)} ${scale.unit}`} oninput={(e) => set(e.currentTarget.valueAsNumber)} />
    {#each scale.marks as m (m)}<span class="mark" style:left={place(m)}>{m}</span>{/each}
  </div>
</Row>
{#if scenario.sections.length}
  <Row {up} height={58}>
    <span class="label">Boca<small>de salida</small></span>
    <Stops label="Boca de salida" width={sizes.length * 45} options={sizes} onpick={setOutlet} />
  </Row>
  <JointPart {scenario} {view} {tree} joint={0} {up} lossPsi={outletLossPsi} ends {onIntent} />
{/if}
<Row {up} height={48}><button type="button" class="st-link" onclick={onPumpPanel}>Camión, agua y curva <Icon name="right" size={18} /></button></Row>

<style>
  /* The thumb is 22 px wide, so the track's ends sit 11 px in and the marks follow them. */
  .scale { position: relative; flex: 1; height: 62px; margin: 0 11px; }
  input { position: absolute; left: -11px; top: 7px; width: calc(100% + 22px); height: 44px; margin: 0; background: none; appearance: none; -webkit-appearance: none; cursor: pointer; }
  input::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: linear-gradient(to right, var(--street-water) var(--at), color-mix(in srgb, var(--street-ink) 18%, var(--street-sign)) var(--at)); }
  input::-moz-range-track { height: 6px; border-radius: 3px; background: linear-gradient(to right, var(--street-water) var(--at), color-mix(in srgb, var(--street-ink) 18%, var(--street-sign)) var(--at)); }
  input::-webkit-slider-thumb { appearance: none; -webkit-appearance: none; width: 22px; height: 22px; margin-top: -8px; border: 2.5px solid var(--street-sign); border-radius: 50%; background: var(--street-ink); }
  input::-moz-range-thumb { width: 17px; height: 17px; border: 2.5px solid var(--street-sign); border-radius: 50%; background: var(--street-ink); }
  .mark { position: absolute; bottom: 0; transform: translateX(-50%); font-size: 14px; font-weight: 500; line-height: 1; }
  .ideal { position: absolute; top: 0; padding-left: 7px; border-left: 3px solid var(--street-ink); margin-left: -1.5px; height: 12px; font-size: 14px; font-weight: 600; line-height: 12px; }
  .ideal.left { transform: translateX(-100%); padding: 0 7px 0 0; border-left: 0; border-right: 3px solid var(--street-ink); margin-left: 1.5px; }
</style>

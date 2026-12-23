<script lang="ts">
  import type { LineData, Scenario } from "$hydraulics/scenario.ts";
  import type { Intent } from "../../../model/commands/intents.ts";
  import type { LineView } from "../../../model/line.ts";
  import Icon from "./Icon.svelte";
  import JointPart from "./JointPart.svelte";
  import PumpScale from "./PumpScale.svelte";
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

  const outlet = $derived(scenario.source.outletSizeIn);
  const setOutlet = (outletSizeIn: number | undefined) => onIntent({ kind: "set-outlet-size", line: view.path, outletSizeIn });
  const sizes = $derived([
    ...(tree.discharges ? [] : [{ value: undefined as number | undefined, text: "Auto", on: outlet === undefined, name: "Igual a la manguera" }]),
    ...[1.5, 2.5, 3].map((d) => ({ value: d as number | undefined, text: `${String(d).replace(".5", "½")}″`, on: outlet === d })),
  ]);
</script>

<Row {up} height={66}><PumpScale {tree} {idealPsi} {onIntent} /></Row>
{#if scenario.sections.length}
  <Row {up} height={58}>
    <span class="label">Boca<small>de salida</small></span>
    <Stops label="Boca de salida" width={sizes.length * 45} options={sizes} onpick={setOutlet} />
  </Row>
  <JointPart {scenario} {view} {tree} joint={0} {up} lossPsi={outletLossPsi} ends {onIntent} />
{/if}
<Row {up} height={48}><button type="button" class="st-link" onclick={onPumpPanel}>Camión, agua y curva <Icon name="right" size={18} /></button></Row>

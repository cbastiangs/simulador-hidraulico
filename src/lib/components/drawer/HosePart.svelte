<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { hoseSizeName, sizeLabel } from "$lib/names.ts";
  import { lengthText } from "$lib/format/place.ts";
  import { actionReasonText } from "$lib/format/actions.ts";
  import { removalFor } from "$lib/format/pieces.ts";
  import { HOSE_SIZES } from "$hydraulics/references.ts";
  import type { LineData, Scenario } from "$hydraulics/scenario.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import { actionsFor } from "../../../model/commands/actions.ts";
  import type { Intent } from "../../../model/commands/intents.ts";
  import { runsOf, type LineView } from "../../../model/line.ts";
  import DiameterComparison from "../DiameterComparison.svelte";
  import HoseCalibrator from "../HoseCalibrator.svelte";
  import Icon from "./Icon.svelte";
  import Row from "./Row.svelte";
  import Stepper from "./Stepper.svelte";
  import Stops from "./Stops.svelte";

  let { scenario, view, tree, index, up, result, diameterReferenceGpm, diameterSmall = null, onIntent }: {
    scenario: LineData;
    view: LineView;
    tree: Scenario;
    index: number;
    up: number;
    result: SeriesResult;
    diameterReferenceGpm?: number;
    diameterSmall?: SeriesResult | null;
    onIntent: (intent: Intent) => void;
  } = $props();

  const COMMON = ["1-1/2", "1-3/4", "2-1/2"];
  const s = $derived(scenario.sections[index]);
  const at = $derived({ line: view.path, sectionId: s.id! });
  const common = $derived(COMMON.includes(s.hoseSizeId ?? "") || (s.hoseSizeId === null && [1.5, 1.75, 2.5].includes(s.diameterIn)));
  const isSize = (id: string) => s.hoseSizeId === id || (s.hoseSizeId === null && HOSE_SIZES.find((h) => h.id === id)?.nominalDiameterIn === s.diameterIn && COMMON.includes(id));
  let others = $state(false);
  let calibrating = $state(false);

  const rise = $derived(s.endElevationM - (index === 0 ? 0 : scenario.sections[index - 1].endElevationM));
  const slack = $derived(s.lengthM - Math.hypot(runsOf(scenario.sections)[index], rise));
  const setHose = (hoseSizeId: string) => onIntent({ kind: "set-section-hose", ...at, hoseSizeId });
  const setLength = (lengthM: number) => onIntent({ kind: "set-section-length", ...at, lengthM });
  function stepLength(d: 1 | -1) {
    const shown = u.to(s.lengthM, "m");
    setLength(u.from(d > 0 ? Math.floor(shown + 0.001) + 1 : Math.ceil(shown - 0.001) - 1, "m"));
  }

  const target = $derived({ kind: "section" as const, id: s.id! });
  const split = $derived.by(() => {
    const action = actionsFor(target, "panel").find((a) => a.id === "hose.split");
    const reason = action?.blocked?.({ scenario, tree, view, target, requiredPsi: null }) ?? null;
    return reason === null ? null : actionReasonText(reason, u);
  });
  const removal = $derived(removalFor(target, view, tree));
  const remove = () => removal.spot && onIntent({ kind: "place", piece: "eraser", spot: removal.spot, line: view.path });
</script>

<Row {up} edge height={58} tour="hose-size">
  <span class="label">Diámetro</span>
  <Stops id="section-hose-size" label="Diámetro de la manguera" width={177}
    options={[...COMMON.map((id) => ({ value: id, text: hoseSizeName(HOSE_SIZES.find((h) => h.id === id)!), on: isSize(id) })), { value: "", text: common ? "Otro" : sizeLabel(s.diameterIn), on: !common, name: "Otro diámetro" }]}
    onpick={(id) => (id ? ((others = false), setHose(id)) : (others = !others))} />
</Row>
{#if others || !common}
  <Row {up} edge height={58}>
    <Stops label="Otros diámetros" width={262}
      options={HOSE_SIZES.filter((h) => !COMMON.includes(h.id)).map((h) => ({ value: h.id, text: hoseSizeName(h), on: s.hoseSizeId === h.id }))} onpick={setHose} />
  </Row>
{/if}
{#if diameterReferenceGpm !== undefined}
  <Row {up} edge><div class="wide older"><DiameterComparison {scenario} {result} small={diameterSmall} referenceGpm={diameterReferenceGpm} /></div></Row>
{/if}
<Row {up} edge height={50}>
  <span class="label">Largo<small>{slack >= 0.5 ? `sobran ${lengthText(slack, u)}` : "tensa"}</small></span>
  <Stepper label="Largo de la manguera" text={lengthText(s.lengthM, u)} value={Number(u.l(s.lengthM, 1))} onstep={stepLength} ontype={(v) => setLength(u.from(v, "m"))} />
</Row>
<Row {up} edge height={58}>
  <span class="label">Al moverla</span>
  <Stops label="Al mover la manguera" width={170} options={[{ value: false, text: "Largo fijo", on: !s.lengthFree }, { value: true, text: "Se ajusta", on: !!s.lengthFree }]} onpick={() => onIntent({ kind: "toggle-length-lock", ...at })} />
</Row>
<Row {up} edge height={46}>
  <span class="label">Fricción C</span>
  <button type="button" class="st-link" aria-expanded={calibrating} onclick={() => (calibrating = !calibrating)}>{s.frictionCoefficient}, {s.hoseSizeId ? "publicado" : "a mano"} <Icon name={calibrating ? "up" : "down"} size={18} /></button>
</Row>
{#if calibrating}
  <Row {up} edge><div class="wide">{#key [s.id, u.pressure, u.flow, u.length].join()}<HoseCalibrator section={s} riseM={rise} methodId={scenario.methodId} onApplyC={(c) => onIntent({ kind: "set-section-c", ...at, frictionCoefficient: c })} onResetHose={setHose} />{/key}</div></Row>
{/if}
<Row {up} edge height={54}>
  <button type="button" class="st-pill" disabled={split !== null} title={split ?? undefined} onclick={() => onIntent({ kind: "action", id: "hose.split", target, line: view.path, requiredPsi: null })}>Dividir en dos</button>
  <button type="button" class="st-pill" disabled={removal.blocked !== null} title={removal.blocked ?? removal.label} onclick={remove}>Quitar</button>
</Row>
{#if split || removal.blocked}<Row {up} edge height={30}><small class="note">{split ?? removal.blocked}</small></Row>{/if}

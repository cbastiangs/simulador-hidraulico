<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { labelOfSpec } from "$lib/format/nozzles.ts";
  import { NOZZLE_SPECS } from "$hydraulics/catalog.ts";
  import { ringChangeText, type NozzlePoint } from "$lib/readings.ts";
  import { reachTableFor, streamReach } from "$hydraulics/reach.ts";
  import { couplingOf, resolvedNozzle, type LineData, type Scenario } from "$hydraulics/scenario.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { Intent } from "../../../model/commands/intents.ts";
  import type { LineView } from "../../../model/line.ts";
  import AngleControl from "./AngleControl.svelte";
  import Icon from "./Icon.svelte";
  import JointPart from "./JointPart.svelte";
  import NozzleBasis from "./NozzleBasis.svelte";
  import PlaceRows from "./PlaceRows.svelte";
  import Row from "./Row.svelte";
  import Stepper from "./Stepper.svelte";
  import Stops from "./Stops.svelte";

  let { scenario, view, tree, floorM, result, flowGpm, nozzlePsi, inletLossPsi, onIntent }: {
    scenario: LineData;
    view: LineView;
    tree: Scenario;
    floorM: number;
    result: SeriesResult;
    flowGpm: number;
    nozzlePsi: number | null;
    inletLossPsi: number | null;
    onIntent: (intent: Intent) => void;
  } = $props();

  const line = $derived(view.path);
  const last = $derived(scenario.sections.length - 1);
  const n = $derived(resolvedNozzle(scenario.sections, scenario.nozzle));
  const openEnd = $derived(n.design === "open-end");
  const water = $derived(result.state === "flowing");
  const testDeg = $derived(reachTableFor(scenario.nozzle)?.testAngleDeg ?? null);
  const coupling = $derived(couplingOf(scenario.sections[last]));
  let basis = $state(false);
  let rating = $state(false);

  type Spec = (typeof NOZZLE_SPECS)[number];
  // The catalog's names carry the maker's own pressure; the row under the model says the solved one.
  const nameOf = (s: Spec) => (s.design === "open-end" ? "Sin pitón (punta abierta)" : labelOfSpec(s.id) ?? s.id).replace(" · ", ", ");
  const groups = $derived([
    { label: "Con acople directo", specs: NOZZLE_SPECS.filter((s) => s.manufacturerSource && s.inletIn === coupling) },
    { label: "Piden reducción o ampliación", specs: NOZZLE_SPECS.filter((s) => s.manufacturerSource && s.inletIn !== coupling) },
    { label: "Genéricos: combinados", specs: NOZZLE_SPECS.filter((s) => !s.manufacturerSource && s.design === "fog" && s.kind !== "automatic") },
    { label: "Genéricos: automáticos", specs: NOZZLE_SPECS.filter((s) => !s.manufacturerSource && s.kind === "automatic") },
    { label: "Genéricos: chorro sólido", specs: NOZZLE_SPECS.filter((s) => !s.manufacturerSource && s.design === "smooth-bore") },
    { label: "Sin pitón", specs: NOZZLE_SPECS.filter((s) => s.design === "open-end") },
  ].filter((g) => g.specs.length));
  const current = $derived(openEnd ? NOZZLE_SPECS.find((s) => s.design === "open-end")! : NOZZLE_SPECS.find((s) => s.id === n.specId));
  const shortName = $derived(!current ? "Pitón a medida" : openEnd ? "Sin pitón" : nameOf(current).split(/,| @/)[0]);

  const PATTERNS = [{ value: 0, text: "Directo" }, { value: 0.5, text: "Medio" }, { value: 1, text: "Neblina" }];
  const patternAt = $derived(Math.round(n.pattern * 2) / 2);

  const automatic = $derived(n.kind === "automatic" ? { min: n.minFlowGpm ?? 0, max: n.maxFlowGpm ?? n.ratedFlowGpm } : null);
  const starved = $derived(!!automatic && water && (nozzlePsi ?? 0) >= n.ratedPressurePsi * 0.95 && flowGpm < automatic.max * 0.6);
  const regulating = $derived.by(() => {
    if (!automatic) return "";
    if (starved) return `Mantiene ${u.p(nozzlePsi, 0)} ${u.pressure}, pero da solo ${u.q(flowGpm, 0)} de ${u.q(automatic.max, 0)} ${u.flow}`;
    if (water && flowGpm < automatic.min - 0.05) return `Bajo su mínimo de ${u.q(automatic.min, 0)} ${u.flow}`;
    if (water && flowGpm > automatic.max + 0.05) return `Sobre su máximo de ${u.q(automatic.max, 0)} ${u.flow}`;
    return `Regula solo, de ${u.q(automatic.min, 0)} a ${u.q(automatic.max, 0)} ${u.flow}`;
  });

  // The ring's last turn, explained until anything else changes: the pump stays where it was,
  // so more flow costs pressure at the nozzle, and the hose decides which one the reach follows.
  const point = $derived<NozzlePoint | null>(water && nozzlePsi !== null && nozzlePsi > 0
    ? { ring: n.ratedFlowGpm, flowGpm, psi: nozzlePsi, reachM: streamReach(n, flowGpm, nozzlePsi).levelSpanM } : null);
  /** The lay without this ring's setting and the tank's level, which drains by itself. */
  const others = $derived(JSON.stringify(tree, (key, value) => key === "remainingGal" ? undefined
    : key === "nozzle" && value.id === n.id ? { ...value, ratedFlowGpm: 0 } : value));
  let turned = $state.raw<{ from: NozzlePoint; others: string } | null>(null);
  const turnText = $derived(turned && point && turned.others === others && turned.from.ring !== point.ring ? ringChangeText(turned.from, point, u) : "");
  function setRing(flow: number) {
    if (flow === n.ratedFlowGpm) return;
    turned = point && { from: point, others };
    onIntent({ kind: "set-nozzle-setting", line, flowGpm: flow });
  }

  const setRating = (r: { ratedFlowGpm?: number; ratedPressurePsi?: number }) => onIntent({ kind: "set-nozzle-rating", line, ...r });
  const setAim = (aimDeg: number) => onIntent({ kind: "set-nozzle-aim", line, aimDeg });
</script>

<Row {water} height={44}>
  <label class="model">
    <span class="st-hidden">Modelo de pitón</span>
    <span class="shown" aria-hidden="true">{shortName} <Icon name="down" size={18} /></span>
    <select value={openEnd ? current?.id : n.specId ?? ""} onchange={(e) => onIntent({ kind: "set-nozzle-spec", line, specId: e.currentTarget.value })}>
      {#if !current}<option value="" disabled>Pitón a medida</option>{/if}
      {#each groups as g (g.label)}<optgroup label={g.label}>{#each g.specs as s (s.id)}<option value={s.id}>{nameOf(s)}</option>{/each}</optgroup>{/each}
    </select>
  </label>
</Row>
{#if openEnd}
  <Row {water} height={40}><small class="note">Sin manija: el agua se corta en la bomba.</small></Row>
{:else}
  <Row {water} height={52} tour="manija">
    <span class="label">Manija</span>
    <button type="button" class="st-pill" class:on={n.open} aria-pressed={n.open} onclick={() => onIntent({ kind: "set-nozzle-open", line, open: !n.open })}>{n.open ? "Abierta" : "Cerrada"}</button>
  </Row>
  {#if n.kind === "selectable" && n.settingsGpm}
    {@const many = n.settingsGpm.length > 4}
    {#if many}<Row {water} height={30}><span class="label">Caudal, {u.flow}</span></Row>{/if}
    <Row {water} height={58}>
      {#if !many}<span class="label">Caudal<small>{u.flow}</small></span>{/if}
      <Stops label={`Caudal del anillo, ${u.flow}`} width={many ? 262 : n.settingsGpm.length * 48} options={n.settingsGpm.map((q) => ({ value: q, text: u.q(q, 0), on: q === n.ratedFlowGpm }))} onpick={setRing} />
    </Row>
    {#if turnText}<Row {water} height={40}><small class="note" role="status">{turnText}</small></Row>{/if}
  {:else if automatic}
    <Row {water} height={44}><span class="label" class:st-warn={starved}>{#if starved}<Icon name="warn" size={20} />{/if}<span>{regulating}</span></span></Row>
  {:else}
    <Row {water} height={40}><span class="label">Caudal nominal</span><span class="label">{u.q(n.ratedFlowGpm, 0)} {u.flow} a {u.p(n.ratedPressurePsi, 0)} {u.pressure}</span></Row>
  {/if}
  {#if n.design === "fog"}
    <Row {water} height={58}>
      <span class="label">Patrón</span>
      <Stops label="Patrón del chorro" width={196} options={PATTERNS.map((p) => ({ ...p, on: p.value === patternAt }))} onpick={(pattern) => onIntent({ kind: "set-nozzle-pattern", line, pattern })} />
    </Row>
  {/if}
{/if}
<PlaceRows {scenario} {line} index={last} {floorM} up={0} {water} {onIntent} />
<Row {water} height={56}>
  <span class="label">Ángulo</span>
  <AngleControl aimDeg={n.aimDeg} {testDeg} onaim={setAim} />
</Row>
<Row {water} height={44}>
  <button type="button" class="st-link small" aria-expanded={basis} onclick={() => (basis = !basis)}>Cómo se calcula <Icon name={basis ? "up" : "down"} size={16} /></button>
  {#if testDeg !== null && n.aimDeg !== testDeg}<button type="button" class="st-small" onclick={() => setAim(testDeg)}><span>Volver a {testDeg}°</span></button>
  {:else}<small class="note">{testDeg === null ? "Sin ángulo de ensayo" : "Solo cambia el alcance"}</small>{/if}
</Row>
{#if basis}
  {#if n.design === "fog" && !automatic}
    <Row {water} height={44}><button type="button" class="st-link small" aria-expanded={rating} onclick={() => (rating = !rating)}>Cambiar los nominales <Icon name={rating ? "up" : "down"} size={16} /></button></Row>
    {#if rating}
      <Row {water} height={50}><span class="label">Caudal<small>nominal, {u.flow}</small></span>
        <Stepper label="Caudal nominal" text={u.q(n.ratedFlowGpm, 0)} value={Number(u.q(n.ratedFlowGpm, 0))} onstep={(d) => setRating({ ratedFlowGpm: n.ratedFlowGpm + d * 5 })} ontype={(v) => setRating({ ratedFlowGpm: u.from(v, "gpm") })} /></Row>
      <Row {water} height={50}><span class="label">Presión<small>nominal, {u.pressure}</small></span>
        <Stepper label="Presión nominal" text={u.p(n.ratedPressurePsi, 0)} value={Number(u.p(n.ratedPressurePsi, 0))} onstep={(d) => setRating({ ratedPressurePsi: n.ratedPressurePsi + d * 5 })} ontype={(v) => setRating({ ratedPressurePsi: u.from(v, "psi") })} /></Row>
    {/if}
  {/if}
  <Row {water}><NozzleBasis {scenario} {result} {flowGpm} {nozzlePsi} /></Row>
{/if}
<JointPart {scenario} {view} {tree} joint={last + 1} up={0} {water} lossPsi={inletLossPsi} ends {onIntent} />
<style>
  .model { position: relative; display: flex; align-items: center; min-height: 44px; max-width: 100%; border-radius: 4px; }
  .model:focus-within { outline: 3px solid var(--street-water); outline-offset: 2px; }
  .shown { display: inline-flex; align-items: center; gap: 5px; font-weight: 600; }
  select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; font-size: 16px; }
  select :global(option), select :global(optgroup) { color: #10213f; background: #fff; }
  .small { flex: none; font-size: 14px; }
</style>

<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { missingAdapters, type Scenario } from "$hydraulics/scenario.ts";
import { type ScenarioTreeResult, type TreeSegmentResult } from "$hydraulics/solve.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { Intent } from "../../model/commands/intents.ts";
  import Gauge from "./Gauge.svelte";
  import NumberField from "./NumberField.svelte";
  import Tape from "./Tape.svelte";
  import { balanceMessage, deliveredFlow, pumpLimitMessage } from "$lib/readings.ts";

  // The panel's pump header (UX.md §4): discharge gauge, pressure typed or
  // stepped, "Presión ideal" (the required pressure: shown, and set on a tap), "Ralentí" and the flow,
  // large. Always in view: atop the right panel (desktop), above the canvas
  // (tablet), as a strip (phone). On a phone the strip is a summary and its
  // equipment tabs open at half height and the full sheet adds the large controls. The
  // detail (outlets, fittings; truck, control and tank with M3) is the panel
  // body when the pump is selected (Inspector).
  let {
    scenario,
    result,
    onIntent,
    strip = false,
    head = false,
    full = false,
    onOpen,
    network = null,
  }: {
    scenario: Scenario;
    result: SeriesResult;
    onIntent: (intent: Intent) => void;
    /** Phone: one row (pressure ±, apply required, flow); tapping the flow selects the pump, whose detail opens in the sheet. */
    strip?: boolean;
    onOpen?: () => void;
    /** Desktop: the header of the side panel, 360 px wide. */
    head?: boolean;
    /** Phone, in the sheet when the pump is selected: large gauge, ±1 and ±10, Presión ideal, Ralentí. */
    full?: boolean;
    network?: ScenarioTreeResult | null;
  } = $props();
  const STATE = {
    flowing: "Fluyendo",
    "nozzle-closed": "Pitón cerrado · presión estática",
    "no-pressure": "La bomba no llega al punto más alto",
    isolated: "Línea sin conectar",
    unbalanced: "Sin equilibrio exacto · revisa la presión",
  };
  const branched = $derived(!!network);
  // A missing adapter (manual fittings) leaves the line unconnected: say so rather than "nozzle closed".
  const missing = $derived(missingAdapters(scenario));
  const gap = $derived(result.unsatisfied);
  const issue = $derived(network?.issues[0] ?? result.issues[0]);
  const warn = $derived(result.pump?.status === "limited" || result.state !== "flowing" || missing.length > 0 || !!issue);
  // Inside the 350 gpm step no flow balances (MODEL.md §2): say so, and how to leave it.
  const gapTip = $derived(
    gap
      ? `Regla de 350 gpm: entre ${u.p(gap.lowPsi, 0)} y ${u.p(gap.highPsi, 0)} ${u.pressure} no hay caudal exacto. A ${u.q(gap.stepGpm)} ${u.flow} sobran ${u.p(gap.sparePsi, 1)} ${u.pressure} sin la pérdida de los acoples y faltan ${u.p(gap.stepPsi - gap.sparePsi)} con ella. Baja a ${u.p(Math.floor(gap.lowPsi))} ${u.pressure} o sube a ${u.p(Math.ceil(gap.highPsi))} ${u.pressure}.`
      : "",
  );
  const required = $derived(result.requiredPumpPressurePsi);
  /** An open end has no rating to reach, so no pressure is "required" (MODEL.md §3.4d). */
  const rated = $derived(scenario.nozzle.design !== "open-end");
  // "Presión ideal" (owner, 2026-10-18): a reading first, a shortcut second.
  // It shows what the lay asks of the pump, turns green when the pump is
  // there, and a tap sets it; a tick marks it on the pump's dial.
  const operation = $derived(result.pump);
  const actualPsi = $derived(operation ? operation.pressurePsi : scenario.source.pressurePsi);
  function leafStates(node: TreeSegmentResult): SeriesResult["state"][] {
    return node.branches.length ? node.branches.flatMap(leafStates) : [node.result.state];
  }
  function stateText(compact: boolean) {
    if (operation?.pressurePsi === null) return pumpLimitMessage(operation, u, compact);
    if (operation?.status === "stopped") return `${u.p(actualPsi, 0)} ${u.pressure} · Bomba detenida`;
    if (issue) return balanceMessage(issue, u, compact);
    if (result.flowGpm === 0) {
      const pressure = operation ? `${u.p(actualPsi, 0)} ${u.pressure} · ` : "";
      if (network) {
        const states = leafStates(network.root);
        if (states.includes("no-pressure")) return pressure + "Presión insuficiente para alcanzar las líneas";
        if (states.every(s => s === "isolated")) return pressure + "Todas las líneas están aisladas";
        return pressure + "Ninguna salida conectada está abierta";
      }
      return pressure + (missing.length ? "Falta un adaptador" : STATE[result.state]);
    }
    if (operation) {
      const discharge = `${u.p(actualPsi, 0)} ${u.pressure} reales`;
      const pump = scenario.source.pump;
      if (operation.status === "limited" && pump) {
        return compact ? `${discharge} · límite de giro` : `${discharge} · límite de giro · ${pump.curve.maxRpm} rpm de eje`;
      }
      return discharge;
    }
    if (branched) return compact ? "Total de líneas" : "Caudal total · líneas conectadas";
    return `${compact ? "" : "Fluyendo · "}${u.p(result.nozzlePressurePsi, 0)} ${u.pressure} ${rated ? "en pitón" : "en la punta"}`;
  }
  const rpmMode = $derived(scenario.source.pump?.mode === "rpm");
  const controlValue = $derived(rpmMode ? scenario.source.pump!.speedRpm : scenario.source.pressurePsi);
  function setControl(value: number) {
    if (rpmMode) onIntent({ kind: "set-pump-speed", speedRpm: value });
    else onIntent({ kind: "set-source-pressure", pressurePsi: value });
  }
  const atIdeal = $derived(required !== null && Math.abs((actualPsi ?? -Infinity) - required) < 0.5);
  const requiredTip = $derived(
    atIdeal
      ? `La bomba está en la presión ideal: ${u.p(required, 0)} ${u.pressure}, los ${u.p(scenario.nozzle.ratedPressurePsi)} ${u.pressure} nominales en el pitón.`
      : `Presión ideal: ${u.p(required, 0)} ${u.pressure} en la bomba dan al pitón sus ${u.p(scenario.nozzle.ratedPressurePsi)} ${u.pressure} nominales. Toca para ponerla.`,
  );
  const idealLabel = $derived(`Presión ideal ${u.p(required, 0)} ${u.pressure}${atIdeal ? ", la bomba ya está ahí" : ": tocar para ponerla"}`);
  /** The dial's tick at the ideal pressure: a single line with a nozzle only. */
  const mark = $derived(!branched && rated ? required ?? undefined : undefined);
  const applyRequired = () => { if (required !== null) onIntent({ kind: "set-source-pressure", pressurePsi: required }); };
  // Stop the active control: zero pressure request or zero shaft speed. Pressed,
  // «Detener» offers «Volver a» the value it stopped from (UX.md "Pump control").
  let resume = $state<number | null>(null);
  const idling = $derived(controlValue === 0);
  const idle = () => {
    if (idling && resume !== null) { const back = resume; resume = null; setControl(back); return; }
    resume = controlValue;
    setControl(0);
  };
  $effect(() => { if (controlValue !== 0) resume = null; });
  const resumeText = $derived(resume === null ? "" : rpmMode ? `${resume} rpm` : `${u.p(resume, 0)} ${u.pressure}`);
  // The tape and presets work in the shown unit: psi, bar, or shaft rpm.
  const bar = $derived(!rpmMode && u.pressure === "bar");
  const tape = $derived(rpmMode && scenario.source.pump
    ? { min: scenario.source.pump.curve.minRpm, max: scenario.source.pump.curve.maxRpm, step: 50, major: 500, px: 10, unit: "rpm",
        presets: [3000, 3500, 4000, 4500, 5000].filter(v => v <= scenario.source.pump!.curve.maxRpm) }
    : bar
      ? { min: 0, max: Math.floor(u.to(400, "psi") * 10) / 10, step: 0.1, major: 1, px: 8, unit: "bar", presets: [4, 7, 10, 14, 17] }
      : { min: 0, max: 400, step: 1, major: 10, px: 8, unit: "psi", presets: [50, 100, 150, 200, 250] });
  const shown = $derived(rpmMode ? controlValue : u.to(controlValue, "psi"));
  const fromShown = (v: number) => (rpmMode ? v : u.from(v, "psi"));
  const tapeText = (v: number) => (bar ? v.toLocaleString("es-PE", { maximumFractionDigits: 1 }) : String(v));
</script>

{#snippet idleButton()}
  {#if idling && resume !== null}
    <button class="chip kill back" type="button" title="Volver a poner la bomba como estaba" onclick={idle}>Volver a {resumeText}</button>
  {:else}
    <button class="chip kill" type="button" disabled={idling} title="Detener la bomba (se puede deshacer)" onclick={idle}>{operation ? "Detener" : "Ralentí"}</button>
  {/if}
{/snippet}

{#snippet slide()}
  <Tape label={rpmMode ? "Giro del eje de bomba, deslizar" : "Presión solicitada, deslizar"} value={shown} min={tape.min} max={tape.max} step={tape.step} major={tape.major} px={tape.px} dark format={tapeText} onchange={(v) => setControl(fromShown(v))} />
  <div class="presets" role="group" aria-label={rpmMode ? "Giros de bomba" : "Presiones de bomba"}>
    {#if !rpmMode && !branched && rated && required !== null}<button class="chip preset ideal" class:at={atIdeal} type="button" title={requiredTip} aria-label={idealLabel} onclick={applyRequired}>
      <span class="req-label">{atIdeal ? "✓ Ideal" : "Ideal"}</span>
      <span class="req-value">{u.p(required, 0)}</span>
    </button>{/if}
    {#each tape.presets as v (v)}
      <button class="chip preset" type="button" aria-pressed={Math.abs(shown - v) < tape.step / 2} aria-label={`${tapeText(v)} ${tape.unit}`} onclick={() => setControl(fromShown(v))}>{tapeText(v)}</button>
    {/each}
  </div>
{/snippet}

{#snippet stateLine()}
  <span class="state" class:warn title={gapTip || stateText(false)}>{stateText(head && operation?.pressurePsi === null)}
  </span>
{/snippet}

{#if strip}
  <section class="strip" class:branched={branched || rpmMode || !rated || required === null} aria-label="Panel de bomba">
    <NumberField
      label={rpmMode ? "Giro del eje de bomba" : operation ? "Presión solicitada" : "Presión de descarga"}
      hideLabel
      dark
      compact
      value={controlValue}
      unit={rpmMode ? "rpm" : "psi"}
      step={rpmMode ? 100 : 1}
      onchange={setControl}
    />
    {#if !rpmMode && !branched && rated && required !== null}<button class="chip small ideal" class:at={atIdeal} type="button" title={requiredTip} aria-label={idealLabel} onclick={applyRequired}>
      <span class="req-label">{atIdeal ? "✓ Ideal" : "Ideal"}</span>
      <span class="req-value">{u.p(required, 0)}</span>
    </button>{/if}
    <button type="button" class="flow-open" onclick={onOpen}>
      <span class="big">{u.q(deliveredFlow(result), 0)} <small>{u.flow}</small></span>
      <span class="mini" class:warn-text={warn}>{stateText(true)}</span>
      <span class="open-label">Ver bomba ›</span>
    </button>
  </section>
{:else if head}
  <section class="head" aria-label="Panel de bomba">
    <svg class="dial" width="64" height="64" viewBox="-32 -32 64 64" aria-hidden="true">
      <Gauge psi={actualPsi} r={29} dark label={false} {mark} markTitle="Presión ideal" />
    </svg>
    <div class="flow" aria-live="polite">
      <span class="kicker">{branched ? "Bomba · total salidas" : "Bomba · descarga"}</span>
      <div class="big">{u.q(deliveredFlow(result))} <small>{u.flow}</small></div>
      {@render stateLine()}
    </div>
    <div class="controls">
      {@render slide()}
      <div class="row">
        <NumberField
          label={rpmMode ? "Giro del eje de bomba" : operation ? "Presión solicitada" : "Presión de descarga"}
          hideLabel
          dark
          compact
          value={controlValue}
          unit={rpmMode ? "rpm" : "psi"}
          step={rpmMode ? 50 : 1}
          onchange={setControl}
        />
        {@render idleButton()}
      </div>
    </div>
  </section>
{:else if full}
  <section class="full" aria-label="Control de bomba">
    <svg class="dial" width="88" height="88" viewBox="-44 -44 88 88" aria-hidden="true">
      <Gauge psi={actualPsi} r={41} dark label={false} {mark} markTitle="Presión ideal" />
    </svg>
    <div class="flow" aria-live="polite">
      <span class="kicker">{branched ? "Bomba · total salidas" : "Bomba · descarga"}</span>
      <div class="big">{u.q(deliveredFlow(result))} <small>{u.flow}</small></div>
      {@render stateLine()}
    </div>
    <div class="span controls">
      {@render slide()}
      <div class="row">
        <NumberField
          label={rpmMode ? "Giro del eje de bomba" : operation ? "Presión solicitada" : "Presión de descarga"}
          hideLabel
          dark
          compact
          value={controlValue}
          unit={rpmMode ? "rpm" : "psi"}
          step={rpmMode ? 50 : 1}
          onchange={setControl}
        />
        {@render idleButton()}
      </div>
    </div>
    <p class="span hint">{operation ? "La descarga real depende de la curva y de la tendida. Consulta el modelo y su punto de operación abajo." : branched ? "Ajusta la descarga y consulta la presión y el caudal de cada línea. La bomba mantiene la presión indicada; su capacidad aún no se modela." : rated ? `Presión ideal: la que da al pitón sus ${u.p(scenario.nozzle.ratedPressurePsi)} ${u.pressure} nominales; tócala para ponerla. La marca en el manómetro la señala.` : "Sin pitón no hay presión nominal que alcanzar: el caudal lo fijan la bomba y la manguera."}</p>
    {#if gap}<p class="span hint gap">{gapTip}</p>{/if}
  </section>
{:else}
  <section class="pump" aria-label="Panel de bomba">
    <svg class="dial" width="64" height="64" viewBox="-32 -32 64 64" aria-hidden="true">
      <Gauge psi={actualPsi} r={29} dark label={false} {mark} markTitle="Presión ideal" />
    </svg>
    <div class="title"><strong>Bomba · descarga</strong><span>Presión de descarga</span></div>
    <NumberField
      label={rpmMode ? "Giro del eje de bomba" : operation ? "Presión solicitada" : "Presión de descarga"}
      hideLabel
      dark
      value={controlValue}
      unit={rpmMode ? "rpm" : "psi"}
      step={rpmMode ? 100 : 1}
      bigStep={{ size: rpmMode ? 500 : 10, label: rpmMode ? "500" : "10" }}
      onchange={setControl}
    />
    {#if !rpmMode && !branched && rated && required !== null}<button class="chip ideal" class:at={atIdeal} type="button" title={requiredTip} aria-label={idealLabel} onclick={applyRequired}>
      {atIdeal ? "✓ " : ""}Presión ideal: {u.p(required, 0)} {u.pressure}
    </button>{/if}
    {@render idleButton()}
    <div class="flow" aria-live="polite">
      <div class="big">{u.q(deliveredFlow(result))} <small>{u.flow}</small></div>
      {@render stateLine()}
    </div>
  </section>
{/if}

<style>
  .pump, .strip, .head, .full { background: var(--panel); color: var(--panel-ink); border-radius: var(--radius); border: 1px solid var(--panel-line); box-shadow: var(--shadow-panel); }
  .pump { padding: 10px 14px; display: flex; flex-wrap: wrap; align-items: center; gap: 12px 18px; }
  .title { display: grid; }
  .title span { font-size: 12px; color: var(--panel-muted); }
  .chip { border-radius: 999px; padding: 8px 14px; min-height: 44px; font-size: 14px; font-weight: 600; background: var(--panel-2); border: 1px solid var(--panel-line); color: var(--panel-ink); cursor: pointer; }
  .flow { margin-left: auto; text-align: right; display: grid; justify-items: end; gap: 4px; }
  .big { font-family: var(--font-mono); font-size: 32px; font-weight: 800; line-height: 1; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
  .big small { font-family: var(--font-ui); font-size: 14px; color: var(--panel-muted); font-weight: 600; }
  .state { border-radius: 999px; padding: 4px 11px; font-size: 12px; font-weight: 650; background: var(--ok-bg); color: var(--ok-ink); }
  .state.warn { background: #5c1d1d; color: #ffc9c9; }

  .head { padding: 12px; display: grid; grid-template-columns: 64px 1fr; gap: 10px 12px; align-items: center; }
  .head .flow { margin: 0; }
  .kicker { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--panel-muted); }
  /* Tape, then presets (with «Ideal»), then the typed field with ±1 and «Detener». */
  .controls { display: grid; gap: 8px; min-width: 0; }
  .head .controls { grid-column: 1 / -1; }
  .controls .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; }
  .presets { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 6px; }
  .chip.preset { padding: 4px 2px; font-size: 14px; font-variant-numeric: tabular-nums; display: grid; justify-items: center; align-content: center; gap: 1px; line-height: 1; }
  .chip.preset[aria-pressed=true] { background: var(--panel-ink); color: var(--panel); border-color: var(--panel-ink); }
  .chip.back { white-space: nowrap; }
  .head .controls .chip { white-space: nowrap; }
  .chip.kill { border-color: #a33a3a; color: #ffc9c9; background: #3a1616; }
  .chip.kill:disabled { opacity: 0.45; cursor: default; }

  .full { padding: 10px 12px 12px; display: grid; grid-template-columns: 88px 1fr; gap: 10px 12px; align-items: center; }
  .full .span { grid-column: 1 / -1; }
  .full .hint { margin: -4px 0 0; font-size: 12px; color: var(--panel-muted); }
  .full .hint.gap { color: #ffc9c9; }
  .full .flow { margin: 0; }

  .strip { min-height: 60px; width: 100%; min-width: 0; padding: 6px 8px; display: grid; grid-template-columns: max-content 48px minmax(0, 1fr); align-items: center; gap: 6px; }
  /* No «Presión ideal» on a branched lay: the flow takes its column. */
  .strip.branched { grid-template-columns: max-content minmax(0, 1fr); }
  .flow-open { display: grid; justify-items: end; gap: 2px; min-width: 0; min-height: 44px; padding: 2px; border: 0; border-radius: 8px; background: transparent; color: var(--panel-ink); cursor: pointer; }
  .flow-open .big { font-size: 21px; white-space: nowrap; }
  .flow-open .big small { font-size: 11px; }
  .mini { font-size: 11px; color: var(--ok-ink); text-align: right; }
  .open-label { font-size: 12px; color: var(--panel-ink); }
  .chip.small { width: 48px; min-width: 48px; min-height: 44px; padding: 4px 2px; font-size: 13px; display: grid; justify-items: center; align-content: center; gap: 1px; line-height: 1; }
  .req-label { font-size: 10px; font-weight: 600; color: var(--panel-muted); }
  .req-value { font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; background: var(--panel-line); border-radius: 999px; padding: 1px 6px; min-width: 24px; text-align: center; }
  .warn-text { color: #ffc9c9; }
  .ideal.at { border-color: var(--ok-ink); color: var(--ok-ink); }
  .ideal.at .req-label { color: var(--ok-ink); }

  @media (max-width: 600px) {
    .pump .dial, .title { display: none; }
    .chip { padding: 6px 10px; font-size: 13px; }
    .pump { padding: 8px 10px; gap: 8px; }
    .big { font-size: 28px; }
  }
</style>

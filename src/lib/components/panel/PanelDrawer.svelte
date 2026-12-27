<script lang="ts">
  import type { Snippet } from "svelte";
  import { u } from "$lib/display-units.svelte.ts";
  import { sizeLabel } from "$lib/names.ts";
  import { outletPart, tankLasts, type PanelOutlet, type PanelPart, type PanelWater } from "$lib/pump-panel.ts";
  import type { Scenario } from "$hydraulics/scenario.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { ScenarioTreeResult } from "$hydraulics/solve.ts";
  import type { Tank } from "$hydraulics/tank.ts";
  import type { Intent } from "../../../model/commands/intents.ts";
  import Digits from "../drawer/Digits.svelte";
  import Icon from "../drawer/Icon.svelte";
  import PumpRows from "../drawer/PumpRows.svelte";
  import PumpScale from "../drawer/PumpScale.svelte";
  import Row from "../drawer/Row.svelte";
  import Scale from "../drawer/Scale.svelte";
  import Shell from "../drawer/Shell.svelte";
  import Stops from "../drawer/Stops.svelte";
  import PumpCurvePanel from "../PumpCurvePanel.svelte";
  import TruckPanel from "../TruckPanel.svelte";
  import WaterPart from "./WaterPart.svelte";

  // The list beside the pump panel (UX.md §6): it follows the water from the
  // source to each outlet and has every control the steel panel has. The truck
  // and the pump's curve are pages of their own over the list.
  let {
    tree, outlets, water, pumpResult, network, ideal, low, tank, totalFlow, enduranceMin, clockRunning, ghostPoint, open,
    portrait = false, landscape = false, top, over, notices, onOpen, onIntent, onToggleClock, onLine,
  }: {
    tree: Scenario;
    outlets: PanelOutlet[];
    water: PanelWater;
    pumpResult: SeriesResult;
    network: ScenarioTreeResult | null;
    ideal: number | null;
    /** A single line's nozzle gets less than it needs. */
    low: boolean;
    tank: Tank | null;
    totalFlow: number | null;
    enduranceMin: number | null;
    clockRunning: boolean;
    ghostPoint: { flowGpm: number; pressurePsi: number } | null;
    open: PanelPart | null;
    portrait?: boolean;
    landscape?: boolean;
    top?: Snippet;
    /** The steel panel, where it goes up with the list. */
    over?: Snippet;
    notices?: Snippet;
    onOpen: (part: PanelPart) => void;
    onIntent: (intent: Intent) => void;
    onToggleClock: () => void;
    /** Follow an outlet's line in `Tendida`; null for a lay's only line. */
    onLine: (outletId: string | null) => void;
  } = $props();

  const PIPE = 16;
  const pump = $derived(tree.source.pump);
  const rpm = $derived(pump?.mode === "rpm");
  const op = $derived(pumpResult.pump);
  const flowText = (q: number | null) => `${u.q(q, 0)} ${u.flow}`;

  // ── The water ─────────────────────────────────────────────────────────────
  const lostToTruck = $derived(tree.source.hydrant && op?.hydrantPsi != null && op.intakePsi != null ? op.hydrantPsi - op.intakePsi : null);
  const addedPsi = $derived(op ? (op.addedPsi ?? (water.kind === "tank" ? op.pressurePsi : null)) : tree.source.pressurePsi);
  const clockStuck = $derived(!clockRunning && (tank?.remainingGal === 0 || !totalFlow));

  // ── The pump: `Detener` remembers what it was giving ──────────────────────
  const control = $derived(rpm ? pump!.speedRpm : tree.source.pressurePsi);
  let before = $state<{ value: number; rpm: boolean } | null>(null);
  $effect(() => { if (control !== 0) before = null; });
  const setControl = (v: number) => onIntent(rpm ? { kind: "set-pump-speed", speedRpm: v } : { kind: "set-source-pressure", pressurePsi: v });
  function stopPump() {
    const was = { value: control, rpm };
    setControl(0);
    before = was;
  }
  const back = $derived(control === 0 && before?.rpm === rpm ? before.value : null);

  // ── The outlets ───────────────────────────────────────────────────────────
  /** Shut and with no hose: one row for all of them, unless one is being looked at. */
  const idle = $derived(outlets.filter((o) => o.empty && !o.opening && open !== outletPart(o.id)));
  const listed = $derived(outlets.filter((o) => !idle.includes(o)));
  let showIdle = $state(false);
  const shownIdle = $derived(showIdle || idle.length === 1 ? idle : []);
  const fold = $derived(idle.length > 1);
  const setGate = (o: PanelOutlet, opening: number) => onIntent({ kind: "set-gate-opening", path: [o.id], opening });
  const says = (o: PanelOutlet) => (!o.opening ? (o.empty ? `${sizeLabel(o.sizeIn)}, vacía` : "sin agua") : o.spilling ? (o.flowGpm === null ? "bota al suelo" : `${flowText(o.flowGpm)} al suelo`) : o.psi === null ? (o.flowGpm === 0 ? "sin agua" : "sin equilibrio") : `${flowText(o.flowGpm)}, ${u.p(o.psi, 0)} ${u.pressure}`);
  const why = (o: PanelOutlet) => {
    if (o.spilling) return "Bota agua al suelo. Ciérrala o ponle una manguera.";
    if (!o.low) return "";
    const what = o.low === "several" ? "Un pitón de esta línea recibe poca presión." : `Da ${u.q(o.low.flowGpm, 0)} ${u.flow}, no ${u.q(o.low.ratedGpm, 0)}.`;
    return `${what} ${o.opening < 1 ? "Abre más la válvula." : "Sube la presión de la bomba."}`;
  };
  const END = { nozzle: "Llega al pitón", tip: "Llega a la punta", wye: "Llega al bifurco" };

  // ── The pages over the list ───────────────────────────────────────────────
  let page = $state<"truck" | "curve" | null>(null);
  let opener: HTMLElement | undefined;
  let backButton: HTMLButtonElement | undefined = $state();
  function show(which: "truck" | "curve", e: MouseEvent) {
    opener = e.currentTarget as HTMLElement;
    page = which;
  }
  function closePage() {
    page = null;
    opener?.focus({ preventScroll: true });
  }
  $effect(() => backButton?.focus({ preventScroll: true }));
  // A gauge tapped while a page is open goes to its part.
  $effect(() => { void open; page = null; });
</script>

<svelte:window onkeydown={(e) => { if (e.key === "Escape" && page && !document.querySelector("dialog[open]")) { e.stopImmediatePropagation(); closePage(); } }} />

{#snippet outletRows(o: PanelOutlet, last: boolean)}
  {@const isOpen = open === outletPart(o.id)}
  {@const warn = !!o.low || o.spilling}
  {@const rail = last ? 0 : PIPE}
  <div data-open={isOpen || undefined}>
    <Row up={PIPE} down={rail} side hook={o.opening ? "live" : "dry"} beside={isOpen ? "open" : warn ? "warn" : "stop"} height={54}>
      <button type="button" class="who" class:now={isOpen} aria-expanded={isOpen} onclick={() => onOpen(outletPart(o.id))}><b>{#each o.colors as color, n (n)}<i class="dot" style:background={color} aria-hidden="true"></i>{/each}{o.number} {o.name}</b><small>{says(o)}</small></button>
      <button type="button" class="st-pill" class:on={o.opening > 0 && !(warn && (o.spilling || o.opening < 1))} class:fix={warn && (o.spilling || o.opening < 1)} aria-pressed={o.opening > 0} aria-label={`Válvula de ${o.name}: ${!o.opening ? "cerrada" : o.opening < 1 ? `al ${Math.round(o.opening * 100)} %${o.low ? ", abrir del todo" : ""}` : "abierta"}`}
        onclick={() => (o.low && !o.spilling && o.opening < 1 ? setGate(o, 1) : onIntent({ kind: "toggle-gate", path: [o.id] }))}>{!o.opening ? "Cerrada" : o.opening < 1 ? `Al ${Math.round(o.opening * 100)} %` : "Abierta"}</button>
    </Row>
    {#if warn}<Row up={rail} side="own"><span class="st-warn why"><Icon name="warn" size={20} />{why(o)}</span></Row>{/if}
    {#if isOpen}
      <Row up={rail} side="own" height={66}>
        <Scale min={0} max={100} step={5} value={Math.round(o.opening * 100)} marks={[{ at: 0, text: "Cerrada" }, { at: 50, text: "50 %" }, { at: 100, text: "Abierta" }]} label={`Válvula de ${o.name}`} says={`${Math.round(o.opening * 100)} por ciento abierta`} onset={(v) => setGate(o, v / 100)} />
      </Row>
      {#if o.opening > 0 && !o.empty}
        <Row up={rail} side="own" height={40}><span class="label">La válvula quita</span><strong class="loss"><Digits text={o.psi === null ? "—" : Number(u.p(o.valveLossPsi, 0)) ? `−${u.p(o.valveLossPsi, 0)}` : "0"} /> {u.pressure}</strong></Row>
        <Row up={rail} side="own" height={40}><span class="label">{END[o.end]}</span><strong class="loss"><Digits text={u.p(o.endPsi, 0)} /> {u.pressure}</strong></Row>
      {/if}
      <Row up={rail} side="own" height={50}>
        {#if o.empty}<button type="button" class="st-pill" onclick={() => onIntent({ kind: "connect-outlet", path: [o.id] })}>Conectar manguera</button>
        {:else}<button type="button" class="st-link" onclick={() => onLine(o.id)}>Ver la línea <Icon name="right" size={18} /></button>{/if}
      </Row>
    {/if}
  </div>
{/snippet}

<Shell {portrait} {landscape} label="Agua, bomba y salidas" openKey={open} {top} {over}>
  {@render notices?.()}
  <div class="list">
    <div data-open={open === "water" || undefined}>
      <Row up={0} down={PIPE} wet node={open === "water" ? "open" : water.warn ? "warn" : "stop"} height={50}>
        <button type="button" class="end" aria-expanded={open === "water"} onclick={() => onOpen("water")}>
          <span class="name">Agua</span>
          <strong class="value">{water.name}{#if water.value}&nbsp;<Digits text={water.value} /> <small>{water.unit}</small>{/if}</strong>
        </button>
      </Row>
      {#if water.warn}
        <Row up={PIPE} wet height={48}><span class="st-warn why"><Icon name="warn" size={20} />{water.warn}</span>
          {#if tank?.remainingGal === 0 && water.kind === "tank"}<button type="button" class="st-pill fix" onclick={() => onIntent({ kind: "refill-tank" })}>Llenar</button>{/if}</Row>
      {/if}
      {#if open === "water"}<WaterPart {tree} operation={op} up={PIPE} short={!!tank && tank.remainingGal > 0 && tank.remainingGal < tank.capacityGal} {onIntent} />{/if}
      {#if water.kind === "hydrant"}
        <Row up={PIPE} wet height={40}><span class="label">Conexión al camión</span><strong class="loss"><Digits text={lostToTruck === null ? "—" : `−${u.p(lostToTruck, 0)}`} /> {u.pressure}</strong></Row>
      {:else if water.kind === "pool"}
        <Row up={PIPE} wet height={40}><span class="label">Vacío al aspirar</span><strong class="loss"><Digits text={water.intake} /> {water.intakeUnit}</strong></Row>
      {:else if tank && tank.remainingGal > 0}
        <Row up={PIPE} wet height={50}><span class="label">{tankLasts(enduranceMin, totalFlow)}</span>
          <button type="button" class="st-pill" class:on={clockRunning} disabled={clockStuck} aria-label={clockRunning ? "Pausar el reloj del tanque" : "Iniciar el reloj del tanque"} onclick={onToggleClock}>{clockRunning ? "Pausar" : "Iniciar"}</button></Row>
      {/if}
    </div>

    <div data-open={open === "pump" || undefined}>
      <PumpRows up={PIPE} down={PIPE} open={open === "pump"} {portrait} {tree} {pumpResult} {network} {ideal} {low} supplyBelow={false} onOpen={() => onOpen("pump")} {onIntent} />
      {#if open === "pump"}
        <Row up={PIPE} height={66}><PumpScale {tree} idealPsi={ideal} {onIntent} /></Row>
        {#if pump}
          <Row up={PIPE} height={58}><span class="label">Control</span>
            <Stops label="Control de la bomba" width={176} options={[{ value: "pressure" as const, text: "Gobernador", on: !rpm }, { value: "rpm" as const, text: "RPM fijas", on: rpm }]} onpick={(mode) => onIntent({ kind: "set-pump-mode", mode })} />
          </Row>
        {/if}
        <Row up={PIPE} height={46}><span class="label">Pone<small>sobre la admisión</small></span><strong class="loss"><Digits text={u.p(addedPsi, 0)} /> {u.pressure}</strong></Row>
        <Row up={PIPE} height={54}>
          <button type="button" class="st-link" onclick={(e) => show("curve", e)}>{pump ? "Curva y límite" : "Bomba ideal"} <Icon name="right" size={18} /></button>
          {#if back !== null}<button type="button" class="st-pill" onclick={() => setControl(back)}>Volver a {rpm ? back : u.p(back, 0)}</button>
          {:else}<button type="button" class="st-pill" disabled={control === 0} onclick={stopPump}>Detener</button>{/if}
        </Row>
      {/if}
    </div>

    {#if outlets.length}
      {#each listed as o, i (o.id)}{@render outletRows(o, !idle.length && i === listed.length - 1)}{/each}
      {#if fold}
        <Row up={PIPE} down={showIdle ? PIPE : 0} side hook="dry" height={52}>
          <button type="button" class="who more" aria-expanded={showIdle} onclick={() => (showIdle = !showIdle)}><span><b>{idle.length} cerradas</b><small>sin manguera</small></span><Icon name={showIdle ? "up" : "down"} size={20} /></button>
        </Row>
      {/if}
      {#each shownIdle as o, i (o.id)}{@render outletRows(o, i === shownIdle.length - 1)}{/each}
    {:else}
      <Row up={PIPE} down={0} side hook={totalFlow ? "live" : "dry"} height={54}>
        <span class="who"><b>Salida</b><small>{flowText(totalFlow)}, {u.p(op ? op.pressurePsi : tree.source.pressurePsi, 0)} {u.pressure}</small></span>
        <button type="button" class="st-link" aria-label="Ver la línea en Tendida" onclick={() => onLine(null)}>Ver <Icon name="right" size={18} /></button>
      </Row>
    {/if}

    <div class="gap"></div>
    <Row height={52}>
      <button type="button" class="end" onclick={(e) => show("truck", e)}><span class="label strong">Camión<small>{tree.apparatusName?.split(" · ")[0] ?? "Sin perfil"}, {outlets.length > 1 ? `${outlets.length} salidas` : "una salida"}, bomba {pump ? "CX" : "ideal"}</small></span><Icon name="right" size={20} /></button>
    </Row>
  </div>
  {#snippet after()}
    {#if page}
      <section class="page" data-over aria-label={page === "truck" ? "Camión" : "Curva de la bomba"}>
        <button type="button" class="back" bind:this={backButton} aria-label="Volver a la lista" onclick={closePage}><Icon name="left" size={26} />{page === "truck" ? "Camión" : "Curva y límite"}</button>
        {#if page === "truck"}<TruckPanel scenario={tree} {onIntent} />
        {:else}<PumpCurvePanel scenario={tree} operation={op} {ghostPoint} {onIntent} />{/if}
      </section>
    {/if}
  {/snippet}
</Shell>

<style>
  .list { padding: 2px 0 14px; }
  .end { flex: 1; display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; min-height: 44px; padding: 0; border: 0; background: none; text-align: left; font-size: 17px; }
  .value { font-weight: 700; white-space: nowrap; }
  .value small { font-size: 14px; font-weight: 600; }
  .strong { font-weight: 700; }
  .strong small { font-weight: 500; }
  .who { flex: 1; display: grid; justify-items: start; align-content: center; gap: 2px; min-width: 0; min-height: 44px; padding: 5px 0; border: 0; background: none; text-align: left; font-size: 17px; }
  .who b { font-weight: 600; overflow-wrap: anywhere; }
  .now b { font-weight: 700; }
  .dot { display: inline-block; width: 9px; height: 9px; margin-right: 4px; border-radius: 50%; }
  .who small { display: block; font-size: 14px; font-weight: 500; }
  .more { display: flex; align-items: center; justify-content: space-between; }
  .gap { height: 8px; }

  /* A page over the list. The truck's form keeps its own layout, in the street's colours. */
  .page {
    --surface: var(--street-sign); --surface-2: var(--street-sign); --ink: var(--street-ink); --accent: var(--street-ink); --radius: 0px;
    --muted: color-mix(in srgb, var(--street-ink) 82%, var(--street-sign));
    --line: color-mix(in srgb, var(--street-ink) 55%, var(--street-sign));
    --accent-soft: color-mix(in srgb, var(--street-ink) 10%, var(--street-sign));
    position: absolute; z-index: 5; inset: 0; overflow-y: auto; overscroll-behavior: contain; padding: 6px 14px 20px; background: var(--street-sign);
  }
  .back { position: sticky; top: -6px; z-index: 1; display: flex; align-items: center; gap: 6px; width: 100%; min-height: 54px; padding: 0; border: 0; background: var(--street-sign); font-size: 26px; font-weight: 700; text-align: left; }
  .page :global(:is(p, label, legend, summary, .legend, .outlet span)) { font-size: 14px; }
</style>

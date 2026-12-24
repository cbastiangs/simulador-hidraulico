<script lang="ts">
  import type { Snippet } from "svelte";
  import { u } from "$lib/display-units.svelte.ts";
  import type { CanvasTools } from "$lib/canvas/tools.ts";
  import { lengthText } from "$lib/format/place.ts";
  import { removalFor } from "$lib/format/pieces.ts";
  import { branchReasonText } from "$lib/format/reasons.ts";
  import { jointName, sizeLabel } from "$lib/names.ts";
  import { enduranceLabel, idealPumpPsi, isUnderRated, type OutletReading } from "$lib/readings.ts";
  import { elevationPressurePsi } from "$hydraulics/line.ts";
  import { METHODS } from "$hydraulics/references.ts";
  import { joints, resolvedNozzle, type LineData, type Scenario } from "$hydraulics/scenario.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { readingsById, ScenarioTreeResult } from "$hydraulics/solve.ts";
  import type { Tank } from "$hydraulics/tank.ts";
  import { deviceLimit } from "../../../model/commands/branch.ts";
  import type { Intent } from "../../../model/commands/intents.ts";
  import { pathKey } from "../../../model/document.ts";
  import type { LineView } from "../../../model/line.ts";
  import { jointIndex, type Selection } from "../../../model/selection.ts";
  import Digits from "./Digits.svelte";
  import HosePart from "./HosePart.svelte";
  import Icon from "./Icon.svelte";
  import JointPart from "./JointPart.svelte";
  import NozzlePart from "./NozzlePart.svelte";
  import OutletRow from "./OutletRow.svelte";
  import PieceMenu from "./PieceMenu.svelte";
  import PlaceRows from "./PlaceRows.svelte";
  import PumpPart from "./PumpPart.svelte";
  import PumpRows from "./PumpRows.svelte";
  import Row from "./Row.svelte";
  import Shell from "./Shell.svelte";
  import Stops from "./Stops.svelte";
  import ViewMenu from "./ViewMenu.svelte";

  // The drawer (UX.md §6): the route from the pump to the nozzle as a list,
  // with the open part's settings in place. It always has every control the
  // street has. Every edit is a typed intent; opening a part changes nothing.
  let {
    scenario, view, tree, result, pumpResult, network, readings, outlets, selection, floorM,
    tank = null, totalFlow, enduranceMin, clockRunning,
    diameterReferenceGpm, diameterSmall = null,
    portrait = false, landscape = false, tools, xray, onXRay, large, onLarge, signs, onSigns, comparing, onCompare,
    top, notices, rest,
    onIntent, onSelect, onLine, onPumpPanel, onPauseClock,
  }: {
    /** The drawn line; `tree` is the whole lay. */
    scenario: LineData;
    view: LineView;
    tree: Scenario;
    result: SeriesResult;
    pumpResult: SeriesResult;
    network: ScenarioTreeResult | null;
    readings: ReturnType<typeof readingsById>;
    outlets: Record<string, OutletReading>;
    selection: Selection | null;
    floorM: number;
    tank?: Tank | null;
    totalFlow: number | null;
    enduranceMin: number | null;
    clockRunning: boolean;
    diameterReferenceGpm?: number;
    diameterSmall?: SeriesResult | null;
    /** A phone upright: the drawer sits under the street and everything scrolls in it. */
    portrait?: boolean;
    landscape?: boolean;
    /** The street's view tools; absent while there is no street (a pump without hoses). */
    tools?: CanvasTools;
    xray: boolean;
    onXRay: () => void;
    large: boolean;
    onLarge: () => void;
    signs: boolean;
    onSigns: () => void;
    comparing: boolean;
    onCompare: () => void;
    /** Undo, redo and ☰, where the drawer reaches the top of the window. */
    top?: Snippet;
    /** The guide, comparisons and limits, where the street has no room above it. */
    notices?: Snippet;
    /** The detailed results, where there is no page under the street. */
    rest?: Snippet;
    onIntent: (intent: Intent) => void;
    onSelect: (s: Selection) => void;
    onLine: (path: string[]) => void;
    /** Opens `Panel de bomba`, at the water or with nothing open. */
    onPumpPanel: (part: "water" | null) => void;
    onPauseClock: () => void;
  } = $props();

  const THICK = 16;
  const THIN = 10;
  const thickness = (i: number) => ((scenario.sections[i]?.diameterIn ?? 0) >= 2.5 ? THICK : THIN);
  const count = $derived(scenario.sections.length);
  const list = $derived(joints(scenario));
  const missingAt = (i: number) => !junctionAt(i) && !!list[i]?.missing;
  const junctionAt = (i: number) => view.junctions.find((j) => !j.pump && j.joint === i);
  const pumpJunction = $derived(view.junctions.find((j) => j.pump));
  const pumpRail = $derived(count && !missingAt(0) ? thickness(0) : 0);

  // ── What is open ──────────────────────────────────────────────────────────
  const openJoint = $derived(selection?.kind === "joint" ? jointIndex(scenario, selection.id) : null);
  const pumpOpen = $derived(selection?.kind === "pump");
  // The nozzle's own inlet belongs to the nozzle.
  const nozzleOpen = $derived(selection?.kind === "nozzle" || (openJoint !== null && openJoint === count));
  const openHose = (id: string | undefined) => selection?.kind === "section" && selection.id === id;

  const openEnd = $derived(scenario.nozzle.design === "open-end");
  const ideal = $derived(idealPumpPsi(scenario, tree, result, network !== null));
  const nozzle = $derived(readings.nozzles.get(view.nozzleId));
  const nozzlePsi = $derived(nozzle?.pressurePsi ?? null);
  const nozzleFlow = $derived(nozzle?.flowGpm ?? 0);
  const low = $derived(isUnderRated(scenario.nozzle, result.state, nozzlePsi));

  // ── Losses along the route ────────────────────────────────────────────────
  const known = $derived(!(result.pump?.pressurePsi === null && result.pump?.status !== "empty"));
  /** Reached by the water, so its loss is a number and not a dash. */
  const reached = (i: number) => known && result.nodes[i]?.pressurePsi != null;
  const change = (psi: number) => {
    const text = u.p(Math.abs(psi), 0);
    return Number(text) === 0 ? "0" : `${psi > 0 ? "−" : "+"}${text}`;
  };
  const applianceLoss = (joint: number) => result.terms.reduce((sum, t) => sum + ((t.lawId === "appliance.fixed" || t.lawId === "appliance.step" || t.lawId === "valve.partial") && t.joint === joint ? t.valuePsi : 0), 0);
  const riseOf = (i: number) => scenario.sections[i].endElevationM - (i === 0 ? 0 : scenario.sections[i - 1].endElevationM);
  const climbPsi = (m: number) => elevationPressurePsi(m, METHODS[scenario.methodId]);

  const DEVICES = [{ value: "wye" as const, text: "2", name: "Dos salidas" }, { value: "trifurca" as const, text: "3", name: "Tres salidas" }];
  const removal = (s: Selection) => removalFor(s, view, tree);
  function remove(s: Selection) {
    const { spot } = removal(s);
    if (spot) onIntent({ kind: "place", piece: "eraser", spot, line: view.path });
  }
  const placeAdapter = (joint: number) => onIntent({ kind: "toggle-fitting", line: view.path, joint: joint === 0 ? { kind: "pump" } : { kind: "section", id: scenario.sections[joint - 1].id! }, fitting: "adapter" });
  const adapterName = (i: number) => (list[i].downIn! > list[i].upIn! ? "ampliación" : "reducción");
  /** The coupling's name without its sizes, which the open row shows beside it. */
  const shortJoint = (i: number) => jointName(scenario, i, view.junctions).split(" ")[0];
  const lineLabel = $derived(network ? view.path.map((id, i) => view.junctions[i].outlets.find((o) => o.id === id)?.name).at(-1) ?? "" : "");

  // ── The panel over the drawer ─────────────────────────────────────────────
  let popup = $state<"view" | "pieces" | null>(null);
  let opener: HTMLElement | undefined;
  function toggle(which: "view" | "pieces", e: MouseEvent) {
    opener = e.currentTarget as HTMLElement;
    popup = popup === which ? null : which;
  }
  function closePopup() {
    popup = null;
    opener?.focus({ preventScroll: true });
  }

</script>

<svelte:window onkeydown={(e) => { if (e.key === "Escape" && popup && !document.querySelector("dialog[open]")) { e.stopImmediatePropagation(); closePopup(); } }} />

{#snippet missingRows(i: number)}
  {@const j = list[i]}
  <Row up={i === 0 ? 0 : thickness(i - 1)} down={0} node="warn" height={48}>
    <button type="button" class="st-warn name" onclick={() => onSelect(i === 0 ? { kind: "pump" } : i === count ? { kind: "nozzle", id: scenario.nozzle.id! } : { kind: "joint", id: scenario.sections[i - 1].id! })}><Icon name="warn" size={20} />Falta {adapterName(i)}</button>
  </Row>
  <Row height={54}>
    <span class="why">De {sizeLabel(j.upIn!)} a {sizeLabel(j.downIn!)}. Sin ella no hay agua</span>
    <button type="button" class="st-pill fix" onclick={() => placeAdapter(i)}>Poner</button>
  </Row>
{/snippet}

{#snippet actions()}
  <div class="actions">
    {#if tools}
      <button type="button" class="st-pill add" aria-expanded={popup === "pieces"} onclick={(e) => toggle("pieces", e)}><Icon name="plus" />Agregar pieza</button>
      <button type="button" class="st-pill" class:on={popup === "view"} aria-expanded={popup === "view"} onclick={(e) => toggle("view", e)}>Vista</button>
    {/if}
  </div>
{/snippet}

<Shell {portrait} {landscape} label="Recorrido de la línea y sus ajustes" openKey={selection ? JSON.stringify([selection, view.path]) : null} {top}>
      {@render notices?.()}
      <div class="route" data-tour="budget">
        <!-- The pump: always here, open or not. -->
        <div data-open={pumpOpen || undefined} data-tour="pump">
          <PumpRows down={pumpRail} open={pumpOpen} {portrait} {tree} {pumpResult} {network} {ideal} {low} onOpen={() => onSelect({ kind: "pump" })} {onIntent} />
          {#if pumpOpen}<PumpPart {scenario} {view} {tree} up={pumpRail} idealPsi={ideal} outletLossPsi={known ? applianceLoss(0) : null} {onIntent} onPumpPanel={() => onPumpPanel(null)} />{/if}
          {#if pumpJunction}
            {#each pumpJunction.outlets as o (o.id)}
              {@const spilling = o.empty && o.open && (outlets[pathKey(o.path)]?.flowGpm ?? 0) > 0}
              {#if o.empty ? spilling : pumpOpen || !o.active}<OutletRow outlet={o} {tree} {outlets} {floorM} up={pumpRail} gate={pumpOpen || spilling} {onIntent} {onLine} />{/if}
            {/each}
          {/if}
          {#if tank || tree.source.hydrant || tree.source.pool}
            <Row up={pumpRail} height={48}>
              <button type="button" class="water" onclick={() => onPumpPanel("water")}>
                {#if tree.source.hydrant || tree.source.pool}
                  <span class="label">{tree.source.hydrant ? "Hidrante" : "Piscina"}<small>admisión {u.p(pumpResult.pump?.intakePsi, 0)} {u.pressure}</small></span>
                {:else if tank}
                  <span class="label" class:st-warn={tank.remainingGal === 0}>{#if tank.remainingGal === 0}<Icon name="warn" size={20} />{/if}<span>Tanque<small>{tank.remainingGal === 0 ? "vacío" : `${tank.remainingGal.toFixed(0)} gal${totalFlow === 0 ? ", sin consumo" : enduranceMin === null || totalFlow === null ? "" : `, ${enduranceLabel(enduranceMin)}`}`}</small></span></span>
                {/if}
              </button>
              {#if tank?.remainingGal === 0}<button type="button" class="st-pill fix" onclick={() => onIntent({ kind: "refill-tank" })}>Llenar</button>
              {:else if clockRunning}<button type="button" class="st-pill" onclick={onPauseClock}>Pausar</button>
              {:else}<Icon name="right" size={18} />{/if}
            </Row>
          {/if}
        </div>
        {#if missingAt(0)}{@render missingRows(0)}{/if}

        {#each scenario.sections as s, i (s.id)}
          {@const rail = thickness(i)}
          {@const isOpen = openHose(s.id)}
          {@const rise = riseOf(i)}
          <div data-open={isOpen || undefined}>
            <Row up={rail} edge={isOpen} height={isOpen ? 48 : 44} open={isOpen} tour="hose-row" onpress={() => onSelect({ kind: "section", id: s.id! })}>
              <span class:name={isOpen}>{lengthText(s.lengthM, u)} de {sizeLabel(s.diameterIn)}</span>
              <strong class="loss"><Digits text={reached(i) && reached(i + 1) ? change(readings.hoses.get(s.id!)?.frictionLossPsi ?? 0) : missingAt(i + 1) && reached(i) ? "0" : "—"} /> {u.pressure}</strong>
            </Row>
            {#if isOpen}<HosePart {scenario} {view} {tree} index={i} up={rail} {result} {diameterReferenceGpm} {diameterSmall} {onIntent} />{/if}
          </div>
          {#if Math.abs(rise) >= 0.05}
            <Row up={rail} height={40}><span>{rise > 0 ? "Sube" : "Baja"} {lengthText(Math.abs(rise), u)}</span><strong class="loss"><Digits text={reached(i + 1) ? change(climbPsi(rise)) : "—"} /> {u.pressure}</strong></Row>
          {/if}

          {#if i < count - 1}
            {@const joint = i + 1}
            {@const wye = junctionAt(joint)}
            {@const target = { kind: "joint" as const, id: s.id! }}
            {@const jointOpen = openJoint === joint}
            {@const next = thickness(joint)}
            {@const loss = applianceLoss(joint)}
            <div data-open={jointOpen || undefined}>
              {#if wye}
                <Row up={rail} down={next} node={jointOpen ? "open" : "stop"} height={48}>
                  <button type="button" class="name" aria-expanded={jointOpen} onclick={() => onSelect(target)}>{wye.device === "trifurca" ? "Trifurco" : "Bifurco"}</button>
                  {#if jointOpen}<button type="button" class="st-small" title={removal(target).label} onclick={() => remove(target)}><span>Quitar</span></button>
                  {:else if known && loss >= 0.5}<strong class="loss"><Digits text={change(loss)} /> {u.pressure}</strong>{/if}
                </Row>
                {#each wye.outlets as o (o.id)}
                  {@const spilling = o.empty && o.open && (outlets[pathKey(o.path)]?.flowGpm ?? 0) > 0}
                  {#if jointOpen || spilling || (!o.empty && !o.active)}<OutletRow outlet={o} {tree} {outlets} {floorM} up={next} gate={jointOpen || spilling} {onIntent} {onLine} />{/if}
                {/each}
                {#if jointOpen}
                  {@const why = DEVICES.map((d) => (d.value === wye.device ? null : deviceLimit(tree, wye.owner, d.value)))}
                  <Row up={next} height={58}><span class="label">Salidas{#if why.some(Boolean)}<small>{branchReasonText(why.find(Boolean)!)}</small>{/if}</span>
                    <Stops label="Salidas" width={110} options={DEVICES.map((d, k) => ({ ...d, on: d.value === wye.device, disabled: why[k] !== null }))} onpick={(device) => onIntent({ kind: "set-device", path: wye.owner, device })} />
                  </Row>
                  <PlaceRows {scenario} line={view.path} index={i} {floorM} up={next} space={tools?.space} {onIntent} />
                {/if}
              {:else}
                {#if missingAt(joint)}{@render missingRows(joint)}
                {:else}
                  <Row up={rail} down={next} node={jointOpen ? "open" : "stop"} height={48} open={jointOpen} onpress={() => onSelect(target)}>
                    <span class="name">{shortJoint(joint)}</span>
                    {#if jointOpen}<span class="sizes">{list[joint].mismatch ? `${sizeLabel(list[joint].upIn!)} a ${sizeLabel(list[joint].downIn!)}` : sizeLabel(list[joint].upIn ?? s.diameterIn)}</span>
                    {:else if known && loss >= 0.5}<strong class="loss"><Digits text={change(loss)} /> {u.pressure}</strong>{/if}
                  </Row>
                {/if}
                {#if jointOpen}
                  {@const gap = missingAt(joint) ? 0 : next}
                  <PlaceRows {scenario} line={view.path} index={i} {floorM} up={gap} space={tools?.space} {onIntent} />
                  <JointPart {scenario} {view} {tree} {joint} up={gap} lossPsi={known ? loss : null} {onIntent} />
                {/if}
              {/if}
            </div>
          {/if}
        {/each}

        {#if count}
          {@const nozzleTarget = { kind: "nozzle" as const, id: scenario.nozzle.id! }}
          {@const rail = thickness(count - 1)}
          {#if missingAt(count)}{@render missingRows(count)}{/if}
          <div data-open={nozzleOpen || undefined}>
            <Row up={missingAt(count) ? 0 : rail} down={0} node={nozzleOpen ? "open" : "stop"} height={50}>
              <button type="button" class="end" data-tour="nozzle-row" aria-expanded={nozzleOpen} aria-label={nozzleOpen ? undefined : `${openEnd ? "Punta abierta" : "Pitón"} ${lineLabel}: ${nozzlePsi === null ? "sin lectura" : `${u.p(nozzlePsi, 0)} ${u.pressure}`}`} onclick={() => onSelect(nozzleTarget)}>
                <span class="name">{openEnd ? "Punta abierta" : "Pitón"}{#if lineLabel || (!openEnd && !scenario.nozzle.open)}<small>{[lineLabel, !openEnd && !scenario.nozzle.open ? "cerrado" : ""].filter(Boolean).join(", ")}</small>{/if}</span>
                {#if !nozzleOpen}<strong class="loss"><Digits text={nozzlePsi === null || !known ? "—" : u.p(nozzlePsi, 0)} /> {u.pressure}</strong>{/if}
              </button>
              {#if nozzleOpen && !openEnd}<button type="button" class="st-small" title={removal(nozzleTarget).label} onclick={() => remove(nozzleTarget)}><span>Quitar</span></button>{/if}
            </Row>
            {#if low}{@const rated = resolvedNozzle(scenario.sections, scenario.nozzle)}<Row water={nozzleOpen}><span class="st-warn why"><Icon name="warn" size={20} />{u.p(nozzlePsi, 0)} {u.pressure}, necesita {u.p(rated.ratedPressurePsi, 0)}. Da {u.q(nozzleFlow, 0)} {u.flow}, no {u.q(rated.ratedFlowGpm, 0)}</span></Row>
            {:else if result.state === "no-pressure"}<Row><span class="st-warn why"><Icon name="warn" size={20} />La bomba no llega hasta el punto más alto</span></Row>{/if}
            {#if nozzleOpen}<NozzlePart {scenario} {view} {tree} {floorM} {result} flowGpm={nozzleFlow} {nozzlePsi} inletLossPsi={known ? applianceLoss(count) : null} space={tools?.space} {onIntent} />{/if}
          </div>
        {:else}
          <Row height={60}><span class="why">Esta salida no tiene manguera. Elige una en Piezas y toca la salida donde va.</span></Row>
        {/if}
      </div>
      {#if portrait || landscape}{@render actions()}{/if}
      {@render rest?.()}
  {#snippet after()}
    {#if !portrait && !landscape}<div class="foot">{@render actions()}</div>{/if}
    {#if popup === "view" && tools}<ViewMenu {tools} hasSelection={selection !== null} {xray} {onXRay} {large} {onLarge} {signs} {onSigns} {comparing} {onCompare} onClose={closePopup} />
    {:else if popup === "pieces" && tools}<PieceMenu onPick={(piece) => { popup = null; tools.pick(piece); }} onClose={closePopup} />{/if}
  {/snippet}
</Shell>

<style>
  .route { padding: 2px 0 6px; }
  .foot { flex: none; padding: 10px 20px 20px; }
  .actions { display: flex; gap: 8px; }
  .route + .actions { padding: 8px var(--drawer-right) 14px var(--rail); }
  .actions .add { flex: 1; }
  .actions .st-pill { min-height: 48px; padding: 0 12px; }
  button.name.st-warn { align-items: center; }
  .end { flex: 1; display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 44px; padding: 0; border: 0; background: none; text-align: left; }
  .water { flex: 1; min-height: 44px; padding: 0; border: 0; background: none; text-align: left; font-size: 17px; }
  .sizes { font-weight: 600; }
</style>

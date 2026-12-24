<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import type { OutletReading } from "$lib/readings.ts";
  import { floorText } from "$lib/format/place.ts";
  import { branchesOf, resolvedNozzle, type Scenario } from "$hydraulics/scenario.ts";
  import type { Intent } from "../../../model/commands/intents.ts";
  import { pathKey } from "../../../model/document.ts";
  import { segmentAt, segmentEndElevation, type Junction } from "../../../model/line.ts";
  import Icon from "./Icon.svelte";
  import Row from "./Row.svelte";

  // One outlet of a bifurco or of the pump: whose line it is, what it gives,
  // and its own valve. Tapping another line's name follows that line.
  let { outlet, tree, outlets, floorM, up, gate, onIntent, onLine }: {
    outlet: Junction["outlets"][number];
    tree: Scenario;
    outlets: Record<string, OutletReading>;
    floorM: number;
    up: number;
    /** Show the valve; a closed part's side stop has only the name. */
    gate: boolean;
    onIntent: (intent: Intent) => void;
    onLine: (path: string[]) => void;
  } = $props();

  const segment = $derived(segmentAt(tree, outlet.path));
  const reading = $derived(outlets[pathKey(outlet.path)]);
  const floor = $derived(segment && !outlet.empty && !branchesOf(segment).length ? floorText(segmentEndElevation(segment), floorM) : null);
  const name = $derived(outlet.empty ? "Salida vacía" : `${outlet.name}${floor ? `, ${floor.toLowerCase()}` : ""}`);
  const opening = $derived((segment as { opening?: number } | undefined)?.opening ?? 1);
  const spilling = $derived(outlet.empty && outlet.open && (reading?.flowGpm ?? 0) > 0);
  const warns = $derived(spilling || (!!reading?.low && outlet.open && !outlet.empty));
  const says = $derived.by(() => {
    if (!outlet.open) return outlet.empty ? "cerrada" : "sin agua";
    if (reading?.isolated) return "sin conectar";
    if (!reading) return "";
    const flow = `${u.q(reading.flowGpm, 0)} ${u.flow}`;
    if (outlet.empty) return `${flow} al suelo`;
    if (reading.low && segment) return reading.nozzlePsi === null ? `${flow}, un pitón recibe poca presión` : `Da ${flow}, no ${u.q(resolvedNozzle(segment.sections, segment.nozzle).ratedFlowGpm, 0)}`;
    return reading.nozzlePsi === null ? flow : `${flow}, ${u.p(reading.nozzlePsi, 0)} ${u.pressure}`;
  });
</script>

<Row {up} side={outlet.active ? "own" : true} height={gate ? 54 : 48}>
  {#if outlet.active || outlet.empty}
    <span class="who" class:now={outlet.active}><b class="st-warn">{#if warns}<Icon name="warn" size={20} />{/if}{name}</b><small>{says}</small></span>
  {:else}
    <button type="button" class="who" aria-label={`Seguir ${name}: ${says}`} onclick={() => onLine(outlet.path)}><span class="st-warn">{#if warns}<Icon name="warn" size={20} />{/if}<u>{name}</u></span><small>{says}</small></button>
  {/if}
  {#if gate}<button type="button" class="st-pill" class:on={outlet.open && !spilling} class:fix={spilling} aria-pressed={outlet.open} aria-label={`Válvula de ${name}: ${outlet.open ? "abierta" : "cerrada"}`} onclick={() => onIntent({ kind: "toggle-gate", path: outlet.path })}>{!outlet.open ? "Cerrada" : opening < 1 ? `Al ${Math.round(opening * 100)} %` : "Abierta"}</button>{/if}
</Row>

<style>
  .who { display: grid; justify-items: start; align-content: center; gap: 2px; min-width: 0; min-height: 44px; padding: 5px 0; border: 0; background: none; text-align: left; font-size: 17px; }
  .who b, u { font-weight: 600; overflow-wrap: anywhere; }
  .now b { font-weight: 700; }
  u { text-underline-offset: 4px; text-decoration-thickness: 2px; }
  small { font-size: 14px; font-weight: 500; }
</style>

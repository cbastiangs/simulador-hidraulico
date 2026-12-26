<script lang="ts">
  import { reactionAt, type LineData } from "$hydraulics/scenario.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { Tank } from "$hydraulics/tank.ts";
  import { u } from "$lib/display-units.svelte.ts";
  import { deliveredFlow, enduranceLabel, isUnderRated } from "$lib/readings.ts";
  import Digits from "./drawer/Digits.svelte";
  import Icon from "./drawer/Icon.svelte";
  import { hoseFrictionPsi } from "../../model/selectors/xray.ts";
  import type { Selection } from "../../model/selection.ts";

  // The four reading cards (UX.md §6): the whole pump, then this line's nozzle,
  // friction and reaction, or the tank where the lay has one. A tap opens the
  // part it reads; it never edits. Amber means wrong, and says what.
  let {
    lineScenario,
    result,
    pumpResult,
    branched = false,
    line = null,
    totalFlow = null,
    tank = null,
    enduranceMin = null,
    selection = null,
    onSelect,
    onOpenTank,
    tankOpen = false,
    compact = false,
    short = false,
    changes = null,
  }: {
    lineScenario: LineData;
    result: SeriesResult;
    pumpResult: SeriesResult;
    branched?: boolean;
    line?: { name: string; color: string } | null;
    totalFlow?: number | null;
    tank?: Tank | null;
    enduranceMin?: number | null;
    selection?: Selection | null;
    /** The part a card reads, and which card it was. */
    onSelect: (s: Selection, card: number) => void;
    onOpenTank?: () => void;
    tankOpen?: boolean;
    /** A phone's width; `short` also a phone's height. */
    compact?: boolean;
    short?: boolean;
    /** While comparing: what each card changed since the saved lay. */
    changes?: readonly (string | null)[] | null;
  } = $props();

  const unavailable = $derived(pumpResult.pump?.pressurePsi === null && pumpResult.pump?.status !== "empty");
  const pumpPsi = $derived(pumpResult.pump ? pumpResult.pump.pressurePsi : lineScenario.source.pressurePsi);
  const pumpFlow = $derived(branched ? totalFlow : deliveredFlow(pumpResult));
  const hasLine = $derived(lineScenario.sections.length > 0);
  const openEnd = $derived(lineScenario.nozzle.design === "open-end");
  const flowing = $derived(hasLine && result.state === "flowing" && !unavailable);

  const nozzleFlow = $derived(flowing ? result.flowGpm : 0);
  const nozzlePsi = $derived(hasLine && !unavailable ? result.nozzlePressurePsi : null);
  const frictionPsi = $derived(hoseFrictionPsi(result));
  const frictionPct = $derived(
    (flowing || frictionPsi > 0) && !unavailable && pumpPsi !== null && pumpPsi > 0 ? Math.round((frictionPsi / pumpPsi) * 100) : null,
  );
  const reaction = $derived(
    hasLine && !unavailable
      ? reactionAt(lineScenario, { flowGpm: nozzleFlow, nozzlePressurePsi: nozzlePsi }, lineScenario.methodId)
      : null,
  );

  const low = $derived(flowing && isUnderRated(lineScenario.nozzle, result.state, nozzlePsi));
  const flowText = (q: number | null) => `${u.q(q, 0)} ${u.flow}`;

  /** The card reads at the nozzle, not at the outlet of the same name: it says so, and whose nozzle it is. */
  const nozzleWord = $derived(openEnd && hasLine ? "Punta" : "Pitón");
  const nozzleName = $derived(compact ? [nozzleWord, line?.name.match(/\d+$/)?.[0]].filter(Boolean).join(" ") : nozzleWord);
  const pumpSub = $derived.by(() => {
    if (pumpResult.pump?.status === "empty") return "tanque vacío";
    if (unavailable) return "sin equilibrio";
    if (pumpResult.pump?.status === "stopped") return "detenida";
    if (pumpResult.pump?.status === "limited") return `${flowText(pumpFlow)}, al límite`;
    return flowText(pumpFlow);
  });
  const nozzleSub = $derived.by(() => {
    if (!hasLine) return "sin línea";
    if (unavailable || result.state === "unbalanced") return "sin equilibrio";
    if (result.state === "isolated") return "sin agua";
    if (result.state === "no-pressure") return "no llega";
    if (result.state === "nozzle-closed") return "cerrado";
    return flowText(nozzleFlow);
  });

  const pumpWarn = $derived(unavailable || pumpResult.pump?.status === "limited" || pumpResult.pump?.status === "empty");
  const nozzleWarn = $derived(low || (hasLine && (unavailable || result.state === "isolated" || result.state === "no-pressure" || result.state === "unbalanced")));
  const showTank = $derived(tank !== null && !lineScenario.source.hydrant && !lineScenario.source.pool);
  const whole = (x: number) => String(Math.round(x));

  type Card = { name: string; value: string; unit: string; sub: string; on: boolean; warn: boolean; change?: string | null; open?: () => void };
  const cards = $derived<Card[]>([
    { name: "Bomba", value: unavailable ? "—" : u.p(pumpPsi, 0), unit: u.pressure, sub: pumpSub, on: selection?.kind === "pump", warn: pumpWarn, change: changes?.[0], open: () => onSelect({ kind: "pump" }, 0) },
    { name: nozzleName, value: nozzlePsi === null ? "—" : u.p(nozzlePsi, 0), unit: u.pressure, sub: line && !compact ? `${nozzleSub}, ${line.name}` : nozzleSub, on: selection?.kind === "nozzle", warn: nozzleWarn, change: changes?.[1], open: hasLine && lineScenario.nozzle.id ? () => onSelect({ kind: "nozzle", id: lineScenario.nozzle.id! }, 1) : undefined },
    { name: "Fricción", value: !hasLine || unavailable ? "—" : u.p(frictionPsi, 0), unit: u.pressure, sub: frictionPct === null ? "sin caudal" : compact ? `${frictionPct} %` : `${frictionPct} % de la bomba`, on: selection?.kind === "section", warn: false, change: changes?.[2], open: hasLine && lineScenario.sections[0].id ? () => onSelect({ kind: "section", id: lineScenario.sections[0].id! }, 2) : undefined },
    showTank && tank
      ? { name: "Tanque", value: whole(tank.remainingGal), unit: "gal", sub: tank.remainingGal === 0 ? "vacío" : pumpFlow === 0 ? "sin consumo" : enduranceMin !== null ? enduranceLabel(enduranceMin) : "—", on: tankOpen, warn: tank.remainingGal === 0, open: onOpenTank ?? (() => onSelect({ kind: "pump" }, 3)) }
      : { name: "Reacción", value: !hasLine || unavailable ? "—" : whole(flowing && reaction ? reaction.lbf : 0), unit: "lbf", sub: flowing && reaction ? `${whole(reaction.kgf)} kgf` : "0 kgf", on: false, warn: false, change: changes?.[3], open: hasLine && lineScenario.nozzle.id ? () => onSelect({ kind: "nozzle", id: lineScenario.nozzle.id! }, 3) : undefined },
  ]);
</script>

<section class="cards st" class:compact class:short class:comparing={changes !== null} aria-label="Lecturas clave">
  {#each cards as c, i (i)}
    <button type="button" class:on={c.on} class:warn={c.warn} disabled={!c.open} onclick={c.open}>
      <span class="name"><span>{c.name}</span>{#if c.warn}<Icon name="warn" size={short ? 15 : 18} />{/if}{#if c.change && !compact}<b class="change">{c.change}</b>{/if}</span>
      <strong><Digits text={c.value} /><em>{c.unit}</em></strong>
      <!-- It breaks at a comma, never inside a figure or a name. -->
      {#if c.change && short}<b class="change">{c.change}</b>{:else}<small>{#each c.sub.split(", ") as part, n (n)}{n ? ", " : ""}<span>{part}</span>{/each}</small>{/if}
      {#if compact && !short && c.change}<b class="change">{c.change}</b>{/if}
    </button>
  {/each}
</section>

<style>
  .cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); height: 86px; border: 2.5px solid var(--street-ink); border-radius: var(--cards-radius, 4px); overflow: hidden; }
  button { display: grid; grid-template: auto auto / auto minmax(0, 1fr); align-content: center; align-items: baseline; column-gap: 10px; min-width: 0; padding: 0 12px; border: 0; background: none; text-align: left; white-space: nowrap; }
  button + button { border-left: 2.5px solid var(--street-ink); }
  .cards button:disabled { opacity: 1; }
  .name { grid-column: 1 / -1; display: flex; align-items: center; gap: 5px; min-width: 0; overflow: hidden; font-size: 17px; font-weight: 600; }
  .name span { overflow: hidden; text-overflow: ellipsis; }
  .name :global(svg) { flex: none; }
  strong { font-size: 41px; font-weight: 700; line-height: 1; }
  em { margin-left: 5px; font-size: 21px; font-style: normal; font-weight: 600; }
  /* Two lines stand beside the number, on its foot. */
  small { align-self: last baseline; overflow: hidden; text-overflow: ellipsis; white-space: normal; font-size: 17px; font-weight: 500; }
  small span { white-space: nowrap; }
  .change { flex: none; padding: 1px 6px 0; border-radius: 3px; background: var(--street-ink); color: var(--street-sign); font-size: 0.94em; font-weight: 700; line-height: 1.2; white-space: nowrap; }
  .name .change { margin-left: auto; }
  .on .change { background: var(--street-sign); color: var(--street-ink); }
  .warn .change { background: var(--street-on-warn); color: var(--street-warn); }
  .on { background: var(--street-ink); color: var(--street-sign); }
  .warn { background: var(--street-warn); color: var(--street-on-warn); }
  .warn.on { box-shadow: inset 0 0 0 4px var(--street-ink); }
  .cards button:focus-visible { outline-offset: -4px; }
  @media (max-width: 1240px) {
    .cards:not(.compact) button { grid-template: auto auto auto / minmax(0, 1fr); padding: 0 10px; }
    .cards:not(.compact) strong { font-size: 34px; }
    .cards:not(.compact) em { font-size: 17px; }
    .cards:not(.compact) :is(.name, small) { font-size: 14px; }
  }
  .compact { height: 76px; }
  .compact button { grid-template: auto auto auto / minmax(0, 1fr); row-gap: 1px; padding: 0 7px; }
  .compact :is(.name, em, small) { font-size: 14px; }
  .compact strong { font-size: 26px; }
  .compact em { margin-left: 3px; }
  .compact .change { justify-self: start; padding-inline: 4px; font-size: 13px; }
  .compact.comparing:not(.short) { height: 96px; }
  .compact.comparing:not(.short) button { grid-template-rows: auto auto auto 18px; }
  /* A landscape phone: the detail goes beside the name. */
  .short { height: 50px; }
  .short button { grid-template: auto auto / minmax(0, 1fr) auto; column-gap: 4px; padding: 0 6px; }
  .short .name { grid-area: 1 / 1; }
  .short small { grid-area: 1 / 2; }
  .short strong { grid-area: 2 / 1 / 3 / 3; }
  .short strong { font-size: 21px; }
  .short .change { grid-area: 1 / 2; justify-self: end; font-size: 12px; }
</style>

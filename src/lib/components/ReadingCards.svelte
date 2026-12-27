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

  // Each card lays itself out by its own width: what goes with the figure
  // stands beside it where both fit whole, and under it where they do not.
  /** About how wide some words are, in ems: an "m" or a digit takes more room than an "i". */
  const ems = (words: string) => [...words].reduce((sum, c) => sum + (/[ijlí.,\s]/.test(c) ? 0.27 : /[frt/]/.test(c) ? 0.36 : /[mM—]/.test(c) ? 0.95 : /\d/.test(c) ? 0.61 : 0.55), 0);
  /** The board as drawn, px; 0 before that. */
  let width = $state(0);
  const card = $derived(width / cards.length - 2.5);
  const pad = $derived(short ? 5 : card > 84 ? 7 : 5);
  /** The longest figure and unit set the size for all: a full tank's, so it does not grow as the water goes. */
  const longest = $derived(Math.max(...cards.map((c) => ems(c.value)), showTank && tank ? ems(whole(tank.capacityGal)) : 0));
  const unitPx = $derived(Math.max(...cards.map((c) => 14 * ems(c.unit))));
  const beside = $derived((card - 2 * pad - 4 - unitPx) / longest);
  /** No room beside the figure even at its smallest: on a phone every unit goes under it, and the board is a line taller. */
  const under = $derived(compact && width > 0 && beside < (short ? 15 : 17));
  const figure = $derived(!width ? (short ? 21 : 26) : Math.min(short ? 21 : 26, under ? (card - 2 * pad) / longest : beside));
  /** A narrower card on a computer: what goes with the figure stands under it. */
  const stacked = $derived(!compact && width > 0 && card <= (cards.some((c) => c.value.length > 3) ? 276 : 250));
  /** The words under a figure get a little smaller to stay whole on their line. */
  const wordsPx = (text: string, most: number) => (width ? Math.max(11, Math.min(most, (card - 2 * (compact ? pad : 10)) / ems(text))) : most);
</script>

<section class="cards st" class:compact class:short class:under class:stacked class:comparing={changes !== null} aria-label="Lecturas clave" bind:clientWidth={width} style:--pad={`${pad}px`} style:--figure={`${figure.toFixed(1)}px`}>
  {#each cards as c, i (i)}
    <button type="button" class:on={c.on} class:warn={c.warn} disabled={!c.open} onclick={c.open}>
      <span class="in">
        <span class="name" style:font-size={compact ? `${wordsPx(c.name + (c.warn ? "mi" : ""), short ? 13 : 14)}px` : undefined}><span>{c.name}</span>{#if c.warn}<Icon name="warn" size={short ? 13 : compact ? 15 : 18} />{/if}{#if c.change && !compact}<b class="change">{c.change}</b>{/if}</span>
        <strong><Digits text={c.value} /><em>{c.unit}</em></strong>
        <!-- It breaks at a comma or after a percentage, never inside a figure or a name. -->
        {#if c.change && short}<b class="change">{c.change}</b>{:else}<small style:font-size={compact || stacked ? `${wordsPx(c.sub, short ? 13 : 14)}px` : undefined}>{#each c.sub.match(/[^,%]+[,%]?/g) ?? [] as part, n (n)}{n ? " " : ""}<span>{part.trim()}</span>{/each}</small>{/if}
        {#if compact && !short && c.change}<b class="change">{c.change}</b>{/if}
      </span>
    </button>
  {/each}
</section>

<style>
  .cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); height: 86px; border: 2.5px solid var(--street-ink); border-radius: var(--cards-radius, 4px); overflow: hidden; }
  button { display: grid; align-items: center; min-width: 0; padding: 0; border: 0; background: none; text-align: left; white-space: nowrap; }
  button + button { border-left: 2.5px solid var(--street-ink); }
  .in { display: grid; grid-template: auto auto / auto minmax(0, 1fr); align-items: baseline; column-gap: 10px; min-width: 0; padding: 0 12px; }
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
  /* A narrower card on a computer: what goes with the figure stands under it. */
  .stacked .in { grid-template: auto auto auto / minmax(0, 1fr); padding: 0 10px; }
  .stacked strong { font-size: 34px; }
  .stacked em { font-size: 17px; }
  .stacked :is(.name, small) { font-size: 14px; }
  .stacked small { white-space: nowrap; }
  .compact { height: auto; min-height: 76px; }
  .compact .in { grid-template: auto auto auto / minmax(0, 1fr); row-gap: 1px; padding: 0 var(--pad); }
  .compact :is(.name, small) { font-size: 14px; }
  .compact .name { gap: 2px; }
  .compact strong { font-size: var(--figure); }
  .compact em { margin-left: 3px; font-size: 14px; }
  .under .in { padding-block: 5px; }
  .under strong { display: grid; }
  .under em { margin: 0; line-height: 1.2; }
  .compact .change { justify-self: start; padding-inline: 4px; font-size: 13px; }
  .compact.under .change { padding-inline: 2px; font-size: 12px; }
  .compact.comparing:not(.short) { min-height: 96px; }
  .compact.comparing:not(.short) .in { grid-template-rows: auto auto auto 18px; }
  /* A phone on its side: the same three lines in less height. */
  .short { min-height: 60px; }
  .short .in { row-gap: 0; }
  .short .change { font-size: 12px; }
  .short .warn.on { box-shadow: inset 0 0 0 2px var(--street-ink); }
</style>

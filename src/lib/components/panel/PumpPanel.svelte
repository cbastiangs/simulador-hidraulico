<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { sizeLabel } from "$lib/names.ts";
  import { outletPart, type PanelOutlet, type PanelPart, type PanelWater } from "$lib/pump-panel.ts";
  import type { Scenario } from "$hydraulics/scenario.ts";
  import type { Tank } from "$hydraulics/tank.ts";
  import type { Intent } from "../../../model/commands/intents.ts";
  import Digits from "../drawer/Digits.svelte";
  import Icon from "../drawer/Icon.svelte";
  import Dial from "./Dial.svelte";
  import Lever from "./Lever.svelte";
  import SourcePicture from "./SourcePicture.svelte";

  // The truck's panel up close (UX.md §6, "Panel de bomba"): the water comes in
  // at the left, the pump raises it, and each outlet has its gauge, its lever
  // and its plate. A gauge opens its part in the list; only a lever changes something.
  let { tree, outlets, water, dischargePsi, idealPsi, flowGpm, tank, open, compact = null, scrolls = false, onOpen, onIntent }: {
    tree: Scenario;
    outlets: PanelOutlet[];
    water: PanelWater;
    dischargePsi: number | null;
    idealPsi: number | null;
    flowGpm: number | null;
    tank: Tank | null;
    open: PanelPart | null;
    /** A phone: the dials' plates go beside them and the outlets show only their number. */
    compact?: "portrait" | "landscape" | null;
    /** It moves under a finger, so a lever is not taken by one that only scrolls. */
    scrolls?: boolean;
    /** `taken`: by its lever, which opens the part and never closes it. */
    onOpen: (part: PanelPart, taken?: boolean) => void;
    onIntent: (intent: Intent) => void;
  } = $props();

  const dry = $derived(tank?.remainingGal === 0);
  const live = $derived((dischargePsi ?? 0) > 0);
  const single = $derived(!outlets.length);
  const flowText = (q: number | null) => `${u.q(q, 0)} ${u.flow}`;
  const size = $derived(tree.source.outletSizeIn ?? tree.sections[0]?.diameterIn);
</script>

{#snippet plate(text: string, unit: string, on: boolean, warn: boolean)}
  <span class="plate" class:on class:warn>{#if warn}<Icon name="warn" size={compact ? 16 : 20} />{/if}<Digits {text} />{#if unit}<small>{unit}</small>{/if}</span>
{/snippet}

<!-- The pipe that goes down from the pump, and the only outlet of a truck with none described. -->
{#snippet below()}
  <span class="drop" class:live aria-hidden="true"></span>
  {#if single}<span class="tag only">Salida{size ? ` de ${sizeLabel(size)}` : ""}, {flowText(flowGpm)}</span>{/if}
{/snippet}

<!-- The lines an outlet feeds, with their colours on the street. -->
{#snippet dots(colors: string[])}{#each colors as color, i (i)}<i class="dot" style:background={color} aria-hidden="true"></i>{/each}{/snippet}

<section class={["steel st", compact]} class:single aria-label="Panel de bomba">
  {#if !compact}{#each ["tl", "tr", "bl", "br"] as c (c)}<span class={["bolt", c]} aria-hidden="true"></span>{/each}{/if}
  <div class="big">
    {#if !compact}
      <button type="button" class="source" aria-label={`${water.name}${water.value ? ` ${water.value} ${water.unit}` : ""}: abrir Agua`} aria-pressed={open === "water"} onclick={() => onOpen("water")}>
        <span class="picture"><SourcePicture kind={water.kind} level={tank ? tank.remainingGal / tank.capacityGal : 1} liftM={tree.source.pool?.liftM} /></span>
        <span class="tag">{water.name}{#if water.value}<small>{water.value} {water.unit}</small>{/if}</span>
      </button>
      <span class="pipe" class:dry aria-hidden="true"></span>
    {/if}
    <button type="button" class="gauge" aria-label={`Admisión ${water.intake} ${water.intakeUnit}: abrir Agua`} aria-pressed={open === "water"} onclick={() => onOpen("water")}>
      <span class="title">Admisión</span><span class="dial"><Dial kind="intake" psi={water.intakePsi} /></span>{@render plate(water.intake, water.intakeUnit, open === "water", !!water.warn)}
    </button>
    <span class="pipe" class:dry aria-hidden="true"></span>
    <button type="button" class="gauge out-gauge" aria-label={`Descarga ${u.p(dischargePsi, 0)} ${u.pressure}: abrir Bomba`} aria-pressed={open === "pump"} onclick={() => onOpen("pump")}>
      <span class="title">Descarga</span><span class="dial"><Dial kind="discharge" psi={dischargePsi} {idealPsi} />{#if compact}{@render below()}{/if}</span>{@render plate(u.p(dischargePsi, 0), u.pressure, open === "pump", dischargePsi === null)}
      {#if !compact}{@render below()}{/if}
    </button>
  </div>
  {#if !single}
    <div class="manifold" class:live aria-hidden="true"></div>
    <div class="bank" style:--n={outlets.length}>
      {#each outlets as o (o.id)}
        {@const part = outletPart(o.id)}
        {@const warn = !!o.low || o.spilling}
        <div class="outlet" class:live={live && o.opening > 0} class:sel={open === part}>
          <button type="button" class="gauge" aria-label={`${o.number} ${o.name}: ${o.opening ? `${u.p(o.psi, 0)} ${u.pressure}, ${flowText(o.flowGpm)}` : "cerrada"}. Abrir en la lista`} aria-pressed={open === part} onclick={() => onOpen(part)}>
            <span class="dial"><Dial kind="outlet" psi={o.psi} /></span>{@render plate(o.opening ? u.p(o.psi, 0) : "—", compact ? "" : u.pressure, open === part, warn && !compact)}
          </button>
          <Lever opening={o.opening} label={`Válvula ${o.number}, ${o.name}`} color={o.colors.length === 1 ? o.colors[0] : undefined} {scrolls} onset={(opening) => onIntent({ kind: "set-gate-opening", path: [o.id], opening })} ongrab={() => onOpen(part, true)} />
          {#if compact}<span class="tag" class:warn>{@render dots(o.colors)}{o.number}</span>
          {:else}<button type="button" class="tag" tabindex="-1" aria-hidden="true" onclick={() => onOpen(part)}>{@render dots(o.colors)}{o.number} {o.name}<small>{sizeLabel(o.sizeIn)}{o.opening ? `, ${flowText(o.flowGpm)}` : ""}</small></button>{/if}
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  .steel { position: relative; flex: 1 0 auto; min-height: 560px; display: flex; flex-direction: column; padding: 20px 26px 18px; border-top: 3px solid var(--street-ink); background: var(--steel); overflow: hidden; container-type: size; }
  .bolt { position: absolute; width: 11px; height: 11px; border-radius: 50%; background: var(--steel-dark); box-shadow: inset 0 0 0 2px var(--steel-line); }
  .tl { left: 9px; top: 9px; } .tr { right: 9px; top: 9px; } .bl { left: 9px; bottom: 9px; } .br { right: 9px; bottom: 9px; }

  /* The water's way in and up: source, intake, discharge. */
  .big, .bank { --mini: min(96px, 10.6cqw, 15cqh); --lever: clamp(62px, 16cqh, 104px); }
  .big { --dial: min(236px, 25cqw, 100cqh - 228px - var(--mini) - var(--lever)); --pipe: clamp(30px, 8cqw, 120px); flex: 1; min-height: 0; display: grid; grid-template: auto var(--dial) auto / auto var(--pipe) auto var(--pipe) auto; justify-content: center; align-content: center; row-gap: 6px; overflow: clip; }
  .single .big { --dial: min(300px, 27cqw, 56cqh); overflow: visible; padding-bottom: 60px; }
  .big > button { position: relative; z-index: 1; grid-row: 1 / 4; display: grid; grid-template-rows: subgrid; justify-items: center; }
  .gauge, .source { padding: 0; border: 0; background: none; }
  .title { font-weight: 700; }
  .big .dial { width: var(--dial); height: var(--dial); }
  .source .picture { grid-row: 2; width: calc(var(--dial) * 0.62); height: calc(var(--dial) * 0.86); align-self: center; }
  .source .tag { grid-row: 3; align-self: center; max-width: none; white-space: nowrap; }
  .pipe { grid-row: 2; align-self: center; height: 22px; margin: 0 -8px; border-block: 3px solid var(--street-ink); background: var(--street-water); }
  .pipe.dry { background: var(--steel-dark); }
  .plate { display: flex; align-items: baseline; gap: 6px; padding: 3px 12px 2px; border: 2.5px solid var(--street-ink); border-radius: 4px; background: var(--street-sign); font-size: 26px; font-weight: 700; line-height: 1.1; white-space: nowrap; }
  .plate small { font-size: 16px; font-weight: 600; }
  .plate :global(svg) { align-self: center; }
  .plate.on { background: var(--street-ink); color: var(--street-sign); }
  .plate.warn { background: var(--street-warn); color: var(--street-on-warn); border-color: var(--street-on-warn); }
  .plate.warn.on { box-shadow: 0 0 0 3px var(--street-ink); }
  .drop { position: absolute; z-index: -1; left: 50%; top: 100%; width: 22px; height: 100cqh; margin-left: -11px; border-inline: 3px solid var(--street-ink); background: var(--steel-dark); }
  .drop.live, .manifold.live { background: var(--street-hose); }
  .single .drop { height: 40px; }
  .tag { padding: 4px 8px 3px; border: 0; border-radius: 3px; background: var(--gauge-black); color: #fff; font-size: 14px; font-weight: 600; line-height: 1.15; text-align: center; max-width: calc(100% - 8px); overflow-wrap: anywhere; }
  .tag small { display: block; font-size: 14px; font-weight: 500; opacity: 0.85; }
  .dot { display: inline-block; width: 10px; height: 10px; margin-right: 5px; border: 1.5px solid #fff; border-radius: 50%; }
  .tag.only { position: absolute; top: calc(100% + 34px); left: 50%; transform: translateX(-50%); max-width: none; white-space: nowrap; }

  .manifold { flex: none; height: 22px; margin: 0 6px; border: 3px solid var(--street-ink); border-radius: 4px; background: var(--steel-dark); }
  .bank { flex: none; display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); }
  .outlet { --stub: var(--steel-dark); position: relative; display: grid; justify-items: center; align-content: start; gap: 7px; padding-top: 14px; min-width: 0; }
  .outlet.live { --stub: var(--street-hose); }
  .outlet::before { content: ""; position: absolute; left: 50%; top: -3px; width: 16px; height: 24px; margin-left: -8px; border-inline: 3px solid var(--street-ink); background: var(--stub); }
  .outlet .gauge { position: relative; display: grid; justify-items: center; gap: 3px; min-width: 44px; }
  .outlet .dial { width: var(--mini); height: var(--mini); }
  .outlet .plate { padding: 2px 8px 1px; font-size: 21px; }
  .outlet .plate small { font-size: 14px; }
  button.tag { min-height: 44px; }
  .sel .tag { outline: 3px solid var(--street-ink); outline-offset: 2px; }
  @media (max-width: 1240px) {
    .steel:not(.portrait, .landscape) { padding: 14px 8px 12px; }
    .steel:not(.portrait, .landscape) .outlet .plate { font-size: 17px; padding: 2px 5px 1px; }
    .steel:not(.portrait, .landscape) .outlet .tag { max-width: 100%; padding: 4px 2px 3px; letter-spacing: -0.2px; }
  }

  /* A phone: the plate beside its dial, and only numbers under the levers. */
  .portrait, .landscape { container-type: inline-size; flex: none; min-height: 0; padding: 10px 4px 8px; }
  .portrait { border-bottom: 3px solid var(--street-ink); }
  .landscape { flex: 1 0 auto; justify-content: center; padding: 6px 6px 4px; }
  :is(.portrait, .landscape) .big { --dial: min(84px, 22cqw); flex: none; display: flex; align-items: center; padding-bottom: 14px; }
  .landscape .big { --dial: 70px; padding-bottom: 10px; }
  /* Where there is no room for all of it, the dials are what gets smaller. */
  :is(.portrait, .landscape) .big > button { flex: 0 1 auto; min-width: 0; display: grid; grid-template: auto auto / minmax(40px, var(--dial)) auto; column-gap: 7px; row-gap: 3px; align-content: center; justify-items: start; }
  :is(.portrait, .landscape) .big .dial { grid-area: 1 / 1 / 3 / 2; position: relative; align-self: center; width: 100%; height: auto; aspect-ratio: 1; }
  :is(.portrait, .landscape) .title { align-self: end; font-size: 14px; }
  :is(.portrait, .landscape) .big .plate { align-self: start; padding: 2px 7px 1px; font-size: 21px; gap: 4px; }
  :is(.portrait, .landscape) .big .plate small { font-size: 14px; }
  :is(.portrait, .landscape) .pipe { flex: none; width: 14px; height: 14px; margin: 0 -1px; }
  .landscape .pipe { flex: 0 100 56px; min-width: 14px; }
  :is(.portrait, .landscape) .drop { width: 14px; margin-left: -7px; top: calc(100% - 2px); }
  :is(.portrait, .landscape).single .big { padding-bottom: 38px; }
  :is(.portrait, .landscape).single .drop { height: 18px; }
  :is(.portrait, .landscape) .tag.only { top: calc(100% + 12px); }
  :is(.portrait, .landscape) .manifold { height: 14px; margin: 0 2px; }
  :is(.portrait, .landscape) .bank { --mini: 44px; --lever: 84px; }
  .landscape .bank { --lever: 56px; }
  :is(.portrait, .landscape) .outlet { gap: 5px; padding-top: 10px; }
  .landscape .outlet { gap: 4px; padding-top: 8px; }
  :is(.portrait, .landscape) .outlet::before { width: 10px; height: 14px; margin-left: -5px; }
  :is(.portrait, .landscape) .outlet .plate { padding: 1px 4px 0; border-width: 2px; border-radius: 3px; font-size: 17px; }
  :is(.portrait, .landscape) .outlet .tag { padding: 3px 7px 2px; }
  .tag.warn { background: var(--street-warn); color: var(--street-on-warn); }
</style>

<script lang="ts">
  import { resolve } from "$app/paths";
  import { feetToMeters, metersToFeet, METERS_PER_FOOT } from "$hydraulics/units.ts";
  import { u } from "$lib/display-units.svelte.ts";
  import type { Lang } from "$lib/operator-text.ts";
  import { addressOfLay, hoseOf, LINE_HOSES, LINE_NOZZLES, sumOf } from "$lib/ready-lay.ts";
  import Round from "../drawer/Round.svelte";

  // What one line asks of the pump, with the sum written out (UX.md §13).
  let { lang = "es" }: { lang?: Lang } = $props();
  const T = {
    es: { nozzle: "Pitón", hose: "Manguera", length: "Largo", height: "Altura del pitón", above: "sobre la bomba", less: "Menos", more: "Más", pump: "Presión de bomba", atNozzle: "Pitón", friction: "Fricción", rise: "Altura", flow: "Caudal", reaction: "Reacción", open: "Abrir en el simulador", fog: "Neblina", solid: "Chorro sólido", tip: "boquilla", over: "Es más de 250 psi: una manguera más ancha o más corta baja la fricción.", sum: "La suma", name: "Línea de la calculadora" },
    en: { nozzle: "Nozzle", hose: "Hose", length: "Length", height: "Nozzle elevation", above: "above the pump", less: "Less", more: "More", pump: "Pump discharge pressure", atNozzle: "Nozzle", friction: "Friction loss", rise: "Elevation", flow: "Flow", reaction: "Nozzle reaction", open: "Open in the simulator (Spanish)", fog: "Fog", solid: "Smooth bore", tip: "tip", over: "That is over 250 psi: a larger or shorter hose brings friction down.", sum: "The math", name: "Calculator line" },
  };
  const t = $derived(T[lang]);
  const feet = $derived(lang === "en" || u.length === "ft");
  const TIPS: Record<string, string> = { "smooth-bore-7-8": "7/8″", "smooth-bore-15-16": "15/16″", "smooth-bore-1": "1″", "smooth-bore-1-1-8": "1⅛″" };

  let nozzleId = $state<string>("combination-selectable");
  let hoseId = $state<string>("1-3/4");
  /** Hose comes in 15 m lengths, or 50 ft: counted in those, so neither unit shows a leftover. */
  let lengths = $state(4);
  let floors = $state(0);
  const lengthM = $derived(lengths * (feet ? feetToMeters(50) : 15));
  const heightM = $derived(floors * (feet ? feetToMeters(10) : 3));
  const line = $derived({ nozzleId, hoseId, lengthM, heightM });
  const sum = $derived(sumOf(line));

  const sizeOf = (id: string) => hoseOf(id).diameter.replace("-1/2", "½").replace("-3/4", "¾").replace('"', "″");
  const nozzleName = (id: string) => {
    const { flowGpm, nozzlePsi } = sumOf({ nozzleId: id, hoseId, lengthM: 1, heightM: 0 });
    return `${TIPS[id] ? `${t.solid}, ${t.tip} ${TIPS[id]}` : t.fog}: ${u.q(flowGpm, 0)} ${u.flow}, ${u.p(nozzlePsi, 0)} ${u.pressure}`;
  };
  const hundreds = $derived(metersToFeet(lengthM) / 100);
  const move = (what: "lengths" | "floors", by: number) => {
    if (what === "lengths") lengths = Math.min(20, Math.max(1, lengths + by));
    else floors = Math.min(10, Math.max(-3, floors + by));
  };
  const distance = (m: number) => (feet ? `${Math.round(m / METERS_PER_FOOT)} ft` : `${Math.round(m)} m`);
</script>

<div class="calc">
  <div class="asks">
    <label>{t.nozzle}<select bind:value={nozzleId}>{#each LINE_NOZZLES as id (id)}<option value={id}>{nozzleName(id)}</option>{/each}</select></label>
    <fieldset><legend>{t.hose}</legend>
      {#each LINE_HOSES as id (id)}<button type="button" class="st-pill" class:on={hoseId === id} aria-pressed={hoseId === id} onclick={() => (hoseId = id)}>{sizeOf(id)}</button>{/each}
    </fieldset>
    <div class="step" role="group" aria-label={t.length}><span>{t.length}</span><Round icon="minus" label={`${t.length}: ${t.less}`} disabled={lengths <= 1} onpress={() => move("lengths", -1)} /><b aria-live="polite">{distance(lengthM)}</b><Round icon="plus" label={`${t.length}: ${t.more}`} disabled={lengths >= 20} onpress={() => move("lengths", 1)} /></div>
    <div class="step" role="group" aria-label={t.height}><span>{t.height}<small>{t.above}</small></span><Round icon="minus" label={`${t.height}: ${t.less}`} disabled={floors <= -3} onpress={() => move("floors", -1)} /><b aria-live="polite">{distance(heightM)}</b><Round icon="plus" label={`${t.height}: ${t.more}`} disabled={floors >= 10} onpress={() => move("floors", 1)} /></div>
  </div>
  <div class="answer">
    <h2>{t.pump}</h2>
    <p class="big" aria-live="polite">{u.p(sum.pumpPsi, 0)} <small>{u.pressure}</small></p>
    <dl>
      <div><dt>{t.atNozzle}</dt><dd>{u.p(sum.nozzlePsi, 0)} {u.pressure}</dd></div>
      <div><dt>{t.friction}</dt><dd>{u.p(sum.frictionPsi, 0)} {u.pressure}</dd></div>
      <div><dt>{t.rise}</dt><dd>{u.p(sum.heightPsi, 0)} {u.pressure}</dd></div>
      <div class="apart"><dt>{t.flow}</dt><dd>{u.q(sum.flowGpm, 0)} {u.flow}</dd></div>
      <div><dt>{t.reaction}</dt><dd>{lang === "en" ? `${sum.reaction.lbf.toFixed(0)} lbf` : `${sum.reaction.kgf.toFixed(0)} kg`}</dd></div>
    </dl>
    {#if sum.pumpPsi > 250}<p>{t.over}</p>{/if}
    <p class="sum"><b>{t.sum}.</b> {t.friction}: {hoseOf(hoseId).frictionCoefficient} × ({sum.flowGpm.toFixed(0)}/100)² × {hundreds.toFixed(2)} = {sum.frictionPsi.toFixed(0)} psi. {t.pump}: {sum.nozzlePsi.toFixed(0)} + {sum.frictionPsi.toFixed(0)} {sum.heightPsi < 0 ? "−" : "+"} {Math.abs(sum.heightPsi).toFixed(0)} = {sum.pumpPsi.toFixed(0)} psi.</p>
    <a class="st-pill on" href={resolve("/") + addressOfLay(line, t.name).slice(1)} data-sveltekit-reload>{t.open}</a>
  </div>
</div>

<style>
  .calc { display: grid; border: 3px solid var(--street-ink); border-radius: 6px; }
  .asks, .answer { padding: 14px; }
  .asks { display: grid; align-content: start; gap: 14px; }
  .answer { border-top: 3px solid var(--street-ink); }
  label { display: grid; gap: 5px; font-weight: 700; }
  select { width: 100%; min-width: 0; min-height: 48px; padding: 0 8px; border: 3px solid var(--street-ink); border-radius: 5px; background: var(--street-sign); font-size: 17px; font-weight: 600; text-overflow: ellipsis; }
  fieldset { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; border: 0; }
  legend { padding: 0 0 5px; font-weight: 700; }
  fieldset .st-pill { min-width: 62px; min-height: 44px; }
  .step { display: flex; align-items: center; gap: 8px; }
  .step span { flex: 1; font-weight: 700; line-height: 1.15; }
  .step small { display: block; font-size: 15px; font-weight: 500; }
  .step b { min-width: 74px; font-size: 21px; text-align: center; font-variant-numeric: tabular-nums; }
  .answer h2 { margin: 0; font-size: 19px; }
  .answer .big { margin: 0 0 6px; font-size: 54px; font-weight: 700; line-height: 1.05; font-variant-numeric: tabular-nums; }
  .big small { font-size: 24px; font-weight: 600; }
  dl { margin: 0 0 12px; }
  dl div { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1.5px solid color-mix(in srgb, var(--street-ink) 22%, transparent); }
  dl .apart { margin-top: 10px; }
  dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; }
  .answer .sum { font-size: 16px; }
  @media (min-width: 720px) {
    .calc { grid-template-columns: 1fr 1fr; }
    .answer { border-top: 0; border-left: 3px solid var(--street-ink); }
  }
</style>

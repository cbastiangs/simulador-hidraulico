<script lang="ts">
  import type { CanvasTools } from "$lib/canvas/tools.ts";
  import Icon from "./Icon.svelte";
  import Round from "./Round.svelte";

  // `Vista` (UX.md §6): how the street is drawn. Nothing here changes a number.
  // In 3D (§11) it has the places to look from, and drops what only the side
  // view can do.
  let { tools, hasSelection, xray, onXRay, large, onLarge, signs, onSigns, comparing, onCompare, onClose }: {
    tools: CanvasTools;
    hasSelection: boolean;
    xray: boolean;
    onXRay: () => void;
    large: boolean;
    onLarge: () => void;
    signs: boolean;
    onSigns: () => void;
    comparing: boolean;
    onCompare: () => void;
    onClose: () => void;
  } = $props();
  let heading: HTMLHeadingElement | undefined = $state();
  $effect(() => heading?.focus({ preventScroll: true }));
</script>

{#snippet toggle(label: string, hint: string, on: boolean, flip: () => void)}
  <div class="vr">
    <span class="label">{label}{#if hint}<small>{hint}</small>{/if}</span>
    <button type="button" class="st-pill" class:on aria-pressed={on} aria-label={`${label}: ${on ? "sí" : "no"}`} onclick={flip}>{on ? "Sí" : "No"}</button>
  </div>
{/snippet}

<section class="popup" data-over aria-labelledby="vista-title">
  <header><h2 id="vista-title" tabindex="-1" bind:this={heading}>Vista</h2><button type="button" class="st-icon" aria-label="Cerrar Vista" onclick={onClose}><Icon name="close" size={24} /></button></header>
  <div class="vr">
    <span class="label">Acercar</span>
    <div class="zoom"><Round icon="minus" label="Alejar" hold onpress={() => tools.zoomBy(1 / 1.25)} /><b>{tools.zoomPct} %</b><Round icon="plus" label="Acercar" hold onpress={() => tools.zoomBy(1.25)} /></div>
  </div>
  <div class="vr">
    <button type="button" class="st-pill" onclick={() => tools.showWhole()}>Ver todo</button>
    <button type="button" class="st-pill" disabled={!hasSelection} title={hasSelection ? undefined : "Primero toca una parte"} onclick={() => tools.showSelection()}>Ver lo elegido</button>
  </div>
  {#if tools.space}
    <div class="places" role="group" aria-labelledby="vista-places">
      <span class="label" id="vista-places">Mirar desde</span>
      {#each tools.space.places as p (p.name)}<button type="button" class="st-pill" onclick={p.go}>{p.name}</button>{/each}
    </div>
  {/if}
  {@render toggle("Seguir lo elegido", "", tools.following, () => (tools.following = !tools.following))}
  {@render toggle("Letreros de presión", signs ? "" : "quedan los de aviso", signs, onSigns)}
  {#if !tools.space}
    {@render toggle("Rayos X", "presión en cada punto", xray, onXRay)}
    {@render toggle("Equipo grande", "dibujo fuera de escala", large, onLarge)}
    {@render toggle("Altura al doble", "estira el dibujo hacia arriba", tools.doubled ?? false, () => (tools.doubled = !tools.doubled))}
  {/if}
  <div class="vr">
    <span class="label">Comparar<small>{comparing ? "con la tendida guardada" : "con la tendida de ahora"}</small></span>
    <button type="button" class="st-pill" class:on={comparing} aria-pressed={comparing} onclick={onCompare}>{comparing ? "Quitar" : "Guardar"}</button>
  </div>
</section>

<style>
  h2 { outline: none; }
  .vr { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 52px; }
  .places { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 6px 0; }
  .places .label { grid-column: 1 / -1; }
  .zoom { display: flex; align-items: center; gap: 6px; }
  .zoom b { min-width: 58px; text-align: center; }
</style>

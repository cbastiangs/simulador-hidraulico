<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { jointName } from "$lib/names.ts";
  import { METHODS, type FittingKind } from "$hydraulics/references.ts";
  import { isAuto, joints, type LineData } from "$hydraulics/scenario.ts";
  import type { Junction } from "../../model/line.ts";

  // A joint's fittings (UX.md §2 "Fittings"): the adapter its coupling sizes
  // need. Shown on the canvas toolbar and in the inspector.
  let {
    scenario,
    joint,
    junctions = [],
    onToggle,
    titled = true,
    flowGpm = 0,
  }: {
    scenario: LineData;
    joint: number;
    junctions?: readonly Junction[];
    onToggle: (kind: FittingKind) => void;
    /** False where a header above already names the coupling. */
    titled?: boolean;
    /** Local solved flow; null when no operating point is available. */
    flowGpm?: number | null;
  } = $props();

  const j = $derived(joints(scenario)[joint]);
  const last = $derived(scenario.sections.length);
  /** Inner couplings carry their sizes in the name; the ends show them beside it. */
  const end = $derived(joint === 0 || joint === last);
  const size = (d: number) => `${d.toString().replace(".5", "½").replace(".75", "¾")}″`;
  const place = $derived(jointName(scenario, joint, junctions));
  const adapterName = $derived(
    j.upIn === undefined || j.downIn === undefined ? "Adaptador" : j.downIn < j.upIn ? "Reducción" : "Ampliación",
  );
  const hasAdapter = $derived(j.auto || j.placed.includes("adapter"));
  const method = $derived(METHODS[scenario.methodId]);
</script>

<div class="joint">
  {#if titled}
  <div class="title">
    <b>{place}</b>
    {#if end && j.upIn !== undefined && j.downIn !== undefined}<span>{size(j.upIn)} → {size(j.downIn)}</span>{/if}
  </div>
  {/if}

  {#if j.mismatch}
    {#if j.missing}
      <p class="missing" role="alert">Falta {adapterName.toLowerCase()} {size(j.upIn!)} → {size(j.downIn!)}: la línea no está conectada.</p>
    {/if}
    <button
      type="button"
      class:on={hasAdapter}
      aria-pressed={hasAdapter}
      disabled={isAuto(scenario)}
      onclick={() => onToggle("adapter")}
    >
      {hasAdapter ? "✓ " : "+ "}{adapterName} {size(j.upIn!)} → {size(j.downIn!)}{isAuto(scenario) ? " · automática" : ""}
    </button>
  {:else}
    <p class="note">Mismo acople a ambos lados: no hace falta adaptador.</p>
  {/if}

  <!-- No valve toggle (owner, 2026-10-16): an always-open valve only adds loss, and a valve is a kind of coupling, chosen as one when the picker exists. A document that already has one can still drop it. -->
  {#if j.placed.includes("valve")}
    <button type="button" class="on" onclick={() => onToggle("valve")}>✓ Válvula en línea (abierta) · quitar</button>
  {/if}

  <p class="note">
    {#if method.fittingLossPsi}
      Pérdida: {u.p(method.fittingLossPsi.adapter)} {u.pressure} fija mientras fluye (CGBVP p. 45).
    {:else if method.fittingStep}
      {@const s = method.fittingStep}
      Pérdida: 0 {u.pressure} hasta {u.q(s.aboveGpm)} {u.flow}; {u.p(s.lossPsi)} {u.pressure} por encima (regla de 350 gpm, Colorado). {#if flowGpm === null}Caudal actual sin resultado.{:else}Ahora {u.q(flowGpm, 0)} {u.flow}: {flowGpm > s.aboveGpm ? `cuenta ${u.p(s.lossPsi)} ${u.pressure}` : "no cuenta"}.{/if}
    {:else}
      Pérdida: sin dato para este método, cuenta 0.
    {/if}
    {#if isAuto(scenario) && j.mismatch}Desactiva «Accesorios automáticos» en Ajustes para colocarlo a mano.{/if}
  </p>
</div>

<style>
  .joint { display: grid; gap: 6px; min-width: 0; }
  .title { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
  .title span { color: var(--muted); font-size: 13px; }
  button { min-height: 40px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); font-weight: 600; font-size: 13px; cursor: pointer; text-align: left; }
  button.on { border-color: var(--fitting); color: var(--fitting); }
  button:disabled { cursor: default; opacity: 0.85; }
  .note { margin: 0; font-size: 12px; color: var(--muted); max-width: 34ch; }
  .missing { margin: 0; font-size: 13px; font-weight: 600; color: var(--warn); max-width: 34ch; }
</style>

<script lang="ts">
  import type { Held } from "../../../model/operator.ts";
  import type { EvolutionId } from "../../../model/evolutions.ts";
  import { OPERATOR_TEXT } from "$lib/operator-text.ts";
  import Icon from "../drawer/Icon.svelte";

  // What was left on the truck's own controls (UX.md §12), said where the lay
  // is read: why it does not flow as it is set, and one tap to have it so.
  let { held, practice, onWork, onOperate, onLeave }: {
    held: Held | null;
    /** The practice under way: its truck is fixed by hand, in `Operar`. */
    practice: EvolutionId | null;
    onWork: () => void;
    onOperate: () => void;
    onLeave: () => void;
  } = $props();

  const WHY: Record<Held, { lead: string; text: string; fix: string }> = {
    "out-of-gear": { lead: "La bomba está desacoplada.", text: "No agrega presión.", fix: "Acoplar" },
    "no-water": { lead: "La bomba no tiene agua.", text: "Ninguna entrada de agua está abierta.", fix: "Darle agua" },
    "other-water": { lead: "La bomba toma agua del tanque.", text: "La entrada de la tendida está cerrada.", fix: "Abrir la entrada" },
    "low-engine": { lead: "El motor va a pocas revoluciones.", text: "No llega a lo que pide la tendida.", fix: "Subir a lo fijado" },
    "hydrant-over": { lead: "El hidrante solo ya da más.", text: "El motor queda en ralentí y no puede bajar la presión.", fix: "" },
    valve: { lead: "La válvula de la línea no está abierta del todo.", text: "", fix: "Abrirla" },
    filling: { lead: "Se está llenando el tanque.", text: "Parte del agua vuelve a él.", fix: "Dejar de llenar" },
  };
  const why = $derived(held && WHY[held]);
</script>

<div class="line">
  <p role="status" class:st-warn={!!why}>{#if why}<Icon name="warn" />{/if}<span>
    {#if practice}<b>Práctica: {OPERATOR_TEXT.es.practice[practice].name}.</b>{:else if why}<b>{why.lead}</b>{/if}
    {#if practice}{why?.lead ?? "El tiempo está detenido mientras miras aquí."}{:else}{why?.text}{/if}
  </span></p>
  <div class="acts">
    {#if practice}
      <button type="button" class="st-pill" onclick={onOperate}>Seguir en Operar</button>
      <button type="button" class="st-pill" onclick={onLeave}>Dejarla</button>
    {:else}
      {#if why?.fix}<button type="button" class="st-pill" onclick={onWork}>{why.fix}</button>{/if}
      <button type="button" class="st-link" onclick={onOperate}>Operar <Icon name="right" size={18} /></button>
    {/if}
  </div>
</div>

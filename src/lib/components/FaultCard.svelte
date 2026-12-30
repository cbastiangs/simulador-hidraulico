<script lang="ts">
  import type { DrillDefinition, DrillEvaluation } from "../../model/drills.ts";
  import Icon from "./drawer/Icon.svelte";

  // The open drill (UX.md §6): what the radio says, what counts as fixed and,
  // once it is, why it happened.
  let { drill, evaluation, onRestart, onOther, onExit }: {
    drill: DrillDefinition;
    evaluation: DrillEvaluation;
    onRestart: () => void;
    onOther: () => void;
    onExit: () => void;
  } = $props();

  let hintFor = $state("");
  const hint = $derived(hintFor === drill.id);
</script>

<section class="st fault" aria-label="Simulacro">
  <header>
    <h2>{drill.title}</h2>
    <button type="button" class="st-icon" aria-label="Salir del simulacro" title="Salir del simulacro" onclick={onExit}><Icon name="close" size={22} /></button>
  </header>
  <p>{drill.symptom}</p>
  <ul>
    {#each evaluation.checks as check, i (i)}<li class:ok={check.ok}><i>{#if check.ok}<Icon name="check" size={14} />{/if}</i><span>{check.label}<span class="st-hidden">{check.ok ? ", listo" : ", falta"}</span></span></li>{/each}
  </ul>
  <div role="status">
    {#if evaluation.solved}<p><b>Resuelto.</b> {drill.explanation}</p>{:else if hint}<p><b>Pista.</b> {drill.hint}</p>{/if}
  </div>
  <div class="acts">
    {#if evaluation.solved}<button type="button" class="st-pill on" onclick={onOther}>Otro simulacro</button>
    {:else}<button type="button" class="st-small" aria-expanded={hint} onclick={() => (hintFor = hint ? "" : drill.id)}><span>{hint ? "Ocultar la pista" : "Pista"}</span></button>{/if}
    <button type="button" class="st-link" onclick={onRestart}>Volver a empezar</button>
  </div>
</section>

<style>
  .fault { display: grid; gap: 6px; padding: 6px 14px 8px; border: 3px solid var(--street-ink); border-radius: 5px; font-size: 16px; }
  header { display: flex; align-items: center; margin-right: -12px; }
  h2 { flex: 1; margin: 0; font-size: 19px; line-height: 1.15; }
  p { margin: 0; }
  ul { display: flex; flex-wrap: wrap; gap: 5px 18px; margin: 0; padding: 0; list-style: none; }
  li { display: flex; align-items: center; gap: 6px; }
  li i { flex: none; display: grid; place-items: center; width: 21px; height: 21px; border: 2.5px solid var(--street-ink); border-radius: 50%; }
  li.ok i { background: var(--street-ink); color: var(--street-sign); }
  .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 0 16px; }
  .st-link { text-decoration: underline; text-underline-offset: 3px; }
</style>

<script lang="ts">
  import Round from "./Round.svelte";
  import Typed from "./Typed.svelte";

  let { label, text, value, onstep, ontype, atMin = false, atMax = false }: {
    label: string;
    text: string;
    value: number;
    onstep: (direction: 1 | -1) => void;
    ontype: (value: number) => void;
    atMin?: boolean;
    atMax?: boolean;
  } = $props();
</script>

<div class="stepper" role="group" aria-label={label}>
  <Round icon="minus" label={`Menos ${label.toLowerCase()}`} hold disabled={atMin} onpress={() => onstep(-1)} />
  <Typed {text} {value} {label} {ontype} />
  <Round icon="plus" label={`Más ${label.toLowerCase()}`} hold disabled={atMax} onpress={() => onstep(1)} />
</div>

<style>
  .stepper { display: flex; align-items: center; gap: 4px; flex: none; }
</style>

<script lang="ts">
  import Round from "./Round.svelte";
  import Typed from "./Typed.svelte";

  let { label, text, value, turn, onstep, ontype, atMin = false, atMax = false }: {
    label: string;
    /** For a direction: arrows instead of − and +, with what each does. */
    turn?: { left: string; right: string };
    text: string;
    value: number;
    onstep: (direction: 1 | -1) => void;
    ontype: (value: number) => void;
    atMin?: boolean;
    atMax?: boolean;
  } = $props();
</script>

<div class="stepper" role="group" aria-label={label}>
  <Round icon={turn ? "left" : "minus"} label={turn?.left ?? `Menos ${label.toLowerCase()}`} hold disabled={atMin} onpress={() => onstep(-1)} />
  <Typed {text} {value} {label} {ontype} />
  <Round icon={turn ? "right" : "plus"} label={turn?.right ?? `Más ${label.toLowerCase()}`} hold disabled={atMax} onpress={() => onstep(1)} />
</div>

<style>
  .stepper { display: flex; align-items: center; gap: 4px; flex: none; }
</style>

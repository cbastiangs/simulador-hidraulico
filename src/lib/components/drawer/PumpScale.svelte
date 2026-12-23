<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import type { Scenario } from "$hydraulics/scenario.ts";
  import type { Intent } from "../../../model/commands/intents.ts";
  import Scale from "./Scale.svelte";

  // The open pump's scale: pressure from 0 to 400 psi, or the shaft's speed.
  let { tree, idealPsi, onIntent }: { tree: Scenario; idealPsi: number | null; onIntent: (intent: Intent) => void } = $props();

  const pump = $derived(tree.source.pump);
  const rpm = $derived(pump?.mode === "rpm");
  const bar = $derived(!rpm && u.pressure === "bar");
  const scale = $derived(
    rpm
      ? { min: pump!.curve.minRpm, max: pump!.curve.maxRpm, step: 50, marks: [3000, 4000, 5000].filter((v) => v <= pump!.curve.maxRpm), unit: "rpm" }
      : bar
        ? { min: 0, max: 27.5, step: 0.1, marks: [0, 5, 10, 15, 20, 25], unit: "bar" }
        : { min: 0, max: 400, step: 1, marks: [0, 100, 200, 300, 400], unit: "psi" },
  );
  const value = $derived(rpm ? pump!.speedRpm : u.to(tree.source.pressurePsi, "psi"));
  const ideal = $derived(rpm || idealPsi === null ? null : u.to(idealPsi, "psi"));
</script>

<Scale min={scale.min} max={scale.max} step={scale.step} {value} {ideal} marks={scale.marks.map((at) => ({ at, text: String(at) }))}
  label={rpm ? "Giro de la bomba" : "Presión de la bomba"} says={`${bar ? value.toFixed(1) : Math.round(value)} ${scale.unit}`}
  onset={(v) => onIntent(rpm ? { kind: "set-pump-speed", speedRpm: v } : { kind: "set-source-pressure", pressurePsi: u.from(v, "psi") })} />

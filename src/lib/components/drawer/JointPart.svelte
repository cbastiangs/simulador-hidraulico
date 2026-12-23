<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { sizeLabel } from "$lib/names.ts";
  import { actionReasonText } from "$lib/format/actions.ts";
  import { METHODS } from "$hydraulics/references.ts";
  import { isAuto, joints, type LineData, type Scenario } from "$hydraulics/scenario.ts";
  import { actionsFor } from "../../../model/commands/actions.ts";
  import type { Intent, JointTarget } from "../../../model/commands/intents.ts";
  import type { LineView } from "../../../model/line.ts";
  import Digits from "./Digits.svelte";
  import Row from "./Row.svelte";

  // What a coupling loses and what can be done with it. `ends` marks the pump
  // outlet and the nozzle's inlet, whose two hoses cannot be joined.
  let { scenario, view, tree, joint, up, water = false, lossPsi, ends = false, onIntent }: {
    scenario: LineData;
    view: LineView;
    tree: Scenario;
    joint: number;
    up: number;
    water?: boolean;
    /** The solved loss here; null when there is no reading. */
    lossPsi: number | null;
    ends?: boolean;
    onIntent: (intent: Intent) => void;
  } = $props();

  const j = $derived(joints(scenario)[joint]);
  const method = $derived(METHODS[scenario.methodId]);
  const placed = $derived(j.auto || j.placed.length > 0);
  const jointTarget = $derived<JointTarget>(joint === 0 ? { kind: "pump" } : { kind: "section", id: scenario.sections[joint - 1].id! });
  const toggle = (fitting: "adapter" | "valve") => onIntent({ kind: "toggle-fitting", line: view.path, joint: jointTarget, fitting });
  const adapter = $derived(j.upIn !== undefined && j.downIn !== undefined && j.downIn > j.upIn ? "ampliación" : "reducción");
  const rule = $derived.by(() => {
    if (method.fittingLossPsi) return "fija mientras fluye";
    if (method.fittingStep) return `${(lossPsi ?? 0) > 0 ? "sobre" : "hasta"} ${u.q(method.fittingStep.aboveGpm, 0)} ${u.flow}`;
    return "sin dato en este método";
  });

  const target = $derived(ends ? null : { kind: "joint" as const, id: scenario.sections[joint - 1].id! });
  const blocked = $derived.by(() => {
    if (!target) return null;
    const reason = actionsFor(target, "panel").find((a) => a.id === "joint.join")?.blocked?.({ scenario, tree, view, target, requiredPsi: null }) ?? null;
    return reason === null ? null : actionReasonText(reason, u);
  });
</script>

{#if ends && j.mismatch && placed}
  <Row {up} {water}><span class="label">{joint === 0 ? "Salida" : "Entrada"}<small>{adapter} de {sizeLabel(j.upIn!)} a {sizeLabel(j.downIn!)}</small></span></Row>
{/if}
{#if placed}
  <Row {up} {water} height={46}>
    <span class="label">Pérdida<small>{rule}</small></span>
    <strong class="loss"><Digits text={lossPsi === null ? "—" : u.p(lossPsi, 0)} /> {u.pressure}</strong>
  </Row>
{/if}
{#if target}
  <Row {up} height={54}><button type="button" class="st-pill" disabled={blocked !== null} title={blocked ?? undefined} onclick={() => onIntent({ kind: "action", id: "joint.join", target, line: view.path, requiredPsi: null })}>Unir los dos tramos</button></Row>
  {#if blocked}<Row {up} height={30}><small class="note">{blocked}</small></Row>{/if}
{/if}
{#if j.placed.includes("adapter") && !isAuto(scenario)}<Row {up} {water}><button type="button" class="st-small" onclick={() => toggle("adapter")}><span>Quitar {adapter}</span></button></Row>{/if}
{#if j.placed.includes("valve")}<Row {up} {water}><span class="label">Válvula abierta</span><button type="button" class="st-small" onclick={() => toggle("valve")}><span>Quitar</span></button></Row>{/if}

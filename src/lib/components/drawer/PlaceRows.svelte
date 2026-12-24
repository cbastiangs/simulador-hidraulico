<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import type { SpaceTools } from "$lib/canvas/tools.ts";
  import { heightText, lengthText, stepFloor } from "$lib/format/place.ts";
  import type { LineData } from "$hydraulics/scenario.ts";
  import { modeOf } from "../../../model/commands/edit.ts";
  import type { Intent } from "../../../model/commands/intents.ts";
  import { runsOf, tautRunM, type BranchPath } from "../../../model/line.ts";
  import Row from "./Row.svelte";
  import Stepper from "./Stepper.svelte";

  // Where the part at the end of hose `index` stands: its height and its
  // distance from the pump, the same two things a drag on the street sets, and
  // in 3D (UX.md §11) the way its hose goes on the ground.
  let { scenario, line, index, floorM, up, water = false, space, onIntent }: {
    scenario: LineData;
    line: BranchPath;
    index: number;
    floorM: number;
    up: number;
    water?: boolean;
    /** Only while the street is drawn in 3D. */
    space?: SpaceTools;
    onIntent: (intent: Intent) => void;
  } = $props();

  const section = $derived(scenario.sections[index]);
  const runs = $derived(runsOf(scenario.sections));
  const startM = $derived(index === 0 ? 0 : scenario.sections[index - 1].endElevationM);
  const beforeM = $derived(runs.slice(0, index).reduce((a, b) => a + b, 0));
  const distanceM = $derived(beforeM + runs[index]);
  const fixed = $derived(modeOf(section) === "tether");
  const rise = $derived(section.endElevationM - startM);
  // With a fixed length the hose ends the travel; the + says so by stopping.
  const atReach = $derived(fixed && runs[index] >= tautRunM(section.lengthM, rise) - 0.05);
  const atTop = $derived(fixed && rise >= section.lengthM - 0.05);

  const setHeight = (endElevationM: number) => onIntent({ kind: "set-end-elevation", line, sectionId: section.id!, endElevationM });
  const setDistance = (m: number) => onIntent({ kind: "move-coupling", line, sectionId: section.id!, runM: Math.max(0, m - beforeM), elevationM: section.endElevationM });
  const heading = $derived(space?.headingOf(section.id!) ?? null);
  const headingDeg = $derived(Math.round(heading?.deg ?? 0));
  const setHeading = (headingDeg: number | null) => onIntent({ kind: "set-heading", line, sectionId: section.id!, headingDeg });
  function stepDistance(d: 1 | -1) {
    const shown = u.to(distanceM, "m");
    setDistance(u.from(d > 0 ? Math.floor(shown + 0.001) + 1 : Math.ceil(shown - 0.001) - 1, "m"));
  }
</script>

<Row {up} {water} height={50}>
  <span class="label">Altura</span>
  <Stepper label="Altura" text={heightText(section.endElevationM, floorM, u)} value={Number(u.l(section.endElevationM, 2))}
    atMax={atTop} onstep={(d) => setHeight(stepFloor(section.endElevationM, floorM, d))} ontype={(v) => setHeight(u.from(v, "m"))} />
</Row>
<Row {up} {water} height={50}>
  <span class="label">Distancia<small>{atReach ? `tope de ${lengthText(section.lengthM, u)}` : "de la bomba"}</small></span>
  <Stepper label="Distancia desde la bomba" text={lengthText(distanceM, u, 0)} value={Number(u.l(distanceM, 1))}
    atMin={runs[index] <= 0.01} atMax={atReach} onstep={stepDistance} ontype={(v) => setDistance(u.from(v, "m"))} />
</Row>
{#if heading}
  <Row {up} {water} height={50}>
    <span class="label">Dirección<small>{headingDeg === 0 ? "recto" : headingDeg > 0 ? "a la derecha" : "a la izquierda"}</small></span>
    <Stepper label="Dirección" turn={{ left: "Girar a la izquierda", right: "Girar a la derecha" }} text={`${Math.abs(headingDeg)}°`} value={headingDeg}
      onstep={(d) => setHeading((d > 0 ? Math.floor(heading.deg / 5 + 0.001) + 1 : Math.ceil(heading.deg / 5 - 0.001) - 1) * 5)} ontype={(v) => setHeading(v)} />
  </Row>
  {#if heading.chosen}<Row {up} {water} height={44}><small class="note">La cambiaste tú</small><button type="button" class="st-small" onclick={() => setHeading(null)}><span>Automática</span></button></Row>{/if}
{/if}

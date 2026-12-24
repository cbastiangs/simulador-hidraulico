<script lang="ts">
  import { resolve } from "$app/paths";
  import { u } from "$lib/display-units.svelte.ts";
  import { lengthText } from "$lib/format/place.ts";
  import { METHOD_LABELS } from "$lib/methods.ts";
  import { currentVersion } from "$lib/novedades.ts";
  import { isAuto, type Scenario } from "$hydraulics/scenario.ts";
  import type { MethodId } from "$hydraulics/references.ts";
  import { LIMITS } from "../../model/commands/edit.ts";
  import type { Intent } from "../../model/commands/intents.ts";
  import type { ThemePreference } from "../../state/prefs.svelte.ts";
  import Icon from "./drawer/Icon.svelte";
  import Stepper from "./drawer/Stepper.svelte";
  import Stops from "./drawer/Stops.svelte";

  // `Ajustes` (UX.md §6), a page of the ☰ menu: choices about the whole
  // simulation, not about a part. The calculation is saved with the lay (an
  // undo step each); units and theme stay in this browser and change no number.
  let { scenario, onIntent, comparing, onCompare, theme, onTheme }: {
    scenario: Scenario;
    onIntent: (intent: Intent) => void;
    /** The other method is solved beside the lay's own. */
    comparing: boolean;
    onCompare: (id: MethodId | null) => void;
    theme: ThemePreference;
    onTheme: (next: ThemePreference) => void;
  } = $props();

  const SHORT: Record<MethodId, string> = { physical: "Modelo base", "cgbvp-2019": "CGBVP 2019" };
  const METHODS_SHOWN: readonly MethodId[] = ["physical", "cgbvp-2019"];
  const auto = $derived(isAuto(scenario));
  const otherThan = (id: MethodId) => METHODS_SHOWN.find((m) => m !== id) ?? null;
  function pickMethod(methodId: MethodId) {
    // The comparison stays on, against the method just left. Read first: the change turns it off.
    const compared = comparing;
    onIntent({ kind: "set-method", methodId });
    if (compared) onCompare(otherThan(methodId));
  }
  const THEMES = [["auto", "Auto"], ["light", "Claro"], ["dark", "Oscuro"]] as const;
</script>

{#snippet toggle(label: string, hint: string, on: boolean, flip: () => void)}
  <div class="row">
    <span>{label}<small>{hint}</small></span>
    <button type="button" class="st-pill" class:on aria-pressed={on} aria-label={`${label}: ${on ? "sí" : "no"}`} onclick={flip}>{on ? "Sí" : "No"}</button>
  </div>
{/snippet}

<div class="settings">
  <h3>Cálculo</h3>
  <div class="row">
    <span>Método</span>
    <Stops label="Método de cálculo" width={208} options={METHODS_SHOWN.map((id) => ({ value: id, text: SHORT[id], name: METHOD_LABELS[id], on: scenario.methodId === id }))} onpick={pickMethod} />
  </div>
  {@render toggle("Comparar métodos", "muestra también el otro", comparing, () => onCompare(comparing ? null : otherThan(scenario.methodId)))}
  {@render toggle("Accesorios automáticos", auto ? "ponen la reducción que falta" : "la reducción la pones tú", auto, () => onIntent({ kind: "set-auto-fittings", on: !auto }))}
  <div class="row">
    <span>Altura de piso</span>
    <Stepper label="Altura de piso" text={lengthText(scenario.floorHeightM, u)} value={Number(u.l(scenario.floorHeightM, 2))} atMin={scenario.floorHeightM <= LIMITS.floorHeightM.min} atMax={scenario.floorHeightM >= LIMITS.floorHeightM.max}
      onstep={(d) => onIntent({ kind: "set-floor", floorHeightM: Math.round((scenario.floorHeightM + d * 0.1) * 10) / 10 })} ontype={(v) => onIntent({ kind: "set-floor", floorHeightM: u.from(v, "m") })} />
  </div>

  <h3>Unidades</h3>
  <div class="row"><span>Presión</span><Stops label="Unidad de presión" width={150} options={(["psi", "bar"] as const).map((x) => ({ value: x, text: x, on: u.pressure === x }))} onpick={(x) => u.set("pressure", x)} /></div>
  <div class="row"><span>Caudal</span><Stops label="Unidad de caudal" width={150} options={(["gpm", "L/min"] as const).map((x) => ({ value: x, text: x, on: u.flow === x }))} onpick={(x) => u.set("flow", x)} /></div>
  <div class="row"><span>Largo y altura</span><Stops label="Unidad de largo y altura" width={150} options={(["m", "ft"] as const).map((x) => ({ value: x, text: x, on: u.length === x }))} onpick={(x) => u.set("length", x)} /></div>

  <h3>Apariencia</h3>
  <div class="row"><span>Tema</span><Stops label="Tema de color" width={204} options={THEMES.map(([value, text]) => ({ value, text, on: theme === value }))} onpick={onTheme} /></div>

  {#if u.error}<p class="st-warn" role="status"><Icon name="warn" size={20} />{u.error}</p>{/if}
  <p>El cálculo se guarda con la tendida. Las unidades y el tema, en este navegador.</p>
  <a class="st-link" href={`${resolve("/acerca-de")}#novedades`}>{currentVersion ? `Versión ${currentVersion} y derechos` : "Versión y derechos"} <Icon name="right" size={18} /></a>
</div>

<style>
  h3 { margin: 12px 0 0; padding-top: 10px; border-top: 2.5px solid var(--street-ink); font-size: 14px; font-weight: 600; }
  h3:first-child { margin-top: 0; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 54px; }
  .row > span { min-width: 0; font-size: 18px; font-weight: 600; }
  small { display: block; font-size: 14px; font-weight: 500; }
  p { margin: 12px 0 0; font-size: 14px; font-weight: 500; }
  a { color: inherit; text-decoration: none; }
</style>

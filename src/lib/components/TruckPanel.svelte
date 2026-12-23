<script lang="ts">
  import { onMount } from "svelte";
  import type { Scenario } from "$hydraulics/scenario.ts";
  import { WATEROUS_CX, parsePump } from "$hydraulics/pump.ts";
  import { BUILTIN_APPARATUS, M11_5_APPARATUS, readApparatus, writeApparatus } from "$lib/apparatus.ts";
  import { apparatusProblem, parseApparatus, type Apparatus } from "../../model/commands/apparatus.ts";
  import { apparatusErrorText, apparatusProblemText } from "$lib/format/intents.ts";
  import type { Intent } from "../../model/commands/intents.ts";
  let { scenario, onIntent }: { scenario: Scenario; onIntent: (intent: Intent) => void } = $props();
  let saved = $state<Apparatus[]>([]);
  let draft = $state<Apparatus>(structuredClone(BUILTIN_APPARATUS[0]));
  let dirty = $state(false);
  let storageReady = $state(false);
  let message = $state("");
  let storageError = $state("");
  const builtin = $derived(BUILTIN_APPARATUS.some(p => p.id === draft.id));
  const profiles = $derived([...BUILTIN_APPARATUS, ...saved]);
  const applyError = $derived.by(() => {
    try {
      const problem = apparatusProblem(scenario, draft);
      return problem === null ? "" : apparatusProblemText(problem);
    } catch (e) { return apparatusErrorText(e, "No se puede aplicar este camión."); }
  });
  onMount(() => {
    try {
      saved = readApparatus(); storageReady = true;
      const applied = [...BUILTIN_APPARATUS, ...saved].find(p => p.name === scenario.apparatusName);
      if (applied) draft = parseApparatus(applied);
    }
    catch { storageError = "No se pudieron leer los camiones guardados. Se conservan los datos; no se guardarán cambios en esta visita."; }
  });
  function choose(id: string) {
    draft = parseApparatus(profiles.find(p => p.id === id)!); dirty = false; message = "";
  }
  function clone() {
    draft = { ...parseApparatus(draft), id: crypto.randomUUID(), name: `${draft.name.slice(0, 72)} · copia` };
    dirty = true; message = "Copia editable. Guarda el perfil antes de aplicarlo.";
  }
  function count(n: number) {
    if (!Number.isInteger(n) || n < 1 || n > 8) return;
    draft.outlets = Array.from({ length: n }, (_, i) => draft.outlets[i] ?? { name: `Descarga ${i + 1}`, sizeIn: 2.5 });
    dirty = true;
  }
  function save() {
    try {
      const p = parseApparatus(draft);
      const rows = [...saved.filter(row => row.id !== p.id), p];
      writeApparatus(rows); saved = rows; draft = structuredClone(p); dirty = false;
      message = "Perfil guardado en este navegador. La tendida aún no ha cambiado.";
    } catch (e) { message = `No se guardó el perfil. ${apparatusErrorText(e, "Almacenamiento no disponible.")}`; }
  }
  function apply() {
    onIntent({ kind: "apply-apparatus", apparatus: draft });
    message = "Camión aplicado. Sus valores quedan guardados en la tendida.";
  }
</script>

<section class="truck" aria-label="Configurar camión">
  <p>En la tendida: <strong>{scenario.apparatusName ?? "Configuración de la tendida"}</strong>. Sus valores son independientes del perfil guardado.</p>
  <label>Perfil<select value={draft.id} disabled={dirty} onchange={e => choose(e.currentTarget.value)}>
    {#each profiles as p (p.id)}<option value={p.id}>{p.name}{BUILTIN_APPARATUS.some(b => b.id === p.id) ? " · incluido" : " · local"}</option>{/each}
    {#if !profiles.some(p => p.id === draft.id)}<option value={draft.id}>{draft.name} · sin guardar</option>{/if}
  </select></label>
  {#if draft.id === M11_5_APPARATUS.id}
    <aside class="reference" aria-label="Datos de M11-5">
      <strong>M11-5 · equipo confirmado</strong>
      <p>7 descargas y 3 entradas, confirmadas por el propietario el 06/11/2026. Tanque de 500 US gal, confirmado el 30/10/2026.</p>
      <p>Entradas: piloto, 6″ y 2½″; copiloto, 6″. El hidrante del simulador usa entradas esquemáticas y pérdidas configurables.</p>
      <p>Bomba identificada: Waterous CXVC22C, 1500 gpm nominales. Se usa la curva de familia CX (Waterous 810304), sin calibración para esta unidad. El caudal entregado depende de la tendida.</p>
      <p>Límite de giro del gobernador: {WATEROUS_CX.maxRpm} rpm del eje de la bomba, el final de la curva de datos. La placa de M11-5 da 1050 gpm a 200 psi con unas 1807 rpm de motor (≈ 4100 de eje); la lectura de 2400 rpm del gobernador sigue sin identificar.</p>
    </aside>
  {/if}
  <div class="actions">
    <button type="button" disabled={dirty} onclick={clone}>Clonar perfil</button>
    {#if dirty}<button type="button" onclick={() => choose(saved.some(p => p.id === draft.id) ? draft.id : BUILTIN_APPARATUS[0].id)}>Descartar cambios</button>{/if}
  </div>
  <p>{builtin ? "Perfil incluido, de solo lectura. Clónalo para editarlo." : "Perfil local editable. Guardarlo no modifica la tendida."}</p>
  <fieldset disabled={builtin} oninput={() => dirty = true} onchange={() => dirty = true}>
    <legend>Equipo</legend>
    <label>Nombre del camión<input maxlength="80" bind:value={draft.name} /></label>
    <label>Bomba<select value={draft.pump ? "cx" : "ideal"} onchange={e => { draft.pump = e.currentTarget.value === "cx" ? parsePump({ curve: WATEROUS_CX, mode: "pressure", speedRpm: WATEROUS_CX.referenceRpm }) : undefined; }}>
      <option value="ideal">Presión ideal · sin límite de capacidad</option>
      <option value="cx">Waterous CX · modelo de familia</option>
    </select></label>
    {#if draft.pump}<p>CX de referencia, no calibrada para M11-5. Se aplica con gobernador de presión, que sube el giro hasta {draft.pump.curve.maxRpm} rpm del eje de la bomba; cambia el control en «Bomba».</p>{/if}
    <label>Capacidad del tanque (US gal)<input type="number" inputmode="decimal" min="1" step="any" placeholder="Desconocida / sin tanque" bind:value={draft.tankCapacityGal} /></label>
    <label>Número de descargas<select value={draft.outlets.length} onchange={e => count(Number(e.currentTarget.value))}>{#each [1,2,3,4,5,6,7,8] as n}<option value={n}>{n}</option>{/each}</select></label>
    {#each draft.outlets as outlet, i}
      <div class="outlet"><span>#{i + 1}</span><label>Nombre de descarga {i + 1}<input maxlength="80" bind:value={outlet.name} /></label><label>Diámetro {i + 1} (in)<input type="number" inputmode="decimal" min="0.1" step="any" bind:value={outlet.sizeIn} /></label></div>
    {/each}
  </fieldset>
  {#if !builtin}<button type="button" disabled={!dirty || !storageReady} onclick={save}>Guardar perfil</button>{/if}
  {#if storageError}<p role="alert">{storageError}</p>{/if}
  <div class="apply">
    <p>Aplicar conserva las líneas en el orden de las descargas y la presión solicitada. Las salidas nuevas quedan cerradas. {draft.tankCapacityGal ? `El tanque comienza lleno (${draft.tankCapacityGal} gal).` : "Sin capacidad conocida, no se simula el vaciado del tanque."} El reloj se pausa.</p>
    {#if applyError}<p role="alert">{applyError}</p>{/if}
    <button type="button" class="primary" disabled={dirty || !!applyError} onclick={apply}>Aplicar camión a la tendida</button>
  </div>
  {#if message}<p role="status">{message}</p>{/if}
</section>

<style>
  .truck { padding: 0; background: var(--surface); border-radius: var(--radius); display: grid; gap: 12px; min-width: 0; }
  p { margin: 0; } p { font-size: 13px; color: var(--muted); line-height: 1.5; }
  label { display: grid; gap: 5px; font-size: 13px; min-width: 0; }
  input, select, button { min-width: 0; width: 100%; min-height: 44px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 8px; padding: 8px; font: inherit; color: var(--ink); background: var(--surface); }
  button { cursor: pointer; } button:disabled { opacity: .5; cursor: default; }
  fieldset { margin: 0; padding: 10px; border: 1px solid var(--line); border-radius: 10px; display: grid; gap: 12px; min-width: 0; }
  legend { font-size: 13px; padding: 0 4px; } fieldset:disabled { opacity: .75; }
  .outlet { display: grid; grid-template-columns: 22px minmax(0, 1fr) 95px; gap: 7px; align-items: end; }
  .outlet span { padding-bottom: 12px; font-size: 12px; color: var(--muted); }
  .actions { display: flex; gap: 8px; } .apply { display: grid; gap: 10px; border-top: 1px solid var(--line); padding-top: 12px; }
  .reference { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--line); border-radius: 10px; }
  .reference strong { font-size: 14px; }
  .primary { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
  [role=alert] { padding: 8px 10px; border-radius: 6px; background: var(--street-warn); color: var(--street-on-warn); }
</style>

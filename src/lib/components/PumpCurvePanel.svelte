<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import type { PumpOperation, PumpPoint } from "$hydraulics/pump.ts";
  import type { Scenario } from "$hydraulics/scenario.ts";
  import type { Intent } from "../../model/commands/intents.ts";
  import { pumpLimitMessage, hydrantLimitMessage } from "$lib/readings.ts";
  import NumberField from "./NumberField.svelte";
  let { scenario, operation, ghostPoint = null, onIntent }: {
    scenario: Scenario;
    operation?: PumpOperation;
    ghostPoint?: { flowGpm: number; pressurePsi: number } | null;
    onIntent: (intent: Intent) => void;
  } = $props();
  const pump = $derived(scenario.source.pump);
  const choose = (installed: boolean) => onIntent({ kind: "set-pump-installed", installed });
  const setMode = (mode: "pressure" | "rpm") => onIntent({ kind: "set-pump-mode", mode });
  const setSpeed = (speedRpm: number) => onIntent({ kind: "set-pump-speed", speedRpm });
  const maxQ = $derived(Math.max(1, ghostPoint?.flowGpm ?? 0, ...(operation?.curve.map(p => p.flowGpm) ?? [])));
  const maxP = $derived(Math.max(1, operation?.pressurePsi ?? 0, ghostPoint?.pressurePsi ?? 0, ...(operation?.curve.map(p => p.pressurePsi) ?? [])));
  const x = (q: number) => 44 + 260 * q / maxQ;
  const y = (p: number) => 174 - 140 * p / maxP;
  const points = (ps: PumpPoint[]) => ps.map(p => `${x(p.flowGpm)},${y(p.pressurePsi)}`).join(" ");
  const systemPath = (ps: (PumpPoint | null)[]) => ps.map((p, i) => p
    ? `${i === 0 || ps[i - 1] === null ? "M" : "L"}${x(p.flowGpm)},${y(p.pressurePsi)}` : "").join(" ");
  function status(op: PumpOperation) {
    if (op.hydrantLimit) return hydrantLimitMessage(op.hydrantLimit, u);
    switch (op.status) {
      case "holding": return "Mantiene la presión solicitada";
      case "limited": return `Límite de giro · ${pump?.curve.maxRpm} rpm de eje · la presión cae`;
      case "rpm": return "RPM fijas · la presión depende de la tendida";
      case "stopped": return "Bomba detenida";
      default: return pumpLimitMessage(op, u);
    }
  }
</script>
<section class="pump-model" aria-label="Modelo de bomba">
  <label for="pump-model">Bomba</label>
  <select id="pump-model" value={pump ? "cx" : "ideal"} onchange={e => choose(e.currentTarget.value === "cx")}>
    <option value="ideal">Fuente ideal · presión fija</option>
    <option value="cx">Waterous CX · familia</option>
  </select>
  {#if pump}
    <p>Familia CX · no calibrada a M11-5. {#if scenario.source.hydrant || scenario.source.pool}{scenario.source.pool ? "Piscina cebada" : "Hidrante"} · admisión {u.p(operation?.intakePsi)} {u.pressure}.{:else}Admisión a {u.p(0, 0)} {u.pressure}.{/if}</p>
    {#if scenario.source.hydrant || scenario.source.pool}<p>Al elegir la fuente ideal se desconecta el abastecimiento externo.</p>{/if}
    <div class="modes" role="group" aria-label="Control de la bomba">
      <button type="button" aria-pressed={pump.mode === "pressure"} onclick={() => setMode("pressure")}>Presión</button>
      <button type="button" aria-pressed={pump.mode === "rpm"} onclick={() => setMode("rpm")}>RPM fijas</button>
    </div>
    {#if pump.mode === "rpm"}
      <NumberField label="Giro · eje de bomba" value={pump.speedRpm} unit="rpm" step={100} digits={0} onchange={setSpeed} />
      <p>{pump.curve.minRpm}–{pump.curve.maxRpm} rpm de eje, no de motor; 0 detiene la bomba.{#if pump.speedRpm !== 0 && pump.speedRpm !== pump.curve.referenceRpm} Curva estimada desde {pump.curve.referenceRpm} rpm.{/if}</p>
    {:else}
      <p>El gobernador sube el giro hasta {pump.curve.maxRpm} rpm de eje, el máximo de esta bomba, para sostener la presión solicitada. Fuera de {pump.curve.referenceRpm} rpm la curva es estimada.</p>
    {/if}
    {#if operation}
      <strong class="status" role="status">{status(operation)}</strong>
      <div class="readings">
        <span>Solicitada: {pump.mode === "pressure" ? `${u.p(scenario.source.pressurePsi, 0)} ${u.pressure}` : "control por RPM"}</span>
        <b>Descarga: {u.p(operation.pressurePsi)} {u.pressure} · {u.q(operation.flowGpm)} {u.flow}</b>
      </div>
      {#if operation.status === "limited"}<p>La tendida demanda más agua de la que la bomba sostiene a la presión solicitada. La descarga real baja hasta equilibrarse. Cerrar una salida o pedir menos presión cambia ese equilibrio.</p>
      {:else if operation.status === "outside-curve" && !operation.hydrantLimit && !operation.poolLimit}<p>La tendida exige un punto fuera de los datos disponibles. Reduce la demanda cerrando una salida o elige otra configuración; el modelo no puede afirmar cuánto entregaría aquí.</p>
      {:else if operation.status === "holding"}<p>La bomba puede sostener la presión solicitada con las salidas abiertas actualmente.</p>
      {/if}
      {#if operation.status !== "stopped" && operation.status !== "empty"}
        <svg viewBox="0 0 340 212" role="img" aria-label="Curva de bomba y demanda de la tendida, con el punto de operación">
          <path d="M44 28 V174 H312" class="axis" />
          <text x="8" y="22">{u.pressure}</text><text x="282" y="205">{u.flow}</text>
          <text x="36" y="178" text-anchor="end">0</text>
          <text x="36" y="38" text-anchor="end">{u.p(maxP, 0)}</text>
          <text x="304" y="190" text-anchor="end">{u.q(maxQ, 0)}</text>
          <polyline class="supply" points={points(operation.curve)} />
          <path class="system" d={systemPath(operation.system)} />
          {#if pump.mode === "pressure" && scenario.source.pressurePsi <= maxP}
            <line class="request" x1="44" x2="304" y1={y(scenario.source.pressurePsi)} y2={y(scenario.source.pressurePsi)} />
          {/if}
          {#if ghostPoint && operation.pressurePsi !== null && operation.flowGpm !== null}
            <line class="ghost-link" x1={x(ghostPoint.flowGpm)} y1={y(ghostPoint.pressurePsi)} x2={x(operation.flowGpm)} y2={y(operation.pressurePsi)} />
          {/if}
          {#if ghostPoint}
            <circle class="ghost-point" cx={x(ghostPoint.flowGpm)} cy={y(ghostPoint.pressurePsi)} r="5" />
            <text class="ghost-tag" x={x(ghostPoint.flowGpm) + 7} y={y(ghostPoint.pressurePsi) - 6}>A</text>
          {/if}
          {#if operation.pressurePsi !== null && operation.flowGpm !== null}
            <circle class="point" cx={x(operation.flowGpm)} cy={y(operation.pressurePsi)} r="5" />
          {/if}
        </svg>
        <div class="legend"><span class="supply-key">— {scenario.source.hydrant ? "Bomba + hidrante" : scenario.source.pool ? "Bomba + piscina" : "Bomba"}</span><span class="system-key">– – Tendida</span><span>● Operación</span>{#if ghostPoint}<span class="ghost-key">○ Ref. A</span>{/if}</div>
      {/if}
    {/if}
    <details>
      <summary>Fuente y límites</summary>
      <p><a href="https://waterousco.com/media/pdfs/810304.pdf" target="_blank" rel="noreferrer">Waterous 810304 · revisión 2020</a>, impulsores 71888/71896. Puntos leídos a 4000 rpm (aprox. ±3 psi), interpolación lineal; otras velocidades por leyes de afinidad.</p>
      <p>El modelo llega hasta 5000 rpm: ahí la presión estimada sin caudal alcanza los 350 psi máximos del documento, aunque este indica giros de hasta 5200 rpm. No se extrapola más allá del caudal de la curva. No modela la potencia del motor; no modela cavitación ni transitorios.</p>
    </details>
  {/if}
</section>
<style>
  .pump-model { background: var(--surface); border-radius: var(--radius); padding: 14px; display: grid; gap: 12px; }
  label { font-weight: 700; }
  .pump-model :global(input[type=number]) { width: 6rem; }
  select, button { min-height: 44px; background: var(--surface); color: var(--ink); border: 1px solid var(--line); border-radius: 8px; padding: 8px; font: inherit; }
  select { width: 100%; min-width: 0; }
  .modes { display: flex; gap: 8px; }.modes button { flex: 1; cursor: pointer; }
  button[aria-pressed=true] { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
  p { font-size: 13px; color: var(--muted); margin: 0; }
  .readings { display: grid; gap: 4px; font-size: 14px; font-variant-numeric: tabular-nums; }
  .status { font-size: 14px; } svg { width: 100%; height: auto; } text { fill: var(--muted); font-size: 12px; }
  .axis { fill: none; stroke: var(--muted); }.supply, .system { fill: none; stroke-width: 2.5; }
  .supply { stroke: var(--accent); }.system { stroke: var(--warn); stroke-dasharray: 6 4; }
  .request { stroke: var(--muted); stroke-dasharray: 2 4; }.point { fill: var(--ink); stroke: var(--surface); stroke-width: 2; }
  .ghost-link { stroke: var(--elevation); stroke-width: 1.8; stroke-dasharray: 4 3; opacity: 0.85; }
  .ghost-point { fill: var(--surface); stroke: var(--elevation); stroke-width: 2.4; }
  .ghost-tag { fill: var(--elevation); font-family: var(--font-mono); font-size: 11px; font-weight: 800; }
  .legend { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; }.supply-key { color: var(--accent); }.system-key { color: var(--warn); }.ghost-key { color: var(--elevation); font-weight: 650; }
  summary { min-height: 44px; cursor: pointer; color: var(--accent); } details p + p { margin-top: 8px; } a { color: var(--accent); }
</style>

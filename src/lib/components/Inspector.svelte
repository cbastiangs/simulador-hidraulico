<script lang="ts">
  import { resolve } from "$app/paths";
  import { streamReach, reachTableFor } from "$hydraulics/reach.ts";
  import { u } from "$lib/display-units.svelte.ts";
  import { hoseSizeName, jointName } from "$lib/names.ts";
  import { labelOfSpec } from "$lib/format/nozzles.ts";
  import { NOZZLE_SPECS } from "$hydraulics/catalog.ts";
  import { HOSE_SIZES, SOURCES, type Source } from "$hydraulics/references.ts";
  import { couplingOf, endBoreIn, reactionAt, resolvedNozzle, type LineData, type Scenario } from "$hydraulics/scenario.ts";
  import { jointFlowGpm, pumpLimitMessage, reachLabel } from "$lib/readings.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { readingsById } from "$hydraulics/solve.ts";
  import type { LineView } from "../../model/line.ts";
  import { modeOf } from "../../model/commands/edit.ts";
  import type { Intent, JointTarget } from "../../model/commands/intents.ts";
  import { runsOf } from "$lib/geometry/world.ts";
  import { jointIndex, sectionIndex, type Selection } from "../../model/selection.ts";
  import Actions from "./Actions.svelte";
  import JointControls from "./JointControls.svelte";
  import DiameterComparison from "./DiameterComparison.svelte";
  import NumberField from "./NumberField.svelte";
  import NozzleCloseUp from "./NozzleCloseUp.svelte";
  import JunctionPanel from "./JunctionPanel.svelte";
  import HoseCalibrator from "./HoseCalibrator.svelte";
  import { prefs, setControls } from "../../state/prefs.svelte.ts";

  // Edits what is selected on the canvas (UX.md §3, design/main-screen.html).
  // Every change is a typed intent; the workspace applies it and owns history.
  let {
    scenario,
    view,
    selection,
    floorM = 3,
    onIntent,
    onSelect,
    requiredPsi,
    diameterReferenceGpm,
    diameterSmall = null,
    result,
    readings,
    onClose,
    branched = false,
    tree,
    outlets = {},
    onLine,
    onOpenWaterHammer,
  }: {
    scenario: LineData;
    /** The edited line as a view of `tree` (model/line.ts). */
    view: LineView;
    /** Null: nothing selected; the panel lists what can be. */
    selection: Selection | null;
    floorM?: number;
    onIntent: (intent: Intent) => void;
    onSelect: (s: Selection) => void;
    requiredPsi: number | null;
    diameterReferenceGpm?: number;
    /** The 1½″ counterfactual reading, or null when the comparison has no other column. */
    diameterSmall?: SeriesResult | null;
    result: SeriesResult;
    /** Every element's reading in the solved tree, by document id (solve.ts). */
    readings: ReturnType<typeof readingsById>;
    /** The header's ×: clear the selection. */
    onClose: () => void;
    branched?: boolean;
    /** The whole laid tree; `scenario` is the drawn line's projection of it. */
    tree: Scenario;
    outlets?: Record<string, { flowGpm: number | null; isolated: boolean; nozzlePsi: number | null }>;
    onLine?: (path: string[]) => void;
    onOpenWaterHammer?: () => void;
  } = $props();

  const unavailable = $derived(result.pump?.pressurePsi === null && result.pump?.status !== "empty");
  const nozzleReading = $derived(readings.nozzles.get(view.nozzleId));
  const nozzleFlowGpm = $derived(nozzleReading?.flowGpm ?? 0);
  const nozzlePressurePsi = $derived(nozzleReading?.pressurePsi ?? null);
  const last = $derived(scenario.sections.length - 1);
  const sectionId = (index: number) => scenario.sections[index].id!;
  const jointTarget = (joint: number): JointTarget => joint === 0
    ? { kind: "pump" }
    : { kind: "section", id: scenario.sections[joint - 1].id! };
  const setNozzleAim = (aimDeg: number) => onIntent({ kind: "set-nozzle-aim", line: view.path, aimDeg });
  const setNozzleOpen = (open: boolean) => onIntent({ kind: "set-nozzle-open", line: view.path, open });
  const setNozzleSetting = (flowGpm: number) => onIntent({ kind: "set-nozzle-setting", line: view.path, flowGpm });
  const setNozzlePattern = (pattern: number) => onIntent({ kind: "set-nozzle-pattern", line: view.path, pattern });
  const setNozzleSpec = (specId: string) => onIntent({ kind: "set-nozzle-spec", line: view.path, specId });
  const setNozzleRating = (rating: { ratedFlowGpm?: number; ratedPressurePsi?: number }) => onIntent({ kind: "set-nozzle-rating", line: view.path, ...rating });
  const setOutletSize = (outletSizeIn: number | undefined) => onIntent({ kind: "set-outlet-size", line: view.path, outletSizeIn });
  const toggleFitting = (joint: number, fitting: "adapter" | "valve") => onIntent({ kind: "toggle-fitting", line: view.path, joint: jointTarget(joint), fitting });
  const setEndElevation = (index: number, endElevationM: number) => onIntent({ kind: "set-end-elevation", line: view.path, sectionId: sectionId(index), endElevationM });
  const setSectionHose = (index: number, hoseSizeId: string) => onIntent({ kind: "set-section-hose", line: view.path, sectionId: sectionId(index), hoseSizeId });
  const setSectionC = (index: number, frictionCoefficient: number) => onIntent({ kind: "set-section-c", line: view.path, sectionId: sectionId(index), frictionCoefficient });
  const toggleLengthLock = (index: number) => onIntent({ kind: "toggle-length-lock", line: view.path, sectionId: sectionId(index) });
  const setSectionLength = (index: number, lengthM: number) => onIntent({ kind: "set-section-length", line: view.path, sectionId: sectionId(index), lengthM });
  const hoseSelectionIndex = $derived(selection?.kind === "section" ? sectionIndex(scenario, selection.id) : -1);
  const jointSelectionIndex = $derived(selection?.kind === "joint" ? jointIndex(scenario, selection.id) : null);
  const selectedJunction = $derived(jointSelectionIndex === null ? undefined : view.junctions.find((j) => j.joint === jointSelectionIndex));
  const floorOf = (m: number) => {
    const n = Math.round((m / floorM) * 1000) / 1000;
    if (n < 0) return Number.isInteger(n) ? `piso ${n}` : `entre pisos (${n.toFixed(1)})`;
    return Number.isInteger(n) ? `piso ${n + 1}` : `entre pisos (${(n + 1).toFixed(1)})`;
  };
  const specShort = (spec: (typeof NOZZLE_SPECS)[number]) =>
    spec.design === "open-end"
      ? scenario.nozzle.design === "open-end" ? "Punta abierta" : "Quitar pitón"
      : spec.design === "smooth-bore"
        ? `${tipName(spec.tipIn ?? 0)} · ${u.q(spec.ratedFlowGpm)} ${u.flow}`
        : spec.kind === "automatic"
          ? `${u.p(spec.ratedPressurePsi, 0)} ${u.pressure} · ${u.q(spec.minFlowGpm ?? 0, 0)}–${u.q(spec.maxFlowGpm ?? spec.ratedFlowGpm, 0)} ${u.flow}`
          : spec.kind === "selectable" ? `Selector ${u.q(spec.settingsGpm[0], 0)}–${u.q(spec.settingsGpm.at(-1), 0)} ${u.flow}` : `${u.q(spec.ratedFlowGpm)} ${u.flow}`;
  const design = $derived(scenario.nozzle.design);
  const displayNozzle = $derived(resolvedNozzle(scenario.sections, scenario.nozzle));
  const aim = $derived(scenario.nozzle.aimDeg);
  const reach = $derived(streamReach(scenario.nozzle, nozzleFlowGpm, nozzlePressurePsi ?? 0));
  const reachTable = $derived(reachTableFor(scenario.nozzle));
  const nozzleSpec = $derived(NOZZLE_SPECS.find((spec) => spec.id === scenario.nozzle.specId));
  const specLabel = $derived(nozzleSpec ? labelOfSpec(nozzleSpec.id) : undefined);
  const manufacturer: Source | null = $derived(nozzleSpec?.manufacturerSource ? SOURCES[nozzleSpec.manufacturerSource] : null);
  const nozzleInlet = $derived(scenario.nozzle.inletIn ?? nozzleSpec?.inletIn);
  const hoseCoupling = $derived(couplingOf(scenario.sections[last]));
  const manufacturerSpecs = NOZZLE_SPECS.filter((spec) => spec.manufacturerSource);

  /** Below its rating by more than 5 %: it gives less than its rated flow (MODEL §3.13). An open end has no rating. */
  const short = $derived(
    design !== "open-end" && scenario.nozzle.kind !== "automatic" && result.state === "flowing" && nozzlePressurePsi !== null && nozzlePressurePsi < scenario.nozzle.ratedPressurePsi * 0.95,
  );
  const autoBand = $derived(
    scenario.nozzle.kind === "automatic"
      ? { min: scenario.nozzle.minFlowGpm ?? 0, max: scenario.nozzle.maxFlowGpm ?? scenario.nozzle.ratedFlowGpm }
      : null,
  );
  const autoRegime = $derived.by(() => {
    if (!autoBand || result.state !== "flowing") return null;
    if (nozzleFlowGpm < autoBand.min - 0.05) return "below-min" as const;
    if (nozzleFlowGpm > autoBand.max + 0.05) return "above-max" as const;
    return "regulating" as const;
  });
  const autoUnderPumped = $derived(
    autoBand !== null &&
      result.state === "flowing" &&
      nozzlePressurePsi !== null &&
      nozzlePressurePsi >= scenario.nozzle.ratedPressurePsi * 0.95 &&
      nozzleFlowGpm < autoBand.max * 0.6,
  );
  const nozzleKind = $derived(
    design === "smooth-bore"
      ? `Boquilla ${tipName(scenario.nozzle.tipIn ?? 0)} · ${u.q(displayNozzle.ratedFlowGpm)} ${u.flow}`
      : scenario.nozzle.kind === "automatic"
        ? `Automático · ${u.q(scenario.nozzle.minFlowGpm ?? 0, 0)}–${u.q(scenario.nozzle.maxFlowGpm ?? scenario.nozzle.ratedFlowGpm, 0)} ${u.flow}`
        : scenario.nozzle.kind === "selectable" ? "Selector de caudal" : "Caudal fijo",
  );
  /** The engine's reaction at the solved flow (MODEL.md §3.6); the panel only formats it. */
  const reaction = $derived(reactionAt(scenario, { flowGpm: nozzleFlowGpm, nozzlePressurePsi }, scenario.methodId));
  const fmt = (x: number, digits = 2) => x.toLocaleString("es-PE", { maximumFractionDigits: digits });
  function tipName(d: number) {
    const eighths = Math.round(d * 16);
    const whole = Math.floor(eighths / 16);
    const rest = eighths % 16;
    const g = rest === 0 ? 1 : rest % 8 === 0 ? 8 : rest % 4 === 0 ? 4 : rest % 2 === 0 ? 2 : 1;
    const frac = rest === 0 ? "" : `${rest / g}/${16 / g}`;
    return `${whole ? whole + (frac ? " " : "") : ""}${frac}″`;
  }
  const specGroups = $derived([
    { label: "Combinado", design: "fog", filter: (spec: (typeof NOZZLE_SPECS)[number]) => spec.design === "fog" && spec.kind !== "automatic" },
    { label: "Automático · presión constante", design: "fog-auto", filter: (spec: (typeof NOZZLE_SPECS)[number]) => spec.kind === "automatic" },
    { label: `Chorro sólido · ${u.p(50, 0)} ${u.pressure}`, design: "smooth-bore", filter: (spec: (typeof NOZZLE_SPECS)[number]) => spec.design === "smooth-bore" },
    { label: "Sin pitón", design: "open-end", filter: (spec: (typeof NOZZLE_SPECS)[number]) => spec.design === "open-end" },
  ] as const);
</script>

{#snippet closeSelection()}
  {#if selection}
    <button type="button" class="close" aria-label="Quitar selección (Esc)" title="Quitar selección (Esc)" onclick={onClose}>×</button>
  {/if}
{/snippet}

{#snippet reachReading()}
  <section class="reach-reading" aria-label="Alcance del chorro">
    <b>{unavailable ? "Alcance sin calcular" : result.state !== "flowing" ? "Sin chorro" : reachLabel(reach, u)}</b>
    <div class="aim-control">
      <label for="stream-aim">Inclinación sobre la horizontal <strong>{aim}°</strong></label>
      <input id="stream-aim" type="range" min="0" max="90" step="1" value={aim} aria-valuetext={`${aim} grados sobre la horizontal`}
        oninput={e => setNozzleAim(e.currentTarget.valueAsNumber)} />
      <div class="aim-scale" aria-hidden="true"><span>0°</span><span>90°</span></div>
    </div>
    {#if reachTable?.testAngleDeg != null}
      {@const testAngle = reachTable.testAngleDeg}
      <div class="aim-source"><span>Ensayo de referencia · <b>{reachTable.testAngleDeg}°</b></span>
        {#if aim !== testAngle}<button type="button" onclick={() => setNozzleAim(testAngle)}>Usar {reachTable.testAngleDeg}°</button>{/if}
      </div>
    {:else}
      <p>{reachTable ? "La tabla de alcance no indica el ángulo de ensayo." : "Sin ángulo de ensayo documentado para esta configuración."}</p>
    {/if}
    {#if result.state === "flowing"}
      {#if reach.angleProjectionM !== null}
        <p>Distancia horizontal hasta volver a la altura del pitón. La tabla solo documenta el ensayo a {reachTable?.testAngleDeg}°.</p>
      {/if}
      {#if reach.fitted}
        <p>Distancia horizontal hasta donde caen las últimas gotas en chorro directo y aire quieto. La forma del arco es ilustrativa.</p>
      {:else if reach.referenceM !== null}
        <p>Alcance total estimado en Directo{reachTable?.testAngleDeg != null ? ` a ${reachTable.testAngleDeg}°` : " (ángulo sin indicar)"}: ≈ {u.l(reach.referenceM, 0)} {u.length} al caudal y presión actuales.</p>
      {:else}
        <p>{reachTable ? "La presión del pitón está fuera del intervalo de ensayo." : "Sin tabla de alcance para esta configuración."}</p>
      {/if}
      {#if reach.testPoint && reachTable}
        {@const point = reach.testPoint}
        <div class="reach-test">
          <strong>Ensayo publicado más cercano</strong>
          <p>Directo a {reachTable.testAngleDeg}° · {u.p(point.pressurePsi, 0)} {u.pressure} · {u.q(point.flowGpm, 0)} {u.flow}</p>
          <p>Alcance total <b>{u.l(point.overallM, 0)}&nbsp;{u.length}</b> · Alcance efectivo <b>{u.l(point.effectiveM, 0)}&nbsp;{u.length}</b></p>
        </div>
      {/if}
      {#if reachTable}<p>Intervalo de presión: {u.p(reachTable.psi[0], 0)}–{u.p(reachTable.psi[1], 0)} {u.pressure}.</p>{/if}
      <div class="reach-limit">
        {#if reach.referenceM !== null && reachTable}
          {#if reachTable.maxTableDeviationPct !== null}
            <p>Referencia de ensayo: la mayor diferencia entre la fórmula y los {reachTable.fitRows} puntos de la tabla es de aproximadamente {String(reachTable.maxTableDeviationPct).replace(".", ",")} %.</p>
          {:else}
            <p>La referencia se ajustó a solo dos puntos de ensayo.</p>
          {/if}
        {/if}
        <p>El margen de error en campo es desconocido. El cálculo omite el viento y la deriva lateral.</p>
      </div>
    {:else}<p>El alcance se muestra cuando esta línea entrega agua.</p>{/if}
    <p><a href={resolve("/acerca-de") + "#alcance"}>Cómo se estima el alcance</a></p>
  </section>
{/snippet}

<aside class="inspector">
  {#if selection === null}
    <header class:sticky={selection !== null}>
      {@render closeSelection()}
      <h3>Partes</h3>
      <p>Toca una parte, aquí o en el dibujo, para editarla. Teclas <code>[</code> / <code>]</code> recorren la línea; clic derecho para más opciones.</p>
    </header>
    <nav class="parts" aria-label="Partes de la línea">
      <button type="button" onclick={() => onSelect({ kind: "pump" })}>Bomba · descargas</button>
      {#each scenario.sections as s, i (s.id)}
        <button type="button" onclick={() => onSelect({ kind: "section", id: s.id! })}>Tramo {i + 1} · {u.l(s.lengthM)} {u.length} de {s.diameterIn.toString().replace(".5", "½")}″</button>
        {#if i < last}<button type="button" class="joint" onclick={() => onSelect({ kind: "joint", id: s.id! })}>{jointName(scenario, i + 1, view.junctions)}</button>{/if}
      {/each}
      <button type="button" onclick={() => onSelect({ kind: "nozzle", id: scenario.nozzle.id! })}>{scenario.nozzle.design === "open-end" ? "Punta abierta · sin pitón" : `Pitón · ${scenario.nozzle.open ? "abierto" : "cerrado"}`}</button>
    </nav>
  {:else if selection.kind === "pump"}
    {@const outlet = scenario.source.outletSizeIn}
    <header class:sticky={selection !== null}>
      {@render closeSelection()}
      <h3>Bomba · descargas</h3>
      <p>{tree?.discharges ? "Descarga seleccionada" : "Descarga 1"} → línea de {scenario.sections.length} {scenario.sections.length === 1 ? "tramo" : "tramos"} · la presión, arriba</p>
    </header>
    <div>
      <div class="label">Tamaño de la salida</div>
      <div class="seg" role="radiogroup" aria-label="Tamaño de la salida">
        {#if !tree?.discharges}<button type="button" role="radio" aria-checked={outlet === undefined} class:on={outlet === undefined} onclick={() => setOutletSize(undefined)}>Igual a la manguera</button>{/if}
        {#each [1.5, 2.5, 3] as d (d)}
          <button type="button" role="radio" aria-checked={outlet === d} class:on={outlet === d} onclick={() => setOutletSize(d)}>{d.toString().replace(".5", "½")}″</button>
        {/each}
      </div>
    </div>
    <JointControls {scenario} junctions={view.junctions} flowGpm={jointFlowGpm(result, 0)} joint={0} onToggle={(kind) => toggleFitting(0, kind)} />
  {:else if selection.kind === "nozzle"}
    {@const n = displayNozzle}
    <header class:sticky={selection !== null}>
      {@render closeSelection()}
      {#if design === "open-end"}
        <h3>Sin pitón</h3>
        <p>Punta abierta · el agua sale por el acople de {tipName(endBoreIn(scenario.sections))}</p>
      {:else}
        <h3>{manufacturer ? specLabel : design === "smooth-bore" ? "Pitón de chorro sólido" : n.kind === "automatic" ? "Pitón automático" : n.kind === "selectable" ? "Pitón combinado" : "Pitón"}</h3>
        <p>{nozzleKind} · {u.p(n.ratedPressurePsi)} {u.pressure} {design === "smooth-bore" ? "de referencia" : "nominal"}{manufacturer && design === "smooth-bore" ? " · dimensiones según fabricante" : manufacturer ? " · ficha del fabricante" : n.specId === null || !nozzleSpec ? " · personalizado" : " · genérico"}</p>
      {/if}
    </header>
    {#if selection.reachFirst}{@render reachReading()}{/if}
    {#if design === "open-end"}
      <p class="note">
        No hay manija: la línea fluye mientras esté cargada, y se corta en la bomba. Sin boquilla, la manguera
        misma limita el caudal: mucha agua, poca presión en la punta y un chorro sin forma. Q = 29,84 · c · d² · √p
        con c = 0,90 supuesto (boca de hidrante, NFPA 291; no hay coeficiente publicado para una manguera abierta).
      </p>
    {:else if design === "smooth-bore"}
      <section class="operate" aria-label="Operar el pitón">
        <div>
          <div class="label">Manija</div>
          <div class="lever" role="radiogroup" aria-label="Manija" data-tour="manija">
            <button type="button" role="radio" aria-checked={!n.open} class:on={!n.open} onclick={() => setNozzleOpen(false)}>Cerrado</button>
            <button type="button" role="radio" aria-checked={n.open} class:on={n.open} onclick={() => setNozzleOpen(true)}>Abierto</button>
          </div>
        </div>
        <p class="note">Chorro sólido: sin anillo ni patrón; el caudal sale de la boquilla, Q = 29,7 · d² · √NP.</p>
      </section>
    {:else}

    <!-- Operating controls first, so they show at the phone sheet's peek (UX.md §10.7, UX-03); choosing the model is configuration and comes after. -->
    <!-- Drawn (Close-up) or plain controls, by preference; both complete (UX.md §10.1). -->
    {#if prefs.controls === "drawn"}
      <NozzleCloseUp
        nozzle={n}
        flowGpm={nozzleFlowGpm}
        onOpen={(open) => setNozzleOpen(open)}
        onSetting={(q) => setNozzleSetting(q)}
        onPattern={(p) => setNozzlePattern(p)}
      />
    {:else}
    <section class="operate" aria-label="Operar el pitón">
      <div>
        <div class="label">Manija</div>
        <div class="lever" role="radiogroup" aria-label="Manija" data-tour="manija">
          <button type="button" role="radio" aria-checked={!n.open} class:on={!n.open} onclick={() => setNozzleOpen(false)}>Cerrado</button>
          <button type="button" role="radio" aria-checked={n.open} class:on={n.open} onclick={() => setNozzleOpen(true)}>Abierto</button>
        </div>
      </div>

      {#if n.kind === "selectable"}
        <div>
          <div class="label">Caudal (anillo) · {u.flow}</div>
          <div class="seg" role="radiogroup" aria-label="Caudal">
            {#each n.settingsGpm as q (q)}
              <button type="button" role="radio" aria-checked={q === n.ratedFlowGpm} class:on={q === n.ratedFlowGpm} onclick={() => setNozzleSetting(q)}>{u.q(q, 0)}</button>
            {/each}
          </div>
        </div>
      {/if}

      <div>
        <div class="label">Patrón</div>
        <input
          class="pattern"
          type="range"
          min="0"
          max="1"
          step="0.01"
          aria-label="Patrón: chorro directo a neblina amplia"
          value={n.pattern}
          oninput={(e) => setNozzlePattern(e.currentTarget.valueAsNumber)}
        />
        <div class="ends"><span>Chorro directo</span><span>Neblina amplia</span></div>
      </div>
    </section>
    {/if}
    <div class="style-switch">
      <button type="button" onclick={() => setControls(prefs.controls === "drawn" ? "plain" : "drawn")}>{prefs.controls === "drawn" ? "Ver controles simples" : "Ver pitón dibujado"}</button>
    </div>
    {/if}

    {#if !selection.reachFirst}{@render reachReading()}{/if}

    {#if manufacturer && nozzleSpec && design !== "open-end"}
      <section class="equipment-rating" aria-label="Ficha del pitón">
        <div><span>Nominal seleccionado</span><b>{u.q(n.ratedFlowGpm)} {u.flow} a {u.p(n.ratedPressurePsi)} {u.pressure}</b></div>
        <div><span>Entrega calculada</span><b>{unavailable ? "—" : u.q(nozzleFlowGpm)} {u.flow} · {u.p(nozzlePressurePsi)} {u.pressure}</b></div>
        <div><span>Entrada</span><b>{tipName(nozzleInlet ?? nozzleSpec.inletIn)} · {nozzleInlet === hoseCoupling ? "acople directo" : "requiere adaptador"}</b></div>
        <details>
          <summary>Ficha y alcance del modelo</summary>
          <p><a href={manufacturer.url} target="_blank" rel="noreferrer">{manufacturer.publisher}: {manufacturer.title}</a></p>
          <p>Fuera del punto nominal, el caudal se aproxima con Q ∝ √NP; no es una curva medida de este pitón. El patrón es visual y la reacción es calculada.</p>
          {#if n.kind === "selectable"}<p>Al elegir el modelo, el simulador inicia en {u.q(95, 0)} {u.flow}; no indica una posición de fábrica.</p>{/if}
          <p>La conexión compara diámetros; no verifica el tipo de rosca.</p>
        </details>
      </section>
    {/if}

    <!-- The force on the hands at the solved flow (MODEL.md §3.6, §7): the engine's numbers, formula substituted. -->
    {#if result.pump?.status === "empty"}
      <div class="tank-empty">
        <p class="warn" role="status">Tanque vacío · 0 {u.flow}. La presión aguas abajo es desconocida.</p>
        <button type="button" class="secondary" onclick={() => onIntent({ kind: "refill-tank" })}>Rellenar tanque</button>
      </div>
    {/if}
    {#if unavailable}
      <p class="warn" role="status">{pumpLimitMessage(result.pump!, u)}</p>
    {:else}
    <div class="reaction" role="status">
      <div><span class="label">Reacción</span> <b>{fmt(reaction.lbf, 0)} lbf</b> · {fmt(reaction.kgf, 0)} kgf</div>
      <div class="formula">
        <small>Fórmula de la fuente: diámetros en in, Q en US gpm, presión en psi.</small><br />
        {#if reaction.law === "smooth-bore"}
          NR = 1.57 · d² · NP = 1.57 × {fmt(reaction.inputs.tipIn, 4)}² × {fmt(reaction.inputs.nozzlePressurePsi, 1)} · Task Force Tips
        {:else if reaction.law === "fog"}
          NR = 0.0505 · Q · √NP = 0.0505 × {fmt(reaction.inputs.flowGpm, 1)} × √{fmt(reaction.inputs.nozzlePressurePsi, 1)} · Task Force Tips
        {:else if reaction.law === "fog-kg-per-gpm"}
          kg ≈ {fmt(reaction.inputs.kgfPerGpm)} × Q = {fmt(reaction.inputs.kgfPerGpm)} × {fmt(reaction.inputs.flowGpm, 1)} · Manual de Hidráulica CGBVP 2019, p. 46, válida a {u.p(reaction.inputs.atPsi)} {u.pressure}
        {:else}
          NR = 1.57 · c · d² · p = 1.57 × {fmt(reaction.inputs.coefficient)} × {fmt(reaction.inputs.boreIn, 3)}² × {fmt(reaction.inputs.pressurePsi, 1)} · cantidad de movimiento del chorro
        {/if}
      </div>
    </div>

    {/if}

    <!-- After the controls, so it appearing mid-turn doesn't move them under the finger. -->
    {#if autoBand}
      <p class:warn={autoUnderPumped} class:note={!autoUnderPumped} role="status">
        {#if autoUnderPumped}
          ⚠ El pitón automático sostiene {u.p(nozzlePressurePsi, 0)} {u.pressure} cerrando su deflector, pero solo entrega {u.q(nozzleFlowGpm, 0)} {u.flow} (banda {u.q(autoBand.min, 0)}–{u.q(autoBand.max, 0)} {u.flow}). El chorro se siente rígido aunque falta caudal: revisa la presión de bomba.
        {:else if autoRegime === "regulating"}
          Regulando presión constante ({u.p(n.ratedPressurePsi, 0)} {u.pressure}) · entregando {u.q(nozzleFlowGpm, 0)} {u.flow} dentro de {u.q(autoBand.min, 0)}–{u.q(autoBand.max, 0)} {u.flow}.
        {:else if autoRegime === "below-min"}
          Debajo del mínimo ({u.q(autoBand.min, 0)} {u.flow}): el deflector cerró al mínimo y la presión cayó a {u.p(nozzlePressurePsi, 0)} {u.pressure}.
        {:else if autoRegime === "above-max"}
          Por encima del máximo ({u.q(autoBand.max, 0)} {u.flow}): el deflector abrió al tope y la presión subió a {u.p(nozzlePressurePsi, 0)} {u.pressure}.
        {:else}
          Pitón automático: regula la presión a {u.p(n.ratedPressurePsi, 0)} {u.pressure} entre {u.q(autoBand.min, 0)} y {u.q(autoBand.max, 0)} {u.flow}.
        {/if}
      </p>
    {/if}
    {#if short}
      <p class="warn" role="status">
        ⚠ {u.p(nozzlePressurePsi, 0)} {u.pressure} en el pitón, por debajo de sus {u.p(n.ratedPressurePsi)} {u.pressure} nominales: da
        {u.q(nozzleFlowGpm, 0)} {u.flow}, no {u.q(n.ratedFlowGpm, 0)} {u.flow}. {branched ? "Sube la presión de la bomba o revisa las líneas abiertas." : "Sube la presión o toca «Ideal» en la bomba."}
      </p>
    {/if}

    <div>
      <label class="label" for="manufacturer-nozzle">Modelo de fabricante</label>
      <select id="manufacturer-nozzle" class="model-picker" value={manufacturer && design !== "open-end" ? n.specId ?? "" : ""}
        onchange={(e) => setNozzleSpec(e.currentTarget.value)}>
        <option value="" disabled>Elegir modelo…</option>
        {#each [true, false] as direct}
          {@const options = manufacturerSpecs.filter((spec) => (spec.inletIn === hoseCoupling) === direct)}
          {#if options.length}
            <optgroup label={direct ? "Acople directo" : "Requiere adaptador"}>
              {#each options as spec (spec.id)}<option value={spec.id}>{labelOfSpec(spec.id) ?? spec.id}</option>{/each}
            </optgroup>
          {/if}
        {/each}
      </select>
      <div class="sublabel">Modelos genéricos</div>
      {#each specGroups as group (group.design)}
        <div class="sublabel">{group.label}</div>
        <div class="seg wrap" role="radiogroup" aria-label={`Modelo de pitón: ${group.label}`}>
          {#each NOZZLE_SPECS.filter((spec) => !spec.manufacturerSource && group.filter(spec)) as spec (spec.id)}
            {@const on = spec.design === "open-end" ? design === "open-end" : design !== "open-end" && n.specId === spec.id}
            <button type="button" role="radio" aria-checked={on} class:on title={labelOfSpec(spec.id) ?? spec.id} onclick={() => setNozzleSpec(spec.id)}>{specShort(spec)}</button>
          {/each}
          {#if group.design === "fog" && n.specId === null && design === "fog" && n.kind !== "automatic"}<button type="button" role="radio" aria-checked="true" class="on" disabled>Personalizado</button>{/if}
        </div>
      {/each}
    </div>


    <NumberField
      label="Altura"
      value={scenario.sections[last].endElevationM}
      unit="m"
      step={0.5}
      bigStep={{ size: floorM, label: "piso" }}
      onchange={(m) => setEndElevation(last, m)}
    />
    <p class="note">{floorOf(scenario.sections[last].endElevationM)} · arrastra el pitón para moverlo</p>

    {#if design === "fog" && n.kind !== "automatic"}
    <details>
      <summary>Ajustes avanzados</summary>
      <NumberField label="Caudal nominal" value={n.ratedFlowGpm} unit="gpm" step={5} digits={0} onchange={(q) => setNozzleRating({ ratedFlowGpm: q })} />
      <NumberField label="Presión nominal" value={n.ratedPressurePsi} unit="psi" step={5} digits={0} onchange={(p) => setNozzleRating({ ratedPressurePsi: p })} />
    </details>
    {/if}

    {#if onOpenWaterHammer && design !== "open-end"}
      <button type="button" class="secondary hammer-btn" onclick={onOpenWaterHammer}>
        ⚡ Probar golpe de ariete al cerrar este pitón
      </button>
    {/if}

    <JointControls {scenario} junctions={view.junctions} flowGpm={jointFlowGpm(result, last + 1)} joint={last + 1} onToggle={(kind) => toggleFitting(last + 1, kind)} />
  {:else if selection.kind === "joint" && tree && onLine && selectedJunction && !selectedJunction.pump}
    {@const wye = selectedJunction}
    <header class:sticky={selection !== null}>
      {@render closeSelection()}
      <h3>{jointName(scenario, jointSelectionIndex!, view.junctions)}</h3>
      <p>Cada salida tiene su válvula: toca la palanca para abrir o cerrar · arrastra el bifurco para moverlo</p>
    </header>
    <JunctionPanel {tree} junction={wye} {outlets} {onIntent} {onLine} />
  {:else if selection.kind === "joint"}
    {@const j = jointSelectionIndex ?? 0}
    <header class:sticky={selection !== null}>
      {@render closeSelection()}
      <h3>{jointName(scenario, j, view.junctions)}</h3>
      <p>{j === 0 ? "Entre la bomba y el tramo 1" : j === scenario.sections.length ? `Entre el tramo ${j} y el pitón` : `Entre el tramo ${j} y el tramo ${j + 1}`} · arrastra el acople para moverlo</p>
    </header>
    <JointControls {scenario} junctions={view.junctions} flowGpm={jointFlowGpm(result, j)} joint={j} titled={false} onToggle={(kind) => toggleFitting(j, kind)} />
  {:else}
    {@const i = hoseSelectionIndex}
    {@const s = scenario.sections[i]}
    <header class:sticky={selection !== null}>
      {@render closeSelection()}
      <h3>Tramo {i + 1} de {scenario.sections.length}</h3>
      <p>C = {s.frictionCoefficient} · {s.hoseSizeId ? "valor publicado" : "valor manual"}</p>
    </header>
    <label class="field">
      <span class="label">Diámetro</span>
      <select id="section-hose-size" value={s.hoseSizeId ?? ""} onchange={(e) => setSectionHose(i, e.currentTarget.value)}>
        {#if s.hoseSizeId === null}<option value="">{s.diameterIn}″ (manual)</option>{/if}
        {#each HOSE_SIZES as size (size.id)}<option value={size.id}>{hoseSizeName(size, true)}</option>{/each}
      </select>
    </label>
    {#if diameterReferenceGpm !== undefined}
      <DiameterComparison {scenario} {result} small={diameterSmall} referenceGpm={diameterReferenceGpm} />
    {/if}
    <div class="lock-row">
      <span class="label">Largo</span>
      <button type="button" class="secondary lock-btn" class:on={!s.lengthFree} aria-pressed={!s.lengthFree} onclick={() => toggleLengthLock(i)}>
        <svg class="lock-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <rect x="4" y="7" width="8" height="6" rx="1.4" fill="currentColor" />
          {#if s.lengthFree}
            <path d="M5.8 7V5.4a2.2 2.2 0 0 1 4.4 0v0.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          {:else}
            <path d="M5.6 7V5.4a2.4 2.4 0 0 1 4.8 0V7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          {/if}
        </svg>
        {s.lengthFree ? "Libre" : "Largo fijo"}
      </button>
    </div>
    <NumberField label="Largo" hideLabel value={s.lengthM} unit="m" step={1} bigStep={{ size: 15, label: "15" }} digits={0} onchange={(m) => setSectionLength(i, m)} />
    <NumberField label="Altura al final" value={s.endElevationM} unit="m" step={0.5} bigStep={{ size: floorM, label: "piso" }} onchange={(m) => setEndElevation(i, m)} />
    {@const run = runsOf(scenario.sections)[i]}
    {@const rise = s.endElevationM - (i === 0 ? 0 : scenario.sections[i - 1].endElevationM)}
    {@const slack = s.lengthM - Math.hypot(run, rise)}
    {@const hose = readings.hoses.get(s.id!)}
    {@const sectionFlow = result.pump?.flowGpm === null || result.state === "unbalanced" ? null : hose?.flowGpm ?? null}
    {#if !unavailable}<p class="loss">Fricción en este tramo: <b>{u.p((hose?.frictionLossPsi ?? 0), 1)} {u.pressure}</b> a {u.q(sectionFlow, 0)} {u.flow}</p>{/if}
    <p class="note">
      {floorOf(s.endElevationM)} · recorrido horizontal {u.l(run)} {u.length}{slack >= 0.5 ? ` · holgura ${u.l(slack, 1)} ${u.length}` : " · tenso"}
    </p>
    <p class="note">
      {modeOf(s) === "tether"
        ? "Largo fijo: arrastra el acople dentro del alcance de la manguera; la altura no puede superar su largo."
        : "Libre: arrastra el acople y la manguera se ajusta al largo necesario."}
    </p>
    <HoseCalibrator
      section={s}
      riseM={rise}
      methodId={scenario.methodId}
      onApplyC={(c) => setSectionC(i, c)}
      onResetHose={(id) => setSectionHose(i, id)}
    />
  {/if}
  {#if selection?.kind === "joint" && jointSelectionIndex === scenario.sections.length}
    <div class="end-joint-nav">
      <button type="button" onclick={() => onSelect({ kind: "section", id: scenario.sections[last].id! })}>Ver tramo {scenario.sections.length}</button>
      <button type="button" onclick={() => onSelect({ kind: "nozzle", id: scenario.nozzle.id! })}>Ver pitón</button>
    </div>
  {:else if selection}
    <Actions target={selection} {scenario} {view} tree={tree ?? scenario} {requiredPsi} place="panel" {onIntent} />
  {/if}
</aside>

<style>
  .reach-reading { padding: 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--accent-soft); }
  .aim-control { margin: 12px 0 6px; }
  .aim-control label, .aim-scale, .aim-source { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .aim-control label, .aim-source { font-size: 13px; }
  .aim-control input { display: block; width: 100%; height: 32px; margin: 0; accent-color: var(--accent); }
  .aim-scale { font-size: 11px; color: var(--muted); }
  .aim-source { margin-top: 8px; }
  .aim-source button { min-height: 44px; padding: 4px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: var(--accent); cursor: pointer; }
  .reach-test { margin-top: 10px; font-size: 13px; }
  .reach-limit { margin-top: 10px; padding-top: 4px; border-top: 1px solid var(--line); }
  .reach-reading b { color: var(--ink); }
  .reach-reading p { margin: 6px 0 0; font-size: 13px; color: var(--muted); }
  .model-picker { width: 100%; min-height: 44px; margin: 6px 0 12px; padding: 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: var(--ink); font: inherit; }
  .equipment-rating { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--line); border-radius: 10px; font-size: 13px; }
  .equipment-rating > div { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .equipment-rating span { color: var(--muted); }
  .equipment-rating b { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .equipment-rating p { margin: 8px 0 0; }
  .equipment-rating a { color: var(--accent); }

  .inspector { position: relative; background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-card); padding: 14px; display: grid; gap: 14px; align-content: start; min-width: 0; }
  .inspector > * { min-width: 0; }
  .operate { display: grid; gap: 10px; }
  .reaction { display: grid; gap: 3px; padding: 10px 12px; border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--surface-2); }
  .reaction b { font-family: var(--font-mono); }
  .reaction .formula { font-size: 12px; color: var(--muted); }
  .sublabel { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin: 6px 0 4px; }
  .style-switch { display: flex; justify-content: flex-end; margin: -8px 0 -6px; }
  .style-switch button { min-height: 44px; padding: 0 4px; border: 0; background: transparent; color: var(--accent); font-size: 13px; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
  header { position: relative; background: var(--surface); padding-bottom: 6px; }
  header.sticky { position: sticky; top: var(--pump-height, 0px); min-height: 44px; padding-right: 36px; z-index: 2; }
  header code { font-family: var(--font-mono); font-size: 12px; padding: 0 4px; border-radius: 4px; border: 1px solid var(--line); background: var(--surface-2); }
  .inspector :global(button), .inspector :global(input), .inspector :global(select) { scroll-margin-top: 100px; }
  header h3 { margin: 0; font-size: 16px; font-weight: 750; }
  .close { position: absolute; top: 0; right: -8px; width: 44px; height: 44px; border: 0; border-radius: var(--radius-sm); background: transparent; font-size: 22px; color: var(--muted); cursor: pointer; }
  .close:hover { background: var(--band); color: var(--ink); }
  .parts { display: grid; gap: 5px; }
  .parts button { min-height: 44px; padding: 0 12px; text-align: left; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface-2); cursor: pointer; font-size: 14px; font-weight: 550; }
  .parts button:hover { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .parts .joint { min-height: 44px; margin-left: 16px; font-size: 13px; color: var(--muted); background: var(--surface); border-style: dashed; }
  .end-joint-nav { display: flex; flex-wrap: wrap; gap: 6px; }
  .end-joint-nav button { min-height: 44px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; font-size: 14px; }
  header p { margin: 2px 0 0; color: var(--muted); font-size: 13px; }
  .label { font-size: 12px; color: var(--muted); margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.04em; }
  .field { display: grid; gap: 6px; }
  .field .label { margin: 0; }
  select { height: 44px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); padding: 0 10px; }
  .lever { display: grid; grid-template-columns: 1fr 1fr; background: var(--band); border-radius: 12px; padding: 4px; }
  .lever button { min-height: 44px; border: 0; border-radius: 9px; background: transparent; font-weight: 700; color: var(--muted); cursor: pointer; }
  .lever .on { background: var(--water); color: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2); }
  .seg { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 4px; }
  .seg button { min-height: 44px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); font-weight: 600; cursor: pointer; }
  .seg .on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .pattern { width: 100%; accent-color: var(--water); height: 32px; }
  .ends { display: flex; justify-content: space-between; font-size: 12px; color: var(--muted); }
  .seg.wrap { grid-auto-flow: row; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); }
  .warn { margin: 0; padding: 8px 10px; border-radius: 8px; background: color-mix(in srgb, var(--warn) 12%, transparent); color: var(--warn); font-size: 13px; }
  .loss { margin: -4px 0 0; font-size: 14px; color: var(--muted); }
  .loss b { color: var(--ink); }
  .note { margin: -8px 0 0; font-size: 12px; color: var(--muted); }
  details { display: grid; gap: 10px; }
  details[open] { padding-bottom: 4px; }
  summary { cursor: pointer; color: var(--accent); font-size: 14px; margin-bottom: 10px; }
  .secondary { justify-self: start; min-height: 44px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; }
  .hammer-btn { justify-self: stretch; text-align: left; font-weight: 650; border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); color: var(--accent); background: var(--accent-soft); }
  .lock-btn { display: inline-flex; align-items: center; gap: 6px; }
  .lock-icon { flex: none; }
  .tank-empty { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .tank-empty .warn { flex: 1 1 180px; }
  .tank-empty .secondary { flex: none; }
  .lock-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: -8px; }
  .lock-row .label { margin: 0; }
  .secondary.on { border-color: var(--accent); color: var(--accent); }
  .secondary:disabled { opacity: 0.5; cursor: default; }
</style>

<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { BUILTIN_APPARATUS, M11_5_APPARATUS } from "$lib/apparatus.ts";
  import { apparatusProblem, type Apparatus } from "../../model/commands/apparatus.ts";
  import { apparatusProblemText } from "$lib/format/intents.ts";
  import { balanceMessage, deliveredFlow, enduranceLabel, hydrantLimitMessage, poolRangeMessage, pumpLimitMessage } from "$lib/readings.ts";
  import { POOL } from "$hydraulics/pool.ts";
  import type { HydrantCase, HydrantSupply } from "$hydraulics/supply.ts";
  import { tankMinutes, type Tank } from "$hydraulics/tank.ts";
  import type { Scenario } from "$hydraulics/scenario.ts";
  import type { ScenarioTreeResult, TreeSegmentResult } from "$hydraulics/solve.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { Intent } from "../../model/commands/intents.ts";
  import Gauge from "./Gauge.svelte";
  import Tape from "./Tape.svelte";
  import NumberField from "./NumberField.svelte";
  import HydrantControls from "./HydrantControls.svelte";
  import PumpCurvePanel from "./PumpCurvePanel.svelte";
  import SupplyPanel from "./SupplyPanel.svelte";
  import TankPanel from "./TankPanel.svelte";
  import TruckPanel from "./TruckPanel.svelte";

  // Interactive Pump Panel (docs/UX.md "Interactive Pump Panel, Act I.3").
  // Mirrors the fireground pump operator's panel: compound intake gauge, master
  // discharge & throttle/governor, 3-way supply changeover bay, and individually
  // gated discharges (0-100 % partial gating with live downstream gauges).
  let {
    scenario,
    result,
    pumpResult,
    network = null,
    tank,
    totalFlow,
    clockRunning,
    ghostPoint = null,
    onIntent,
    onToggleClock,
    onViewLine,
    onOpenWaterHammer,
    onOpenManual,
  }: {
    scenario: Scenario;
    result: SeriesResult;
    pumpResult: SeriesResult;
    network?: ScenarioTreeResult | null;
    tank: Tank | undefined;
    totalFlow: number | null;
    clockRunning: boolean;
    ghostPoint?: { flowGpm: number; pressurePsi: number } | null;
    onIntent: (intent: Intent) => void;
    onToggleClock: () => void;
    onViewLine: (path: string[]) => void;
    onOpenWaterHammer?: () => void;
    onOpenManual?: () => void;
  } = $props();

  const source = $derived(scenario.source);
  const operation = $derived(pumpResult.pump);
  const actualPsi = $derived(operation ? operation.pressurePsi : source.pressurePsi);
  const rpmMode = $derived(source.pump?.mode === "rpm");
  const controlValue = $derived(rpmMode ? source.pump!.speedRpm : source.pressurePsi);
  const branched = $derived(!!network);
  const rated = $derived(scenario.nozzle.design !== "open-end");
  const required = $derived(result.requiredPumpPressurePsi);
  const mark = $derived(!branched && rated ? required ?? undefined : undefined);
  const atIdeal = $derived(required !== null && Math.abs((actualPsi ?? -Infinity) - required) < 0.5);

  function setControl(value: number) {
    if (rpmMode) onIntent({ kind: "set-pump-speed", speedRpm: value });
    else onIntent({ kind: "set-source-pressure", pressurePsi: value });
  }

  let resume = $state<number | null>(null);
  const idling = $derived(controlValue === 0);
  const idle = () => {
    if (idling && resume !== null) {
      const back = resume;
      resume = null;
      setControl(back);
      return;
    }
    resume = controlValue;
    setControl(0);
  };
  $effect(() => {
    if (controlValue !== 0) resume = null;
  });
  const resumeText = $derived(resume === null ? "" : rpmMode ? `${resume} rpm` : `${u.p(resume, 0)} ${u.pressure}`);

  const bar = $derived(!rpmMode && u.pressure === "bar");
  const tape = $derived(
    rpmMode && source.pump
      ? {
          min: source.pump.curve.minRpm,
          max: source.pump.curve.maxRpm,
          step: 50,
          major: 500,
          px: 10,
          unit: "rpm",
          presets: [3000, 3500, 4000, 4500, 5000].filter((v) => v <= source.pump!.curve.maxRpm),
        }
      : bar
        ? { min: 0, max: Math.floor(u.to(400, "psi") * 10) / 10, step: 0.1, major: 1, px: 8, unit: "bar", presets: [4, 7, 10, 14, 17] }
        : { min: 0, max: 400, step: 1, major: 10, px: 8, unit: "psi", presets: [50, 100, 150, 200, 250] },
  );
  const shown = $derived(rpmMode ? controlValue : u.to(controlValue, "psi"));
  const fromShown = (v: number) => (rpmMode ? v : u.from(v, "psi"));
  const tapeText = (v: number) => (bar ? v.toLocaleString("es-PE", { maximumFractionDigits: 1 }) : String(v));

  const supplyKind = $derived<"tank" | "hydrant" | "pool">(source.hydrant ? "hydrant" : source.pool ? "pool" : "tank");
  const intakePsi = $derived(
    supplyKind === "tank"
      ? 0
      : operation
        ? (operation.intakePsi ?? null)
        : 0,
  );
  const pumpAddedPsi = $derived(
    operation
      ? (operation.addedPsi ?? (supplyKind === "tank" ? operation.pressurePsi : null))
      : null,
  );
  // 1 psi = 2.03602 inHg (standard mercury column at 0 °C).
  const vacuumInHg = $derived(intakePsi !== null && intakePsi < 0 ? -intakePsi * 2.03602 : null);

  // Compound intake gauge angle: -15 psi (-30.5 inHg) → -135°, 0 → -45°, +150 psi → +135°.
  const intakeAngle = $derived.by(() => {
    const p = intakePsi ?? 0;
    if (p < 0) return -45 + (Math.max(-15, p) / 15) * 90;
    return -45 + (Math.min(150, p) / 150) * 180;
  });

  const issue = $derived(network?.issues[0] ?? pumpResult.issues[0]);
  const statusText = $derived.by(() => {
    if (operation?.pressurePsi === null) return pumpLimitMessage(operation, u, false);
    if (operation?.status === "stopped") return "Bomba detenida · descarga aislada";
    if (issue) return balanceMessage(issue, u, false);
    if (operation?.status === "limited" && source.pump) return `Límite de giro (${source.pump.curve.maxRpm} rpm)`;
    if (pumpResult.flowGpm > 0) return "Entregando agua";
    return "Sin caudal · compuertas o pitones cerrados";
  });
  const statusWarn = $derived(
    operation?.pressurePsi === null ||
      operation?.status === "limited" ||
      !!operation?.poolLimit ||
      !!operation?.hydrantLimit ||
      !!issue,
  );

  const designTank = $derived(source.tank);
  const currentTank = $derived(tank ?? designTank);
  const endurance = $derived(currentTank ? tankMinutes(currentTank, totalFlow) : null);
  const tankPct = $derived(currentTank && currentTank.capacityGal > 0 ? Math.max(0, Math.min(100, (currentTank.remainingGal / currentTank.capacityGal) * 100)) : 0);

  const openDischarges = $derived(scenario.discharges ? scenario.discharges.filter((d) => d.open && (d.opening ?? 1) > 0).length : 0);

  function branchResult(id: string): TreeSegmentResult | undefined {
    return network?.root.branches.find((b) => b.id === id);
  }

  function valveLossOf(seg: TreeSegmentResult | undefined): number {
    if (!seg) return 0;
    const term = seg.result.terms.find((t) => t.lawId === "valve.partial");
    return term ? term.valuePsi : 0;
  }

  function boreLabel(d: number): string {
    return `${d.toString().replace(".5", "½")}″`;
  }

  function apparatusIssue(app: Apparatus): string | null {
    const p = apparatusProblem(scenario, app);
    return p ? apparatusProblemText(p) : null;
  }

  const editHydrant = (changes: Partial<HydrantSupply>) => onIntent({ kind: "set-hydrant", changes });

  type HelpTopicId = "governor" | "compound" | "priming" | "ideal-cx" | "siamese";
  const HELP_TOPICS: Record<HelpTopicId, { title: string; text: string }> = {
    "ideal-cx": {
      title: "Bomba ideal vs. Waterous CX",
      text: "La bomba ideal sostiene cualquier presión sin límite de motor. La curva Waterous CX aplica el techo real de giro (2600–5000 rpm) y permite calcular admisión desde hidrante o piscina.",
    },
    compound: {
      title: "Admisión compuesta (VAC / residual)",
      text: "A la derecha del cero mide presión positiva residual de hidrante; a la izquierda (VAC, inHg) mide vacío al aspirar de piscina. Mantén ≥ 20 psi residual en hidrante para evitar colapso.",
    },
    governor: {
      title: "Gobernador vs. RPM fijas",
      text: "El gobernador ajusta el acelerador automáticamente para sostener la presión pedida hasta el tope de la curva. En RPM fijas el motor mantiene velocidad constante y la presión varía al abrir o cerrar descargas.",
    },
    priming: {
      title: "Cebado y succión de piscina",
      text: "Asume bomba ya cebada con agua fría al nivel del mar (Waterous F-2093, 250–1000 gpm). Mayor altura de aspiración o succión de 5″ reduce el margen de vacío disponible.",
    },
    siamese: {
      title: "Siamesa / red de hidrante",
      text: "Conectar 2 líneas en entradas separadas reduce a un cuarto la fricción de abastecimiento y evita la pérdida extra de la siamesa al caudal total.",
    },
  };
  let openHelp = $state<HelpTopicId | null>(null);
  function toggleHelp(topic: HelpTopicId) {
    openHelp = openHelp === topic ? null : topic;
  }

  let transitionNote = $state<string | null>(null);
  function selectWaterSource(next: "tank" | "hydrant" | "pool") {
    if ((next === "hydrant" || next === "pool") && !source.pump) {
      transitionNote =
        next === "hydrant"
          ? "Se activó automáticamente la curva Waterous CX para modelar la admisión del hidrante."
          : "Se activó automáticamente la curva Waterous CX para modelar la aspiración de piscina.";
    } else {
      transitionNote = null;
    }
    onIntent({ kind: "set-water-source", source: next });
  }
  function togglePumpCurve() {
    if (source.pump && (supplyKind === "hydrant" || supplyKind === "pool")) {
      transitionNote = "Volver a bomba ideal desconecta hidrante/piscina y regresa el abastecimiento a tanque.";
    } else if (!source.pump) {
      transitionNote = "Curva Waterous CX activada: ahora la descarga respeta el tope de giro y admite hidrante/piscina.";
    } else {
      transitionNote = null;
    }
    onIntent({ kind: "set-pump-installed", installed: !source.pump });
  }

  const disabledApparatusHints = $derived(
    BUILTIN_APPARATUS.map((app) => ({
      name: app.id === M11_5_APPARATUS.id ? "M11-5" : "Genérico",
      problem: scenario.apparatusName === app.name ? null : apparatusIssue(app),
    })).filter((x): x is { name: string; problem: string } => x.problem !== null),
  );
</script>

<section class="deck" aria-label="Panel de bomba interactivo">
  <!-- Nameplate & apparatus selector -->
  <header class="deck-head">
    <div class="plate">
      <span class="badge">Panel de bomba</span>
      <h2>{scenario.apparatusName ?? "Bomba de la tendida"}</h2>
      <span class="spec-pill">
        {source.pump ? `Waterous CX · ${source.pump.curve.maxRpm} rpm` : "Bomba ideal (sin límite de curva)"}
      </span>
    </div>
    <div class="plate-actions">
      {#each BUILTIN_APPARATUS as app (app.id)}
        {@const prob = apparatusIssue(app)}
        {@const active = scenario.apparatusName === app.name}
        <button
          type="button"
          class="plate-btn"
          class:active
          disabled={!!prob || active}
          title={prob ?? `Aplicar perfil ${app.name}`}
          onclick={() => onIntent({ kind: "apply-apparatus", apparatus: app })}
        >
          {app.id === M11_5_APPARATUS.id ? `M11-5 · ${app.outlets.length} salidas` : `Genérico · ${app.outlets.length} salidas`}
        </button>
      {/each}
      <button
        type="button"
        class="plate-btn"
        onclick={togglePumpCurve}
      >
        {source.pump ? "Usar bomba ideal" : "Instalar curva CX"}
      </button>
      <button
        type="button"
        class="help-dot"
        aria-label="Ayuda sobre bomba ideal vs. Waterous CX"
        aria-expanded={openHelp === "ideal-cx"}
        onclick={() => toggleHelp("ideal-cx")}
      >?</button>
      {#if onOpenWaterHammer}
        <button type="button" class="plate-btn" onclick={onOpenWaterHammer}>⚡ Golpe de ariete</button>
      {/if}
      {#if onOpenManual}
        <button type="button" class="plate-btn manual-link" onclick={onOpenManual}>? Manual</button>
      {/if}
    </div>
  </header>

  <!-- 1-line water-flow operating sequence strip -->
  <p class="flow-strip" aria-label="Secuencia operativa">
    <span><strong>1.</strong> Elige fuente</span>
    <span aria-hidden="true">→</span>
    <span><strong>2.</strong> Revisa admisión</span>
    <span aria-hidden="true">→</span>
    <span><strong>3.</strong> Fija presión o RPM</span>
    <span aria-hidden="true">→</span>
    <span><strong>4.</strong> Regula descargas</span>
  </p>

  {#if transitionNote}
    <div class="transition-note" role="status">
      <span>{transitionNote}</span>
      <button type="button" class="note-close" aria-label="Ocultar aviso" onclick={() => (transitionNote = null)}>×</button>
    </div>
  {/if}

  {#if openHelp}
    <div class="help-pop" role="region" aria-label={HELP_TOPICS[openHelp].title}>
      <div>
        <strong>{HELP_TOPICS[openHelp].title}</strong>
        <p>{HELP_TOPICS[openHelp].text}</p>
      </div>
      <button type="button" class="note-close" aria-label="Cerrar ayuda contextual" onclick={() => (openHelp = null)}>×</button>
    </div>
  {/if}

  {#if disabledApparatusHints.length > 0}
    <p class="disabled-hint">
      {#each disabledApparatusHints as item, i (item.name)}
        {#if i > 0} · {/if}<strong>{item.name}:</strong> {item.problem}
      {/each}
    </p>
  {/if}

  <!-- Master Instrument Cluster (left-to-right water flow: Supply -> Intake -> Master Discharge) -->
  <div class="deck-master">
    <!-- 1. Supply Changeover Bay -->
    <section class="instrument supply-box" aria-label="Cambio de abastecimiento">
      <div class="inst-head">
        <div class="inst-kicker">1 · Abastecimiento</div>
        {#if supplyKind === "hydrant"}
          <button type="button" class="help-dot" aria-label="Ayuda sobre siamesa y red de hidrante" aria-expanded={openHelp === "siamese"} onclick={() => toggleHelp("siamese")}>?</button>
        {:else if supplyKind === "pool"}
          <button type="button" class="help-dot" aria-label="Ayuda sobre cebado y piscina" aria-expanded={openHelp === "priming"} onclick={() => toggleHelp("priming")}>?</button>
        {/if}
      </div>
      <div class="supply-seg" role="radiogroup" aria-label="Fuente de agua">
        <button type="button" role="radio" aria-checked={supplyKind === "tank"} class:on={supplyKind === "tank"} onclick={() => selectWaterSource("tank")}>
          Tanque
        </button>
        <button type="button" role="radio" aria-checked={supplyKind === "hydrant"} class:on={supplyKind === "hydrant"} onclick={() => selectWaterSource("hydrant")}>
          Hidrante
        </button>
        <button type="button" role="radio" aria-checked={supplyKind === "pool"} class:on={supplyKind === "pool"} onclick={() => selectWaterSource("pool")}>
          Piscina
        </button>
      </div>

      {#if supplyKind === "tank"}
        {#if currentTank}
          <div class="tank-gauge">
            <div class="tank-lights" aria-hidden="true">
              <span class:lit={tankPct > 75} class:q4={true}></span>
              <span class:lit={tankPct > 50} class:q3={true}></span>
              <span class:lit={tankPct > 25} class:q2={true}></span>
              <span class:lit={tankPct > 0} class:q1={true} class:low={tankPct <= 25 && tankPct > 0}></span>
            </div>
            <div class="tank-meta">
              <div class="tank-gal">
                <strong>{currentTank.remainingGal.toLocaleString("es-PE", { maximumFractionDigits: 0 })}</strong>
                <span>/ {currentTank.capacityGal.toLocaleString("es-PE")} gal ({Math.round(tankPct)} %)</span>
              </div>
              <div class="tank-endurance" class:warn={currentTank.remainingGal === 0}>
                {#if currentTank.remainingGal === 0}
                  Tanque vacío · sin entrega
                {:else if totalFlow === null}
                  Autonomía —
                {:else if totalFlow === 0}
                  Sin consumo
                {:else}
                  {enduranceLabel(endurance!)} al caudal actual
                {/if}
              </div>
            </div>
          </div>
          <div class="tank-btns">
            <button
              type="button"
              class="chip primary"
              disabled={!clockRunning && (currentTank.remainingGal === 0 || totalFlow === null || totalFlow === 0)}
              onclick={onToggleClock}
            >
              {clockRunning ? "Pausar reloj" : "Iniciar reloj"}
            </button>
            <button type="button" class="chip" onclick={() => onIntent({ kind: "refill-tank" })}>
              Rellenar tanque
            </button>
          </div>
        {:else}
          <p class="supply-note">Volumen ilimitado. Asigna un tanque para simular autonomía y vaciado:</p>
          <div class="tank-btns">
            <button type="button" class="chip" onclick={() => onIntent({ kind: "set-tank", capacityGal: 500 })}>Tanque 500 gal</button>
            <button type="button" class="chip" onclick={() => onIntent({ kind: "set-tank", capacityGal: 1000 })}>Tanque 1000 gal</button>
          </div>
        {/if}
      {:else if supplyKind === "hydrant" && source.hydrant}
        <label class="dark-field">
          <span>Conexión al camión</span>
          <select
            value={source.hydrant.layout}
            onchange={(e) => editHydrant({ layout: e.currentTarget.value as HydrantCase })}
          >
            <option value="single">1 línea → 1 entrada</option>
            <option value="separate">2 líneas → 2 entradas</option>
            <option value="siamese">2 líneas → siamesa → 1 entrada</option>
          </select>
        </label>
        <div class="hydrant-wrap">
          <HydrantControls supply={source.hydrant} onchange={editHydrant} />
        </div>
      {:else if supplyKind === "pool" && source.pool}
        <label class="dark-field">
          <span>Altura de aspiración · <strong>{u.l(source.pool.liftM)} {u.length}</strong></span>
          <input
            type="range"
            min={POOL.minLiftM}
            max={POOL.maxLiftM}
            step="0.1"
            value={source.pool.liftM}
            oninput={(e) => onIntent({ kind: "set-pool", changes: { liftM: e.currentTarget.valueAsNumber } })}
          />
        </label>
        <div class="supply-seg" role="radiogroup" aria-label="Diámetro de succión rígida">
          <button type="button" role="radio" aria-checked={(source.pool.diameterIn ?? 5) === 5} class:on={(source.pool.diameterIn ?? 5) === 5} onclick={() => onIntent({ kind: "set-pool", changes: { diameterIn: 5 } })}>
            Succión 5″
          </button>
          <button type="button" role="radio" aria-checked={source.pool.diameterIn === 6} class:on={source.pool.diameterIn === 6} onclick={() => onIntent({ kind: "set-pool", changes: { diameterIn: 6 } })}>
            Succión 6″
          </button>
        </div>
        <p class="supply-note">Bomba cebada · agua fría al nivel del mar ({u.q(POOL.minGpm, 0)}–{u.q(POOL.maxGpm, 0)} {u.flow}).</p>
      {/if}
    </section>

    <!-- 2. Compound Intake Gauge -->
    <section class="instrument intake-box" aria-label="Manómetro compuesto de admisión">
      <div class="inst-head">
        <div class="inst-kicker">2 · Admisión · compuesto</div>
        <button type="button" class="help-dot" aria-label="Ayuda sobre admisión compuesta" aria-expanded={openHelp === "compound"} onclick={() => toggleHelp("compound")}>?</button>
      </div>
      <div class="compound-wrap">
        <svg class="compound" width="118" height="118" viewBox="-59 -59 118 118" aria-hidden="true">
          <circle class="c-face" r="54" />
          <circle class="c-bezel" r="50" />
          <!-- Vacuum zone (-135° to -45°) -->
          <path class="c-vac-arc" d="M -33.2 33.2 A 47 47 0 0 1 -33.2 -33.2" />
          <!-- Positive pressure zone (-45° to +135°) -->
          <path class="c-pos-arc" d="M -33.2 -33.2 A 47 47 0 1 1 33.2 33.2" />
          {#each [-135, -90, -45, 0, 45, 90, 135] as deg (deg)}
            <line class="c-tick" x1="0" y1="-48" x2="0" y2="-40" transform={`rotate(${deg})`} />
          {/each}
          <text class="c-zero" x="-27" y="-23">0</text>
          <text class="c-vac-lbl" x="-30" y="18">VAC</text>
          <text class="c-pos-lbl" x="24" y="18">{u.pressure === "psi" ? "PSI" : "bar"}</text>
          {#if intakePsi !== null}
            <path class="c-needle" class:vac={intakePsi < 0} d="M 0 -42 L 2.2 0 L 1.1 7 L -1.1 7 L -2.2 0 Z" transform={`rotate(${intakeAngle})`} />
            <circle class="c-hub" r="4.5" />
          {:else}
            <text class="c-na" text-anchor="middle" dominant-baseline="central">—</text>
          {/if}
        </svg>
        <div class="compound-readout">
          {#if vacuumInHg !== null}
            <div class="big-num warn">−{vacuumInHg.toFixed(1)} <small>inHg</small></div>
            <div class="sub-num">{u.p(intakePsi, 1)} {u.pressure} (aspiración)</div>
          {:else if operation}
            <div class="big-num">{u.p(intakePsi, 1)} <small>{u.pressure}</small></div>
            <div class="sub-num">{supplyKind === "hydrant" ? "Residual en entrada" : supplyKind === "pool" ? "Piscina en reposo" : "Desde tanque"}</div>
          {:else}
            <div class="big-num">0 <small>{u.pressure}</small></div>
            <div class="sub-num">Tanque · sin curva de admisión</div>
          {/if}
        </div>
      </div>

      {#if operation}
        <dl class="mini-dl">
          {#if source.hydrant}
            <div><dt>Hidrante</dt><dd>{u.p(operation.hydrantPsi, 1)} {u.pressure}</dd></div>
          {/if}
          <div><dt>Aporte bomba</dt><dd>{u.p(pumpAddedPsi, 1)} {u.pressure}</dd></div>
        </dl>
      {/if}
      {#if operation?.poolLimit}
        <p class="inst-alert" role="status">{poolRangeMessage(u)}</p>
      {:else if operation?.hydrantLimit}
        <p class="inst-alert" role="status">{hydrantLimitMessage(operation.hydrantLimit, u)}</p>
      {/if}
    </section>

    <!-- 3. Master Discharge Gauge & Governor / Throttle -->
    <section class="instrument master-box" aria-label="Descarga maestra y acelerador">
      <div class="master-top">
        <div class="inst-head">
          <div class="inst-kicker">3 · Descarga maestra</div>
          <button type="button" class="help-dot" aria-label="Ayuda sobre gobernador vs. RPM fijas" aria-expanded={openHelp === "governor"} onclick={() => toggleHelp("governor")}>?</button>
        </div>
        {#if source.pump}
          <div class="mode-seg" role="radiogroup" aria-label="Modo de control de bomba">
            <button
              type="button"
              role="radio"
              aria-checked={!rpmMode}
              class:on={!rpmMode}
              onclick={() => onIntent({ kind: "set-pump-mode", mode: "pressure" })}
            >Gobernador ({u.pressure === "psi" ? "PSI" : "bar"})</button>
            <button
              type="button"
              role="radio"
              aria-checked={rpmMode}
              class:on={rpmMode}
              onclick={() => onIntent({ kind: "set-pump-mode", mode: "rpm" })}
            >RPM fijas</button>
          </div>
        {/if}
      </div>

      <div class="master-gauges">
        <svg class="dial" width="94" height="94" viewBox="-47 -47 94 94" aria-hidden="true">
          <Gauge psi={actualPsi} r={43} dark label={false} {mark} markTitle="Presión ideal" />
        </svg>
        <div class="master-readouts" aria-live="polite">
          <div class="master-pair">
            <div>
              <span class="m-lbl">Presión real</span>
              <div class="big-num">{u.p(actualPsi, 0)} <small>{u.pressure}</small></div>
            </div>
            <div>
              <span class="m-lbl">Caudal total</span>
              <div class="big-num flow">{u.q(deliveredFlow(pumpResult), 0)} <small>{u.flow}</small></div>
            </div>
          </div>
          <p class="status-line" class:warn={statusWarn}>{statusText}</p>
        </div>
      </div>

      <div class="throttle">
        <Tape
          label={rpmMode ? "Giro del eje de bomba, deslizar" : "Presión solicitada, deslizar"}
          value={shown}
          min={tape.min}
          max={tape.max}
          step={tape.step}
          major={tape.major}
          px={tape.px}
          dark
          format={tapeText}
          onchange={(v) => setControl(fromShown(v))}
        />
        <div class="presets" role="group" aria-label={rpmMode ? "Giros de bomba" : "Presiones de bomba"}>
          {#if !rpmMode && !branched && rated && required !== null}
            <button
              class="chip ideal"
              class:at={atIdeal}
              type="button"
              onclick={() => onIntent({ kind: "set-source-pressure", pressurePsi: required })}
            >
              {atIdeal ? "✓ Ideal" : "Ideal"} {u.p(required, 0)}
            </button>
          {/if}
          {#each tape.presets as v (v)}
            <button
              class="chip"
              type="button"
              aria-pressed={Math.abs(shown - v) < tape.step / 2}
              onclick={() => setControl(fromShown(v))}
            >
              {tapeText(v)}
            </button>
          {/each}
        </div>
        <div class="throttle-row">
          <NumberField
            label={rpmMode ? "Giro del eje de bomba" : operation ? "Presión solicitada" : "Presión de descarga"}
            hideLabel
            dark
            compact
            value={controlValue}
            unit={rpmMode ? "rpm" : "psi"}
            step={rpmMode ? 50 : 1}
            onchange={setControl}
          />
          {#if idling && resume !== null}
            <button class="chip kill back" type="button" onclick={idle}>Volver a {resumeText}</button>
          {:else}
            <button class="chip kill" type="button" disabled={idling} onclick={idle}>
              {operation ? "Detener bomba" : "Ralentí (0)"}
            </button>
          {/if}
        </div>
      </div>
    </section>
  </div>

  <!-- Gated Discharge Bank -->
  <section class="discharge-bank" aria-label="Banco de descargas y compuertas">
    <header class="bank-head">
      <div>
        <h3>Descargas y compuertas</h3>
        <p>
          {#if scenario.discharges}
            {openDischarges} de {scenario.discharges.length} abiertas · regula cada compuerta de 0 a 100 % para gobernar la presión aguas abajo.
          {:else}
            Tendida de una sola descarga. Aplica un camión (Genérico o M11-5) para operar varias compuertas independientes.
          {/if}
        </p>
      </div>
    </header>

    {#if scenario.discharges}
      <div class="valve-grid">
        {#each scenario.discharges as d, idx (d.id)}
          {@const seg = branchResult(d.id)}
          {@const opening = d.open ? (d.opening ?? 1) : 0}
          {@const pct = Math.round(opening * 100)}
          {@const valveLoss = valveLossOf(seg)}
          {@const linePsi = seg?.inletPressurePsi ?? null}
          {@const segFlow = seg?.result.pump?.pressurePsi === null && seg?.result.pump?.status !== "empty" ? null : (seg?.flowGpm ?? 0)}
          {@const gated = d.open && pct > 0 && pct < 100}
          {@const empty = d.sections.length === 0}
          <article class="valve-card" class:closed={!d.open || pct === 0} class:gated class:spill={empty && d.open}>
            <div class="vc-head">
              <div class="vc-title">
                <span class="vc-num">#{idx + 1}</span>
                <strong>{d.name}</strong>
                <span class="vc-bore">{boreLabel(d.outletSizeIn)}</span>
              </div>
              <span class="vc-pill" class:open={d.open && pct === 100} class:gated class:spill={empty && d.open}>
                {#if !d.open || pct === 0}
                  Cerrada
                {:else if empty}
                  Al suelo
                {:else if gated}
                  Regulada {pct} %
                {:else}
                  Abierta
                {/if}
              </span>
            </div>

            <div class="vc-meters">
              <div class="vc-meter">
                <span class="m-lbl">Línea (tras compuerta)</span>
                <div class="m-val">
                  {linePsi === null ? "—" : u.p(linePsi, 0)} <small>{u.pressure}</small>
                </div>
              </div>
              <div class="vc-meter">
                <span class="m-lbl">Caudal</span>
                <div class="m-val flow">
                  {segFlow === null ? "—" : u.q(segFlow, 0)} <small>{u.flow}</small>
                </div>
              </div>
              {#if valveLoss > 0.05}
                <div class="vc-drop" title="Pérdida en la compuerta parcialmente cerrada (modelo ilustrativo)">
                  −{u.p(valveLoss, 1)} {u.pressure} válvula
                </div>
              {/if}
            </div>

            <div class="vc-lever">
              <div class="lever-row">
                <label for={`gate-${d.id}`}>Compuerta</label>
                <span class="lever-pct">{pct} %</span>
              </div>
              <input
                id={`gate-${d.id}`}
                type="range"
                min="0"
                max="100"
                step="5"
                value={pct}
                aria-valuetext={`${pct} por ciento abierta`}
                style:--pct={`${pct}%`}
                oninput={(e) => onIntent({ kind: "set-gate-opening", path: [d.id], opening: e.currentTarget.valueAsNumber / 100 })}
              />
              <div class="lever-snaps" role="group" aria-label={`Posiciones rápidas para ${d.name}`}>
                <button type="button" class:on={pct === 0} onclick={() => onIntent({ kind: "set-gate-opening", path: [d.id], opening: 0 })}>Cerrada</button>
                <button type="button" class:on={pct === 50} onclick={() => onIntent({ kind: "set-gate-opening", path: [d.id], opening: 0.5 })}>50 %</button>
                <button type="button" class:on={pct === 100} onclick={() => onIntent({ kind: "set-gate-opening", path: [d.id], opening: 1 })}>100 %</button>
              </div>
            </div>

            <div class="vc-foot">
              {#if !empty}
                <span class="vc-detail">
                  {d.sections.length} {d.sections.length === 1 ? "tramo" : "tramos"} ·
                  {seg?.outletPressurePsi !== null && seg?.outletPressurePsi !== undefined
                    ? `Pitón ${u.p(seg.outletPressurePsi, 0)} ${u.pressure}`
                    : "sin presión"}
                </span>
                <button type="button" class="vc-jump" onclick={() => onViewLine([d.id])}>Ver línea ›</button>
              {:else}
                <span class="vc-detail">{d.open ? "Salida sin manguera descargando al suelo" : "Salida libre"}</span>
                <button type="button" class="vc-jump" onclick={() => onIntent({ kind: "connect-outlet", path: [d.id] })}>Conectar manguera</button>
              {/if}
            </div>
          </article>
        {/each}
      </div>
    {:else}
      <div class="single-line-card">
        <div class="sl-readings">
          <div><span class="m-lbl">Descarga</span><div class="m-val">{u.p(actualPsi, 0)} <small>{u.pressure}</small></div></div>
          <div><span class="m-lbl">{scenario.nozzle.design === "open-end" ? "Punta" : "Pitón"}</span><div class="m-val">{u.p(result.nozzlePressurePsi, 0)} <small>{u.pressure}</small></div></div>
          <div><span class="m-lbl">Caudal</span><div class="m-val flow">{u.q(deliveredFlow(result), 0)} <small>{u.flow}</small></div></div>
        </div>
        <div class="sl-actions">
          <button type="button" class="vc-jump" onclick={() => onViewLine([])}>Ver línea en tendida ›</button>
          {#each BUILTIN_APPARATUS as app (app.id)}
            {@const prob = apparatusIssue(app)}
            <button
              type="button"
              class="chip"
              disabled={!!prob}
              title={prob ?? `Aplicar ${app.name}`}
              onclick={() => onIntent({ kind: "apply-apparatus", apparatus: app })}
            >
              Aplicar {app.id === M11_5_APPARATUS.id ? `M11-5 (${app.outlets.length} descargas)` : `Genérico (${app.outlets.length} descargas)`}
            </button>
          {/each}
        </div>
      </div>
    {/if}
  </section>

  <!-- The truck, its water and its curve in full: the tools the lay's pump used to carry. -->
  <details class="curve-drawer">
    <summary>Camión: salidas, tanque y perfiles guardados</summary>
    <div class="curve-inner"><TruckPanel {scenario} {onIntent} /></div>
  </details>
  <details class="curve-drawer">
    <summary>Agua: datos del tanque, hidrante o piscina</summary>
    <div class="curve-inner">
      {#if source.hydrant || source.pool}<SupplyPanel {scenario} operation={pumpResult.pump} {onIntent} />
      {:else}<TankPanel {scenario} {tank} flowGpm={totalFlow} running={clockRunning} {onIntent} onToggle={onToggleClock} />{/if}
    </div>
  </details>
  <details class="curve-drawer">
    <summary>{source.pump ? "Curva de bomba y punto de operación" : "Curva de bomba (sin instalar)"}</summary>
    <div class="curve-inner">
      <PumpCurvePanel {scenario} operation={pumpResult.pump} {ghostPoint} {onIntent} />
    </div>
  </details>
</section>

<style>
  .deck {
    display: grid;
    gap: 14px;
    padding: 14px;
    border-radius: var(--radius);
    background: var(--panel);
    color: var(--panel-ink);
    border: 1px solid var(--panel-line);
    box-shadow: var(--shadow-card);
  }

  .deck-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 14px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--panel-line);
  }
  .plate {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
    min-width: 0;
  }
  .badge {
    padding: 3px 8px;
    border-radius: 4px;
    background: rgba(240, 86, 58, 0.16);
    border: 1px solid rgba(240, 86, 58, 0.45);
    color: #ff9c8a;
    font-size: 11px;
    font-weight: 750;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .plate h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 750;
    letter-spacing: -0.01em;
    color: var(--panel-ink);
  }
  .spec-pill {
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
    color: var(--panel-muted);
    font-size: 12px;
    font-family: var(--font-mono);
  }
  .plate-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .plate-btn {
    min-height: 44px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--panel-line);
    background: var(--panel-2);
    color: var(--panel-ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
  }
  .plate-btn:hover:not(:disabled) {
    border-color: var(--accent);
    background: rgba(59, 130, 246, 0.18);
  }
  .plate-btn.active {
    border-color: var(--accent);
    background: rgba(59, 130, 246, 0.24);
    color: #fff;
  }
  .plate-btn:disabled:not(.active) {
    opacity: 0.45;
    cursor: default;
  }

  .deck-master {
    display: grid;
    grid-template-columns: minmax(240px, 1fr) minmax(220px, 0.9fr) minmax(300px, 1.45fr);
    gap: 12px;
  }
  @media (max-width: 980px) {
    .deck-master {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .flow-strip {
    margin: 0;
    padding: 7px 10px;
    border-radius: 8px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    font-size: 12px;
    color: var(--panel-muted);
  }
  .flow-strip strong { color: #7dd3fc; }
  .transition-note,
  .help-pop {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 12px;
    border-radius: 8px;
    font-size: 12.5px;
    line-height: 1.45;
  }
  .transition-note {
    background: rgba(56, 189, 248, 0.12);
    border: 1px solid rgba(56, 189, 248, 0.4);
    color: #bae6fd;
  }
  .help-pop {
    background: var(--panel-well);
    border: 1px solid var(--accent);
    color: var(--panel-ink);
  }
  .help-pop strong { display: block; color: #7dd3fc; margin-bottom: 2px; }
  .help-pop p { margin: 0; color: var(--panel-muted); }
  .note-close {
    flex: none;
    min-width: 44px;
    min-height: 44px;
    margin: -8px -8px -8px 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--panel-muted);
    font-size: 18px;
    cursor: pointer;
  }
  .note-close:hover { color: #fff; }
  .disabled-hint {
    margin: -4px 0 0;
    font-size: 12px;
    color: var(--panel-muted);
  }
  .inst-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .help-dot {
    flex: none;
    min-width: 44px;
    min-height: 44px;
    border-radius: 8px;
    border: 1px solid var(--panel-line);
    background: var(--panel-well);
    color: #7dd3fc;
    font: inherit;
    font-size: 14px;
    font-weight: 750;
    cursor: pointer;
  }
  .help-dot:hover,
  .help-dot[aria-expanded="true"] {
    border-color: #38bdf8;
    background: rgba(56, 189, 248, 0.18);
    color: #fff;
  }
  .manual-link { color: #7dd3fc; }

  .instrument {
    display: grid;
    align-content: start;
    gap: 10px;
    padding: 12px;
    border-radius: 10px;
    background: var(--panel-2);
    border: 1px solid var(--panel-line);
    min-width: 0;
  }
  .inst-kicker {
    font-size: 11px;
    font-weight: 750;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--panel-muted);
  }

  /* Compound Intake Gauge */
  .compound-wrap {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .compound {
    flex: none;
  }
  .c-face { fill: var(--panel-well); stroke: var(--panel-line); stroke-width: 2; }
  .c-bezel { fill: none; stroke: rgba(255, 255, 255, 0.08); stroke-width: 1; }
  .c-vac-arc { fill: none; stroke: #f59e0b; stroke-width: 3.5; stroke-linecap: round; opacity: 0.85; }
  .c-pos-arc { fill: none; stroke: #38bdf8; stroke-width: 3.5; stroke-linecap: round; opacity: 0.75; }
  .c-tick { stroke: var(--panel-ink); stroke-width: 1.5; opacity: 0.7; }
  .c-zero, .c-vac-lbl, .c-pos-lbl { fill: var(--panel-muted); font-size: 8px; font-weight: 700; font-family: var(--font-mono); text-anchor: middle; }
  .c-vac-lbl { fill: #fbbf24; }
  .c-pos-lbl { fill: #7dd3fc; }
  .c-needle { fill: #38bdf8; transition: transform 220ms ease-out; }
  .c-needle.vac { fill: #f59e0b; }
  .c-hub { fill: var(--panel-ink); }
  .c-na { fill: var(--panel-muted); font-size: 18px; font-weight: 700; }
  @media (prefers-reduced-motion: reduce) { .c-needle { transition: none; } }

  .compound-readout { display: grid; gap: 3px; min-width: 0; }
  .big-num {
    font-family: var(--font-mono);
    font-size: 26px;
    font-weight: 750;
    line-height: 1.1;
    color: #fff;
    font-variant-numeric: tabular-nums;
  }
  .big-num small { font-family: var(--font-ui); font-size: 13px; font-weight: 600; color: var(--panel-muted); }
  .big-num.warn { color: #fbbf24; }
  .big-num.flow { color: #7dd3fc; }
  .sub-num { font-size: 12px; color: var(--panel-muted); }
  .mini-dl {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
    gap: 6px;
    margin: 0;
    padding-top: 8px;
    border-top: 1px solid var(--panel-line);
  }
  .mini-dl div { display: grid; gap: 1px; }
  .mini-dl dt { font-size: 11px; color: var(--panel-muted); }
  .mini-dl dd { margin: 0; font-family: var(--font-mono); font-size: 13px; font-weight: 700; color: var(--panel-ink); }
  .inst-alert {
    margin: 0;
    padding: 8px 10px;
    border-radius: 7px;
    background: rgba(245, 158, 11, 0.14);
    border: 1px solid rgba(245, 158, 11, 0.4);
    color: #fcd34d;
    font-size: 12.5px;
    font-weight: 600;
    line-height: 1.35;
  }

  /* Master Discharge & Throttle */
  .master-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .mode-seg, .supply-seg {
    display: flex;
    gap: 3px;
    padding: 3px;
    border-radius: 8px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
  }
  .mode-seg button, .supply-seg button {
    flex: 1 1 auto;
    min-height: 44px;
    padding: 0 10px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: var(--panel-muted);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .mode-seg button.on, .supply-seg button.on {
    background: var(--panel-2);
    border-color: var(--accent);
    color: #fff;
  }

  .master-gauges {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
  }
  .dial { flex: none; }
  .master-readouts { flex: 1; min-width: 180px; display: grid; gap: 6px; }
  .master-pair { display: flex; flex-wrap: wrap; gap: 10px 18px; }
  .m-lbl { display: block; font-size: 11px; font-weight: 650; color: var(--panel-muted); text-transform: uppercase; letter-spacing: 0.05em; }
  .status-line { margin: 0; font-size: 12.5px; color: var(--panel-muted); }
  .status-line.warn { color: #fcd34d; font-weight: 650; }

  .throttle { display: grid; gap: 8px; }
  .presets { display: flex; flex-wrap: wrap; gap: 5px; }
  .throttle-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .chip {
    min-height: 44px;
    padding: 0 11px;
    border-radius: 7px;
    border: 1px solid var(--panel-line);
    background: var(--panel-well);
    color: var(--panel-ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    font-family: var(--font-mono);
    cursor: pointer;
  }
  .chip:hover:not(:disabled) { border-color: var(--accent); }
  .chip:disabled { opacity: 0.45; cursor: default; }
  .chip[aria-pressed="true"] { border-color: var(--accent); background: rgba(59, 130, 246, 0.25); color: #fff; }
  .chip.ideal { border-color: rgba(59, 130, 246, 0.65); color: #93c5fd; }
  .chip.ideal.at { border-color: #22c55e; background: rgba(34, 197, 94, 0.2); color: #bbf7d0; }
  .chip.primary { font-family: var(--font-ui); border-color: var(--accent); background: rgba(59, 130, 246, 0.24); color: #fff; }
  .chip.kill { font-family: var(--font-ui); border-color: rgba(240, 86, 58, 0.55); color: #fca5a5; }
  .chip.kill.back { border-color: #22c55e; color: #bbf7d0; }

  /* Supply Bay */
  .tank-gauge {
    display: flex;
    align-items: stretch;
    gap: 12px;
    padding: 10px;
    border-radius: 8px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
  }
  .tank-lights {
    display: grid;
    gap: 4px;
    width: 18px;
    flex: none;
  }
  .tank-lights span {
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.08);
    min-height: 10px;
  }
  .tank-lights span.lit { background: #22c55e; box-shadow: 0 0 6px rgba(34, 197, 94, 0.55); }
  .tank-lights span.lit.q2 { background: #38bdf8; box-shadow: 0 0 6px rgba(56, 189, 248, 0.5); }
  .tank-lights span.lit.low { background: #f59e0b; box-shadow: 0 0 6px rgba(245, 158, 11, 0.6); }
  .tank-meta { display: grid; gap: 3px; min-width: 0; }
  .tank-gal { font-family: var(--font-mono); font-size: 13px; color: var(--panel-muted); }
  .tank-gal strong { font-size: 20px; color: #fff; }
  .tank-endurance { font-size: 12.5px; color: var(--panel-ink); }
  .tank-endurance.warn { color: #fca5a5; font-weight: 700; }
  .tank-btns { display: flex; flex-wrap: wrap; gap: 8px; }
  .tank-btns .chip { flex: 1 1 auto; font-family: var(--font-ui); }
  .supply-note { margin: 0; font-size: 12.5px; color: var(--panel-muted); line-height: 1.4; }
  .dark-field { display: grid; gap: 5px; font-size: 12.5px; color: var(--panel-muted); }
  .dark-field strong { color: #fff; font-family: var(--font-mono); }
  .dark-field select {
    width: 100%;
    min-height: 44px;
    padding: 0 10px;
    border-radius: 8px;
    border: 1px solid var(--panel-line);
    background: var(--panel-well);
    color: var(--panel-ink);
    font: inherit;
  }
  .dark-field input[type="range"] { width: 100%; min-height: 36px; accent-color: #38bdf8; }
  .hydrant-wrap {
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--surface);
    color: var(--ink);
  }

  /* Gated Discharge Bank */
  .discharge-bank { display: grid; gap: 10px; }
  .bank-head h3 { margin: 0; font-size: 15px; font-weight: 750; color: var(--panel-ink); }
  .bank-head p { margin: 3px 0 0; font-size: 12.5px; color: var(--panel-muted); }

  .valve-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr));
    gap: 10px;
  }
  .valve-card {
    display: grid;
    gap: 10px;
    padding: 12px;
    border-radius: 10px;
    background: var(--panel-2);
    border: 1px solid var(--panel-line);
    border-top: 3px solid #38bdf8;
    min-width: 0;
    overflow: hidden;
  }
  .valve-card.closed { border-top-color: rgba(255, 255, 255, 0.16); opacity: 0.86; }
  .valve-card.gated { border-top-color: #f59e0b; }
  .valve-card.spill { border-top-color: #ef4444; }

  .vc-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }
  .vc-title {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    font-size: 13.5px;
  }
  .vc-title strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; color: #fff; }
  .vc-num {
    flex: none;
    padding: 2px 6px;
    border-radius: 4px;
    background: var(--panel-well);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 700;
    color: var(--panel-muted);
  }
  .vc-bore {
    flex: none;
    font-family: var(--font-mono);
    font-size: 11.5px;
    color: var(--panel-muted);
  }
  .vc-pill {
    flex: none;
    padding: 3px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    background: var(--panel-well);
    color: var(--panel-muted);
    white-space: nowrap;
  }
  .vc-pill.open { background: rgba(56, 189, 248, 0.18); color: #7dd3fc; }
  .vc-pill.gated { background: rgba(245, 158, 11, 0.22); color: #fcd34d; }
  .vc-pill.spill { background: rgba(239, 68, 68, 0.24); color: #fca5a5; }

  .vc-meters {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
  }
  .m-val {
    font-family: var(--font-mono);
    font-size: 19px;
    font-weight: 750;
    color: #fff;
    font-variant-numeric: tabular-nums;
  }
  .m-val small { font-family: var(--font-ui); font-size: 11.5px; font-weight: 600; color: var(--panel-muted); }
  .m-val.flow { color: #7dd3fc; }
  .vc-drop {
    grid-column: 1 / -1;
    padding-top: 6px;
    border-top: 1px dashed var(--panel-line);
    font-family: var(--font-mono);
    font-size: 12px;
    font-weight: 700;
    color: #fcd34d;
  }

  .vc-lever { display: grid; gap: 6px; }
  .lever-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: 12px;
    color: var(--panel-muted);
  }
  .lever-pct { font-family: var(--font-mono); font-size: 13px; font-weight: 750; color: #fff; }
  .vc-lever input[type="range"] {
    width: 100%;
    min-height: 36px;
    margin: 0;
    accent-color: #f59e0b;
    cursor: pointer;
  }
  .lever-snaps {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px;
  }
  .lever-snaps button {
    min-height: 44px;
    padding: 0 6px;
    border-radius: 6px;
    border: 1px solid var(--panel-line);
    background: var(--panel-well);
    color: var(--panel-muted);
    font: inherit;
    font-size: 12px;
    font-weight: 650;
    cursor: pointer;
  }
  .lever-snaps button.on {
    border-color: var(--accent);
    background: rgba(59, 130, 246, 0.22);
    color: #fff;
  }

  .vc-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--panel-line);
    min-width: 0;
  }
  .vc-detail { font-size: 12px; color: var(--panel-muted); min-width: 0; overflow-wrap: anywhere; }
  .vc-jump {
    flex: none;
    min-height: 44px;
    padding: 0 12px;
    border-radius: 7px;
    border: 1px solid rgba(56, 189, 248, 0.45);
    background: rgba(56, 189, 248, 0.12);
    color: #bae6fd;
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .vc-jump:hover { background: rgba(56, 189, 248, 0.22); color: #fff; }

  .single-line-card {
    display: grid;
    gap: 12px;
    padding: 12px;
    border-radius: 10px;
    background: var(--panel-2);
    border: 1px solid var(--panel-line);
  }
  .sl-readings {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 24px;
  }
  .sl-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .curve-drawer {
    border-radius: 10px;
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--line);
    overflow: hidden;
  }
  .curve-drawer > summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    padding: 0 14px;
    cursor: pointer;
    font-size: 13.5px;
    font-weight: 700;
    color: var(--accent);
  }
  .curve-inner {
    padding: 0 8px 8px;
  }
</style>

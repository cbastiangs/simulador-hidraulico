<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { compareNfaFireFlow } from "../../extinguishment/fire-flow.ts";
  import { REFERENCE_COOLING_KW_PER_GPM } from "../../extinguishment/absorption.ts";
  import {
    AMBIENT_TEMP_C,
    FLASHOVER_TEMP_C,
    NIST_REFERENCE_FIRES,
    requiredEtaForFlow,
    requiredFlowForHrrGpm,
    simulateCompartmentFire,
    type CompartmentVent,
    type T2GrowthId,
    type VentChangeEvent,
    type WallMaterialId,
  } from "../../extinguishment/compartment.ts";
  import { SPATIAL_PRESETS, fireFloor } from "../../model/spatial.ts";
  import {
    fireRoomDoorOpen,
    fireRoomWindowOpen,
    sceneSession,
    setFireRoomOpening,
  } from "../../state/session.svelte.ts";

  // Two-Zone + Flow-Path Compartment Fire & Extinguishment Lab (Act III.1, MODEL.md §3.12b).
  // Live-coupled to the active lay's solved flow, onboard tank, and Planta 2D / Corte 3D building;
  // requires an explicit operator-chosen η (no hidden default) and never claims guaranteed extinguishment.
  let {
    layFlowGpm,
    totalPumpFlowGpm,
    pumpPsi = null,
    mainHoseSizeId = null,
    nozzlePressurePsi = null,
    nozzlePattern = 0,
    nozzleDesign = "fog",
    tankRemainingGal = null,
    scenarioName = "Tendida actual",
    onAdjustPressure,
    onSwapHose,
    onReturnToLay,
    onOpenManual,
  }: {
    layFlowGpm: number;
    totalPumpFlowGpm: number;
    pumpPsi?: number | null;
    mainHoseSizeId?: string | null;
    nozzlePressurePsi?: number | null;
    nozzlePattern?: number;
    nozzleDesign?: "fog" | "smooth-bore" | "open-end";
    tankRemainingGal?: number | null;
    scenarioName?: string;
    onAdjustPressure?: (deltaPsi: number) => void;
    onSwapHose?: (hoseSizeId: "1-1/2" | "1-3/4" | "2-1/2") => void;
    onReturnToLay?: () => void;
    onOpenManual?: () => void;
  } = $props();

  type FirePresetId = "bedroom-flashover" | "door-control" | "large-room-tank";

  const PRESETS: Record<
    FirePresetId,
    {
      label: string;
      blurb: string;
      lengthM: number;
      widthM: number;
      heightM: number;
      wallMaterial: WallMaterialId;
      growthId: T2GrowthId;
      peakHrrKw: number;
      doorOpen: number;
      windowOpen: number;
      doorEventSec: number | null;
      doorEventOpen: number;
      attackStartSec: number;
      tankMode: "lay" | "500" | "hydrant";
      involvedPct: number;
    }
  > = {
    "bedroom-flashover": {
      label: "Dormitorio · pre-flashover",
      blurb: "4 × 4 m con puerta abierta (crecimiento rápido, 4,0 MW). Compara 1½″ frente a 2½″ antes de alcanzar 520 °C.",
      lengthM: 4,
      widthM: 4,
      heightM: 2.5,
      wallMaterial: "gypsum",
      growthId: "fast",
      peakHrrKw: 4000,
      doorOpen: 1,
      windowOpen: 0,
      doorEventSec: null,
      doorEventOpen: 1,
      attackStartSec: 120,
      tankMode: "lay",
      involvedPct: 50,
    },
    "door-control": {
      label: "Control de puerta · flow path",
      blurb: "Puerta cerrada al inicio: el fuego se asfixia por falta de O₂ hasta que se abre la puerta a los 120 s sin agua.",
      lengthM: 4,
      widthM: 4,
      heightM: 2.5,
      wallMaterial: "gypsum",
      growthId: "fast",
      peakHrrKw: 3800,
      doorOpen: 0,
      windowOpen: 0,
      doorEventSec: 120,
      doorEventOpen: 1,
      attackStartSec: 185,
      tankMode: "hydrant",
      involvedPct: 40,
    },
    "large-room-tank": {
      label: "Sala grande · tanque 500 gal",
      blurb: "6 × 5 m con puerta y ventana abiertas (5,0 MW ultrarrápido). Muestra el rebote térmico si el tanque se vacía sin hidrante.",
      lengthM: 6,
      widthM: 5,
      heightM: 2.8,
      wallMaterial: "gypsum",
      growthId: "ultrafast",
      peakHrrKw: 5000,
      doorOpen: 1,
      windowOpen: 1,
      doorEventSec: null,
      doorEventOpen: 1,
      attackStartSec: 100,
      tankMode: "500",
      involvedPct: 60,
    },
  };

  const GROWTH_LABELS: Record<T2GrowthId, string> = {
    slow: "Lento (0,003 kW/s²)",
    medium: "Medio (0,012 kW/s²)",
    fast: "Rápido (0,047 kW/s²)",
    ultrafast: "Ultrarrápido (0,188 kW/s²)",
  };

  const MATERIAL_LABELS: Record<WallMaterialId, string> = {
    gypsum: "Drywall / yeso",
    brick: "Ladrillo",
    concrete: "Concreto",
  };

  const NIST_LABELS: Record<string, string> = {
    test017: "Silla oficina B",
    test016: "Silla apilable A",
    test027: "Sillón grande H",
    test029: "Loveseat + almohadas",
    test034: "Sofá usado C + 2 almohadas",
    test038: "Colchón C + ropa de cama",
  };

  let presetId = $state<FirePresetId | "spatial">("spatial");
  const lengthM = $derived(sceneSession.lengthM);
  const widthM = $derived(sceneSession.widthM);
  const heightM = $derived(sceneSession.heightM);
  const wallMaterial = $derived(sceneSession.wallMaterial);
  const growthId = $derived(sceneSession.growthId);
  const peakHrrKw = $derived(sceneSession.peakHrrKw);
  const doorOpen = $derived(fireRoomDoorOpen() ? 1 : 0);
  const windowOpen = $derived(fireRoomWindowOpen() ? 1 : 0);
  const doorEventSec = $derived(sceneSession.doorEventSec);
  const doorEventOpen = $derived(sceneSession.doorEventOpen);
  const attackStartSec = $derived(sceneSession.attackStartSec);
  const tankMode = $derived(sceneSession.tankMode);
  const involvedPct = $derived(sceneSession.involvedPct);
  const flowSource = $derived(sceneSession.flowSource);
  const etaPct = $derived(sceneSession.etaPct);
  const phaseRefId = $derived(sceneSession.phaseRefId);
  const sampleIdx = $derived(sceneSession.sampleIdx);
  const spatialPreset = $derived(SPATIAL_PRESETS[sceneSession.presetId]);

  let playing = $state(false);

  function loadPreset(id: FirePresetId) {
    const p = PRESETS[id];
    presetId = id;
    sceneSession.lengthM = p.lengthM;
    sceneSession.widthM = p.widthM;
    sceneSession.heightM = p.heightM;
    sceneSession.wallMaterial = p.wallMaterial;
    sceneSession.growthId = p.growthId;
    sceneSession.peakHrrKw = p.peakHrrKw;
    setFireRoomOpening("door", p.doorOpen > 0.5);
    setFireRoomOpening("window", p.windowOpen > 0.5);
    sceneSession.doorEventSec = p.doorEventSec;
    sceneSession.doorEventOpen = p.doorEventOpen;
    sceneSession.attackStartSec = p.attackStartSec;
    sceneSession.tankMode = p.tankMode;
    sceneSession.involvedPct = p.involvedPct;
    playing = false;
    sceneSession.sampleIdx = Math.min(150, Math.round((p.attackStartSec + 30) / 2));
  }

  const effectiveFlowGpm = $derived(flowSource === "lay" ? Math.max(0, layFlowGpm) : 250);
  const effectivePumpFlowGpm = $derived(
    flowSource === "lay" ? Math.max(effectiveFlowGpm, totalPumpFlowGpm) : 250,
  );
  const effectiveTankGal = $derived<number | null>(
    tankMode === "hydrant" ? null : tankMode === "500" ? 500 : tankRemainingGal,
  );

  const vents = $derived<CompartmentVent[]>([
    { id: "door", kind: "door", widthM: 0.9, sillM: 0, soffitM: Math.min(2.0, heightM - 0.1), openingFraction: doorOpen },
    { id: "window", kind: "window", widthM: 1.4, sillM: 1.0, soffitM: Math.min(2.0, heightM - 0.1), openingFraction: windowOpen },
  ]);

  const ventEvents = $derived<VentChangeEvent[]>(
    doorEventSec !== null ? [{ atSec: doorEventSec, ventId: "door", openingFraction: doorEventOpen }] : [],
  );

  const DURATION_SEC = 300;
  const sim = $derived(
    simulateCompartmentFire({
      room: { lengthM, widthM, heightM, wallMaterial },
      vents,
      ventEvents,
      fire: { growthId, peakHrrKw, initialHrrKw: 35 },
      attack: {
        startSec: attackStartSec,
        deliveredFlowGpm: effectiveFlowGpm,
        totalPumpFlowGpm: effectivePumpFlowGpm,
        etaHeat: {
          value: etaPct / 100,
          basis: "assumed",
          rationale: `Supuesto explícito del operador en laboratorio (${etaPct} % de la referencia de vaporización completa)`,
        },
        tankCapacityGal: effectiveTankGal,
      },
      durationSec: DURATION_SEC,
      dtSec: 0.25,
      sampleIntervalSec: 2,
    }),
  );

  // Also simulate a no-water baseline so the operator sees how much cooling their stream actually bought.
  const noWaterSim = $derived(
    simulateCompartmentFire({
      room: { lengthM, widthM, heightM, wallMaterial },
      vents,
      ventEvents,
      fire: { growthId, peakHrrKw, initialHrrKw: 35 },
      attack: {
        startSec: DURATION_SEC + 10,
        deliveredFlowGpm: 0,
        etaHeat: { value: 0.2, basis: "assumed", rationale: "Línea base sin aplicación de agua" },
        tankCapacityGal: null,
      },
      durationSec: DURATION_SEC,
      dtSec: 0.5,
      sampleIntervalSec: 2,
    }),
  );

  $effect(() => {
    const maxIdx = sim.samples.length - 1;
    if (sceneSession.sampleIdx > maxIdx) sceneSession.sampleIdx = maxIdx;
  });

  // Playback timer (runs ~6× faster than real time: 2 s sample every 330 ms).
  $effect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      if (sceneSession.sampleIdx >= sim.samples.length - 1) {
        playing = false;
      } else {
        sceneSession.sampleIdx += 1;
      }
    }, 180);
    return () => clearInterval(id);
  });

  const frame = $derived(sim.samples[Math.min(sampleIdx, sim.samples.length - 1)] ?? sim.samples[0]);
  const baseFrame = $derived(noWaterSim.samples[Math.min(sampleIdx, noWaterSim.samples.length - 1)] ?? noWaterSim.samples[0]);
  const doorVent = $derived(frame.vents.find((v) => v.id === "door"));
  const windowVent = $derived(frame.vents.find((v) => v.id === "window"));

  // NFA fire-flow convention on the building's fire floor, the same base Planta 2D uses
  // (MODEL.md `extinguish.fire-flow`: one involved floor, not the compartment modelled above).
  const nfaFloorAreaM2 = $derived(fireFloor(spatialPreset).areaM2);
  const nfaCompare = $derived(
    compareNfaFireFlow({ floorAreaM2: nfaFloorAreaM2, involvedFraction: involvedPct / 100 }, effectiveFlowGpm),
  );

  // Phase map target HRR (either the room's peak actual HRR or a named NIST Design Fire specimen).
  const phaseTarget = $derived.by(() => {
    if (phaseRefId === "room-peak") {
      return {
        label: `Pico real del cuarto (${(sim.summary.peakActualHrrKw / 1000).toFixed(2)} MW)`,
        hrrKw: Math.max(200, sim.summary.peakActualHrrKw),
      };
    }
    const item = NIST_REFERENCE_FIRES.find((r) => r.id === phaseRefId);
    if (item) {
      return {
        label: `${NIST_LABELS[item.id] ?? item.testCode} (${(item.peakHrrKw / 1000).toFixed(2)} MW · ${item.testCode})`,
        hrrKw: item.peakHrrKw,
      };
    }
    return { label: "Pico del cuarto", hrrKw: Math.max(200, peakHrrKw) };
  });

  const etaNeededForLay = $derived(requiredEtaForFlow(phaseTarget.hrrKw, Math.max(1, layFlowGpm)));
  const etaNeededFor250 = $derived(requiredEtaForFlow(phaseTarget.hrrKw, 250));
  const flowNeededAtChosenEta = $derived(requiredFlowForHrrGpm(phaseTarget.hrrKw, etaPct / 100));

  // Color-map smoke layer temperature (°C) smoothly from cool grey → amber → crimson flashover.
  function smokeColor(tempC: number): string {
    if (tempC < 120) return "rgba(100, 116, 139, 0.58)";
    if (tempC < 280) return "rgba(180, 110, 48, 0.66)";
    if (tempC < FLASHOVER_TEMP_C) return "rgba(217, 78, 36, 0.74)";
    return "rgba(220, 38, 38, 0.86)";
  }

  const regimeLabel = $derived.by(() => {
    if (frame.regime === "oxygen-starved") return "Asfixiado por O₂ (puertas cerradas)";
    if (frame.regime === "ventilation-limited") return "Limitado por ventilación (Kawagoe)";
    return "Controlado por combustible";
  });

  // --- SVG chart coordinate helpers ---
  const CH_W = 420;
  const CH_H = 165;
  const PAD = { l: 42, r: 12, t: 12, b: 24 };
  const PLOT_W = CH_W - PAD.l - PAD.r;
  const PLOT_H = CH_H - PAD.t - PAD.b;

  const maxHrrMw = $derived(
    Math.max(
      2,
      Math.ceil(
        Math.max(
          peakHrrKw,
          sim.summary.peakActualHrrKw,
          effectiveFlowGpm * REFERENCE_COOLING_KW_PER_GPM * 0.35,
        ) / 1000,
      ),
    ),
  );
  const maxTempC = $derived(Math.max(700, Math.ceil(Math.max(sim.summary.peakTempC, noWaterSim.summary.peakTempC) / 100) * 100));

  const xOfT = (t: number) => PAD.l + (t / DURATION_SEC) * PLOT_W;
  const yOfMw = (kw: number) => PAD.t + PLOT_H - Math.min(1, Math.max(0, kw / (maxHrrMw * 1000))) * PLOT_H;
  const yOfTemp = (c: number) => PAD.t + PLOT_H - Math.min(1, Math.max(0, c / maxTempC)) * PLOT_H;

  const actualHrrPoints = $derived(sim.samples.map((s) => `${xOfT(s.tSec).toFixed(1)},${yOfMw(s.actualHrrKw).toFixed(1)}`).join(" "));
  const demandHrrPoints = $derived(sim.samples.map((s) => `${xOfT(s.tSec).toFixed(1)},${yOfMw(s.fuelDemandKw).toFixed(1)}`).join(" "));
  const waterCoolingPoints = $derived(sim.samples.map((s) => `${xOfT(s.tSec).toFixed(1)},${yOfMw(s.effectiveWaterCoolingKw).toFixed(1)}`).join(" "));

  // Shaded water cooling uncertainty band across η = 10%..30% while water is active.
  const waterBandPolygon = $derived.by(() => {
    const active = sim.samples.filter((s) => s.waterActive);
    if (active.length < 2) return "";
    const cap30 = effectiveFlowGpm * REFERENCE_COOLING_KW_PER_GPM * 0.3;
    const cap10 = effectiveFlowGpm * REFERENCE_COOLING_KW_PER_GPM * 0.1;
    const top = active.map((s) => `${xOfT(s.tSec).toFixed(1)},${yOfMw(cap30).toFixed(1)}`);
    const bot = [...active].reverse().map((s) => `${xOfT(s.tSec).toFixed(1)},${yOfMw(cap10).toFixed(1)}`);
    return [...top, ...bot].join(" ");
  });

  const tempPoints = $derived(sim.samples.map((s) => `${xOfT(s.tSec).toFixed(1)},${yOfTemp(s.upperTempC).toFixed(1)}`).join(" "));
  const baseTempPoints = $derived(noWaterSim.samples.map((s) => `${xOfT(s.tSec).toFixed(1)},${yOfTemp(s.upperTempC).toFixed(1)}`).join(" "));

  // Phase map (Q: 0..350 gpm, η: 0..50 %)
  const PM_W = 420;
  const PM_H = 165;
  const PM_MAX_Q = 350;
  const PM_MAX_ETA = 0.5;
  const pmX = (q: number) => PAD.l + (Math.min(PM_MAX_Q, Math.max(0, q)) / PM_MAX_Q) * PLOT_W;
  const pmY = (eta: number) => PAD.t + PLOT_H - (Math.min(PM_MAX_ETA, Math.max(0, eta)) / PM_MAX_ETA) * PLOT_H;

  const phaseCurvePoints = $derived.by(() => {
    const pts: string[] = [];
    for (let q = 20; q <= PM_MAX_Q; q += 6) {
      const eta = requiredEtaForFlow(phaseTarget.hrrKw, q);
      if (eta !== null && eta <= PM_MAX_ETA) {
        pts.push(`${pmX(q).toFixed(1)},${pmY(eta).toFixed(1)}`);
      }
    }
    return pts.join(" ");
  });

  // Room cross-section SVG coordinates (generous left/right margins for vent & flow-path labels)
  const RM_X = 94;
  const RM_Y = 26;
  const RM_W = 232;
  const RM_H = 152;
  const yRoom = (zM: number) => RM_Y + RM_H - (Math.max(0, Math.min(heightM, zM)) / heightM) * RM_H;
  const smokeBottomY = $derived(yRoom(frame.interfaceHeightM));
  const flameH = $derived(Math.min(RM_H * 0.72, 16 + Math.sqrt(Math.max(0, frame.actualHrrKw)) * 1.45));

  const fmtTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  };
</script>

<section class="fire-lab" aria-label="Laboratorio de fuego, flujo de aire y extinción">
  <header class="lab-head">
    <div class="title-block">
      <span class="kicker">FUEGO · DOS ZONAS + FLOW PATH (CFAST / MQH / NFPA 92)</span>
      <h2>Dinámica de compartimento y balance de enfriamiento</h2>
      <p class="sub">
        Acoplado en vivo a <strong>{scenarioName}</strong> ·
        {#if layFlowGpm > 0}
          entrega actual <b>{u.q(layFlowGpm, 0)} {u.flow}</b>
          {#if nozzlePressurePsi !== null} a {u.p(nozzlePressurePsi, 0)} {u.pressure}{/if}
        {:else}
          <b>0 {u.flow}</b> (pitón o bomba cerrada)
        {/if}
        {#if tankRemainingGal !== null} · tanque {Math.round(tankRemainingGal)} gal{/if}
      </p>
    </div>
    <div class="head-actions">
      <div class="preset-bar" role="group" aria-label="Escenarios de compartimento">
        {#each Object.entries(PRESETS) as [id, p] (id)}
          <button
            type="button"
            class="preset-btn"
            class:on={presetId === id}
            onclick={() => loadPreset(id as FirePresetId)}
          >
            {p.label}
          </button>
        {/each}
      </div>
      {#if onReturnToLay}
        <button type="button" class="link-btn" onclick={onReturnToLay}>← Ajustar manguera / pitón</button>
      {/if}
      {#if onOpenManual}
        <button type="button" class="link-btn" onclick={onOpenManual}>? Manual</button>
      {/if}
    </div>
  </header>

  <p class="preset-blurb">
    {#if presetId === "spatial"}
      Acoplado al edificio activo en Planta 2D / Corte 3D (<strong>{spatialPreset.name}</strong> · puerta {doorOpen > 0.5 ? "abierta" : "cerrada"}, ventana {windowOpen > 0.5 ? "abierta" : "cerrada"}).
    {:else}
      {PRESETS[presetId].blurb}
    {/if}
  </p>

  {#if onAdjustPressure || onSwapHose}
    <div class="live-lay-bar" aria-label="Control rápido de la tendida activa">
      {#if onAdjustPressure && pumpPsi !== null}
        <div class="live-group">
          <span class="live-lbl">Bomba</span>
          <button type="button" class="live-btn" onclick={() => onAdjustPressure(-10)}>−{u.p(10, 0)}</button>
          <strong class="live-val">{u.p(pumpPsi, 0)} {u.pressure}</strong>
          <button type="button" class="live-btn" onclick={() => onAdjustPressure(10)}>+{u.p(10, 0)}</button>
        </div>
      {/if}
      {#if onSwapHose}
        <div class="live-group" role="group" aria-label="Diámetro rápido de la línea">
          <span class="live-lbl">Manguera</span>
          {#each ([["1-1/2", "1½″"], ["1-3/4", "1¾″"], ["2-1/2", "2½″"]] as const) as [id, lbl] (id)}
            <button type="button" class="live-btn" class:on={mainHoseSizeId === id} onclick={() => onSwapHose(id)}>{lbl}</button>
          {/each}
        </div>
      {/if}
      <span class="live-delivery">Entrega real: <b>{u.q(layFlowGpm, 0)} {u.flow}</b></span>
    </div>
  {/if}

  <!-- KPI Instrument Strip -->
  <div class="kpi-strip" aria-live="polite">
    <div class="kpi" class:danger={frame.flashoverRisk} class:warn={!frame.flashoverRisk && frame.upperTempC >= 300}>
      <span>Capa superior T<sub>u</sub></span>
      <strong>{Math.round(frame.upperTempC)} <small>°C</small></strong>
      <em>{frame.flashoverRisk ? "⚠ Umbral flashover (≥ 520 °C)" : `Sin agua: ${Math.round(baseFrame.upperTempC)} °C`}</em>
    </div>
    <div class="kpi">
      <span>HRR real · {regimeLabel.split(" ")[0]}</span>
      <strong>{(frame.actualHrrKw / 1000).toFixed(2)} <small>MW</small></strong>
      <em>Techo vent.: {(frame.ventilationLimitKw / 1000).toFixed(2)} MW · O₂ {(frame.oxygenFraction * 100).toFixed(1)} %</em>
    </div>
    <div class="kpi">
      <span>Altura de humo z<sub>i</sub></span>
      <strong>{u.l(frame.interfaceHeightM, 2)} <small>{u.length}</small></strong>
      <em>Techo {u.l(heightM, 1)} {u.length} · {frame.interfaceHeightM < 1.0 ? "Visibilidad a ras de piso" : "Capa en descenso"}</em>
    </div>
    <div class="kpi" class:ok={frame.waterActive && frame.actualHrrKw > 1e-3 && frame.effectiveWaterCoolingKw >= frame.actualHrrKw} class:warn={frame.tankRemainingGal === 0}>
      <span>Enfriamiento efectivo (η = {etaPct} %)</span>
      <strong>
        {#if frame.waterActive}
          {(frame.effectiveWaterCoolingKw / 1000).toFixed(2)} <small>MW</small>
        {:else}
          0,00 <small>MW</small>
        {/if}
      </strong>
      <em>
        {#if frame.tankRemainingGal === 0}
          ⚠ Tanque vacío a {fmtTime(sim.summary.tankEmptySec ?? frame.tSec)}
        {:else if frame.waterActive && frame.declaredWaterCoolingKw - frame.effectiveWaterCoolingKw > 10}
          Nominal {(frame.declaredWaterCoolingKw / 1000).toFixed(2)} MW · &lt; 105 °C (calor sensible){frame.tankRemainingGal !== null ? ` · ${Math.round(frame.tankRemainingGal)} gal` : ""}
        {:else if frame.waterActive && frame.actualHrrKw > 1e-3}
          Razón {(frame.effectiveWaterCoolingKw / frame.actualHrrKw).toFixed(2)}× vs fuego{frame.tankRemainingGal !== null ? ` · ${Math.round(frame.tankRemainingGal)} gal` : ""}
        {:else}
          Agua entra a {fmtTime(attackStartSec)}
        {/if}
      </em>
    </div>
  </div>

  <!-- Main Stage: Cross-Section SVG + Time Controls & Oscilloscopes -->
  <div class="stage-grid">
    <!-- Left: Interactive Two-Zone Cross-Section -->
    <figure class="card room-card">
      <figcaption>
        <strong>Corte del compartimento · {u.l(lengthM, 1)} × {u.l(widthM, 1)} × {u.l(heightM, 1)} {u.length}</strong>
        <span class="regime-badge" class:starved={frame.regime === "oxygen-starved"} class:vent={frame.regime === "ventilation-limited"}>
          {regimeLabel}
        </span>
      </figcaption>

      <svg class="room-svg" viewBox="0 0 420 205" role="img" aria-label="Corte transversal del cuarto con capa de humo, plano neutro y flujo de aire">
        <!-- Ambient exterior -->
        <rect x="0" y="0" width="420" height="205" class="ext-bg" />
        <!-- Floor slab -->
        <rect x="20" y={RM_Y + RM_H} width="380" height="14" class="slab" />
        <!-- Room interior lower cool zone -->
        <rect x={RM_X} y={RM_Y} width={RM_W} height={RM_H} class="lower-zone" />
        <!-- Upper hot smoke layer -->
        <rect
          x={RM_X}
          y={RM_Y}
          width={RM_W}
          height={Math.max(2, smokeBottomY - RM_Y)}
          fill={smokeColor(frame.upperTempC)}
        />
        <!-- Smoke interface dashed line -->
        <line x1={RM_X} y1={smokeBottomY} x2={RM_X + RM_W} y2={smokeBottomY} class="iface-line" />
        <text x={RM_X + RM_W - 6} y={Math.max(RM_Y + 13, smokeBottomY - 5)} text-anchor="end" class="svg-lbl">
          zᵢ = {u.l(frame.interfaceHeightM, 2)} {u.length} · {Math.round(frame.upperTempC)} °C
        </text>

        <!-- Walls & ceiling -->
        <rect x={RM_X} y={RM_Y} width={RM_W} height={RM_H} class="walls" />

        <!-- Doorway (left wall) -->
        {#if doorVent}
          {@const dTop = yRoom(Math.min(2.0, heightM - 0.1))}
          {@const dBot = yRoom(0)}
          <rect
            x={RM_X - 4}
            y={dTop}
            width="8"
            height={dBot - dTop}
            class={doorVent.openingFraction > 0.05 ? "vent-open" : "vent-shut"}
          />
          <text x={RM_X - 8} y={dTop - 5} text-anchor="end" class="svg-dim">
            Puerta · {doorVent.openingFraction > 0.05 ? "abierta" : "cerrada"}
          </text>
          {#if doorVent.openingFraction > 0.05 && doorVent.neutralPlaneM !== null}
            {@const npY = yRoom(doorVent.neutralPlaneM)}
            <line x1={RM_X - 18} y1={npY} x2={RM_X + 26} y2={npY} class="np-line" />
            <!-- Hot smoke exhaust arrow (top) -->
            <path d={`M ${RM_X + 18} ${(dTop + npY) / 2} L ${RM_X - 28} ${(dTop + npY) / 2}`} class="arrow-out" />
            <polygon points={`${RM_X - 32},${(dTop + npY) / 2} ${RM_X - 23},${(dTop + npY) / 2 - 4} ${RM_X - 23},${(dTop + npY) / 2 + 4}`} class="arrow-out-head" />
            <text x={RM_X - 12} y={(dTop + npY) / 2 - 7} text-anchor="end" class="flow-out-txt">
              ↑ {doorVent.exhaustKgPerS.toFixed(2)} kg/s
            </text>
            <!-- Cool air intake arrow (bottom) -->
            <path d={`M ${RM_X - 28} ${(npY + dBot) / 2} L ${RM_X + 20} ${(npY + dBot) / 2}`} class="arrow-in" />
            <polygon points={`${RM_X + 24},${(npY + dBot) / 2} ${RM_X + 15},${(npY + dBot) / 2 - 4} ${RM_X + 15},${(npY + dBot) / 2 + 4}`} class="arrow-in-head" />
            <text x={RM_X - 12} y={(npY + dBot) / 2 + 13} text-anchor="end" class="flow-in-txt">
              → {doorVent.intakeKgPerS.toFixed(2)} kg/s
            </text>
          {/if}
        {/if}

        <!-- Window (right wall) -->
        {#if windowVent}
          {@const wTop = yRoom(Math.min(2.0, heightM - 0.1))}
          {@const wBot = yRoom(1.0)}
          <rect
            x={RM_X + RM_W - 4}
            y={wTop}
            width="8"
            height={wBot - wTop}
            class={windowVent.openingFraction > 0.05 ? "vent-open" : "vent-shut"}
          />
          <text x={RM_X + RM_W + 8} y={wTop - 13} text-anchor="start" class="svg-dim">
            Ventana
            <tspan x={RM_X + RM_W + 8} dy="10">{windowVent.openingFraction > 0.05 ? "abierta" : "cerrada"}</tspan>
          </text>
          {#if windowVent.openingFraction > 0.05 && windowVent.exhaustKgPerS > 0.01}
            {@const midW = (wTop + wBot) / 2}
            <path d={`M ${RM_X + RM_W - 14} ${midW - 8} L ${RM_X + RM_W + 30} ${midW - 8}`} class="arrow-out" />
            <polygon points={`${RM_X + RM_W + 34},${midW - 8} ${RM_X + RM_W + 25},${midW - 12} ${RM_X + RM_W + 25},${midW - 4}`} class="arrow-out-head" />
            <text x={RM_X + RM_W + 10} y={midW + 10} text-anchor="start" class="flow-out-txt">
              {windowVent.exhaustKgPerS.toFixed(2)} kg/s
            </text>
          {/if}
        {/if}

        <!-- Fire plume inside compartment -->
        {#if frame.actualHrrKw > 5}
          {@const fx = RM_X + RM_W * 0.62}
          {@const fy = RM_Y + RM_H}
          <path
            d={`M ${fx - 22} ${fy} Q ${fx - 12} ${fy - flameH * 0.7} ${fx} ${fy - flameH} Q ${fx + 12} ${fy - flameH * 0.7} ${fx + 22} ${fy} Z`}
            class="flame-outer"
          />
          <path
            d={`M ${fx - 11} ${fy} Q ${fx - 5} ${fy - flameH * 0.5} ${fx} ${fy - flameH * 0.65} Q ${fx + 5} ${fy - flameH * 0.5} ${fx + 11} ${fy} Z`}
            class="flame-core"
          />
        {/if}

        <!-- Live water stream entering from doorway when attack is active -->
        {#if frame.waterActive}
          {@const jetStart = RM_X + 6}
          {@const jetY = RM_Y + RM_H - 22}
          {@const spread = nozzleDesign === "fog" ? 12 + nozzlePattern * 26 : 6}
          <path
            d={`M ${jetStart} ${jetY} Q ${RM_X + RM_W * 0.34} ${RM_Y + RM_H * 0.36} ${RM_X + RM_W * 0.62} ${RM_Y + RM_H * 0.42}`}
            class="water-jet"
            stroke-width={Math.min(10, 3 + effectiveFlowGpm / 60)}
          />
          <ellipse
            cx={RM_X + RM_W * 0.6}
            cy={RM_Y + RM_H * 0.42}
            rx={spread}
            ry={spread * 0.55}
            class="water-mist"
          />
          <text x={RM_X + RM_W * 0.32} y={RM_Y + RM_H - 8} text-anchor="middle" class="water-lbl">
            {u.q(effectiveFlowGpm, 0)} {u.flow} · η {etaPct} %
          </text>
        {/if}
      </svg>

      <!-- Direct interactive vent & transport bar -->
      <div class="room-actions">
        <button
          type="button"
          class="play-btn"
          class:running={playing}
          onclick={() => {
            if (!playing && sceneSession.sampleIdx >= sim.samples.length - 1) sceneSession.sampleIdx = 0;
            playing = !playing;
          }}
        >
          {playing ? "⏸ Pausar" : "▶ Simular"}
        </button>
        <button type="button" class="chip" class:on={doorOpen > 0.5} onclick={() => setFireRoomOpening("door", !(doorOpen > 0.5))}>
          Puerta: {doorOpen > 0.5 ? "Abierta" : "Cerrada"}
        </button>
        <button type="button" class="chip" class:on={windowOpen > 0.5} onclick={() => setFireRoomOpening("window", !(windowOpen > 0.5))}>
          Ventana: {windowOpen > 0.5 ? "Abierta" : "Cerrada"}
        </button>
        <span class="time-readout">t = {fmtTime(frame.tSec)} / {fmtTime(DURATION_SEC)}</span>
      </div>

      <label class="scrub-row">
        <span>Línea de tiempo</span>
        <input
          type="range"
          min="0"
          max={sim.samples.length - 1}
          step="1"
          bind:value={sceneSession.sampleIdx}
          oninput={() => (playing = false)}
        />
      </label>

      {#if nozzleDesign === "fog" && nozzlePattern > 0.35}
        <p class="fsri-note">
          Nota UL FSRI: tu pitón está en patrón abierto ({Math.round(nozzlePattern * 100)} % neblina). Un cono ancho arrastra más aire (útil para ventilación hidráulica hacia una ventana de salida, pero puede perturbar el plano térmico en ataque interior).
        </p>
      {/if}
    </figure>

    <!-- Right: Dual Time-Domain Oscilloscopes (HRR + Upper Temp) -->
    <div class="scopes-col">
      <figure class="card scope-card">
        <figcaption>
          <strong>Potencia térmica · Fuego vs. enfriamiento (MW)</strong>
          <span>Banda sombreada: η 10–30 %</span>
        </figcaption>
        <svg class="scope" viewBox={`0 0 ${CH_W} ${CH_H}`} role="img" aria-label="Curvas de HRR del fuego y enfriamiento del agua en el tiempo">
          <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={PAD.t + PLOT_H} class="axis" />
          <line x1={PAD.l} y1={PAD.t + PLOT_H} x2={PAD.l + PLOT_W} y2={PAD.t + PLOT_H} class="axis" />
          {#if waterBandPolygon}
            <polygon points={waterBandPolygon} class="water-band" />
          {/if}
          <polyline points={demandHrrPoints} class="line-demand" />
          <polyline points={actualHrrPoints} class="line-hrr" />
          <polyline points={waterCoolingPoints} class="line-water" />
          {#if sim.summary.tankEmptySec !== null}
            <line x1={xOfT(sim.summary.tankEmptySec)} y1={PAD.t} x2={xOfT(sim.summary.tankEmptySec)} y2={PAD.t + PLOT_H} class="line-empty" />
            <text x={xOfT(sim.summary.tankEmptySec) - 4} y={PAD.t + 11} text-anchor="end" class="lbl-warn">Tanque 0</text>
          {/if}
          <line x1={xOfT(frame.tSec)} y1={PAD.t} x2={xOfT(frame.tSec)} y2={PAD.t + PLOT_H} class="playhead" />
          <circle cx={xOfT(frame.tSec)} cy={yOfMw(frame.actualHrrKw)} r="4" class="dot-hrr" />
          <text x={PAD.l - 5} y={PAD.t + 8} text-anchor="end" class="tick">{maxHrrMw} MW</text>
          <text x={PAD.l - 5} y={PAD.t + PLOT_H} text-anchor="end" class="tick">0</text>
          <text x={PAD.l} y={CH_H - 6} class="tick">0:00</text>
          <text x={PAD.l + PLOT_W} y={CH_H - 6} text-anchor="end" class="tick">{fmtTime(DURATION_SEC)}</text>
        </svg>
        <div class="legend">
          <span><i class="sw hrr"></i>HRR real</span>
          <span><i class="sw demand"></i>Demanda combustible</span>
          <span><i class="sw water"></i>Agua (η = {etaPct} %)</span>
        </div>
      </figure>

      <figure class="card scope-card">
        <figcaption>
          <strong>Temperatura capa superior T<sub>u</sub>(t) (°C)</strong>
          <span>Línea roja: 520 °C (umbral flashover)</span>
        </figcaption>
        <svg class="scope" viewBox={`0 0 ${CH_W} ${CH_H}`} role="img" aria-label="Temperatura de la capa superior en el tiempo">
          <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={PAD.t + PLOT_H} class="axis" />
          <line x1={PAD.l} y1={PAD.t + PLOT_H} x2={PAD.l + PLOT_W} y2={PAD.t + PLOT_H} class="axis" />
          <line x1={PAD.l} y1={yOfTemp(FLASHOVER_TEMP_C)} x2={PAD.l + PLOT_W} y2={yOfTemp(FLASHOVER_TEMP_C)} class="line-fo" />
          <text x={PAD.l + PLOT_W - 2} y={yOfTemp(FLASHOVER_TEMP_C) - 4} text-anchor="end" class="lbl-warn">520 °C flashover</text>
          <polyline points={baseTempPoints} class="line-base" />
          <polyline points={tempPoints} class="line-temp" />
          <line x1={xOfT(frame.tSec)} y1={PAD.t} x2={xOfT(frame.tSec)} y2={PAD.t + PLOT_H} class="playhead" />
          <circle cx={xOfT(frame.tSec)} cy={yOfTemp(frame.upperTempC)} r="4" class="dot-temp" />
          <text x={PAD.l - 5} y={PAD.t + 8} text-anchor="end" class="tick">{maxTempC}°</text>
          <text x={PAD.l - 5} y={PAD.t + PLOT_H} text-anchor="end" class="tick">{AMBIENT_TEMP_C}°</text>
          <text x={PAD.l} y={CH_H - 6} class="tick">0:00</text>
          <text x={PAD.l + PLOT_W} y={CH_H - 6} text-anchor="end" class="tick">{fmtTime(DURATION_SEC)}</text>
        </svg>
        <div class="legend">
          <span><i class="sw temp"></i>Con ataque ({u.q(effectiveFlowGpm, 0)} {u.flow})</span>
          <span><i class="sw base"></i>Sin agua (referencia)</span>
        </div>
      </figure>
    </div>
  </div>

  <!-- Controls Grid: Attack & Supply | Room & Fire | η Phase Map + NFA -->
  <div class="bottom-grid">
    <section class="card ctrl-card">
      <h3>Ataque hidráulico y eficiencia η</h3>
      <div class="seg" role="group" aria-label="Caudal de ataque">
        <button type="button" class:on={flowSource === "lay"} onclick={() => (sceneSession.flowSource = "lay")}>
          Mi tendida ({u.q(layFlowGpm, 0)} {u.flow})
        </button>
        <button type="button" class:on={flowSource === "ref250"} onclick={() => (sceneSession.flowSource = "ref250")}>
          Comparar 2½″ ({u.q(250, 0)} {u.flow})
        </button>
      </div>

      <label class="slider-field">
        <span>Eficiencia térmica supuesta η · <b>{etaPct} %</b></span>
        <input type="range" min="5" max="40" step="1" bind:value={sceneSession.etaPct} />
      </label>
      <p class="note">
        Supuesto explícito del usuario (MODEL.md §3.12): no existe una η universal en campo (ensayos NISTIR 4625 sugieren ≤ 30 % como techo orientativo).
      </p>

      <label class="slider-field">
        <span>Tiempo hasta aplicar agua · <b>{fmtTime(attackStartSec)}</b></span>
        <input type="range" min="20" max="260" step="5" bind:value={sceneSession.attackStartSec} />
      </label>

      <div class="seg" role="group" aria-label="Abastecimiento del laboratorio">
        <button type="button" class:on={tankMode === "lay"} onclick={() => (sceneSession.tankMode = "lay")}>
          Según tendida
        </button>
        <button type="button" class:on={tankMode === "500"} onclick={() => (sceneSession.tankMode = "500")}>
          Tanque 500 gal
        </button>
        <button type="button" class:on={tankMode === "hydrant"} onclick={() => (sceneSession.tankMode = "hydrant")}>
          Hidrante (ilimitado)
        </button>
      </div>
    </section>

    <section class="card ctrl-card">
      <h3>Compartimento y combustible</h3>
      <div class="two-col">
        <label class="slider-field">
          <span>Largo · <b>{u.l(lengthM, 1)} {u.length}</b></span>
          <input type="range" min="3" max="10" step="0.5" bind:value={sceneSession.lengthM} />
        </label>
        <label class="slider-field">
          <span>Ancho · <b>{u.l(widthM, 1)} {u.length}</b></span>
          <input type="range" min="3" max="10" step="0.5" bind:value={sceneSession.widthM} />
        </label>
      </div>
      <div class="two-col">
        <label class="slider-field">
          <span>Techo · <b>{u.l(heightM, 1)} {u.length}</b></span>
          <input type="range" min="2.2" max="4.0" step="0.1" bind:value={sceneSession.heightM} />
        </label>
        <label class="slider-field">
          <span>Pico HRR · <b>{(peakHrrKw / 1000).toFixed(1)} MW</b></span>
          <input type="range" min="500" max="7000" step="250" bind:value={sceneSession.peakHrrKw} />
        </label>
      </div>
      <div class="two-col">
        <label class="select-field">
          <span>Curva t² (NFPA 92)</span>
          <select bind:value={sceneSession.growthId}>
            {#each Object.entries(GROWTH_LABELS) as [id, label] (id)}
              <option value={id}>{label}</option>
            {/each}
          </select>
        </label>
        <label class="select-field">
          <span>Paredes (h<sub>k</sub>)</span>
          <select bind:value={sceneSession.wallMaterial}>
            {#each Object.entries(MATERIAL_LABELS) as [id, label] (id)}
              <option value={id}>{label}</option>
            {/each}
          </select>
        </label>
      </div>
      <p class="note">
        Umbrales de flashover del cuarto: Thomas <b>{(sim.summary.thomasFlashoverKw / 1000).toFixed(2)} MW</b> · MQH <b>{(sim.summary.mqhFlashoverKw / 1000).toFixed(2)} MW</b>.
      </p>
    </section>

    <section class="card phase-card">
      <div class="phase-head">
        <h3>Mapa de sensibilidad Q vs. η</h3>
        <select aria-label="Referencia térmica para el mapa de sensibilidad" bind:value={sceneSession.phaseRefId}>
          <option value="room-peak">Pico real del cuarto ({(sim.summary.peakActualHrrKw / 1000).toFixed(2)} MW)</option>
          {#each NIST_REFERENCE_FIRES as item (item.id)}
            <option value={item.id}>{NIST_LABELS[item.id] ?? item.testCode} · {(item.peakHrrKw / 1000).toFixed(2)} MW</option>
          {/each}
        </select>
      </div>

      <svg class="scope" viewBox={`0 0 ${PM_W} ${PM_H}`} role="img" aria-label="Curva de caudal frente a eficiencia térmica requerida">
        <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={PAD.t + PLOT_H} class="axis" />
        <line x1={PAD.l} y1={PAD.t + PLOT_H} x2={PAD.l + PLOT_W} y2={PAD.t + PLOT_H} class="axis" />
        <!-- Reference horizontal line at chosen η -->
        <line x1={PAD.l} y1={pmY(etaPct / 100)} x2={PAD.l + PLOT_W} y2={pmY(etaPct / 100)} class="line-demand" />
        <!-- Required Q·η = HRR hyperbola -->
        {#if phaseCurvePoints}
          <polyline points={phaseCurvePoints} class="line-water" />
        {/if}
        <!-- Active lay operating marker -->
        {#if layFlowGpm > 0}
          <circle cx={pmX(layFlowGpm)} cy={pmY(etaPct / 100)} r="5.5" class="dot-lay" />
          <text x={pmX(layFlowGpm)} y={pmY(etaPct / 100) - 9} text-anchor="middle" class="lbl-lay">
            Tu línea ({u.q(layFlowGpm, 0)})
          </text>
        {/if}
        <!-- 250 gpm 2.5" reference marker -->
        <circle cx={pmX(250)} cy={pmY(etaPct / 100)} r="4.5" class="dot-250" />
        <text x={pmX(250)} y={pmY(etaPct / 100) + 15} text-anchor="middle" class="lbl-250">2½″ ({u.q(250, 0)})</text>
        <text x={PAD.l - 5} y={PAD.t + 8} text-anchor="end" class="tick">50 %</text>
        <text x={PAD.l - 5} y={PAD.t + PLOT_H} text-anchor="end" class="tick">0 %</text>
        <text x={PAD.l} y={PM_H - 6} class="tick">0 {u.flow}</text>
        <text x={PAD.l + PLOT_W} y={PM_H - 6} text-anchor="end" class="tick">{u.q(350, 0)} {u.flow}</text>
      </svg>

      <p class="phase-summary">
        Para igualar <strong>{(phaseTarget.hrrKw / 1000).toFixed(2)} MW</strong>:
        {#if flowNeededAtChosenEta !== null}
          a η = {etaPct} % necesitas <b>{u.q(flowNeededAtChosenEta, 0)} {u.flow}</b>.
        {/if}
        Tu tendida ({u.q(layFlowGpm, 0)} {u.flow}) exigiría η = <b>{etaNeededForLay !== null ? `${Math.round(etaNeededForLay * 100)} %` : "—"}</b>;
        con 2½″ ({u.q(250, 0)} {u.flow}) bastaría η = <b>{etaNeededFor250 !== null ? `${Math.round(etaNeededFor250 * 100)} %` : "—"}</b>.
      </p>

      <!-- NFA fire-flow convention on the plan's fire floor (same figure as Planta 2D) -->
      <div class="nfa-box">
        <div class="nfa-top">
          <span>Convención NFA · Q = A<sub>ft²</sub>/3 × f</span>
          <label class="nfa-pct">
            Piso comprometido: <b>{involvedPct} %</b>
            <input type="range" min="10" max="100" step="5" bind:value={sceneSession.involvedPct} />
          </label>
        </div>
        <div class="nfa-nums">
          <span>Piso del plano: <b>{u.length === "ft" ? `${Math.round(nfaCompare.involvedAreaFt2 / (involvedPct / 100))} ft²` : `${nfaFloorAreaM2.toFixed(0)} m²`}</b></span>
          <span>Ref. NFA: <b>{u.q(nfaCompare.requiredFlowGpm, 0)} {u.flow}</b></span>
          <span class:ok={nfaCompare.coverageRatio !== null && nfaCompare.coverageRatio >= 1} class:warn={nfaCompare.coverageRatio !== null && nfaCompare.coverageRatio < 1}>
            Cobertura: <b>{nfaCompare.coverageRatio !== null ? `${Math.round(nfaCompare.coverageRatio * 100)} %` : "—"}</b>
          </span>
        </div>
      </div>
    </section>
  </div>

  <p class="honesty-footer">
    Modelo de enseñanza basado en NIST CFAST (dos zonas), Kawagoe/Huggett, MQH (1981), NFPA 92 y la convención NFA (SM2-28). Compara potencia térmica y tendencia de temperatura; <strong>no predice extinción garantizada ni seguridad de ingreso</strong>.
  </p>
</section>

<style>
  .fire-lab {
    display: grid;
    gap: 12px;
    padding: 14px;
    border-radius: var(--radius);
    background: var(--panel);
    color: var(--panel-ink);
    border: 1px solid var(--panel-line);
    box-shadow: var(--shadow-card);
  }
  .lab-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 10px 14px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--panel-line);
  }
  .title-block { display: grid; gap: 4px; min-width: 0; }
  .kicker {
    display: inline-block;
    width: fit-content;
    padding: 3px 8px;
    border-radius: 4px;
    background: rgba(239, 68, 68, 0.16);
    border: 1px solid rgba(239, 68, 68, 0.45);
    color: #fca5a5;
    font-size: 10.5px;
    font-weight: 750;
    letter-spacing: 0.06em;
  }
  .title-block h2 { margin: 0; font-size: 18px; font-weight: 750; color: #fff; line-height: 1.2; }
  .sub { margin: 0; font-size: 12.5px; color: var(--panel-muted); }
  .sub strong, .sub b { color: var(--panel-ink); font-family: var(--font-mono); }

  .head-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .preset-bar { display: flex; flex-wrap: wrap; gap: 5px; }
  .preset-btn, .link-btn {
    min-height: 44px;
    padding: 0 11px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--panel-line);
    background: var(--panel-2);
    color: var(--panel-ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
  }
  .preset-btn.on { border-color: #f97316; background: rgba(249, 115, 22, 0.2); color: #fff; }
  .link-btn { border-color: rgba(56, 189, 248, 0.45); color: #7dd3fc; }
  .preset-blurb { margin: 0; font-size: 12.5px; color: var(--panel-muted); line-height: 1.4; }
  .live-lay-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    padding: 8px 12px;
    border-radius: 9px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
  }
  .live-group { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
  .live-lbl { font-size: 11px; font-weight: 750; text-transform: uppercase; letter-spacing: 0.05em; color: var(--panel-muted); }
  .live-val { font-family: var(--font-mono); font-size: 13.5px; color: #fff; min-width: 56px; text-align: center; }
  .live-btn {
    min-height: 44px;
    min-width: 44px;
    padding: 0 10px;
    border-radius: 7px;
    border: 1px solid var(--panel-line);
    background: var(--panel-2);
    color: var(--panel-ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;
  }
  .live-btn.on { border-color: #38bdf8; background: rgba(56, 189, 248, 0.2); color: #fff; }
  .live-delivery { margin-left: auto; font-size: 12.5px; color: var(--panel-muted); }
  .live-delivery b { font-family: var(--font-mono); color: #7dd3fc; }

  .kpi-strip {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
  }
  @media (max-width: 900px) { .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .kpi {
    display: grid;
    gap: 2px;
    padding: 10px 11px;
    border-radius: 9px;
    background: var(--panel-2);
    border: 1px solid var(--panel-line);
  }
  .kpi.danger { border-color: rgba(239, 68, 68, 0.65); background: rgba(239, 68, 68, 0.12); }
  .kpi.warn { border-color: rgba(245, 158, 11, 0.55); background: rgba(245, 158, 11, 0.1); }
  .kpi.ok { border-color: rgba(34, 197, 94, 0.55); background: rgba(34, 197, 94, 0.1); }
  .kpi span { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--panel-muted); }
  .kpi strong { font-family: var(--font-mono); font-size: 21px; font-weight: 750; color: #fff; font-variant-numeric: tabular-nums; }
  .kpi strong small { font-family: var(--font-ui); font-size: 12px; color: var(--panel-muted); font-weight: 600; }
  .kpi em { font-style: normal; font-size: 11.5px; color: var(--panel-muted); line-height: 1.25; }
  .kpi.danger em { color: #fca5a5; font-weight: 650; }
  .kpi.ok em { color: #86efac; font-weight: 650; }

  .stage-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
    gap: 12px;
  }
  @media (max-width: 940px) { .stage-grid { grid-template-columns: minmax(0, 1fr); } }

  .card {
    margin: 0;
    display: grid;
    align-content: start;
    gap: 10px;
    padding: 12px;
    border-radius: 10px;
    background: var(--panel-2);
    border: 1px solid var(--panel-line);
    min-width: 0;
  }
  .card figcaption {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 12.5px;
  }
  .card figcaption strong { color: #fff; font-weight: 700; }
  .card figcaption span { color: var(--panel-muted); font-size: 11.5px; }

  .regime-badge {
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
    font-size: 11px;
    font-weight: 700;
    color: #93c5fd !important;
  }
  .regime-badge.vent { border-color: rgba(245, 158, 11, 0.5); color: #fcd34d !important; }
  .regime-badge.starved { border-color: rgba(148, 163, 184, 0.5); color: #cbd5e1 !important; }

  .room-svg, .scope {
    width: 100%;
    height: auto;
    display: block;
    border-radius: 8px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
  }
  .ext-bg { fill: #0d131c; }
  .slab { fill: #263244; }
  .lower-zone { fill: #152030; }
  .walls { fill: none; stroke: #64748b; stroke-width: 3; }
  .iface-line { stroke: #f8fafc; stroke-width: 1.2; stroke-dasharray: 4 3; opacity: 0.7; }
  .np-line { stroke: #fbbf24; stroke-width: 1.4; stroke-dasharray: 3 3; }
  .vent-open { fill: #0d131c; stroke: #38bdf8; stroke-width: 1.5; }
  .vent-shut { fill: #475569; stroke: #94a3b8; stroke-width: 1.5; }
  .svg-lbl { fill: #f8fafc; font-family: var(--font-mono); font-size: 10.5px; font-weight: 700; }
  .svg-dim { fill: #94a3b8; font-size: 9px; font-weight: 650; }
  .arrow-out { stroke: #f87171; stroke-width: 2.5; }
  .arrow-out-head { fill: #f87171; }
  .flow-out-txt { fill: #fca5a5; font-family: var(--font-mono); font-size: 9.5px; font-weight: 700; }
  .arrow-in { stroke: #38bdf8; stroke-width: 2.5; }
  .arrow-in-head { fill: #38bdf8; }
  .flow-in-txt { fill: #7dd3fc; font-family: var(--font-mono); font-size: 9.5px; font-weight: 700; }
  .flame-outer { fill: #f97316; opacity: 0.92; }
  .flame-core { fill: #fef08a; opacity: 0.95; }
  .water-jet { fill: none; stroke: #38bdf8; stroke-linecap: round; opacity: 0.85; }
  .water-mist { fill: #7dd3fc; opacity: 0.28; }
  .water-lbl { fill: #bae6fd; font-family: var(--font-mono); font-size: 10px; font-weight: 700; }

  .room-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .play-btn, .chip {
    min-height: 44px;
    padding: 0 11px;
    border-radius: 8px;
    border: 1px solid var(--panel-line);
    background: var(--panel-well);
    color: var(--panel-ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
  }
  .play-btn { border-color: var(--accent); background: rgba(59, 130, 246, 0.24); color: #fff; }
  .play-btn.running { border-color: #f59e0b; background: rgba(245, 158, 11, 0.22); }
  .chip.on { border-color: #38bdf8; color: #bae6fd; background: rgba(56, 189, 248, 0.14); }
  .time-readout { margin-left: auto; font-family: var(--font-mono); font-size: 12.5px; font-weight: 700; color: var(--panel-muted); }

  .scrub-row { display: grid; gap: 4px; font-size: 11.5px; color: var(--panel-muted); }
  .scrub-row input { width: 100%; min-height: 32px; accent-color: #38bdf8; }
  .fsri-note {
    margin: 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(56, 189, 248, 0.12);
    border: 1px solid rgba(56, 189, 248, 0.35);
    color: #bae6fd;
    font-size: 12px;
    line-height: 1.35;
  }

  .scopes-col { display: grid; gap: 10px; align-content: start; }
  .axis { stroke: #475569; stroke-width: 1; }
  .tick { fill: #94a3b8; font-family: var(--font-mono); font-size: 10px; }
  .lbl-warn { fill: #fca5a5; font-family: var(--font-mono); font-size: 9.5px; font-weight: 700; }
  .water-band { fill: rgba(56, 189, 248, 0.16); }
  .line-demand { fill: none; stroke: #94a3b8; stroke-width: 1.4; stroke-dasharray: 4 3; }
  .line-hrr { fill: none; stroke: #f97316; stroke-width: 2.3; }
  .line-water { fill: none; stroke: #38bdf8; stroke-width: 2.3; }
  .line-empty { stroke: #ef4444; stroke-width: 1.4; stroke-dasharray: 3 3; }
  .line-fo { stroke: #ef4444; stroke-width: 1.3; stroke-dasharray: 4 3; opacity: 0.85; }
  .line-base { fill: none; stroke: #94a3b8; stroke-width: 1.4; stroke-dasharray: 4 3; }
  .line-temp { fill: none; stroke: #facc15; stroke-width: 2.3; }
  .playhead { stroke: #e2e8f0; stroke-width: 1.1; opacity: 0.65; }
  .dot-hrr { fill: #f97316; stroke: #fff; stroke-width: 1.5; }
  .dot-temp { fill: #facc15; stroke: #111; stroke-width: 1.5; }
  .dot-lay { fill: #38bdf8; stroke: #fff; stroke-width: 1.8; }
  .dot-250 { fill: #22c55e; stroke: #fff; stroke-width: 1.5; }
  .lbl-lay { fill: #7dd3fc; font-family: var(--font-mono); font-size: 10px; font-weight: 700; }
  .lbl-250 { fill: #86efac; font-family: var(--font-mono); font-size: 10px; font-weight: 700; }

  .legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: 11.5px; color: var(--panel-muted); }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .sw { display: inline-block; width: 12px; height: 3px; border-radius: 2px; }
  .sw.hrr { background: #f97316; }
  .sw.demand { background: #94a3b8; }
  .sw.water { background: #38bdf8; }
  .sw.temp { background: #facc15; }
  .sw.base { background: #94a3b8; }

  .bottom-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
  @media (max-width: 980px) { .bottom-grid { grid-template-columns: minmax(0, 1fr); } }

  .ctrl-card h3, .phase-card h3 { margin: 0; font-size: 13.5px; font-weight: 750; color: #fff; }
  .seg {
    display: flex;
    gap: 4px;
    padding: 3px;
    border-radius: 8px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
  }
  .seg button {
    flex: 1 1 0;
    min-height: 44px;
    padding: 4px 6px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: var(--panel-muted);
    font: inherit;
    font-size: 12px;
    font-weight: 650;
    cursor: pointer;
  }
  .seg button.on { background: var(--panel-2); border-color: var(--accent); color: #fff; }

  .two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .slider-field, .select-field { display: grid; gap: 4px; font-size: 12px; color: var(--panel-muted); }
  .slider-field b { color: #fff; font-family: var(--font-mono); }
  .slider-field input { width: 100%; min-height: 34px; accent-color: #38bdf8; }
  .select-field select, .phase-head select {
    width: 100%;
    min-height: 44px;
    padding: 0 8px;
    border-radius: 8px;
    border: 1px solid var(--panel-line);
    background: var(--panel-well);
    color: var(--panel-ink);
    font: inherit;
    font-size: 12.5px;
  }
  .note { margin: 0; font-size: 11.5px; color: var(--panel-muted); line-height: 1.4; }
  .note b { color: var(--panel-ink); font-family: var(--font-mono); }

  .phase-head { display: grid; gap: 6px; }
  .phase-summary { margin: 0; font-size: 12px; color: var(--panel-muted); line-height: 1.4; }
  .phase-summary strong, .phase-summary b { color: #fff; font-family: var(--font-mono); }

  .nfa-box {
    display: grid;
    gap: 6px;
    padding: 9px 10px;
    border-radius: 8px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
  }
  .nfa-top { display: grid; gap: 4px; font-size: 11.5px; color: var(--panel-muted); }
  .nfa-pct { display: flex; align-items: center; gap: 8px; }
  .nfa-pct input { flex: 1; min-height: 30px; accent-color: #f97316; }
  .nfa-nums { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; font-size: 12px; }
  .nfa-nums b { font-family: var(--font-mono); color: #fff; }
  .nfa-nums .ok b { color: #86efac; }
  .nfa-nums .warn b { color: #fcd34d; }

  .honesty-footer {
    margin: 0;
    padding-top: 8px;
    border-top: 1px solid var(--panel-line);
    font-size: 11.5px;
    color: var(--panel-muted);
    line-height: 1.4;
  }
  .honesty-footer strong { color: var(--panel-ink); }
</style>

<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import type { MethodId } from "$hydraulics/references.ts";
  import {
    DEFAULT_RELAY,
    DEFAULT_SIAMESE,
    DEFAULT_STANDPIPE,
    solveRelayNetwork,
    solveSiameseNetwork,
    solveStandpipeNetwork,
    type NetworkLabKind,
    type RelayConfig,
    type SiameseConfig,
    type SiameseModelId,
    type StandpipeConfig,
  } from "../../model/networks.ts";

  import { lazyComponent } from "$lib/lazy.svelte.ts";

  const waterHammerLab = lazyComponent(() => import("./WaterHammerLab.svelte"));
  const plt11Lab = lazyComponent(() => import("./Plt11Lab.svelte"));

  // Interactive Fireground Networks Lab powered by our pure-TS GGA solver (Act II.2),
  // 1D Method-of-Characteristics Water-Hammer Lab (Act II.3), and evidence-only PLT-11
  // aerial platform / water-tower module (Act II.4).
  let {
    methodId = "physical",
    onOpenManual,
  }: {
    methodId?: MethodId;
    onOpenManual?: () => void;
  } = $props();

  let activeLab = $state<NetworkLabKind | "hammer" | "plt11">("relay");

  $effect(() => {
    if (activeLab === "hammer") waterHammerLab.load();
    else if (activeLab === "plt11") plt11Lab.load();
  });
  let relay = $state<RelayConfig>({ ...DEFAULT_RELAY });
  let siamese = $state<SiameseConfig>({ ...DEFAULT_SIAMESE });
  let standpipe = $state<StandpipeConfig>({ ...DEFAULT_STANDPIPE });

  const relayRes = $derived(solveRelayNetwork({ ...relay, methodId }));
  const siameseRes = $derived(solveSiameseNetwork({ ...siamese, methodId }));
  const standpipeRes = $derived(solveStandpipeNetwork({ ...standpipe, methodId }));

  const HOSE_OPTIONS = [
    { id: "1-3/4", label: "1¾″ (C=15.5)" },
    { id: "2-1/2", label: "2½″ (C=2)" },
    { id: "3/2-1/2", label: "3″/2½″ (C=0.8)" },
    { id: "4", label: "4″ LDH (C=0.2)" },
    { id: "5", label: "5″ LDH (C=0.08)" },
  ];

  function resetCurrent() {
    if (activeLab === "relay") relay = { ...DEFAULT_RELAY };
    else if (activeLab === "siamese") siamese = { ...DEFAULT_SIAMESE };
    else standpipe = { ...DEFAULT_STANDPIPE };
  }

  function statusLabel(status: string): string {
    if (status === "holding") return "Gobernador";
    if (status === "limited") return "Tope de giro";
    if (status === "below-inlet") return "Paso directo";
    if (status === "curve") return "Activa";
    if (status === "check-closed") return "Retención cerrada";
    if (status === "outside-curve") return "Fuera de curva";
    if (status === "regulating") return "Regulando";
    if (status === "open") return "Abierta";
    if (status === "bypass") return "Sin PRV";
    return "Detenida";
  }

  const pipeColor = (psi: number | null) =>
    psi === null ? "#475569" : psi < 0 ? "#ef4444" : psi < 20 ? "#f59e0b" : "#38bdf8";
</script>

<section class="net-lab" aria-label="Laboratorio de redes hidráulicas">
  <header class="lab-head">
    <div class="lab-title">
      <span class="badge">Redes · Solver GGA</span>
      <h2>Relevos, siamesas y columnas en altura</h2>
      <span class="independent-pill">Laboratorio independiente · no modifica tu tendida</span>
    </div>
    <div class="lab-nav">
      <div class="lab-seg" role="tablist" aria-label="Tipo de red">
        <button type="button" role="tab" aria-selected={activeLab === "relay"} class:on={activeLab === "relay"} onclick={() => (activeLab = "relay")}>
          Relevo de bombas
        </button>
        <button type="button" role="tab" aria-selected={activeLab === "siamese"} class:on={activeLab === "siamese"} onclick={() => (activeLab = "siamese")}>
          Siamesa / paralelas
        </button>
        <button type="button" role="tab" aria-selected={activeLab === "standpipe"} class:on={activeLab === "standpipe"} onclick={() => (activeLab = "standpipe")}>
          Columna húmeda · FDC
        </button>
        <button type="button" role="tab" aria-selected={activeLab === "hammer"} class:on={activeLab === "hammer"} onclick={() => (activeLab = "hammer")}>
          Golpe de ariete
        </button>
        <button type="button" role="tab" aria-selected={activeLab === "plt11"} class:on={activeLab === "plt11"} onclick={() => (activeLab = "plt11")}>
          PLT-11 · Torre
        </button>
      </div>
      {#if activeLab !== "hammer" && activeLab !== "plt11"}<button type="button" class="reset-btn" onclick={resetCurrent}>Restablecer</button>{/if}
      {#if onOpenManual}<button type="button" class="reset-btn manual-link" onclick={onOpenManual}>? Manual</button>{/if}
    </div>
  </header>

  {#if activeLab === "relay"}
    <!-- RELAY KPI STRIP -->
    <div class="kpi-strip">
      <div class="kpi"><span>Caudal de relevo</span><strong class="flow">{u.q(relayRes.relayFlowGpm, 0)} <small>{u.flow}</small></strong></div>
      <div class="kpi"><span>Descarga Camión 1</span><strong>{u.p(relayRes.engine1DischargePsi, 0)} <small>{u.pressure}</small></strong></div>
      <div class="kpi" class:warn={relayRes.lowIntakeWarning} class:danger={relayRes.collapseWarning}>
        <span>Admisión Camión 2</span>
        <strong>{u.p(relayRes.engine2IntakePsi, 1)} <small>{u.pressure}</small></strong>
      </div>
      <div class="kpi" class:warn={relayRes.belowInletWarning}><span>Descarga Camión 2 ({statusLabel(relayRes.engine2Status)})</span><strong>{u.p(relayRes.engine2DischargePsi, 0)} <small>{u.pressure}</small></strong></div>
    </div>

    {#if relayRes.collapseWarning}
      <p class="alert danger" role="status">
        ⚠ Colapso de admisión en Camión 2 ({u.p(relayRes.engine2IntakePsi, 1)} {u.pressure}): la línea de relevo se succiona por debajo de cero. Sube las RPM de Camión 1, activa doble LDH paralela o baja la demanda en Camión 2.
      </p>
    {:else if relayRes.lowIntakeWarning}
      <p class="alert warn" role="status">
        ⚠ Admisión residual baja en Camión 2 ({u.p(relayRes.engine2IntakePsi, 1)} {u.pressure}, debajo del margen operativo de {u.p(20, 0)} {u.pressure}). Aumenta RPM en Camión 1 o tiende una segunda LDH en paralelo.
      </p>
    {:else if relayRes.belowInletWarning}
      <p class="alert warn" role="status">
        ⚠ Admisión superior a la meta del gobernador ({u.p(relayRes.engine2IntakePsi, 1)} {u.pressure} &gt; {u.p(relay.engine2TargetPsi, 0)} {u.pressure}): una bomba centrífuga no puede reducir la presión por debajo de su admisión, por lo que cae a ralentí y deja pasar el agua a {u.p(relayRes.engine2DischargePsi, 0)} {u.pressure} (límite inferior estacionario). En operación real, el ralentí puede sumar presión residual y los cortes/retornos bruscos del suministro positivo pueden generar picos antes de que el gobernador reaccione; se requiere válvula de alivio de admisión o estrangulamiento manual.
      </p>
    {/if}

    <!-- RELAY SCHEMATIC SVG -->
    <div class="diagram-card">
      <svg viewBox="0 0 760 250" class="schematic" role="img" aria-label="Esquema de relevo de dos bombas con manguera LDH">
        <!-- Source to Engine 1 -->
        <line x1="88" y1="125" x2="170" y2="125" stroke="#38bdf8" stroke-width="6" />
        <!-- LDH Link(s) -->
        {#if relay.ldhParallel}
          <path d="M 248 112 C 310 78, 390 78, 452 112" fill="none" stroke={pipeColor(relayRes.engine2IntakePsi)} stroke-width="6" />
          <path d="M 248 138 C 310 172, 390 172, 452 138" fill="none" stroke={pipeColor(relayRes.engine2IntakePsi)} stroke-width="6" />
          <text x="350" y="76" class="svg-sub" text-anchor="middle">2 × {relay.ldhSizeId}″ LDH · {u.l(relay.ldhLengthM, 0)} {u.length}</text>
          <text x="350" y="186" class="svg-sub" text-anchor="middle">ΔP {u.p(relayRes.ldhFrictionPsi, 1)} {u.pressure} · Δz {relay.elevationM >= 0 ? `+${u.l(relay.elevationM, 0)}` : u.l(relay.elevationM, 0)} {u.length}</text>
        {:else}
          <line x1="248" y1="125" x2="452" y2="125" stroke={pipeColor(relayRes.engine2IntakePsi)} stroke-width="8" />
          <text x="350" y="106" class="svg-sub" text-anchor="middle">1 × {relay.ldhSizeId}″ LDH · {u.l(relay.ldhLengthM, 0)} {u.length}</text>
          <text x="350" y="148" class="svg-sub" text-anchor="middle">ΔP {u.p(relayRes.ldhFrictionPsi, 1)} {u.pressure} · Δz {relay.elevationM >= 0 ? `+${u.l(relay.elevationM, 0)}` : u.l(relay.elevationM, 0)} {u.length}</text>
        {/if}
        <!-- Attack lines from Engine 2 -->
        <path d="M 530 112 L 625 68" fill="none" stroke={relay.attack1Open ? "#38bdf8" : "#475569"} stroke-width="5" stroke-dasharray={relay.attack1Open ? undefined : "5 5"} />
        <path d="M 530 138 L 625 182" fill="none" stroke={relay.attack2Open ? "#38bdf8" : "#475569"} stroke-width="5" stroke-dasharray={relay.attack2Open ? undefined : "5 5"} />

        <!-- Hydrant Node -->
        <rect x="18" y="96" width="72" height="58" rx="8" class="node-box" />
        <text x="54" y="118" class="svg-kicker" text-anchor="middle">HIDRANTE</text>
        <text x="54" y="139" class="svg-val" text-anchor="middle">{u.p(relay.hydrantPsi, 0)} {u.pressure}</text>

        <!-- Engine 1 Node -->
        <rect x="168" y="88" width="84" height="74" rx="10" class="pump-box" />
        <text x="210" y="108" class="svg-kicker" text-anchor="middle">CAMIÓN 1</text>
        <text x="210" y="128" class="svg-val" text-anchor="middle">{u.p(relayRes.engine1DischargePsi, 0)} {u.pressure}</text>
        <text x="210" y="148" class="svg-sub" text-anchor="middle">{relay.engine1Rpm} rpm</text>

        <!-- Engine 2 Intake Pill -->
        <rect x="382" y="16" width="128" height="44" rx="7" class="pill-box" class:warn-stroke={relayRes.lowIntakeWarning} class:danger-stroke={relayRes.collapseWarning} />
        <text x="446" y="34" class="svg-kicker" text-anchor="middle">ADMISIÓN C2</text>
        <text x="446" y="51" class="svg-val" class:warn-fill={relayRes.lowIntakeWarning} class:danger-fill={relayRes.collapseWarning} text-anchor="middle">{u.p(relayRes.engine2IntakePsi, 1)} {u.pressure}</text>
        <line x1="446" y1="60" x2="452" y2="108" stroke="rgba(255,255,255,0.22)" stroke-dasharray="3 3" />

        <!-- Engine 2 Node -->
        <rect x="450" y="88" width="86" height="74" rx="10" class="pump-box" />
        <text x="493" y="108" class="svg-kicker" text-anchor="middle">CAMIÓN 2</text>
        <text x="493" y="128" class="svg-val" text-anchor="middle">{u.p(relayRes.engine2DischargePsi, 0)} {u.pressure}</text>
        <text x="493" y="148" class="svg-sub" text-anchor="middle">{statusLabel(relayRes.engine2Status)}</text>

        <!-- Nozzle 1 -->
        <rect x="622" y="36" width="122" height="58" rx="8" class="node-box" />
        <text x="683" y="56" class="svg-kicker" text-anchor="middle">ATAQUE 1 · 2½″</text>
        <text x="683" y="77" class="svg-val" text-anchor="middle">{relay.attack1Open ? `${u.q(relayRes.attack1FlowGpm, 0)} ${u.flow} · ${u.p(relayRes.attack1Psi, 0)}` : "Cerrada"}</text>

        <!-- Nozzle 2 -->
        <rect x="622" y="154" width="122" height="58" rx="8" class="node-box" />
        <text x="683" y="174" class="svg-kicker" text-anchor="middle">ATAQUE 2 · {u.q(relay.attack2RatingGpm, 0)}</text>
        <text x="683" y="195" class="svg-val" text-anchor="middle">{relay.attack2Open ? `${u.q(relayRes.attack2FlowGpm, 0)} ${u.flow} · ${u.p(relayRes.attack2Psi, 0)}` : "Cerrada"}</text>
      </svg>
    </div>

    <!-- RELAY CONTROLS -->
    <div class="ctrl-grid">
      <div class="ctrl-card">
        <h3>Camión 1 (Fuente)</h3>
        <label class="slider-field">
          <span>Hidrante · <b>{u.p(relay.hydrantPsi, 0)} {u.pressure}</b></span>
          <input type="range" min="15" max="80" step="5" bind:value={relay.hydrantPsi} />
        </label>
        <label class="slider-field">
          <span>Giro CX Camión 1 · <b>{relay.engine1Rpm} rpm</b></span>
          <input type="range" min="2600" max="5000" step="100" bind:value={relay.engine1Rpm} />
        </label>
      </div>

      <div class="ctrl-card">
        <h3>Línea de relevo (LDH)</h3>
        <div class="btn-row">
          <button type="button" class:on={relay.ldhSizeId === "4"} onclick={() => (relay.ldhSizeId = "4")}>4″ LDH</button>
          <button type="button" class:on={relay.ldhSizeId === "5"} onclick={() => (relay.ldhSizeId = "5")}>5″ LDH</button>
          <button type="button" class:on={relay.ldhParallel} onclick={() => (relay.ldhParallel = !relay.ldhParallel)}>
            {relay.ldhParallel ? "✓ 2 LDH paralelas" : "1 LDH simple"}
          </button>
        </div>
        <label class="slider-field">
          <span>Distancia · <b>{u.l(relay.ldhLengthM, 0)} {u.length}</b></span>
          <input type="range" min="100" max="600" step="30" bind:value={relay.ldhLengthM} />
        </label>
        <label class="slider-field">
          <span>Desnivel a Camión 2 · <b>{relay.elevationM >= 0 ? `+${u.l(relay.elevationM, 0)}` : u.l(relay.elevationM, 0)} {u.length}</b></span>
          <input type="range" min="-15" max="30" step="3" bind:value={relay.elevationM} />
        </label>
      </div>

      <div class="ctrl-card">
        <h3>Camión 2 (Ataque) y líneas</h3>
        <div class="btn-row">
          <button type="button" class:on={relay.engine2Mode === "governor"} onclick={() => (relay.engine2Mode = "governor")}>Gobernador</button>
          <button type="button" class:on={relay.engine2Mode === "rpm"} onclick={() => (relay.engine2Mode = "rpm")}>RPM fijas</button>
        </div>
        {#if relay.engine2Mode === "governor"}
          <label class="slider-field">
            <span>Descarga pedida · <b>{u.p(relay.engine2TargetPsi, 0)} {u.pressure}</b></span>
            <input type="range" min="80" max="220" step="5" bind:value={relay.engine2TargetPsi} />
          </label>
        {:else}
          <label class="slider-field">
            <span>Giro CX Camión 2 · <b>{relay.engine2Rpm} rpm</b></span>
            <input type="range" min="2600" max="5000" step="100" bind:value={relay.engine2Rpm} />
          </label>
        {/if}
        <div class="btn-row">
          <button type="button" class:on={relay.attack1Open} onclick={() => (relay.attack1Open = !relay.attack1Open)}>
            L1 ({u.q(250, 0)}): {relay.attack1Open ? "Abierta" : "Cerrada"}
          </button>
          <button type="button" class:on={relay.attack2Open} onclick={() => (relay.attack2Open = !relay.attack2Open)}>
            L2 ({u.q(relay.attack2RatingGpm, 0)}): {relay.attack2Open ? "Abierta" : "Cerrada"}
          </button>
          <button type="button" onclick={() => (relay.attack2RatingGpm = relay.attack2RatingGpm === 500 ? 250 : 500)}>
            L2 → {u.q(relay.attack2RatingGpm === 500 ? 250 : 500, 0)} {u.flow}
          </button>
        </div>
      </div>
    </div>

  {:else if activeLab === "siamese"}
    <!-- SIAMESE KPI STRIP -->
    <div class="kpi-strip">
      <div class="kpi"><span>Caudal en monitor</span><strong class="flow">{u.q(siameseRes.monitorFlowGpm, 0)} <small>{u.flow}</small></strong></div>
      <div class="kpi"><span>Presión en monitor</span><strong>{u.p(siameseRes.monitorPsi, 1)} <small>{u.pressure}</small></strong></div>
      <div class="kpi"><span>Reparto A / B</span><strong>{Math.round(siameseRes.shareAPct)}% / {Math.round(siameseRes.shareBPct)}%</strong></div>
      <div class="kpi"><span>Pérdida en siamesa</span><strong>−{u.p(siameseRes.siameseLossPsi, 1)} <small>{u.pressure}</small></strong></div>
    </div>

    <!-- SIAMESE SCHEMATIC SVG -->
    <div class="diagram-card">
      <svg viewBox="0 0 760 230" class="schematic" role="img" aria-label="Esquema de dos líneas paralelas convergiendo en siamesa hacia monitor">
        <!-- Branch A (top) -->
        <path d="M 118 106 C 210 42, 340 42, 434 106" fill="none" stroke={siamese.hoseAOpen ? "#38bdf8" : "#475569"} stroke-width={siamese.hoseAOpen ? Math.max(4, Math.min(12, 3 + siameseRes.shareAPct / 12)) : 3} stroke-dasharray={siamese.hoseAOpen ? undefined : "5 5"} />
        <text x="276" y="42" class="svg-val" text-anchor="middle">
          Línea A: {siamese.hoseAOpen ? `${u.q(siameseRes.flowAGpm, 0)} ${u.flow} (${Math.round(siameseRes.shareAPct)} %)` : "Cerrada"}
        </text>
        <!-- Branch B (bottom) -->
        <path d="M 118 124 C 210 188, 340 188, 434 124" fill="none" stroke={siamese.hoseBOpen ? "#22c55e" : "#475569"} stroke-width={siamese.hoseBOpen ? Math.max(4, Math.min(12, 3 + siameseRes.shareBPct / 12)) : 3} stroke-dasharray={siamese.hoseBOpen ? undefined : "5 5"} />
        <text x="276" y="198" class="svg-val" text-anchor="middle">
          Línea B: {siamese.hoseBOpen ? `${u.q(siameseRes.flowBGpm, 0)} ${u.flow} (${Math.round(siameseRes.shareBPct)} %)` : "Cerrada"}
        </text>
        <!-- Merge to Monitor -->
        <line x1="518" y1="115" x2="606" y2="115" stroke="#38bdf8" stroke-width="9" />

        <!-- Pump Node -->
        <rect x="24" y="80" width="96" height="70" rx="10" class="pump-box" />
        <text x="72" y="104" class="svg-kicker" text-anchor="middle">BOMBA</text>
        <text x="72" y="128" class="svg-val" text-anchor="middle">{u.p(siamese.pumpPsi, 0)} {u.pressure}</text>

        <!-- Siamese Node -->
        <rect x="430" y="80" width="92" height="70" rx="10" class="node-box" />
        <text x="476" y="102" class="svg-kicker" text-anchor="middle">SIAMESA</text>
        <text x="476" y="121" class="svg-val" text-anchor="middle">{u.p(siameseRes.preSiamesePsi, 0)} {u.pressure}</text>
        <text x="476" y="139" class="svg-sub" text-anchor="middle">−{u.p(siameseRes.siameseLossPsi, 1)} {u.pressure}</text>

        <!-- Monitor Node -->
        <rect x="604" y="76" width="136" height="78" rx="10" class="pump-box" />
        <text x="672" y="98" class="svg-kicker" text-anchor="middle">MONITOR ({u.q(siamese.monitorGpm, 0)})</text>
        <text x="672" y="120" class="svg-val" text-anchor="middle">{u.q(siameseRes.monitorFlowGpm, 0)} {u.flow}</text>
        <text x="672" y="140" class="svg-sub" text-anchor="middle">{u.p(siameseRes.monitorPsi, 1)} {u.pressure} en boquilla</text>
      </svg>
    </div>

    <!-- SIAMESE CONTROLS -->
    <div class="ctrl-grid">
      <div class="ctrl-card">
        <h3>Bomba y monitor</h3>
        <label class="slider-field">
          <span>Presión de bomba · <b>{u.p(siamese.pumpPsi, 0)} {u.pressure}</b></span>
          <input type="range" min="80" max="250" step="5" bind:value={siamese.pumpPsi} />
        </label>
        <label class="select-field">
          <span>Siamesa (pérdida por paso)</span>
          <select value={siamese.siameseModel} onchange={(e) => (siamese.siameseModel = e.currentTarget.value as SiameseModelId)}>
            <option value="ideal">Ideal (sin pérdida interna)</option>
            <option value="humat-straight">Humat paso directo (K ≈ 1,0×10⁻⁵)</option>
            <option value="humat-clapper">Humat con clapeta (K ≈ 3,4×10⁻⁵)</option>
          </select>
        </label>
        <div class="btn-row">
          {#each [500, 750, 1000] as q (q)}
            <button type="button" class:on={siamese.monitorGpm === q} onclick={() => (siamese.monitorGpm = q as 500 | 750 | 1000)}>
              {u.q(q, 0)} {u.flow}
            </button>
          {/each}
        </div>
      </div>

      <div class="ctrl-card">
        <h3>Línea A (superior)</h3>
        <div class="btn-row">
          <button type="button" class:on={siamese.hoseAOpen} onclick={() => (siamese.hoseAOpen = !siamese.hoseAOpen)}>
            {siamese.hoseAOpen ? "✓ Abierta" : "Cerrada"}
          </button>
        </div>
        <label class="select-field">
          <span>Diámetro</span>
          <select bind:value={siamese.hoseASizeId}>
            {#each HOSE_OPTIONS as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
          </select>
        </label>
        <label class="slider-field">
          <span>Largo A · <b>{u.l(siamese.hoseALengthM, 0)} {u.length}</b></span>
          <input type="range" min="15" max="150" step="15" bind:value={siamese.hoseALengthM} />
        </label>
      </div>

      <div class="ctrl-card">
        <h3>Línea B (inferior)</h3>
        <div class="btn-row">
          <button type="button" class:on={siamese.hoseBOpen} onclick={() => (siamese.hoseBOpen = !siamese.hoseBOpen)}>
            {siamese.hoseBOpen ? "✓ Abierta" : "Cerrada"}
          </button>
        </div>
        <label class="select-field">
          <span>Diámetro</span>
          <select bind:value={siamese.hoseBSizeId}>
            {#each HOSE_OPTIONS as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
          </select>
        </label>
        <label class="slider-field">
          <span>Largo B · <b>{u.l(siamese.hoseBLengthM, 0)} {u.length}</b></span>
          <input type="range" min="15" max="150" step="15" bind:value={siamese.hoseBLengthM} />
        </label>
      </div>
    </div>

  {:else if activeLab === "hammer"}
    {#if waterHammerLab.Component}
      <waterHammerLab.Component />
    {:else if waterHammerLab.error}
      <div class="alert danger" role="status">
        {waterHammerLab.error}
        <button type="button" class="reset-btn" onclick={() => waterHammerLab.retry()}>Reintentar</button>
      </div>
    {:else}
      <p class="loading-note" role="status">Cargando laboratorio de golpe de ariete…</p>
    {/if}
  {:else if activeLab === "plt11"}
    {#if plt11Lab.Component}
      <plt11Lab.Component />
    {:else if plt11Lab.error}
      <div class="alert danger" role="status">
        {plt11Lab.error}
        <button type="button" class="reset-btn" onclick={() => plt11Lab.retry()}>Reintentar</button>
      </div>
    {:else}
      <p class="loading-note" role="status">Cargando módulo PLT-11…</p>
    {/if}
  {:else}
    <!-- STANDPIPE KPI STRIP -->
    <div class="kpi-strip">
      <div class="kpi"><span>Caudal total edificio</span><strong class="flow">{u.q(standpipeRes.totalFlowGpm, 0)} <small>{u.flow}</small></strong></div>
      <div class="kpi"><span>Presión FDC (base)</span><strong>{u.p(standpipeRes.fdcPsi, 0)} <small>{u.pressure}</small></strong></div>
      <div class="kpi"><span>Tope montante (Piso {standpipe.floorNumber})</span><strong>{u.p(standpipeRes.riserTopPsi, 0)} <small>{u.pressure}</small></strong></div>
      <div class="kpi"><span>Salida piso · {statusLabel(standpipeRes.prvStatus)}</span><strong>{u.p(standpipeRes.outletPsi, 0)} <small>{u.pressure}</small></strong></div>
    </div>

    {#if standpipeRes.engine2Status === "check-closed"}
      <p class="alert warn" role="status">
        ⚠ Retención cerrada en Camión 2: Camión 1 ({standpipe.engine1Rpm} rpm) presuriza la FDC por encima de la curva de Camión 2 ({standpipe.engine2Rpm} rpm), por lo que Camión 2 entrega 0 {u.flow}. Iguala los giros para repartir carga 50/50.
      </p>
    {:else if standpipeRes.prvStatus === "regulating"}
      <p class="alert ok" role="status">
        ✓ Válvula PRV regulando exactamente a {u.p(standpipeRes.outletPsi, 0)} {u.pressure} (absorbe {u.p((standpipeRes.riserTopPsi ?? 0) - (standpipeRes.outletPsi ?? 0), 1)} {u.pressure} del montante de acero).
      </p>
    {/if}

    <!-- STANDPIPE SCHEMATIC SVG -->
    <div class="diagram-card">
      <svg viewBox="0 0 760 250" class="schematic" role="img" aria-label="Esquema de columna húmeda en edificio alimentada por dos camiones con FDC, montante de acero y PRV">
        <!-- E1 & E2 to FDC -->
        <path d="M 136 68 L 222 125" fill="none" stroke="#38bdf8" stroke-width="6" />
        <path d="M 136 182 L 222 125" fill="none" stroke={standpipe.engine2On && standpipeRes.engine2Status !== "check-closed" ? "#22c55e" : "#f59e0b"} stroke-width="5" stroke-dasharray={standpipe.engine2On && standpipeRes.engine2Status !== "check-closed" ? undefined : "5 5"} />
        <!-- Riser (FDC -> Floor) -->
        <line x1="298" y1="125" x2="432" y2="125" stroke="#38bdf8" stroke-width="9" />
        <text x="365" y="102" class="svg-sub" text-anchor="middle">Acero {standpipe.riserDiameterIn}″ · C={standpipe.riserWet ? 120 : 100}</text>
        <text x="365" y="150" class="svg-sub" text-anchor="middle">Piso {standpipe.floorNumber} (+{u.l(standpipeRes.elevationM, 0)} {u.length})</text>
        <!-- PRV to Attack lines -->
        <path d="M 526 112 L 616 68" fill="none" stroke={standpipe.attack1Open ? "#38bdf8" : "#475569"} stroke-width="5" stroke-dasharray={standpipe.attack1Open ? undefined : "5 5"} />
        <path d="M 526 138 L 616 182" fill="none" stroke={standpipe.attack2Open ? "#38bdf8" : "#475569"} stroke-width="5" stroke-dasharray={standpipe.attack2Open ? undefined : "5 5"} />

        <!-- Engine 1 -->
        <rect x="18" y="34" width="120" height="68" rx="9" class="pump-box" />
        <text x="78" y="54" class="svg-kicker" text-anchor="middle">CAMIÓN 1 · {standpipe.engine1Rpm}</text>
        <text x="78" y="75" class="svg-val" text-anchor="middle">{u.q(standpipeRes.engine1FlowGpm, 0)} {u.flow}</text>
        <text x="78" y="93" class="svg-sub" text-anchor="middle">{statusLabel(standpipeRes.engine1Status)}</text>

        <!-- Engine 2 -->
        <rect x="18" y="148" width="120" height="68" rx="9" class="pump-box" class:warn-stroke={standpipeRes.engine2Status === "check-closed"} />
        <text x="78" y="168" class="svg-kicker" text-anchor="middle">CAMIÓN 2 · {standpipe.engine2On ? standpipe.engine2Rpm : "OFF"}</text>
        <text x="78" y="189" class="svg-val" text-anchor="middle">{u.q(standpipeRes.engine2FlowGpm, 0)} {u.flow}</text>
        <text x="78" y="207" class="svg-sub" class:warn-fill={standpipeRes.engine2Status === "check-closed"} text-anchor="middle">{statusLabel(standpipeRes.engine2Status)}</text>

        <!-- FDC -->
        <rect x="220" y="92" width="80" height="66" rx="8" class="node-box" />
        <text x="260" y="114" class="svg-kicker" text-anchor="middle">FDC</text>
        <text x="260" y="138" class="svg-val" text-anchor="middle">{u.p(standpipeRes.fdcPsi, 0)} {u.pressure}</text>

        <!-- PRV / Floor Valve -->
        <rect x="430" y="84" width="98" height="82" rx="9" class="node-box" />
        <text x="479" y="104" class="svg-kicker" text-anchor="middle">{standpipe.prvEnabled ? "PRV PISO" : "VÁLVULA PISO"}</text>
        <text x="479" y="126" class="svg-val" text-anchor="middle">{u.p(standpipeRes.outletPsi, 0)} {u.pressure}</text>
        <text x="479" y="144" class="svg-sub" text-anchor="middle">{statusLabel(standpipeRes.prvStatus)}</text>
        <text x="479" y="159" class="svg-sub" text-anchor="middle">Ent. {u.p(standpipeRes.riserTopPsi, 0)}</text>

        <!-- Attack 1 -->
        <rect x="614" y="34" width="130" height="62" rx="8" class="node-box" />
        <text x="679" y="54" class="svg-kicker" text-anchor="middle">SÓLIDO 15/16″ ({u.p(50, 0)})</text>
        <text x="679" y="76" class="svg-val" text-anchor="middle">{standpipe.attack1Open ? `${u.q(standpipeRes.attack1FlowGpm, 0)} ${u.flow} · ${u.p(standpipeRes.attack1Psi, 0)}` : "Cerrada"}</text>

        <!-- Attack 2 -->
        <rect x="614" y="154" width="130" height="62" rx="8" class="node-box" />
        <text x="679" y="174" class="svg-kicker" text-anchor="middle">NEBLINA {u.p(75, 0)} {u.pressure.toUpperCase()}</text>
        <text x="679" y="196" class="svg-val" text-anchor="middle">{standpipe.attack2Open ? `${u.q(standpipeRes.attack2FlowGpm, 0)} ${u.flow} · ${u.p(standpipeRes.attack2Psi, 0)}` : "Cerrada"}</text>
      </svg>
    </div>

    <!-- STANDPIPE CONTROLS -->
    <div class="ctrl-grid">
      <div class="ctrl-card">
        <h3>Alimentación FDC (2 camiones CX)</h3>
        <label class="slider-field">
          <span>Camión 1 · <b>{standpipe.engine1Rpm} rpm</b></span>
          <input type="range" min="2600" max="5000" step="100" bind:value={standpipe.engine1Rpm} />
        </label>
        <div class="btn-row">
          <button type="button" class:on={standpipe.engine2On} onclick={() => (standpipe.engine2On = !standpipe.engine2On)}>
            Camión 2: {standpipe.engine2On ? "Conectado" : "Apagado"}
          </button>
        </div>
        {#if standpipe.engine2On}
          <label class="slider-field">
            <span>Camión 2 · <b>{standpipe.engine2Rpm} rpm</b></span>
            <input type="range" min="2600" max="5000" step="100" bind:value={standpipe.engine2Rpm} />
          </label>
        {/if}
      </div>

      <div class="ctrl-card">
        <h3>Montante de acero (Hazen–Williams)</h3>
        <label class="slider-field">
          <span>Piso del incendio · <b>Piso {standpipe.floorNumber} (+{u.l(standpipeRes.elevationM, 0)} {u.length})</b></span>
          <input type="range" min="2" max="25" step="1" bind:value={standpipe.floorNumber} />
        </label>
        <div class="btn-row">
          <button type="button" class:on={standpipe.riserDiameterIn === 4} onclick={() => (standpipe.riserDiameterIn = 4)}>Montante 4″</button>
          <button type="button" class:on={standpipe.riserDiameterIn === 6} onclick={() => (standpipe.riserDiameterIn = 6)}>Montante 6″</button>
          <button type="button" class:on={standpipe.riserWet} onclick={() => (standpipe.riserWet = !standpipe.riserWet)}>
            {standpipe.riserWet ? "Húmeda (C=120)" : "Seca (C=100)"}
          </button>
        </div>
      </div>

      <div class="ctrl-card">
        <h3>Válvula PRV y paquetes de piso</h3>
        <div class="btn-row">
          <button type="button" class:on={standpipe.prvEnabled} onclick={() => (standpipe.prvEnabled = !standpipe.prvEnabled)}>
            PRV: {standpipe.prvEnabled ? "Activa" : "Sin PRV"}
          </button>
          {#if standpipe.prvEnabled}
            {#each [100, 125, 150, 175] as p (p)}
              <button type="button" class:on={standpipe.prvSetPsi === p} onclick={() => (standpipe.prvSetPsi = p)}>
                {u.p(p, 0)}
              </button>
            {/each}
          {/if}
        </div>
        <div class="btn-row">
          <button type="button" class:on={standpipe.attack1Open} onclick={() => (standpipe.attack1Open = !standpipe.attack1Open)}>
            Sólido 15/16″: {standpipe.attack1Open ? "Abierta" : "Cerrada"}
          </button>
          <button type="button" class:on={standpipe.attack2Open} onclick={() => (standpipe.attack2Open = !standpipe.attack2Open)}>
            Neblina {u.p(75, 0)}: {standpipe.attack2Open ? "Abierta" : "Cerrada"}
          </button>
        </div>
      </div>
    </div>
  {/if}
</section>

<style>
  .net-lab {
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
    align-items: center;
    justify-content: space-between;
    gap: 10px 14px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--panel-line);
  }
  .lab-title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
  .badge {
    padding: 3px 8px;
    border-radius: 4px;
    background: rgba(56, 189, 248, 0.16);
    border: 1px solid rgba(56, 189, 248, 0.45);
    color: #7dd3fc;
    font-size: 11px;
    font-weight: 750;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .lab-title h2 { margin: 0; font-size: 17px; color: #fff; }
  .independent-pill {
    padding: 3px 9px;
    border-radius: 999px;
    border: 1px solid var(--panel-line);
    background: var(--panel-well);
    color: var(--panel-muted);
    font-size: 11px;
    font-weight: 600;
  }
  .lab-nav { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .lab-seg {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
    padding: 3px;
    border-radius: 8px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
  }
  .lab-seg button {
    min-height: 44px;
    padding: 0 11px;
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
  .lab-seg button.on { background: var(--panel-2); border-color: var(--accent); color: #fff; }
  .reset-btn {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 7px;
    border: 1px solid var(--panel-line);
    background: var(--panel-2);
    color: var(--panel-muted);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
  }
  .reset-btn:hover { color: #fff; border-color: var(--accent); }

  .kpi-strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 175px), 1fr));
    gap: 8px;
  }
  .kpi {
    display: grid;
    gap: 3px;
    padding: 10px 12px;
    border-radius: 9px;
    background: var(--panel-2);
    border: 1px solid var(--panel-line);
  }
  .kpi.warn { border-color: #f59e0b; background: rgba(245, 158, 11, 0.12); }
  .kpi.danger { border-color: #ef4444; background: rgba(239, 68, 68, 0.16); }
  .kpi span { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--panel-muted); }
  .kpi strong { font-family: var(--font-mono); font-size: 21px; color: #fff; font-variant-numeric: tabular-nums; }
  .kpi strong.flow { color: #7dd3fc; }
  .kpi.warn strong { color: #fcd34d; }
  .kpi.danger strong { color: #fca5a5; }
  .kpi small { font-family: var(--font-ui); font-size: 12px; font-weight: 600; color: var(--panel-muted); }

  .alert {
    margin: 0;
    padding: 9px 12px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 650;
    line-height: 1.4;
  }
  .alert.warn { background: rgba(245, 158, 11, 0.15); border: 1px solid rgba(245, 158, 11, 0.45); color: #fcd34d; }
  .alert.danger { background: rgba(239, 68, 68, 0.18); border: 1px solid rgba(239, 68, 68, 0.55); color: #fca5a5; }
  .alert.ok { background: rgba(34, 197, 94, 0.14); border: 1px solid rgba(34, 197, 94, 0.4); color: #bbf7d0; }

  .diagram-card {
    padding: 10px;
    border-radius: 10px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
    overflow-x: auto;
  }
  .schematic {
    display: block;
    width: 100%;
    height: auto;
    min-width: 560px;
    max-height: 270px;
  }
  .node-box { fill: #18212d; stroke: #334155; stroke-width: 1.8; }
  .pump-box { fill: #1e293b; stroke: #3b82f6; stroke-width: 2; }
  .pill-box { fill: #0f172a; stroke: #38bdf8; stroke-width: 1.6; }
  .warn-stroke { stroke: #f59e0b !important; }
  .danger-stroke { stroke: #ef4444 !important; }
  .svg-kicker { fill: #94a3b8; font-size: 10px; font-weight: 700; font-family: var(--font-ui); letter-spacing: 0.05em; }
  .svg-val { fill: #f8fafc; font-size: 13.5px; font-weight: 750; font-family: var(--font-mono); }
  .svg-sub { fill: #94a3b8; font-size: 11px; font-weight: 600; font-family: var(--font-mono); }
  .warn-fill { fill: #fcd34d !important; }
  .danger-fill { fill: #fca5a5 !important; }

  .ctrl-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
    gap: 10px;
  }
  .ctrl-card {
    display: grid;
    align-content: start;
    gap: 10px;
    padding: 12px;
    border-radius: 10px;
    background: var(--panel-2);
    border: 1px solid var(--panel-line);
  }
  .ctrl-card h3 { margin: 0; font-size: 13.5px; color: #fff; }
  .slider-field, .select-field { display: grid; gap: 5px; font-size: 12.5px; color: var(--panel-muted); }
  .slider-field b { color: #fff; font-family: var(--font-mono); }
  .slider-field input[type="range"] { width: 100%; min-height: 36px; accent-color: #38bdf8; margin: 0; }
  .select-field select {
    width: 100%;
    min-height: 44px;
    padding: 0 10px;
    border-radius: 8px;
    border: 1px solid var(--panel-line);
    background: var(--panel-well);
    color: var(--panel-ink);
    font: inherit;
  }
  .btn-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .btn-row button {
    flex: 1 1 auto;
    min-height: 44px;
    padding: 0 10px;
    border-radius: 7px;
    border: 1px solid var(--panel-line);
    background: var(--panel-well);
    color: var(--panel-muted);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .btn-row button.on { border-color: var(--accent); background: rgba(59, 130, 246, 0.24); color: #fff; }
  .loading-note { margin: 0; padding: 18px 14px; border-radius: 9px; background: var(--panel-2); border: 1px solid var(--panel-line); color: var(--panel-muted); font-size: 13px; }
</style>

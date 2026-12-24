<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { metersToFeet } from "$hydraulics/units.ts";
  import {
    LB_TO_KG,
    PLT11_ANGLE_BANDS,
    PLT11_PUMP_PLATE,
    PLT11_SPECS,
    evaluatePlt11,
    ratedLoadsFor,
    type Plt11EvalInput,
    type Plt11Mode,
    type Plt11Violation,
  } from "../../model/plt11.ts";

  // Evidence-only PLT-11 Aerial Platform / Water-Tower Lab (Act II.4, MODEL.md §9).
  // Strictly grounded in on-unit placard photographs (handoff-v3); unknown OEM specs are
  // never fabricated and are surfaced explicitly.
  const DEFAULT_INPUT: Plt11EvalInput = {
    boomAngleDeg: 45,
    extensionFraction: 1,
    mode: "WATER_TOWER",
    monitorFlowGpm: 1000,
    monitorNozzlePsi: 100,
    monitorAzimuthDeg: 0,
    monitorElevationDeg: -10,
    platformLoadLb: 250,
  };

  let state = $state<Plt11EvalInput>({ ...DEFAULT_INPUT });

  const ev = $derived(evaluatePlt11(state));
  const elevFt = $derived(metersToFeet(ev.platformElevationM));
  const reachFt = $derived(metersToFeet(ev.horizontalReachM));
  const approxFloors = $derived(Math.max(1, Math.round(ev.platformElevationM / 3)));

  // Precomputed rows for the active mode across all 6 verified angle bands
  const chartRows = $derived(
    PLT11_ANGLE_BANDS.map((band) => {
      const midAngle = Math.round((band.minDeg + band.maxDeg) / 2);
      const r = ratedLoadsFor(midAngle, state.mode);
      return {
        band,
        loads: r.loads,
        conflict: r.platformConflictFlag,
        active: band.minDeg === ev.band.minDeg && band.maxDeg === ev.band.maxDeg,
      };
    }),
  );

  // Side-elevation SVG geometry (viewBox 0 0 760 330)
  // Ground line y = 290, heel pin at x = 135, scale = 2.8 px/ft (90 ft = 252 px -> y = 38)
  const GROUND_Y = 290;
  const HEEL_X = 135;
  const PX_PER_FT = 2.8;
  const HEEL_Y = GROUND_Y - PLT11_SPECS.heelPinHeightFt * PX_PER_FT;

  // Envelope arc from -4 deg to +75 deg at full extension
  const envelopePath = $derived.by(() => {
    const pts: string[] = [];
    for (let deg = -4; deg <= 75; deg += 3) {
      const sample = evaluatePlt11({ ...state, boomAngleDeg: deg, extensionFraction: 1 });
      const x = HEEL_X + metersToFeet(sample.horizontalReachM) * PX_PER_FT;
      const y = GROUND_Y - metersToFeet(sample.platformElevationM) * PX_PER_FT;
      pts.push(`${pts.length === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return pts.join(" ");
  });

  // 30 deg low-angle threshold ray
  const ray30End = $derived.by(() => {
    const sample = evaluatePlt11({ ...state, boomAngleDeg: 30, extensionFraction: 1 });
    return {
      x: HEEL_X + metersToFeet(sample.horizontalReachM) * PX_PER_FT,
      y: GROUND_Y - metersToFeet(sample.platformElevationM) * PX_PER_FT,
    };
  });

  // Current platform tip coordinates
  const tip = $derived({
    x: HEEL_X + reachFt * PX_PER_FT,
    y: GROUND_Y - elevFt * PX_PER_FT,
  });

  // Monitor jet vector preview (illustrative aim indicator, not reach law)
  const jet = $derived.by(() => {
    const len = 76;
    const rad = (state.monitorElevationDeg * Math.PI) / 180;
    const dx = Math.cos(rad) * len;
    const dy = -Math.sin(rad) * len;
    return {
      x1: tip.x + 14,
      y1: tip.y - 6,
      x2: tip.x + 14 + dx,
      y2: tip.y - 6 + dy,
    };
  });

  const hasPlatformOverload = $derived(ev.violations.some((v) => v.kind === "platform-overload"));
  const hasMonitorOverlimit = $derived(
    ev.violations.some((v) => v.kind === "monitor-flow-limit" || v.kind === "low-angle-nozzle-up"),
  );

  function setMode(mode: Plt11Mode) {
    state.mode = mode;
  }

  function applyPreset(kind: "safe" | "side90" | "low-up" | "rescue") {
    if (kind === "safe") {
      state = { ...DEFAULT_INPUT };
    } else if (kind === "side90") {
      state = {
        ...DEFAULT_INPUT,
        boomAngleDeg: 55,
        extensionFraction: 1,
        mode: "WATER_TOWER",
        monitorFlowGpm: 1650,
        monitorNozzlePsi: 100,
        monitorAzimuthDeg: 90,
        monitorElevationDeg: -15,
        platformLoadLb: 400,
      };
    } else if (kind === "low-up") {
      state = {
        ...DEFAULT_INPUT,
        boomAngleDeg: 20,
        extensionFraction: 0.9,
        mode: "WATER_TOWER",
        monitorFlowGpm: 1000,
        monitorNozzlePsi: 100,
        monitorAzimuthDeg: 0,
        monitorElevationDeg: 18,
        platformLoadLb: 250,
      };
    } else {
      state = {
        ...DEFAULT_INPUT,
        boomAngleDeg: 65,
        extensionFraction: 1,
        mode: "LADDER",
        monitorFlowGpm: 0,
        monitorAzimuthDeg: 0,
        monitorElevationDeg: 0,
        platformLoadLb: 700,
      };
    }
  }

  function formatViolation(v: Plt11Violation): string {
    if (v.kind === "angle-out-of-range") return v.message;
    if (v.kind === "platform-overload") {
      return `Sobrecarga en plataforma: ${v.actualLb} lb (${Math.round(v.actualLb * LB_TO_KG)} kg) excede el límite conservador de placa de ${v.limitLb} lb (${Math.round(v.limitLb * LB_TO_KG)} kg) para ${ev.band.label}.`;
    }
    if (v.kind === "monitor-flow-limit") {
      return `Caudal de monitor excedido: ${u.q(v.actualGpm, 0)} ${u.flow} a ${v.azimuthDeg}° lateral supera el límite de placa de ${u.q(v.limitGpm, 0)} ${u.flow} (${v.azimuthDeg > 10 ? "máx. 1500 gpm en barrido lateral 90°" : "máx. 2000 gpm paralelo"}).`;
    }
    return `Restricción de ángulo bajo (< 30°): con la escalera a ${v.boomAngleDeg}° el monitor no puede apuntar hacia arriba (+${v.nozzleElevDeg}°); mantenlo horizontal o hacia abajo (≤ 0°).`;
  }

  function lbKg(lb: number): string {
    return `${lb} lb (${Math.round(lb * LB_TO_KG)} kg)`;
  }
</script>

<div class="plt-lab">
  <div class="plt-top">
    <div class="plt-ident">
      <span class="pill-tag">{PLT11_SPECS.apparatusId} · {PLT11_SPECS.aerialModel}</span>
      <span class="pill-sub">{PLT11_SPECS.chassis} · Clase {PLT11_SPECS.nominalClassFt} ft · Solo evidencia de placa</span>
    </div>
    <div class="preset-row" role="group" aria-label="Escenarios rápidos PLT-11">
      <button type="button" onclick={() => applyPreset("safe")}>Torre 45° (seguro)</button>
      <button type="button" onclick={() => applyPreset("side90")}>Barrido 90° (exceso)</button>
      <button type="button" onclick={() => applyPreset("low-up")}>Ángulo &lt;30° (arriba)</button>
      <button type="button" onclick={() => applyPreset("rescue")}>Rescate seco 65°</button>
    </div>
  </div>

  <!-- 4-CARD KPI STRIP -->
  <div class="kpi-strip">
    <div class="kpi">
      <span>Altura / alcance plataforma</span>
      <strong class="flow">{u.l(ev.platformElevationM, 1)} <small>{u.length}</small></strong>
      <em>{elevFt.toFixed(1)} ft (~Piso {approxFloors}) · Alcance {u.l(ev.horizontalReachM, 1)} {u.length}</em>
    </div>

    <div class="kpi">
      <span>Carga estática (PE)</span>
      <strong>{u.p(ev.hydrostaticElevationPsi, 1)} <small>{u.pressure}</small></strong>
      <em>0,4335 psi/ft · Fricción ducto: sin dato OEM</em>
    </div>

    <div class="kpi" class:danger={hasPlatformOverload} class:warn={!hasPlatformOverload && ev.platformConflictFlag}>
      <span>Límite plataforma ({ev.band.label})</span>
      <strong>{ev.ratedLoadsLb.PLATFORM} <small>lb</small></strong>
      <em>
        {Math.round(ev.ratedLoadsLb.PLATFORM * LB_TO_KG)} kg · Actual: {state.platformLoadLb} lb
        {#if ev.platformConflictFlag} · Conflicto placa 250/500{/if}
      </em>
    </div>

    <div class="kpi" class:danger={hasMonitorOverlimit}>
      <span>Monitor / reacción lateral</span>
      <strong>
        {#if state.mode === "WATER_TOWER"}
          {u.q(ev.monitorFlowLimitGpm, 0)} <small>{u.flow} máx.</small>
        {:else}
          Seco
        {/if}
      </strong>
      <em>
        {#if state.mode === "WATER_TOWER"}
          Total {Math.round(ev.totalReactionLbf)} lbf ({Math.round(ev.totalReactionKgf)} kgf) · Lateral {Math.round(ev.lateralReactionLbf)} lbf
        {:else}
          Sin flujo en ducto · Capacidad de rescate
        {/if}
      </em>
    </div>
  </div>

  <!-- VIOLATION OR SAFE STATUS BANNER -->
  {#if ev.violations.length > 0}
    <div class="alert danger" role="status">
      {#each ev.violations as v, idx (v.kind + idx)}
        <p>⚠ {formatViolation(v)}</p>
      {/each}
    </div>
  {:else}
    <p class="alert ok" role="status">
      ✓ Dentro de los límites verificados de placa ({state.mode === "WATER_TOWER" ? "Torre de agua" : "Escalera seca"}, banda {ev.band.label}).
      {#if ev.platformConflictFlag}
        <span class="inline-note">Se aplica el límite conservador de placa (250 lb en −4° a 50° frente al rótulo general de 500 lb).</span>
      {/if}
    </p>
  {/if}

  <!-- 2D SIDE-ELEVATION ENVELOPE SVG -->
  <div class="diagram-card">
    <svg
      viewBox="0 0 760 330"
      class="envelope-svg"
      role="img"
      aria-label="Perfil lateral de envolvente de plataforma PLT-11 de −4° a 75° con altura, alcance y orientación del monitor"
    >
      <!-- Subtle elevation grid lines (every 20 ft up to 80 ft) -->
      {#each [20, 40, 60, 80] as ft (ft)}
        {@const gy = GROUND_Y - ft * PX_PER_FT}
        <line x1="56" y1={gy} x2="730" y2={gy} class="grid-line" />
        <text x="48" y={gy + 4} class="axis-lbl" text-anchor="end">{ft} ft</text>
      {/each}

      <!-- Reach vertical ticks (every 20 ft up to 80 ft) -->
      {#each [0, 20, 40, 60, 80] as rft (rft)}
        {@const gx = HEEL_X + rft * PX_PER_FT}
        <line x1={gx} y1="40" x2={gx} y2={GROUND_Y} class="grid-line" />
        <text x={gx} y={GROUND_Y + 18} class="axis-lbl" text-anchor="middle">{rft} ft</text>
      {/each}

      <!-- Ground line -->
      <line x1="28" y1={GROUND_Y} x2="736" y2={GROUND_Y} class="ground-line" />
      <text x="730" y={GROUND_Y + 32} class="axis-kicker" text-anchor="end">Alcance horizontal desde pivote (máx. 80,7 ft / 24,6 m)</text>

      <!-- Max envelope arc -->
      <path d={envelopePath} fill="none" class="env-arc" />

      <!-- 30 deg low-angle warning ray -->
      <line x1={HEEL_X} y1={HEEL_Y} x2={ray30End.x} y2={ray30End.y} class="ray-30" />
      <text x={ray30End.x + 8} y={ray30End.y + 4} class="ray-30-lbl">30° (bajo esta línea: monitor ≤ 0°)</text>

      <!-- Reference building silhouette on right for visual scale -->
      <rect x="442" y={GROUND_Y - 78 * PX_PER_FT} width="96" height={78 * PX_PER_FT} class="bldg-box" />
      {#each [1, 2, 3, 4, 5, 6, 7] as fl (fl)}
        {@const fy = GROUND_Y - fl * 10 * PX_PER_FT}
        <line x1="448" y1={fy} x2="532" y2={fy} class="bldg-floor" />
        <text x="530" y={fy - 3} class="bldg-lbl" text-anchor="end">P{fl}</text>
      {/each}

      <!-- Chassis silhouette (illustrative, heel pin verified at 9.6 ft) -->
      <rect x="46" y={GROUND_Y - 26} width="128" height="20" rx="4" class="truck-body" />
      <rect x="46" y={GROUND_Y - 40} width="34" height="16" rx="3" class="truck-cab" />
      <circle cx="72" cy={GROUND_Y - 5} r="7" class="truck-wheel" />
      <circle cx="136" cy={GROUND_Y - 5} r="7" class="truck-wheel" />
      <circle cx="154" cy={GROUND_Y - 5} r="7" class="truck-wheel" />
      <rect x={HEEL_X - 8} y={HEEL_Y} width="16" height={GROUND_Y - 26 - HEEL_Y} class="turntable" />
      <circle cx={HEEL_X} cy={HEEL_Y} r="4.5" fill="#f59e0b" />
      <text x="34" y={GROUND_Y - 50} class="svg-sub">PLT-11 · pivote 9,6 ft</text>

      <!-- Active boom truss -->
      <line
        x1={HEEL_X}
        y1={HEEL_Y}
        x2={tip.x}
        y2={tip.y}
        class="boom-bar"
        class:boom-bad={ev.violations.length > 0}
      />

      <!-- Platform bucket -->
      <rect
        x={tip.x - 4}
        y={tip.y - 16}
        width="26"
        height="16"
        rx="3"
        class="bucket"
        class:bucket-bad={hasPlatformOverload}
      />

      <!-- Monitor stream preview when in WATER_TOWER mode -->
      {#if state.mode === "WATER_TOWER" && state.monitorFlowGpm > 0}
        <line
          x1={jet.x1}
          y1={jet.y1}
          x2={jet.x2}
          y2={jet.y2}
          class="jet-line"
          class:jet-bad={hasMonitorOverlimit}
        />
        <circle cx={jet.x2} cy={jet.y2} r="3.5" fill={hasMonitorOverlimit ? "#ef4444" : "#38bdf8"} />
      {/if}

      <!-- Live tip callout anchored in clear upper-right bay (never overlaps boom or jet) -->
      <g transform="translate(544, 18)">
        <rect x="0" y="0" width="204" height="62" rx="7" class="callout-box" class:callout-bad={ev.violations.length > 0} />
        <text x="10" y="18" class="svg-kicker">
          {state.boomAngleDeg}° · EXT {Math.round(state.extensionFraction * 100)}% · {state.mode === "WATER_TOWER" ? "TORRE" : "SECA"}
        </text>
        <text x="10" y="38" class="svg-val">
          z = {u.l(ev.platformElevationM, 1)} {u.length} · PE {u.p(ev.hydrostaticElevationPsi, 1)} {u.pressure}
        </text>
        <text x="10" y="54" class="svg-sub">
          Alcance {u.l(ev.horizontalReachM, 1)} {u.length} · Carga {state.platformLoadLb} lb
        </text>
      </g>
    </svg>
  </div>

  <!-- CONTROLS GRID -->
  <div class="ctrl-grid">
    <div class="ctrl-card">
      <h3>Geometría de escalera (HT3S-85)</h3>
      <div class="btn-row" role="group" aria-label="Modo de operación">
        <button type="button" class:on={state.mode === "WATER_TOWER"} onclick={() => setMode("WATER_TOWER")}>
          Torre de agua (con flujo)
        </button>
        <button type="button" class:on={state.mode === "LADDER"} onclick={() => setMode("LADDER")}>
          Escalera seca (rescate)
        </button>
      </div>
      <label class="slider-field">
        <span>Ángulo de elevación · <b>{state.boomAngleDeg}°</b> ({ev.band.label})</span>
        <input type="range" min="-4" max="75" step="1" bind:value={state.boomAngleDeg} />
      </label>
      <label class="slider-field">
        <span>Extensión orientativa · <b>{Math.round(state.extensionFraction * 100)} %</b></span>
        <input type="range" min="0" max="1" step="0.05" bind:value={state.extensionFraction} />
      </label>
      <label class="slider-field">
        <span>Carga en plataforma · <b>{lbKg(state.platformLoadLb)}</b></span>
        <input type="range" min="0" max="800" step="25" bind:value={state.platformLoadLb} />
      </label>
    </div>

    <div class="ctrl-card">
      <h3>Monitor y reacción estructural</h3>
      {#if state.mode === "WATER_TOWER"}
        <label class="slider-field">
          <span>Caudal del monitor · <b>{u.q(state.monitorFlowGpm, 0)} {u.flow}</b> (límite {u.q(ev.monitorFlowLimitGpm, 0)})</span>
          <input type="range" min="250" max="2000" step="50" bind:value={state.monitorFlowGpm} />
        </label>
        <label class="slider-field">
          <span>Presión en boquilla (para reacción) · <b>{u.p(state.monitorNozzlePsi, 0)} {u.pressure}</b></span>
          <input type="range" min="50" max="125" step="5" bind:value={state.monitorNozzlePsi} />
        </label>
        <label class="slider-field">
          <span>Barrido lateral (azimut) · <b>{state.monitorAzimuthDeg}°</b> ({state.monitorAzimuthDeg <= 10 ? "Paralelo ≤ 2000 gpm" : "Lateral ≤ 1500 gpm"})</span>
          <input type="range" min="0" max="90" step="5" bind:value={state.monitorAzimuthDeg} />
        </label>
        <label class="slider-field">
          <span>Inclinación vertical monitor · <b>{state.monitorElevationDeg > 0 ? `+${state.monitorElevationDeg}°` : `${state.monitorElevationDeg}°`}</b></span>
          <input type="range" min="-45" max="45" step="5" bind:value={state.monitorElevationDeg} />
        </label>
      {:else}
        <p class="muted-note">
          Modo <strong>Escalera seca</strong> activo: sin agua en el ducto, la plataforma admite hasta <strong>750 lb (340 kg)</strong> en todo el rango −4° a +75°, y las secciones de escalera habilitan carga progresiva desde 21°.
        </p>
        <div class="mini-facts">
          <div><span>Peso bruto (GVWR)</span><strong>60 000 lb</strong></div>
          <div><span>Eje del. / tras.</span><strong>20k / 40k lb</strong></div>
          <div><span>Altura máx. plataforma</span><strong>86,4 ft (26,3 m)</strong></div>
          <div><span>Alcance máx. horizontal</span><strong>80,7 ft (24,6 m)</strong></div>
        </div>
      {/if}
    </div>
  </div>

  <!-- VERIFIED TABLES + EVIDENCE BOUNDARY -->
  <div class="tables-grid">
    <div class="table-card">
      <div class="card-head">
        <h3>Tabla de carga de placa ({state.mode === "WATER_TOWER" ? "Torre de agua" : "Escalera seca"})</h3>
        <span class="src-tag">Foto 1000086994 · HT3S-85</span>
      </div>
      <div class="tbl-wrap">
        <table>
          <thead>
            <tr>
              <th>Ángulo</th>
              <th>Base</th>
              <th>Media</th>
              <th>Vuelo</th>
              <th>Plataforma</th>
            </tr>
          </thead>
          <tbody>
            {#each chartRows as row (row.band.label)}
              <tr class:active-row={row.active}>
                <td>{row.band.label}</td>
                <td>{row.loads.BASE} lb</td>
                <td>{row.loads.MID} lb</td>
                <td>{row.loads.FLY} lb</td>
                <td class:conflict-cell={row.conflict}>
                  {row.loads.PLATFORM} lb{#if row.conflict}*{/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      {#if state.mode === "WATER_TOWER"}
        <p class="footnote">
          * Conflicto real en la placa fotográfica: el rótulo grande indica 500 lb en torre de agua, mientras las filas de −4° a 50° registran 250 lb. Se exige el valor conservador hasta verificar el manual OEM.
        </p>
      {/if}
    </div>

    <div class="table-card">
      <div class="card-head">
        <h3>Placa de bomba de la unidad (Single Stage)</h3>
        <span class="src-tag">Foto 1000086988</span>
      </div>
      <div class="tbl-wrap">
        <table>
          <thead>
            <tr>
              <th>Caudal</th>
              <th>Descarga</th>
              <th>RPM placa†</th>
            </tr>
          </thead>
          <tbody>
            {#each PLT11_PUMP_PLATE as pt (pt.dischargePsi)}
              <tr>
                <td>{u.q(pt.flowGpm, 0)} {u.flow}</td>
                <td>{u.p(pt.dischargePsi, 0)} {u.pressure}</td>
                <td>{pt.plateRpm} rpm</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="footnote">
        † Motor gobernado {PLT11_SPECS.governedEngineRpm} rpm · relación de bomba 1:{PLT11_SPECS.pumpGearRatio}. Base exacta de RPM en placa (motor vs. impulsor) pendiente de confirmación.
      </p>

      <div class="gap-box">
        <h4>Datos OEM pendientes (no fabricados)</h4>
        <ul>
          <li><strong>Estabilizadores y vuelco:</strong> número, luz lateral, geometría y momento de vuelco aún sin dato OEM.</li>
          <li><strong>Ducto aéreo (waterway):</strong> diámetro interno, recorrido y curva de fricción ΔP–Q no verificados (solo se calcula la PE exacta).</li>
          <li><strong>Tramos y monitor:</strong> longitudes individuales Base/Media/Vuelo, modelo OEM de bomba y boquilla de monitor sin ficha.</li>
        </ul>
      </div>
    </div>
  </div>
</div>

<style>
  .plt-lab { display: grid; gap: 12px; }

  .plt-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
  }
  .plt-ident { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
  .pill-tag {
    padding: 3px 8px;
    border-radius: 4px;
    background: rgba(245, 158, 11, 0.16);
    border: 1px solid rgba(245, 158, 11, 0.45);
    color: #fcd34d;
    font-size: 11px;
    font-weight: 750;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .pill-sub { font-size: 12px; color: var(--panel-muted); }

  .preset-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .preset-row button {
    min-height: 44px;
    padding: 0 10px;
    border-radius: 7px;
    border: 1px solid var(--panel-line);
    background: var(--panel-2);
    color: var(--panel-ink);
    font: inherit;
    font-size: 12px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .preset-row button:hover { border-color: var(--accent); color: #fff; }

  .kpi-strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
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
  .kpi strong { font-family: var(--font-mono); font-size: 20px; color: #fff; font-variant-numeric: tabular-nums; }
  .kpi strong.flow { color: #7dd3fc; }
  .kpi.warn strong { color: #fcd34d; }
  .kpi.danger strong { color: #fca5a5; }
  .kpi small { font-family: var(--font-ui); font-size: 12px; font-weight: 600; color: var(--panel-muted); }
  .kpi em { font-style: normal; font-size: 11.5px; color: var(--panel-muted); line-height: 1.3; }

  .alert {
    margin: 0;
    padding: 9px 12px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 650;
    line-height: 1.4;
    display: grid;
    gap: 4px;
  }
  .alert p { margin: 0; }
  .alert.danger { background: rgba(239, 68, 68, 0.18); border: 1px solid rgba(239, 68, 68, 0.55); color: #fca5a5; }
  .alert.ok { background: rgba(34, 197, 94, 0.14); border: 1px solid rgba(34, 197, 94, 0.4); color: #bbf7d0; }
  .inline-note { font-weight: 500; color: #fde68a; }

  .diagram-card {
    padding: 10px;
    border-radius: 10px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
    overflow-x: auto;
  }
  .envelope-svg {
    display: block;
    width: 100%;
    height: auto;
    max-height: 330px;
  }
  .grid-line { stroke: rgba(148, 163, 184, 0.14); stroke-width: 1; }
  .ground-line { stroke: #64748b; stroke-width: 2; }
  .axis-lbl { fill: #94a3b8; font-size: 10.5px; font-family: var(--font-mono); }
  .axis-kicker { fill: #94a3b8; font-size: 10.5px; font-family: var(--font-ui); }
  .env-arc { stroke: rgba(56, 189, 248, 0.42); stroke-width: 2; stroke-dasharray: 6 4; }
  .ray-30 { stroke: rgba(245, 158, 11, 0.65); stroke-width: 1.5; stroke-dasharray: 5 4; }
  .ray-30-lbl { fill: #fcd34d; font-size: 10.5px; font-weight: 650; font-family: var(--font-ui); }
  .bldg-box { fill: rgba(30, 41, 59, 0.45); stroke: rgba(100, 116, 139, 0.45); stroke-width: 1.2; }
  .bldg-floor { stroke: rgba(100, 116, 139, 0.25); stroke-width: 1; }
  .bldg-lbl { fill: #64748b; font-size: 9.5px; font-family: var(--font-mono); }
  .truck-body { fill: #991b1b; stroke: #ef4444; stroke-width: 1.4; }
  .truck-cab { fill: #b91c1c; stroke: #fca5a5; stroke-width: 1.2; }
  .truck-wheel { fill: #0f172a; stroke: #94a3b8; stroke-width: 2; }
  .turntable { fill: #334155; stroke: #64748b; stroke-width: 1.2; }
  .boom-bar { stroke: #e2e8f0; stroke-width: 6.5; stroke-linecap: round; }
  .boom-bar.boom-bad { stroke: #f87171; }
  .bucket { fill: #1e293b; stroke: #38bdf8; stroke-width: 2; }
  .bucket.bucket-bad { stroke: #ef4444; fill: #450a0a; }
  .jet-line { stroke: #38bdf8; stroke-width: 4; stroke-linecap: round; stroke-dasharray: 8 4; }
  .jet-line.jet-bad { stroke: #ef4444; }
  .callout-box { fill: #0f172a; stroke: #38bdf8; stroke-width: 1.5; }
  .callout-box.callout-bad { stroke: #ef4444; }
  .svg-kicker { fill: #94a3b8; font-size: 9.5px; font-weight: 700; font-family: var(--font-ui); letter-spacing: 0.05em; }
  .svg-val { fill: #f8fafc; font-size: 12.5px; font-weight: 750; font-family: var(--font-mono); }
  .svg-sub { fill: #94a3b8; font-size: 10.5px; font-family: var(--font-mono); }

  .ctrl-grid, .tables-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
    gap: 10px;
  }
  .ctrl-card, .table-card {
    display: grid;
    align-content: start;
    gap: 10px;
    padding: 12px;
    border-radius: 10px;
    background: var(--panel-2);
    border: 1px solid var(--panel-line);
  }
  .ctrl-card h3, .table-card h3 { margin: 0; font-size: 13.5px; color: #fff; }
  .card-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
  .src-tag { font-size: 11px; font-family: var(--font-mono); color: var(--panel-muted); }

  .slider-field { display: grid; gap: 4px; font-size: 12.5px; color: var(--panel-muted); }
  .slider-field b { color: #fff; font-family: var(--font-mono); }
  .slider-field input[type="range"] { width: 100%; min-height: 36px; accent-color: #38bdf8; margin: 0; }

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

  .muted-note { margin: 0; font-size: 12.5px; color: var(--panel-muted); line-height: 1.45; }
  .muted-note strong { color: #fff; }
  .mini-facts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }
  .mini-facts div {
    padding: 8px;
    border-radius: 7px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
    display: grid;
    gap: 2px;
  }
  .mini-facts span { font-size: 10.5px; color: var(--panel-muted); }
  .mini-facts strong { font-size: 13px; font-family: var(--font-mono); color: #fff; }

  .tbl-wrap { overflow-x: auto; }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  th, td {
    padding: 6px 8px;
    text-align: right;
    border-bottom: 1px solid var(--panel-line);
    white-space: nowrap;
  }
  th:first-child, td:first-child { text-align: left; }
  th { color: var(--panel-muted); font-family: var(--font-ui); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
  tr.active-row td { background: rgba(56, 189, 248, 0.16); color: #fff; font-weight: 700; }
  td.conflict-cell { color: #fcd34d; }

  .footnote { margin: 0; font-size: 11.5px; color: var(--panel-muted); line-height: 1.4; }

  .gap-box {
    padding: 10px 12px;
    border-radius: 8px;
    background: var(--panel-well);
    border: 1px dashed rgba(245, 158, 11, 0.45);
    display: grid;
    gap: 6px;
  }
  .gap-box h4 { margin: 0; font-size: 12px; color: #fcd34d; text-transform: uppercase; letter-spacing: 0.04em; }
  .gap-box ul { margin: 0; padding-left: 16px; display: grid; gap: 4px; font-size: 12px; color: var(--panel-muted); line-height: 1.4; }
  .gap-box strong { color: #e2e8f0; }

  @media (max-width: 480px) {
    table { font-size: 11px; }
    th, td { padding: 5px 4px; }
    th { font-size: 9.5px; letter-spacing: 0.02em; }
  }
</style>

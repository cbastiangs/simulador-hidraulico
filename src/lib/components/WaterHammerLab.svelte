<script module lang="ts">
  export type WaterHammerSeed = {
    label: string;
    hoseSizeId: string | null;
    diameterIn: number;
    frictionCoefficient: number;
    lengthM: number;
    pumpPsi: number;
    nozzleRatedFlowGpm: number;
    nozzleRatedPsi: number;
    uniformNote?: string;
  };
</script>

<script lang="ts">
  import { onDestroy } from "svelte";
  import { u } from "$lib/display-units.svelte.ts";
  import { HOSE_SIZES } from "$hydraulics/references.ts";
  import { simulateWaterHammer } from "$hydraulics/transient.ts";

  // 1D Water-Hammer Transient Teaching Lab (Act II.3, MODEL.md §9 transient.moc).
  let { seed = null }: { seed?: WaterHammerSeed | null } = $props();

  let hoseSizeId = $state("1-3/4");
  let lengthM = $state(60);
  let pumpPsi = $state(150);
  let waveSpeedMs = $state(300);
  let closureSec = $state(0.2);
  let overrideLine = $state(false);

  $effect(() => {
    if (!seed) return;
    overrideLine = false;
    frameIndex = null;
    if (seed.hoseSizeId && HOSE_SIZES.some((h) => h.id === seed.hoseSizeId)) {
      hoseSizeId = seed.hoseSizeId;
    }
    lengthM = Math.max(15, Math.min(300, Math.round(seed.lengthM)));
    pumpPsi = Math.max(30, Math.min(350, Math.round(seed.pumpPsi)));
  });

  const hoseSpec = $derived(HOSE_SIZES.find((h) => h.id === hoseSizeId) ?? HOSE_SIZES[1]);
  const defaultNozzleRating = $derived(
    hoseSizeId === "1-1/2"
      ? { flow: 95, psi: 100 }
      : hoseSizeId === "1-3/4"
        ? { flow: 150, psi: 100 }
        : hoseSizeId === "2-1/2"
          ? { flow: 250, psi: 100 }
          : { flow: 500, psi: 80 },
  );

  const usingSeed = $derived(!!seed && !overrideLine);
  const activeLengthM = $derived(usingSeed ? Math.max(15, seed!.lengthM) : lengthM);
  const activeDiameterIn = $derived(usingSeed ? seed!.diameterIn : hoseSpec.nominalDiameterIn);
  const activeFrictionC = $derived(usingSeed ? seed!.frictionCoefficient : hoseSpec.frictionCoefficient);
  const activePumpPsi = $derived(usingSeed ? Math.max(20, seed!.pumpPsi) : pumpPsi);
  const activeNozzleFlowGpm = $derived(usingSeed ? Math.max(10, seed!.nozzleRatedFlowGpm) : defaultNozzleRating.flow);
  const activeNozzlePsi = $derived(usingSeed ? Math.max(10, seed!.nozzleRatedPsi) : defaultNozzleRating.psi);

  const sim = $derived(
    simulateWaterHammer({
      lengthM: activeLengthM,
      diameterIn: activeDiameterIn,
      frictionCoefficient: activeFrictionC,
      pumpPsi: activePumpPsi,
      nozzleRatedFlowGpm: activeNozzleFlowGpm,
      nozzleRatedPsi: activeNozzlePsi,
      waveSpeedMs,
      closureSec,
      startCloseSec: 0.2,
      durationSec: Math.max(3.5, closureSec + 1.8),
      segments: 24,
    }),
  );

  // Reference controlled-closure trace (3.0 s) shown as a dashed comparison curve when shutting fast.
  const slowRef = $derived(
    closureSec < 1.5
      ? simulateWaterHammer({
          lengthM: activeLengthM,
          diameterIn: activeDiameterIn,
          frictionCoefficient: activeFrictionC,
          pumpPsi: activePumpPsi,
          nozzleRatedFlowGpm: activeNozzleFlowGpm,
          nozzleRatedPsi: activeNozzlePsi,
          waveSpeedMs,
          closureSec: 3.0,
          startCloseSec: 0.2,
          durationSec: Math.max(3.5, closureSec + 1.8),
          segments: 24,
        })
      : null,
  );

  // Default to the peak-surge sample so the water-hammer spike is immediately visible.
  const peakIndex = $derived.by(() => {
    let best = 0;
    let bestPsi = -Infinity;
    sim.samples.forEach((s, i) => {
      if (s.nozzlePsi > bestPsi) {
        bestPsi = s.nozzlePsi;
        best = i;
      }
    });
    return best;
  });

  let frameIndex = $state<number | null>(null);
  let playing = $state(false);
  let timer: ReturnType<typeof setInterval> | undefined;

  const activeIdx = $derived(
    frameIndex === null ? peakIndex : Math.max(0, Math.min(sim.samples.length - 1, frameIndex)),
  );
  const sample = $derived(sim.samples[activeIdx] ?? sim.samples[0]);
  const rapidClosure = $derived(closureSec <= sim.criticalTimeSec * 1.15);
  const dangerPeak = $derived(sim.peakNozzlePsi >= 300);
  const warnPeak = $derived(!dangerPeak && sim.peakNozzlePsi >= 240);

  function stopPlay() {
    playing = false;
    if (timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  }

  function startPlay(fromStart = false) {
    stopPlay();
    const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      frameIndex = peakIndex;
      return;
    }
    frameIndex = fromStart ? 0 : activeIdx >= sim.samples.length - 1 ? 0 : activeIdx;
    playing = true;
    timer = setInterval(() => {
      const next = (frameIndex ?? 0) + 1;
      if (next >= sim.samples.length) {
        frameIndex = sim.samples.length - 1;
        stopPlay();
      } else {
        frameIndex = next;
      }
    }, 35);
  }

  function togglePlay() {
    if (playing) stopPlay();
    else startPlay(false);
  }

  function applyPreset(sec: number) {
    closureSec = sec;
    frameIndex = null;
    startPlay(true);
  }

  onDestroy(stopPlay);

  // SVG chart geometry
  const W = 380;
  const H = 190;
  const PAD = { left: 42, right: 14, top: 14, bottom: 26 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const yMax = $derived(
    Math.max(
      320,
      Math.ceil(Math.max(sim.peakNozzlePsi, sim.initialNozzlePsi + sim.joukowskySurgePsi) / 50) * 50,
    ),
  );
  const yMin = $derived(sim.minNozzlePsi < 0 ? -20 : 0);
  const yOf = (psi: number) => PAD.top + plotH * (1 - (Math.max(yMin, Math.min(yMax, psi)) - yMin) / (yMax - yMin));
  const xDist = (i: number, n: number) => PAD.left + (i / Math.max(1, n)) * plotW;
  const maxT = $derived(sim.samples.at(-1)?.tSec ?? 3.5);
  const xTime = (t: number) => PAD.left + (t / Math.max(0.1, maxT)) * plotW;

  const waveLine = $derived(
    sample
      ? sample.profilePsi.map((p, i) => `${xDist(i, sample.profilePsi.length - 1).toFixed(1)},${yOf(p).toFixed(1)}`).join(" ")
      : "",
  );
  const waveArea = $derived(
    sample
      ? `${xDist(0, 1).toFixed(1)},${yOf(0).toFixed(1)} ${waveLine} ${xDist(1, 1).toFixed(1)},${yOf(0).toFixed(1)}`
      : "",
  );
  const timeLine = $derived(
    sim.samples.map((s) => `${xTime(s.tSec).toFixed(1)},${yOf(s.nozzlePsi).toFixed(1)}`).join(" "),
  );
  const slowTimeLine = $derived(
    slowRef
      ? slowRef.samples
          .filter((s) => s.tSec <= maxT + 1e-6)
          .map((s) => `${xTime(s.tSec).toFixed(1)},${yOf(s.nozzlePsi).toFixed(1)}`)
          .join(" ")
      : "",
  );
</script>

<div class="wh-lab">
  {#if seed}
    <div class="seed-banner" class:overridden={overrideLine}>
      <div class="seed-main">
        <span class="seed-kicker">{overrideLine ? "Línea de prueba ajustada aparte" : "Probando cierre de pitón sobre tu tendida"}</span>
        <strong>{seed.label}</strong>
        <span class="seed-spec">
          {activeDiameterIn.toString().replace(".5", "½").replace(".75", "¾")}″ · {u.l(activeLengthM, 0)} {u.length} · C={activeFrictionC} · Bomba {u.p(activePumpPsi, 0)} {u.pressure} · Pitón {u.q(activeNozzleFlowGpm, 0)} {u.flow} @ {u.p(activeNozzlePsi, 0)} {u.pressure}
        </span>
        {#if seed.uniformNote && !overrideLine}
          <span class="seed-note">{seed.uniformNote}</span>
        {/if}
      </div>
      {#if overrideLine}
        <button
          type="button"
          class="seed-reset"
          onclick={() => {
            stopPlay();
            overrideLine = false;
            frameIndex = null;
          }}
        >
          Volver a mi tendida
        </button>
      {/if}
    </div>
  {/if}

  <div class="wh-bar">
    <div class="wh-presets">
      <button type="button" class="preset-btn slam" class:on={closureSec <= 0.3} onclick={() => applyPreset(0.2)}>
        ⚡ Cierre brusco (0,2 s)
      </button>
      <button type="button" class="preset-btn safe" class:on={closureSec >= 2.5} onclick={() => applyPreset(3.0)}>
        ✓ Cierre controlado (3,0 s)
      </button>
    </div>
    <div class="wh-transport">
      <button type="button" class="play-btn" class:running={playing} onclick={togglePlay}>
        {playing ? "⏸ Pausar" : "▶ Reproducir onda"}
      </button>
      <span class="time-pill">t = {sample?.tSec.toFixed(2) ?? "0.00"} s</span>
      <span class="valve-pill">Manija: {Math.round((sample?.valveOpening ?? 0) * 100)} %</span>
    </div>
  </div>

  <!-- KPI Strip -->
  <div class="kpi-strip">
    <div class="kpi" class:danger={dangerPeak} class:warn={warnPeak}>
      <span>Pico en pitón</span>
      <strong>{u.p(sim.peakNozzlePsi, 0)} <small>{u.pressure}</small></strong>
    </div>
    <div class="kpi">
      <span>Sobrepresión (ΔP)</span>
      <strong class="flow">+{u.p(sim.peakSurgePsi, 0)} <small>{u.pressure}</small></strong>
    </div>
    <div class="kpi">
      <span>Tiempo crítico 2L/a</span>
      <strong>{sim.criticalTimeSec.toFixed(2)} <small>s</small></strong>
    </div>
    <div class="kpi">
      <span>Velocidad inicial v₀</span>
      <strong>{sim.initialVelocityMs.toFixed(1)} <small>m/s · {u.q(sim.initialFlowGpm, 0)} {u.flow}</small></strong>
    </div>
  </div>

  {#if dangerPeak}
    <p class="alert danger" role="status">
      ⚠ Pico de {u.p(sim.peakNozzlePsi, 0)} {u.pressure} (supera 300 psi): el cierre en {closureSec.toFixed(2)} s es {rapidClosure ? `${closureSec < sim.criticalTimeSec ? "más rápido que" : "tan rápido como"} el tiempo crítico 2L/a (${sim.criticalTimeSec.toFixed(2)} s)` : "muy rápido para esta velocidad de onda"}. Cierra la manija en ≥ 3 s para amortiguar el golpe de ariete.
    </p>
  {:else if warnPeak}
    <p class="alert warn" role="status">
      ⚠ Sobrepresión moderada (+{u.p(sim.peakSurgePsi, 0)} {u.pressure}, pico {u.p(sim.peakNozzlePsi, 0)} {u.pressure}). Prolongar el cierre reduce aún más el rebote de onda.
    </p>
  {:else}
    <p class="alert ok" role="status">
      ✓ Cierre controlado ({closureSec.toFixed(1)} s &gt; 2L/a = {sim.criticalTimeSec.toFixed(2)} s): la onda reflejada alivia la presión antes de completar el cierre (pico {u.p(sim.peakNozzlePsi, 0)} {u.pressure}).
    </p>
  {/if}

  {#if sim.cavitationDetected}
    <p class="cavitation-note" role="note">
      Cavitación detectada: el modelo 1D limita la presión al cabezal de vapor (−10 m) y no simula los picos de represurización al colapsar la cavidad de vapor.
    </p>
  {/if}

  <!-- Synchronized Dual Oscilloscopes -->
  <div class="charts">
    <figure class="chart-card">
      <figcaption>
        <strong>Onda de presión a lo largo de la manguera · P(x, t)</strong>
        <span>t = {sample?.tSec.toFixed(2)} s · Pitón: {u.p(sample?.nozzlePsi, 0)} {u.pressure}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} class="scope" role="img" aria-label="Perfil espacial de presión a lo largo de la manguera">
        <!-- Reference lines -->
        <line x1={PAD.left} y1={yOf(activePumpPsi)} x2={W - PAD.right} y2={yOf(activePumpPsi)} class="ref-pump" />
        <text x={PAD.left + 4} y={yOf(activePumpPsi) - 3} class="ref-lbl">Bomba {u.p(activePumpPsi, 0)}</text>

        {#if 300 <= yMax}
          <line x1={PAD.left} y1={yOf(300)} x2={W - PAD.right} y2={yOf(300)} class="ref-danger" />
          <text x={W - PAD.right - 2} y={yOf(300) - 3} class="ref-lbl danger" text-anchor="end">300 psi</text>
        {/if}

        <!-- Baseline 0 -->
        <line x1={PAD.left} y1={yOf(0)} x2={W - PAD.right} y2={yOf(0)} class="axis" />
        <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={H - PAD.bottom} class="axis" />

        <!-- Live spatial pressure wave -->
        <polygon points={waveArea} class="wave-fill" class:hot={sample && sample.nozzlePsi >= 260} />
        <polyline points={waveLine} class="wave-stroke" class:hot={sample && sample.nozzlePsi >= 260} />

        <!-- Y labels -->
        <text x={PAD.left - 5} y={PAD.top + 8} class="tick" text-anchor="end">{u.p(yMax, 0)}</text>
        <text x={PAD.left - 5} y={yOf(0) + 4} class="tick" text-anchor="end">0</text>
        <!-- X labels -->
        <text x={PAD.left} y={H - 7} class="tick">Bomba (0 m)</text>
        <text x={W - PAD.right} y={H - 7} class="tick" text-anchor="end">Pitón ({u.l(activeLengthM, 0)} {u.length})</text>
      </svg>
    </figure>

    <figure class="chart-card">
      <figcaption>
        <strong>Presión en el pitón en el tiempo · P<sub>pitón</sub>(t)</strong>
        <span>Joukowsky teórico: +{u.p(sim.joukowskySurgePsi, 0)} {u.pressure}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} class="scope" role="img" aria-label="Evolución temporal de presión en el pitón">
        {#if 300 <= yMax}
          <line x1={PAD.left} y1={yOf(300)} x2={W - PAD.right} y2={yOf(300)} class="ref-danger" />
          <text x={W - PAD.right - 2} y={yOf(300) - 3} class="ref-lbl danger" text-anchor="end">300 psi</text>
        {/if}
        <line x1={PAD.left} y1={yOf(0)} x2={W - PAD.right} y2={yOf(0)} class="axis" />
        <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={H - PAD.bottom} class="axis" />

        {#if slowTimeLine}
          <polyline points={slowTimeLine} class="slow-ref" />
        {/if}
        <polyline points={timeLine} class="time-stroke" class:hot={dangerPeak} />

        {#if sample}
          <line x1={xTime(sample.tSec)} y1={PAD.top} x2={xTime(sample.tSec)} y2={H - PAD.bottom} class="playhead" />
          <circle cx={xTime(sample.tSec)} cy={yOf(sample.nozzlePsi)} r="4.5" class="head-dot" />
        {/if}

        <text x={PAD.left - 5} y={PAD.top + 8} class="tick" text-anchor="end">{u.p(yMax, 0)}</text>
        <text x={PAD.left - 5} y={yOf(0) + 4} class="tick" text-anchor="end">0</text>
        <text x={PAD.left} y={H - 7} class="tick">0 s</text>
        {#if slowTimeLine}
          <text x={PAD.left + plotW / 2} y={H - 7} class="tick ref-green" text-anchor="middle">— — ref. 3,0 s</text>
        {/if}
        <text x={W - PAD.right} y={H - 7} class="tick" text-anchor="end">{maxT.toFixed(1)} s</text>
      </svg>
    </figure>
  </div>

  <!-- Time Scrubber -->
  <label class="scrub-row">
    <span>Deslizar instante de la onda ({sample?.tSec.toFixed(2)} s / {maxT.toFixed(1)} s)</span>
    <input
      type="range"
      min="0"
      max={Math.max(0, sim.samples.length - 1)}
      step="1"
      value={activeIdx}
      oninput={(e) => {
        stopPlay();
        frameIndex = e.currentTarget.valueAsNumber;
      }}
    />
  </label>

  <!-- Controls -->
  <div class="ctrl-grid">
    <div class="ctrl-card">
      <h3>Cierre de la manija</h3>
      <label class="slider-field">
        <span>Tiempo de cierre · <b>{closureSec.toFixed(2)} s</b></span>
        <input
          type="range"
          min="0.05"
          max="4.0"
          step="0.05"
          value={closureSec}
          oninput={(e) => {
            stopPlay();
            closureSec = e.currentTarget.valueAsNumber;
            frameIndex = null;
          }}
        />
      </label>
      <p class="note">
        Relación cierre / (2L/a) = <strong>{(closureSec / sim.criticalTimeSec).toFixed(2)}×</strong>.
        Por debajo de 1,0× la onda alcanza casi el techo de Joukowsky (ΔP = ρ·a·v₀).
      </p>
    </div>

    {#if !seed}
      <div class="ctrl-card">
        <h3>Línea y bomba</h3>
        <div class="btn-row">
          {#each ["1-1/2", "1-3/4", "2-1/2", "4"] as id (id)}
            <button
              type="button"
              class:on={hoseSizeId === id}
              onclick={() => { stopPlay(); hoseSizeId = id; frameIndex = null; }}
            >
              {id.replace("-1/2", "½").replace("-3/4", "¾")}″
            </button>
          {/each}
        </div>
        <label class="slider-field">
          <span>Largo · <b>{u.l(lengthM, 0)} {u.length}</b></span>
          <input type="range" min="30" max="180" step="15" value={lengthM} oninput={(e) => { stopPlay(); lengthM = e.currentTarget.valueAsNumber; frameIndex = null; }} />
        </label>
        <label class="slider-field">
          <span>Presión de bomba · <b>{u.p(pumpPsi, 0)} {u.pressure}</b></span>
          <input type="range" min="80" max="200" step="10" value={pumpPsi} oninput={(e) => { stopPlay(); pumpPsi = e.currentTarget.valueAsNumber; frameIndex = null; }} />
        </label>
      </div>
    {/if}

    <div class="ctrl-card">
      <h3>Elasticidad y velocidad de onda (a)</h3>
      <div class="btn-row">
        <button type="button" class:on={waveSpeedMs === 300} onclick={() => { stopPlay(); waveSpeedMs = 300; frameIndex = null; }}>Manguera (300)</button>
        <button type="button" class:on={waveSpeedMs === 450} onclick={() => { stopPlay(); waveSpeedMs = 450; frameIndex = null; }}>Rígida (450)</button>
        <button type="button" class:on={waveSpeedMs === 1100} onclick={() => { stopPlay(); waveSpeedMs = 1100; frameIndex = null; }}>Acero (1100)</button>
      </div>
      <label class="slider-field">
        <span>Velocidad de onda a · <b>{waveSpeedMs} m/s</b></span>
        <input type="range" min="200" max="1200" step="50" value={waveSpeedMs} oninput={(e) => { stopPlay(); waveSpeedMs = e.currentTarget.valueAsNumber; frameIndex = null; }} />
      </label>
      <p class="note">
        Parámetro didáctico (Método de Características 1D): una manguera elástica amortigua la onda frente a una tubería rígida de acero.
      </p>
    </div>
  </div>

  {#if seed}
    <details class="override-details">
      <summary>Ajustar línea de prueba aparte (sin modificar tu tendida)</summary>
      <div class="override-body">
        <div class="btn-row">
          {#each ["1-1/2", "1-3/4", "2-1/2", "4"] as id (id)}
            <button
              type="button"
              class:on={overrideLine && hoseSizeId === id}
              onclick={() => { stopPlay(); overrideLine = true; hoseSizeId = id; frameIndex = null; }}
            >
              {id.replace("-1/2", "½").replace("-3/4", "¾")}″
            </button>
          {/each}
        </div>
        <div class="override-sliders">
          <label class="slider-field">
            <span>Largo · <b>{u.l(lengthM, 0)} {u.length}</b></span>
            <input type="range" min="15" max="240" step="15" value={lengthM} oninput={(e) => { stopPlay(); overrideLine = true; lengthM = e.currentTarget.valueAsNumber; frameIndex = null; }} />
          </label>
          <label class="slider-field">
            <span>Presión de bomba · <b>{u.p(pumpPsi, 0)} {u.pressure}</b></span>
            <input type="range" min="60" max="250" step="10" value={pumpPsi} oninput={(e) => { stopPlay(); overrideLine = true; pumpPsi = e.currentTarget.valueAsNumber; frameIndex = null; }} />
          </label>
        </div>
      </div>
    </details>
  {/if}
</div>

<style>
  .wh-lab { display: grid; gap: 12px; }
  .seed-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    padding: 10px 12px;
    border-radius: 9px;
    background: rgba(56, 189, 248, 0.1);
    border: 1px solid rgba(56, 189, 248, 0.35);
  }
  .seed-banner.overridden {
    background: rgba(245, 158, 11, 0.1);
    border-color: rgba(245, 158, 11, 0.4);
  }
  .seed-main { display: grid; gap: 2px; min-width: 0; }
  .seed-kicker {
    font-size: 10.5px;
    font-weight: 750;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #7dd3fc;
  }
  .seed-banner.overridden .seed-kicker { color: #fcd34d; }
  .seed-main strong { font-size: 14px; color: #fff; }
  .seed-spec { font-family: var(--font-mono); font-size: 12px; color: var(--panel-ink); }
  .seed-note { font-size: 11.5px; color: var(--panel-muted); line-height: 1.35; }
  .seed-reset {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 7px;
    border: 1px solid var(--accent);
    background: rgba(59, 130, 246, 0.22);
    color: #fff;
    font: inherit;
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .override-details {
    border-radius: 9px;
    border: 1px solid var(--panel-line);
    background: var(--panel-well);
    padding: 8px 12px;
  }
  .override-details summary {
    min-height: 36px;
    display: flex;
    align-items: center;
    cursor: pointer;
    font-size: 12.5px;
    font-weight: 650;
    color: var(--panel-muted);
  }
  .override-details[open] summary { color: #fff; margin-bottom: 10px; }
  .override-body { display: grid; gap: 10px; }
  .override-sliders {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
    gap: 10px;
  }
  .wh-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .wh-presets, .wh-transport { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .preset-btn, .play-btn {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 7px;
    border: 1px solid var(--panel-line);
    background: var(--panel-2);
    color: var(--panel-ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;
  }
  .preset-btn.slam.on { border-color: #ef4444; background: rgba(239, 68, 68, 0.2); color: #fca5a5; }
  .preset-btn.safe.on { border-color: #22c55e; background: rgba(34, 197, 94, 0.2); color: #bbf7d0; }
  .play-btn { border-color: var(--accent); background: rgba(59, 130, 246, 0.18); color: #bae6fd; }
  .play-btn.running { background: var(--accent); color: #fff; }
  .time-pill, .valve-pill {
    padding: 6px 9px;
    border-radius: 6px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
    font-family: var(--font-mono);
    font-size: 12.5px;
    font-weight: 700;
    color: var(--panel-ink);
  }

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
  .kpi strong { font-family: var(--font-mono); font-size: 20px; color: #fff; font-variant-numeric: tabular-nums; }
  .kpi strong.flow { color: #7dd3fc; }
  .kpi.warn strong { color: #fcd34d; }
  .kpi.danger strong { color: #fca5a5; }
  .kpi small { font-family: var(--font-ui); font-size: 11.5px; font-weight: 600; color: var(--panel-muted); }

  .alert { margin: 0; padding: 9px 12px; border-radius: 8px; font-size: 13px; font-weight: 650; line-height: 1.4; }
  .alert.warn { background: rgba(245, 158, 11, 0.15); border: 1px solid rgba(245, 158, 11, 0.45); color: #fcd34d; }
  .alert.danger { background: rgba(239, 68, 68, 0.18); border: 1px solid rgba(239, 68, 68, 0.55); color: #fca5a5; }
  .alert.ok { background: rgba(34, 197, 94, 0.14); border: 1px solid rgba(34, 197, 94, 0.4); color: #bbf7d0; }
  .cavitation-note {
    margin: 0;
    padding: 8px 11px;
    border-radius: 8px;
    border: 1px dashed rgba(148, 163, 184, 0.55);
    background: rgba(148, 163, 184, 0.1);
    color: var(--panel-muted);
    font-size: 12.5px;
    line-height: 1.4;
  }

  .charts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 330px), 1fr));
    gap: 10px;
  }
  .chart-card {
    margin: 0;
    padding: 10px;
    border-radius: 10px;
    background: var(--panel-well);
    border: 1px solid var(--panel-line);
    display: grid;
    gap: 6px;
  }
  .chart-card figcaption {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 4px 10px;
    font-size: 12px;
    color: var(--panel-muted);
  }
  .chart-card figcaption strong { color: #fff; }
  .scope { display: block; width: 100%; height: auto; }
  .axis { stroke: #475569; stroke-width: 1; }
  .ref-pump { stroke: #64748b; stroke-width: 1; stroke-dasharray: 4 4; }
  .ref-danger { stroke: rgba(239, 68, 68, 0.65); stroke-width: 1.2; stroke-dasharray: 4 3; }
  .ref-lbl { fill: #94a3b8; font-size: 9.5px; font-family: var(--font-mono); }
  .ref-lbl.danger { fill: #fca5a5; }
  .tick { fill: #94a3b8; font-size: 9.5px; font-family: var(--font-mono); }
  .tick.ref-green { fill: #86efac; }
  .wave-fill { fill: rgba(56, 189, 248, 0.18); }
  .wave-fill.hot { fill: rgba(239, 68, 68, 0.22); }
  .wave-stroke { fill: none; stroke: #38bdf8; stroke-width: 2.5; stroke-linejoin: round; }
  .wave-stroke.hot { stroke: #f87171; }
  .time-stroke { fill: none; stroke: #38bdf8; stroke-width: 2.2; stroke-linejoin: round; }
  .time-stroke.hot { stroke: #f87171; }
  .slow-ref { fill: none; stroke: #4ade80; stroke-width: 1.5; stroke-dasharray: 4 3; opacity: 0.85; }
  .playhead { stroke: #fbbf24; stroke-width: 1.5; stroke-dasharray: 3 2; }
  .head-dot { fill: #fbbf24; stroke: #0f172a; stroke-width: 1.5; }

  .scrub-row {
    display: grid;
    gap: 4px;
    font-size: 12px;
    color: var(--panel-muted);
    font-family: var(--font-mono);
  }
  .scrub-row input[type="range"] { width: 100%; min-height: 36px; accent-color: #fbbf24; margin: 0; }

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
  .slider-field { display: grid; gap: 5px; font-size: 12.5px; color: var(--panel-muted); }
  .slider-field b { color: #fff; font-family: var(--font-mono); }
  .slider-field input[type="range"] { width: 100%; min-height: 36px; accent-color: #38bdf8; margin: 0; }
  .btn-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .btn-row button {
    flex: 1 1 auto;
    min-height: 44px;
    padding: 0 8px;
    border-radius: 7px;
    border: 1px solid var(--panel-line);
    background: var(--panel-well);
    color: var(--panel-muted);
    font: inherit;
    font-size: 12px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .btn-row button.on { border-color: var(--accent); background: rgba(59, 130, 246, 0.24); color: #fff; }
  .note { margin: 0; font-size: 12px; color: var(--panel-muted); line-height: 1.4; }
  .note strong { color: #fff; font-family: var(--font-mono); }
</style>

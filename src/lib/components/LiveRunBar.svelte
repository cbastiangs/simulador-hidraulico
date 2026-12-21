<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import type { DrillDefinition, DrillEvaluation } from "../../model/drills.ts";
  import type { LiveTimeline, QuickEvent } from "../../model/timeline.ts";

  // Compact live fireground mission, fault-diagnosis checklist, crew-event
  // injector, and read-only Black-Box timeline scrubber (Act I.4).
  let {
    drill = null,
    evaluation = null,
    timeline,
    quickEvents = [],
    onToggleLive,
    onStopLive,
    onScrub,
    onQuickEvent,
    onRestartDrill,
    onExitDrill,
  }: {
    drill?: DrillDefinition | null;
    evaluation?: DrillEvaluation | null;
    timeline: LiveTimeline;
    quickEvents?: QuickEvent[];
    onToggleLive: () => void;
    onStopLive: () => void;
    onScrub: (index: number | null) => void;
    onQuickEvent: (ev: QuickEvent) => void;
    onRestartDrill: () => void;
    onExitDrill: () => void;
  } = $props();

  let showHint = $state(false);
  let showBlackBox = $state(true);
  $effect(() => {
    // Reset hint disclosure whenever switching drills; keep static fault drills
    // compact above the canvas until the user opens Caja negra or starts live play.
    const kind = drill?.kind;
    void drill?.id;
    showHint = false;
    showBlackBox = kind !== "fault";
  });
  const blackBoxOpen = $derived(showBlackBox || timeline.running || timeline.scrubIndex !== null);

  const frameCount = $derived(timeline.frames.length);
  const scrubbing = $derived(timeline.scrubIndex !== null);
  const currentIndex = $derived(
    timeline.scrubIndex !== null ? timeline.scrubIndex : Math.max(0, frameCount - 1),
  );
  const activeFrame = $derived(timeline.frames[currentIndex] ?? null);
  const nextScheduled = $derived.by(() => {
    const fired = new Set(timeline.firedIds);
    return timeline.scripted.find((e) => !fired.has(e.id)) ?? null;
  });

  function formatSec(sec: number): string {
    const whole = Math.floor(sec);
    const m = Math.floor(whole / 60);
    const s = whole % 60;
    const tenths = Math.floor((sec - whole) * 10 + 1e-6);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${tenths}`;
  }
</script>

<section class="live-bar" class:scrubbing class:solved={!!evaluation?.solved} aria-label="Control de simulación en vivo y diagnóstico">
  {#if drill && evaluation}
    <div class="drill-band">
      <div class="drill-top">
        <div class="drill-id">
          <span class="pill" class:fault={drill.kind === "fault"} class:live={drill.kind === "live"}>
            {drill.kind === "fault" ? "¿Qué está fallando?" : "Operar en vivo"}
          </span>
          <strong>{drill.title}</strong>
          <span class="status-pill" class:ok={evaluation.solved}>
            {evaluation.solved ? "✓ Resuelto" : "En curso"}
          </span>
        </div>
        <div class="drill-actions">
          {#if timeline.active && drill.kind === "fault"}
            <button type="button" class="mini-btn" aria-expanded={blackBoxOpen} onclick={() => (showBlackBox = !blackBoxOpen)}>
              {blackBoxOpen ? "Ocultar caja negra" : `Caja negra (${frameCount})`}
            </button>
          {/if}
          <button type="button" class="mini-btn" aria-expanded={showHint} onclick={() => (showHint = !showHint)}>
            {showHint ? "Ocultar pista" : "Pista"}
          </button>
          <button type="button" class="mini-btn" onclick={onRestartDrill}>Reiniciar</button>
          <button type="button" class="mini-btn exit" onclick={onExitDrill}>Salir</button>
        </div>
      </div>

      <p class="symptom">{drill.symptom}</p>

      <ul class="checks" aria-label="Verificación de la falla">
        {#each evaluation.checks as check (check.label)}
          <li class:ok={check.ok}>
            <span class="mark" aria-hidden="true">{check.ok ? "✓" : "○"}</span>
            <span>{check.label}</span>
          </li>
        {/each}
      </ul>

      {#if showHint}
        <p class="hint-box" role="note"><strong>Pista:</strong> {drill.hint}</p>
      {/if}

      {#if evaluation.solved}
        <p class="debrief" role="status"><strong>Por qué ocurrió:</strong> {drill.explanation}</p>
      {/if}
    </div>
  {/if}

  {#if timeline.active && blackBoxOpen}
    <div class="blackbox">
      <div class="bb-row">
        <div class="bb-transport">
          <button
            type="button"
            class="play-btn"
            class:running={timeline.running}
            onclick={onToggleLive}
          >
            <span class="dot" class:live={timeline.running} aria-hidden="true"></span>
            {timeline.running ? "Pausar" : "En vivo"}
          </button>
          <span class="clock" aria-label="Tiempo transcurrido">
            {formatSec(activeFrame?.tSec ?? timeline.elapsedSec)}
          </span>
          {#if scrubbing}
            <span class="scrub-badge" role="status">Revisión · solo lectura</span>
            <button type="button" class="mini-btn resume-live" onclick={() => onScrub(null)}>
              Volver a en vivo
            </button>
          {:else if nextScheduled}
            <span class="next-ev">
              Próx. {formatSec(nextScheduled.atSec)}: {nextScheduled.title}
            </span>
          {:else if timeline.lastEvent}
            <span class="last-ev" role="status">
              Radio {formatSec(timeline.lastEvent.tSec)} · {timeline.lastEvent.title}
            </span>
          {/if}
        </div>
        {#if !drill}
          <button type="button" class="mini-btn exit" onclick={onStopLive}>Cerrar caja negra</button>
        {/if}
      </div>

      {#if frameCount > 1}
        <div class="scrubber">
          <label class="scrub-label" for="blackbox-scrub">
            <span>Caja negra ({frameCount} muestras)</span>
            {#if activeFrame}
              <span class="scrub-readout">
                {u.p(activeFrame.pumpPsi, 0)} {u.pressure} ·
                {u.q(activeFrame.totalFlowGpm, 0)} {u.flow}
                {#if activeFrame.eventLabel}
                  · <em>{activeFrame.eventLabel}</em>
                {/if}
              </span>
            {/if}
          </label>
          <div class="track-wrap">
            <input
              id="blackbox-scrub"
              type="range"
              min="0"
              max={frameCount - 1}
              step="1"
              value={currentIndex}
              aria-valuetext={`Segundo ${activeFrame?.tSec ?? 0}${activeFrame?.eventLabel ? `, ${activeFrame.eventLabel}` : ""}`}
              oninput={(e) => onScrub(e.currentTarget.valueAsNumber)}
            />
            <div class="markers" aria-hidden="true">
              {#each timeline.frames as fr, idx (idx)}
                {#if fr.eventLabel}
                  <span
                    class="ev-dot"
                    style:left={`${(idx / Math.max(1, frameCount - 1)) * 100}%`}
                    title={`${formatSec(fr.tSec)} · ${fr.eventLabel}`}
                  ></span>
                {/if}
              {/each}
            </div>
          </div>
        </div>
      {/if}

      {#if quickEvents.length > 0 && !scrubbing}
        <div class="quick-events" role="group" aria-label="Inyectar evento de cuadrilla">
          <span class="qe-label">Eventos:</span>
          {#each quickEvents as ev (ev.id)}
            <button type="button" class="qe-btn" title={ev.detail} onclick={() => onQuickEvent(ev)}>
              {ev.label}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .live-bar {
    display: grid;
    gap: 10px;
    padding: 10px 12px;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--line-strong);
    box-shadow: var(--shadow-card);
  }
  .live-bar.scrubbing {
    border-color: #7c3aed;
    box-shadow: 0 0 0 2px rgba(124, 58, 237, 0.16);
  }
  .live-bar.solved {
    border-color: #16a34a;
  }

  .drill-band { display: grid; gap: 8px; }
  .drill-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .drill-id {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    min-width: 0;
  }
  .drill-id strong { font-size: 14.5px; }
  .pill {
    padding: 2px 8px;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  .pill.fault { background: rgba(245, 158, 11, 0.16); color: var(--warn); }
  .pill.live { background: var(--accent-soft); color: var(--accent); }
  .status-pill {
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 700;
    background: var(--band);
    color: var(--muted);
  }
  .status-pill.ok {
    background: rgba(22, 163, 74, 0.16);
    color: #15803d;
  }
  @media (prefers-color-scheme: dark) {
    .status-pill.ok { color: #86efac; }
  }
  .drill-actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .symptom {
    margin: 0;
    font-size: 13px;
    color: var(--ink);
    line-height: 1.4;
  }
  .checks {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    font-size: 12.5px;
  }
  .checks li {
    display: flex;
    align-items: baseline;
    gap: 5px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .checks li.ok { color: #15803d; font-weight: 650; }
  @media (prefers-color-scheme: dark) {
    .checks li.ok { color: #86efac; }
  }
  .hint-box {
    margin: 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--surface-2);
    border: 1px solid var(--line);
    font-size: 12.5px;
    color: var(--ink);
    line-height: 1.4;
  }
  .debrief {
    margin: 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(22, 163, 74, 0.12);
    border: 1px solid rgba(22, 163, 74, 0.35);
    font-size: 12.5px;
    color: var(--ink);
    line-height: 1.45;
  }

  .blackbox {
    display: grid;
    gap: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }
  .live-bar:not(:has(.drill-band)) .blackbox {
    padding-top: 0;
    border-top: 0;
  }
  .bb-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .bb-transport {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .play-btn {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 44px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .play-btn.running {
    background: var(--accent);
    color: #fff;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
    opacity: 0.55;
  }
  .dot.live {
    background: #ef4444;
    opacity: 1;
    box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.28);
  }
  .clock {
    font-family: var(--font-mono);
    font-size: 15px;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
    padding: 4px 8px;
    border-radius: 6px;
    background: var(--surface-2);
    border: 1px solid var(--line);
  }
  .scrub-badge {
    padding: 3px 8px;
    border-radius: 999px;
    background: rgba(124, 58, 237, 0.16);
    color: #6d28d9;
    font-size: 12px;
    font-weight: 700;
  }
  @media (prefers-color-scheme: dark) {
    .scrub-badge { color: #c4b5fd; }
  }
  .next-ev, .last-ev {
    font-size: 12.5px;
    color: var(--muted);
    min-width: 0;
  }
  .last-ev { color: var(--ink); font-weight: 600; }

  .mini-btn {
    min-height: 44px;
    padding: 0 11px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .mini-btn:hover { border-color: var(--accent); color: var(--accent); }
  .mini-btn.resume-live { border-color: #7c3aed; color: #6d28d9; background: rgba(124, 58, 237, 0.1); }
  @media (prefers-color-scheme: dark) {
    .mini-btn.resume-live { color: #c4b5fd; }
  }
  .mini-btn.exit { color: var(--muted); }

  .scrubber { display: grid; gap: 4px; }
  .scrub-label {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 6px;
    font-size: 12px;
    color: var(--muted);
  }
  .scrub-readout {
    font-family: var(--font-mono);
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }
  .scrub-readout em { font-family: var(--font-ui); font-style: normal; color: var(--accent); font-weight: 650; }
  .track-wrap { position: relative; display: grid; }
  .track-wrap input[type="range"] {
    width: 100%;
    min-height: 36px;
    margin: 0;
    accent-color: #7c3aed;
    cursor: pointer;
  }
  .markers {
    position: relative;
    height: 6px;
    margin: -4px 8px 0;
    pointer-events: none;
  }
  .ev-dot {
    position: absolute;
    top: 0;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #f59e0b;
    transform: translateX(-50%);
    pointer-events: none;
  }

  .quick-events {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .qe-label {
    font-size: 11.5px;
    font-weight: 700;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  .qe-btn {
    min-height: 44px;
    padding: 0 10px;
    border-radius: 7px;
    border: 1px dashed var(--line-strong);
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .qe-btn:hover { border-color: var(--accent); border-style: solid; background: var(--accent-soft); color: var(--accent); }
</style>

<script lang="ts">
  import { DRILLS, type DrillDefinition } from "../../model/drills.ts";

  let {
    open,
    activeDrillId = null,
    liveActive = false,
    onStartDrill,
    onStartLiveCurrent,
    onClose,
  }: {
    open: boolean;
    activeDrillId?: string | null;
    liveActive?: boolean;
    onStartDrill: (drill: DrillDefinition) => void;
    onStartLiveCurrent: () => void;
    onClose: () => void;
  } = $props();

  let dialogEl: HTMLDialogElement | undefined = $state();
  const faults = DRILLS.filter((d) => d.kind === "fault");
  const liveMissions = DRILLS.filter((d) => d.kind === "live");

  $effect(() => {
    if (!dialogEl) return;
    if (open && !dialogEl.open) dialogEl.showModal();
    else if (!open && dialogEl.open) dialogEl.close();
  });

  function onCancel(e: Event) {
    e.preventDefault();
    onClose();
  }

  function onBackdrop(e: MouseEvent) {
    if (e.target === dialogEl) onClose();
  }
</script>

<dialog
  bind:this={dialogEl}
  class="drills-dialog"
  aria-labelledby="drills-title"
  oncancel={onCancel}
  onclick={onBackdrop}
>
  <div class="box">
    <header class="head">
      <div>
        <span class="kicker">Entrenamiento operativo</span>
        <h2 id="drills-title">Simulacros y eventos en vivo</h2>
      </div>
      <button type="button" class="close" aria-label="Cerrar" onclick={onClose}>×</button>
    </header>

    <div class="body">
      <section class="free-live">
        <div>
          <strong>Operar en vivo sobre la tendida actual</strong>
          <p>Activa la caja negra, dispara eventos de cuadrilla (cierres de pitón, caída de hidrante, segunda descarga) y retrocede el tiempo para analizar la respuesta.</p>
        </div>
        <button
          type="button"
          class="primary-btn"
          onclick={() => { onStartLiveCurrent(); onClose(); }}
        >
          {liveActive ? "Volver a la grabación activa" : "Iniciar grabación en vivo"}
        </button>
      </section>

      <section class="group" aria-labelledby="faults-heading">
        <div class="group-head">
          <h3 id="faults-heading">¿Qué está fallando? · Diagnóstico real</h3>
          <p>Inspecciona manómetros, Rayos X y el Panel de bomba: resuelve cada falla operando el equipo.</p>
        </div>
        <div class="cards">
          {#each faults as drill (drill.id)}
            {@const current = activeDrillId === drill.id}
            <button
              type="button"
              class="drill-card"
              class:current
              onclick={() => { onStartDrill(drill); onClose(); }}
            >
              <div class="card-top">
                <span class="badge fault">{drill.difficulty}</span>
                <span class="view-tag">{drill.defaultView === "pump-panel" ? "Panel de bomba" : "Tendida"}</span>
              </div>
              <strong>{drill.title}</strong>
              <p>{drill.symptom}</p>
            </button>
          {/each}
        </div>
      </section>

      <section class="group" aria-labelledby="live-heading">
        <div class="group-head">
          <h3 id="live-heading">Operar en vivo · Misiones con eventos cronometrados</h3>
          <p>La cuadrilla y el abastecimiento cambian mientras operas la bomba; usa la caja negra al pausar.</p>
        </div>
        <div class="cards">
          {#each liveMissions as drill (drill.id)}
            {@const current = activeDrillId === drill.id}
            <button
              type="button"
              class="drill-card"
              class:current
              onclick={() => { onStartDrill(drill); onClose(); }}
            >
              <div class="card-top">
                <span class="badge live">{drill.difficulty}</span>
                <span class="view-tag">Panel de bomba</span>
              </div>
              <strong>{drill.title}</strong>
              <p>{drill.symptom}</p>
            </button>
          {/each}
        </div>
      </section>
    </div>
  </div>
</dialog>

<style>
  .drills-dialog {
    padding: 0;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-float);
    width: min(760px, calc(100vw - 24px));
    max-height: min(86dvh, 780px);
    overflow: hidden;
  }
  .drills-dialog::backdrop {
    background: rgba(10, 16, 24, 0.56);
    backdrop-filter: blur(2px);
  }
  .box {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    max-height: min(86dvh, 780px);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 16px;
    border-bottom: 1px solid var(--line);
    background: var(--surface-2);
  }
  .kicker {
    display: block;
    font-size: 11px;
    font-weight: 750;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--accent);
  }
  h2 { margin: 2px 0 0; font-size: 18px; }
  .close {
    width: 44px;
    height: 44px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--ink);
    font-size: 22px;
    cursor: pointer;
    flex: none;
  }
  .body {
    overflow-y: auto;
    padding: 16px;
    display: grid;
    gap: 18px;
  }
  .free-live {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 10px;
    background: var(--panel);
    color: var(--panel-ink);
    border: 1px solid var(--panel-line);
  }
  .free-live strong { display: block; font-size: 14px; }
  .free-live p { margin: 4px 0 0; font-size: 12.5px; color: var(--panel-muted); max-width: 48ch; line-height: 1.4; }
  .primary-btn {
    min-height: 44px;
    padding: 0 14px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--accent);
    background: var(--accent);
    color: #fff;
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    flex: none;
  }
  .group { display: grid; gap: 10px; }
  .group-head h3 { margin: 0; font-size: 15px; }
  .group-head p { margin: 3px 0 0; font-size: 13px; color: var(--muted); }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 310px), 1fr));
    gap: 10px;
  }
  .drill-card {
    display: grid;
    align-content: start;
    gap: 6px;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
    color: var(--ink);
    text-align: left;
    font: inherit;
    cursor: pointer;
    min-height: 44px;
  }
  .drill-card:hover { border-color: var(--accent); background: var(--accent-soft); }
  .drill-card.current { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
  .drill-card strong { font-size: 14px; }
  .drill-card p { margin: 0; font-size: 12.5px; color: var(--muted); line-height: 1.4; }
  .card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .badge {
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
  }
  .badge.fault { background: rgba(245, 158, 11, 0.16); color: var(--warn); }
  .badge.live { background: var(--accent-soft); color: var(--accent); }
  .view-tag { font-size: 11px; font-weight: 650; color: var(--muted); font-family: var(--font-mono); }
</style>

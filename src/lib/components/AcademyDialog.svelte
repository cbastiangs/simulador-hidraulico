<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { offers } from "$lib/availability.ts";
  import { encodeQr } from "$lib/qr.ts";
  import { readLibraryDetailed, writeLibrary } from "$lib/library.ts";
  import * as share from "$lib/share.ts";
  import type { LineData } from "$hydraulics/scenario.ts";
  import type { PumpConfig } from "$hydraulics/pump.ts";
  import type { AppDocument } from "../../model/document.ts";
  import { DRILLS } from "../../model/drills.ts";
  import { formatPumpChartCsv, generateStationPumpChart } from "../../model/pump-chart.ts";
  import { createStationPack, parseStationPack, serializeStationPack } from "../../model/station-pack.ts";

  // Station & Academy Operating System (Act III.3, zero-backend):
  // 1) Projector + Phone QR Classroom Drill Mode
  // 2) Honest Printable Station Pump-Chart Generator (physical vs CGBVP 2019)
  // 3) Portable Station Equipment Pack (.json) import/export
  let {
    open,
    activeDocument,
    activeLine,
    pump,
    onLoadDocument,
    onClose,
  }: {
    open: boolean;
    activeDocument: AppDocument;
    activeLine: LineData | null;
    pump?: PumpConfig;
    onLoadDocument: (doc: AppDocument) => void;
    onClose: () => void;
  } = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let tab = $state<"qr" | "chart" | "pack">(offers("drills") ? "qr" : "chart");

  // --- Tab 1: Projector QR Classroom ---
  let qrMode = $state<"drill" | "current">("drill");
  let selectedDrillId = $state(DRILLS[0]?.id ?? "");
  let copyNotice = $state("");
  let currentShareUrl = $state("");

  const originBase = $derived(
    typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}` : "https://simulador.local/",
  );
  $effect(() => {
    if (!open || qrMode !== "current") return;
    let stale = false;
    share.linkOf(activeDocument, originBase).then((url) => {
      if (!stale) currentShareUrl = url;
    }).catch(() => {
      if (!stale) currentShareUrl = originBase;
    });
    return () => { stale = true; };
  });
  const qrUrl = $derived(
    qrMode === "drill"
      ? `${originBase}#simulacro=${encodeURIComponent(selectedDrillId)}`
      : (currentShareUrl || originBase),
  );
  const qrMatrix = $derived(encodeQr(qrUrl));
  const selectedDrill = $derived(DRILLS.find((d) => d.id === selectedDrillId));

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(qrUrl);
      copyNotice = "Enlace copiado al portapapeles.";
      setTimeout(() => (copyNotice = ""), 2500);
    } catch {
      copyNotice = "No se pudo copiar automáticamente; copia la dirección mostrada.";
    }
  }

  // --- Tab 2: Honest Station Pump-Chart ---
  let chartElevationM = $state(0);
  let includeActiveLay = $state(true);
  const chartRows = $derived(
    generateStationPumpChart({
      elevationM: chartElevationM,
      pump,
      activeLine: includeActiveLay ? activeLine : null,
    }),
  );
  let csvNotice = $state("");

  async function copyCsv() {
    try {
      await navigator.clipboard.writeText(formatPumpChartCsv(chartRows));
      csvNotice = "Tabla CSV copiada.";
      setTimeout(() => (csvNotice = ""), 2500);
    } catch {
      csvNotice = "No se pudo copiar el CSV.";
    }
  }

  function printChart() {
    window.print();
  }

  // --- Tab 3: Portable Station Equipment Packs ---
  let stationName = $state("Compañía de Bomberos B-11");
  let packNotes = $state("Maniobras de entrenamiento y tendidas estándar.");
  let packStatus = $state("");
  let packError = $state("");
  let packFileInput: HTMLInputElement | undefined = $state();

  function exportPack() {
    packError = "";
    let savedDocs: AppDocument[] = [];
    try {
      savedDocs = readLibraryDetailed().rows.map((r) => r.scenario);
    } catch {
      savedDocs = [];
    }
    const activeJson = JSON.stringify(activeDocument);
    const lays = [activeDocument, ...savedDocs.filter((doc) => JSON.stringify(doc) !== activeJson)];
    const pack = createStationPack({
      stationName,
      notes: packNotes,
      lays,
    });
    const blob = new Blob([serializeStationPack(pack)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${pack.stationName.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 50) || "paquete-estacion"}.pack.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    packStatus = `Paquete exportado con ${pack.lays.length} ${pack.lays.length === 1 ? "tendida" : "tendidas"}.`;
  }

  async function importPack(file?: File) {
    if (!file) return;
    packError = "";
    packStatus = "";
    const text = await file.text();
    const parsed = parseStationPack(text);
    if (!parsed.ok) {
      packError = `No se pudo importar el paquete (${parsed.detail}).`;
      if (packFileInput) packFileInput.value = "";
      return;
    }
    let existing;
    try {
      existing = readLibraryDetailed();
    } catch {
      packError = "No se pudo leer Mis líneas en este navegador; no se sobrescribirá la biblioteca.";
      if (packFileInput) packFileInput.value = "";
      return;
    }
    const now = new Date().toISOString();
    const added = parsed.pack.lays.map((doc, i) => ({
      id: `pack-${Date.now()}-${i}`,
      name: `${parsed.pack.stationName} · ${doc.scenario.name}`,
      updatedAt: now,
      scenario: doc,
    }));
    try {
      writeLibrary([...added, ...existing.rows], existing.quarantined);
    } catch {
      packError = "No se pudo guardar el paquete en Mis líneas (almacenamiento lleno o bloqueado).";
      if (packFileInput) packFileInput.value = "";
      return;
    }
    onLoadDocument(parsed.pack.lays[0]);
    packStatus = `Importado "${parsed.pack.stationName}" (${added.length} tendidas guardadas en Mis líneas; primera cargada).`;
    if (packFileInput) packFileInput.value = "";
  }

  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog
  bind:this={dialog}
  class="academy"
  aria-labelledby="academy-title"
  onclose={onClose}
  onclick={(e) => {
    if (e.target === dialog) onClose();
  }}
>
  <div class="box">
    <header class="head">
      <div>
        <span class="kicker">ACADEMIA Y ESTACIÓN · SIN SERVIDOR</span>
        <h2 id="academy-title">{offers("drills") ? "Proyector QR, tabla" : "Tabla"} de bomba y paquetes</h2>
      </div>
      <button type="button" class="close" aria-label="Cerrar Academia" onclick={onClose}>×</button>
    </header>

    <div class="tabs" role="tablist" aria-label="Herramientas de academia">
      <!-- Only a drill's link is short enough for the code; a lay's never is. -->
      {#if offers("drills")}<button type="button" role="tab" aria-selected={tab === "qr"} class:on={tab === "qr"} onclick={() => (tab = "qr")}>
        Proyector QR
      </button>{/if}
      <button type="button" role="tab" aria-selected={tab === "chart"} class:on={tab === "chart"} onclick={() => (tab = "chart")}>
        Tabla de bomba
      </button>
      <button type="button" role="tab" aria-selected={tab === "pack"} class:on={tab === "pack"} onclick={() => (tab = "pack")}>
        Paquetes de compañía
      </button>
    </div>

    {#if tab === "qr"}
      <div class="pane">
        <p class="desc">
          Proyecta este código en la sala de guardia: cada bombero escanea con su teléfono y abre el simulacro ciego o tu tendida al instante.
        </p>

        <div class="seg" role="group" aria-label="Qué compartir por QR">
          <button type="button" class:on={qrMode === "drill"} onclick={() => (qrMode = "drill")}>
            Simulacro ciego ({DRILLS.filter((d) => d.kind === "fault").length} fallas, {DRILLS.filter((d) => d.kind === "live").length} misiones)
          </button>
          <button type="button" class:on={qrMode === "current"} onclick={() => (qrMode = "current")}>
            Tendida actual
          </button>
        </div>

        {#if qrMode === "drill"}
          <label class="field">
            <span>Elegir simulacro para el aula</span>
            <select bind:value={selectedDrillId}>
              {#each DRILLS as d (d.id)}
                <option value={d.id}>{d.title}</option>
              {/each}
            </select>
          </label>
          {#if selectedDrill}
            <p class="radio-msg">📻 Radio al alumno: «{selectedDrill.symptom}»</p>
          {/if}
        {/if}

        <div class="qr-stage">
          {#if qrMatrix}
            <svg
              class="qr-svg"
              viewBox={`-4 -4 ${qrMatrix.size + 8} ${qrMatrix.size + 8}`}
              shape-rendering="crispEdges"
              role="img"
              aria-label="Código QR para abrir este escenario en teléfonos"
            >
              <rect x="-4" y="-4" width={qrMatrix.size + 8} height={qrMatrix.size + 8} fill="#ffffff" />
              {#each qrMatrix.modules as row, r (r)}
                {#each row as dark, c (c)}
                  {#if dark}
                    <rect x={c} y={r} width="1" height="1" fill="#000000" />
                  {/if}
                {/each}
              {/each}
            </svg>
          {:else}
            <p class="warn-box">
              Esta tendida genera un enlace demasiado largo ({qrUrl.length} bytes) para un código QR compacto. Usa <strong>Copiar enlace</strong> abajo o comparte un simulacro ciego.
            </p>
          {/if}
          <div class="qr-meta">
            <code class="url-preview">{qrUrl}</code>
            <button type="button" class="primary-btn" onclick={copyLink}>Copiar enlace</button>
            {#if copyNotice}<span class="ok-msg">{copyNotice}</span>{/if}
          </div>
        </div>
      </div>
    {:else if tab === "chart"}
      <div class="pane print-area">
        <p class="desc">
          Tabla de referencia calculada con las leyes del motor: compara <strong>Modelo base (física)</strong> frente al <strong>Manual CGBVP 2019</strong> para ver exactamente dónde divergen.
        </p>

        <div class="chart-controls">
          <div class="elev-chips" role="group" aria-label="Desnivel de referencia">
            {#each [0, 3, 6, 9, 15] as elev (elev)}
              <button
                type="button"
                class="chip"
                class:on={chartElevationM === elev}
                onclick={() => (chartElevationM = elev)}
              >
                {elev === 0 ? "Piso 1 (0 m)" : `+${u.l(elev, 0)} ${u.length}`}
              </button>
            {/each}
          </div>
          <label class="check">
            <input type="checkbox" bind:checked={includeActiveLay} />
            <span>Incluir mi tendida actual</span>
          </label>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Maniobra</th>
                <th>Desnivel</th>
                <th>Q ({u.flow})</th>
                <th>NP ({u.pressure})</th>
                <th>PDP Base</th>
                <th>PDP CGBVP</th>
                <th>Δ Manual</th>
              </tr>
            </thead>
            <tbody>
              {#each chartRows as r (r.id)}
                <tr class:highlight={r.id === "active-lay"}>
                  <td>
                    <strong>{r.label}</strong>
                    <small>{r.hoseSummary} · {r.nozzleSummary}</small>
                  </td>
                  <td class="num">{r.elevationM > 0 ? "+" : ""}{u.l(r.elevationM, 1)} {u.length}</td>
                  <td class="num">{u.q(r.targetFlowGpm, 0)}</td>
                  <td class="num">{u.p(r.nozzlePsi, 0)}</td>
                  <td class="num strong" class:warn={!r.physical.withinPumpCurve || r.physical.overWorkingPressure}>
                    {u.p(r.physical.pdpPsi, 0)}
                  </td>
                  <td class="num">{u.p(r.cgbvp2019.pdpPsi, 0)}</td>
                  <td class="num" class:delta={Math.abs(r.deltaPsi) >= 2}>
                    {r.deltaPsi >= 0 ? "+" : "−"}{u.p(Math.abs(r.deltaPsi), 1)}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        <div class="btn-bar">
          <button type="button" class="primary-btn" onclick={printChart}>Imprimir tarjeta de bomba</button>
          <button type="button" class="sec-btn" onclick={copyCsv}>Copiar CSV</button>
          {#if csvNotice}<span class="ok-msg">{csvNotice}</span>{/if}
        </div>
        <p class="footnote">
          Referencia educativa (no reemplaza pruebas de aceptación ni tablas certificadas del fabricante). Curva verificada contra Waterous CX.
        </p>
      </div>
    {:else}
      <div class="pane">
        <p class="desc">
          Empaqueta tu tendida actual y tus <strong>Mis líneas</strong> guardadas en un solo archivo <code>.pack.json</code> sin conexión para distribuirlo en tu compañía.
        </p>

        <label class="field">
          <span>Nombre de la compañía o academia</span>
          <input type="text" maxlength="80" bind:value={stationName} />
        </label>
        <label class="field">
          <span>Notas del paquete (opcional)</span>
          <input type="text" maxlength="200" bind:value={packNotes} />
        </label>

        <input
          class="hidden-file"
          type="file"
          accept=".json,application/json"
          bind:this={packFileInput}
          onchange={(e) => importPack(e.currentTarget.files?.[0])}
        />

        <div class="btn-bar">
          <button type="button" class="primary-btn" onclick={exportPack}>
            Exportar paquete (.pack.json)
          </button>
          <button type="button" class="sec-btn" onclick={() => packFileInput?.click()}>
            Importar paquete…
          </button>
        </div>

        {#if packStatus}<p class="ok-box" role="status">✓ {packStatus}</p>{/if}
        {#if packError}<p class="warn-box" role="alert">⚠ {packError}</p>{/if}
      </div>
    {/if}
  </div>
</dialog>

<style>
  .academy {
    width: min(760px, calc(100vw - 16px));
    max-height: calc(100dvh - 20px);
    padding: 0;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-float);
  }
  .academy::backdrop { background: rgba(10, 16, 24, 0.55); }
  .box { display: grid; gap: 12px; padding: 14px; overflow-y: auto; max-height: calc(100dvh - 24px); }
  .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
  .kicker { font-family: var(--font-mono); font-size: 10.5px; font-weight: 750; color: var(--accent); letter-spacing: 0.05em; }
  .head h2 { margin: 2px 0 0; font-size: 18px; font-weight: 750; }
  .close { width: 44px; height: 44px; border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--surface-2); color: var(--ink); font-size: 22px; cursor: pointer; flex: none; }

  .tabs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; padding: 4px; border-radius: var(--radius-sm); background: var(--band); border: 1px solid var(--line); }
  .tabs button { min-height: 44px; padding: 0 8px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--muted); font: inherit; font-size: 13px; font-weight: 650; cursor: pointer; }
  .tabs button.on { background: var(--surface); border-color: var(--line-strong); color: var(--accent); }

  .pane { display: grid; gap: 10px; }
  .desc { margin: 0; font-size: 13px; color: var(--muted); line-height: 1.45; }
  .seg { display: flex; gap: 4px; padding: 3px; border-radius: var(--radius-sm); background: var(--band); border: 1px solid var(--line); }
  .seg button { flex: 1 1 0; min-height: 44px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--muted); font: inherit; font-size: 13px; font-weight: 650; cursor: pointer; }
  .seg button.on { background: var(--surface); border-color: var(--accent); color: var(--accent); }

  .field { display: grid; gap: 5px; font-size: 12.5px; font-weight: 650; color: var(--muted); }
  .field input, .field select { min-height: 44px; padding: 0 10px; border-radius: var(--radius-sm); border: 1px solid var(--line-strong); background: var(--surface-2); color: var(--ink); font: inherit; font-size: 14px; }
  .radio-msg { margin: 0; padding: 9px 11px; border-radius: var(--radius-sm); background: var(--accent-soft); border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line)); font-size: 13px; color: var(--ink); }

  .qr-stage { display: grid; justify-items: center; gap: 10px; padding: 12px; border-radius: var(--radius-sm); background: var(--surface-2); border: 1px solid var(--line); }
  .qr-svg { width: min(240px, 70vw); height: auto; border-radius: 8px; border: 1px solid var(--line-strong); }
  .qr-meta { display: grid; justify-items: center; gap: 8px; width: 100%; }
  .url-preview { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--font-mono); font-size: 11.5px; color: var(--muted); padding: 4px 8px; border-radius: 6px; background: var(--surface); border: 1px solid var(--line); }

  .chart-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
  .elev-chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .chip { min-height: 44px; padding: 0 10px; border-radius: 7px; border: 1px solid var(--line); background: var(--surface-2); color: var(--ink); font: inherit; font-size: 12.5px; font-weight: 650; cursor: pointer; }
  .chip.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .check { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer; min-height: 44px; }
  .check input { width: 18px; height: 18px; accent-color: var(--accent); }

  .table-wrap { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--radius-sm); }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { padding: 7px 8px; border-bottom: 1px solid var(--line); text-align: left; }
  th { background: var(--surface-2); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
  td strong { display: block; color: var(--ink); font-weight: 700; }
  td small { display: block; color: var(--muted); font-size: 11px; }
  td.num { text-align: right; font-family: var(--font-mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
  td.strong { font-weight: 750; color: var(--accent); }
  td.warn { color: var(--warn); }
  td.delta { color: #b45309; font-weight: 700; }
  @media (prefers-color-scheme: dark) { td.delta { color: #fbbf24; } }
  tr.highlight { background: var(--accent-soft); }

  .btn-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .primary-btn, .sec-btn { min-height: 44px; padding: 0 14px; border-radius: var(--radius-sm); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
  .primary-btn { border: 1px solid var(--accent); background: var(--accent); color: #fff; }
  .sec-btn { border: 1px solid var(--line-strong); background: var(--surface-2); color: var(--ink); }
  .ok-msg { font-size: 12.5px; font-weight: 650; color: #15803d; }
  .ok-box { margin: 0; padding: 9px 11px; border-radius: var(--radius-sm); background: rgba(21, 128, 61, 0.12); border: 1px solid rgba(21, 128, 61, 0.4); color: #15803d; font-size: 13px; font-weight: 600; }
  .warn-box { margin: 0; padding: 9px 11px; border-radius: var(--radius-sm); background: rgba(220, 38, 38, 0.1); border: 1px solid rgba(220, 38, 38, 0.4); color: var(--warn); font-size: 13px; font-weight: 600; }
  @media (prefers-color-scheme: dark) { .ok-msg, .ok-box { color: #86efac; } }
  .footnote { margin: 0; font-size: 11.5px; color: var(--muted); }
  .hidden-file { display: none; }

  @media print {
    :global(body) { background: #fff; visibility: hidden; }
    :global(#splash) { display: none !important; }
    .academy {
      position: static;
      width: auto;
      max-width: none;
      max-height: none;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
      color: #000;
    }
    .academy::backdrop { display: none; }
    .box { display: block; padding: 0; overflow: visible; max-height: none; }
    .head, .tabs, .chart-controls, .btn-bar, .print-area > .desc { display: none !important; }
    .pane.print-area { display: block; }
    .print-area, .print-area * { visibility: visible; }
    .table-wrap { overflow: visible; border: 1px solid #000; border-radius: 0; }
    table { width: 100%; border-collapse: collapse; color: #000; background: #fff; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th, td {
      border: 1px solid #000;
      background: #fff !important;
      color: #000 !important;
    }
    th { background: #fff; color: #000; }
    td small { color: #000; }
    tr.highlight, td.strong, td.warn, td.delta { background: #fff; color: #000; }
    .footnote { margin-top: 8px; color: #000; }
    @page { margin: 12mm; }
  }
</style>

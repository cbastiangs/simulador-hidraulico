<script lang="ts">
  import { encodeQr } from "$lib/qr.ts";
  import * as share from "$lib/share.ts";
  import type { AppDocument } from "../../model/document.ts";
  import { DRILLS } from "../../model/drills.ts";

  // `Simulacros por QR`: a drill's link as a code to project in class. Offered with the drills only.
  let {
    open,
    activeDocument,
    onClose,
  }: {
    open: boolean;
    activeDocument: AppDocument;
    onClose: () => void;
  } = $props();

  let dialog: HTMLDialogElement | undefined = $state();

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
        <h2 id="academy-title">Simulacros por QR</h2>
      </div>
      <button type="button" class="close" aria-label="Cerrar Simulacros por QR" onclick={onClose}>×</button>
    </header>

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
              aria-label="Código QR para abrir esta tendida en teléfonos"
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
  .head h2 { margin: 2px 0 0; font-size: 18px; font-weight: 750; }
  .close { width: 44px; height: 44px; border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--surface-2); color: var(--ink); font-size: 22px; cursor: pointer; flex: none; }

  .pane { display: grid; gap: 10px; }
  .desc { margin: 0; font-size: 13px; color: var(--muted); line-height: 1.45; }
  .seg { display: flex; gap: 4px; padding: 3px; border-radius: var(--radius-sm); background: var(--band); border: 1px solid var(--line); }
  .seg button { flex: 1 1 0; min-height: 44px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--muted); font: inherit; font-size: 13px; font-weight: 650; cursor: pointer; }
  .seg button.on { background: var(--surface); border-color: var(--accent); color: var(--accent); }

  .field { display: grid; gap: 5px; font-size: 12.5px; font-weight: 650; color: var(--muted); }
  .field select { min-height: 44px; padding: 0 10px; border-radius: var(--radius-sm); border: 1px solid var(--line-strong); background: var(--surface-2); color: var(--ink); font: inherit; font-size: 14px; }
  .radio-msg { margin: 0; padding: 9px 11px; border-radius: var(--radius-sm); background: var(--accent-soft); border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line)); font-size: 13px; color: var(--ink); }

  .qr-stage { display: grid; justify-items: center; gap: 10px; padding: 12px; border-radius: var(--radius-sm); background: var(--surface-2); border: 1px solid var(--line); }
  .qr-svg { width: min(240px, 70vw); height: auto; border-radius: 8px; border: 1px solid var(--line-strong); }
  .qr-meta { display: grid; justify-items: center; gap: 8px; width: 100%; }
  .url-preview { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--font-mono); font-size: 11.5px; color: var(--muted); padding: 4px 8px; border-radius: 6px; background: var(--surface); border: 1px solid var(--line); }

  .primary-btn { min-height: 44px; padding: 0 14px; border-radius: var(--radius-sm); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
  .primary-btn { border: 1px solid var(--accent); background: var(--accent); color: #fff; }
  .ok-msg { font-size: 12.5px; font-weight: 650; color: #15803d; }
  .warn-box { margin: 0; padding: 9px 11px; border-radius: var(--radius-sm); background: rgba(220, 38, 38, 0.1); border: 1px solid rgba(220, 38, 38, 0.4); color: var(--warn); font-size: 13px; font-weight: 600; }
  @media (prefers-color-scheme: dark) { .ok-msg { color: #86efac; } }

</style>

<script lang="ts">
  // One-tap Service Worker update banner: when a freshly deployed build has finished
  // caching in the background and is waiting to activate, offers a non-intrusive
  // button that sends SKIP_WAITING and reloads cleanly once the new worker takes control.
  let waiting = $state<ServiceWorker | null>(null);
  let dismissed = $state(false);
  let updating = $state(false);

  $effect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    let regRef: ServiceWorkerRegistration | null = null;
    let reloading = false;

    const watchInstalling = (sw: ServiceWorker | null) => {
      if (!sw) return;
      sw.addEventListener("statechange", () => {
        if (!cancelled && sw.state === "installed" && navigator.serviceWorker.controller) {
          waiting = sw;
          dismissed = false;
        }
      });
    };

    const onUpdateFound = () => {
      if (regRef) watchInstalling(regRef.installing);
    };

    const onControllerChange = () => {
      if (reloading || !updating) return;
      reloading = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    navigator.serviceWorker.getRegistration().then((reg) => {
      if (cancelled || !reg) return;
      regRef = reg;
      if (reg.waiting && navigator.serviceWorker.controller) {
        waiting = reg.waiting;
      }
      watchInstalling(reg.installing);
      reg.addEventListener("updatefound", onUpdateFound);
    }).catch(() => {});

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      regRef?.removeEventListener("updatefound", onUpdateFound);
    };
  });

  function applyUpdate() {
    if (!waiting) return;
    updating = true;
    waiting.postMessage({ type: "SKIP_WAITING" });
  }
</script>

{#if waiting && !dismissed}
  <div class="sw-banner" role="status" aria-live="polite">
    <span>Hay una versión nueva lista sin conexión.</span>
    <div class="sw-actions">
      <button type="button" class="sw-apply" disabled={updating} onclick={applyUpdate}>
        {updating ? "Actualizando…" : "Actualizar"}
      </button>
      <button type="button" class="sw-close" aria-label="Recordar después" onclick={() => (dismissed = true)}>×</button>
    </div>
  </div>
{/if}

<style>
  .sw-banner {
    position: fixed;
    right: 12px;
    bottom: calc(12px + env(safe-area-inset-bottom));
    z-index: 75;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    max-width: calc(100vw - 24px);
    padding: 8px 10px 8px 14px;
    border-radius: var(--radius);
    background: var(--panel);
    color: var(--panel-ink);
    border: 1px solid var(--accent);
    box-shadow: var(--shadow-float);
    font-size: 13px;
    font-weight: 600;
  }
  .sw-actions { display: flex; align-items: center; gap: 4px; }
  .sw-apply {
    min-height: 44px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    border: 0;
    background: var(--accent);
    color: #fff;
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .sw-apply:disabled { opacity: 0.6; cursor: default; }
  .sw-close {
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--panel-muted);
    font-size: 20px;
    cursor: pointer;
  }
</style>

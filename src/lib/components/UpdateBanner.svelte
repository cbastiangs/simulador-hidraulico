<script lang="ts">
  import Icon from "./drawer/Icon.svelte";

  // One-tap Service Worker update banner: when a freshly deployed build has finished
  // caching in the background and is waiting to activate, offers a non-intrusive
  // button that sends SKIP_WAITING and reloads cleanly once the new worker takes control.
  let { beside, wait }: {
    /** Clear of the drawer at the right. */
    beside: boolean;
    /** Another message is in the same place: this one shows after it. */
    wait: boolean;
  } = $props();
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

{#if waiting && !dismissed && !wait}
  <div class="st st-bar" class:beside role="status">
    <span>Hay una versión nueva.</span>
    <div>
      <button type="button" class="st-pill" disabled={updating} onclick={applyUpdate}>{updating ? "Actualizando…" : "Actualizar"}</button>
      <button type="button" class="st-icon" aria-label="Ahora no" onclick={() => (dismissed = true)}><Icon name="close" size={22} /></button>
    </div>
  </div>
{/if}

<style>
  .st-bar { padding-right: 2px; }
  div div { flex: none; display: flex; align-items: center; }
</style>

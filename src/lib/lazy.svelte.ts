import type { Component } from "svelte";

/**
 * Memoized on-demand Svelte 5 component loader for code-split tabs and dialogs.
 * Once loaded, the component stays cached in memory (zero re-suspend flicker on
 * repeat visits). Offline bundles are pre-cached by `src/service-worker.ts`; any
 * transient failure surfaces a retryable error rather than failing silently.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyComponent<P extends Record<string, any>, E extends Record<string, any> = {}>(
  loader: () => Promise<{ default: Component<P, E> }>,
) {
  let component = $state.raw<Component<P, E> | null>(null);
  let error = $state<string | null>(null);
  let pending: Promise<void> | null = null;

  function load() {
    if (component || pending) return;
    error = null;
    pending = loader()
      .then((mod) => {
        component = mod.default;
      })
      .catch(() => {
        error = "No se pudo cargar este módulo. Verifica la conexión o intenta de nuevo.";
      })
      .finally(() => {
        pending = null;
      });
  }

  return {
    get Component() {
      return component;
    },
    get error() {
      return error;
    },
    load,
    retry() {
      error = null;
      load();
    },
  };
}

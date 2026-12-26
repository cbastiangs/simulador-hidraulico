<script lang="ts">
  import { page } from "$app/state";
  import { resolve } from "$app/paths";

  // An address with nothing behind it, or a page that did not load whole.
  const missing = $derived(page.status === 404);
  const title = $derived(missing ? "Esta página no existe" : "No se pudo abrir");
</script>

<svelte:head><title>{title} · Simulador hidráulico</title></svelte:head>

<main class="app st">
  <h1>{title}</h1>
  {#if missing}
    <p>La dirección cambió o está mal escrita. Tu tendida sigue guardada en este navegador.</p>
    <a class="st-pill" href={resolve("/")}>Ir al simulador</a>
  {:else}
    <p>Tu tendida sigue guardada en este navegador. Revisa tu conexión y vuelve a cargar.</p>
    <button type="button" class="st-pill" onclick={() => location.reload()}>Volver a cargar</button>
  {/if}
</main>

<style>
  main { display: grid; align-content: center; justify-items: center; gap: 14px; min-height: 100dvh; box-sizing: border-box; padding: 20px; text-align: center; }
  h1 { margin: 0; font-size: 26px; }
  p { margin: 0; max-width: 34ch; font-size: 17px; line-height: 1.35; }
  a { text-decoration: none; }
</style>

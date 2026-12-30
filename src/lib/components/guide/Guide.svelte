<script lang="ts">
  import type { Snippet } from "svelte";
  import { browser } from "$app/environment";
  import { resolve } from "$app/paths";
  import { PAGES, type PublicPath } from "$lib/seo.ts";
  import type { Lang } from "$lib/operator-text.ts";
  import Icon from "../drawer/Icon.svelte";

  // A public page that answers one question (UX.md §13): it is read as built
  // HTML, and each one leads to something to do.
  let { path, title, lead, lang = "es", children }: { path: PublicPath; title: string; lead: string; lang?: Lang; children: Snippet } = $props();

  const MORE = {
    es: [["/", "Armar una tendida"], ["/operador", "Operar la bomba"], ["/calculadora", "Calculadora"], ["/presion-de-bomba", "Presión de bomba"], ["/perdida-por-friccion", "Pérdida por fricción"], ["/reaccion-del-piton", "Reacción del pitón"], ["/abastecimiento", "Abastecimiento"], ["/acerca-de", "Métodos y fuentes"]],
    en: [["/en", "Overview"], ["/en/pump-panel", "Pump panel simulator"], ["/en/calculator", "Pressure calculator"], ["/en/pump-discharge-pressure", "Pump discharge pressure"], ["/en/friction-loss", "Friction loss"], ["/en/nozzle-reaction", "Nozzle reaction"], ["/en/water-supply", "Water supply"], ["/", "Hose lay simulator (Spanish)"]],
  } as const;
  const twin = $derived("twin" in PAGES[path] ? (PAGES[path] as { twin: string }).twin : null);
</script>

<!-- The built head comes from hooks.server.ts. -->
<svelte:head>{#if browser}<title>{PAGES[path].title}</title>{/if}</svelte:head>

<main class="about-page st guide" {lang}>
  <header>
    <a class="st-link" href={resolve(lang === "en" ? "/en" : "/")}><Icon name="left" size={20} />{lang === "en" ? "Overview" : "Simulador"}</a>
    {#if twin}<a class="st-link" href={resolve(twin as "/")} hreflang={lang === "es" ? "en" : "es"}>{lang === "es" ? "English" : "Español"}</a>{/if}
  </header>
  <article>
    <h1>{title}</h1>
    <p class="lead">{lead}</p>
    {@render children()}
  </article>
  <nav aria-label={lang === "en" ? "More" : "Más"}>
    <h2>{lang === "en" ? "More" : "Seguir"}</h2>
    {#each MORE[lang] as [to, label] (to)}{#if to !== path}<a class="st-menu" href={resolve(to)}>{label}<Icon name="right" size={20} /></a>{/if}{/each}
    <p>{lang === "en" ? "For training only. Follow your department's procedures and pump charts." : "Solo para entrenar. En el servicio manda el procedimiento de tu compañía."}</p>
  </nav>
</main>

<style>
  .guide { min-height: 100dvh; padding-bottom: max(28px, env(safe-area-inset-bottom)); font-size: 18px; line-height: 1.45; }
  header { display: flex; justify-content: space-between; gap: 12px; padding: 4px max(14px, env(safe-area-inset-right)) 4px max(10px, env(safe-area-inset-left)); border-bottom: 3px solid var(--street-ink); }
  header a { text-decoration: none; color: inherit; }
  article, nav { width: min(100% - 28px, 760px); margin: 0 auto; }
  h1 { margin: 24px 0 8px; font-size: clamp(28px, 6vw, 38px); line-height: 1.1; text-wrap: balance; }
  .lead { margin: 0 0 18px; font-size: 20px; }
  nav { margin-top: 36px; border-top: 3px solid var(--street-ink); }
  nav h2 { margin: 12px 0 0; font-size: 21px; }
  nav .st-menu { font-size: 18px; border-bottom: 1.5px solid color-mix(in srgb, var(--street-ink) 22%, transparent); }
  nav p { font-size: 16px; }
  article :global(h2) { margin: 30px 0 8px; font-size: 24px; line-height: 1.15; }
  article :global(p) { margin: 0 0 12px; max-width: 66ch; }
  article :global(ul) { margin: 0 0 12px; padding-left: 22px; }
  article :global(li + li) { margin-top: 6px; }
  article :global(a:not(.st-pill, .st-menu)) { color: inherit; font-weight: 600; text-underline-offset: 3px; }
  article :global(.formula) { padding: 12px 14px; border: 3px solid var(--street-ink); border-radius: 5px; font-size: 20px; font-weight: 700; }
  article :global(.st-pill) { min-height: 48px; padding: 6px 18px; text-decoration: none; color: inherit; }
  article :global(.st-pill.on) { color: var(--street-sign); }
  article :global(.scroll) { overflow-x: auto; margin: 0 0 14px; }
  article :global(table) { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  article :global(:is(th, td)) { padding: 8px 6px; border-bottom: 1.5px solid color-mix(in srgb, var(--street-ink) 22%, transparent); text-align: right; font-size: 17px; line-height: 1.2; }
  article :global(:is(th, td):first-child) { text-align: left; }
  article :global(thead th) { border-bottom: 3px solid var(--street-ink); vertical-align: bottom; font-size: 16px; }
  article :global(.note) { font-size: 16px; }
</style>

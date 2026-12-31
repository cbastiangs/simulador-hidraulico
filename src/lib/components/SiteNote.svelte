<script lang="ts">
  import { resolve } from "$app/paths";
  import { MORE, SITE_NAME } from "$lib/seo.ts";
  import Icon from "./drawer/Icon.svelte";

  // The end of `Tendida` (UX.md §6): what this is, in words, and the other
  // pages. A search engine reads the drawn page, and the rest of it is numbers.
</script>

<section class="note st" aria-labelledby="site-note">
  <h2 id="site-note">{SITE_NAME}</h2>
  <p>Arma una tendida, opera la bomba y mira qué presión y caudal llegan a cada pitón. Gratis y sin registrarte.</p>
  <nav aria-label="Otras páginas">
    {#each MORE.es as [to, label] (to)}{#if to !== "/"}<a class="st-menu" href={resolve(to)}>{label}<Icon name="right" size={20} /></a>{/if}{/each}
    <a class="st-menu" href={resolve("/en")} hreflang="en" lang="en">English<Icon name="right" size={20} /></a>
  </nav>
</section>

<style>
  .note { --pad: 20px; container-type: inline-size; padding: 18px var(--pad) 24px; border-top: 3px solid var(--street-ink); }
  h2 { margin: 0 0 6px; font-size: 21px; line-height: 1.15; }
  p { margin: 0 0 10px; max-width: 66ch; line-height: 1.4; text-wrap: pretty; }
  nav { display: grid; column-gap: 44px; }
  .st-menu { font-size: 18px; border-bottom: 1.5px solid color-mix(in srgb, var(--street-ink) 22%, transparent); }
  @container (min-width: 560px) { nav { grid-template-columns: 1fr 1fr; } }
  @media (max-width: 1023.98px) { .note { --pad: 14px; padding-bottom: max(20px, env(safe-area-inset-bottom)); } }
</style>

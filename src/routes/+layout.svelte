<script lang="ts">
  import { browser } from "$app/environment";
  import "$lib/styles/app.css";
  import "$lib/styles/street-ui.css";
  import { applyTheme, viewPrefs } from "../state/prefs.svelte.ts";

  let { children } = $props();

  // Without its styles the page stays closed: the splash says so and offers to load again (app.html).
  const whole = !browser || document.documentElement.dataset.load !== "failed";

  $effect(() => {
    applyTheme(viewPrefs.theme);
  });
</script>

{#if whole}{@render children()}{/if}

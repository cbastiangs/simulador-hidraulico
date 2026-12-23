<script lang="ts">
  import "$lib/styles/app.css";
  import "$lib/styles/street-ui.css";
  import { applyTheme, viewPrefs } from "../state/prefs.svelte.ts";

  let { children } = $props();

  $effect(() => {
    applyTheme(viewPrefs.theme);
  });
</script>

{@render children()}

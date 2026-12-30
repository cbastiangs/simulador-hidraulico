<script lang="ts">
  import { browser } from "$app/environment";
  import { PAGES } from "$lib/seo.ts";
  import OperatorPanel from "$lib/components/operator/OperatorPanel.svelte";
</script>

<!-- The built head comes from hooks.server.ts. -->
<svelte:head>{#if browser}<title>{PAGES["/en/pump-panel"].title}</title>{/if}</svelte:head>
<OperatorPanel lang="en" />

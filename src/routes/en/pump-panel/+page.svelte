<script lang="ts">
  import { browser } from "$app/environment";
  import { PAGES } from "$lib/seo.ts";
  import OperatorPage from "$lib/components/operator/OperatorPage.svelte";
</script>

<!-- The built head comes from hooks.server.ts. -->
<svelte:head>{#if browser}<title>{PAGES["/en/pump-panel"].title}</title>{/if}</svelte:head>
<OperatorPage lang="en" />

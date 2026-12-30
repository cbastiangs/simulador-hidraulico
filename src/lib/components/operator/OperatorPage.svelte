<script lang="ts">
  import { beforeNavigate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { onMount } from "svelte";
  import { OPERATOR_TEXT, type Lang } from "$lib/operator-text.ts";
  import { STANDARD_TRUCK } from "$lib/operator-rig.ts";
  import { wrapScenario } from "../../../model/document.ts";
  import { getWorkspace } from "../../../state/workspace.svelte.ts";
  import { sceneSession, type Screen } from "../../../state/session.svelte.ts";
  import Icon from "../drawer/Icon.svelte";
  import OperatorPanel from "./OperatorPanel.svelte";

  // `Operar` at an address of its own (UX.md §12), for a link or a search. It is
  // the app's own simulation: the lay left here last time, or a truck that has
  // just arrived, and the other screens go on with it.
  let { lang = "es" }: { lang?: Lang } = $props();
  const t = $derived(OPERATOR_TEXT[lang]);
  const workspace = getWorkspace(wrapScenario(STANDARD_TRUCK), null);
  // The built page shows the truck at rest; a visit from the app shows it as it was left.
  if (!workspace.ready) workspace.shutDown();

  onMount(() => {
    if (!workspace.ready) {
      workspace.restore();
      workspace.finishBoot();
    }
    const leaving = () => workspace.persist();
    const hidden = () => { if (document.hidden) workspace.persist(); };
    addEventListener("pagehide", leaving);
    document.addEventListener("visibilitychange", hidden);
    return () => { removeEventListener("pagehide", leaving); document.removeEventListener("visibilitychange", hidden); };
  });
  beforeNavigate(() => workspace.persist());

  const show = (screen: Screen) => { sceneSession.screen = screen; sceneSession.inSpace = false; };
</script>

<main class="app st">
  <header>
    <h1>{t.title}</h1>
    <nav aria-label={t.others}>
      <a class="st-pill" href={resolve("/")} onclick={() => show("lay")}>{t.seeLay}</a>
      <a class="st-pill" href={resolve("/")} onclick={() => show("pump-panel")}>{t.seePump}</a>
    </nav>
    <a class="st-link other" href={resolve(lang === "es" ? "/en/pump-panel" : "/operador")} hreflang={lang === "es" ? "en" : "es"}>{t.other}</a>
  </header>
  {#if workspace.saveTrouble}<p class="st-warn" role="status"><Icon name="warn" /><span>{t.notSaved}</span></p>{/if}
  <OperatorPanel {workspace} {lang} />
</main>

<style>
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; min-height: 62px; padding: 6px max(14px, env(safe-area-inset-right)) 6px max(14px, env(safe-area-inset-left)); border-bottom: 3px solid var(--street-ink); }
  h1 { flex: 1; min-width: 0; margin: 0; font-size: 23px; line-height: 1.1; }
  nav { display: flex; gap: 8px; }
  a { color: inherit; text-decoration: none; }
  nav a { display: inline-flex; align-items: center; }
  .st-warn { margin: 0; padding: 8px 14px; }
  @media (max-width: 640px) { nav { order: 3; width: 100%; } nav a { flex: 1; justify-content: center; } h1 { font-size: 21px; } }
</style>

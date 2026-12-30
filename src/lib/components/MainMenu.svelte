<script lang="ts">
  import type { Snippet } from "svelte";
  import { resolve } from "$app/paths";
  import Icon from "./drawer/Icon.svelte";
  import NinuSignature from "./NinuSignature.svelte";
  import Offline from "./Offline.svelte";

  // The ☰ menu (UX.md §6): over the drawer on a computer, the whole screen on
  // a phone. An entry with › opens a page here; the others close it and run.
  type Entry = { label: string; run: () => unknown; off?: string | boolean; live?: boolean };
  let { open, full, practice, lay, send, bring, reset, help, pumpTable, settings, layText, manual, news, comment, unread, start = "main", name, onName, saveStatus, onClose, redo, scene }: {
    open: boolean;
    /** A phone: fills the screen and holds `Escena y Fuego`. */
    full: boolean;
    /** Null where the header has its button. */
    redo: Entry | null;
    /** Not offered: null. */
    scene: Entry | null;
    practice: Entry[];
    lay: Entry[];
    /** `Compartir`: what leaves with the lay, what brings one in, and starting this one over. */
    send: Entry[];
    bring: Entry[];
    reset: Entry;
    help: Entry[];
    /** `Tabla de bomba`, a page of its own here. */
    pumpTable: Snippet;
    /** `Ajustes`, a page of its own here. */
    settings: Snippet;
    /** The lay as text: to paste one, or to copy this one by hand. */
    layText: Snippet<["copy" | "paste"]>;
    /** `Manual`, a page of `Ayuda`. */
    manual: Snippet;
    /** `Novedades`, a page of `Ayuda`; marked until opened when there is something unread. */
    news: Snippet;
    /** `Enviar comentario`, a page of `Ayuda`. Not offered: null. */
    comment: Snippet | null;
    unread: boolean;
    /** The page it opens at. */
    start?: "main" | "copy" | "manual" | "news";
    name: string;
    onName: (name: string) => void;
    saveStatus: string;
    onClose: () => void;
  } = $props();

  let page = $state<"main" | "share" | "paste" | "copy" | "table" | "settings" | "help" | "manual" | "news" | "comment" | "name">("main");
  const parent = $derived(page === "paste" || page === "copy" ? "share" : page === "manual" || page === "news" || page === "comment" ? "help" : "main");
  let dialog: HTMLDialogElement | undefined = $state();
  let field: HTMLInputElement | undefined = $state();
  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) {
      page = start;
      dialog.showModal();
    } else if (!open && dialog.open) dialog.close();
  });
  $effect(() => field?.select());
  let inside: HTMLDivElement | undefined = $state();
  // Each page starts at its top, wherever the last one was scrolled to.
  $effect(() => {
    void page;
    if (inside) inside.scrollTop = 0;
  });
  function run(entry: Entry) {
    onClose();
    // The dialog closes first, so what opens next takes the focus.
    requestAnimationFrame(entry.run);
  }
  const BACK = { main: "Volver al menú", share: "Volver a Compartir", help: "Volver a Ayuda" };
  const TITLES = { main: "Menú", share: "Compartir", paste: "Pegar tendida", copy: "Copiar tendida", table: "Tabla de bomba", settings: "Ajustes", help: "Ayuda", manual: "Manual", news: "Novedades", comment: "Comentario", name: "Cambiar nombre" };
</script>

{#snippet item(e: Entry)}
  <button type="button" class="st-menu" disabled={!!e.off} onclick={() => run(e)}>
    <span class="text">{e.label}{#if typeof e.off === "string" && e.off}<small>{e.off}</small>{/if}</span>{#if e.live}<span class="live">en marcha</span>{/if}
  </button>
{/snippet}
{#snippet deeper(label: string, to: typeof page, mark = false)}
  <button type="button" class="st-menu" onclick={() => (page = to)}><span class="grow">{label}</span>{#if mark}<span class="live">nuevo</span>{/if} <Icon name="right" size={18} /></button>
{/snippet}

<dialog class="st" class:full bind:this={dialog} aria-labelledby="menu-title" onclose={onClose} onclick={(e) => e.target === dialog && onClose()}>
  <div class="inside" bind:this={inside}>
    <header>
      {#if page !== "main"}<button type="button" class="st-icon back" aria-label={BACK[parent]} onclick={() => (page = parent)}><Icon name="left" size={24} /></button>{/if}
      <h2 id="menu-title">{TITLES[page]}</h2>
      <button type="button" class="st-icon" aria-label="Cerrar el menú" onclick={onClose}><Icon name="close" size={24} /></button>
    </header>
    {#if page === "main"}
      {#if redo}{@render item(redo)}{/if}
      <h3>Practicar y calcular</h3>
      <a class="st-menu" href={resolve("/operador")}>Operar la bomba</a>
      <a class="st-menu" href={resolve("/calculadora")}>Calculadora de presión</a>
      {#if full && scene}{@render item(scene)}{/if}
      {#each practice as e (e.label)}{@render item(e)}{/each}
      <h3>Tendida</h3>
      {#each lay as e (e.label)}{@render item(e)}{/each}
      {@render deeper("Compartir", "share")}
      {@render deeper("Cambiar nombre", "name")}
      <h3>La app</h3>
      {@render deeper("Tabla de bomba", "table")}
      {@render deeper("Ajustes", "settings")}
      {@render deeper("Ayuda", "help", unread)}
    {:else if page === "share"}
      <h3>Enviar</h3>
      {#each send as e (e.label)}{@render item(e)}{/each}
      <h3>Abrir</h3>
      {@render deeper("Pegar tendida", "paste")}
      {#each bring as e (e.label)}{@render item(e)}{/each}
      <h3>Volver al comienzo</h3>
      {@render item(reset)}
      <p>{saveStatus}</p>
    {:else if page === "paste" || page === "copy"}
      {@render layText(page)}
    {:else if page === "table"}
      {@render pumpTable()}
    {:else if page === "settings"}
      {@render settings()}
    {:else if page === "news"}
      {@render news()}
    {:else if page === "comment"}
      {@render comment?.()}
    {:else if page === "manual"}
      {@render manual()}
    {:else if page === "help"}
      {@render deeper("Manual y glosario", "manual")}
      {@render deeper("Novedades", "news", unread)}
      {#each help as e (e.label)}{@render item(e)}{/each}
      {#if comment}{@render deeper("Enviar comentario", "comment")}{/if}
      <a class="st-menu" href={resolve("/acerca-de")}>Métodos y fuentes</a>
      <div class="older"><Offline /><NinuSignature /></div>
    {:else}
      <form onsubmit={(e) => { e.preventDefault(); onClose(); }}>
        <label>Nombre de la tendida<input bind:this={field} type="text" maxlength="80" value={name} oninput={(e) => onName(e.currentTarget.value)} /></label>
        <button type="submit" class="st-pill on">Listo</button>
      </form>
    {/if}
  </div>
</dialog>

<style>
  dialog { position: fixed; inset: 0 0 0 auto; width: 336px; max-width: none; height: 100dvh; max-height: none; margin: 0; padding: 0; border: 0; border-left: 3px solid var(--street-ink); overflow: hidden; }
  dialog.full { inset: 0; width: 100%; border-left: 0; }
  dialog::backdrop { background: rgb(16 33 63 / 0.18); }
  .inside { height: 100%; overflow-y: auto; padding: 14px 20px max(16px, env(safe-area-inset-bottom)); }
  .full .inside { padding: 4px 14px max(14px, env(safe-area-inset-bottom)); }
  header { display: flex; align-items: center; gap: 4px; min-height: 46px; margin-right: -8px; }
  header .back { margin-left: -12px; }
  h2 { flex: 1; margin: 0; font-size: 26px; font-weight: 700; }
  h3 { margin: 12px 0 0; padding-top: 10px; border-top: 2.5px solid var(--street-ink); font-size: 14px; font-weight: 600; }
  .full h3 { margin-top: 7px; padding-top: 8px; }
  .full .st-menu { min-height: 45px; }
  .grow { flex: 1; }
  .text small { display: block; font-size: 14px; font-weight: 500; }
  .st-menu:disabled { opacity: 0.55; }
  .live { padding: 3px 9px; border-radius: 12px; background: var(--street-ink); color: var(--street-sign); font-size: 14px; }
  p { margin: 10px 0 0; font-size: 14px; font-weight: 500; }
  form { display: grid; gap: 14px; justify-items: start; }
  label { display: grid; gap: 6px; width: 100%; font-weight: 600; }
  input { width: 100%; min-height: 48px; padding: 0 12px; border: 3px solid var(--street-ink); border-radius: 4px; background: var(--street-sign); font-size: 17px; font-weight: 600; }
  .older { margin-top: 8px; font-family: var(--font-ui); font-size: 14px; }
</style>

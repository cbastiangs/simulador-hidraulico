<script lang="ts" module>
  // Kept while the app is open, so closing the menu does not lose what was written.
  const draft = $state({ id: "", message: "", contact: "", withLay: true });
</script>

<script lang="ts">
  import { fitsLink, MAX_COMMENT_CHARS, MAX_CONTACT_CHARS, newCommentId, sendComment, type SendResult } from "$lib/comments.ts";
  import Icon from "./drawer/Icon.svelte";

  // `Ayuda › Enviar comentario` (UX.md §6). It says what goes with the comment,
  // and `Enviado` only when the other side answered.
  let { linkOf, onDone }: {
    /** The link that opens the lay on screen. */
    linkOf: () => Promise<string>;
    onDone: () => void;
  } = $props();

  let stage = $state<"writing" | "sending" | SendResult>("writing");
  let copied = $state(false);
  let leftOut = $state(false);
  let thanks: HTMLParagraphElement | undefined = $state();
  $effect(() => thanks?.focus());

  const WHY: Record<Exclude<SendResult, "sent">, string> = {
    offline: "No hay conexión. Tu texto sigue aquí: envíalo cuando vuelva.",
    full: "Hoy llegaron demasiados comentarios. Copia tu texto y envíalo mañana.",
    failed: "No se pudo enviar. Tu texto sigue aquí.",
  };
  const problem = $derived(stage === "writing" || stage === "sending" || stage === "sent" ? null : WHY[stage]);

  async function send(e: SubmitEvent) {
    e.preventDefault();
    if (stage === "sending" || !draft.message.trim()) return;
    stage = "sending";
    copied = false;
    draft.id ||= newCommentId();
    let link: string | null = null;
    if (draft.withLay) {
      // A lay that cannot travel does not stop the comment.
      try { link = await linkOf(); } catch { link = null; }
      if (link && !fitsLink(link)) link = null;
    }
    leftOut = draft.withLay && !link;
    const { id, message, contact } = draft;
    stage = await sendComment({ id, message, contact, link });
    if (stage === "sent") Object.assign(draft, { id: "", message: "", withLay: true });
  }
  /** Another text is another comment. */
  function edited() {
    draft.id = "";
    if (stage !== "sending") stage = "writing";
  }
  async function copy() {
    try { await navigator.clipboard.writeText(draft.message); copied = true; } catch { copied = false; }
  }
</script>

{#if stage === "sent"}
  <p class="thanks" role="status" tabindex="-1" bind:this={thanks}><Icon name="check" size={24} /> Enviado. Gracias.</p>
  {#if leftOut}<p>Tu tendida es muy grande para ir con el comentario, así que fue solo el texto.</p>{/if}
  <button type="button" class="st-pill on" onclick={onDone}>Volver al simulador</button>
{:else}
  <form onsubmit={send}>
    <label>¿Qué pasó o qué falta?
      <textarea rows="5" required maxlength={MAX_COMMENT_CHARS} bind:value={draft.message} oninput={edited} readonly={stage === "sending"} placeholder="Por ejemplo: el caudal de la línea 2 no me cuadra"></textarea>
    </label>
    <label>Cómo respondemos (opcional)
      <input type="text" maxlength={MAX_CONTACT_CHARS} autocomplete="email" bind:value={draft.contact} oninput={edited} readonly={stage === "sending"} placeholder="Correo o celular" />
    </label>
    <label class="check"><input type="checkbox" bind:checked={draft.withLay} onchange={edited} disabled={stage === "sending"} /> Enviar también mi tendida</label>
    <p>Con el comentario van la versión de la app, tu navegador y el tamaño de tu pantalla. Tu nombre no.</p>
    {#if problem}<p class="st-warn" role="alert"><Icon name="warn" size={20} /><span>{problem}</span></p>{/if}
    <div class="actions">
      <button type="submit" class="st-pill on" disabled={stage === "sending" || !draft.message.trim()}>{stage === "sending" ? "Enviando…" : problem ? "Volver a enviar" : "Enviar"}</button>
      {#if problem}<button type="button" class="st-pill" onclick={copy}>{copied ? "Copiado" : "Copiar texto"}</button>{/if}
    </div>
  </form>
{/if}

<style>
  form { display: grid; gap: 14px; }
  label { display: grid; gap: 6px; font-weight: 600; }
  textarea, input[type="text"] { width: 100%; min-height: 48px; padding: 9px 12px; border: 3px solid var(--street-ink); border-radius: 4px; background: var(--street-sign); color: inherit; font: inherit; font-size: 17px; font-weight: 500; }
  textarea { min-height: 132px; resize: vertical; }
  textarea:focus-visible { outline: 3px solid var(--street-water); outline-offset: 2px; }
  ::placeholder { color: color-mix(in srgb, var(--street-ink) 70%, var(--street-sign)); opacity: 1; }
  .check { display: flex; align-items: center; gap: 10px; min-height: 44px; }
  .check input { width: 24px; height: 24px; margin: 0; accent-color: var(--street-ink); }
  p { margin: 0; font-size: 14px; font-weight: 500; }
  .st-warn { font-size: 16px; font-weight: 600; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; }
  .thanks { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; font-size: 21px; font-weight: 700; outline: none; }
  .thanks ~ p { margin-bottom: 14px; font-size: 16px; }
</style>

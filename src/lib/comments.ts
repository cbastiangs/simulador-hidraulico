import { version } from "$app/environment";

/**
 * Comments for the people who make the simulator (ROADMAP.md §10e). The one
 * thing the app sends anywhere, and only when a person presses `Enviar`.
 * Ninu keeps them: it takes no cookie, and answers only whether it arrived.
 */
const COMMENTS_URL: string = import.meta.env.VITE_COMMENTS_URL ?? "https://app.ninuapp.com/api/public/comentarios";
const PATIENCE_MS = 15_000;
/** Longer links are left out rather than cut: half a link opens nothing. */
const MAX_LINK_CHARS = 8_000;

export const MAX_COMMENT_CHARS = 2_000;
export const MAX_CONTACT_CHARS = 120;

/** `id` stays the same while one comment is retried, so it is kept once. */
export type Comment = { id: string; message: string; contact: string; link: string | null };

/** `crypto.randomUUID` needs HTTPS; a local network address has none. */
export function newCommentId(): string {
  const hex = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

export type SendResult = "sent" | "offline" | "full" | "failed";

/** What goes with a comment about the equipment, as the person can read it in the form. */
export function deviceText(): string {
  const { innerWidth: w, innerHeight: h } = window;
  return `${w}×${h}, ${navigator.userAgent}`.slice(0, 300);
}

export const fitsLink = (link: string) => link.length <= MAX_LINK_CHARS;

export async function sendComment({ id, message, contact, link }: Comment): Promise<SendResult> {
  if (!navigator.onLine) return "offline";
  try {
    const answer = await fetch(COMMENTS_URL, {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(PATIENCE_MS),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id, simulator: "hidraulica", message: message.trim(), version, device: deviceText(),
        ...(contact.trim() ? { contact: contact.trim() } : {}),
        ...(link ? { link } : {}),
      }),
    });
    return answer.ok ? "sent" : answer.status === 429 ? "full" : "failed";
  } catch {
    return navigator.onLine ? "failed" : "offline";
  }
}

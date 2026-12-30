import { NewerVersionError, ScenarioError } from "$hydraulics/scenario.ts";
import { parseDocument, portableDocument, type AppDocument } from "../model/document.ts";

/**
 * Copy, paste and share links (ROADMAP §10e item 2, UX.md §4 "One Escenario
 * menu"). The scenario document is the only thing that travels: the lay,
 * its method, floor height, fittings mode and optional exercise, never guesses or Vista
 * settings (owner, 2026-10-18). Whatever comes in passes `parseDocument`,
 * the same gate as the presets.
 *
 * A link carries the document in the URL's fragment, so it never reaches a
 * server and works offline: `#e=` deflate-raw then base64url (short enough
 * for a chat message), or `#j=` plain base64url JSON where the browser has
 * no CompressionStream.
 */

export const toText = (scenario: AppDocument) => JSON.stringify(portableDocument(scenario), null, 2);

/** A document's JSON may not exceed this many UTF-8 bytes, by link, paste or file. */
export const MAX_DOCUMENT_BYTES = 1_000_000;
/** Raw pasted text may be padded with whitespace or wrapped JSON, so allow a little more. */
export const MAX_TEXT_CHARS = 2_000_000;
/** Base64url expands bytes by 4/3; leave room for a fragment prefix. */
export const MAX_FRAGMENT_CHARS = 1_500_000;

const tooLarge = () => new ShareError("La tendida supera el tamaño máximo de 1 MB.");

const toBase64Url = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromBase64Url = (text: string) => {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, maxBytes = MAX_DOCUMENT_BYTES) {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw tooLarge();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** The fragment that rebuilds this scenario, without the "#". */
export async function fragmentOf(scenario: AppDocument): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(portableDocument(scenario)));
  if (json.byteLength > MAX_DOCUMENT_BYTES) throw tooLarge();
  if (typeof CompressionStream === "undefined") return `j=${toBase64Url(json)}`;
  return `e=${toBase64Url(await pipe(json, new CompressionStream("deflate-raw"), MAX_DOCUMENT_BYTES * 2))}`;
}

/** The same without compression, which needs no waiting: for the links written into the built pages. */
export const plainFragmentOf = (doc: AppDocument): string => `j=${toBase64Url(new TextEncoder().encode(JSON.stringify(portableDocument(doc))))}`;

export async function linkOf(scenario: AppDocument, base: string): Promise<string> {
  return `${base.split("#")[0]}#${await fragmentOf(scenario)}`;
}

/** Why a pasted text or a link can't be opened, for the person. */
export class ShareError extends Error {}

/** The scenario in a link's fragment ("#e=…", "#j=…"), or null when the fragment carries none. */
export async function fromFragment(fragment: string): Promise<AppDocument | null> {
  if (fragment.length > MAX_FRAGMENT_CHARS + 16) throw tooLarge();
  const m = /(?:^#?|&)([ej])=([A-Za-z0-9_-]+)/.exec(fragment);
  if (!m) return null;
  if (m[2].length > MAX_FRAGMENT_CHARS) throw tooLarge();
  let json: string;
  try {
    const bytes = fromBase64Url(m[2]);
    if (m[1] === "j" && bytes.byteLength > MAX_DOCUMENT_BYTES) throw tooLarge();
    if (m[1] === "e" && typeof DecompressionStream === "undefined") throw new ShareError("Este navegador no puede abrir enlaces comprimidos.");
    json = new TextDecoder().decode(m[1] === "e" ? await pipe(bytes, new DecompressionStream("deflate-raw")) : bytes);
  } catch (error) {
    if (error instanceof ShareError) throw error;
    throw new ShareError("El enlace está incompleto o dañado.");
  }
  return fromJson(json);
}

function fromJson(json: string): AppDocument {
  if (json.length > MAX_TEXT_CHARS || new TextEncoder().encode(json).byteLength > MAX_DOCUMENT_BYTES) throw tooLarge();
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new ShareError("No es una tendida: el texto está incompleto o dañado.");
  }
  try {
    return parseDocument(value);
  } catch (error) {
    // The parser's wording is the engine's (English); the person gets the field it stopped at.
    if (error instanceof NewerVersionError) {
      throw new ShareError("Esta tendida se hizo con una versión más nueva del simulador: actualiza la página para abrirla.");
    }
    if (error instanceof ScenarioError) {
      throw new ShareError(error.path === "schema" ? "No es una tendida del simulador." : `La tendida no es válida: revisa «${error.path}».`);
    }
    throw error;
  }
}

/** A pasted text: the scenario's JSON, or a link to one. */
export async function fromText(text: string): Promise<AppDocument> {
  const t = text.trim();
  if (!t) throw new ShareError("No hay nada que pegar.");
  if (t.length > MAX_TEXT_CHARS) throw tooLarge();
  if (t.startsWith("{")) return fromJson(t);
  const hash = t.indexOf("#");
  const scenario = hash >= 0 ? await fromFragment(t.slice(hash)) : null;
  if (!scenario) throw new ShareError("No es una tendida: pega el texto copiado o un enlace del simulador.");
  return scenario;
}

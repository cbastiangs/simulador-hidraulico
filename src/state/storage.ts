import { parseDocument, portableDocument, type AppDocument } from "../model/document.ts";

export type StorageFormat = "text" | "json";
export type StorageAdapter = Pick<Storage, "getItem" | "setItem">;

export const STORAGE_KEYS = {
  working: { key: "simulador.working.v1", format: "json" },
  library: { key: "simulador.library.v1", format: "json" },
  apparatus: { key: "simulador.apparatus.v1", format: "json" },
  units: { key: "view.units.v1", format: "json" },
  controls: { key: "view.controls", format: "text" },
  compare: { key: "view.compare", format: "text" },
  gauges: { key: "view.gauges", format: "text" },
  hoseScale: { key: "view.hose-scale", format: "text" },
  theme: { key: "view.theme", format: "text" },
  releasesSeen: { key: "novedades.seen.v1", format: "text" },
  tourSeen: { key: "tour.seen", format: "text" },
} as const satisfies Record<string, { key: string; format: StorageFormat }>;

export type StorageKey = keyof typeof STORAGE_KEYS;
type KeysWithFormat<F extends StorageFormat> = {
  [K in StorageKey]: (typeof STORAGE_KEYS)[K]["format"] extends F ? K : never;
}[StorageKey];
export type JsonStorageKey = KeysWithFormat<"json">;
export type TextStorageKey = KeysWithFormat<"text">;

export type StorageErrorCode = "access" | "decode";

export class StorageError extends Error {
  readonly code: StorageErrorCode;
  readonly key: StorageKey;

  constructor(code: StorageErrorCode, key: StorageKey, cause?: unknown) {
    super(
      code === "access"
        ? `No se pudo acceder al almacenamiento del navegador (${STORAGE_KEYS[key].key})`
        : `No se pudo leer ${STORAGE_KEYS[key].key}`,
      cause === undefined ? undefined : { cause },
    );
    this.name = "StorageError";
    this.code = code;
    this.key = key;
  }
}

function adapter(key: StorageKey, storage?: StorageAdapter): StorageAdapter {
  if (storage) return storage;
  try {
    if (typeof localStorage === "undefined") throw new Error("localStorage is unavailable");
    return localStorage;
  } catch (cause) {
    throw new StorageError("access", key, cause);
  }
}

function read(key: StorageKey, storage?: StorageAdapter): string | null {
  try {
    return adapter(key, storage).getItem(STORAGE_KEYS[key].key);
  } catch (cause) {
    throw cause instanceof StorageError ? cause : new StorageError("access", key, cause);
  }
}

function write(key: StorageKey, value: string, storage?: StorageAdapter): void {
  try {
    adapter(key, storage).setItem(STORAGE_KEYS[key].key, value);
  } catch (cause) {
    throw cause instanceof StorageError ? cause : new StorageError("access", key, cause);
  }
}

export function readText(key: TextStorageKey, storage?: StorageAdapter): string | null {
  return read(key, storage);
}

export function writeText(key: TextStorageKey, value: string, storage?: StorageAdapter): void {
  write(key, value, storage);
}

function decode<T>(key: JsonStorageKey, text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch (cause) {
    throw new StorageError("decode", key, cause);
  }
}

export function readJson<T = unknown>(key: JsonStorageKey, storage?: StorageAdapter): T | null {
  const text = read(key, storage);
  return text === null || text === "" ? null : decode<T>(key, text);
}

export function writeJson(key: JsonStorageKey, value: unknown, storage?: StorageAdapter): void {
  write(key, JSON.stringify(value), storage);
}

/** Runs when another tab changes what is kept under a key; the answer stops it. */
export function onOtherTab(key: StorageKey, run: () => void): () => void {
  // A null key is a browser that was emptied.
  const heard = (event: StorageEvent) => void ((event.key === null || event.key === STORAGE_KEYS[key].key) && run());
  addEventListener("storage", heard);
  return () => removeEventListener("storage", heard);
}

export function readWorking(storage?: StorageAdapter): AppDocument | null {
  const text = read("working", storage);
  return text === null || text === "" ? null : parseDocument(decode("working", text));
}

/** The stored lay as it is, for one that cannot be read. */
export const workingText = (storage?: StorageAdapter): string | null => read("working", storage);

export function forgetWorking(storage?: StorageAdapter): void {
  write("working", "", storage);
}

export function saveWorking(doc: AppDocument, storage?: StorageAdapter): void {
  writeJson("working", portableDocument(parseDocument(doc)), storage);
}

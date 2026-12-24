import { portableDocument, type AppDocument } from "../model/document.ts";
import {
  parseLibraryRows,
  serializeLibraryRows,
  type LibrarySnapshot,
  type QuarantinedRow,
  type SavedLay,
} from "../model/library.ts";
import { readJson, writeJson } from "../state/storage.ts";

export { readWorking as workingLay, saveWorking } from "../state/storage.ts";
export type { LibrarySnapshot, QuarantinedRow, SavedLay };

/** Parse persisted saved-library rows individually, quarantining bad rows without losing valid ones. */
export function readLibraryDetailed(): LibrarySnapshot {
  const raw = readJson<unknown>("library");
  return parseLibraryRows(raw);
}

/** Returns valid saved lays (throwing only on container-level corruption). */
export function readLibrary(): SavedLay[] {
  return readLibraryDetailed().rows;
}

/** Writes valid saved lays while preserving any quarantined raw entries unless explicitly cleared. */
export function writeLibrary(
  rows: readonly SavedLay[],
  preservedQuarantined: readonly QuarantinedRow[] = [],
) {
  writeJson("library", serializeLibraryRows(rows, preservedQuarantined));
}

export function downloadJson(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadScenario(scenario: AppDocument) {
  downloadJson(
    JSON.stringify(portableDocument(scenario), null, 2),
    `${scenario.scenario.name.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 80) || "tendida"}.json`,
  );
}

export function downloadQuarantinedRows(quarantined: readonly QuarantinedRow[]) {
  const payload = quarantined.map((q) => ({ index: q.index, reason: q.reason, raw: q.raw }));
  downloadJson(JSON.stringify(payload, null, 2), "mis-lineas-cuarentena.json");
}

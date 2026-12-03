import { parseDocument, portableDocument, type AppDocument } from "../model/document.ts";
import { readJson, writeJson } from "../state/storage.ts";

export { readWorking as workingLay, saveWorking } from "../state/storage.ts";

export type SavedLay = { id: string; name: string; updatedAt: string; scenario: AppDocument };

/** Parse all persisted documents at the boundary, just like shared links. */
export function readLibrary(): SavedLay[] {
  const rows = readJson<Record<string, unknown>[]>("library");
  if (!rows) return [];
  if (!Array.isArray(rows)) throw new Error("Invalid local library");
  return rows.map(row => {
    if (!row || typeof row.id !== "string" || typeof row.name !== "string" || typeof row.updatedAt !== "string") throw new Error("Invalid saved lay");
    return { id: row.id, name: row.name, updatedAt: row.updatedAt, scenario: parseDocument(row.scenario) };
  });
}
export function writeLibrary(rows: SavedLay[]) { writeJson("library", rows); }
export function downloadScenario(scenario: AppDocument) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(portableDocument(scenario), null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${scenario.scenario.name.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 80) || "escenario"}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

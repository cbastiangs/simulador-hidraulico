import { parseDocument, type AppDocument } from "./document.ts";

export type SavedLay = {
  id: string;
  name: string;
  updatedAt: string;
  scenario: AppDocument;
};

export type QuarantinedRow = {
  index: number;
  raw: unknown;
  reason: string;
  label: string | null;
};

export type LibrarySnapshot = {
  rows: SavedLay[];
  quarantined: QuarantinedRow[];
};

/**
 * Parses persisted saved-library rows individually so one corrupt or newer-version
 * entry never hides valid saved lays, while preserving unreadable raw entries for
 * quarantine rather than silently overwriting them.
 */
export function parseLibraryRows(raw: unknown): LibrarySnapshot {
  if (raw === null || raw === undefined) return { rows: [], quarantined: [] };
  if (!Array.isArray(raw)) throw new Error("Invalid local library container");

  const rows: SavedLay[] = [];
  const quarantined: QuarantinedRow[] = [];

  for (let index = 0; index < raw.length; index++) {
    const entry = raw[index];
    const obj = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : null;
    const label = obj && typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : null;

    if (
      !obj ||
      typeof obj.id !== "string" ||
      typeof obj.name !== "string" ||
      typeof obj.updatedAt !== "string"
    ) {
      quarantined.push({ index, raw: entry, reason: "invalid-metadata", label });
      continue;
    }

    try {
      const scenario = parseDocument(obj.scenario);
      rows.push({ id: obj.id, name: obj.name, updatedAt: obj.updatedAt, scenario });
    } catch (error) {
      const reason = error instanceof Error && error.message ? error.message : "invalid-document";
      quarantined.push({ index, raw: entry, reason, label });
    }
  }

  return { rows, quarantined };
}

/**
 * Serializes valid rows together with any quarantined raw rows so saving or editing
 * valid entries never destroys unreadable rows without explicit user action.
 */
export function serializeLibraryRows(
  rows: readonly SavedLay[],
  preservedQuarantined: readonly QuarantinedRow[] = [],
): unknown[] {
  return [...rows, ...preservedQuarantined.map((q) => q.raw)];
}

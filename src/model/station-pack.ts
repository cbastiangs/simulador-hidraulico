import { parseDocument, type AppDocument } from "./document.ts";

/**
 * Portable Station Equipment Pack codec (Act III.3, TARGET-PLAN.md).
 * Single-file offline JSON bundle allowing a fire company or academy to share
 * curated lays and training scenarios. Every bundled document passes strictly
 * through `parseDocument` at the boundary.
 */

export const STATION_PACK_SCHEMA = "simulador-hidraulico/station-pack";
export const STATION_PACK_VERSION = 1;
export const MAX_STATION_PACK_LAYS = 50;
export const MAX_STATION_PACK_BYTES = 1_000_000;

export type StationPack = {
  schema: typeof STATION_PACK_SCHEMA;
  version: typeof STATION_PACK_VERSION;
  stationName: string;
  exportedAt: string;
  notes?: string;
  lays: AppDocument[];
};

export type StationPackParseResult =
  | { ok: true; pack: StationPack }
  | { ok: false; reason: "invalid-json" | "wrong-schema" | "newer-version" | "invalid-pack" | "too-large" | "invalid-lay"; detail: string };

export function createStationPack(params: {
  stationName: string;
  notes?: string;
  lays: AppDocument[];
  exportedAt?: string;
}): StationPack {
  const stationName = params.stationName.trim() || "Compañía de Bomberos";
  const lays = params.lays.slice(0, MAX_STATION_PACK_LAYS);
  return {
    schema: STATION_PACK_SCHEMA,
    version: STATION_PACK_VERSION,
    stationName,
    exportedAt: params.exportedAt ?? new Date().toISOString().slice(0, 10),
    ...(params.notes?.trim() ? { notes: params.notes.trim().slice(0, 300) } : {}),
    lays,
  };
}

export function serializeStationPack(pack: StationPack): string {
  return JSON.stringify(pack, null, 2);
}

export function parseStationPack(rawText: string): StationPackParseResult {
  if (rawText.length > MAX_STATION_PACK_BYTES) {
    return { ok: false, reason: "too-large", detail: "Pack exceeds 1 MB limit" };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    return { ok: false, reason: "invalid-json", detail: "Malformed JSON" };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, reason: "wrong-schema", detail: "Expected JSON object" };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schema !== STATION_PACK_SCHEMA) {
    return { ok: false, reason: "wrong-schema", detail: "Unrecognized station pack schema" };
  }
  if (typeof obj.version !== "number" || !Number.isInteger(obj.version) || obj.version < 1) {
    return { ok: false, reason: "invalid-pack", detail: "Invalid pack version" };
  }
  if (obj.version > STATION_PACK_VERSION) {
    return { ok: false, reason: "newer-version", detail: `Pack version ${obj.version} is newer than supported v${STATION_PACK_VERSION}` };
  }
  if (typeof obj.stationName !== "string" || !obj.stationName.trim()) {
    return { ok: false, reason: "invalid-pack", detail: "Missing stationName" };
  }
  if (!Array.isArray(obj.lays) || obj.lays.length === 0) {
    return { ok: false, reason: "invalid-pack", detail: "Pack contains no lays" };
  }
  if (obj.lays.length > MAX_STATION_PACK_LAYS) {
    return { ok: false, reason: "too-large", detail: `Pack exceeds ${MAX_STATION_PACK_LAYS} lays` };
  }

  const lays: AppDocument[] = [];
  for (let i = 0; i < obj.lays.length; i++) {
    try {
      lays.push(parseDocument(obj.lays[i]));
    } catch (err) {
      return {
        ok: false,
        reason: "invalid-lay",
        detail: `Lay #${i + 1} failed validation: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  return {
    ok: true,
    pack: {
      schema: STATION_PACK_SCHEMA,
      version: STATION_PACK_VERSION,
      stationName: obj.stationName.trim().slice(0, 80),
      exportedAt: typeof obj.exportedAt === "string" ? obj.exportedAt.slice(0, 32) : "",
      ...(typeof obj.notes === "string" && obj.notes.trim() ? { notes: obj.notes.trim().slice(0, 300) } : {}),
      lays,
    },
  };
}

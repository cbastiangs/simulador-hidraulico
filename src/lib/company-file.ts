import { layKey, type AppDocument } from "../model/document.ts";
import {
  createStationPack,
  MAX_STATION_PACK_BYTES,
  MAX_STATION_PACK_LAYS,
  parseStationPack,
  serializeStationPack,
  STATION_PACK_SCHEMA,
} from "../model/station-pack.ts";
import { changeLibrary, downloadJson, readLibraryDetailed, type SavedLay } from "./library.ts";

/** What went wrong, in words for the screen. */
export class CompanyFileError extends Error {}

const DEFAULT_NAME = "Compañía de Bomberos";

/** Saves the lay on the street and those of `Mis tendidas` in one file. */
export function saveAllLays(active: AppDocument): { saved: number; total: number } {
  let rows;
  try {
    rows = readLibraryDetailed().rows;
  } catch {
    throw new CompanyFileError("No se guardó el archivo: no se pudo leer «Mis tendidas» en este navegador.");
  }
  // Saved copies of one lay go once.
  const all = [...new Map([active, ...rows.map((r) => r.scenario)].map((doc) => [layKey(doc), doc])).values()];
  const pack = createStationPack({ stationName: DEFAULT_NAME, lays: all });
  const text = serializeStationPack(pack);
  if (text.length > MAX_STATION_PACK_BYTES) throw new CompanyFileError("No se guardó el archivo: juntas, tus tendidas pasan de 1 MB.");
  downloadJson(text, "tendidas.pack.json");
  return { saved: pack.lays.length, total: all.length };
}

export const isCompanyFile = (raw: unknown) =>
  !!raw && typeof raw === "object" && (raw as { schema?: unknown }).schema === STATION_PACK_SCHEMA;

/** Adds a file's lays to `Mis tendidas`, before those already there; one that is there with the same name is not doubled. */
export function addCompanyFile(text: string): { lays: AppDocument[]; added: number } {
  const parsed = parseStationPack(text);
  if (!parsed.ok) {
    throw new CompanyFileError({
      "newer-version": "No se pudo abrir: el archivo es de una versión más nueva del simulador.",
      "too-large": `No se pudo abrir: el archivo pasa de ${MAX_STATION_PACK_LAYS} tendidas o de 1 MB.`,
      "invalid-lay": "No se pudo abrir: una de las tendidas del archivo está dañada. No se guardó ninguna.",
      "invalid-json": "No se pudo abrir: el archivo está dañado.",
      "wrong-schema": "No se pudo abrir: el archivo está dañado.",
      "invalid-pack": "No se pudo abrir: el archivo está dañado.",
    }[parsed.reason]);
  }
  const { lays, stationName } = parsed.pack;
  // Files saved before 2026-12-24 carry the company's name.
  const from = stationName === DEFAULT_NAME ? "" : `${stationName} · `;
  try {
    const updatedAt = new Date().toISOString();
    const same = (row: SavedLay) => `${row.name}\n${layKey(row.scenario)}`;
    let added: SavedLay[] = [];
    const all = lays.map((doc, i) => ({ id: `pack-${Date.now()}-${i}`, name: `${from}${doc.scenario.name}`, updatedAt, scenario: doc }));
    changeLibrary((list) => {
      const known = new Set(list.rows.map(same));
      added = all.filter((row) => !known.has(same(row)));
      return { ...list, rows: [...added, ...list.rows] };
    });
    return { lays, added: added.length };
  } catch {
    throw new CompanyFileError("No se pudieron guardar en «Mis tendidas»: el navegador no lo permite o no tiene espacio.");
  }
}

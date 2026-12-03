import { readJson, writeJson } from "../state/storage.ts";
import generic from "../../data/apparatus/generic.json";
import m11_5 from "../../data/apparatus/m11-5.json";
import { parseApparatus, type Apparatus } from "../model/commands/apparatus.ts";

export const M11_5_APPARATUS = parseApparatus(m11_5);
export const BUILTIN_APPARATUS = [parseApparatus(generic), M11_5_APPARATUS];
export function readApparatus(): Apparatus[] {
  const rows = readJson<unknown[]>("apparatus");
  if (rows === null) return [];
  if (!Array.isArray(rows)) throw new Error("Invalid apparatus library");
  const profiles = rows.map(parseApparatus);
  const ids = profiles.map(p => p.id);
  if (new Set(ids).size !== ids.length || ids.some(id => BUILTIN_APPARATUS.some(p => p.id === id))) throw new Error("Duplicate apparatus identity");
  return profiles;
}
export function writeApparatus(rows: Apparatus[]) {
  const profiles = rows.map(parseApparatus);
  // A stored library this build cannot read is preserved, never overwritten.
  readApparatus();
  writeJson("apparatus", profiles);
}

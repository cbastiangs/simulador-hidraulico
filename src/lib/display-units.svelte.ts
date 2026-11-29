import { psiToBar, barToPsi, gpmToLitersPerMinute, litersPerMinuteToGpm, metersToFeet, feetToMeters } from "$hydraulics/units.ts";
import { preferenceStatus, setUnit, unitPrefs, type UnitPreferences } from "../state/prefs.svelte.ts";

const format = (n: number | null | undefined, convert: (n: number) => number, digits: number) =>
  n == null || !Number.isFinite(n) ? "—" : convert(n).toFixed(digits);

/** All inputs/outputs of the app's edit/solve boundary remain in station units. */
export const u = {
  get pressure() { return unitPrefs.pressure; },
  get flow() { return unitPrefs.flow; },
  get length() { return unitPrefs.length; },
  get error() { return preferenceStatus.error; },
  set<K extends keyof UnitPreferences>(key: K, value: UnitPreferences[K]) {
    setUnit(key, value);
  },
  unit(unit: string) { return unit === "psi" ? unitPrefs.pressure : unit === "gpm" ? unitPrefs.flow : unit === "m" ? unitPrefs.length : unit; },
  to(value: number, unit: string) {
    return unit === "psi" && unitPrefs.pressure === "bar" ? psiToBar(value)
      : unit === "gpm" && unitPrefs.flow === "L/min" ? gpmToLitersPerMinute(value)
      : unit === "m" && unitPrefs.length === "ft" ? metersToFeet(value) : value;
  },
  from(value: number, unit: string) {
    return unit === "psi" && unitPrefs.pressure === "bar" ? barToPsi(value)
      : unit === "gpm" && unitPrefs.flow === "L/min" ? litersPerMinuteToGpm(value)
      : unit === "m" && unitPrefs.length === "ft" ? feetToMeters(value) : value;
  },
  p(n: number | null | undefined, digits = 1): string { return format(n, v => u.to(v, "psi"), unitPrefs.pressure === "bar" ? Math.max(2, digits) : digits); },
  q(n: number | null | undefined, digits = 1): string { return format(n, v => u.to(v, "gpm"), digits); },
  l(n: number | null | undefined, digits = 1): string { return format(n, v => u.to(v, "m"), unitPrefs.length === "ft" ? Math.max(1, digits) : digits); },
};

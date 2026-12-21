// Per-browser preferences (ARCHITECTURE.md §5.5): display units, how equipment
// is worked and the view choices shared by more than one component. The
// document never holds them; state/storage.ts is the only key registry.

import { METHODS, type MethodId } from "../hydraulics/references.ts";
import { readJson, readText, writeJson, writeText, StorageError } from "./storage.ts";

export type PressureUnit = "psi" | "bar";
export type FlowUnit = "gpm" | "L/min";
export type LengthUnit = "m" | "ft";
export type UnitPreferences = { pressure: PressureUnit; flow: FlowUnit; length: LengthUnit };

/** How equipment is worked: drawn as equipment (Operate, Close-up) or with plain fields and buttons. Both are complete. */
export type ControlStyle = "drawn" | "plain";
export type ViewPreferenceKey = "gauges" | "scale";
export type ThemePreference = "auto" | "light" | "dark";

const DEFAULT_UNITS: UnitPreferences = { pressure: "psi", flow: "gpm", length: "m" };
const DEFAULT_COMPARE: MethodId = "cgbvp-2019";
const METHOD_IDS = Object.keys(METHODS) as MethodId[];

const WRITE_ERROR = "El cambio se aplica para esta visita, pero no se pudo guardar en el navegador.";
const CORRUPT_UNITS = "Las preferencias de unidades guardadas están dañadas: se usan los valores predeterminados y no se sobrescribirán.";

function loadUnits(): { value: UnitPreferences; corrupt: boolean } {
  try {
    const stored = readJson<unknown>("units");
    if (stored === null) return { value: { ...DEFAULT_UNITS }, corrupt: false };
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
      return { value: { ...DEFAULT_UNITS }, corrupt: true };
    }
    const p = stored as Partial<UnitPreferences>;
    return {
      value: {
        pressure: p.pressure === "bar" ? "bar" : "psi",
        flow: p.flow === "L/min" ? "L/min" : "gpm",
        length: p.length === "ft" ? "ft" : "m",
      },
      corrupt: false,
    };
  } catch (error) {
    return { value: { ...DEFAULT_UNITS }, corrupt: error instanceof StorageError && error.code === "decode" };
  }
}

function loadControls(): ControlStyle {
  try {
    return readText("controls") === "plain" ? "plain" : "drawn";
  } catch {
    return "drawn";
  }
}

function loadCompare(): MethodId | null {
  try {
    const stored = readText("compare");
    if (stored === null) return DEFAULT_COMPARE;
    if (stored === "none") return null;
    return METHOD_IDS.includes(stored as MethodId) ? (stored as MethodId) : DEFAULT_COMPARE;
  } catch {
    return DEFAULT_COMPARE;
  }
}

function loadGauges(): boolean {
  try {
    return readText("gauges") !== "off";
  } catch {
    return true;
  }
}

function loadScale(): boolean {
  try {
    return readText("hoseScale") !== "false";
  } catch {
    return true;
  }
}

function loadTheme(): ThemePreference {
  try {
    const stored = readText("theme");
    return stored === "light" || stored === "dark" ? stored : "auto";
  } catch {
    return "auto";
  }
}

export function applyTheme(theme: ThemePreference) {
  if (typeof document === "undefined") return;
  if (theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

const loadedUnits = loadUnits();
const units = $state(loadedUnits.value);
const corrupt = { units: loadedUnits.corrupt };
const view = $state({
  compareId: loadCompare(),
  showGauges: loadGauges(),
  trueScale: loadScale(),
  theme: loadTheme(),
});

/** A failed write never rolls back the choice: it applies for this visit. */
export const preferenceStatus = $state({ error: loadedUnits.corrupt ? CORRUPT_UNITS : "" });

function succeeded() {
  preferenceStatus.error = corrupt.units ? CORRUPT_UNITS : "";
}

function persist(write: () => void) {
  try {
    write();
    succeeded();
  } catch {
    preferenceStatus.error = WRITE_ERROR;
  }
}

export const unitPrefs = {
  get pressure(): PressureUnit { return units.pressure; },
  get flow(): FlowUnit { return units.flow; },
  get length(): LengthUnit { return units.length; },
};

export function setUnit<K extends keyof UnitPreferences>(key: K, value: UnitPreferences[K]) {
  units[key] = value;
  if (corrupt.units) {
    preferenceStatus.error = CORRUPT_UNITS;
    return;
  }
  try {
    // A payload this build cannot decode or read is preserved, never overwritten.
    const stored = readJson<unknown>("units");
    if (stored !== null && (!stored || typeof stored !== "object" || Array.isArray(stored))) {
      corrupt.units = true;
      preferenceStatus.error = CORRUPT_UNITS;
      return;
    }
    writeJson("units", { ...units });
    succeeded();
  } catch (error) {
    if (error instanceof StorageError && error.code === "decode") {
      corrupt.units = true;
      preferenceStatus.error = CORRUPT_UNITS;
    } else {
      preferenceStatus.error = WRITE_ERROR;
    }
  }
}

/** The control style JunctionPanel and Inspector read. */
export const prefs = $state({ controls: loadControls() });

export function setControls(style: ControlStyle) {
  prefs.controls = style;
  persist(() => writeText("controls", style));
}

/** The second method solved beside the first, or none; a view choice, never part of the document (D5). */
export const viewPrefs = {
  get compareId(): MethodId | null { return view.compareId; },
  get showGauges(): boolean { return view.showGauges; },
  get trueScale(): boolean { return view.trueScale; },
  get theme(): ThemePreference { return view.theme; },
};

export function setTheme(next: ThemePreference) {
  view.theme = next;
  applyTheme(next);
  persist(() => writeText("theme", next));
}

export function setCompare(id: MethodId | null) {
  view.compareId = id;
  persist(() => writeText("compare", id ?? "none"));
}

export function setViewPreference(key: ViewPreferenceKey, on: boolean) {
  if (key === "gauges") {
    view.showGauges = on;
    persist(() => writeText("gauges", on ? "on" : "off"));
  } else {
    view.trueScale = on;
    persist(() => writeText("hoseScale", String(on)));
  }
}

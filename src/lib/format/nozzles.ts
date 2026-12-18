import type { NozzleSpec } from "../../hydraulics/catalog.ts";

/**
 * The built-in nozzle specs' Spanish names, keyed by catalog id. The engine
 * catalog keeps data and provenance only; the screen's wording lives here, so
 * a label never becomes part of the hydraulic model.
 */
export const NOZZLE_LABELS = {
  "TFT-GF3C2S": "TFT G-Force GF3C2S · 100 psi",
  "TFT-GF3D2S": "TFT G-Force GF3D2S · 75 psi",
  "AKR-17204001": "Akron Turbojet 1720 · 100 psi",
  "AKR-48634028": "Akron Assault 48634028 · 175 gpm / 50 psi",
  "AKR-1723P": "Akron Mid-Range Turbojet 1723P · 100 psi",
  "PRO-368": "Protek 368 · 100 psi",
  "MAF-SS402": "MAFCO SS402 · 100 psi",
  "combination-selectable": "Pitón combinado, selector 30/60/95/125 gpm @ 100 psi",
  "fog-100": "Pitón combinado, caudal único 100 gpm @ 100 psi",
  "fog-150": "Pitón combinado, caudal único 150 gpm @ 100 psi",
  "fog-250": "Pitón combinado, caudal único 250 gpm @ 100 psi",
  "fog-auto-100": "Pitón automático 60–150 gpm @ 100 psi (genérico)",
  "fog-auto-75": "Pitón automático baja presión 60–150 gpm @ 75 psi (genérico)",
  "fog-auto-250": "Pitón automático 2½″ · 70–250 gpm @ 100 psi (genérico)",
  "AKR-439-15-16": "Akron 439 · boquilla 15/16″",
  "AKR-2393-1-1-8": "Akron 2393 · boquilla 1⅛″",
  "smooth-bore-7-8": "Chorro sólido, boquilla 7/8″ @ 50 psi",
  "smooth-bore-15-16": "Chorro sólido, boquilla 15/16″ @ 50 psi",
  "smooth-bore-1": "Chorro sólido, boquilla 1″ @ 50 psi",
  "smooth-bore-1-1-8": "Chorro sólido, boquilla 1⅛″ @ 50 psi",
  "open-end": "Sin pitón: el agua sale por el acople de la manguera",
} as const satisfies Record<string, string>;

export type NozzleSpecId = keyof typeof NOZZLE_LABELS;

/** The spec's on-screen name; undefined when the catalog does not know the id. */
export function labelOfSpec(id: NozzleSpec["id"]): string | undefined {
  return Object.hasOwn(NOZZLE_LABELS, id) ? NOZZLE_LABELS[id as NozzleSpecId] : undefined;
}

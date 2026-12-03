import { METERS_PER_FOOT } from "./units.ts";

/**
 * The published constants the calculations rest on. Each value names where it
 * comes from; a value nobody can trace does not belong here.
 *
 * The CGBVP manual (p. 39) and the Colorado DFPC chart (p. 2) print the same
 * friction coefficients for the sizes both list, so the hose table needs no
 * choice of standard. The Colorado chart reproduces the US driver/operator
 * (IFSTA) training table; the IFSTA handbook itself has not been read
 * (MODEL.md §3.1, §9). These are generic training values: a C measured for
 * the station's own hose is better evidence. The two part ways on
 * elevation: see METHODS.
 */

export type Source = {
  title: string;
  publisher: string;
  published: string;
  /** Absent when the document is not openly published. */
  url?: string;
};

export const SOURCES = {
  /** Reviewed in docs/manual-summaries/hydraulics/. */
  cgbvpManual2019: {
    title: "Curso de Hidráulica aplicada a la lucha contra incendios, 4.ª versión",
    publisher: "CGBVP, Dirección General de Formación Académica",
    published: "2019-08",
  },
  coloradoPumperChart: {
    title: "Driver/Operator Pumper chart",
    publisher: "Colorado Division of Fire Prevention and Control",
    published: "2020-01",
    url: "https://cdpsdocs.state.co.us/dfpc/Website2.0/Sections/PQUAT/Proctor/DOPumper%20Chart%20Jan%202020.pdf",
  },
  tftGf3c2s: {
    title: "G-Force GF3C2S",
    publisher: "Task Force Tips",
    published: "read 2026-10-24",
    url: "https://tft.com/product/gf3c2s/",
  },
  tftGf3d2s: {
    title: "G-Force GF3D2S",
    publisher: "Task Force Tips",
    published: "read 2026-10-24",
    url: "https://tft.com/product/gf3d2s/",
  },
  akron439: {
    title: "Dual Stacked Tips · Style 439",
    publisher: "Akron Brass",
    published: "read 2026-11-25",
    url: "https://www.akronbrass.com/dual-stacked-tips",
  },
  akron2393: {
    title: "Axial Playpipe with Stacked Tips · Style 2393",
    publisher: "Akron Brass",
    published: "read 2026-11-25",
    url: "https://www.akronbrass.com/axial-playpipe-with-stacked-tips",
  },
  akron1720: {
    title: "Turbojet 1720 / 17204001",
    publisher: "Akron Brass",
    published: "read 2026-10-24",
    url: "https://www.akronbrass.com/turbojet-nozzle-100psi",
  },
  akron48634028: {
    title: "Assault 48634028 · 175 gpm @ 50 psi",
    publisher: "Akron Brass",
    published: "read 2026-10-24",
    url: "https://www.akronbrass.com/mid-range-assault-nozzle-175gpm-50psi",
  },
  akron1723p: {
    title: "Mid-Range Turbojet 1723P",
    publisher: "Akron Brass",
    published: "read 2026-10-21",
    url: "https://www.akronbrass.com/mid-range-turbojetr-nozzle-with-pistol-grip",
  },
  protek368: {
    title: "Style 368 selectable gallonage nozzle",
    publisher: "Protek",
    published: "read 2026-10-21",
    url: "https://www.protekfire.com.tw/handline-nozzles/selectable-gallonage-nozzles/105-368",
  },
  mafcoSs402: {
    title: "SS Series handline nozzles (S402)",
    publisher: "MAFCO",
    published: "read 2026-10-21",
    url: "https://www.mafco-fire.com/product/ss-series-handline-nozzles/",
  },
  /** Nozzle reaction formulas, smooth bore and fog (MODEL.md §3.6, [E4]). */
  tftReaction: {
    title: "Understanding your nozzle reaction",
    publisher: "Task Force Tips",
    published: "read 2026-10-17",
    url: "https://tft.com/understanding-your-nozzle-reaction/",
  },
  /** NFPA 291's outlet-discharge formula and coefficient, restated (MODEL.md §3.4d, [E16]). */
  temeculaFireFlow: {
    title: "Calculations for Fire Flow with Examples",
    publisher: "City of Temecula Fire Prevention Bureau",
    published: "read 2026-10-17",
    url: "https://www.temeculaca.gov/DocumentCenter/View/164/Temecula-Fire-FlowCalculations-With-Examples-PDF",
  },
} satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;

/**
 * A hose size with a published friction-loss coefficient C, for
 * FL = C × (Q/100)² × (L/100): FL in psi, Q in US gpm, L in feet -- the
 * units C is published in. The engine takes lengths in metres and converts
 * at the law (line.ts, frictionLossPsi).
 *
 * `diameter` is spelled as the catalog spells `Manguera.diametro`
 * (data/catalog/item-types.json), so a hose from a unit's inventory can be
 * matched to its row. A 3" hose matches two rows: C depends on its couplings,
 * which the catalog does not record. The CGBVP manual (p. 39) gives one 3"
 * value, 0.8.
 */
export type HoseSize = {
  id: string;
  diameter: string;
  couplings?: string;
  /**
   * Coupling size, inches: what a nozzle inlet or adapter screws onto. The
   * published C already includes the couplings (MODEL.md §3.4c), so this
   * decides fit only, never friction. `null` = not recorded (large-diameter
   * hose; not a handline connection). 1-3/4" on 1-1/2" is a `convention`
   * confirmed by the owner.
   */
  couplingIn: number | null;
  /** Nominal inside diameter, inches: what the drawing scales a hose's thickness by. */
  nominalDiameterIn: number;
  frictionCoefficient: number;
  sources: readonly SourceId[];
};

const BOTH: readonly SourceId[] = ["cgbvpManual2019", "coloradoPumperChart"];
const COLORADO_ONLY: readonly SourceId[] = ["coloradoPumperChart"];

export const HOSE_SIZES: readonly HoseSize[] = [
  { id: "1-1/2", couplingIn: 1.5, diameter: '1-1/2"', nominalDiameterIn: 1.5, frictionCoefficient: 24, sources: BOTH },
  { id: "1-3/4", couplingIn: 1.5, diameter: '1-3/4"', nominalDiameterIn: 1.75, frictionCoefficient: 15.5, sources: BOTH },
  { id: "2-1/2", couplingIn: 2.5, diameter: '2-1/2"', nominalDiameterIn: 2.5, frictionCoefficient: 2, sources: BOTH },
  { id: "3/2-1/2", couplingIn: 2.5, diameter: '3"', couplings: '2-1/2"', nominalDiameterIn: 3, frictionCoefficient: 0.8, sources: BOTH },
  { id: "3/3", couplingIn: 3, diameter: '3"', couplings: '3"', nominalDiameterIn: 3, frictionCoefficient: 0.677, sources: COLORADO_ONLY },
  { id: "4", couplingIn: null, diameter: '4"', nominalDiameterIn: 4, frictionCoefficient: 0.2, sources: BOTH },
  { id: "5", couplingIn: null, diameter: '5"', nominalDiameterIn: 5, frictionCoefficient: 0.08, sources: COLORADO_ONLY },
];

export type MethodId = "cgbvp-2019" | "physical";

/**
 * An in-line fitting at a joint (MODEL.md §3.10). `adapter`: joins two
 * coupling sizes (a reducer or an increaser). `valve`: an in-line valve, fully
 * open (partial opening has no law yet).
 */
export type FittingKind = "adapter" | "valve";

/**
 * A stepped allowance per fitting (`appliance.step`, MODEL.md §3.10): no loss
 * up to `aboveGpm`, `lossPsi` once the flow is strictly above it.
 */
export type FittingStep = { aboveGpm: number; lossPsi: number; source: SourceId };

/**
 * The calculation conventions a line is solved under. Each method swaps
 * constants and data tables; the element laws stay the same (MODEL.md §4).
 */
export type Method = {
  id: MethodId;
  /** Pressure per metre of height between the pump and the nozzle. */
  psiPerMeterOfHeight: number;
  source: SourceId | null;
  /**
   * Fixed loss per fitting while water flows, psi (`appliance.fixed`). Null:
   * the method has no value ("sin dato"); the fitting is shown and counts 0.
   */
  fittingLossPsi: Record<FittingKind, number> | null;
  /** Used when `fittingLossPsi` is null: a stepped training allowance instead of a fixed one. */
  fittingStep: FittingStep | null;
  /** Common-port allowance for one gated wye; null uses fittingStep. */
  wyeLossPsi: number | null;
  /**
   * A fog nozzle's reaction as a per-gpm rule (MODEL.md §3.6); null uses the
   * TFT formula 0.0505·Q·√NP. Smooth bores and open ends ignore it.
   */
  fogReaction: { kgfPerGpm: number; atPsi: number; source: SourceId } | null;
};

export const METHODS: Record<MethodId, Method> = {
  /**
   * The manual's quick rule, p. 44: 1.5 psi per metre (10 m = 15 psi). The
   * same page also mentions 1.4; its worked table uses 1.5. Which one is
   * examined today is unconfirmed. Fittings, p. 45: valve, wye or reducer
   * 5 psi, a training approximation (the real loss depends on flow).
   */
  "cgbvp-2019": {
    id: "cgbvp-2019",
    psiPerMeterOfHeight: 1.5,
    source: "cgbvpManual2019",
    fittingLossPsi: { adapter: 5, valve: 5 },
    fittingStep: null,
    wyeLossPsi: 5,
    /** p. 46: "kg of reaction ≈ 0.24 × gpm", stated at 100 psi (VC-05: about 4.8 % above the formula). */
    fogReaction: { kgfPerGpm: 0.24, atPsi: 100, source: "cgbvpManual2019" },
  },
  /**
   * Hydrostatics: 62.4 lb/ft³ over 144 in²/ft² = 0.433, published as 0.434
   * psi per foot; per metre, 0.434 / 0.3048 = 1.424. No measured fitting
   * curve has a source yet, so fittings take the Colorado chart's training
   * allowance, labelled as one (owner, 2026-10-15; MODEL.md §3.10):
   * "Appliances + 10 psi > 350 gpm". The rule is the US driver/operator
   * (IFSTA) training convention; the Colorado chart is the copy we cite
   * because it is openly published and was read. A reducer, adapter or
   * in-line valve counting as an "appliance" is the simulator's mapping, not
   * the chart's.
   */
  physical: {
    id: "physical",
    psiPerMeterOfHeight: 0.434 / METERS_PER_FOOT,
    source: null,
    fittingLossPsi: null,
    fittingStep: { aboveGpm: 350, lossPsi: 10, source: "coloradoPumperChart" },
    wyeLossPsi: null,
    fogReaction: null,
  },
};

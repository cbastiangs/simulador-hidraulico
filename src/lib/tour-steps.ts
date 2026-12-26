import { hoseSizeName } from "$lib/names.ts";
import { HOSE_SIZES } from "$hydraulics/references.ts";
import type { UnitFormatter } from "$lib/readings.ts";
import type { Selection } from "../model/selection.ts";

// The welcome tour (UX.md §8.4): one short story done by hand. The nozzle goes
// up, it runs short, the pump makes up for it, and a wider hose wastes less. A
// step points at a kind of thing, found by its `data-tour` mark, never at one
// lay's piece, so it runs on whatever is open and leaves out what it lacks.

export type TourHose = { readonly id: string; readonly hoseSizeId: string | null; readonly diameterIn: number; readonly lossPsi: number };

/** What the steps look at: the drawn line's numbers and what is open. */
export type TourView = {
  readonly hoses: readonly TourHose[];
  readonly selection: Selection | null;
  readonly hasNozzle: boolean;
  readonly nozzleHeightM: number;
  readonly nozzlePsi: number | null;
  /** The nozzle gets less than it needs. */
  readonly low: boolean;
  readonly floorM: number;
  readonly pumpPsi: number | null;
  /** What `Ideal` would put; null when the lay has none. */
  readonly idealPsi: number | null;
};

/** What the app does when a step is passed over without doing it, so the story goes on. */
export type TourHands = {
  raiseNozzle: (byM: number) => void;
  setPump: (psi: number) => void;
  open: (hoseId: string) => void;
  setHose: (hoseId: string, hoseSizeId: string) => void;
};

export type TourStep = {
  title: (now: TourView) => string;
  /** `since` is how things were when this step began, `before` when the last one did. */
  text: (now: TourView, since: TourView, before: TourView, u: UnitFormatter) => string;
  /** What is ringed. */
  at: (now: TourView) => (Element | null | undefined)[];
  /** The lay has what it needs; looked at once, as the tour begins. */
  applies?: (now: TourView) => boolean;
  /** Its turn came and there is nothing to do. */
  idle?: (now: TourView) => boolean;
  /** The person did it: the tour goes on by itself. */
  done?: (now: TourView, since: TourView) => boolean;
  /** `Siguiente` before it is done does it. True when the step has more to do. */
  act?: (now: TourView, hands: TourHands) => boolean | void;
};

/** Three floors up: enough for the example to run short. */
const FLOORS = 3;
/** The 1¾″ hose has the 1½″ couplings, so putting one never needs an adapter. */
const NARROW = "1-1/2";
const WIDER = "1-3/4";
const widerName = hoseSizeName(HOSE_SIZES.find((h) => h.id === WIDER)!);

const shown = (el: Element) => {
  const { width, height } = el.getBoundingClientRect();
  return width + height > 0 && !el.closest("[inert]");
};
const all = (mark: string) => [...document.querySelectorAll(`[data-tour="${mark}"]`)].filter(shown);

const narrow = (now: TourView) => now.hoses.find((h) => h.hoseSizeId === NARROW);
/** The open hose, while it is one that can be made wider. */
const openNarrow = ({ hoses, selection }: TourView) =>
  selection?.kind === "section" ? hoses.find((h) => h.id === selection.id && h.hoseSizeId === NARROW) : undefined;
const widened = (now: TourView, since: TourView) =>
  now.hoses.find((h) => h.diameterIn > (since.hoses.find((was) => was.id === h.id)?.diameterIn ?? Infinity));
const atIdeal = ({ pumpPsi, idealPsi }: TourView) => idealPsi === null || Math.abs((pumpPsi ?? -Infinity) - idealPsi) < 0.5;

export const TOUR: readonly TourStep[] = [
  {
    title: () => "Esta es tu tendida",
    text: () => "El agua va de la bomba al pitón. Cada letrero dice la presión en ese punto.",
    at: () => all("canvas"),
  },
  {
    title: () => "Sube el pitón",
    text: (now, since) => (since.nozzleHeightM < now.floorM / 2 ? `Arrástralo hacia arriba, hasta el piso ${FLOORS + 1}.` : "Arrástralo hacia arriba, unos pisos más."),
    at: () => all("nozzle-handle"),
    applies: ({ hoses, hasNozzle }) => hasNozzle && hoses.length > 0,
    done: (now, since) => now.nozzleHeightM - since.nozzleHeightM >= now.floorM * 0.8,
    act: (now, hands) => hands.raiseNozzle(FLOORS * now.floorM),
  },
  {
    title: ({ low }) => (low ? "Le falta presión" : "Ajusta la bomba"),
    text: (now, since, before, u) => {
      const [was, is] = [before.nozzlePsi, since.nozzlePsi];
      const cost = was !== null && is !== null && was - is >= 1 ? `Subir cuesta presión: al pitón le llegaban ${u.p(was, 0)} ${u.pressure} y ahora ${u.p(is, 0)}.` : "Subir cuesta presión.";
      return `${cost} Toca «Ideal»: la bomba le da la que pide.`;
    },
    at: () => all("ideal"),
    applies: ({ idealPsi }) => idealPsi !== null,
    idle: atIdeal,
    done: (now, since) => !now.low && now.pumpPsi !== since.pumpPsi && (now.pumpPsi ?? 0) >= (now.idealPsi ?? Infinity) - 0.5,
    act: ({ idealPsi }, hands) => {
      if (idealPsi !== null) hands.setPump(idealPsi);
    },
  },
  {
    title: (now) => (openNarrow(now) ? `Ponla de ${widerName}` : "Ahora la manguera"),
    text: (now, since, before) =>
      openNarrow(now) ? "Es más ancha: mira cómo baja la fricción." : `${before.low && !since.low ? "Listo, ya le llega. " : ""}Toca la manguera para cambiarla.`,
    at: (now) => (openNarrow(now) ? all("hose-size") : [all("hose-row")[now.hoses.findIndex((h) => h === narrow(now))]]),
    // Without water in it there is no friction to see falling.
    applies: (now) => (narrow(now)?.lossPsi ?? 0) >= 1,
    done: (now, since) => !!widened(now, since),
    act: (now, hands) => {
      const open = openNarrow(now);
      if (open) return hands.setHose(open.id, WIDER);
      const hose = narrow(now);
      if (hose) hands.open(hose.id);
      return !!hose;
    },
  },
  {
    title: () => "Ya sabes lo principal",
    text: (_now, since, before, u) => {
      const hose = widened(since, before);
      const was = before.hoses.find((h) => h.id === hose?.id)?.lossPsi ?? 0;
      const less = hose && was - hose.lossPsi >= 1 ? `La fricción bajó de ${u.p(was, 0)} a ${u.p(hose.lossPsi, 0)} ${u.pressure}. ` : "";
      return `${less}Toca el nombre de arriba para abrir otra tendida. Este recorrido y el manual están en ☰, en «Ayuda».`;
    },
    at: () => [...all("escenario"), ...all("help")],
  },
];

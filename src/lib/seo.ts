/**
 * What search engines and link previews read about each public page
 * (ROADMAP.md §11, "Being found"). The one list of pages: the tab titles, the
 * tags written into the built HTML (hooks.server.ts) and the sitemap use it.
 */
export const SITE = "https://hidraulica.ninuapp.com";
export const SITE_NAME = "Simulador hidráulico para bomberos";

export interface PublicPage {
  readonly title: string;
  readonly description: string;
  /** The page's language; Spanish unless it says so. */
  readonly lang?: "es" | "en";
  /** The same page in the other language. */
  readonly twin?: string;
}

export const PAGES = {
  "/": {
    title: "Simulador de bomba e hidráulica para bomberos",
    description:
      "Arma una tendida de mangueras, opera la bomba y mira la presión, el caudal y la pérdida por fricción hasta cada pitón. Gratis, en español y sin cuenta.",
  },
  "/operador": {
    title: "Simulador de panel de bomba para operadores · Bomberos",
    description:
      "Practica en un panel de autobomba: acopla la bomba, abre el tanque, usa el gobernador, ceba desde una piscina y pasa al hidrante sin dejar a la línea sin agua.",
    twin: "/en/pump-panel",
  },
  "/hidrante": {
    title: "Abastecimiento desde hidrante · Simulador para bomberos",
    description:
      "Compara una línea, dos líneas separadas y una siamesa de 2½″ entre el hidrante y la autobomba, y mira qué presión de admisión y qué caudal deja cada conexión.",
  },
  "/piscina": {
    title: "Succión desde piscina · Simulador para bomberos",
    description:
      "Cambia la altura de aspiración y mira cómo bajan la presión de descarga y el caudal del pitón cuando la autobomba toma agua de una piscina.",
  },
  "/acerca-de": {
    title: "Métodos y fuentes · Simulador hidráulico para bomberos",
    description:
      "Cómo calcula el simulador la pérdida por fricción, el desnivel, el caudal del pitón y el alcance del chorro, con sus fuentes y sus límites.",
  },
  "/en/pump-panel": {
    title: "Fire Pump Simulator: Pump Panel Practice for Operators",
    description:
      "Free fire pump panel simulator. Engage the pump, open tank to pump, set the governor, prime and draft, and change over to a hydrant without losing your lines.",
    lang: "en",
    twin: "/operador",
  },
} as const satisfies Record<string, PublicPage>;

export type PublicPath = keyof typeof PAGES;

export const isPublicPath = (path: string | null): path is PublicPath => path !== null && Object.hasOwn(PAGES, path);
export const addressOf = (path: PublicPath): string => SITE + path;

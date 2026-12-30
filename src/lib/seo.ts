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
  /** The page is a tool of its own, and says so to search engines. */
  readonly tool?: true;
}

export const PAGES = {
  "/": {
    tool: true,
    twin: "/en",
    title: "Simulador de bomba e hidráulica para bomberos",
    description:
      "Arma una tendida de mangueras, opera la bomba y mira la presión, el caudal y la pérdida por fricción hasta cada pitón. Gratis, en español y sin cuenta.",
  },
  "/calculadora": {
    tool: true,
    twin: "/en/calculator",
    title: "Calculadora de presión de bomba y pérdida por fricción · Bomberos",
    description:
      "Elige pitón, manguera, largo y altura y mira la presión de bomba, la pérdida por fricción y la reacción del pitón, con la suma escrita. En psi, bar, gpm o L/min.",
  },
  "/perdida-por-friccion": {
    title: "Pérdida por fricción en mangueras de bomberos: fórmula y tabla",
    description:
      "La fórmula C · (Q/100)² · L/100, los coeficientes de 1½″ a 5″, una tabla en psi cada 30 m y un ejemplo resuelto que puedes abrir en el simulador.",
  },
  "/presion-de-bomba": {
    title: "Cómo calcular la presión de bomba: fórmula y ejemplos para bomberos",
    description:
      "Presión de bomba = pitón + fricción + altura + accesorios. Tres tendidas resueltas paso a paso, con pitón de neblina y con chorro sólido.",
  },
  "/reaccion-del-piton": {
    title: "Reacción del pitón: fórmula y tabla en kg para bomberos",
    description:
      "Cuánta fuerza empuja a la cuadrilla según el caudal y la presión del pitón: fórmulas para neblina y chorro sólido, y una tabla en kilos y libras.",
  },
  "/abastecimiento": {
    title: "Abastecimiento de la autobomba: tanque, hidrante y succión",
    description:
      "Cuántos minutos dura el tanque, qué presión de admisión deja un hidrante según cómo te conectes y cuánto vacío gasta aspirar de una piscina.",
  },
  "/operador": {
    tool: true,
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
  "/en": {
    lang: "en",
    twin: "/",
    title: "Firefighter Hydraulics Simulator: Free Pump and Hose Practice",
    description:
      "Free fireground hydraulics tools: a pump panel simulator with graded drills, a pump pressure and friction loss calculator, and a hose lay simulator.",
  },
  "/en/calculator": {
    tool: true,
    lang: "en",
    twin: "/calculadora",
    title: "Fire Hose Friction Loss and Pump Discharge Pressure Calculator",
    description:
      "Pick a nozzle, hose, length and elevation to get pump discharge pressure, friction loss and nozzle reaction, with the math written out. Free, no sign-up.",
  },
  "/en/pump-panel": {
    tool: true,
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

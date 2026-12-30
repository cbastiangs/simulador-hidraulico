import type { Handle } from "@sveltejs/kit";
import { PAGES, SITE, SITE_NAME, addressOf, isPublicPath, type PublicPage, type PublicPath } from "$lib/seo.ts";

// Runs only while the pages are built (and in `vite dev`): the app has no server.
// Most pages are an empty shell until their scripts run, so what a crawler or a
// link preview has to read is written into the shell here.

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

const jsonLd = (data: object): string =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

function headOf(path: PublicPath): string {
  const { title, description, lang = "es", twin, tool }: PublicPage = PAGES[path];
  const url = addressOf(path);
  const tags = [
    `<title>${escape(title)}</title>`,
    `<meta name="description" content="${escape(description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    ...(twin && isPublicPath(twin) ? [
      `<link rel="alternate" hreflang="${lang}" href="${url}" />`,
      `<link rel="alternate" hreflang="${lang === "es" ? "en" : "es"}" href="${addressOf(twin)}" />`,
      // Readers of any other language get the English one.
      `<link rel="alternate" hreflang="x-default" href="${lang === "en" ? url : addressOf(twin)}" />`,
    ] : []),
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${escape(lang === "en" ? "Firefighter Hydraulics Simulator" : SITE_NAME)}" />`,
    `<meta property="og:locale" content="${lang === "en" ? "en_US" : "es_PE"}" />`,
    `<meta property="og:title" content="${escape(title)}" />`,
    `<meta property="og:description" content="${escape(description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${SITE}/og.png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${lang === "en" ? "A fire engine, its hose lay and the pressures in the simulator" : "Una autobomba, su tendida de mangueras y las presiones en el simulador"}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ];
  if (tool) {
    const data = {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: path === "/" ? SITE_NAME : title,
      url,
      description,
      image: `${SITE}/og.png`,
      inLanguage: lang,
      applicationCategory: "EducationalApplication",
      operatingSystem: "Any",
      browserRequirements: "Requires JavaScript",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "PEN" },
      publisher: { "@type": "Organization", name: "Ninu", url: "https://ninuapp.com" },
    };
    tags.push(jsonLd(data));
  }
  // The name Google puts above the address; without it, a subdomain goes by its domain's.
  if (path === "/") tags.push(jsonLd({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    alternateName: ["Simulador hidráulico", "Ninu Hidráulica"],
    url,
  }));
  return tags.join("\n    ");
}

/** The words of the splash: the home page says what the app is while it loads. */
const introOf = (path: string | null): string =>
  path === "/"
    ? `<h1>${escape(PAGES["/"].title)}</h1>
      <p class="intro">${escape(PAGES["/"].description)}</p>`
    : "<strong>Simulador hidráulico</strong>";

/**
 * What is read where no script runs: a browser without them, and the crawlers
 * of most AI assistants. The home page is a screen, so what it is and where
 * each thing is done is told here in words.
 */
function readerOf(path: string | null): string {
  if (path !== "/") return 'Activa JavaScript para usar el simulador. Los <a href="/acerca-de">métodos y fuentes</a> se leen sin él.';
  const pages = (Object.keys(PAGES) as PublicPath[]).filter((p) => p !== "/");
  const links = (lang: "es" | "en") => pages
    .filter((p) => ((PAGES[p] as PublicPage).lang ?? "es") === lang)
    .map((p) => `<li><a href="${p}">${escape(PAGES[p].title)}</a>. ${escape(PAGES[p].description)}</li>`)
    .join("\n");
  return `<style>#splash { position: static; padding-top: 40px; } #splash :is(.bar, .loading) { display: none; }</style>
      <div class="reader">
      <p>Activa JavaScript para usar el simulador. Las páginas de abajo se leen sin él.</p>
      <h2>Qué es</h2>
      <p>Un simulador gratuito de hidráulica para bomberos, en español, que funciona en el navegador del teléfono o de la computadora. No pide cuenta y, después de abrirlo una vez, funciona sin conexión.</p>
      <h2>Qué se puede hacer</h2>
      <ul>
      <li><b>Armar una tendida</b> con mangueras de 1½″ a 5″, bifurcos y pitones, subirla por los pisos de un edificio y ver la presión y el caudal en cada acople, de perfil o en 3D.</li>
      <li><b>Operar la bomba</b> como en el camión: acople, tanque a bomba, entrada, cebador, gobernador por presión o por RPM, y una válvula por salida.</li>
      <li><b>Practicar</b> el paso del tanque al hidrante, dos líneas con presiones distintas y la aspiración desde una piscina. Las prácticas se revisan solas.</li>
      <li><b>Encontrar fallas</b> en simulacros: una cuadrilla avisa por radio y hay que descubrir la causa.</li>
      <li><b>Calcular</b> la presión de bomba, la pérdida por fricción y la reacción del pitón, con la suma escrita.</li>
      </ul>
      <h2>Cómo calcula</h2>
      <p>La pérdida por fricción usa PF = C × (Q ÷ 100)² × (L ÷ 100), con los coeficientes de la tabla de operadores del Colorado DFPC (2020). El caudal no se escribe: sale de resolver juntas la bomba, las mangueras, la altura y el pitón. La bomba sigue una curva publicada de Waterous. Sirve para entrenar; en el servicio manda el procedimiento de cada compañía.</p>
      <h2>Páginas</h2>
      <ul>
${links("es")}
      </ul>
      <h2 lang="en">In English</h2>
      <ul lang="en">
${links("en")}
      </ul>
      </div>`;
}

export const handle: Handle = ({ event, resolve }) => {
  const path = event.route.id;
  return resolve(event, {
    transformPageChunk: ({ html }) =>
      html
        .replace('<html lang="es">', () => (path?.startsWith("/en") ? '<html lang="en">' : '<html lang="es">'))
        .replace("<!-- page:head -->", () => (isPublicPath(path) ? headOf(path) : "<title>Simulador hidráulico</title>"))
        .replace("<!-- page:intro -->", () => introOf(path))
        .replace("<!-- page:reader -->", () => readerOf(path)),
  });
};

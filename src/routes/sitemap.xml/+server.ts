import { PAGES, addressOf, type PublicPath } from "$lib/seo.ts";

// Built once with the pages, from the same list as their titles.
export const prerender = true;

export function GET(): Response {
  const urls = (Object.keys(PAGES) as PublicPath[]).map((path) => `  <url><loc>${addressOf(path)}</loc></url>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`;
  return new Response(xml, { headers: { "Content-Type": "application/xml" } });
}

import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig, type Plugin } from "vite";

// Production builds ship no source maps: they would publish the readable
// source. `vite dev` always has them. SOURCEMAPS=1 opts a local build in;
// it is ignored on Vercel, so a stray variable can't publish them.
const sourcemap = process.env.SOURCEMAPS === "1" && !process.env.VERCEL;

// The model contact sheet (UX.md §3.1) is a development-only page kept out of
// SvelteKit's route graph, so the production build never includes it. The dev
// server serves it from the fixed path below; there is deliberately no
// configurePreviewServer hook, so `vite preview` keeps serving only the built
// app. `apply: "serve"` keeps the plugin out of the build.
const CONTACT_SHEET_PATH = "/boquillas";
const CONTACT_SHEET_ENTRY = "/src/lib/dev/nozzle-contact-sheet.ts";

function nozzleContactSheet(): Plugin {
  return {
    name: "nozzle-contact-sheet",
    apply: "serve",
    // Registered before SvelteKit's own configureServer middleware.
    enforce: "pre",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url) return next();
        const pathname = new URL(req.url, "http://localhost").pathname;
        if (pathname !== CONTACT_SHEET_PATH && pathname !== `${CONTACT_SHEET_PATH}/`) return next();

        // Fixed shell: no request data enters the HTML, so nothing needs escaping.
        const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Boquillas investigadas · simulador</title>
  </head>
  <body>
    <div id="nozzle-contact-sheet"></div>
    <script type="module" src="${CONTACT_SHEET_ENTRY}"></script>
  </body>
</html>`;

        try {
          const transformed = await server.transformIndexHtml(req.url, html);
          res.statusCode = 200;
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(transformed);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

// The bundle carries third-party code (Svelte, driver.js, three.js) whose licences
// require their notice in every copy; Vite writes them all to this file, and
// the «Acerca de» page links to it.
const license = { fileName: "third-party-licenses.txt" };

export default defineConfig({
  plugins: [nozzleContactSheet(), sveltekit()],
  build: { sourcemap, license },
  server: { allowedHosts: [".ts.net"] },
  preview: { allowedHosts: [".ts.net"] },
});

import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
export default {
  preprocess: vitePreprocess(),
  compilerOptions: {
    // Runes mode everywhere except dependencies: Svelte 4 syntax is a compile error.
    runes: ({ filename }) => (filename.split(/[/\\]/).includes("node_modules") ? undefined : true),
  },
  kit: {
    // Every page is prerendered to plain files: no server, works offline.
    adapter: adapter(),
    prerender: {
      // A link that opens a lay carries it where an anchor would be (src/lib/share.ts). Any other lost anchor stops the build.
      handleMissingId: ({ path, id, message }) => {
        if (path !== "/" || !id.startsWith("j=")) throw new Error(message);
      },
    },
    // Each page carries the styles of its first load. As files, one that got lost kept the whole
    // page closed, and that is what Google indexed (2026-12-30).
    inlineStyleThreshold: Infinity,
    // What only crawlers and link previews ask for stays out of the offline copy.
    serviceWorker: { files: (name) => !/^(og\.png|robots\.txt|favicon\.ico)$|\.DS_Store/.test(name) },
    alias: { $hydraulics: "src/hydraulics" },
  },
};

import { registerHooks } from "node:module";

const root = new URL("../", import.meta.url);
const prefixes = { "$hydraulics/": "src/hydraulics/", "$lib/": "src/lib/" };

registerHooks({
  resolve(specifier, context, nextResolve) {
    for (const [prefix, directory] of Object.entries(prefixes)) {
      if (specifier.startsWith(prefix)) {
        return {
          url: new URL(directory + specifier.slice(prefix.length), root).href,
          shortCircuit: true,
        };
      }
    }
    return nextResolve(specifier, context);
  },
});

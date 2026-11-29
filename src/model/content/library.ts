import { parseDocument, type AppDocument } from '../document.ts';
import {
  CONTENT_CATALOG,
  ContentCatalogError,
  DEFAULT_SCENARIO_ID,
  type ScenarioEntry,
} from './catalog.ts';

export type LoadedScenarioEntry = ScenarioEntry & { readonly scenario: AppDocument };

export type ContentLibrary = {
  readonly scenarios: readonly LoadedScenarioEntry[];
  readonly byId: ReadonlyMap<string, LoadedScenarioEntry>;
  readonly defaultEntry: LoadedScenarioEntry;
};

export function loadContentLibrary(files: Readonly<Record<string, unknown>>): ContentLibrary {
  const entries = CONTENT_CATALOG.filter((entry): entry is ScenarioEntry => entry.kind === 'scenario');
  const catalogPaths = new Set<string>(entries.map(entry => entry.path));

  for (const path of Object.keys(files)) {
    if (!catalogPaths.has(path)) throw new ContentCatalogError(path, 'file is not listed in the content catalog');
  }

  const scenarios = entries.map((entry): LoadedScenarioEntry => {
    const raw = files[entry.path];
    if (raw === undefined) throw new ContentCatalogError(entry.path, 'file listed in the content catalog is missing');
    const scenario = parseDocument(raw);
    const exercise = scenario.exercise !== undefined;
    if (exercise !== (entry.group === 'practices')) {
      throw new ContentCatalogError(entry.path, exercise ? 'an exercise cannot be an example' : 'a preset cannot be a practice');
    }
    return { ...entry, scenario };
  });

  const byId = new Map(scenarios.map(entry => [entry.id, entry]));
  const defaultEntry = byId.get(DEFAULT_SCENARIO_ID);
  if (!defaultEntry) throw new ContentCatalogError(DEFAULT_SCENARIO_ID, 'default scenario is missing');

  return { scenarios, byId, defaultEntry };
}

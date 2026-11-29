export const CONTENT_ROUTES = ['/hidrante', '/piscina'] as const;
export const CONTENT_GROUPS = ['examples', 'practices'] as const;

export type ContentGroup = (typeof CONTENT_GROUPS)[number];
export type ContentRoute = (typeof CONTENT_ROUTES)[number];
export type PracticeSection = 'editor' | 'independent';

type EntryBase = {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
};

export type ExampleEntry = EntryBase & {
  readonly kind: 'scenario';
  readonly group: 'examples';
  readonly path: `/data/presets/${string}.json`;
  readonly default?: boolean;
};

export type EditorPracticeEntry = EntryBase & {
  readonly kind: 'scenario';
  readonly group: 'practices';
  readonly section: 'editor';
  readonly path: `/data/exercises/${string}.json`;
};

export type RouteEntry = EntryBase & {
  readonly kind: 'route';
  readonly group: 'practices';
  readonly section: 'independent';
  readonly path: ContentRoute;
};

export type ScenarioEntry = ExampleEntry | EditorPracticeEntry;
export type PracticeEntry = EditorPracticeEntry | RouteEntry;
export type ContentEntry = ExampleEntry | PracticeEntry;

export const CONTENT_GROUP_LABELS: Readonly<Record<ContentGroup, string>> = {
  examples: 'Ejemplos',
  practices: 'Prácticas guiadas',
};

export const PRACTICE_SECTION_LABELS: Readonly<Record<PracticeSection, string>> = {
  editor: 'Practicar en el editor',
  independent: 'Prácticas independientes',
};

export class ContentCatalogError extends Error {
  readonly path: string;

  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = 'ContentCatalogError';
    this.path = path;
  }
}

export function validateContentCatalog(entries: readonly ContentEntry[]): readonly ContentEntry[] {
  const ids = new Set<string>();
  const paths = new Set<string>();
  let defaults = 0;

  entries.forEach((entry, index) => {
    const at = `content[${index}]`;
    if (!entry.id.trim()) throw new ContentCatalogError(`${at}.id`, 'id is empty');
    if (!entry.title.trim()) throw new ContentCatalogError(`${at}.title`, 'title is empty');
    if (entry.description !== undefined && !entry.description.trim()) throw new ContentCatalogError(`${at}.description`, 'description is empty');
    if (ids.has(entry.id)) throw new ContentCatalogError(`${at}.id`, `duplicate id "${entry.id}"`);
    if (paths.has(entry.path)) throw new ContentCatalogError(`${at}.path`, `duplicate path "${entry.path}"`);
    ids.add(entry.id);
    paths.add(entry.path);

    if (entry.kind === 'scenario') {
      const prefix = entry.group === 'examples' ? '/data/presets/' : '/data/exercises/';
      if (!entry.path.startsWith(prefix) || !entry.path.endsWith('.json')) {
        throw new ContentCatalogError(`${at}.path`, `${entry.group} must use ${prefix}<id>.json`);
      }
      if (entry.path.slice(prefix.length, -'.json'.length) !== entry.id) {
        throw new ContentCatalogError(`${at}.path`, 'file name does not match the id');
      }
      if (entry.group === 'examples' && entry.default) {
        defaults += 1;
        if (index !== 0) throw new ContentCatalogError(`${at}.default`, 'the default scenario must be first');
      }
    } else {
      if (!CONTENT_ROUTES.includes(entry.path)) throw new ContentCatalogError(`${at}.path`, 'unknown route');
      if (entry.id !== entry.path.slice(1)) throw new ContentCatalogError(`${at}.id`, 'route id does not match the path');
    }
  });

  if (defaults !== 1) throw new ContentCatalogError('content', 'exactly one default scenario is required');
  return entries;
}

const catalog = [
  {
    kind: 'scenario',
    group: 'examples',
    id: 'alcance-turbojet',
    title: 'Alcance · Akron Turbojet 1720',
    description: 'Explora el alcance de un chorro directo con datos publicados.',
    path: '/data/presets/alcance-turbojet.json',
    default: true,
  },
  {
    kind: 'scenario',
    group: 'examples',
    id: 'ataque-tercer-piso',
    title: 'Ataque al 3.º piso: 2½″ + 1½″, pitón combinado',
    path: '/data/presets/ataque-tercer-piso.json',
  },
  {
    kind: 'scenario',
    group: 'examples',
    id: 'bifurcada',
    title: 'Bifurcada: 2½″ + 2 líneas de 1½″',
    path: '/data/presets/bifurcada.json',
  },
  {
    kind: 'scenario',
    group: 'examples',
    id: 'cambia-diametro',
    title: 'Cambia el diámetro',
    description: 'Observa la fricción y el caudal al cambiar de manguera.',
    path: '/data/presets/cambia-diametro.json',
  },
  {
    kind: 'scenario',
    group: 'examples',
    id: 'gira-selector',
    title: 'Gira el selector',
    description: 'Observa cómo cambia la entrega al girar el anillo del pitón.',
    path: '/data/presets/gira-selector.json',
  },
  {
    kind: 'scenario',
    group: 'examples',
    id: 'linea-basica',
    title: 'Línea básica: 30 m de 1½″',
    path: '/data/presets/linea-basica.json',
  },
  {
    kind: 'scenario',
    group: 'examples',
    id: 'pitones-gforce-75-100',
    title: 'G-Force: 75 y 100 psi · misma tendida',
    path: '/data/presets/pitones-gforce-75-100.json',
  },
  {
    kind: 'scenario',
    group: 'examples',
    id: 'reduccion-un-piso',
    title: 'Reducción 2½″ a 1½″, un piso arriba',
    path: '/data/presets/reduccion-un-piso.json',
  },
  {
    kind: 'scenario',
    group: 'examples',
    id: 'segunda-descarga',
    title: 'Abre la segunda descarga',
    description: 'Observa el reparto de caudal en una bomba con dos descargas.',
    path: '/data/presets/segunda-descarga.json',
  },
  {
    kind: 'scenario',
    group: 'examples',
    id: 'sube-piso',
    title: 'Sube un piso',
    description: 'Compara presión y caudal al subir el pitón.',
    path: '/data/presets/sube-piso.json',
  },
  {
    kind: 'scenario',
    group: 'examples',
    id: 'waterous-cx',
    title: 'Waterous CX: límite de presión · 2 líneas',
    path: '/data/presets/waterous-cx.json',
  },
  {
    kind: 'scenario',
    group: 'practices',
    section: 'editor',
    id: 'practica-diametro',
    title: '1. Diámetro de manguera',
    description: 'Compara fricción y entrega con dos diámetros de manguera.',
    path: '/data/exercises/practica-diametro.json',
  },
  {
    kind: 'scenario',
    group: 'practices',
    section: 'editor',
    id: 'practica-piton',
    title: '2. Capacidad del pitón',
    description: 'Compara el ajuste nominal con el caudal que entrega el pitón.',
    path: '/data/exercises/practica-piton.json',
  },
  {
    kind: 'scenario',
    group: 'practices',
    section: 'editor',
    id: 'practica-descargas',
    title: '3. Segunda descarga',
    description: 'Abre otra descarga con la bomba cerca de su límite.',
    path: '/data/exercises/practica-descargas.json',
  },
  {
    kind: 'scenario',
    group: 'practices',
    section: 'editor',
    id: 'practica-descargas-reserva',
    title: 'Variante · capacidad disponible',
    description: 'Repite el ejercicio 3 con capacidad disponible.',
    path: '/data/exercises/practica-descargas-reserva.json',
  },
  {
    kind: 'scenario',
    group: 'practices',
    section: 'editor',
    id: 'practica-nfa',
    title: 'Práctica NFA · área y caudal',
    description: 'Estima el caudal de referencia a partir del área afectada.',
    path: '/data/exercises/practica-nfa.json',
  },
  {
    kind: 'route',
    group: 'practices',
    section: 'independent',
    id: 'hidrante',
    title: 'Abastecimiento desde hidrante',
    description: 'Compara una línea, dos entradas y una siamesa de 2½″.',
    path: '/hidrante',
  },
  {
    kind: 'route',
    group: 'practices',
    section: 'independent',
    id: 'piscina',
    title: 'Abastecimiento desde piscina',
    description: 'Varía la altura de aspiración con la bomba a rpm fijas.',
    path: '/piscina',
  },
] as const satisfies readonly ContentEntry[];

export const CONTENT_CATALOG = validateContentCatalog(catalog);
export const EXAMPLES = CONTENT_CATALOG.filter((entry): entry is ExampleEntry => entry.group === 'examples');
export const PRACTICES = CONTENT_CATALOG.filter((entry): entry is PracticeEntry => entry.group === 'practices');

const defaultScenario = CONTENT_CATALOG.find(
  (entry): entry is ExampleEntry => entry.kind === 'scenario' && entry.group === 'examples' && entry.default === true,
);
if (!defaultScenario) throw new ContentCatalogError('content', 'the default scenario is missing');
export const DEFAULT_SCENARIO_ID = defaultScenario.id;

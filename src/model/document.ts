import { branchesOf, migrate, parseScenario, ScenarioError, type Migration, type ParsedScenario, type Scenario, type ScenarioBranch } from '../hydraulics/scenario.ts';

/** A nozzle's role in the NFA practice, by the nozzle's element id (document version 2). */
export type Assignment = { nozzleId: string; role: 'attack' | 'confinement' | 'backup' };
export const EXERCISE_LESSON_IDS = ['diameter', 'nozzle-capacity', 'second-discharge'] as const;
export type ExerciseLessonId = typeof EXERCISE_LESSON_IDS[number];
export type Exercise = { lessonId?: ExerciseLessonId; lengthM: number; widthM: number; involvedFraction: number; assignments: Assignment[] };
export type AppDocument = { schema: 'simulador-hidraulico/document'; version: typeof DOCUMENT_VERSION; scenario: ParsedScenario; exercise?: Exercise };
/** The document version this build writes and reads after migration. */
export const DOCUMENT_VERSION = 2;
/**
 * Document migrations, keyed by the version each starts from (ARCHITECTURE.md §5.2).
 *
 * 1 → 2: an assignment names its nozzle by element id, not by the branch-id
 * path to it. The scenario is parsed here only to learn those ids (they are
 * deterministic, so the stored scenario gets the same ones), and written back
 * with them. A path that names no terminal is kept as it was, so validation
 * rejects it exactly as version 1 did.
 */
const DOCUMENT_MIGRATIONS: Readonly<Record<number, Migration>> = {
  1: (raw) => {
    const exercise = raw.exercise;
    if (!exercise || typeof exercise !== 'object' || !Array.isArray((exercise as Record<string, unknown>).assignments)) return { ...raw, version: 2 };
    const scenario = parseScenario(raw.scenario);
    const byPath = new Map(terminals(scenario).map(t => [pathKey(t.path), t.nozzle.id!]));
    const assignments = ((exercise as Record<string, unknown>).assignments as unknown[]).map((a) => {
      if (!a || typeof a !== 'object' || !Array.isArray((a as Record<string, unknown>).path)) return a;
      const { path, ...rest } = a as Record<string, unknown>;
      const nozzleId = (path as unknown[]).every(id => typeof id === 'string') ? byPath.get(pathKey(path as string[])) : undefined;
      return nozzleId === undefined ? a : { ...rest, nozzleId };
    });
    return { ...raw, version: 2, scenario, exercise: { ...exercise, assignments } };
  },
};
export const wrapScenario = (scenario: ParsedScenario): AppDocument => ({ schema: 'simulador-hidraulico/document', version: DOCUMENT_VERSION, scenario });
export const pathKey = (path: readonly string[]) => JSON.stringify(path);
export function terminals(scenario: Scenario) {
  const out: { path: string[]; name: string; nozzle: Scenario['nozzle'] }[] = [];
  function visit(s: Scenario | ScenarioBranch, path: string[], names: string[]) {
    const children = branchesOf(s);
    if (!children.length && s.sections.length && s.nozzle.design !== 'open-end') out.push({ path, name: names.join(' › ') || 'Línea principal', nozzle: s.nozzle });
    for (const child of children) visit(child, [...path, child.id], [...names, child.name]);
  }
  visit(scenario, [], []);
  return out;
}
function object(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ScenarioError(path, 'Expected object');
  return value as Record<string, unknown>;
}
export function parseDocument(value: unknown): AppDocument {
  const raw = object(value, 'document');
  if (raw.schema === 'simulador-hidraulico/scenario') return wrapScenario(parseScenario(value));
  if (raw.schema !== 'simulador-hidraulico/document') throw new ScenarioError('schema', 'Unknown document');
  const migrated = migrate(raw, DOCUMENT_VERSION, DOCUMENT_MIGRATIONS);
  const doc = wrapScenario(parseScenario(migrated.scenario));
  if (migrated.exercise === undefined) return doc;
  const e = object(migrated.exercise, 'exercise');
  const number = (key: string, min: number, max: number) => {
    const n = e[key];
    if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) throw new ScenarioError(`exercise.${key}`, 'Outside supported range');
    return n;
  };
  if (e.lessonId !== undefined && !EXERCISE_LESSON_IDS.includes(e.lessonId as ExerciseLessonId)) throw new ScenarioError('exercise.lessonId', 'Unknown exercise lesson');
  const lengthM = number('lengthM', 0.1, 1000), widthM = number('widthM', 0.1, 1000), involvedFraction = number('involvedFraction', 0, 1);
  if (!Array.isArray(e.assignments)) throw new ScenarioError('exercise.assignments', 'Expected array');
  const valid = new Set(terminals(doc.scenario).map(t => t.nozzle.id!)), seen = new Set<string>();
  const assignments = e.assignments.map((value, i): Assignment => {
    const a = object(value, `exercise.assignments.${i}`);
    if (typeof a.nozzleId !== 'string' || !['attack', 'confinement', 'backup'].includes(String(a.role))) throw new ScenarioError(`exercise.assignments.${i}`, 'Invalid assignment');
    if (!valid.has(a.nozzleId) || seen.has(a.nozzleId)) throw new ScenarioError(`exercise.assignments.${i}.nozzleId`, 'Missing, ineligible or duplicate terminal');
    seen.add(a.nozzleId);
    return { nozzleId: a.nozzleId, role: a.role as Assignment['role'] };
  });
  return { ...doc, exercise: { lengthM, widthM, involvedFraction, assignments, ...(e.lessonId === undefined ? {} : { lessonId: e.lessonId as ExerciseLessonId }) } };
}
/** Keep old hydraulic-only exports readable by the previous app. */
export const portableDocument = (doc: AppDocument) => doc.exercise ? doc : doc.scenario;

/** Removal/replacement clears assignments in the same edit; undo restores both. */
export function withScenario(doc: AppDocument, scenario: ParsedScenario): AppDocument {
  if (!doc.exercise) return { ...doc, scenario };
  const before = terminals(doc.scenario), after = terminals(scenario);
  const assignments = doc.exercise.assignments.filter(a => {
    const old = before.find(t => t.nozzle.id === a.nozzleId);
    const next = after.find(t => t.nozzle.id === a.nozzleId);
    return old && next && old.nozzle.specId === next.nozzle.specId && old.nozzle.design === next.nozzle.design && old.nozzle.tipIn === next.nozzle.tipIn;
  });
  return { ...doc, scenario, exercise: assignments.length === doc.exercise.assignments.length ? doc.exercise : { ...doc.exercise, assignments } };
}

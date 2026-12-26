import { branchesOf, migrate, parseScenario, ScenarioError, type Migration, type ParsedScenario, type Scenario, type ScenarioBranch } from '../hydraulics/scenario.ts';

/** A nozzle's role in the NFA practice, by the nozzle's element id (document version 2). */
export type Assignment = { nozzleId: string; role: 'attack' | 'confinement' | 'backup' };
export const EXERCISE_LESSON_IDS = ['diameter', 'nozzle-capacity', 'second-discharge'] as const;
export type ExerciseLessonId = typeof EXERCISE_LESSON_IDS[number];
export type Exercise = { lessonId?: ExerciseLessonId; lengthM: number; widthM: number; involvedFraction: number; assignments: Assignment[] };
/**
 * Teaching text carried by the document (version 3; UX.md "Guided scenarios").
 * Numbers are tokens, `{p:140}` psi, `{q:95}` US gpm, `{l:3}` metres, so the
 * view shows them in the person's units.
 */
export type Guide = { purpose: string; steps: string[]; expect?: string; predict?: Prediction };
/** A question asked before the steps (version 4; UX.md "Predict first"); `answer` indexes `choices`. */
export type Prediction = { question: string; choices: string[]; answer: number };
export type AppDocument = { schema: 'simulador-hidraulico/document'; version: typeof DOCUMENT_VERSION; scenario: ParsedScenario; exercise?: Exercise; guide?: Guide };
/** The document version this build writes and reads after migration. */
export const DOCUMENT_VERSION = 4;
/** A guide number token: kind (p psi, q gpm, l metres) and value. */
export const GUIDE_TOKEN = /\{([pql]):(-?\d+(?:\.\d+)?)\}/g;
export const GUIDE_LIMITS = { purpose: 200, step: 300, expect: 300, steps: 6, question: 200, choice: 80, choices: 4 } as const;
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
  /** 2 → 3: adds the optional guide; no version 2 document had one. */
  2: (raw) => ({ ...raw, version: 3 }),
  /** 3 → 4: adds the guide's optional prediction; no version 3 document had one. */
  3: (raw) => ({ ...raw, version: 4 }),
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
  const base = wrapScenario(parseScenario(migrated.scenario));
  const doc = migrated.guide === undefined ? base : { ...base, guide: parseGuide(migrated.guide) };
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
function guideText(value: unknown, path: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new ScenarioError(path, `Expected text of 1–${max} characters`);
  if (/[{}]/.test(value.replace(GUIDE_TOKEN, ''))) throw new ScenarioError(path, 'Braces only in {p:n}, {q:n} or {l:n} number tokens');
  return value.trim();
}
function parseGuide(value: unknown): Guide {
  const g = object(value, 'guide');
  if (!Array.isArray(g.steps) || g.steps.length < 1 || g.steps.length > GUIDE_LIMITS.steps) throw new ScenarioError('guide.steps', `Expected 1–${GUIDE_LIMITS.steps} steps`);
  const guide: Guide = {
    purpose: guideText(g.purpose, 'guide.purpose', GUIDE_LIMITS.purpose),
    steps: g.steps.map((step, i) => guideText(step, `guide.steps.${i}`, GUIDE_LIMITS.step)),
  };
  if (g.expect !== undefined) guide.expect = guideText(g.expect, 'guide.expect', GUIDE_LIMITS.expect);
  if (g.predict !== undefined) guide.predict = parsePrediction(g.predict);
  return guide;
}
function parsePrediction(value: unknown): Prediction {
  const p = object(value, 'guide.predict');
  if (!Array.isArray(p.choices) || p.choices.length < 2 || p.choices.length > GUIDE_LIMITS.choices) throw new ScenarioError('guide.predict.choices', `Expected 2–${GUIDE_LIMITS.choices} choices`);
  const choices = p.choices.map((c, i) => guideText(c, `guide.predict.choices.${i}`, GUIDE_LIMITS.choice));
  if (!Number.isInteger(p.answer) || (p.answer as number) < 0 || (p.answer as number) >= choices.length) throw new ScenarioError('guide.predict.answer', 'Expected the index of a choice');
  return { question: guideText(p.question, 'guide.predict.question', GUIDE_LIMITS.question), choices, answer: p.answer as number };
}
/** Keep old hydraulic-only exports readable by the previous app. */
export const portableDocument = (doc: AppDocument) => doc.exercise || doc.guide ? doc : doc.scenario;

/** The same text for the same lay, whatever the order its fields were written in: edits and the parser do not write them alike. */
export const layKey = (doc: AppDocument): string =>
  JSON.stringify(doc, (_, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value,
  );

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

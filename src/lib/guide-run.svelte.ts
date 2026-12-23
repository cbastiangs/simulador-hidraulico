import type { Guide } from "../model/document.ts";

export type GuidePage = { kind: "start" } | { kind: "ask" } | { kind: "step"; index: number } | { kind: "result" };

/** A guide's pages in order (docs/UX.md §6): what it is for, the question if it has one, the steps, what to expect. */
export function guidePages(guide: Guide): GuidePage[] {
  return [
    { kind: "start" },
    ...(guide.predict ? [{ kind: "ask" } as const] : []),
    ...guide.steps.map((_, index) => ({ kind: "step", index }) as const),
    ...(guide.expect || guide.predict ? [{ kind: "result" } as const] : []),
  ];
}

/** Where someone is in the open lay's guide. View state: it outlives a change of screen, never a reload. */
export class GuideRun {
  page = $state(0);
  pick = $state<number | null>(null);
  /** The result was shown, so the guess no longer changes. */
  revealed = $state(false);
  hidden = $state(false);
}

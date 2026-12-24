import { createStage, type Stage } from "./stage.ts";

/** What a lost graphics card gets to come back by itself. */
const PATIENCE_MS = 5000;

/** Why there is no picture: this browser never drew one, or its graphics card went away and stayed away. */
export type Trouble = "never" | "lost";

/**
 * A 3D picture's life on its canvas (docs/UX.md §11, "States"): made when the
 * canvas is there and gone with it. `build` puts the scene on its stage.
 */
export function createPicture<Scene extends { flow(seconds: number): boolean; dispose(): void }>(
  canvas: () => HTMLCanvasElement | undefined,
  build: (stage: Stage) => Scene,
) {
  let stage = $state.raw<Stage | null>(null);
  let scene = $state.raw<Scene | null>(null);
  let trouble = $state<Trouble | null>(null);
  let away = $state(false);
  let attempt = $state(0);

  $effect(() => {
    const on = canvas();
    if (!on) return;
    let patience: ReturnType<typeof setTimeout> | undefined;
    let made: Stage;
    try {
      made = createStage(on, {
        lost() {
          away = true;
          patience = setTimeout(() => (trouble = "lost"), PATIENCE_MS);
        },
        restored() {
          away = false;
          clearTimeout(patience);
        },
      });
    } catch {
      trouble = "never";
      return;
    }
    const built = build(made);
    made.onFrame = (seconds) => built.flow(seconds);
    stage = made;
    scene = built;
    return () => {
      clearTimeout(patience);
      built.dispose();
      made.dispose();
      stage = scene = null;
    };
  });

  return {
    get stage() { return stage; },
    get scene() { return scene; },
    get trouble() { return trouble; },
    /** Lost, and perhaps coming back. */
    get away() { return away; },
    /** Counts the tries: a lost canvas cannot be drawn on again, so each try has a new one. */
    get attempt() { return attempt; },
    retry() {
      trouble = null;
      away = false;
      attempt += 1;
    },
  };
}

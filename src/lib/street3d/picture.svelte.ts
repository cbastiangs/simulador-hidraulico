import { createStreet, type Street } from "./scene.ts";
import { createStage, type Stage } from "./stage.ts";

/** What a lost graphics card gets to come back by itself. */
const PATIENCE_MS = 5000;

/**
 * The picture's life on its canvas (docs/UX.md §11, "States"): made when the
 * canvas is there and gone with it. `trouble` says why there is none: this
 * browser never drew one, or its graphics card went away and stayed away.
 */
export function createPicture(canvas: () => HTMLCanvasElement | undefined) {
  let stage = $state.raw<Stage | null>(null);
  let street = $state.raw<Street | null>(null);
  let trouble = $state<"never" | "lost" | null>(null);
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
    const built = createStreet(made, () => made.draw());
    made.onFrame = built.flow;
    stage = made;
    street = built;
    return () => {
      clearTimeout(patience);
      built.dispose();
      made.dispose();
      stage = street = null;
    };
  });

  return {
    get stage() { return stage; },
    get street() { return street; },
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

import { untrack } from "svelte";
import type { Vec3 } from "$lib/geometry/hose3d.ts";
import { between, frame, held, limited, moved, turned, zoomed, type Insets, type Orbit, type Viewport } from "$lib/geometry/orbit.ts";

/**
 * Where the 3D street is looked at from (docs/UX.md §11, "The camera"). It
 * moves when the person moves it, asks for a place or opens another lay, and
 * at no other time. View state: nothing here is stored.
 */

export type Direction = { yawDeg: number; pitchDeg: number };

export type CameraDeps = {
  /** The picture's size; 0 until it is measured. */
  view(): Viewport;
  /** What the whole lay is, and the room its signs need. */
  lay(): readonly Vec3[];
  insets(): Insets;
  /** The direction it opens from. */
  home(): Direction;
  /** Another lay: the view starts over. */
  resetKey(): string;
  /** Changes when something else asks for the whole lay. */
  fitSignal(): number;
  still(): boolean;
};

export type StreetCamera = ReturnType<typeof createStreetCamera>;

const GLIDE_MS = 420;
const START: Orbit = { target: { x: 0, y: 0, z: 0 }, yawDeg: 0, pitchDeg: 30, distanceM: 60 };

export function createStreetCamera(deps: CameraDeps) {
  let orbit = $state.raw<Orbit>(START);
  /** The direction the last whole view was asked from; null once the person has moved it. */
  let whole = $state.raw<Direction | null>(null);
  let raf = 0;

  const ready = () => deps.view().width > 0;
  const over = () => {
    const at = deps.lay();
    const [xs, zs] = [at.map((p) => p.x), at.map((p) => p.z)];
    return { x0: Math.min(...xs) - 20, x1: Math.max(...xs) + 25, z0: Math.min(...zs) - 20, z1: Math.max(...zs) + 20 };
  };

  const stop = () => cancelAnimationFrame(raf);
  function go(to: Orbit, smooth = true) {
    stop();
    if (!smooth || deps.still()) return void (orbit = limited(to));
    const from = orbit;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / GLIDE_MS));
      orbit = between(from, to, 1 - (1 - t) ** 3);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  /** By hand: at once, and never far from the lay. */
  function set(to: Orbit) {
    stop();
    whole = null;
    orbit = held(limited(to), over());
  }
  function showWhole(from: Direction, smooth = true) {
    if (!ready()) return;
    whole = from;
    go(frame(deps.lay(), deps.view(), from.yawDeg, from.pitchDeg, deps.insets()), smooth);
  }

  // Another lay opens from home, at once.
  $effect(() => {
    void deps.resetKey();
    if (!ready()) return;
    untrack(() => showWhole(deps.home(), false));
    return stop;
  });
  // A picture of another size keeps the whole lay in it, unless the person has gone somewhere.
  let size = "";
  $effect(() => {
    const { width, height } = deps.view();
    untrack(() => {
      const next = `${width} ${height}`;
      if (size && size !== next && whole) showWhole(whole, false);
      size = next;
    });
  });
  let signal = untrack(() => deps.fitSignal());
  $effect(() => {
    const next = deps.fitSignal();
    untrack(() => {
      if (next !== signal) showWhole(whole ?? orbit);
      signal = next;
    });
  });

  return {
    get orbit() { return orbit; },
    go: (to: Orbit) => { whole = null; go(to); },
    showWhole,
    turn: (dx: number, dy: number) => set(turned(orbit, dx, dy)),
    move: (dx: number, dy: number) => set(moved(orbit, deps.view(), dx, dy)),
    zoom: (by: number, x?: number, y?: number) => set(zoomed(orbit, deps.view(), by, x, y)),
    stop,
  };
}

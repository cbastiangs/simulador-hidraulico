import { untrack } from "svelte";
import { joints } from "$hydraulics/scenario.ts";
import type { readingsById } from "$hydraulics/solve.ts";
import { fogRadiusM } from "$lib/canvas/stream.ts";
import { layoutPressures } from "$lib/canvas/layout.ts";
import { placeSigns, signSize } from "$lib/canvas/signs.ts";
import { tagWidth } from "$lib/canvas/tag.svelte.ts";
import { u } from "$lib/display-units.svelte.ts";
import { floorTag } from "$lib/format/place.ts";
import { signText } from "$lib/format/signs.ts";
import { padUnder, type Lay3d } from "$lib/geometry/lay3d.ts";
import { scaleAt, type Orbit, type ScreenPoint, type Viewport } from "$lib/geometry/orbit.ts";
import { reachLabel } from "$lib/readings.ts";
import { crewBox, markSpot, truckBox, type Box, type Mark, type Project } from "./pick.ts";
import { nozzleFlow, type JetIn, type LineIn } from "./state.ts";

/**
 * What is written over the 3D street (docs/UX.md §11): the pressure signs on
 * their posts, how far each stream reaches, and how many floors up the
 * followed nozzle is. Upright and in screen px. While the picture turns, a
 * sign goes with its coupling; the signs are arranged again when it rests, so
 * they never jump over each other under the hand.
 */

export type LabelDeps = {
  view(): Viewport;
  orbit(): Orbit;
  project(): Project;
  lay(): Lay3d;
  lines(): readonly LineIn[];
  marks(): readonly Mark[];
  jets(): ReadonlyMap<string, JetIn>;
  readings(): ReturnType<typeof readingsById>;
  chosen(mark: Mark): boolean;
  /** A line's colour, where there is more than one. */
  colourOf(line: LineIn): string | null;
  floorM(): number;
  phone(): boolean;
  still(): boolean;
  /** Every pressure, or only the ones that warn. */
  all(): boolean;
  /** A part is in someone's hand: its own tag says where it is. */
  holding(): boolean;
};

const REST_MS = 110;
const SETTLE_MS = 220;
/** Where along its stream a reach label may stand, best first. */
const ALONG = [0.5, 0.6, 0.4, 0.7, 0.32, 0.8, 0.9];

const touch = (a: Box, b: Box, gap = 4) => a.x1 < b.x2 + gap && a.x2 > b.x1 - gap && a.y1 < b.y2 + gap && a.y2 > b.y1 - gap;

export function createLabels(deps: LabelDeps) {
  const signPx = $derived(deps.phone() ? 21 : 26);
  const rise = $derived(deps.phone() ? 25 : 46);
  const spots = $derived(new Map(deps.marks().map((m) => [m.key, markSpot(m, deps.lay(), deps.project(), deps.phone() ? 19 : 27)])));
  const inView = (p: ScreenPoint | undefined, by = 0): p is ScreenPoint => {
    const { width, height } = deps.view();
    return !!p && p.depthM > 0.5 && p.x > -by && p.x < width + by && p.y > -by && p.y < height + by;
  };

  /* --------------------------------------------------------------- signs */

  /** Joints that do not fit, by line; a wye is its own joint. */
  const missing = $derived(new Map(deps.lines().map((l) => [l.key, joints(l.view.line).filter((j) => j.missing && !l.view.junctions.some((w) => !w.pump && w.joint === j.index))])));
  const signs = $derived.by(() => {
    const psi = new Map(deps.lines().map((l) => [l.key, layoutPressures(l.view.line, l.result, deps.readings().hoses)]));
    return deps.marks().flatMap((mark) => {
      const { line, index, end } = mark;
      const text = signText({
        at: end ? "nozzle" : index ? "joint" : "pump",
        line: line.view.line, result: line.result, psi: psi.get(line.key)![index], flowGpm: nozzleFlow(line, deps.readings()),
        missing: missing.get(line.key)!.find((j) => j.index === index),
        brief: deps.phone() && deps.lines().length > 1,
      }, u);
      if (!deps.all() && !text.warn && !(end && text.rows.length)) return [];
      return [{ mark, ...text, on: deps.chosen(mark), box: signSize(text.value, u.pressure, signPx, text.rows, text.warn) }];
    });
  });
  /** From each mark to its plate, px. */
  let seats = $state.raw<ReadonlyMap<string, { dx: number; dy: number }>>(new Map());

  /** The plates to draw, the nearer ones over the further ones. */
  const plates = $derived(
    signs.flatMap((s) => {
      const spot = spots.get(s.mark.key);
      if (!inView(spot, 4)) return [];
      const seat = seats.get(s.mark.key) ?? { dx: 0, dy: -rise - s.box.h / 2 };
      // At the edge of the view a plate slides along its post to stay whole.
      const half = s.box.w / 2;
      const x = Math.max(spot.x - half + 8, Math.min(spot.x + half - 8, Math.max(half + 4, Math.min(deps.view().width - half - 4, spot.x + seat.dx))));
      return [{ ...s, spot, x, y: Math.max(s.box.h / 2 + 3, spot.y + seat.dy) }];
    }).sort((a, b) => b.spot.depthM - a.spot.depthM),
  );

  /* --------------------------------------------------------------- reach */

  const reaches = $derived([...deps.jets()].flatMap(([id, jet]) => {
    if (Math.max(jet.reach.reachM, jet.reach.riseScaleM) * scaleAt(deps.orbit(), deps.view()) < 40) return [];
    const text = reachLabel(jet.reach, jet.nozzle.aimDeg, u);
    const dot = deps.colourOf(jet.line);
    return [{ id, points: jet.stream.points, text, dot, w: tagWidth(text, !!dot), own: jet.line.edited, liftM: fogRadiusM(jet.nozzle, jet.reach.reachM) }];
  }));
  type Reach = (typeof reaches)[number];
  /** Where on its stream each label is, 0 to 1; one with no clear place is left to the drawer. */
  let along = $state.raw<ReadonlyMap<string, number>>(new Map());
  function reachSpot(r: Reach, t: number) {
    // A phone keeps the followed line's in the corner, as the side view does.
    if (deps.phone() && r.own) return { x: deps.view().width - r.w / 2 - 8, y: 21 };
    const on = r.points[Math.round(t * (r.points.length - 1))];
    const p = deps.project()({ ...on, y: on.y + r.liftM });
    return inView(p) ? { x: p.x, y: p.y - 24 } : null;
  }
  const reachTags = $derived(reaches.flatMap((r) => {
    const t = along.get(r.id);
    const at = t === undefined ? null : reachSpot(r, t);
    return at ? [{ id: r.id, text: r.text, dot: r.dot, ...at }] : [];
  }));

  /* --------------------------------------------------------- arrangement */

  function arrange() {
    const { width, height } = deps.view();
    const [lay, project] = [deps.lay(), deps.project()];
    const seen = signs.filter((s) => inView(spots.get(s.mark.key)));
    const solid: Box[] = [truckBox(project), ...lay.nozzles.map((n) => crewBox(n.at, project))];
    const hose = lay.hoses.flatMap((h) => h.path.filter((_, i) => i % 6 === 0).map(project));
    const at = placeSigns(
      seen.map((s) => ({ ...spots.get(s.mark.key)!, ...s.box, first: s.mark.end, keep: s.mark.end && s.mark.line.edited })),
      rise, solid, hose, 6, width - 6, 4,
    );
    const next = new Map(seats);
    seen.forEach((s, i) => {
      const p = spots.get(s.mark.key)!;
      next.set(s.mark.key, { dx: at[i].x - p.x, dy: at[i].y - p.y });
    });
    seats = next;

    const taken = [...solid, ...seen.map((s, i): Box => ({ x1: at[i].x - s.box.w / 2, x2: at[i].x + s.box.w / 2, y1: at[i].y - s.box.h / 2, y2: at[i].y + s.box.h / 2 }))];
    const places = new Map<string, number>();
    for (const r of reaches)
      for (const t of ALONG) {
        const p = reachSpot(r, t);
        if (!p) continue;
        const box = { x1: p.x - r.w / 2, x2: p.x + r.w / 2, y1: p.y - 13, y2: p.y + 13 };
        if (box.x1 < 4 || box.x2 > width - 4 || box.y1 < 4 || box.y2 > height - 4 || taken.some((q) => touch(box, q))) continue;
        places.set(r.id, t);
        taken.push(box);
        break;
      }
    along = places;
  }

  let settling = $state(false);
  let restedAt: Orbit | null = null;
  $effect(() => {
    void [signs, spots, reaches];
    const orbit = deps.orbit();
    if (!deps.view().width) return;
    // Something was edited or read anew: at once. The camera is moving: when it stops.
    const now = restedAt === orbit;
    const place = () => untrack(() => {
      settling = !now && !deps.still();
      arrange();
      restedAt = orbit;
    });
    if (now) return place();
    const timer = setTimeout(place, REST_MS);
    return () => clearTimeout(timer);
  });
  $effect(() => {
    if (!settling) return;
    const timer = setTimeout(() => (settling = false), SETTLE_MS);
    return () => clearTimeout(timer);
  });

  /* -------------------------------------------------------------- floors */

  /** Beside the followed line's building, how many floors up its nozzle is (a computer only: a phone has the panel). */
  const floorBar = $derived.by(() => {
    const [lay, project, floorM] = [deps.lay(), deps.project(), deps.floorM()];
    const own = deps.lines().find((l) => l.edited)?.view.nozzleId;
    const crew = lay.nozzles.find((n) => n.id === own);
    const pad = crew && padUnder(lay.pads, crew.at);
    const text = crew ? floorTag(crew.at.y, floorM) : null;
    if (deps.phone() || deps.holding() || !pad || !text || pad.topM < 0.5) return null;
    const corners = [pad.x0, pad.x1].map((x) => project({ x, y: 0, z: pad.z1 }));
    const x = corners[1].x >= corners[0].x ? pad.x1 : pad.x0;
    const level = (y: number) => project({ x, y, z: pad.z1 });
    const [foot, top] = [level(0), level(pad.topM)];
    if (!inView(foot) || !inView(top)) return null;
    const floors = Array.from({ length: Math.floor(pad.topM / floorM + 0.01) }, (_, i) => (i + 1) * floorM);
    const half = Math.floor(floors.length / 2);
    const tag = (label: string, y: number) => {
      const half = tagWidth(label) / 2;
      return { text: label, x: Math.min(level(y).x + 27 + half, deps.view().width - half - 6), y: level(y).y + 2 };
    };
    return {
      d: `M${foot.x + 16} ${foot.y}L${top.x + 16} ${top.y}${[0, ...floors].map((y) => `M${level(y).x + 10} ${level(y).y}h12`).join("")}`,
      tags: [tag(text, pad.topM), ...(floors.length > 5 ? [tag(`Piso ${half + 1}`, half * floorM)] : [])],
    };
  });

  return {
    inView,
    get signPx() { return signPx; },
    /** Where each stop's mark is, by its key. */
    get spots(): ReadonlyMap<string, ScreenPoint> { return spots; },
    get plates() { return plates; },
    get reaches() { return reachTags; },
    get floorBar() { return floorBar; },
    /** The signs are gliding to where they stand now. */
    get settling() { return settling; },
  };
}

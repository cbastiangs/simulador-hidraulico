// The small picture of a lay in the picker (docs/UX.md §6): the lay's own
// hoses, floors and lines, simplified. Runs share one scale with a floor, and
// heights are exaggerated so that a storey can be seen at this size.

import type { Scenario, ScenarioBranch } from "../hydraulics/scenario.ts";
import { runsOf } from "../model/line.ts";
import type { SpecialScenarioId } from "../state/session.svelte.ts";

export const PICTURE = { width: 200, height: 92, ground: 76 } as const;

export type PictureHose = { d: string; width: number; water?: boolean };
export type PictureShape = { kind: "truck" | "building" | "hydrant" | "pool" | "ladder"; x: number; y: number; w: number; h: number };
export type LayPicture = { hoses: PictureHose[]; joints: { x: number; y: number }[]; streams: string[]; shapes: PictureShape[]; ground: number };

/** Least run the picture spans, so that a short line looks short. */
const MIN_SPAN_M = 38;
const START_X = 16;
const SPAN_PX = 138;
const MAX_PX_PER_M_UP = 6;
/** Room between the road and the top of a nozzle's stream. */
const RISE_PX = 58;
const SECOND_LANE_PX = 9;

const wide = (diameterIn: number) => (diameterIn >= 2.4 ? 11 : 6);
const at = (n: number) => Math.round(n * 10) / 10;
const stream = (x: number, y: number) => `M${at(x)} ${at(y)}q20 -22 40 0`;
/** Along the ground, then up to the end, as the street draws a climbing hose; into its own lane at once. */
function hosePath(x1: number, y1: number, x2: number, y2: number, lane: boolean) {
  if (lane) return `M${at(x1)} ${at(y1)}C${at(x1 + 8)} ${at(y1)} ${at(x1 + 8)} ${at(y2)} ${at(x1 + 16)} ${at(y2)}L${at(x2)} ${at(y2)}`;
  const turn = Math.max(x1, x2 - 24);
  const bend = Math.min(12, (x2 - turn) / 2);
  return `M${at(x1)} ${at(y1)}L${at(turn)} ${at(y1)}C${at(turn + bend)} ${at(y1)} ${at(x2 - bend)} ${at(y2)} ${at(x2)} ${at(y2)}`;
}

type Segment = Pick<ScenarioBranch, "sections" | "nozzle" | "wye">;
type Run = { fromM: number; toM: number; fromHeightM: number; toHeightM: number; fromLane: number; lane: number; diameterIn: number };

export function layPicture(scenario: Scenario): LayPicture {
  const runs: Run[] = [];
  const ends: { m: number; heightM: number; lane: number; flows: boolean }[] = [];
  const walk = (segment: Segment, m: number, heightM: number, fromLane: number, lane: number, open: boolean) => {
    const lengths = runsOf(segment.sections);
    segment.sections.forEach((s, i) => {
      runs.push({ fromM: m, toM: m + lengths[i], fromHeightM: heightM, toHeightM: s.endElevationM, fromLane: i ? lane : fromLane, lane, diameterIn: s.diameterIn });
      m += lengths[i];
      heightM = s.endElevationM;
    });
    const reached = segment.sections.length ? lane : fromLane;
    if (segment.wye) segment.wye.branches.forEach((b, i) => walk(b, m, heightM, reached, i ? 1 : reached, open && b.open));
    else ends.push({ m, heightM, lane: reached, flows: open && segment.nozzle.open });
  };
  // An outlet with nothing connected has nothing to draw.
  if (scenario.discharges) scenario.discharges.filter((d) => d.sections.length).forEach((d, i) => walk(d, 0, 0, 0, i ? 1 : 0, d.open));
  else walk(scenario, 0, 0, 0, 0, true);

  const heights = [0, ...runs.map((r) => r.toHeightM)];
  const highest = Math.max(...heights);
  const lowest = Math.min(...heights);
  const across = SPAN_PX / Math.max(MIN_SPAN_M, ...ends.map((e) => e.m));
  const up = Math.min(MAX_PX_PER_M_UP, RISE_PX / Math.max(1, highest - lowest));
  const ground = PICTURE.ground + lowest * up;
  const x = (m: number) => START_X + m * across;
  // Two lines on the ground lie side by side; one on a floor stands clear already.
  const y = (heightM: number, lane: number) => ground - 4 - heightM * up + (heightM === 0 ? lane * SECOND_LANE_PX : 0);
  return {
    ground,
    shapes: [],
    hoses: runs.map((r) => ({ d: hosePath(x(r.fromM), y(r.fromHeightM, r.fromLane), x(r.toM), y(r.toHeightM, r.lane), r.fromHeightM === r.toHeightM && r.fromLane !== r.lane), width: wide(r.diameterIn) })),
    joints: [{ x: x(0), y: y(0, 0) }, ...runs.map((r) => ({ x: x(r.toM), y: y(r.toHeightM, r.lane) }))],
    streams: ends.filter((e) => e.flows && runs.length).map((e) => stream(x(e.m), y(e.heightM, e.lane))),
  };
}

const G = PICTURE.ground;
const truck = (x: number): PictureShape => ({ kind: "truck", x, y: G - 25, w: 46, h: 20 });
const line = (d: string, width = 6, water = false): PictureHose => ({ d, width, water });

/** What has no lay to draw from: the scenarios with several trucks, and the two practices with a page of their own. */
export const FIXED_PICTURES: Readonly<Record<SpecialScenarioId | "hidrante" | "piscina", LayPicture>> = {
  relay: {
    ground: G,
    shapes: [truck(6), truck(92)],
    hoses: [line(`M52 ${G - 12}H92`, 11), line(`M138 ${G - 12}H160`)],
    joints: [{ x: 52, y: G - 12 }, { x: 138, y: G - 12 }, { x: 160, y: G - 12 }],
    streams: [`M160 ${G - 12}q14 -24 30 4`],
  },
  siamese: {
    ground: G,
    shapes: [truck(8)],
    hoses: [line(`M54 ${G - 12}C66 ${G - 36} 94 ${G - 36} 112 ${G - 12}`), line(`M54 ${G - 12}C66 ${G + 4} 94 ${G + 4} 112 ${G - 12}`), line(`M112 ${G - 12}H146`, 11)],
    joints: [{ x: 54, y: G - 12 }, { x: 112, y: G - 12 }, { x: 146, y: G - 12 }],
    streams: [`M146 ${G - 12}q20 -40 46 0`],
  },
  standpipe: {
    ground: G,
    shapes: [truck(8), { kind: "building", x: 96, y: 10, w: 48, h: G - 10 }],
    hoses: [line(`M54 ${G - 8}H110V26`, 6), line(`M110 26H138`)],
    joints: [{ x: 54, y: G - 8 }, { x: 110, y: 26 }, { x: 138, y: 26 }],
    streams: ["M138 26q20 -16 40 6"],
  },
  plt11: {
    ground: G,
    shapes: [{ kind: "ladder", x: 34, y: G - 24, w: 78, h: 40 }, truck(10)],
    hoses: [],
    joints: [{ x: 112, y: G - 64 }],
    streams: [`M112 ${G - 64}q34 -6 58 60`],
  },
  hidrante: {
    ground: G,
    shapes: [{ kind: "hydrant", x: 24, y: G - 24, w: 14, h: 24 }, truck(130)],
    hoses: [line(`M38 ${G - 12}C70 ${G - 12} 96 ${G - 8} 130 ${G - 8}`, 11, true)],
    joints: [{ x: 38, y: G - 12 }, { x: 130, y: G - 8 }],
    streams: [],
  },
  piscina: {
    ground: G - 14,
    shapes: [{ kind: "pool", x: 16, y: G - 14, w: 66, h: 22 }, { ...truck(130), y: G - 39 }],
    hoses: [line(`M58 ${G}V${G - 32}C58 ${G - 44} 84 ${G - 22} 130 ${G - 22}`, 11, true)],
    joints: [{ x: 130, y: G - 22 }],
    streams: [],
  },
};

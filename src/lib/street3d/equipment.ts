import { TRUCK_OUTLET_X } from "$lib/canvas/street-equipment.ts";
import { GEAR, type Look } from "./look.ts";
import { solids, type P3 } from "./solids.ts";

/**
 * Truck, crew and fittings as solids, in metres (docs/UX.md §11). The truck
 * and the firefighters are the side view's own (canvas/StreetTruck.svelte,
 * Firefighter.svelte) given a width, so from the front they match.
 */

const HALF = 1.22;

/** The pumper: x = 0 at its rear bumper and negative towards the cab, as in the side view. `outlets` are its rear discharges. */
export function truck(look: Look, outlets: readonly { y: number; z: number }[]) {
  const s = solids();
  const paint = look.hose;
  const seam = look.night ? "#A6231A" : "#981B13";
  const both = (draw: (z: number, out: number) => void) => {
    draw(HALF, 1);
    draw(-HALF, -1);
  };
  /** A flat shape on both flanks, its outline in x and y. */
  const flank = (hex: string, outline: readonly (readonly [number, number])[], out = 0.012) =>
    both((z, sign) => s.slab(hex, outline, sign > 0 ? z : z - out, sign > 0 ? z + out : z));
  const strip = (hex: string, x0: number, y0: number, x1: number, y1: number, out = 0.012) => flank(hex, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], out);

  s.box("#20272D", [-9.55, 0.48, -0.95], [-0.15, 0.9, 0.95], { open: "" });
  // Cab, body and the gap between them.
  s.slab(paint, [[-9.62, 0.78], [-9.62, 1.62], [-9.24, 2.66], [-9.1, 2.82], [-8.96, 2.86], [-6.52, 2.86], [-6.38, 2.8], [-6.36, 2.7], [-6.36, 0.78]], -HALF, HALF);
  s.slab(paint, [[-6.28, 0.78], [-6.28, 2.62], [-0.12, 2.62], [-0.12, 0.78]], -HALF, HALF);
  s.box(seam, [-6.36, 0.9, -1.1], [-6.28, 2.55, 1.1]);
  for (const x of [-8, -6.6]) strip(seam, x - 0.03, 0.82, x + 0.03, 2.7, 0.008);

  // Glass: two windows on each side and the windscreen.
  flank("#22323C", [[-9.22, 1.74], [-8.94, 2.52], [-8.8, 2.62], [-8.1, 2.62], [-8.1, 1.74]], 0.016);
  flank("#22323C", [[-7.9, 1.74], [-7.9, 2.62], [-6.72, 2.62], [-6.72, 1.74]], 0.016);
  flank("#56707F", [[-8.96, 1.84], [-8.72, 2.5], [-8.46, 2.5], [-8.7, 1.84]], 0.022);
  flank("#56707F", [[-7.7, 1.84], [-7.46, 2.5], [-7.16, 2.5], [-7.4, 1.84]], 0.022);
  const screen = (hex: string, z0: number, z1: number, low: number, high: number, out: number) => {
    const at = (y: number): [number, number] => [-9.62 + ((y - 1.62) / 1.04) * 0.38 - out, y + out * 0.36];
    const [a, b] = [at(low), at(high)];
    s.face(hex, [a[0], a[1], z0], [a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0]);
  };
  screen("#22323C", -1.06, 1.06, 1.72, 2.6, 0.012);
  screen("#56707F", 0.25, 0.6, 1.8, 2.52, 0.018);
  screen("#20272D", -0.03, 0.03, 1.72, 2.6, 0.02);

  // White and yellow stripes round the flanks and the front.
  strip("#FFFFFF", -9.6, 1.23, -0.12, 1.45, 0.014);
  strip("#F2B51D", -9.6, 1.135, -0.12, 1.205, 0.014);
  s.box("#FFFFFF", [-9.636, 1.23, -HALF], [-9.62, 1.45, HALF]);
  s.box("#F2B51D", [-9.636, 1.135, -HALF], [-9.62, 1.205, HALF]);
  // Grille, lamps, bumper and mirrors.
  s.box("#20272D", [-9.65, 0.82, -0.62], [-9.62, 1.1, 0.62]);
  for (const z of [-0.95, 0.95]) {
    s.box("#FFF3C4", [-9.67, 0.86, z - 0.16], [-9.6, 1.1, z + 0.16]);
    s.box("#20272D", [-9.35, 1.95, z > 0 ? HALF + 0.06 : -HALF - 0.3], [-9.25, 2.45, z > 0 ? HALF + 0.3 : -HALF - 0.06]);
  }
  s.box("#AEB8C0", [-9.86, 0.46, -1.2], [-9.56, 0.8, 1.2], { open: "" });

  // Roller shutters on both flanks.
  for (const [x, w, h] of [[-6.05, 1.3, 1.5], [-4.55, 1.6, 0.76], [-1.9, 1.15, 1.5]]) {
    strip("#AEB8C0", x, 2.4 - h, x + w, 2.4, 0.02);
    for (let i = 1; i < Math.floor(h / 0.2); i++) strip("#87939C", x + 0.05, 2.4 - 0.2 * i - 0.02, x + w - 0.05, 2.4 - 0.2 * i + 0.02, 0.024);
  }
  // Pump panel on the driver's side: gauges over a steel plate, where its operator stands.
  s.box("#87939C", [-2.86, 1.5, HALF], [-2.02, 2.42, HALF + 0.03]);
  for (const [x, y, r] of [[-2.65, 2.18, 0.11], [-2.25, 2.18, 0.11], [-2.45, 1.86, 0.07], [-2.68, 1.72, 0.05], [-2.22, 1.72, 0.05]])
    s.bar("#FBFAF3", [x, y, HALF + 0.02], [x, y, HALF + 0.055], r, r, 12);

  // The rear: chevrons, and the outlets the hoses leave from.
  s.box("#1A2025", [-0.12, 0.85, -HALF], [-0.1, 2.55, HALF]);
  for (let i = -4; i < 9; i++) {
    const y = 0.75 + i * 0.36;
    const clip = (z: number, h: number): P3 => [-0.095, Math.min(2.5, Math.max(0.9, h)), z];
    for (const sign of [1, -1]) {
      const p = [clip(sign * 1.18, y), clip(sign * 0.55, y + 0.63), clip(sign * 0.55, y + 0.81), clip(sign * 1.18, y + 0.18)];
      if (p[1][1] - p[0][1] < 0.01 && p[3][1] - p[0][1] < 0.01) continue;
      if (sign > 0) s.face("#F2C21D", p[0], p[1], p[2], p[3]);
      else s.face("#F2C21D", p[3], p[2], p[1], p[0]);
    }
  }
  s.box("#AEB8C0", [-0.2, 0.42, -1.2], [0.06, 0.6, 1.2], { open: "" });
  for (const { y, z } of outlets) {
    s.bar("#8D98A0", [-0.14, y, z], [TRUCK_OUTLET_X - 0.03, y, z], 0.075, 0.075, 12);
    s.bar(GEAR.brass, [TRUCK_OUTLET_X - 0.12, y, z], [TRUCK_OUTLET_X, y, z], 0.1, 0.1, 12);
  }

  for (const x of [-7.7, -2.95]) {
    flank("#10161C", Array.from({ length: 13 }, (_, i) => [x + 0.76 * Math.cos((i / 12) * Math.PI), 0.78 + 0.74 * Math.sin((i / 12) * Math.PI)] as const), 0.01);
    both((z, sign) => {
      s.bar(GEAR.rubber, [x, 0.54, z - sign * 0.42], [x, 0.54, z + sign * 0.03], 0.54, 0.54, 20);
      s.bar(GEAR.light, [x, 0.54, z], [x, 0.54, z + sign * 0.045], 0.3, 0.3, 16);
      s.bar("#6A757D", [x, 0.54, z], [x, 0.54, z + sign * 0.07], 0.12, 0.12, 10);
    });
  }

  // On top: the folded hose in its bed, the ladder, the beacons.
  s.box("#20272D", [-5.95, 2.62, -0.85], [-0.4, 2.64, 0.6]);
  for (let i = 0; i < 7; i++) s.box(i % 2 ? GEAR.canvas : "#CBB07C", [-5.8, 2.62, -0.78 + i * 0.19], [-0.6, 2.72 + (i % 3) * 0.02, -0.6 + i * 0.19]);
  s.box(paint, [-6.28, 2.62, -HALF], [-0.12, 2.74, -HALF + 0.08]);
  s.box(paint, [-6.28, 2.62, HALF - 0.08], [-0.12, 2.74, HALF]);
  for (const y of [2.8, 3.06]) s.bar("#D0AE78", [-6.1, y, 0.95], [-0.4, y, 0.95], 0.035, 0.035, 6);
  for (let i = 0; i < 12; i++) s.bar("#D0AE78", [-5.9 + i * 0.48, 2.8, 0.95], [-5.9 + i * 0.48, 3.06, 0.95], 0.025, 0.025, 5, false);
  s.box("#20272D", [-8.62, 2.86, -0.85], [-7.02, 2.92, 0.85]);
  s.box("#F1432F", [-8.56, 2.92, -0.8], [-7.94, 3.11, 0.8]);
  s.box("#4A97E6", [-7.7, 2.92, -0.8], [-7.08, 3.11, 0.8]);
  return s.geometry();
}

/** Where the beacons are, for their light at night. */
export const BEACONS: readonly { x: number; colour: string }[] = [{ x: -8.25, colour: "#FF4A3A" }, { x: -7.39, colour: "#59A8FF" }];

/** A firefighter, feet at the origin, facing +x: holding a nozzle at the hands' height, or working the pump. */
export function firefighter(look: Look, job: "nozzle" | "pump") {
  const s = solids();
  const coat = job === "nozzle" ? "#D7A93C" : look.pumpCrew;
  const trousers = "#222A30";
  const band = "#FFF9D6";
  const stride = job === "nozzle" ? 0.3 : 0.08;
  for (const [x, z] of [[stride, 0.13], [-stride, -0.13]]) {
    s.bar(trousers, [x * 0.12, 0.86, z * 0.8], [x * 0.75, 0.42, z], 0.125, 0.1, 9);
    s.bar(trousers, [x * 0.75, 0.42, z], [x, 0.1, z], 0.1, 0.085, 9);
    s.bar(band, [x * 0.86, 0.29, z], [x * 0.92, 0.23, z], 0.099, 0.097, 9, false);
    s.box("#111111", [x - 0.11, 0, z - 0.07], [x + 0.19, 0.11, z + 0.07], { open: "b" });
  }
  // The coat, leaning a little into the nozzle.
  const lean = job === "nozzle" ? 0.07 : 0.02;
  s.ball(coat, [0, 0.84, 0], [0.19, 0.16, 0.235], { sides: 12, rows: 6 });
  s.bar(coat, [0, 0.8, 0], [lean, 1.36, 0], 0.205, 0.2, 12, false);
  s.ball(coat, [lean, 1.37, 0], [0.19, 0.15, 0.26], { sides: 12, rows: 6 });
  s.bar(band, [0.008, 0.93, 0], [0.016, 1, 0], 0.209, 0.209, 12, false);
  s.bar(band, [0.045, 1.2, 0], [0.052, 1.25, 0], 0.207, 0.207, 12, false);
  // Air cylinder.
  s.bar("#3A434B", [lean - 0.27, 0.94, 0], [lean - 0.23, 1.38, 0], 0.085, 0.085, 10);
  s.ball("#3A434B", [lean - 0.23, 1.38, 0], 0.085, { sides: 10, rows: 5 });
  s.bar("#E8C02A", [lean - 0.262, 1.02, 0], [lean - 0.255, 1.1, 0], 0.088, 0.088, 10, false);

  const arm = (shoulder: P3, elbow: P3, hand: P3) => {
    s.bar(coat, shoulder, elbow, 0.085, 0.072, 8);
    s.bar(coat, elbow, hand, 0.072, 0.056, 8);
    s.ball(coat, elbow, 0.074, { sides: 8, rows: 5 });
    s.ball("#2B2B2B", hand, 0.062, { sides: 8, rows: 5 });
  };
  if (job === "nozzle") {
    arm([lean, 1.38, 0.23], [0.2, 1.1, 0.27], [0.47, 1.1, 0.05]);
    arm([lean, 1.38, -0.23], [0.14, 1.08, -0.27], [0.3, 1.05, -0.05]);
  } else {
    arm([lean, 1.38, 0.23], [0.3, 1.2, 0.25], [0.5, 1.42, 0.16]);
    arm([lean, 1.38, -0.23], [0.28, 1.16, -0.25], [0.48, 1.3, -0.18]);
  }
  // Head and helmet, brim longer at the back.
  s.bar("#B98760", [lean, 1.46, 0], [lean + 0.01, 1.58, 0], 0.065, 0.065, 8, false);
  s.ball("#B98760", [lean + 0.03, 1.65, 0], [0.12, 0.13, 0.11], { sides: 10, rows: 7 });
  s.ball(look.hose, [lean + 0.01, 1.71, 0], [0.175, 0.2, 0.155], { sides: 14, rows: 5, to: 0.5 });
  s.ball(look.hose, [lean - 0.02, 1.712, 0], [0.25, 0.028, 0.2], { sides: 16, rows: 4 });
  s.box(band, [lean + 0.15, 1.74, -0.045], [lean + 0.19, 1.84, 0.045], { open: "" });
  return s.geometry();
}

/** A plain coupling: two lugged rings along x, centred. Length 0.16 m. */
export function coupling() {
  const s = solids();
  s.bar(GEAR.steel, [-0.08, 0, 0], [-0.006, 0, 0], 0.062, 0.062, 16);
  s.bar(GEAR.light, [0.006, 0, 0], [0.08, 0, 0], 0.062, 0.062, 16);
  s.bar(GEAR.dark, [-0.006, 0, 0], [0.006, 0, 0], 0.055, 0.055, 16, false);
  for (let i = 0; i < 3; i++) {
    const t = (i / 3) * Math.PI * 2 + 0.5;
    const [y, z] = [Math.cos(t) * 0.066, Math.sin(t) * 0.066];
    s.ball(GEAR.steel, [-0.043, y, z], 0.018, { sides: 7, rows: 5 });
    s.ball(GEAR.light, [0.043, y, z], 0.018, { sides: 7, rows: 5 });
  }
  return s.geometry();
}

/** A reducer or an increaser: a cone from one size to the other, in brass when someone put it there. */
export function adapter(upIn: number, downIn: number, auto: boolean) {
  const s = solids();
  const [r0, r1] = [upIn, downIn].map((d) => 0.022 + d * 0.0165);
  const metal = auto ? GEAR.steel : GEAR.brass;
  s.bar(GEAR.light, [-0.11, 0, 0], [-0.06, 0, 0], r0 + 0.008, r0 + 0.008, 16);
  s.bar(metal, [-0.06, 0, 0], [0.06, 0, 0], r0, r1, 16, false);
  s.bar(GEAR.light, [0.06, 0, 0], [0.11, 0, 0], r1 + 0.008, r1 + 0.008, 16);
  return s.geometry();
}

/** An in-line ball valve with its lever along the hose. */
export function valve() {
  const s = solids();
  s.bar(GEAR.steel, [-0.09, 0, 0], [0.09, 0, 0], 0.052, 0.052, 14);
  s.ball(GEAR.light, [0, 0, 0], 0.075, { sides: 14, rows: 8 });
  s.bar(GEAR.dark, [0, 0.06, 0], [0, 0.11, 0], 0.018, 0.018, 8);
  s.box(GEAR.red, [-0.02, 0.105, -0.018], [0.17, 0.125, 0.018], { open: "" });
  return s.geometry();
}

/**
 * A gated wye or trifurca lying on the ground, water going to +x: the inlet
 * swivel, the casting, and a barrel for each outlet at its own angle (degrees
 * to the right), with its quarter-turn handle: along the barrel when open,
 * across it when shut.
 */
export function wye(outlets: readonly { angleDeg: number; open: boolean; empty: boolean }[]) {
  const s = solids();
  s.bar(GEAR.brass, [-0.2, 0, 0], [-0.17, 0, 0], 0.068, 0.068, 16);
  s.bar(GEAR.steel, [-0.17, 0, 0], [-0.08, 0, 0], 0.062, 0.062, 16);
  for (const sign of [1, -1]) s.ball(GEAR.dark, [-0.125, 0, sign * 0.066], 0.018, { sides: 7, rows: 5 });
  s.ball(GEAR.light, [0, 0, 0], [0.11, 0.075, 0.1], { sides: 16, rows: 9 });
  for (const { angleDeg, open, empty } of outlets) {
    const t = (angleDeg * Math.PI) / 180;
    const [c, z] = [Math.cos(t), Math.sin(t)];
    const at = (m: number, y = 0, aside = 0): P3 => [c * m - z * aside, y, z * m + c * aside];
    s.bar(GEAR.steel, at(0.04), at(0.2), 0.045, 0.045, 14);
    s.bar(GEAR.brass, at(0.2), at(0.235), 0.054, 0.054, 14);
    if (empty && !open) s.bar(GEAR.dark, at(0.235), at(0.265), 0.054, 0.05, 14);
    s.bar(GEAR.dark, at(0.12, 0.04), at(0.12, 0.092), 0.016, 0.016, 8);
    // The handle, turned about its stem.
    if (open) {
      s.bar(GEAR.dark, at(0.1, 0.095), at(0.2, 0.095), 0.013, 0.013, 7);
      s.bar(GEAR.red, at(0.18, 0.095), at(0.27, 0.095), 0.02, 0.02, 8);
    } else {
      s.bar(GEAR.dark, at(0.12, 0.095, -0.02), at(0.12, 0.095, 0.08), 0.013, 0.013, 7);
      s.bar(GEAR.red, at(0.12, 0.095, 0.06), at(0.12, 0.095, 0.15), 0.02, 0.02, 8);
    }
  }
  return s.geometry();
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { drawnStream } from "../src/lib/canvas/stream.ts";
import { streamIn } from "../src/lib/geometry/stream3d.ts";

// The 3D street turns the side view's stream to where the nozzle points
// (docs/UX.md §11). Its label gives the engine's reach, so the arc under it
// must still be that long, whichever way it goes.

const SPAN_M = 44;
/** A stream is drawn in short straight pieces, so where one crosses the street is known to the centimetre. */
const PIECE_M = 0.01;
const near = (a, b, what, by = 1e-3) => assert.ok(Math.abs(a - b) < by, `${what}: ${a} ≠ ${b}`);
/** Along the ground from the tip. */
const out = (tip, p) => Math.hypot(p.x - tip.x, p.z - tip.z);

test("a stream in space is the side view's, turned", () => {
  const tip = { x: 12, y: 7.2, z: -3 };
  for (const aim of [15, 32, 60])
    for (const heading of [0, 40, -135, 180]) {
      const flat = drawnStream(SPAN_M, aim, tip.y);
      const stream = streamIn(tip, heading, aim, SPAN_M, []);
      near(stream.spanM, flat.spanM, "the span back to the nozzle's height");
      near(out(tip, stream.land), flat.landM, "where it lands", PIECE_M);
      near(stream.land.y, 0, "it lands on the street");
      near(stream.top.y - tip.y, Math.max(...flat.points.map((p) => -p.y)), "how high it goes");
      const way = (Math.atan2(stream.land.z - tip.z, stream.land.x - tip.x) * 180) / Math.PI;
      near(Math.cos(((way - heading) * Math.PI) / 180), 1, `the way it goes, at ${heading}°`);
    }
});

test("a stream stops at the roof or the wall it meets", () => {
  const tip = { x: 0, y: 1.2, z: 0 };
  const far = drawnStream(SPAN_M, 32, tip.y).landM;
  const roof = streamIn(tip, 0, 32, SPAN_M, [{ x0: far - 9, x1: far + 9, z0: -5, z1: 5, topM: 3 }]);
  assert.equal(roof.wall, false);
  near(roof.land.y, 3, "on the roof");
  const wall = streamIn(tip, 0, 32, SPAN_M, [{ x0: 6, x1: 16, z0: -5, z1: 5, topM: 30 }]);
  assert.equal(wall.wall, true);
  near(wall.land.x, 6, "against the wall");
  assert.equal(streamIn(tip, 0, 32, 0, []), null, "no water, no stream");
});

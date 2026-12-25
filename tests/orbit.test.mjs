import assert from "node:assert/strict";
import { test } from "node:test";
import { between, eyeOf, frame, moved, pointOn, projector, zoomed } from "../src/lib/geometry/orbit.ts";

// Dragging in 3D writes a distance and a direction into the lay, so what is
// under a finger must be the inverse of what is drawn there.

const view = { width: 900, height: 520 };
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} ≠ ${b}`);
const orbit = { target: { x: 22, y: 0, z: -1 }, yawDeg: 31, pitchDeg: 26, distanceM: 74 };

test("the place under a finger is the one drawn there, at any height", () => {
  for (const yawDeg of [-150, -28, 0, 31, 90, 179])
    for (const pitchDeg of [8, 26, 60, 89])
      for (const p of [{ x: 0, y: 0, z: 0 }, { x: 40, y: 6, z: -6 }, { x: 18, y: -3, z: 4 }]) {
        const o = { ...orbit, yawDeg, pitchDeg };
        const at = projector(o, view)(p);
        const back = pointOn(o, view, at.x, at.y, p.y);
        near(back.x, p.x, 1e-6);
        near(back.z, p.z, 1e-6);
      }
  assert.equal(pointOn({ ...orbit, pitchDeg: 8 }, view, 450, 0), null, "above the horizon there is no street");
});

test("a framed lay is inside the picture, near its middle and as close as it can be", () => {
  const points = [{ x: -11.5, y: 0, z: 0 }, { x: -11.5, y: 3.1, z: 0 }, { x: 60, y: 0, z: 2.4 }, { x: 78, y: 1, z: 2.4 }, { x: 30, y: 27, z: -6 }];
  const insets = { left: 40, right: 60, top: 90, bottom: 30 };
  for (const size of [view, { width: 390, height: 300 }, { width: 390, height: 700 }])
    for (const [yawDeg, pitchDeg] of [[0, 8], [30, 26], [-120, 40], [0, 89]]) {
      const o = frame(points, size, yawDeg, pitchDeg, insets);
      const drawn = points.map(projector(o, size));
      const [xs, ys] = [drawn.map((p) => p.x), drawn.map((p) => p.y)];
      const gaps = [Math.min(...xs) - insets.left, size.width - insets.right - Math.max(...xs), Math.min(...ys) - insets.top, size.height - insets.bottom - Math.max(...ys)];
      for (const gap of gaps) assert.ok(gap > -0.01, `${JSON.stringify(size)} ${yawDeg}/${pitchDeg}: ${gaps}`);
      assert.ok(Math.abs(gaps[0] - gaps[1]) < 0.12 * size.width, `${yawDeg}/${pitchDeg} to one side: ${gaps}`);
      assert.ok(Math.min(gaps[0] + gaps[1], gaps[2] + gaps[3]) < 1, `${yawDeg}/${pitchDeg} could be closer: ${gaps}`);
    }
});

test("zooming keeps the place under the pointer, and a drag moves the street with it", () => {
  const before = pointOn(orbit, view, 700, 380);
  const after = pointOn(zoomed(orbit, view, 0.6, 700, 380), view, 700, 380);
  near(before.x, after.x, 1e-6);
  near(before.z, after.z, 1e-6);
  const middle = projector(moved(orbit, view, 50, 0), view)(orbit.target);
  near(middle.x, view.width / 2 + 50, 1e-6);
});

test("a view change goes the short way round and ends where it should", () => {
  const to = { ...orbit, yawDeg: -170, distanceM: 20 };
  const from = { ...orbit, yawDeg: 170 };
  near(Math.abs(between(from, to, 0.5).yawDeg), 180);
  const end = eyeOf(between(from, to, 1));
  for (const k of ["x", "y", "z"]) near(end[k], eyeOf(to)[k], 1e-6);
});

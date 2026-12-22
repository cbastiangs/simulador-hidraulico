import assert from "node:assert/strict";
import test from "node:test";
import {
  SPATIAL_PRESETS,
  evaluateHoseRoute,
  fireFloor,
  fireRoomVents,
  raycastStreamReach,
} from "../src/model/spatial.ts";

test("PLAN-fire-flow-training acceptance: slack vs. shortage and installed/shortage polyline split", () => {
  // 40 m straight route vs 60 m installed -> 20 m slack
  const r40 = evaluateHoseRoute({
    waypoints: [{ x: 0, y: 0, z: 0 }, { x: 40, y: 0, z: 0 }],
    installedLengthM: 60,
    walls: [],
  });
  assert.equal(r40.valid, true);
  assert.equal(r40.status, "ok");
  assert.ok(Math.abs(r40.routeLengthM - 40) < 1e-6);
  assert.ok(Math.abs(r40.slackM - 20) < 1e-6);
  assert.equal(r40.shortageM, 0);
  assert.equal(r40.shortagePolyline.length, 0);

  // Moving route around an obstacle to 55 m -> 5 m slack, still valid
  const r55 = evaluateHoseRoute({
    waypoints: [{ x: 0, y: 0, z: 0 }, { x: 30, y: 0, z: 0 }, { x: 30, y: 25, z: 0 }],
    installedLengthM: 60,
    walls: [],
  });
  assert.equal(r55.valid, true);
  assert.ok(Math.abs(r55.slackM - 5) < 1e-6);

  // Extending route to 70 m on 60 m installed -> 10 m shortage, cut exactly at (30, 30, 0)
  const r70 = evaluateHoseRoute({
    waypoints: [{ x: 0, y: 0, z: 0 }, { x: 30, y: 0, z: 0 }, { x: 30, y: 40, z: 0 }],
    installedLengthM: 60,
    walls: [],
  });
  assert.equal(r70.valid, false);
  assert.equal(r70.status, "short-hose");
  assert.ok(Math.abs(r70.shortageM - 10) < 1e-6);
  const cut = r70.installedPolyline.at(-1);
  assert.ok(Math.abs(cut.x - 30) < 1e-6 && Math.abs(cut.y - 30) < 1e-6);
  assert.equal(r70.shortagePolyline.length, 2);
});

test("wall and doorway collision: open door passes cleanly, closed door or intact wall blocks deployment", () => {
  const wall = {
    id: "w1",
    a: { x: 0, y: 5 },
    b: { x: 10, y: 5 },
    heightM: 2.6,
    openings: [
      { id: "d1", kind: "door", label: "Puerta", tStart: 0.4, tEnd: 0.6, sillM: 0, soffitM: 2.1, open: true },
    ],
  };

  // Through open door (x = 5) -> valid
  const throughOpen = evaluateHoseRoute({
    waypoints: [{ x: 5, y: 8, z: 0 }, { x: 5, y: 2, z: 0 }],
    installedLengthM: 30,
    walls: [wall],
  });
  assert.equal(throughOpen.valid, true);
  assert.equal(throughOpen.crossings.length, 0);

  // Through intact wall (x = 2) -> intact-wall crossing
  const throughWall = evaluateHoseRoute({
    waypoints: [{ x: 2, y: 8, z: 0 }, { x: 2, y: 2, z: 0 }],
    installedLengthM: 30,
    walls: [wall],
  });
  assert.equal(throughWall.valid, false);
  assert.equal(throughWall.status, "wall-blocked");
  assert.equal(throughWall.crossings[0].kind, "intact-wall");

  // Shutting the doorway -> closed-door crossing
  const closedWall = {
    ...wall,
    openings: [{ ...wall.openings[0], open: false }],
  };
  const throughClosed = evaluateHoseRoute({
    waypoints: [{ x: 5, y: 8, z: 0 }, { x: 5, y: 2, z: 0 }],
    installedLengthM: 30,
    walls: [closedWall],
  });
  assert.equal(throughClosed.valid, false);
  assert.equal(throughClosed.crossings[0].kind, "closed-door");
  assert.equal(throughClosed.crossings[0].openingId, "d1");
});

test("stream raycast stops at intact walls and passes through open windows/doors", () => {
  const walls = [
    {
      id: "north",
      a: { x: 0, y: 0 },
      b: { x: 10, y: 0 },
      heightM: 2.6,
      openings: [
        { id: "win", kind: "window", label: "Ventana", tStart: 0.4, tEnd: 0.6, sillM: 1, soffitM: 2, open: true },
      ],
    },
  ];

  // Aiming straight north (-90 deg) at x = 2 hits intact wall at y = 0 (distance 4 m)
  const hitWall = raycastStreamReach({ origin: { x: 2, y: 4 }, aimDeg: -90, maxReachM: 20, walls });
  assert.equal(hitWall.blockedByWall, true);
  assert.ok(Math.abs(hitWall.distanceM - 4) < 1e-3);

  // Aiming straight north at x = 5 passes through the open window to full 20 m reach
  const throughWin = raycastStreamReach({ origin: { x: 5, y: 4 }, aimDeg: -90, maxReachM: 20, walls });
  assert.equal(throughWin.blockedByWall, false);
  assert.ok(Math.abs(throughWin.distanceM - 20) < 1e-3);
});

test("all authored spatial presets route cleanly around walls, report realistic lengths, and couple fire-room vents", () => {
  for (const preset of Object.values(SPATIAL_PRESETS)) {
    const eval60 = evaluateHoseRoute({
      waypoints: preset.defaultWaypoints,
      installedLengthM: 60,
      walls: preset.walls,
    });
    assert.equal(
      eval60.crossings.length,
      0,
      `${preset.id} default route must not cross walls (got ${JSON.stringify(eval60.crossings)})`,
    );
    assert.equal(eval60.valid, true, `${preset.id} must fit cleanly within 60 m`);

    const vents = fireRoomVents(preset.walls);
    assert.ok(vents.length >= 2, `${preset.id} should couple door + window vents to the fire room`);
  }

  // Deep commercial aisles exceed 30 m (demonstrating hose shortage on 1 paño)
  const com30 = evaluateHoseRoute({
    waypoints: SPATIAL_PRESETS["comercio-pasillos"].defaultWaypoints,
    installedLengthM: 30,
    walls: SPATIAL_PRESETS["comercio-pasillos"].walls,
  });
  assert.equal(com30.status, "short-hose");
  assert.ok(com30.shortageM > 3, `expected > 3 m shortage on 30 m lay, got ${com30.shortageM}`);

  // 2nd-floor stairwell preset includes 3D vertical climb and reports +3.0 m elevation
  const edif = evaluateHoseRoute({
    waypoints: SPATIAL_PRESETS["edificio-2piso"].defaultWaypoints,
    installedLengthM: 60,
    walls: SPATIAL_PRESETS["edificio-2piso"].walls,
  });
  assert.equal(edif.endElevationM, 3);
  assert.equal(edif.maxElevationM, 3);
});

test("fireFloor: the NFA base is the fire room's whole floor, by hand from the authored rooms", () => {
  // Casa: 5.5×4.5 + 4.5×4.5 + 5.5×3.5 + 4.5×3.5 = 80 m² (10 × 8 m footprint).
  assert.deepEqual(fireFloor(SPATIAL_PRESETS["casa-1piso"]), { areaM2: 80, x: 6, y: 2, widthM: 10, depthM: 8 });
  // Comercio: 16×3.5 + 16×3 + 16×3 = 152 m².
  assert.equal(fireFloor(SPATIAL_PRESETS["comercio-pasillos"]).areaM2, 152);
  // Edificio: only the +3 m level counts: 10×4 + 5.5×4 + 4.5×4 = 80 m².
  assert.equal(fireFloor(SPATIAL_PRESETS["edificio-2piso"]).areaM2, 80);
});

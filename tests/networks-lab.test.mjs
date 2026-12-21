import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_RELAY,
  DEFAULT_SIAMESE,
  DEFAULT_STANDPIPE,
  solveRelayNetwork,
  solveSiameseNetwork,
  solveStandpipeNetwork,
} from "../src/model/networks.ts";

const near = (a, b, tol = 0.1, msg = "") =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ? `${msg}: ` : ""}expected ${b} ± ${tol}, got ${a}`);

test("Relay lab solves 2-engine CX relay, flags low intake on long 4-inch LDH, and recovers with parallel LDH", () => {
  const base = solveRelayNetwork(DEFAULT_RELAY);
  assert.equal(base.solution.converged, true);
  assert.equal(base.engine2Status, "holding");
  near(base.engine2DischargePsi, 150, 0.1, "Engine 2 governor holds 150 psi");
  near(base.relayFlowGpm, base.attack1FlowGpm + base.attack2FlowGpm, 0.1, "mass conserved across relay");

  // Push distance to 600 m of single 4" LDH at lower E1 RPM -> E2 intake drops dangerously low
  const starved = solveRelayNetwork({
    ...DEFAULT_RELAY,
    ldhSizeId: "4",
    ldhLengthM: 600,
    engine1Rpm: 2800,
  });
  assert.equal(starved.solution.converged, true);
  assert.ok(starved.lowIntakeWarning || starved.collapseWarning, `expected low/collapse intake warning, got ${starved.engine2IntakePsi} psi`);

  // Adding a parallel twin LDH line cuts friction to ~1/4 and rescues E2 intake
  const rescued = solveRelayNetwork({
    ...DEFAULT_RELAY,
    ldhSizeId: "4",
    ldhLengthM: 600,
    engine1Rpm: 2800,
    ldhParallel: true,
  });
  assert.equal(rescued.solution.converged, true);
  assert.ok(rescued.engine2IntakePsi > starved.engine2IntakePsi + 40, "twin parallel LDH recovers relay intake");

  // High Engine 1 RPM + short parallel 5" LDH + low Engine 2 governor target (80 psi) -> E2 intake > target
  const overfed = solveRelayNetwork({
    ...DEFAULT_RELAY,
    hydrantPsi: 60,
    engine1Rpm: 4400,
    ldhSizeId: "5",
    ldhLengthM: 100,
    ldhParallel: true,
    engine2Mode: "governor",
    engine2TargetPsi: 80,
  });
  assert.equal(overfed.solution.converged, true);
  assert.equal(overfed.engine2Status, "below-inlet");
  assert.equal(overfed.belowInletWarning, true);
  near(overfed.engine2DischargePsi, overfed.engine2IntakePsi, 0.1, "Engine 2 passes intake through at idle");
});

test("Siamese lab computes exact asymmetric split, Humat clapper loss, and single-line fallback", () => {
  const equal = solveSiameseNetwork(DEFAULT_SIAMESE);
  assert.equal(equal.solution.converged, true);
  near(equal.shareAPct, 50, 0.1);
  near(equal.shareBPct, 50, 0.1);
  assert.ok(equal.siameseLossPsi > 1, "Humat straight box has measurable loss");

  // Switching to clapper waterway increases siamese drop and lowers monitor delivery
  const clapper = solveSiameseNetwork({ ...DEFAULT_SIAMESE, siameseModel: "humat-clapper" });
  assert.ok(clapper.siameseLossPsi > equal.siameseLossPsi * 2, "clapper has significantly more loss than straight box");
  assert.ok(clapper.monitorFlowGpm < equal.monitorFlowGpm);

  // Unequal parallel hoses (2-1/2" vs 1-3/4") split flow strictly by sqrt(15.5 / 2)
  const asym = solveSiameseNetwork({ ...DEFAULT_SIAMESE, hoseBSizeId: "1-3/4" });
  near(asym.flowAGpm / asym.flowBGpm, Math.sqrt(15.5 / 2), 1e-3, "exact unequal parallel ratio");

  // Shutting hose B leaves hose A carrying 100% with much higher friction and lower monitor flow
  const single = solveSiameseNetwork({ ...DEFAULT_SIAMESE, hoseBOpen: false });
  near(single.flowBGpm, 0, 1e-6);
  near(single.shareAPct, 100, 0.01);
  assert.ok(single.monitorFlowGpm < equal.monitorFlowGpm - 50);
});

test("Standpipe lab regulates PRV at setpoint, opens PRV when riser drops below set, and shares/check-closes dual engines", () => {
  const base = solveStandpipeNetwork(DEFAULT_STANDPIPE);
  assert.equal(base.solution.converged, true);
  assert.equal(base.prvStatus, "regulating");
  near(base.outletPsi, 100, 0.1, "PRV holds floor outlet at exact 100 psi");
  near(base.engine1FlowGpm, base.engine2FlowGpm, 0.1, "identical dual engines share standpipe 50/50");
  near(base.engine1FlowGpm + base.engine2FlowGpm, base.totalFlowGpm, 0.1);

  // High floor (floor 25 = 72 m -> ~102 psi static) + lower RPM drops riser top below PRV 150 psi -> PRV opens wide
  const highFloor = solveStandpipeNetwork({
    ...DEFAULT_STANDPIPE,
    floorNumber: 25,
    engine1Rpm: 3400,
    engine2On: false,
    prvSetPsi: 150,
  });
  assert.equal(highFloor.solution.converged, true);
  assert.equal(highFloor.prvStatus, "open");
  near(highFloor.outletPsi, highFloor.riserTopPsi, 0.1, "open PRV passes riser pressure");

  // Engine 2 throttled well below Engine 1 -> check valve closes automatically (zero backflow)
  const mismatch = solveStandpipeNetwork({
    ...DEFAULT_STANDPIPE,
    engine1Rpm: 4400,
    engine2On: true,
    engine2Rpm: 3000,
  });
  assert.equal(mismatch.solution.converged, true);
  assert.equal(mismatch.engine2Status, "check-closed");
  near(mismatch.engine2FlowGpm, 0, 1e-6);
});

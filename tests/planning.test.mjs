import assert from "node:assert/strict";
import test from "node:test";

import { WATEROUS_CX } from "../src/hydraulics/pump.ts";
import { parseScenario, withElementIds } from "../src/hydraulics/scenario.ts";
import { solveScenarioTree } from "../src/hydraulics/solve.ts";
import { runIntent } from "../src/model/commands/intents.ts";
import { calibrateHoseC, planTargetFlow } from "../src/model/selectors/planning.ts";

const near = (actual, expected, tol = 0.05) =>
  assert.ok(Math.abs(actual - expected) <= tol, `expected ${expected} ± ${tol}, got ${actual}`);

const makeLine = (overrides = {}) =>
  withElementIds(
    parseScenario({
      schema: "simulador-hidraulico/scenario",
      version: 1,
      name: "planning-test",
      methodId: "physical",
      source: { kind: "fixed-pressure", pressurePsi: 150, ...overrides.source },
      sections: overrides.sections ?? [
        { hoseSizeId: "1-3/4", diameterIn: 1.75, frictionCoefficient: 15.5, lengthM: 60, endElevationM: 0 },
      ],
      nozzle: overrides.nozzle ?? {
        kind: "fixed-orifice",
        design: "fog",
        specId: "fog-150",
        settingsGpm: [],
        ratedFlowGpm: 150,
        ratedPressurePsi: 100,
        inletIn: 1.5,
        pattern: 0,
        open: true,
      },
    }),
  );

test("calibrateHoseC recovers exact C from a solved flow test (level and elevated) and rejects non-positive friction", () => {
  const level = makeLine({
    sections: [{ hoseSizeId: "1-3/4", diameterIn: 1.75, frictionCoefficient: 15.5, lengthM: 60, endElevationM: 6 }],
  });
  const sol = solveScenarioTree(level).root.result;
  const cal = calibrateHoseC({
    pumpPsi: level.source.pressurePsi,
    endPsi: sol.nozzlePressurePsi,
    flowGpm: sol.flowGpm,
    lengthM: 60,
    elevationM: 6,
    methodId: "physical",
    referenceC: 15.5,
  });
  assert.equal(cal.ok, true);
  near(cal.measuredC, 15.5, 0.02);
  near(cal.deltaPct, 0, 0.2);

  // Modern low-friction 1-3/4" hose: pump 130 psi, nozzle 100 psi, 150 gpm, 60.96 m (200 ft), flat -> FL = 30 -> C = 30 / (1.5^2 * 2) = 6.67
  const lowC = calibrateHoseC({
    pumpPsi: 130,
    endPsi: 100,
    flowGpm: 150,
    lengthM: 60.96,
    elevationM: 0,
    methodId: "physical",
    referenceC: 15.5,
  });
  assert.equal(lowC.ok, true);
  near(lowC.measuredC, 6.67, 0.02);
  assert.ok(lowC.deltaPct < -50);

  // Impossible reading (end pressure >= pump pressure on level) is cleanly rejected
  const bad = calibrateHoseC({
    pumpPsi: 100,
    endPsi: 110,
    flowGpm: 150,
    lengthM: 30,
    elevationM: 0,
    methodId: "physical",
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, "no-friction-drop");
});

test("planTargetFlow matches the forward solver exactly across fixed, automatic, and elevated lines", () => {
  // 1. Fixed-orifice elevated line at arbitrary Q_target = 135 gpm
  const line = makeLine({
    source: { pump: { curve: structuredClone(WATEROUS_CX), mode: "pressure", speedRpm: 4000 } },
    sections: [
      { hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2, lengthM: 30, endElevationM: 9 },
      { hoseSizeId: "1-3/4", diameterIn: 1.75, frictionCoefficient: 15.5, lengthM: 30, endElevationM: 9 },
    ],
  });
  const plan = planTargetFlow(line, 135, line.source.pump);
  assert.ok(plan);
  assert.equal(plan.withinPumpCurve, true);
  const applied = runIntent(line, { kind: "set-source-pressure", pressurePsi: plan.requiredPumpPsi });
  assert.equal(applied.ok, true);
  const check = solveScenarioTree(applied.scenario).root.result;
  near(check.flowGpm, 135, 0.05);
  near(check.nozzlePressurePsi, plan.nozzlePsi, 0.1);

  // 2. Automatic nozzle inside regulating band (Q_target = 120 gpm in [60, 150] -> exact 100 psi NP)
  const autoLine = makeLine({
    nozzle: {
      kind: "automatic",
      design: "fog",
      specId: "fog-auto-100",
      settingsGpm: [],
      minFlowGpm: 60,
      maxFlowGpm: 150,
      ratedFlowGpm: 150,
      ratedPressurePsi: 100,
      inletIn: 1.5,
      pattern: 0,
      open: true,
    },
  });
  const autoPlan = planTargetFlow(autoLine, 120);
  assert.ok(autoPlan);
  near(autoPlan.nozzlePsi, 100, 1e-6);
  const appliedAuto = runIntent(autoLine, { kind: "set-source-pressure", pressurePsi: autoPlan.requiredPumpPsi });
  near(solveScenarioTree(appliedAuto.scenario).root.result.flowGpm, 120, 0.05);
});

test("set-section-c applies a custom measured C, clears hoseSizeId, and preserves diameter", () => {
  const line = makeLine();
  const id = line.sections[0].id;
  const before = solveScenarioTree(line).root.result;
  const out = runIntent(line, { kind: "set-section-c", line: [], sectionId: id, frictionCoefficient: 11.2 });
  assert.equal(out.ok, true);
  assert.equal(out.scenario.sections[0].hoseSizeId, null);
  assert.equal(out.scenario.sections[0].diameterIn, 1.75);
  assert.equal(out.scenario.sections[0].frictionCoefficient, 11.2);
  const after = solveScenarioTree(out.scenario).root.result;
  assert.ok(after.flowGpm > before.flowGpm, "lower measured C delivers more flow at the same pump pressure");
});

test("planTargetFlow flags downhill gravity excess and accounts for hydrant boost and pool vacuum in pump ceiling", () => {
  // 1. Steep downhill drop (-50 m ≈ -71.1 psi) for a low-flow 50 gpm target -> gravity exceeds nozzle + friction
  const downhill = makeLine({
    sections: [{ hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2, lengthM: 60, endElevationM: -50 }],
  });
  const downPlan = planTargetFlow(downhill, 50);
  assert.ok(downPlan);
  assert.equal(downPlan.requiredPumpPsi, 0);
  assert.equal(downPlan.gravityOverPressure, true);
  assert.ok(downPlan.gravityExcessPsi > 40, `expected >40 psi gravity excess, got ${downPlan.gravityExcessPsi}`);

  // 2. Hydrant intake raises discharge ceiling above tank-fed net ceiling and flags below-inlet when intake > required
  const cx = { curve: structuredClone(WATEROUS_CX), mode: "pressure", speedRpm: 4000 };
  const hydrant = { layout: "single", outlet: "2.5", testFlowGpm: 1000, intakeRefPsi: 5, siameseRefPsi: 0 };
  const tankLine = makeLine({ source: { pump: cx } });
  const hydLine = makeLine({ source: { pump: cx, hydrant } });

  const tankPlan = planTargetFlow(tankLine, 250, cx);
  const hydPlan = planTargetFlow(hydLine, 250, cx);
  assert.ok(tankPlan && hydPlan);
  assert.ok(hydPlan.intakePsi > 30);
  near(hydPlan.pumpCeilingPsi - tankPlan.pumpCeilingPsi, hydPlan.intakePsi, 0.05);
  assert.equal(hydPlan.supplyLimit, null);

  // Exceeding hydrant test flow flags test-flow supply limit
  const overHyd = planTargetFlow(hydLine, 1200, cx);
  assert.equal(overHyd.supplyLimit, "test-flow");
  assert.equal(overHyd.withinPumpCurve, false);

  // Low target flow on a level 2.5" line -> required pump psi < positive hydrant intake -> belowInlet
  const lowTargetHyd = planTargetFlow(
    makeLine({
      source: { pump: cx, hydrant },
      sections: [{ hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2, lengthM: 30, endElevationM: 0 }],
    }),
    60,
    cx,
  );
  assert.equal(lowTargetHyd.belowInlet, true);

  // 3. Primed pool vacuum lowers discharge ceiling below tank-fed net ceiling, and over 1000 gpm flags pool-envelope
  const poolLine = makeLine({ source: { pump: cx, pool: { liftM: 2.5, diameterIn: 5 } } });
  const poolPlan = planTargetFlow(poolLine, 500, cx);
  const tankPlan500 = planTargetFlow(tankLine, 500, cx);
  assert.ok(poolPlan.intakePsi < -3);
  near(poolPlan.pumpCeilingPsi - tankPlan500.pumpCeilingPsi, poolPlan.intakePsi, 0.05);
  assert.equal(planTargetFlow(poolLine, 150, cx).supplyLimit, null);
  const poolTooHigh = planTargetFlow(poolLine, 1100, cx);
  assert.equal(poolTooHigh.supplyLimit, "pool-envelope");
  assert.equal(poolTooHigh.withinPumpCurve, false);
});

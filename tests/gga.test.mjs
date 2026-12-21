import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { solveGraphGga } from "../src/hydraulics/gga.ts";
import { compileScenarioToGraph } from "../src/hydraulics/graph-compile.ts";
import { scaledPumpCurve, WATEROUS_CX } from "../src/hydraulics/pump.ts";
import { parseScenario, withElementIds } from "../src/hydraulics/scenario.ts";
import { solveScenarioTree } from "../src/hydraulics/solve.ts";
import { parseDocument } from "../src/model/document.ts";

const near = (actual, expected, tol = 0.05, label = "") =>
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label ? `${label}: ` : ""}expected ${expected} ± ${tol}, got ${actual}`,
  );

test("GGA solver matches tree solver across every preset and exercise (single, wye, multi-discharge, CX pump)", () => {
  const dirs = [
    new URL("../data/presets/", import.meta.url),
    new URL("../data/exercises/", import.meta.url),
  ];
  for (const dir of dirs) {
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".json")) continue;
      const raw = JSON.parse(readFileSync(new URL(file, dir), "utf8"));
      const doc = parseDocument(raw);
      const scenario = doc.scenario;
      // Skip external hydrant/pool presets here (handled separately by supply curve coupling).
      if (scenario.source.hydrant || scenario.source.pool) continue;

      const treeSol = solveScenarioTree(scenario);
      const compiled = compileScenarioToGraph(scenario);
      const ggaSol = solveGraphGga(compiled.graph);

      assert.equal(ggaSol.converged, true, `${file}: GGA failed to converge`);
      near(ggaSol.totalOutflowGpm, treeSol.totalFlowGpm, 0.1, `${file} totalFlowGpm`);

      const treeManifoldPsi =
        treeSol.root.result.pump?.pressurePsi ?? treeSol.root.result.nodes[0]?.pressurePsi ?? null;
      const ggaManifoldPsi = ggaSol.nodes.get(compiled.manifoldNodeId)?.pressurePsi ?? null;
      if (treeManifoldPsi !== null && ggaManifoldPsi !== null) {
        near(ggaManifoldPsi, treeManifoldPsi, 0.1, `${file} manifoldPsi`);
      }
    }
  }
});

test("GGA matches tree solver on automatic nozzle and partially gated discharge", () => {
  const scenario = withElementIds(
    parseScenario({
      schema: "simulador-hidraulico/scenario",
      version: 1,
      name: "auto-and-gated",
      methodId: "physical",
      source: { kind: "fixed-pressure", pressurePsi: 160 },
      sections: [],
      nozzle: {
        kind: "fixed-orifice",
        design: "fog",
        specId: "fog-100",
        settingsGpm: [],
        ratedFlowGpm: 100,
        ratedPressurePsi: 100,
        inletIn: 1.5,
        pattern: 0,
        open: false,
      },
      discharges: [
        {
          id: "d1",
          name: "D1",
          outletSizeIn: 1.5,
          open: true,
          opening: 0.4,
          sections: [{ hoseSizeId: "1-1/2", diameterIn: 1.5, frictionCoefficient: 24, lengthM: 30, endElevationM: 0 }],
          nozzle: {
            kind: "fixed-orifice",
            design: "fog",
            specId: "fog-100",
            settingsGpm: [],
            ratedFlowGpm: 100,
            ratedPressurePsi: 100,
            inletIn: 1.5,
            pattern: 0,
            open: true,
          },
        },
        {
          id: "d2",
          name: "D2",
          outletSizeIn: 1.5,
          open: true,
          sections: [{ hoseSizeId: "1-1/2", diameterIn: 1.5, frictionCoefficient: 24, lengthM: 45, endElevationM: 0 }],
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
        },
      ],
    }),
  );

  const treeSol = solveScenarioTree(scenario);
  const compiled = compileScenarioToGraph(scenario);
  const ggaSol = solveGraphGga(compiled.graph);

  assert.equal(ggaSol.converged, true);
  near(ggaSol.totalOutflowGpm, treeSol.totalFlowGpm, 0.15, "total flow");
  const d2NozzleId = scenario.discharges[1].nozzle.id;
  const ggaAutoNode = ggaSol.nodes.get(compiled.nozzleNodes.get(d2NozzleId));
  near(ggaAutoNode.pressurePsi, 100, 0.05, "automatic nozzle NP held at 100 psi");
});

test("Siamese parallel dual lines: exact analytical split for equal and unequal parallel hoses", () => {
  // 1. Two identical parallel 2-1/2" hoses (C = 2, L = 60.96 m = 200 ft) merging into a 500 gpm @ 80 psi monitor.
  //    Each hose has R = 2 * 2 / 10000 = 0.0004 psi/gpm². In parallel: R_eq = R/4 = 0.0001 psi/gpm².
  //    Nozzle R_n = 80 / 500² = 0.00032 psi/gpm².
  //    Total R = 0.00042 psi/gpm². At P = 150 psi: Q_total = sqrt(150 / 0.00042) = 597.6143 gpm, each hose = 298.807 gpm!
  const equal = solveGraphGga({
    methodId: "physical",
    nodes: [
      { id: "pump", kind: "reservoir", elevationM: 0, pressurePsi: 150 },
      {
        id: "monitor",
        kind: "junction",
        elevationM: 0,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 500, ratedPressurePsi: 80 },
      },
    ],
    links: [
      { id: "h1", kind: "hose", from: "pump", to: "monitor", frictionCoefficient: 2, lengthM: 60.96 },
      { id: "h2", kind: "hose", from: "pump", to: "monitor", frictionCoefficient: 2, lengthM: 60.96 },
    ],
  });
  assert.equal(equal.converged, true);
  const expectedQ = Math.sqrt(150 / (0.0001 + 80 / 500 ** 2));
  near(equal.totalOutflowGpm, expectedQ, 0.01, "equal siamese Q_total");
  near(equal.links.get("h1").flowGpm, expectedQ / 2, 0.01, "h1 carries half");
  near(equal.links.get("h2").flowGpm, expectedQ / 2, 0.01, "h2 carries half");

  // 2. Unequal siamese: one 2-1/2" (C = 2) + one 1-3/4" (C = 15.5), same length.
  //    Equal ΔP across both branches => Q_25 / Q_175 = sqrt(15.5 / 2) = 2.783882!
  const unequal = solveGraphGga({
    methodId: "physical",
    nodes: [
      { id: "pump", kind: "reservoir", elevationM: 0, pressurePsi: 150 },
      {
        id: "monitor",
        kind: "junction",
        elevationM: 0,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 500, ratedPressurePsi: 80 },
      },
    ],
    links: [
      { id: "h25", kind: "hose", from: "pump", to: "monitor", frictionCoefficient: 2, lengthM: 60.96 },
      { id: "h175", kind: "hose", from: "pump", to: "monitor", frictionCoefficient: 15.5, lengthM: 60.96 },
    ],
  });
  assert.equal(unequal.converged, true);
  const q25 = unequal.links.get("h25").flowGpm;
  const q175 = unequal.links.get("h175").flowGpm;
  near(q25 / q175, Math.sqrt(15.5 / 2), 1e-4, "unequal siamese flow ratio");
  near(q25 + q175, unequal.totalOutflowGpm, 1e-4, "mass conserved at monitor");
  near(unequal.links.get("h25").headLossPsi, unequal.links.get("h175").headLossPsi, 1e-4, "loop head balance");
});

test("Looped ring main conserves mass at every junction and sums loop head drop to zero", () => {
  // Asymmetric Wheatstone-style ring:
  //   src -> A -> B -> D (nozzle 1)
  //   src -> A -> C -> D (nozzle 1)
  //   plus cross-tie B <-> C and second nozzle at C
  const sol = solveGraphGga({
    methodId: "physical",
    nodes: [
      { id: "src", kind: "reservoir", elevationM: 0, pressurePsi: 160 },
      { id: "A", kind: "junction", elevationM: 0 },
      { id: "B", kind: "junction", elevationM: 3 },
      {
        id: "C",
        kind: "junction",
        elevationM: 0,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 150, ratedPressurePsi: 100 },
      },
      {
        id: "D",
        kind: "junction",
        elevationM: 6,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 250, ratedPressurePsi: 100 },
      },
    ],
    links: [
      { id: "feed", kind: "hose", from: "src", to: "A", frictionCoefficient: 0.2, lengthM: 30 },
      { id: "AB", kind: "hose", from: "A", to: "B", frictionCoefficient: 2, lengthM: 60 },
      { id: "AC", kind: "hose", from: "A", to: "C", frictionCoefficient: 2, lengthM: 90 },
      { id: "BC", kind: "hose", from: "B", to: "C", frictionCoefficient: 15.5, lengthM: 30 },
      { id: "BD", kind: "hose", from: "B", to: "D", frictionCoefficient: 2, lengthM: 60 },
      { id: "CD", kind: "hose", from: "C", to: "D", frictionCoefficient: 2, lengthM: 60 },
    ],
  });

  assert.equal(sol.converged, true);
  assert.ok(sol.maxHeadResidualPsi < 1e-4);
  assert.ok(sol.maxFlowResidualGpm < 1e-4);

  // Check KVL around loop A -> B -> C -> A: ΔH(AB) + ΔH(BC) - ΔH(AC) = 0
  const loop1 =
    sol.links.get("AB").headLossPsi +
    sol.links.get("BC").headLossPsi -
    sol.links.get("AC").headLossPsi;
  near(loop1, 0, 1e-4, "Loop 1 KVL = 0");

  // Check KVL around loop B -> D -> C -> B: ΔH(BD) - ΔH(CD) - ΔH(BC) = 0
  const loop2 =
    sol.links.get("BD").headLossPsi -
    sol.links.get("CD").headLossPsi -
    sol.links.get("BC").headLossPsi;
  near(loop2, 0, 1e-4, "Loop 2 KVL = 0");

  // Check KCL at node A: Q(feed) = Q(AB) + Q(AC)
  near(
    sol.links.get("feed").flowGpm,
    sol.links.get("AB").flowGpm + sol.links.get("AC").flowGpm,
    1e-4,
    "Node A KCL",
  );
  near(
    sol.links.get("feed").flowGpm,
    sol.nodes.get("C").nozzleFlowGpm + sol.nodes.get("D").nozzleFlowGpm,
    1e-4,
    "Global mass balance",
  );
});

test("Multi-pump relay pumping (2 Waterous CX engines in series over 300 m of 5-inch LDH)", () => {
  const cx2800 = scaledPumpCurve({ curve: WATEROUS_CX, mode: "rpm", speedRpm: 2800 });
  const cxMax = scaledPumpCurve({ curve: WATEROUS_CX, mode: "rpm", speedRpm: WATEROUS_CX.maxRpm });

  // Hydrant (40 psi) -> Engine 1 (CX @ 2800 rpm) -> 300 m of 5" LDH (C=0.08) -> Engine 2 (governor @ 150 psi) -> two 2-1/2" attack lines
  const sol = solveGraphGga({
    methodId: "physical",
    nodes: [
      { id: "hydrant", kind: "reservoir", elevationM: 0, pressurePsi: 40 },
      { id: "e1-dis", kind: "junction", elevationM: 0 },
      { id: "e2-in", kind: "junction", elevationM: 0 },
      { id: "e2-dis", kind: "junction", elevationM: 0 },
      {
        id: "noz1",
        kind: "junction",
        elevationM: 0,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 250, ratedPressurePsi: 100 },
      },
      {
        id: "noz2",
        kind: "junction",
        elevationM: 9,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 250, ratedPressurePsi: 100 },
      },
    ],
    links: [
      { id: "engine-1", kind: "pump", from: "hydrant", to: "e1-dis", mode: "curve", curve: cx2800 },
      { id: "ldh", kind: "hose", from: "e1-dis", to: "e2-in", frictionCoefficient: 0.08, lengthM: 300 },
      { id: "engine-2", kind: "pump", from: "e2-in", to: "e2-dis", mode: "governor", targetDischargePsi: 150, curve: cxMax },
      { id: "att-1", kind: "hose", from: "e2-dis", to: "noz1", frictionCoefficient: 2, lengthM: 60 },
      { id: "att-2", kind: "hose", from: "e2-dis", to: "noz2", frictionCoefficient: 2, lengthM: 60 },
    ],
  });

  assert.equal(sol.converged, true);
  assert.equal(sol.links.get("engine-2").pumpStatus, "holding");
  near(sol.nodes.get("e2-dis").pressurePsi, 150, 0.05, "Engine 2 governor holds 150 psi");
  // Engine 1 and Engine 2 pass identical relay flow equal to sum of both attack lines
  const qRelay = sol.links.get("ldh").flowGpm;
  near(sol.links.get("engine-1").flowGpm, qRelay, 1e-4, "Engine 1 flow = LDH flow");
  near(sol.links.get("engine-2").flowGpm, qRelay, 1e-4, "Engine 2 flow = LDH flow");
  near(qRelay, sol.totalOutflowGpm, 1e-4, "Relay flow = total attack flow");
  // Engine 2 intake residual must stay well above 20 psi over 300 m of 5" LDH at ~500 gpm
  const e2Intake = sol.nodes.get("e2-in").pressurePsi;
  const e1Dis = sol.nodes.get("e1-dis").pressurePsi;
  assert.ok(e2Intake > 100 && e2Intake < e1Dis, `expected positive relay intake < E1 discharge, got ${e2Intake} vs ${e1Dis}`);
});

test("Dual-engine FDC feed into a steel Hazen-Williams standpipe riser with check-valve backflow protection", () => {
  const cx3400 = scaledPumpCurve({ curve: WATEROUS_CX, mode: "rpm", speedRpm: 3400 });
  const cx4200 = scaledPumpCurve({ curve: WATEROUS_CX, mode: "rpm", speedRpm: 4200 });

  // Engine 1 (4200 rpm, high pressure) and Engine 2 (3400 rpm, lower pressure) both feed one FDC -> 6" steel riser (30 m up) -> 2 attack lines
  const sol = solveGraphGga({
    methodId: "physical",
    nodes: [
      { id: "src1", kind: "reservoir", elevationM: 0, pressurePsi: 30 },
      { id: "src2", kind: "reservoir", elevationM: 0, pressurePsi: 30 },
      { id: "e1", kind: "junction", elevationM: 0 },
      { id: "e2", kind: "junction", elevationM: 0 },
      { id: "fdc", kind: "junction", elevationM: 0 },
      { id: "floor10", kind: "junction", elevationM: 30 },
      {
        id: "attack",
        kind: "junction",
        elevationM: 30,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 250, ratedPressurePsi: 50 },
      },
    ],
    links: [
      { id: "p1", kind: "pump", from: "src1", to: "e1", mode: "curve", curve: cx4200 },
      { id: "p2", kind: "pump", from: "src2", to: "e2", mode: "curve", curve: cx3400 },
      { id: "supply1", kind: "hose", from: "e1", to: "fdc", frictionCoefficient: 0.8, lengthM: 30 },
      { id: "supply2", kind: "hose", from: "e2", to: "fdc", frictionCoefficient: 0.8, lengthM: 30 },
      { id: "riser", kind: "pipe-hw", from: "fdc", to: "floor10", cFactor: 120, diameterIn: 6, lengthM: 30 },
      { id: "pack", kind: "hose", from: "floor10", to: "attack", frictionCoefficient: 15.5, lengthM: 45 },
    ],
  });

  assert.equal(sol.converged, true);
  // Engine 1 at 4200 rpm shutoff (~247 psi + 30 = 277 psi) exceeds Engine 2 at 3400 rpm shutoff (~162 psi + 30 = 192 psi),
  // so Engine 2's check valve must close (no reverse flow!) and Engine 1 carries 100% of the flow!
  assert.equal(sol.links.get("p2").pumpStatus, "check-closed");
  assert.equal(sol.links.get("p2").flowGpm, 0);
  near(sol.links.get("p1").flowGpm, sol.totalOutflowGpm, 1e-4, "Engine 1 carries full flow with E2 check-closed");
  assert.ok(sol.nodes.get("attack").pressurePsi > 50, "10th floor attack line exceeds 50 psi rated smooth-bore pressure");
});

test("Dual engines sharing a high-demand master stream split load symmetrically and shut gates isolate downstream nodes", () => {
  const cx4000 = scaledPumpCurve({ curve: WATEROUS_CX, mode: "rpm", speedRpm: 4000 });
  const sol = solveGraphGga({
    methodId: "physical",
    nodes: [
      { id: "src1", kind: "reservoir", elevationM: 0, pressurePsi: 40 },
      { id: "src2", kind: "reservoir", elevationM: 0, pressurePsi: 40 },
      { id: "e1", kind: "junction", elevationM: 0 },
      { id: "e2", kind: "junction", elevationM: 0 },
      {
        id: "monitor",
        kind: "junction",
        elevationM: 0,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 1000, ratedPressurePsi: 100 },
      },
      {
        id: "shut-line",
        kind: "junction",
        elevationM: 0,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 250, ratedPressurePsi: 100 },
      },
    ],
    links: [
      { id: "p1", kind: "pump", from: "src1", to: "e1", mode: "curve", curve: cx4000 },
      { id: "p2", kind: "pump", from: "src2", to: "e2", mode: "curve", curve: cx4000 },
      { id: "ldh1", kind: "hose", from: "e1", to: "monitor", frictionCoefficient: 0.2, lengthM: 60 },
      { id: "ldh2", kind: "hose", from: "e2", to: "monitor", frictionCoefficient: 0.2, lengthM: 60 },
      { id: "v-shut", kind: "valve", from: "monitor", to: "shut-line", opening: 0, boreIn: 2.5 },
    ],
  });

  assert.equal(sol.converged, true);
  assert.equal(sol.links.get("p1").pumpStatus, "curve");
  assert.equal(sol.links.get("p2").pumpStatus, "curve");
  near(sol.links.get("p1").flowGpm, sol.links.get("p2").flowGpm, 0.01, "identical engines share load 50/50");
  near(sol.links.get("p1").flowGpm + sol.links.get("p2").flowGpm, sol.totalOutflowGpm, 0.01, "sum equals monitor flow");
  assert.ok(sol.totalOutflowGpm > 1100, "dual engines push >1100 gpm to master stream");

  // Downstream of shut valve is explicitly isolated with null pressure (never fabricated)
  const dead = sol.nodes.get("shut-line");
  assert.equal(dead.isolated, true);
  assert.equal(dead.pressurePsi, null);
  assert.equal(dead.nozzleFlowGpm, 0);
});

test("Governor below inlet head passes water through without absorbing head and flags below-inlet", () => {
  const cxMax = scaledPumpCurve({ curve: WATEROUS_CX, mode: "rpm", speedRpm: WATEROUS_CX.maxRpm });
  // High-pressure supply (120 psi) feeding a governor pump set to 80 psi -> pump cannot absorb 40 psi;
  // it idles at zero boost (P_dis ≈ P_in) and reports pumpStatus = "below-inlet".
  const sol = solveGraphGga({
    methodId: "physical",
    nodes: [
      { id: "src", kind: "reservoir", elevationM: 0, pressurePsi: 120 },
      { id: "in", kind: "junction", elevationM: 0 },
      { id: "dis", kind: "junction", elevationM: 0 },
      {
        id: "noz",
        kind: "junction",
        elevationM: 0,
        nozzle: { kind: "fixed-orifice", ratedFlowGpm: 150, ratedPressurePsi: 100 },
      },
    ],
    links: [
      { id: "supply", kind: "hose", from: "src", to: "in", frictionCoefficient: 0.2, lengthM: 30 },
      { id: "pump", kind: "pump", from: "in", to: "dis", mode: "governor", targetDischargePsi: 80, curve: cxMax },
      { id: "attack", kind: "hose", from: "dis", to: "noz", frictionCoefficient: 15.5, lengthM: 30 },
    ],
  });

  assert.equal(sol.converged, true);
  const pumpLink = sol.links.get("pump");
  assert.equal(pumpLink.pumpStatus, "below-inlet");
  assert.ok(sol.issues.includes("pump-below-inlet:pump"));
  const pIn = sol.nodes.get("in").pressurePsi;
  const pDis = sol.nodes.get("dis").pressurePsi;
  assert.ok(pIn > 100, `expected intake > 100 psi, got ${pIn}`);
  near(pDis, pIn, 0.05, "pass-through discharge matches intake pressure");
  assert.ok(pDis > 80, "discharge exceeds governor setpoint rather than absorbing head");
});

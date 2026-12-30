import assert from "node:assert/strict";
import test from "node:test";
import { addressOfLay, layOf, LINE_HOSES, LINE_NOZZLES, sumOf } from "../src/lib/ready-lay.ts";
import { fromFragment } from "../src/lib/share.ts";
import { solveScenarioTree } from "../src/hydraulics/solve.ts";

test("the calculator's sum is the one by hand", () => {
  // 100 + 15.5 · 1.5² · (60/30.48) + 6 · 1.4239 psi.
  const s = sumOf({ nozzleId: "fog-150", hoseId: "1-3/4", lengthM: 60, heightM: 6 });
  assert.ok(Math.abs(s.pumpPsi - 177.19) < 0.05, String(s.pumpPsi));
});

test("every line of the calculator opens as a lay whose solved flow is the one it was summed for", async () => {
  for (const nozzleId of LINE_NOZZLES) for (const hoseId of LINE_HOSES) {
    const line = { nozzleId, hoseId, lengthM: 45, heightM: 3 };
    const s = sumOf(line);
    if (s.pumpPsi > 250) continue;
    const doc = await fromFragment(addressOfLay(line, "x").slice(1));
    assert.deepEqual(doc.scenario.sections.length, layOf(line, "x").sections.length);
    const got = solveScenarioTree(doc.scenario).totalFlowGpm;
    assert.ok(Math.abs(got / s.flowGpm - 1) < 0.01, `${nozzleId} ${hoseId}: ${got} for ${s.flowGpm}`);
  }
});

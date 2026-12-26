import test from 'node:test';
import assert from 'node:assert/strict';
import { WATEROUS_CX, scaledPumpCurve, pumpPressureAt, solvePump } from '../src/hydraulics/pump.ts';
import { parseScenario } from '../src/hydraulics/scenario.ts';
import { solveScenario as solveScenarioParsed, solveScenarioTree as solveScenarioTreeParsed, pathResult } from '../src/hydraulics/solve.ts';
// The solver reads parsed scenarios only (ARCHITECTURE.md §5.3); these literals pass the parser first.
const solveScenario = (scenario, methodId) => solveScenarioParsed(parseScenario(scenario), methodId);
const solveScenarioTree = (scenario, methodId) => solveScenarioTreeParsed(parseScenario(scenario), methodId);
const near=(a,b,t=1e-5)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b} ± ${t}`);
// In pressure mode the governor runs up to the curve's own ceiling, so a
// pressure-mode pump here is a CX whose ceiling is the given speed.
const config=(mode='pressure',speedRpm=4000)=>({curve:{...structuredClone(WATEROUS_CX),...(mode==='pressure'?{maxRpm:speedRpm}:{})},mode,speedRpm});
const hose={hoseSizeId:null,diameterIn:2.5,frictionCoefficient:2,lengthM:0,endElevationM:0};
const nozzle={kind:'fixed-orifice',specId:null,settingsGpm:[],ratedFlowGpm:1000,ratedPressurePsi:202,open:true,pattern:0};
const lay=()=>({schema:'simulador-hidraulico/scenario',version:1,name:'CX arithmetic',methodId:'physical',source:{kind:'fixed-pressure',pressurePsi:250,pump:config()},sections:[hose],nozzle});

test('CX curve: independent F-2115 4000 rpm operating points within graph/table read-off tolerance',()=>{
  // F-2115 revision 2022-08-16 p.1, independently of 810304 chart digitization.
  near(pumpPressureAt(WATEROUS_CX.points,1050),200,5);
  near(pumpPressureAt(WATEROUS_CX.points,1500),150,5);
  assert.equal(pumpPressureAt(WATEROUS_CX.points,1601),null);
});
test('pump affinity: 80% speed gives 80% flow and 64% head',()=>{
  // Hand arithmetic: (1000,202) at 4000 → (800,129.28) at 3200.
  near(pumpPressureAt(scaledPumpCurve(config('rpm',3200)),800),129.28);
});
test('CX ceiling: zero-flow head at maxRpm reaches, and does not exceed, the 810304 350 psi rating',()=>{
  // MODEL §3.8 ceiling basis: 224 · (5000/4000)² = 350 psi.
  const top=scaledPumpCurve({curve:WATEROUS_CX,mode:'rpm',speedRpm:WATEROUS_CX.maxRpm});
  near(top[0].pressurePsi,350);
});
test('pump/lay balance: governor, RPM, shared branches, closed nozzle and domain boundary',()=>{
  // Zero hose loss; nozzle takes 1000 at 202 psi, exactly a chart node.
  const s=parseScenario(lay());
  let r=solveScenario(s);near(r.flowGpm,1000);near(r.nodes[0].pressurePsi,202);assert.equal(r.pump.status,'limited');
  const held=solveScenario({...s,source:{...s.source,pressurePsi:100}});
  near(held.flowGpm,1000*Math.sqrt(100/202));near(held.pump.pressurePsi,100);assert.equal(held.pump.status,'holding');
  const rpm={...s,source:{...s.source,pump:config('rpm')}};
  r=solveScenario({...rpm,nozzle:{...nozzle,open:false}});near(r.pump.pressurePsi,224);near(r.flowGpm,0);
  // CGBVP bifurco loss 5 psi: each of two leaves takes 500 gpm at 197 psi.
  const branch=id=>({id,name:id,open:true,sections:[hose],nozzle:{...nozzle,ratedFlowGpm:500,ratedPressurePsi:197}});
  const tree={...s,methodId:'cgbvp-2019',wye:{branches:[branch('a'),branch('b')]}};
  const both=solveScenarioTree(tree);near(both.totalFlowGpm,1000);near(both.root.result.pump.pressurePsi,202);
  const branchReading = pathResult(both.root, ['a']);
  assert.ok(branchReading.ok);
  near(branchReading.result.flowGpm, 500);
  const one=solveScenarioTree({...tree,wye:{branches:[branch('a'),{...branch('b'),open:false}]}});
  assert.ok(one.root.result.pump.pressurePsi>both.root.result.pump.pressurePsi);
  near(one.root.result.terms.reduce((n,t)=>n+t.valuePsi,0)+one.root.outletPressurePsi,one.root.inletPressurePsi);
  const outside=solveScenario({...rpm,nozzle:{...nozzle,ratedFlowGpm:10000,ratedPressurePsi:100}});
  assert.equal(outside.pump.status,'outside-curve');assert.equal(outside.pump.flowGpm,null);assert.equal(outside.nodes[0].pressurePsi,null);
  // Numeric curve survives sharing; a catalog name does not replace its values.
  const copy=JSON.parse(JSON.stringify(s));copy.source.pump.curve.id='archived-curve';
  near(solveScenario(parseScenario(copy)).pump.pressurePsi,202);
});

test('CX at 3200 rpm reports the shared wye allowance gap and recovers with 7 m more lift', () => {
  const branch = (id, ratedFlowGpm, endElevationM) => ({
    id, name: id, open: true, sections: [{ ...hose, lengthM: 30, endElevationM }],
    nozzle: { ...nozzle, ratedFlowGpm, ratedPressurePsi: 100 },
  });
  const atHeight = h => solveScenarioTree({
    ...lay(), source: { kind: 'fixed-pressure', pressurePsi: 202, pump: config('pressure', 3200) },
    sections: [{ ...hose, lengthM: 15, endElevationM: h }],
    wye: { branches: [branch('a', 95, h + 7), branch('b', 250, h + 0.5)] },
  });
  // At 350 gpm the scaled CX gives 140.16 psi. The two nozzle flows at
  // equal junction head sum to 350 at 139.28 psi discharge (feed loss
  // included). Immediately above 350 the wye needs another 10 psi.
  const lower = atHeight(8).root.result.pump;
  assert.equal(lower.status, 'unbalanced');
  assert.equal(lower.pressurePsi, null);
  assert.equal(lower.flowGpm, null);
  assert.deepEqual(lower.balanceIssue.step, { aboveGpm: 350, lossPsi: 10, device: 'wye' });
  const higher = atHeight(15);
  assert.equal(higher.root.result.pump.status, 'limited');
  near(higher.root.result.pump.pressurePsi, 140.32, 0.01);
  near(higher.totalFlowGpm, 337.22, 0.01);
});

test('a lay whose flow jumps past the pump curve says why, whichever side of the jump the search ends on', () => {
  // The hose collapses below `jump` psi and takes 900 gpm above it; at 900 gpm the CX gives 206 psi, less than every jump here.
  const issue = { code: 'high-point', segmentId: null, residualPsi: -1 };
  for (let jump = 207; jump < 224; jump += 0.37) {
    const op = solvePump(config('rpm'), 0, (psi) => (psi < jump ? { flowGpm: 0, balanced: false, issue } : { flowGpm: 900, balanced: true }));
    assert.equal(op.status, 'unbalanced');
    assert.deepEqual(op.balanceIssue, issue, `jump at ${jump} psi`);
  }
});

test('independent discharges conserve total flow without a wye loss at the manifold',()=>{
  // Two 500 gpm @ 202 psi openings, with no hose loss: at the CX chart's
  // (1000,202) node each delivers 500. CGBVP would charge 5 psi for a wye,
  // but a pump manifold is not a wye. Closing one outlet raises the head.
  const outlet=id=>({id,name:id,open:true,outletSizeIn:2.5,sections:[hose],nozzle:{...nozzle,ratedFlowGpm:500}});
  const s=parseScenario({...lay(),methodId:'cgbvp-2019',sections:[],discharges:[outlet('a'),outlet('b')]});
  const both=solveScenarioTree(s);
  near(both.totalFlowGpm,1000);near(both.root.inletPressurePsi,202);near(both.root.wyeLossPsi,0);
  near(both.root.branches[0].flowGpm,500);near(both.root.branches[1].flowGpm,500);
  const one=solveScenarioTree({...s,discharges:[s.discharges[0],{...s.discharges[1],open:false}]});
  assert.ok(one.root.inletPressurePsi>202);assert.equal(one.root.branches[1].inletPressurePsi,null);
  near(one.totalFlowGpm,one.root.branches[0].flowGpm);
  // An empty 2½″ pump port uses its own bore (not a wye's 1½″ port):
  // 29.84 × 0.90 × 2.5² × sqrt(100) = 1678.5 gpm.
  const spill=solveScenarioTree({...s,source:{kind:'fixed-pressure',pressurePsi:100},discharges:[
    {...s.discharges[0],open:false,sections:[],nozzle:{...nozzle,design:"open-end"}},
    {...s.discharges[1],sections:[],nozzle:{...nozzle,design:'open-end'}}]});
  near(spill.totalFlowGpm,1678.5);
});

test("Waterous F-2093: signed intake plus net pressure reproduces both 128 psi discharge examples", async () => {
  const { dischargePressureAt } = await import("../src/hydraulics/pump.ts");
  // F-2093 fig. 3 worked draft: ~6 psi vacuum and 134 psi net. Fig. 4
  // pressurized feed: 40 psi inlet and 88 psi net. Curve ordinates below
  // stand in for those two published operating points, independent of CX.
  const at = (net, intake) => dischargePressureAt([{ flowGpm: 850, pressurePsi: net }], 850, intake);
  near(at(134, -6), 128);
  near(at(88, 40), 128);
  near(at(128, 0), 128);
});

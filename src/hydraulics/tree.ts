import { solvePump } from "./pump.ts";
import { emptySupplyResult } from "./tank.ts";
import type { FittingKind } from "./references.ts";
import { frictionLossPsi } from "./line.ts";
import { automaticNozzlePressurePsi, automaticNozzleRegime } from "./nozzle.ts";
import type { SeriesResult } from "./series.ts";
import type { Term } from "./laws.ts";
import { metersToFeet } from "./units.ts";
import { pressureBalanced, PRESSURE_TOLERANCE_PSI, type BalanceIssue } from "./balance.ts";
import type { Network, NetworkSegment } from "./network.ts";

export type TreeIssue = BalanceIssue & {
  segmentId: string | null;
};
export type TreeSegmentResult = {
  id: string | null;
  /** The document ids of this segment's parts (ARCHITECTURE.md §5.2). */
  sectionIds: string[];
  nozzleId: string;
  wyeId?: string;
  flowGpm: number;
  result: SeriesResult;
  branches: TreeSegmentResult[];
  isolated: boolean;
  inletPressurePsi: number | null;
  outletPressurePsi: number | null;
  wyeLossPsi: number;
};
export type ScenarioTreeResult = {
  totalFlowGpm: number;
  root: TreeSegmentResult;
  balanced: boolean;
  issues: TreeIssue[];
};

/** A path selector's outcome: a reading, or the first branch id that does not exist. */
export type PathResult =
  | { ok: true; result: SeriesResult }
  | { ok: false; reason: "unknown-line"; missingId: string };

type Prepared = NetworkSegment;
type Evaluation = {
  q: number;
  derivative: number;
  head: number;
  childHead: number;
  isolated: boolean;
  dry: boolean;
  /** Disconnected by a missing adapter: the joints up to this one still read static pressure. */
  staticTo?: number;
  children: Evaluation[];
  issue?: TreeIssue;
};

/** No supported operating point: do not expose a guessed discharge or delivery. */
export function unavailablePumpResult(result: SeriesResult): SeriesResult {
  return { ...result, state: "unbalanced", flowGpm: 0, nozzlePressurePsi: null,
    nodes: result.nodes.map(n => ({ ...n, pressurePsi: null })), terms: [],
    frictionLossPsi: 0, fittingLossPsi: 0, elevationPressurePsi: 0,
    issues: [] };
}

/** A wye with its lines solved at one junction pressure. */
type AtJunction = { x: number; q: number; derivative: number; children: Evaluation[] };
/**
 * Where the flow or the losses past a wye jump (a line that collapses, a loss
 * that steps up): the junction pressures just before and just after. It depends
 * on what is past the wye, never on the head above it, so one solve finds it
 * once; found again for every head, nested wyes would multiply the search.
 */
type Jumps = Map<Prepared, [below: AtJunction, above: AtJunction]>;

/**
 * The one solver (ARCHITECTURE.md §5.3): a compiled network, its supply
 * included. An empty tank delivers nothing; a pump finds its operating point
 * over the fixed-pressure solve below; otherwise the source is a set pressure.
 */
export function solveNetwork(network: Network, tankRemainingGal: number | null = network.source.tank?.remainingGal ?? null): ScenarioTreeResult {
  const { source } = network;
  if (!source.hydrant && !source.pool && source.tank && tankRemainingGal === 0) {
    const r = solveFixed(network, 0);
    const empty = (n: TreeSegmentResult): TreeSegmentResult => ({ ...n, flowGpm: 0,
      result: emptySupplyResult(n.result), inletPressurePsi: null, outletPressurePsi: null,
      wyeLossPsi: 0, isolated: true, branches: n.branches.map(empty) });
    return { root: empty(r.root), totalFlowGpm: 0, balanced: true, issues: [] };
  }
  if (source.pump) {
    const jumps: Jumps = new Map();
    const pump = solvePump(source.pump, source.pressurePsi, p => {
      const r = solveFixed(network, p, jumps); return { flowGpm: r.totalFlowGpm, balanced: r.balanced, issue: r.issues[0] };
    }, source.hydrant ?? source.pool);
    const r = solveFixed(network, pump.pressurePsi ?? 0, jumps);
    function annotate(node: TreeSegmentResult): TreeSegmentResult {
      return { ...node, result: { ...(pump.pressurePsi === null ? unavailablePumpResult(node.result) : node.result), pump },
        ...(pump.pressurePsi === null ? { flowGpm: 0, inletPressurePsi: null, outletPressurePsi: null } : {}),
        branches: node.branches.map(annotate) };
    }
    return { ...r, totalFlowGpm: pump.flowGpm === null ? 0 : r.totalFlowGpm, root: annotate(r.root), balanced: r.balanced && pump.pressurePsi !== null };
  }
  return solveFixed(network, source.pressurePsi);
}

/**
 * One source at a set pressure, diverging trees only (MODEL §2). Solve each
 * junction's head: H_in = H_junction + r_common (ΣQ_child(H_junction))² + AL(ΣQ_child).
 * Leaves have an analytical quadratic solution. Safeguarded Newton steps
 * accelerate the bounded search; the final energy residual is checked,
 * including discontinuous training allowances and dry-hose boundaries.
 */
function solveFixed(network: Network, pressurePsi: number, jumps: Jumps = new Map()): ScenarioTreeResult {
  const { method, root } = network;
  const k = method.psiPerMeterOfHeight;
  const threshold = method.fittingStep?.aboveGpm ?? Infinity;
  const fittingLoss = (kind: FittingKind | "wye", q: number) => {
    if (q <= 0) return 0;
    const fixed = kind === "wye" ? method.wyeLossPsi : method.fittingLossPsi?.[kind];
    return fixed != null ? fixed : q > threshold ? method.fittingStep?.lossPsi ?? 0 : 0;
  };
  const allowance = (node: Prepared, q: number) => q > 0 ? node.fixed + (q > threshold ? node.step : 0) : 0;
  const nozzlePressure = (nozzle: Prepared["nozzle"], q: number) =>
    nozzle.kind === "automatic"
      ? automaticNozzlePressurePsi(q, nozzle.minFlowGpm!, nozzle.maxFlowGpm!, nozzle.ratedPressurePsi)
      : nozzle.ratedPressurePsi * (q / nozzle.ratedFlowGpm) ** 2;
  function solveLeaf(node: Prepared, availPsi: number): { q: number; derivative: number } {
    if (availPsi <= 0) return { q: 0, derivative: 0 };
    const rUp = node.resistance + node.valveResistance;
    const n = node.nozzle;
    if (n.kind === "automatic") {
      const minQ = n.minFlowGpm!;
      const maxQ = n.maxFlowGpm!;
      const npSet = n.ratedPressurePsi;
      const aMin = rUp * minQ * minQ + npSet;
      const aMax = rUp * maxQ * maxQ + npSet;
      if (availPsi < aMin) {
        const r = rUp + npSet / (minQ * minQ);
        const q = Math.sqrt(availPsi / r);
        return { q, derivative: q > 0 ? 1 / (2 * r * q) : 0 };
      }
      if (availPsi <= aMax) {
        if (rUp <= 0) return { q: maxQ, derivative: 0 };
        const q = Math.sqrt(Math.max(0, availPsi - npSet) / rUp);
        return { q, derivative: q > 0 ? 1 / (2 * rUp * q) : 0 };
      }
      const r = rUp + npSet / (maxQ * maxQ);
      const q = Math.sqrt(availPsi / r);
      return { q, derivative: q > 0 ? 1 / (2 * r * q) : 0 };
    }
    const r = rUp + n.ratedPressurePsi / n.ratedFlowGpm ** 2;
    const q = Math.sqrt(availPsi / r);
    return { q, derivative: q > 0 ? 1 / (2 * r * q) : 0 };
  }
  function minimumPressure(node: Prepared, head: number, q: number): number {
    let h = head - node.valveResistance * q * q;
    let minimum = h - k * node.start;
    for (let i = 0; i < node.sections.length; i++) {
      for (const f of node.fittings.filter((f) => f.joint === i)) h -= fittingLoss(f.kind, q);
      minimum = Math.min(minimum, h - k * (node.sections[i - 1]?.endElevationM ?? node.start));
      const section = node.sections[i];
      h -= frictionLossPsi(section, q);
      minimum = Math.min(minimum, h - k * section.endElevationM);
    }
    for (const f of node.fittings.filter((f) => f.joint === node.sections.length)) h -= fittingLoss(f.kind, q);
    return Math.min(minimum, h - k * node.end);
  }
  function stopped(node: Prepared, head: number, isolated: boolean, dry: boolean, issue?: TreeIssue): Evaluation {
    return {
      q: 0, derivative: 0, head, childHead: head, isolated, dry, issue,
      children: node.children.map((child) => stopped(child, head, isolated || child.shut || child.missingAt !== null, dry)),
    };
  }
  function evaluate(node: Prepared, head: number): Evaluation {
    if (node.shut) return stopped(node, head, true, false);
    // A missing adapter disconnects the line there; upstream of it the water stands still.
    if (node.missingAt !== null) return { ...stopped(node, head, true, false), staticTo: node.missingAt };
    if (head <= k * node.highest) return stopped(node, head, false, true);
    if (!node.children.length) {
      if (!node.nozzle.open) return stopped(node, head, false, false);
      const rUp = node.resistance + node.valveResistance;
      const available = head - k * node.end;
      let solved = solveLeaf(node, available - node.fixed);
      let issue: TreeIssue | undefined;
      if (available <= node.fixed) {
        solved = { q: 0, derivative: 0 };
        issue = { code: "allowance-gap", segmentId: node.id, residualPsi: available };
      } else if (node.step && solved.q > threshold) {
        const above = solveLeaf(node, available - node.fixed - node.step);
        if (above.q <= threshold) {
          const qStep = threshold;
          const npStep = nozzlePressure(node.nozzle, qStep);
          solved = { q: qStep, derivative: 0 };
          issue = {
            code: "allowance-gap",
            segmentId: node.id,
            residualPsi: available - node.fixed - rUp * qStep * qStep - npStep,
            step: { aboveGpm: threshold, lossPsi: node.step },
          };
        } else solved = above;
      }
      const q = solved.q;
      const minimum = minimumPressure(node, head, q);
      if (q > 0 && minimum < -PRESSURE_TOLERANCE_PSI) {
        return stopped(node, head, false, true, { code: "high-point", segmentId: node.id, residualPsi: minimum });
      }
      return {
        q,
        derivative: q > 0 && !issue ? solved.derivative : 0,
        head,
        childHead: head - rUp * q * q - allowance(node, q),
        isolated: false,
        dry: false,
        children: [],
        issue,
      };
    }
    const rUp = node.resistance + node.valveResistance;
    // Flowing, the wye gets at most the head less the fixed losses. Where that opens no line, the water stands, as on a line alone.
    if (node.fixed > 0 && node.children.every((child) => evaluate(child, head - node.fixed).q === 0)) {
      const children = node.children.map((child) => evaluate(child, head));
      const still = stopped(node, head, false, false);
      if (children.every((child) => child.q === 0)) return { ...still, children };
      return { ...still, issue: { code: "allowance-gap", segmentId: node.id, residualPsi: head - k * node.end } };
    }
    const at = (x: number): AtJunction => {
      const children = node.children.map((child) => evaluate(child, x));
      return { x, q: children.reduce((sum, c) => sum + c.q, 0), derivative: children.reduce((sum, c) => sum + c.derivative, 0), children };
    };
    const residualOf = ({ x, q }: AtJunction) => x + rUp * q * q + allowance(node, q) - head;
    let low: AtJunction | undefined, high: AtJunction | undefined;
    let best: AtJunction & { residual: number } | undefined;
    const keep = (point: AtJunction) => {
      const residual = residualOf(point);
      if (!best || Math.abs(residual) < Math.abs(best.residual)) best = { ...point, residual };
      if (residual > 0) high = point; else low = point;
      return residual;
    };
    const known = jumps.get(node);
    if (known && residualOf(known[0]) < 0 && residualOf(known[1]) > 0) known.forEach(keep);
    else {
      let x = head;
      // A finite bracket; exact zero-flow is evaluated at the static endpoint.
      for (let iteration = 0; iteration < 64; iteration++) {
        const point = at(x);
        const residual = keep(point);
        if (pressureBalanced(residual)) break;
        const [from, to] = [low?.x ?? k * node.end, high?.x ?? head];
        if (to - from <= 1e-10) break;
        const candidate = x - residual / (1 + 2 * rUp * point.q * point.derivative);
        x = candidate > from && candidate < to ? candidate : (from + to) / 2;
      }
      // Only a bracket closed onto the jump is kept; an unfinished search would hide a balance inside it.
      if (low && high && high.x - low.x <= 1e-10 && !pressureBalanced(best!.residual)) jumps.set(node, [low, high]);
    }
    const [lowQ, highQ] = [low?.q ?? 0, high?.q ?? 0];
    const solved = best!;
    const minimum = minimumPressure(node, head, solved.q);
    if (solved.q > 0 && minimum < -PRESSURE_TOLERANCE_PSI) {
      return stopped(node, head, false, true, { code: "high-point", segmentId: node.id, residualPsi: minimum });
    }
    return {
      q: solved.q, derivative: solved.derivative / (1 + 2 * rUp * solved.q * solved.derivative),
      head, childHead: solved.x, children: solved.children, isolated: false, dry: false,
      ...(!pressureBalanced(solved.residual) ? { issue: {
        code: node.fixed || node.step ? "allowance-gap" as const : "pressure-balance" as const,
        segmentId: node.id, residualPsi: solved.residual,
        ...(node.step && lowQ <= threshold && highQ > threshold ? { step: {
          aboveGpm: threshold, lossPsi: node.step,
          device: node.wye && !node.fittings.length ? node.wye.device : undefined,
        } } : {}),
      } } : {}),
    };
  }
  const issues: TreeIssue[] = [];
  function report(node: Prepared, e: Evaluation): TreeSegmentResult {
    if (e.issue) issues.push(e.issue);
    const q = e.q;
    const valveDrop = q > 0 ? node.valveResistance * q * q : 0;
    const localElevation = k * (node.end - node.start);
    let head = e.head - valveDrop;
    const unavailable = e.isolated || e.dry || (q === 0 && !!e.issue);
    // Static readings up to a missing adapter, as long as the water reaches the line's highest point.
    const standing = e.staticTo !== undefined && e.head - k * node.highest > 0;
    const readable = (joint: number) => e.staticTo !== undefined ? standing && joint <= e.staticTo : !unavailable;
    const nodes = [{ elevationM: node.start, pressurePsi: e.isolated && e.staticTo === undefined ? null : head - k * node.start }];
    const terms: Term[] = [];
    if (valveDrop > 0) {
      terms.push({
        lawId: "valve.partial",
        joint: 0,
        inputs: { opening: node.valveOpening, boreIn: node.valveBoreIn, flowGpm: q },
        valuePsi: valveDrop,
      });
    }
    for (let i = 0; i < node.sections.length; i++) {
      for (const fitting of node.fittings.filter((f) => f.joint === i)) head -= fittingLoss(fitting.kind, q);
      const s = node.sections[i];
      const friction = frictionLossPsi(s, q);
      head -= friction;
      nodes.push({ elevationM: s.endElevationM, pressurePsi: readable(i + 1) ? head - k * s.endElevationM : null });
      terms.push({ lawId: "hose.friction", sectionIndex: i,
        inputs: { frictionCoefficient: s.frictionCoefficient, flowGpm: q, lengthFt: metersToFeet(s.lengthM) }, valuePsi: friction });
    }
    terms.push({ lawId: "elevation", inputs: { psiPerMeter: k, heightM: node.end - node.start }, valuePsi: localElevation });
    const appliances = [...node.fittings, ...(node.wye ? [{ joint: node.sections.length, kind: "wye" as const }] : [])];
    if (q > 0) for (const { joint, kind } of appliances) {
      const fixed = kind === "wye" ? method.wyeLossPsi : method.fittingLossPsi?.[kind];
      terms.push(fixed != null
        ? { lawId: "appliance.fixed", joint, kind, inputs: { lossPsi: fixed }, valuePsi: fittingLoss(kind, q) }
        : { lawId: "appliance.step", joint, kind, inputs: { aboveGpm: threshold, stepPsi: method.fittingStep?.lossPsi ?? 0, flowGpm: q }, valuePsi: fittingLoss(kind, q) });
    }
    if (q > 0 && !node.children.length) {
      if (node.nozzle.kind === "automatic") {
        const minFlowGpm = node.nozzle.minFlowGpm!;
        const maxFlowGpm = node.nozzle.maxFlowGpm!;
        const regime = automaticNozzleRegime(q, minFlowGpm, maxFlowGpm);
        terms.push({
          lawId: "nozzle.automatic",
          inputs: { ratedPressurePsi: node.nozzle.ratedPressurePsi, minFlowGpm, maxFlowGpm, flowGpm: q, regime },
          valuePsi: nozzlePressure(node.nozzle, q),
        });
      } else {
        terms.push({
          lawId: "nozzle.fixed-orifice",
          inputs: { ratedPressurePsi: node.nozzle.ratedPressurePsi, ratedFlowGpm: node.nozzle.ratedFlowGpm, flowGpm: q },
          valuePsi: node.nozzle.ratedPressurePsi * (q / node.nozzle.ratedFlowGpm) ** 2,
        });
      }
    }
    const outlet = unavailable ? null : e.head - valveDrop - node.resistance * q * q - allowance(node, q) - k * node.end;
    // The step allowance's gap on a single line (series.ts): no balanced flow, by how much.
    const gap = node.id === null && !node.children.length && q > 0 && e.issue?.code === "allowance-gap" && e.issue.step && e.issue.residualPsi > 0
      ? { stepGpm: e.issue.step.aboveGpm, sparePsi: e.issue.residualPsi, stepPsi: e.issue.step.lossPsi,
        lowPsi: e.head - e.issue.residualPsi, highPsi: e.head - e.issue.residualPsi + e.issue.step.lossPsi }
      : null;
    const rUpReq = node.resistance + node.valveResistance;
    const result: SeriesResult = {
      state: e.isolated ? "isolated" : e.dry ? "no-pressure" : q > 0 ? "flowing" : e.issue ? "unbalanced" : "nozzle-closed",
      issues: e.issue ? [e.issue] : [], flowGpm: q, nodes,
      nozzlePressurePsi: outlet,
      frictionLossPsi: node.resistance * q * q, fittingLossPsi: allowance(node, q) + valveDrop, elevationPressurePsi: localElevation,
      requiredPumpPressurePsi: node.children.length ? null : node.nozzle.ratedPressurePsi
        + rUpReq * node.nozzle.ratedFlowGpm ** 2 + localElevation + allowance(node, node.nozzle.ratedFlowGpm),
      unsatisfied: gap, terms,
    };
    return { id: node.id, sectionIds: node.sectionIds, nozzleId: node.nozzleId, ...(node.wyeId ? { wyeId: node.wyeId } : {}),
      flowGpm: q, result, isolated: e.isolated,
      inletPressurePsi: e.isolated && e.staticTo === undefined ? null : e.head - valveDrop - k * node.start,
      outletPressurePsi: outlet, wyeLossPsi: node.wye ? fittingLoss("wye", q) : 0,
      branches: node.children.map((child, i) => report(child, e.children[i])),
    };
  }
  const result = report(root, evaluate(root, pressurePsi));
  return { totalFlowGpm: result.flowGpm, root: result, balanced: issues.length === 0, issues };
}

/**
 * One pump-to-nozzle path through the tree, as a single series reading: the
 * feed's friction at the total flow, each wye's allowance at its inlet flow,
 * then the branch's own terms. Its terms sum to the pump pressure, so the
 * pressure split and the breakdown read the same as a single line's. Section
 * and joint indices count along the path. `path` names one branch per wye and
 * should end at a nozzle; an unknown id is reported, never silently shortened.
 */
export function pathResult(root: TreeSegmentResult, path: readonly string[]): PathResult {
  const chain = [root];
  for (const id of path) {
    const next = chain.at(-1)!.branches.find((b) => b.id === id);
    if (!next) return { ok: false, reason: "unknown-line", missingId: id };
    chain.push(next);
  }
  const leaf = chain.at(-1)!;
  const nodes: SeriesResult["nodes"] = [];
  const terms: Term[] = [];
  let sections = 0;
  let heightM = 0;
  let psiPerMeter = 0;
  let elevationPsi = 0;
  for (const [i, segment] of chain.entries()) {
    const r = segment.result;
    nodes.push(...(i === 0 ? r.nodes : r.nodes.slice(1)));
    for (const t of r.terms) {
      if (t.lawId === "elevation") {
        heightM += t.inputs.heightM;
        psiPerMeter = t.inputs.psiPerMeter;
        elevationPsi += t.valuePsi;
      } else if (t.lawId === "hose.friction") terms.push({ ...t, sectionIndex: t.sectionIndex + sections });
      else if (t.lawId === "appliance.fixed" || t.lawId === "appliance.step" || t.lawId === "valve.partial") terms.push({ ...t, joint: t.joint + sections });
      else terms.push(t);
    }
    sections += r.nodes.length - 1;
  }
  terms.push({ lawId: "elevation", inputs: { psiPerMeter, heightM }, valuePsi: elevationPsi });
  const sum = (f: (r: SeriesResult) => number) => chain.reduce((a, s) => a + f(s.result), 0);
  return { ok: true, result: {
    state: leaf.result.state,
    ...(root.result.pump ? { pump: root.result.pump } : {}),
    issues: chain.flatMap((s) => s.result.issues),
    flowGpm: leaf.flowGpm,
    nodes,
    nozzlePressurePsi: leaf.result.nozzlePressurePsi,
    frictionLossPsi: sum((r) => r.frictionLossPsi),
    fittingLossPsi: sum((r) => r.fittingLossPsi),
    elevationPressurePsi: elevationPsi,
    requiredPumpPressurePsi: null,
    unsatisfied: null,
    terms,
  } };
}

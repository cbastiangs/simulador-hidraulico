import { solvePump } from "./pump.ts";
import { emptySupplyResult } from "./tank.ts";
import type { FittingKind } from "./references.ts";
import { frictionLossPsi } from "./line.ts";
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
    const pump = solvePump(source.pump, source.pressurePsi, p => {
      const r = solveFixed(network, p); return { flowGpm: r.totalFlowGpm, balanced: r.balanced, issue: r.issues[0] };
    }, source.hydrant ?? source.pool);
    const r = solveFixed(network, pump.pressurePsi ?? 0);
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
function solveFixed(network: Network, pressurePsi: number): ScenarioTreeResult {
  const { method, root } = network;
  const k = method.psiPerMeterOfHeight;
  const threshold = method.fittingStep?.aboveGpm ?? Infinity;
  const fittingLoss = (kind: FittingKind | "wye", q: number) => {
    if (q <= 0) return 0;
    const fixed = kind === "wye" ? method.wyeLossPsi : method.fittingLossPsi?.[kind];
    return fixed != null ? fixed : q > threshold ? method.fittingStep?.lossPsi ?? 0 : 0;
  };
  const allowance = (node: Prepared, q: number) => q > 0 ? node.fixed + (q > threshold ? node.step : 0) : 0;
  function minimumPressure(node: Prepared, head: number, q: number): number {
    let h = head;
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
      const nozzle = node.nozzle;
      const resistance = node.resistance + nozzle.ratedPressurePsi / nozzle.ratedFlowGpm ** 2;
      const available = head - k * node.end;
      let q = Math.sqrt(Math.max(0, available - node.fixed) / resistance);
      let issue: TreeIssue | undefined;
      if (available <= node.fixed) {
        issue = { code: "allowance-gap", segmentId: node.id, residualPsi: available };
      } else if (node.step && q > threshold) {
        const above = Math.sqrt(Math.max(0, available - node.fixed - node.step) / resistance);
        if (above <= threshold) {
          q = threshold;
          issue = { code: "allowance-gap", segmentId: node.id, residualPsi: available - node.fixed - resistance * q * q,
            step: { aboveGpm: threshold, lossPsi: node.step } };
        } else q = above;
      }
      const minimum = minimumPressure(node, head, q);
      if (q > 0 && minimum < -PRESSURE_TOLERANCE_PSI) {
        return stopped(node, head, false, true, { code: "high-point", segmentId: node.id, residualPsi: minimum });
      }
      return { q, derivative: q > 0 && !issue ? 1 / (2 * resistance * q) : 0,
        head, childHead: head - node.resistance * q * q - allowance(node, q), isolated: false, dry: false, children: [], issue };
    }
    let low = k * node.end;
    let high = head;
    let lowQ = 0, highQ = 0;
    let x = (low + high) / 2;
    let best: { x: number; q: number; derivative: number; residual: number; children: Evaluation[] } | undefined;
    // A finite bracket; exact zero-flow is evaluated at the static endpoint.
    for (let iteration = 0; iteration < 64; iteration++) {
      if (iteration === 0) x = high;
      const children = node.children.map((child) => evaluate(child, x));
      const q = children.reduce((sum, c) => sum + c.q, 0);
      const derivative = children.reduce((sum, c) => sum + c.derivative, 0);
      const residual = x + node.resistance * q * q + allowance(node, q) - head;
      if (!best || Math.abs(residual) < Math.abs(best.residual)) best = { x, q, derivative, residual, children };
      if (pressureBalanced(residual)) break;
      if (residual > 0) { high = x; highQ = q; }
      else { low = x; lowQ = q; }
      if (high - low <= 1e-10) break;
      const candidate = x - residual / (1 + 2 * node.resistance * q * derivative);
      x = candidate > low && candidate < high ? candidate : (low + high) / 2;
    }
    const solved = best!;
    const minimum = minimumPressure(node, head, solved.q);
    if (solved.q > 0 && minimum < -PRESSURE_TOLERANCE_PSI) {
      return stopped(node, head, false, true, { code: "high-point", segmentId: node.id, residualPsi: minimum });
    }
    return {
      q: solved.q, derivative: solved.derivative / (1 + 2 * node.resistance * solved.q * solved.derivative),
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
    const localElevation = k * (node.end - node.start);
    let head = e.head;
    const unavailable = e.isolated || e.dry || (q === 0 && !!e.issue);
    // Static readings up to a missing adapter, as long as the water reaches the line's highest point.
    const standing = e.staticTo !== undefined && e.head - k * node.highest > 0;
    const readable = (joint: number) => e.staticTo !== undefined ? standing && joint <= e.staticTo : !unavailable;
    const nodes = [{ elevationM: node.start, pressurePsi: e.isolated && e.staticTo === undefined ? null : head - k * node.start }];
    const terms: Term[] = [];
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
    if (q > 0 && !node.children.length) terms.push({ lawId: "nozzle.fixed-orifice", inputs: {
      ratedPressurePsi: node.nozzle.ratedPressurePsi, ratedFlowGpm: node.nozzle.ratedFlowGpm, flowGpm: q,
    }, valuePsi: node.nozzle.ratedPressurePsi * (q / node.nozzle.ratedFlowGpm) ** 2 });
    const outlet = unavailable ? null : e.head - node.resistance * q * q - allowance(node, q) - k * node.end;
    // The step allowance's gap on a single line (series.ts): no balanced flow, by how much.
    const gap = node.id === null && !node.children.length && q > 0 && e.issue?.code === "allowance-gap" && e.issue.step && e.issue.residualPsi > 0
      ? { stepGpm: e.issue.step.aboveGpm, sparePsi: e.issue.residualPsi, stepPsi: e.issue.step.lossPsi,
        lowPsi: e.head - e.issue.residualPsi, highPsi: e.head - e.issue.residualPsi + e.issue.step.lossPsi }
      : null;
    const result: SeriesResult = {
      state: e.isolated ? "isolated" : e.dry ? "no-pressure" : q > 0 ? "flowing" : e.issue ? "unbalanced" : "nozzle-closed",
      issues: e.issue ? [e.issue] : [], flowGpm: q, nodes,
      nozzlePressurePsi: outlet,
      frictionLossPsi: node.resistance * q * q, fittingLossPsi: allowance(node, q), elevationPressurePsi: localElevation,
      requiredPumpPressurePsi: node.children.length ? null : node.nozzle.ratedPressurePsi
        + node.resistance * node.nozzle.ratedFlowGpm ** 2 + localElevation + allowance(node, node.nozzle.ratedFlowGpm),
      unsatisfied: gap, terms,
    };
    return { id: node.id, sectionIds: node.sectionIds, nozzleId: node.nozzleId, ...(node.wyeId ? { wyeId: node.wyeId } : {}),
      flowGpm: q, result, isolated: e.isolated,
      inletPressurePsi: e.isolated && e.staticTo === undefined ? null : e.head - k * node.start,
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
      else if (t.lawId === "appliance.fixed" || t.lawId === "appliance.step") terms.push({ ...t, joint: t.joint + sections });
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

import { valvePartialResistance } from "./nozzle.ts";
import type { PumpPoint } from "./pump.ts";
import { METHODS, type MethodId } from "./references.ts";
import { metersToFeet } from "./units.ts";

/**
 * Pure-TypeScript Global Gradient Algorithm (GGA, Todini & Pilati 1988) solver
 * for general fireground hydraulic networks: trees, loops, siamese feeds,
 * dual-engine FDCs, standpipe risers, and multi-pump relays (MODEL.md §2).
 *
 * Zero external dependencies. All internal heads are piezometric head in psi
 * above the datum: H_i = P_i + k · z_i, where k = method.psiPerMeterOfHeight.
 */

export type GraphNozzle =
  | { kind: "fixed-orifice"; ratedFlowGpm: number; ratedPressurePsi: number; open?: boolean }
  | {
      kind: "automatic";
      minFlowGpm: number;
      maxFlowGpm: number;
      ratedPressurePsi: number;
      open?: boolean;
    };

export type GraphNode =
  | {
      id: string;
      kind: "reservoir";
      elevationM: number;
      /** Gauge pressure at the reservoir/source node, psi (e.g. pump set pressure or 0 for open pool). */
      pressurePsi: number;
    }
  | {
      id: string;
      kind: "junction";
      elevationM: number;
      /** Optional pressure-dependent nozzle discharging to atmosphere. */
      nozzle?: GraphNozzle;
      /** Optional fixed demand in gpm (default 0; fire nozzles use `nozzle`, never fixed demand). */
      demandGpm?: number;
      /** True for pump suction/draft nodes where negative gauge pressure (vacuum) is physically valid. */
      allowNegativePressure?: boolean;
    };

export type ApplianceLossModel =
  | { kind: "fixed"; lossPsi: number }
  | { kind: "k"; kPsiPerGpm2: number }
  | { kind: "step"; aboveGpm: number; lossPsi: number };

export type GraphLink =
  | {
      id: string;
      kind: "hose";
      from: string;
      to: string;
      frictionCoefficient: number;
      lengthM: number;
      closed?: boolean;
    }
  | {
      id: string;
      kind: "valve";
      from: string;
      to: string;
      opening: number;
      boreIn: number;
      closed?: boolean;
    }
  | {
      id: string;
      kind: "appliance";
      from: string;
      to: string;
      loss: ApplianceLossModel;
      closed?: boolean;
    }
  | {
      id: string;
      kind: "pipe-hw";
      from: string;
      to: string;
      /** Hazen–Williams C (e.g. 120 for schedule-40 wet steel riser, 100 for dry). */
      cFactor: number;
      /** Inside diameter in inches. */
      diameterIn: number;
      lengthM: number;
      closed?: boolean;
    }
  | {
      id: string;
      kind: "pump";
      from: string;
      to: string;
      /** Pump curve points (flowGpm → net pressurePsi), ascending flow, monotonically non-increasing pressure. */
      curve: readonly PumpPoint[];
      /** Fixed-speed curve mode, or pressure governor holding targetDischargePsi up to `curve` ceiling. */
      mode: "curve" | "governor";
      /** Required when mode === "governor": target gauge pressure at the discharge node `to`, psi. */
      targetDischargePsi?: number;
      closed?: boolean;
    }
  | {
      id: string;
      kind: "prv";
      from: string;
      to: string;
      /** Target downstream gauge pressure at node `to`, psi (MODEL.md §9 valve.prv). */
      setPressurePsi: number;
      closed?: boolean;
    };

export type HydraulicGraph = {
  methodId: MethodId;
  nodes: readonly GraphNode[];
  links: readonly GraphLink[];
};

export type GraphNodeResult = {
  id: string;
  elevationM: number;
  isolated: boolean;
  /** Piezometric head H = P + k·z in psi above datum (null if isolated). */
  headPsi: number | null;
  /** Gauge pressure P = H − k·z in psi (null if isolated). */
  pressurePsi: number | null;
  /** Nozzle discharge flow in gpm (0 if no nozzle, shut, or isolated). */
  nozzleFlowGpm: number;
};

export type GraphLinkResult = {
  id: string;
  kind: GraphLink["kind"];
  from: string;
  to: string;
  isolated: boolean;
  /** Signed flow in US gpm (positive from `from` → `to`). */
  flowGpm: number;
  /** Signed head drop H_from − H_to in psi (negative for a boosting pump). */
  headLossPsi: number;
  /** For pump links only: operating mode/status. */
  pumpStatus?: "curve" | "holding" | "limited" | "below-inlet" | "check-closed" | "outside-curve" | "stopped";
  /** For PRV links only: regulating at setpoint, wide open, check-closed, or shut. */
  prvStatus?: "regulating" | "open" | "check-closed" | "stopped";
};

export type GraphSolution = {
  converged: boolean;
  iterations: number;
  maxHeadResidualPsi: number;
  maxFlowResidualGpm: number;
  totalOutflowGpm: number;
  nodes: Map<string, GraphNodeResult>;
  links: Map<string, GraphLinkResult>;
  issues: string[];
};

const MAX_ITERATIONS = 80;
const MAX_OUTER_PASSES = 12;
const HEAD_TOL_PSI = 1e-4;
const FLOW_TOL_GPM = 1e-4;
const MIN_GRADIENT = 1e-9;
const AUTO_DROOP_PSI = 0.01;

function hoseR(c: number, lengthM: number): number {
  return (c * (metersToFeet(lengthM) / 100)) / 100 ** 2;
}

function hazenWilliamsR(cFactor: number, diameterIn: number, lengthM: number): number {
  return (4.52 * metersToFeet(lengthM)) / (cFactor ** 1.852 * diameterIn ** 4.87);
}

/** Evaluates piecewise-linear pump curve (net head gain psi) and its negative slope (-dP/dQ >= 0). */
function evalPumpCurve(curve: readonly PumpPoint[], q: number): { headPsi: number; negSlope: number; outside: boolean } {
  const n = curve.length;
  if (n < 2) return { headPsi: 0, negSlope: 1, outside: true };
  if (q <= curve[0].flowGpm) {
    const s = Math.max(1e-4, -(curve[1].pressurePsi - curve[0].pressurePsi) / Math.max(1e-6, curve[1].flowGpm - curve[0].flowGpm));
    return { headPsi: curve[0].pressurePsi + s * (curve[0].flowGpm - q), negSlope: s, outside: false };
  }
  const last = curve[n - 1];
  if (q >= last.flowGpm) {
    const prev = curve[n - 2];
    const endSlope = Math.max(0.05, -(last.pressurePsi - prev.pressurePsi) / Math.max(1e-6, last.flowGpm - prev.flowGpm));
    // Steep extension past curve end so Newton stays bounded and we flag outsideCurve.
    const steep = Math.max(endSlope * 2, 0.2);
    return {
      headPsi: last.pressurePsi - steep * (q - last.flowGpm),
      negSlope: steep,
      outside: q > last.flowGpm + 0.5,
    };
  }
  for (let i = 1; i < n; i++) {
    const a = curve[i - 1];
    const b = curve[i];
    if (q <= b.flowGpm) {
      const dq = Math.max(1e-9, b.flowGpm - a.flowGpm);
      const t = (q - a.flowGpm) / dq;
      const headPsi = a.pressurePsi + (b.pressurePsi - a.pressurePsi) * t;
      const negSlope = Math.max(1e-4, -(b.pressurePsi - a.pressurePsi) / dq);
      return { headPsi, negSlope, outside: false };
    }
  }
  return { headPsi: last.pressurePsi, negSlope: 0.1, outside: true };
}

/** Evaluates a link's head loss h(Q) = H_from − H_to (psi) and exact derivative dh/dQ (psi/gpm). */
function evalLink(
  link: GraphLink,
  q: number,
  stepActive: boolean,
  pumpPassThrough = false,
): { lossPsi: number; deriv: number; outside?: boolean } {
  const absQ = Math.abs(q);
  const sgn = q >= 0 ? 1 : -1;
  switch (link.kind) {
    case "hose": {
      const r = hoseR(link.frictionCoefficient, link.lengthM);
      return { lossPsi: r * q * absQ, deriv: Math.max(MIN_GRADIENT, 2 * r * absQ) };
    }
    case "valve": {
      const r = valvePartialResistance(link.opening, link.boreIn);
      if (!Number.isFinite(r)) return { lossPsi: 0, deriv: 1e9 };
      return { lossPsi: r * q * absQ, deriv: Math.max(MIN_GRADIENT, 2 * r * absQ) };
    }
    case "appliance": {
      if (link.loss.kind === "k") {
        const k = link.loss.kPsiPerGpm2;
        return { lossPsi: k * q * absQ, deriv: Math.max(MIN_GRADIENT, 2 * k * absQ) };
      }
      if (link.loss.kind === "fixed") {
        const dp = link.loss.lossPsi;
        if (dp <= 0) return { lossPsi: 0, deriv: MIN_GRADIENT };
        // Smooth transition over ±0.02 gpm so zero-flow static lines have exact 0 loss and finite derivative.
        const eps = 0.02;
        const th = Math.tanh(q / eps);
        const sech2 = 1 - th * th;
        return { lossPsi: dp * th, deriv: Math.max(MIN_GRADIENT, (dp / eps) * sech2) };
      }
      // Stepped allowance (e.g. 10 psi above 350 gpm): active flag is controlled in outer active-set loop.
      const dp = stepActive ? link.loss.lossPsi : 0;
      if (dp <= 0) return { lossPsi: 0, deriv: MIN_GRADIENT };
      const eps = 0.02;
      const th = Math.tanh(q / eps);
      const sech2 = 1 - th * th;
      return { lossPsi: dp * th, deriv: Math.max(MIN_GRADIENT, (dp / eps) * sech2) };
    }
    case "pipe-hw": {
      const r = hazenWilliamsR(link.cFactor, link.diameterIn, link.lengthM);
      if (absQ < 1e-6) return { lossPsi: 0, deriv: Math.max(MIN_GRADIENT, 1.852 * r * 1e-6 ** 0.852) };
      return {
        lossPsi: r * sgn * absQ ** 1.852,
        deriv: Math.max(MIN_GRADIENT, 1.852 * r * absQ ** 0.852),
      };
    }
    case "pump": {
      if (pumpPassThrough) {
        // Governor setpoint below intake head: centrifugal pump idles and passes water through
        // without absorbing head (steady-state lower bound, MODEL.md §3.9).
        const r = 1e-8;
        return { lossPsi: r * q * absQ, deriv: Math.max(MIN_GRADIENT, 2 * r * absQ) };
      }
      const ev = evalPumpCurve(link.curve, Math.max(0, q));
      // Pump boosts head (H_to = H_from + headPsi), so head drop H_from - H_to = -headPsi.
      return { lossPsi: -ev.headPsi, deriv: Math.max(MIN_GRADIENT, ev.negSlope), outside: ev.outside };
    }
    case "prv": {
      // Wide-open PRV pass-through (tiny minor resistance); regulating mode uses an exact augmented row.
      const r = 1e-7;
      return { lossPsi: r * q * absQ, deriv: Math.max(MIN_GRADIENT, 2 * r * absQ) };
    }
  }
}

/** Pressure-dependent nozzle outflow q(P) in gpm and exact dq/dP (gpm/psi). */
function evalNozzle(nozzle: GraphNozzle, pPsi: number): { flowGpm: number; deriv: number } {
  if (nozzle.open === false || pPsi <= 0) return { flowGpm: 0, deriv: 0 };
  if (nozzle.kind === "fixed-orifice") {
    const k = nozzle.ratedFlowGpm / Math.sqrt(nozzle.ratedPressurePsi);
    const pSafe = Math.max(pPsi, 1e-6);
    return {
      flowGpm: k * Math.sqrt(pPsi),
      deriv: (0.5 * k) / Math.sqrt(pSafe),
    };
  }
  // Automatic constant-pressure baffle with tiny 0.01 psi spring droop across [Q_min, Q_max]
  // so q(P) is continuous, strictly monotone, and Newton-differentiable everywhere.
  const pLo = Math.max(0.1, nozzle.ratedPressurePsi - AUTO_DROOP_PSI / 2);
  const pHi = nozzle.ratedPressurePsi + AUTO_DROOP_PSI / 2;
  if (pPsi <= pLo) {
    const kMin = nozzle.minFlowGpm / Math.sqrt(pLo);
    const pSafe = Math.max(pPsi, 1e-6);
    return { flowGpm: kMin * Math.sqrt(pPsi), deriv: (0.5 * kMin) / Math.sqrt(pSafe) };
  }
  if (pPsi >= pHi) {
    const kMax = nozzle.maxFlowGpm / Math.sqrt(pHi);
    return { flowGpm: kMax * Math.sqrt(pPsi), deriv: (0.5 * kMax) / Math.sqrt(pPsi) };
  }
  const slope = (nozzle.maxFlowGpm - nozzle.minFlowGpm) / (pHi - pLo);
  return {
    flowGpm: nozzle.minFlowGpm + slope * (pPsi - pLo),
    deriv: slope,
  };
}

/** Dense Gaussian elimination with partial pivoting; returns null if singular. */
function solveLinear(a: Float64Array[], b: Float64Array): Float64Array | null {
  const n = b.length;
  if (n === 0) return new Float64Array(0);
  const m = a.map((row) => Float64Array.from(row));
  const rhs = Float64Array.from(b);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotVal = Math.abs(m[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(m[r][col]);
      if (v > pivotVal) {
        pivotVal = v;
        pivotRow = r;
      }
    }
    if (pivotVal < 1e-14) return null;
    if (pivotRow !== col) {
      const tmp = m[col];
      m[col] = m[pivotRow];
      m[pivotRow] = tmp;
      const tb = rhs[col];
      rhs[col] = rhs[pivotRow];
      rhs[pivotRow] = tb;
    }
    const diag = m[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = m[r][col] / diag;
      if (factor === 0) continue;
      m[r][col] = 0;
      for (let c = col + 1; c < n; c++) {
        m[r][c] -= factor * m[col][c];
      }
      rhs[r] -= factor * rhs[col];
    }
  }

  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sum = rhs[r];
    for (let c = r + 1; c < n; c++) sum -= m[r][c] * x[c];
    x[r] = sum / m[r][r];
  }
  return x;
}

function isLinkPhysicallyOpen(link: GraphLink): boolean {
  if (link.closed) return false;
  if (link.kind === "valve" && link.opening <= 0) return false;
  if (link.kind === "pump" && link.curve.length < 2) return false;
  return true;
}

/**
 * Solves a general hydraulic node/link graph via the Global Gradient Algorithm
 * (with outer active-set switching for pump check valves, governor ceilings,
 * and stepped appliance allowances).
 */
export function solveGraphGga(graph: HydraulicGraph): GraphSolution {
  const method = METHODS[graph.methodId];
  const kElev = method.psiPerMeterOfHeight;

  const nodeIndex = new Map<string, number>();
  graph.nodes.forEach((n, i) => nodeIndex.set(n.id, i));

  // Track active-set state across outer passes:
  // - checkClosed: pump link shut because downstream head exceeds pump shutoff head
  // - govLimited: governor pump hit its maxCurve ceiling and now runs on `curve`
  // - govBelowInlet: governor setpoint is below intake head, so pump passes through at zero boost
  // - stepActive: stepped appliance link currently charging its >aboveGpm loss
  const checkClosed = new Set<string>();
  const govLimited = new Set<string>();
  const govBelowInlet = new Set<string>();
  const prvRegulating = new Set<string>();
  const stepActive = new Set<string>();

  // Persistent iterates across outer passes for warm-start speed.
  const headById = new Map<string, number>();
  const flowById = new Map<string, number>();

  let converged = false;
  let totalIters = 0;
  let maxHeadRes = 0;
  let maxFlowRes = 0;
  const issues: string[] = [];
  let reachable = new Set<string>();

  // Seed reasonable initial heads from reservoirs + governor setpoints.
  let maxSourceHead = 100;
  for (const n of graph.nodes) {
    if (n.kind === "reservoir") {
      const h = n.pressurePsi + kElev * n.elevationM;
      headById.set(n.id, h);
      if (h > maxSourceHead) maxSourceHead = h;
    }
  }
  for (const l of graph.links) {
    if (l.kind === "pump" && isLinkPhysicallyOpen(l)) {
      if (l.mode === "governor" && l.targetDischargePsi !== undefined) {
        const toNode = graph.nodes[nodeIndex.get(l.to)!];
        const hSet = l.targetDischargePsi + kElev * toNode.elevationM;
        if (hSet > maxSourceHead) maxSourceHead = hSet;
      } else if (l.curve.length) {
        maxSourceHead = Math.max(maxSourceHead, l.curve[0].pressurePsi);
      }
    }
  }
  for (const n of graph.nodes) {
    if (n.kind === "junction") {
      headById.set(n.id, Math.max(maxSourceHead * 0.85, kElev * n.elevationM + 20));
    }
  }
  for (const l of graph.links) {
    flowById.set(l.id, isLinkPhysicallyOpen(l) ? 50 : 0);
  }

  for (let outer = 0; outer < MAX_OUTER_PASSES; outer++) {
    // 1. Reachability BFS from reservoirs through open, non-check-closed links.
    const adj = new Map<string, string[]>();
    for (const n of graph.nodes) adj.set(n.id, []);
    const activeLinks: GraphLink[] = [];
    for (const l of graph.links) {
      if (!isLinkPhysicallyOpen(l) || checkClosed.has(l.id)) continue;
      activeLinks.push(l);
      adj.get(l.from)?.push(l.to);
      adj.get(l.to)?.push(l.from);
    }
    reachable = new Set<string>();
    const queue: string[] = [];
    for (const n of graph.nodes) {
      if (n.kind === "reservoir") {
        reachable.add(n.id);
        queue.push(n.id);
      }
    }
    while (queue.length) {
      const cur = queue.shift()!;
      for (const nxt of adj.get(cur) ?? []) {
        if (!reachable.has(nxt)) {
          reachable.add(nxt);
          queue.push(nxt);
        }
      }
    }

    const activeJunctions = graph.nodes.filter(
      (n): n is Extract<GraphNode, { kind: "junction" }> => n.kind === "junction" && reachable.has(n.id),
    );
    const jIdx = new Map<string, number>();
    activeJunctions.forEach((n, i) => jIdx.set(n.id, i));

    const solvedLinks = activeLinks.filter((l) => reachable.has(l.from) && reachable.has(l.to));
    const holdingRegulators: { link: GraphLink; targetDischargePsi: number }[] = [];
    for (const l of solvedLinks) {
      if (
        l.kind === "pump" &&
        l.mode === "governor" &&
        l.targetDischargePsi !== undefined &&
        !govLimited.has(l.id) &&
        !govBelowInlet.has(l.id)
      ) {
        holdingRegulators.push({ link: l, targetDischargePsi: l.targetDischargePsi });
      } else if (l.kind === "prv" && prvRegulating.has(l.id)) {
        holdingRegulators.push({ link: l, targetDischargePsi: l.setPressurePsi });
      }
    }
    const holdingSet = new Set(holdingRegulators.map((r) => r.link.id));

    const nJ = activeJunctions.length;
    const nG = holdingRegulators.length;
    const dim = nJ + nG;

    // Reset reservoir heads explicitly.
    for (const n of graph.nodes) {
      if (n.kind === "reservoir") headById.set(n.id, n.pressurePsi + kElev * n.elevationM);
    }

    // 2. Inner GGA Newton iterations.
    converged = false;
    for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
      totalIters += 1;
      const mat: Float64Array[] = Array.from({ length: dim }, () => new Float64Array(dim));
      const rhs = new Float64Array(dim);
      const continuity = new Float64Array(nJ);

      // Node emitters & fixed demands
      for (let i = 0; i < nJ; i++) {
        const node = activeJunctions[i];
        const h = headById.get(node.id)!;
        const p = h - kElev * node.elevationM;
        const dem = node.demandGpm ?? 0;
        let qOut = dem;
        let dqdp = 0;
        if (node.nozzle) {
          const ev = evalNozzle(node.nozzle, p);
          qOut += ev.flowGpm;
          dqdp += ev.deriv;
        }
        continuity[i] -= qOut;
        mat[i][i] += dqdp + 1e-12;
      }

      // Standard (non-holding-governor) links
      const linkE = new Map<string, number>();
      const linkY = new Map<string, number>();
      maxHeadRes = 0;

      for (const link of solvedLinks) {
        if (holdingSet.has(link.id)) continue;
        const q = flowById.get(link.id) ?? 0;
        const hu = headById.get(link.from)!;
        const hv = headById.get(link.to)!;
        const { lossPsi, deriv } = evalLink(link, q, stepActive.has(link.id), govBelowInlet.has(link.id));
        const e = hu - hv - lossPsi;
        const y = 1 / deriv;
        linkE.set(link.id, e);
        linkY.set(link.id, y);
        if (Math.abs(e) > maxHeadRes) maxHeadRes = Math.abs(e);

        const iu = jIdx.get(link.from);
        const iv = jIdx.get(link.to);

        if (iu !== undefined) {
          continuity[iu] -= q;
          mat[iu][iu] += y;
          rhs[iu] -= y * e;
          if (iv !== undefined) mat[iu][iv] -= y;
        }
        if (iv !== undefined) {
          continuity[iv] += q;
          mat[iv][iv] += y;
          rhs[iv] += y * e;
          if (iu !== undefined) mat[iv][iu] -= y;
        }
      }

      // Holding governor pumps and regulating PRVs: exact augmented rows enforcing H_to = H_set
      for (let g = 0; g < nG; g++) {
        const reg = holdingRegulators[g];
        const gov = reg.link;
        const q = flowById.get(gov.id) ?? 0;
        const row = nJ + g;
        const toNode = graph.nodes[nodeIndex.get(gov.to)!];
        const hSet = reg.targetDischargePsi + kElev * toNode.elevationM;
        const hv = headById.get(gov.to)!;
        const eGov = hSet - hv;
        if (Math.abs(eGov) > maxHeadRes) maxHeadRes = Math.abs(eGov);

        const iu = jIdx.get(gov.from);
        const iv = jIdx.get(gov.to);
        if (iu !== undefined) {
          continuity[iu] -= q;
          mat[iu][row] += 1;
        }
        if (iv !== undefined) {
          continuity[iv] += q;
          mat[iv][row] -= 1;
          mat[row][iv] = 1;
          rhs[row] = eGov;
        } else {
          // Discharge node is itself a reservoir (degenerate); fix flow residual to 0.
          mat[row][row] = 1;
          rhs[row] = 0;
        }
      }

      maxFlowRes = 0;
      for (let i = 0; i < nJ; i++) {
        if (Math.abs(continuity[i]) > maxFlowRes) maxFlowRes = Math.abs(continuity[i]);
        rhs[i] += continuity[i];
      }

      if (maxHeadRes <= HEAD_TOL_PSI && maxFlowRes <= FLOW_TOL_GPM) {
        converged = true;
        break;
      }

      const delta = solveLinear(mat, rhs);
      if (!delta) break;

      // Damped step guard: prevent wild jumps and land cleanly inside automatic-nozzle
      // regulating bands if a full Newton step tries to leap completely across [pLo, pHi].
      let maxDH = 0;
      for (let i = 0; i < nJ; i++) maxDH = Math.max(maxDH, Math.abs(delta[i]));
      let alpha = maxDH > 120 ? 120 / maxDH : 1;

      for (let i = 0; i < nJ; i++) {
        const node = activeJunctions[i];
        if (node.nozzle?.kind === "automatic" && node.nozzle.open !== false) {
          const pCur = headById.get(node.id)! - kElev * node.elevationM;
          const pMid = node.nozzle.ratedPressurePsi;
          const pNext = pCur + alpha * delta[i];
          const crossedDown = pCur > pMid + AUTO_DROOP_PSI && pNext < pMid - AUTO_DROOP_PSI;
          const crossedUp = pCur < pMid - AUTO_DROOP_PSI && pNext > pMid + AUTO_DROOP_PSI;
          if (crossedDown || crossedUp) {
            const need = (pMid - pCur) / delta[i];
            if (need > 0 && need < alpha) alpha = need;
          }
        }
      }

      for (let i = 0; i < nJ; i++) {
        const id = activeJunctions[i].id;
        headById.set(id, headById.get(id)! + alpha * delta[i]);
      }

      for (const link of solvedLinks) {
        if (holdingSet.has(link.id)) continue;
        const iu = jIdx.get(link.from);
        const iv = jIdx.get(link.to);
        const dHu = iu !== undefined ? alpha * delta[iu] : 0;
        const dHv = iv !== undefined ? alpha * delta[iv] : 0;
        const y = linkY.get(link.id)!;
        const e = linkE.get(link.id)!;
        // Linearized back-substitution scaled consistently by alpha.
        const dQ = y * (dHu - dHv + alpha * e);
        let nextQ = (flowById.get(link.id) ?? 0) + dQ;
        if (link.kind === "pump" && nextQ < 0) nextQ = 0;
        flowById.set(link.id, nextQ);
      }

      for (let g = 0; g < nG; g++) {
        const gov = holdingRegulators[g].link;
        const nextQ = (flowById.get(gov.id) ?? 0) + alpha * delta[nJ + g];
        flowById.set(gov.id, nextQ);
      }
    }

    // 3. Outer active-set checks (pump check valves, governor ceilings, step allowances).
    let activeSetChanged = false;

    for (const l of graph.links) {
      if (!isLinkPhysicallyOpen(l)) continue;

      if (l.kind === "pump") {
        const hu = headById.get(l.from);
        const hv = headById.get(l.to);
        if (hu === undefined || hv === undefined) continue;
        const shutoffPsi = l.curve[0].pressurePsi;

        if (checkClosed.has(l.id)) {
          // Re-open check valve if pump can overcome downstream head.
          const potentialDischarge =
            l.mode === "governor" && l.targetDischargePsi !== undefined
              ? Math.max(
                  hu,
                  Math.min(hu + shutoffPsi, l.targetDischargePsi + kElev * graph.nodes[nodeIndex.get(l.to)!].elevationM),
                )
              : hu + shutoffPsi;
          if (potentialDischarge > hv + 0.05) {
            checkClosed.delete(l.id);
            govLimited.delete(l.id);
            govBelowInlet.delete(l.id);
            flowById.set(l.id, 10);
            activeSetChanged = true;
          }
          continue;
        }

        const q = flowById.get(l.id) ?? 0;
        const maxNoFlowHead = govBelowInlet.has(l.id) ? hu : hu + shutoffPsi;
        if (q < -1e-3 || (q <= 1e-4 && maxNoFlowHead < hv - 0.05)) {
          checkClosed.add(l.id);
          govLimited.delete(l.id);
          govBelowInlet.delete(l.id);
          flowById.set(l.id, 0);
          activeSetChanged = true;
          continue;
        }

        if (l.mode === "governor" && l.targetDischargePsi !== undefined) {
          const toNode = graph.nodes[nodeIndex.get(l.to)!];
          const hSet = l.targetDischargePsi + kElev * toNode.elevationM;
          const requiredBoost = hSet - hu;
          const maxBoost = evalPumpCurve(l.curve, Math.max(0, q)).headPsi;
          if (govBelowInlet.has(l.id)) {
            if (requiredBoost > 0.05) {
              govBelowInlet.delete(l.id);
              activeSetChanged = true;
            }
          } else if (govLimited.has(l.id)) {
            if (hv > hSet + 0.05) {
              govLimited.delete(l.id);
              activeSetChanged = true;
            }
          } else if (requiredBoost < -0.05) {
            govBelowInlet.add(l.id);
            activeSetChanged = true;
          } else if (requiredBoost > maxBoost + 0.05) {
            govLimited.add(l.id);
            activeSetChanged = true;
          }
        }
      } else if (l.kind === "prv") {
        const hu = headById.get(l.from);
        const hv = headById.get(l.to);
        if (hu === undefined || hv === undefined) continue;
        const fromNode = graph.nodes[nodeIndex.get(l.from)!];
        const toNode = graph.nodes[nodeIndex.get(l.to)!];
        const pFrom = hu - kElev * fromNode.elevationM;
        const pTo = hv - kElev * toNode.elevationM;
        const q = flowById.get(l.id) ?? 0;

        if (checkClosed.has(l.id)) {
          if (hu > hv + 0.05) {
            checkClosed.delete(l.id);
            prvRegulating.delete(l.id);
            flowById.set(l.id, 10);
            activeSetChanged = true;
          }
          continue;
        }
        if (q < -1e-3 || hu < hv - 0.05) {
          checkClosed.add(l.id);
          prvRegulating.delete(l.id);
          flowById.set(l.id, 0);
          activeSetChanged = true;
          continue;
        }
        if (prvRegulating.has(l.id)) {
          if (pFrom < l.setPressurePsi - 0.05) {
            prvRegulating.delete(l.id);
            activeSetChanged = true;
          }
        } else {
          if (pTo > l.setPressurePsi + 0.05) {
            prvRegulating.add(l.id);
            activeSetChanged = true;
          }
        }
      } else if (l.kind === "appliance" && l.loss.kind === "step") {
        const q = Math.abs(flowById.get(l.id) ?? 0);
        const shouldBeActive = q > l.loss.aboveGpm;
        if (shouldBeActive && !stepActive.has(l.id)) {
          stepActive.add(l.id);
          activeSetChanged = true;
        } else if (!shouldBeActive && stepActive.has(l.id)) {
          stepActive.delete(l.id);
          activeSetChanged = true;
        }
      }
    }

    if (!activeSetChanged) break;
    if (outer === MAX_OUTER_PASSES - 1) {
      converged = false;
      issues.push("step-or-active-set-oscillation");
    }
  }

  // Build final structured result maps
  const nodeResults = new Map<string, GraphNodeResult>();
  let totalOutflowGpm = 0;

  for (const n of graph.nodes) {
    if (!reachable.has(n.id)) {
      nodeResults.set(n.id, {
        id: n.id,
        elevationM: n.elevationM,
        isolated: true,
        headPsi: null,
        pressurePsi: null,
        nozzleFlowGpm: 0,
      });
      continue;
    }
    const h = headById.get(n.id)!;
    const p = h - kElev * n.elevationM;
    const qNoz = n.kind === "junction" && n.nozzle ? evalNozzle(n.nozzle, p).flowGpm : 0;
    totalOutflowGpm += qNoz;
    if (n.kind === "junction" && !n.allowNegativePressure && p < -0.05) {
      issues.push(`negative-pressure:${n.id}`);
    }
    nodeResults.set(n.id, {
      id: n.id,
      elevationM: n.elevationM,
      isolated: false,
      headPsi: h,
      pressurePsi: p,
      nozzleFlowGpm: qNoz,
    });
  }

  const linkResults = new Map<string, GraphLinkResult>();
  for (const l of graph.links) {
    const open = isLinkPhysicallyOpen(l);
    const closedByCheck = checkClosed.has(l.id);
    const iso = !open || closedByCheck || !reachable.has(l.from) || !reachable.has(l.to);
    if (iso) {
      linkResults.set(l.id, {
        id: l.id,
        kind: l.kind,
        from: l.from,
        to: l.to,
        isolated: !open || !reachable.has(l.from) || !reachable.has(l.to),
        flowGpm: 0,
        headLossPsi: 0,
        ...(l.kind === "pump"
          ? { pumpStatus: !open ? "stopped" : closedByCheck ? "check-closed" : "stopped" }
          : {}),
        ...(l.kind === "prv"
          ? { prvStatus: !open ? "stopped" : closedByCheck ? "check-closed" : "stopped" }
          : {}),
      });
      continue;
    }
    const q = flowById.get(l.id) ?? 0;
    const hu = headById.get(l.from)!;
    const hv = headById.get(l.to)!;
    let pumpStatus: GraphLinkResult["pumpStatus"];
    let prvStatus: GraphLinkResult["prvStatus"];
    if (l.kind === "pump") {
      if (l.mode === "governor" && govBelowInlet.has(l.id)) {
        pumpStatus = "below-inlet";
        issues.push(`pump-below-inlet:${l.id}`);
      } else {
        const ev = evalPumpCurve(l.curve, Math.max(0, q));
        if (ev.outside) {
          pumpStatus = "outside-curve";
          issues.push(`pump-outside-curve:${l.id}`);
        } else if (l.mode === "governor") {
          pumpStatus = govLimited.has(l.id) ? "limited" : "holding";
        } else {
          pumpStatus = "curve";
        }
      }
    } else if (l.kind === "prv") {
      prvStatus = prvRegulating.has(l.id) ? "regulating" : "open";
    }
    linkResults.set(l.id, {
      id: l.id,
      kind: l.kind,
      from: l.from,
      to: l.to,
      isolated: false,
      flowGpm: q,
      headLossPsi: hu - hv,
      ...(pumpStatus ? { pumpStatus } : {}),
      ...(prvStatus ? { prvStatus } : {}),
    });
  }

  return {
    converged,
    iterations: totalIters,
    maxHeadResidualPsi: maxHeadRes,
    maxFlowResidualGpm: maxFlowRes,
    totalOutflowGpm,
    nodes: nodeResults,
    links: linkResults,
    issues,
  };
}

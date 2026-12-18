import {
  type GraphLink,
  type GraphNode,
  type GraphNozzle,
  type HydraulicGraph,
} from "./gga.ts";
import { compile, type Network, type NetworkSegment } from "./network.ts";
import { scaledPumpCurve } from "./pump.ts";
import type { MethodId } from "./references.ts";
import type { Scenario } from "./scenario.ts";

/**
 * Compiles a compiled tree `Network` (or `Scenario`) into a general
 * `HydraulicGraph` for `solveGraphGga` (MODEL.md §2, ARCHITECTURE.md Step 7).
 * Preserves stable element ids so every solved node and link maps directly
 * back to the document.
 */

export type CompiledTreeGraph = {
  graph: HydraulicGraph;
  manifoldNodeId: string;
  nozzleNodes: Map<string, string>;
  sectionLinks: Map<string, string>;
};

export function compileNetworkToGraph(network: Network): CompiledTreeGraph {
  const nodes: GraphNode[] = [];
  const links: GraphLink[] = [];
  const nozzleNodes = new Map<string, string>();
  const sectionLinks = new Map<string, string>();

  let seq = 0;
  const uid = (prefix: string) => `${prefix}#${++seq}`;

  const manifoldNodeId = "manifold";
  const pump = network.source.pump;

  if (pump && !network.source.hydrant && !network.source.pool) {
    nodes.push({ id: "suction", kind: "reservoir", elevationM: 0, pressurePsi: 0 });
    nodes.push({ id: manifoldNodeId, kind: "junction", elevationM: 0 });
    const isRpm = pump.mode === "rpm";
    const stopped = isRpm ? pump.speedRpm <= 0 : network.source.pressurePsi <= 0;
    links.push({
      id: "source-pump",
      kind: "pump",
      from: "suction",
      to: manifoldNodeId,
      mode: isRpm ? "curve" : "governor",
      curve: scaledPumpCurve(isRpm ? pump : { ...pump, speedRpm: pump.curve.maxRpm }),
      ...(isRpm ? {} : { targetDischargePsi: network.source.pressurePsi }),
      ...(stopped ? { closed: true } : {}),
    });
  } else {
    nodes.push({
      id: manifoldNodeId,
      kind: "reservoir",
      elevationM: 0,
      pressurePsi: network.source.pressurePsi,
    });
  }

  function addJunction(id: string, elevationM: number, nozzle?: GraphNozzle) {
    nodes.push({ id, kind: "junction", elevationM, ...(nozzle ? { nozzle } : {}) });
    return id;
  }

  function walk(seg: NetworkSegment, parentId: string, parentElevM: number) {
    let curId = parentId;
    let curElev = parentElevM;

    if (seg.shut || seg.missingAt !== null) {
      // Closed gate or missing adapter: emit a closed valve link so downstream is explicitly isolated.
      const deadId = uid("isolated");
      addJunction(deadId, seg.end);
      links.push({
        id: uid("shut"),
        kind: "valve",
        from: curId,
        to: deadId,
        opening: 0,
        boreIn: seg.valveBoreIn,
        closed: true,
      });
      if (seg.children.length === 0) nozzleNodes.set(seg.nozzleId, deadId);
      for (const child of seg.children) walk(child, deadId, seg.end);
      return;
    }

    if (seg.valveOpening < 1) {
      const postValveId = uid("post-valve");
      addJunction(postValveId, curElev);
      links.push({
        id: uid("valve"),
        kind: "valve",
        from: curId,
        to: postValveId,
        opening: seg.valveOpening,
        boreIn: seg.valveBoreIn,
      });
      curId = postValveId;
    }

    // Emit each hose section link
    for (let i = 0; i < seg.sections.length; i++) {
      const s = seg.sections[i];
      const secId = seg.sectionIds[i] ?? uid("hose");
      const nextId = uid("j");
      addJunction(nextId, s.endElevationM);
      links.push({
        id: secId,
        kind: "hose",
        from: curId,
        to: nextId,
        frictionCoefficient: s.frictionCoefficient,
        lengthM: s.lengthM,
      });
      sectionLinks.set(secId, secId);
      curId = nextId;
      curElev = s.endElevationM;
    }

    // Emit lumped segment fixed/step appliance loss (matches network.ts)
    if (seg.fixed > 0) {
      const postAppId = uid("post-app");
      addJunction(postAppId, curElev);
      links.push({
        id: uid("app-fixed"),
        kind: "appliance",
        from: curId,
        to: postAppId,
        loss: { kind: "fixed", lossPsi: seg.fixed },
      });
      curId = postAppId;
    }
    if (seg.step > 0 && network.method.fittingStep) {
      const postStepId = uid("post-step");
      addJunction(postStepId, curElev);
      links.push({
        id: uid("app-step"),
        kind: "appliance",
        from: curId,
        to: postStepId,
        loss: { kind: "step", aboveGpm: network.method.fittingStep.aboveGpm, lossPsi: seg.step },
      });
      curId = postStepId;
    }

    if (seg.children.length > 0) {
      for (const child of seg.children) {
        walk(child, curId, curElev);
      }
      return;
    }

    // Leaf nozzle attached to the terminal junction
    const graphNozzle: GraphNozzle =
      seg.nozzle.kind === "automatic"
        ? {
            kind: "automatic",
            minFlowGpm: seg.nozzle.minFlowGpm ?? 0,
            maxFlowGpm: seg.nozzle.maxFlowGpm ?? seg.nozzle.ratedFlowGpm,
            ratedPressurePsi: seg.nozzle.ratedPressurePsi,
            open: seg.nozzle.open,
          }
        : {
            kind: "fixed-orifice",
            ratedFlowGpm: seg.nozzle.ratedFlowGpm,
            ratedPressurePsi: seg.nozzle.ratedPressurePsi,
            open: seg.nozzle.open,
          };

    // If the leaf has zero hoses/fittings directly off the reservoir (empty open outlet),
    // add a tiny-resistance port junction so the nozzle sits on a junction node.
    const existing = nodes.find((n) => n.id === curId);
    if (existing && existing.kind === "junction" && !existing.nozzle) {
      existing.nozzle = graphNozzle;
      nozzleNodes.set(seg.nozzleId, curId);
    } else {
      const portId = uid("port");
      addJunction(portId, curElev, graphNozzle);
      links.push({
        id: uid("port-link"),
        kind: "appliance",
        from: curId,
        to: portId,
        loss: { kind: "k", kPsiPerGpm2: 1e-10 },
      });
      nozzleNodes.set(seg.nozzleId, portId);
    }
  }

  walk(network.root, manifoldNodeId, 0);

  return {
    graph: { methodId: network.methodId, nodes, links },
    manifoldNodeId,
    nozzleNodes,
    sectionLinks,
  };
}

export function compileScenarioToGraph(
  scenario: Scenario,
  methodId: MethodId = scenario.methodId,
): CompiledTreeGraph {
  return compileNetworkToGraph(compile(scenario, methodId));
}

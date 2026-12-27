<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { METHOD_LABELS } from "$lib/methods.ts";
  import { balanceMessage, deliveredFlow, pumpLimitMessage } from "$lib/readings.ts";
  import type { PowerSplit } from "$hydraulics/power.ts";
  import type { MethodId } from "$hydraulics/references.ts";
  import type { BalanceIssue } from "$hydraulics/balance.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { LineData, Scenario } from "$hydraulics/scenario.ts";
  import type { ScenarioTreeResult, TreeSegmentResult } from "$hydraulics/solve.ts";
  import { flattenSegments, isEmptyOutlet, segmentAt } from "../../../model/commands/branch.ts";
  import { pathKey } from "../../../model/document.ts";
  import type { LineView } from "../../../model/line.ts";
  import { calculationSteps, pressureParts } from "../../../model/selectors/calculation.ts";
  import Icon from "../drawer/Icon.svelte";
  import Concepts from "./Concepts.svelte";
  import Fold from "./Fold.svelte";
  import LinesTable, { type LineRow } from "./LinesTable.svelte";
  import MethodTable, { type MethodRow } from "./MethodTable.svelte";
  import Power from "./Power.svelte";
  import Sources from "./Sources.svelte";
  import SplitBar, { type Part } from "./SplitBar.svelte";
  import Steps from "./Steps.svelte";

  // What the drawing and the list don't say (UX.md §6): where the pump's
  // pressure goes, every line at once, and one fold with the calculation.
  let { tree, line, view, result, network, split, lines, compareId, reference, referenceNetwork, referenceSplit }: {
    tree: Scenario;
    /** The drawn line and its result; `network` is the whole lay's, null with one line. */
    line: LineData;
    view: LineView;
    result: SeriesResult;
    network: ScenarioTreeResult | null;
    split: PowerSplit;
    lines: { key: string; path: string[]; name: string; color: string; result: SeriesResult; openEnd: boolean; shut: boolean; edited: boolean }[];
    /** "Comparar con": the other method and its solve, or null. */
    compareId: MethodId | null;
    reference: SeriesResult | null;
    referenceNetwork: ScenarioTreeResult | null;
    referenceSplit: PowerSplit | null;
  } = $props();

  const pump = $derived((network?.root.result ?? result).pump);
  const pumpPsi = $derived((network?.root.result ?? result).nodes[0]?.pressurePsi ?? null);
  const openEnd = $derived(line.nozzle.design === "open-end");
  const psi = (v: number) => `${u.p(v, 0)} ${u.pressure}`;
  const seen = (parts: Part[]) => parts.filter((p) => /[1-9]/.test(p.text));

  // ── The bar ───────────────────────────────────────────────────────────────
  const parts = $derived(network ? null : pressureParts(result));
  const share = (hp: number, s = split) => (s.wholeHp > 0 ? `${((Math.max(0, hp) / s.wholeHp) * 100).toFixed(0)} %` : "0 %");
  /** In the 350 gpm rule's gap the parts don't quite add up to the pump (MODEL.md §2). */
  const about = $derived(Math.abs(split.residualHp) > 0.01 ? "≈ " : "");
  /** An open outlet with no hose: the engine counts it as a stream, but it reaches no nozzle. */
  const spilledHp = (s: PowerSplit) => s.streams.reduce((sum, x) => sum + (lines.some((l) => l.key === pathKey(x.path)) ? 0 : x.hp), 0);
  const bar = $derived.by((): { title: string; parts: Part[]; note?: string } | null => {
    if (!network) {
      if (!parts) return null;
      return {
        title: `A dónde van los ${psi(parts.pumpPsi)} de la bomba`,
        parts: seen([
          { name: openEnd ? "Punta" : "Pitón", text: psi(parts.nozzlePsi), size: parts.nozzlePsi, tone: "water" },
          { name: "Fricción", text: psi(parts.frictionPsi), size: parts.frictionPsi, tone: "hose" },
          { name: "Altura", text: psi(parts.heightPsi), size: parts.heightPsi, tone: "height" },
          { name: "Accesorios", text: psi(parts.fittingsPsi), size: parts.fittingsPsi, tone: "fittings" },
        ]),
        note: /[1-9]/.test(u.p(parts.creditPsi, 0)) ? `La bajada suma ${psi(parts.creditPsi)} a los de la bomba.` : "",
      };
    }
    if (split.wholeHp <= 0) return null;
    return {
      title: "A dónde va el trabajo de la bomba",
      parts: seen([
        { name: lines.length && lines.every((l) => l.openEnd) ? "Puntas" : "Chorros", text: about + share(split.streamsHp - spilledHp(split)), size: split.streamsHp - spilledHp(split), tone: "water" },
        { name: "Al suelo", text: about + share(spilledHp(split)), size: spilledHp(split), tone: "spill" },
        { name: "Fricción", text: about + share(split.frictionHp), size: split.frictionHp, tone: "hose" },
        { name: "Altura", text: about + share(split.heightHp), size: split.heightHp, tone: "height" },
        { name: "Accesorios", text: about + share(split.fittingsHp), size: split.fittingsHp, tone: "fittings" },
      ]),
      note: share(split.creditHp) === "0 %" ? "" : `La bajada devuelve el equivalente a ${share(split.creditHp)}.`,
    };
  });
  const why = $derived(
    pump?.pressurePsi === null ? pumpLimitMessage(pump, u)
      : !(network ? lines.length : line.sections.length) ? "Conecta una manguera para ver a dónde va la presión."
        : network ? "Sin caudal la bomba no hace trabajo: solo sostiene la presión."
          : result.state === "no-pressure" ? "La bomba no llega hasta el punto más alto: no sale agua."
            : "Sin lectura en el pitón no se sabe a dónde va la presión.",
  );
  /** Something to calculate: hoses, and a pump that found its pressure. */
  const solved = $derived(pump?.pressurePsi !== null && line.sections.length > 0);

  // ── Every line ────────────────────────────────────────────────────────────
  function nodeAt(root: TreeSegmentResult, path: readonly string[]) {
    let node: TreeSegmentResult | undefined = root;
    for (const id of path) node = node?.branches.find((b) => b.id === id);
    return node;
  }
  function spills(node: TreeSegmentResult, path: string[]): LineRow[] {
    const segment = segmentAt(tree, path);
    const own: LineRow[] = path.length && segment && isEmptyOutlet(segment) && node.flowGpm > 0
      ? [{ key: pathKey(path), name: ("name" in segment && segment.name) || "Salida sin manguera", color: "", spill: true, shut: false, flowGpm: node.flowGpm, inletPsi: node.inletPressurePsi, nozzlePsi: null, share: share(split.streams.find((s) => pathKey(s.path) === pathKey(path))?.hp ?? 0) }]
      : [];
    return [...own, ...node.branches.flatMap((b) => spills(b, [...path, b.id!]))];
  }
  const rows = $derived.by((): LineRow[] => {
    if (!network) return [];
    return [
      ...lines.map((l) => ({
        key: l.key, name: l.name, color: l.color, shut: l.shut, flowGpm: deliveredFlow(l.result), inletPsi: nodeAt(network.root, l.path)?.inletPressurePsi ?? null, nozzlePsi: l.result.nozzlePressurePsi,
        share: about + share(split.streams.find((s) => pathKey(s.path) === l.key)?.hp ?? 0),
      })),
      ...spills(network.root, []),
    ];
  });

  // ── The other method ──────────────────────────────────────────────────────
  const names: Record<MethodId, string> = { physical: "Modelo base", "cgbvp-2019": "Manual 2019" };
  const edited = $derived(lines.find((l) => l.edited));
  const flow = (r: SeriesResult | null | undefined) => (r ? u.q(deliveredFlow(r)) : "—");
  const methodRows = $derived.by((): MethodRow[] => {
    if (!reference) return [];
    const of = network && edited ? `, ${edited.name}` : "";
    const noData = (r: SeriesResult) => r.terms.some((t) => t.lawId === "appliance.fixed" && t.inputs.lossPsi === null);
    const p = (name: string, a: SeriesResult, b: SeriesResult, get: (r: SeriesResult) => number | null): MethodRow => ({ name, here: u.p(get(a)), there: u.p(get(b)), unit: u.pressure });
    return [
      ...(network && referenceNetwork
        ? [
            { name: "Caudal total", here: flow(network.root.result), there: flow(referenceNetwork.root.result), unit: u.flow },
            ...lines.filter((l) => !l.shut).map((l) => ({ name: l.name, here: flow(l.result), there: u.q(nodeAt(referenceNetwork.root, l.path)?.flowGpm), unit: u.flow })),
            ...(referenceSplit ? [{ name: "Llega a los chorros", here: share(split.streamsHp - spilledHp(split)).slice(0, -2), there: share(referenceSplit.streamsHp - spilledHp(referenceSplit), referenceSplit).slice(0, -2), unit: "%" }] : []),
          ]
        : [{ name: "Caudal", here: flow(result), there: flow(reference), unit: u.flow }]),
      p((openEnd ? "Punta" : "Pitón") + of, result, reference, (r) => r.nozzlePressurePsi),
      ...(noData(result) || noData(reference) ? [] : [p("Accesorios" + of, result, reference, (r) => r.fittingLossPsi)]),
      ...(!network && !openEnd ? [p("Bomba ideal", result, reference, (r) => r.requiredPumpPressurePsi)] : []),
    ];
  });

  /** On which line it is, when it isn't the shared part. */
  const where = (issue: BalanceIssue & { segmentId?: string | null }) => {
    const name = issue.segmentId && flattenSegments(tree).find((e) => e.path.at(-1) === issue.segmentId)?.segment.name;
    return name ? `${name}: ` : "";
  };
  const steps = $derived(calculationSteps(line, result));
</script>

{#snippet warnings(issues: readonly BalanceIssue[], who = "")}
  {#each issues as issue, i (i)}<p class="st-warn"><Icon name="warn" size={20} /><span>{who}{where(issue)}{balanceMessage(issue, u)}</span></p>{/each}
{/snippet}

<section class="results-body st" aria-label="Resultados">
  {#if bar}<SplitBar {...bar} />{:else}<p class="none">{why}</p>{/if}
  {#if network && rows.length && pump?.pressurePsi !== null}
    <LinesTable lines={rows} totalGpm={deliveredFlow(network.root.result)} {pumpPsi} approx={network.balanced ? "" : "≈ "} />
    {#if network.issues.length}<div class="issues">{@render warnings(network.issues)}</div>{/if}
  {/if}
  {#if solved}
    <Fold main title="Cómo se calcula">
      <div class="calc">
        <div>
          {#if network && edited}<p class="which">El camino de {edited.name}, de la bomba al pitón.</p>{/if}
          <Steps {steps} scenario={line} junctions={view.junctions} />
        </div>
        <div>
          {#if compareId && methodRows.length}
            <MethodTable rows={methodRows} here={names[tree.methodId]} there={names[compareId]} />
            {@render warnings(referenceNetwork?.issues ?? reference?.issues ?? [], `${names[compareId]}: `)}
          {:else if compareId}<p class="which">{METHOD_LABELS[compareId]}: con esas reglas la bomba no encuentra una presión.</p>{/if}
          <div class="more">
            <Fold title="Qué significa cada número"><Concepts scenario={line} {result} power={network ? null : split} /></Fold>
            {#if network && split.wholeHp > 0 && pumpPsi !== null}<Fold title="El trabajo en hp y kW"><Power {split} spilledHp={spilledHp(split)} flowGpm={network.totalFlowGpm} {pumpPsi} /></Fold>{/if}
            <Fold title="Fuentes de cada fórmula"><Sources methodId={tree.methodId} /></Fold>
          </div>
        </div>
      </div>
    </Fold>
  {/if}
</section>

<style>
  .results-body { --pad: 20px; container-type: inline-size; font-variant-numeric: tabular-nums; }
  .none { margin: 0; padding: 14px var(--pad); font-weight: 500; }
  .issues { padding: 0 var(--pad) 8px; }
  .st-warn { margin: 6px 0; }
  .which { margin: 8px 0 4px; font-size: 16px; }
  .calc { display: grid; gap: 14px 44px; padding-bottom: 8px; }
  .more { margin-top: 10px; }
  @container (min-width: 780px) { .calc { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); } }
  @media (max-width: 1023.98px) { .results-body { --pad: 14px; } }
</style>

import { pathResult, readingsById, type ScenarioTreeResult } from '../hydraulics/solve.ts';
import type { SeriesResult } from '../hydraulics/series.ts';
import { compareNfaFireFlow, calculateNfaFireFlow } from '../extinguishment/fire-flow.ts';
import { terminals, type AppDocument } from '../model/document.ts';

/** Aggregate terminal delivery only; upstream shared-feed terms are never summed. */
export function exerciseReadings(
  doc: AppDocument,
  single: SeriesResult,
  network: ScenarioTreeResult | null,
  readings: ReturnType<typeof readingsById>,
) {
  if (!doc.exercise) return null;
  const e = doc.exercise;
  const root = network?.root.result ?? single;
  const empty = root.pump?.status === 'empty';
  const unavailable = !empty && (root.pump?.pressurePsi === null || (network ? !network.balanced : single.issues.length > 0));
  const lines = terminals(doc.scenario).map(t => {
    const reading = network ? pathResult(network.root, t.path) : null;
    const r = reading ? (reading.ok ? reading.result : null) : single;
    const nozzle = readings.nozzles.get(t.nozzle.id!);
    const flowGpm = r === null || !nozzle ? null : empty ? 0 : unavailable || r.issues.length > 0 ? null : nozzle.flowGpm;
    return { ...t, flowGpm, status: r === null ? 'Línea no encontrada' : empty ? 'Tanque vacío' : r.state === 'isolated' ? 'Aislada' : !t.nozzle.open ? 'Pitón cerrado' : null, assigned: e.assignments.find(a => a.nozzleId === t.nozzle.id) };
  });
  const selected = lines.filter(t => t.assigned);
  const delivered = selected.length && selected.every(t => t.flowGpm !== null)
    ? selected.reduce((sum, t) => sum + t.flowGpm!, 0) : null;
  const input = { floorAreaM2: e.lengthM * e.widthM, involvedFraction: e.involvedFraction };
  return { lines, reference: calculateNfaFireFlow(input), comparison: delivered === null ? null : compareNfaFireFlow(input, delivered), unavailable: selected.filter(t => t.flowGpm === null).map(t => t.name) };
}

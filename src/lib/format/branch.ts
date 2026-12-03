import type { ScenarioSegment } from "../../model/line.ts";

/** A branch's name with what it is: "Línea 1 · 30 m de 1½″". */
export function branchLabel(segment: ScenarioSegment): string {
  const length = segment.sections.reduce((sum, s) => sum + s.lengthM, 0);
  const sizes = [...new Set(segment.sections.map((s) => s.diameterIn))].map((d) => `${d.toString().replace(".5", "½").replace(".75", "¾")}″`);
  return `${segment.name} · ${Math.round(length)} m de ${sizes.join(" + ")}`;
}

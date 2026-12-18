import type { u as unitHelper } from "$lib/display-units.svelte.ts";
import type { OperatingCliff } from "../../model/selectors/xray.ts";

export function cliffText(cliff: OperatingCliff, u: typeof unitHelper): { title: string; detail: string } {
  switch (cliff.code) {
    case "governor-ceiling":
      return cliff.severity === "active"
        ? {
            title: "Límite de giro alcanzado",
            detail: `La bomba llegó a ${cliff.maxRpm} rpm de eje y la presión cae.`,
          }
        : {
            title: `Poca reserva de bomba (+${u.p(cliff.marginPsi, 0)} ${u.pressure})`,
            detail: `Cerca del techo de ${cliff.maxRpm} rpm de eje si se abre otra línea o sube el caudal.`,
          };
    case "hydrant-zero-intake":
      return cliff.severity === "active"
        ? {
            title: "Admisión en 0 (límite de hidrante)",
            detail: "La demanda supera la presión disponible del hidrante sin vacío.",
          }
        : {
            title: `Admisión baja (${u.p(cliff.intakePsi, 0)} ${u.pressure})`,
            detail: "Cerca de 0 en admisión: otra salida puede agotar la alimentación.",
          };
    case "pool-envelope":
      return cliff.severity === "active"
        ? {
            title: "Fuera del rango de succión",
            detail: "El caudal o la altura exceden la tabla soportada de piscina cebada.",
          }
        : {
            title: `Aspiración exigente (${u.l(cliff.liftM, 1)} ${u.length})`,
            detail: "Altura de succión alta: vigila la caída de admisión.",
          };
    case "step-350":
      return cliff.severity === "active"
        ? {
            title: `Escalón de ${u.q(cliff.stepGpm, 0)} ${u.flow}`,
            detail: "Dentro de la discontinuidad de accesorios: sin raíz exacta.",
          }
        : {
            title: `Cerca del escalón de ${u.q(cliff.stepGpm, 0)} ${u.flow}`,
            detail: "El caudal está cerca del umbral de pérdida por accesorios.",
          };
    case "high-point":
      return cliff.severity === "active"
        ? {
            title: `Sin presión en acople ${cliff.target.index}`,
            detail: "La bomba no alcanza el punto más alto: la manguera no sifona.",
          }
        : {
            title: `Punto alto bajo (${u.p(cliff.pressurePsi, 1)} ${u.pressure})`,
            detail: `Acople ${cliff.target.index} cerca de 0: más fricción o altura cortará el flujo.`,
          };
    case "nozzle-under-rated":
      return {
        title: `Pitón bajo (${u.p(cliff.nozzlePsi, 0)} / ${u.p(cliff.ratedPsi, 0)} ${u.pressure})`,
        detail: "Entrega menos caudal que su ajuste nominal.",
      };
    case "automatic-under-pumped":
      return {
        title: `Automático engañando (${u.p(cliff.nozzlePsi, 0)} ${u.pressure} · solo ${u.q(cliff.flowGpm, 0)} ${u.flow})`,
        detail: `El bafle sostiene la presión, pero el caudal cayó muy por debajo de su máximo (${u.q(cliff.maxFlowGpm, 0)} ${u.flow}).`,
      };
    case "tank-low":
      return cliff.severity === "active"
        ? {
            title: "Tanque vacío",
            detail: "Sin agua en tanque; rellena o conecta un hidrante.",
          }
        : {
            title: `Tanque bajo (${Math.round(cliff.remainingGal)} gal)`,
            detail: "Queda menos del 20 % de agua en el tanque.",
          };
  }
}

export function signed(value: number | null, format: (v: number) => string, unit: string): string {
  if (value === null || !Number.isFinite(value)) return "—";
  if (Math.abs(value) < 0.05) return `0 ${unit}`;
  const sign = value > 0 ? "+" : "−";
  return `${sign}${format(Math.abs(value))} ${unit}`;
}

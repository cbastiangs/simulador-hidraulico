import { NOZZLE_SPECS } from "../hydraulics/catalog.ts";
import { WATEROUS_CX } from "../hydraulics/pump.ts";
import { parseScenario, withElementIds, type ParsedScenario, type Scenario } from "../hydraulics/scenario.ts";
import type { ScenarioTreeResult } from "../hydraulics/solve.ts";
import type { Tank } from "../hydraulics/tank.ts";
import { nozzleFromSpec } from "./commands/edit.ts";
import type { FiregroundEvent } from "./timeline.ts";

/**
 * Built-in Fault-Diagnosis Drills ("¿Qué está fallando?") and Scripted Live
 * Operations ("Operar en vivo") — Act I.4.
 *
 * Kept pure in `src/model/` with zero Svelte/DOM imports and zero document
 * schema changes (AppDocument stays at v4).
 */

export type DrillKind = "fault" | "live";
export type DrillDifficulty = "Básico" | "Intermedio" | "Avanzado";

export type DrillCheck = {
  label: string;
  ok: boolean;
};

export type DrillEvaluation = {
  solved: boolean;
  summary: string;
  checks: DrillCheck[];
};

export type DrillDefinition = {
  id: string;
  kind: DrillKind;
  difficulty: DrillDifficulty;
  title: string;
  /** Short radio call or operational briefing shown immediately on load. */
  symptom: string;
  /** Optional hint revealed only when the learner asks for it. */
  hint: string;
  /** Physical debrief revealed once the learner solves the fault/mission. */
  explanation: string;
  defaultView: "lay" | "pump-panel";
  buildScenario: () => ParsedScenario;
  /** Timed crew/supply events for "live" missions (empty for static fault drills). */
  buildEvents: (scenario: Scenario) => FiregroundEvent[];
  evaluate: (scenario: Scenario, solution: ScenarioTreeResult, liveTank?: Tank) => DrillEvaluation;
};

function specNozzle(id: string, open = true) {
  const spec = NOZZLE_SPECS.find((s) => s.id === id);
  if (!spec) throw new Error(`Unknown nozzle spec: ${id}`);
  const base = nozzleFromSpec(spec);
  if (!base.inletIn || base.design === "open-end") delete base.inletIn;
  return { ...base, open };
}

function branchOf(solution: ScenarioTreeResult, id: string) {
  return solution.root.branches.find((b) => b.id === id);
}

export const DRILLS: readonly DrillDefinition[] = [
  {
    id: "fault-auto-trap",
    kind: "fault",
    difficulty: "Básico",
    title: "Pitón automático engañando",
    symptom:
      "Radio Pitón 1: «¡El manómetro marca 100 psi y el chorro se siente rígido, pero no logramos bajar la temperatura del cuarto!»",
    hint: "El pitón es automático (60–150 gpm a 100 psi): cierra su deflector para sostener 100 psi aunque falte caudal. Sube la presión de bomba o cambia el tramo a 2½″ para pasar de 115 gpm.",
    explanation:
      "Los pitones automáticos engañan si solo se mira la presión en punta: mantienen 100 psi estrangulando el orificio mientras el caudal cae a ~62 gpm. Dar más presión en bomba (o reducir la fricción con mayor diámetro) abre el deflector y recupera el caudal de extinción.",
    defaultView: "lay",
    buildScenario: () =>
      withElementIds(
        parseScenario({
          schema: "simulador-hidraulico/scenario",
          version: 1,
          name: "Falla · Pitón automático engañando",
          methodId: "physical",
          source: { kind: "fixed-pressure", pressurePsi: 118 },
          sections: [
            { hoseSizeId: "1-1/2", diameterIn: 1.5, frictionCoefficient: 24, lengthM: 60, endElevationM: 0 },
          ],
          nozzle: specNozzle("fog-auto-100", true),
        }),
      ),
    buildEvents: () => [],
    evaluate: (_scenario, solution) => {
      const r = solution.root.result;
      const flow = r.state === "flowing" ? r.flowGpm : 0;
      const np = r.nozzlePressurePsi ?? 0;
      const checks: DrillCheck[] = [
        { label: `Caudal de ataque ≥ 115 gpm (actual: ${Math.round(flow)} gpm)`, ok: flow >= 115 },
        { label: `Presión en pitón ≥ 95 psi (actual: ${Math.round(np)} psi)`, ok: np >= 95 },
      ];
      const solved = checks.every((c) => c.ok);
      return {
        solved,
        summary: solved
          ? "Caudal recuperado: el pitón automático ahora entrega agua de extinción real."
          : "El pitón marca presión nominal, pero el caudal sigue por debajo de lo necesario.",
        checks,
      };
    },
  },
  {
    id: "fault-gated-valve",
    kind: "fault",
    difficulty: "Básico",
    title: "Compuerta cerrada a medias",
    symptom:
      "Radio Crosslay 1: «¡Tengo chorro flojo y poca reacción en mi línea de 1½″, aunque la bomba marca 175 psi!»",
    hint: "Revisa el Panel de bomba: la compuerta de Crosslay 1 quedó regulada al 20 % y está quemando más de 120 psi antes de la manguera. Ábrela y equilibra ambas descargas.",
    explanation:
      "Una compuerta parcialmente cerrada actúa como un orificio restrictor: la descarga maestra marca 175 psi, pero el manómetro de línea tras la compuerta cae drásticamente. Abrir la compuerta devuelve la presión y el caudal a Crosslay 1 sin sacrificar Piloto 1.",
    defaultView: "pump-panel",
    buildScenario: () =>
      withElementIds(
        parseScenario({
          schema: "simulador-hidraulico/scenario",
          version: 1,
          name: "Falla · Compuerta cerrada a medias",
          apparatusName: "M11-5 · bomba CX aproximada",
          methodId: "physical",
          source: {
            kind: "fixed-pressure",
            pressurePsi: 175,
            pump: { curve: structuredClone(WATEROUS_CX), mode: "pressure", speedRpm: 4000 },
            tank: { capacityGal: 500, remainingGal: 500 },
          },
          sections: [],
          nozzle: specNozzle("combination-selectable", false),
          discharges: [
            {
              id: "crosslay-1",
              name: "Crosslay 1",
              outletSizeIn: 1.5,
              open: true,
              opening: 0.2,
              sections: [
                { hoseSizeId: "1-1/2", diameterIn: 1.5, frictionCoefficient: 24, lengthM: 45, endElevationM: 0 },
              ],
              nozzle: specNozzle("combination-selectable", true),
            },
            {
              id: "piloto-1",
              name: "Piloto 1",
              outletSizeIn: 2.5,
              open: true,
              sections: [
                { hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2, lengthM: 45, endElevationM: 0 },
              ],
              nozzle: specNozzle("fog-250", true),
            },
            {
              id: "copiloto",
              name: "Copiloto",
              outletSizeIn: 2.5,
              open: false,
              sections: [],
              nozzle: specNozzle("open-end", true),
            },
          ],
        }),
      ),
    buildEvents: () => [],
    evaluate: (_scenario, solution) => {
      const c1 = branchOf(solution, "crosslay-1");
      const p1 = branchOf(solution, "piloto-1");
      const q1 = c1?.flowGpm ?? 0;
      const np1 = c1?.outletPressurePsi ?? 0;
      const q2 = p1?.flowGpm ?? 0;
      const checks: DrillCheck[] = [
        { label: `Crosslay 1 ≥ 90 gpm (actual: ${Math.round(q1)} gpm)`, ok: q1 >= 90 },
        { label: `Crosslay 1 pitón ≥ 95 psi (actual: ${Math.round(np1)} psi)`, ok: np1 >= 95 },
        { label: `Piloto 1 sostiene ≥ 220 gpm (actual: ${Math.round(q2)} gpm)`, ok: q2 >= 220 },
      ];
      const solved = checks.every((c) => c.ok);
      return {
        solved,
        summary: solved
          ? "Ambas líneas trabajan equilibradas: Crosslay 1 recuperó caudal y presión."
          : "Crosslay 1 sigue estrangulada por la compuerta.",
        checks,
      };
    },
  },
  {
    id: "fault-governor-wall",
    kind: "fault",
    difficulty: "Intermedio",
    title: "Bomba contra el tope del gobernador",
    symptom:
      "Operador: «¡Pedí 220 psi al gobernador pero la bomba no pasa de 120–130 psi, el eje está al máximo de 5000 rpm y las dos líneas se cayeron!»",
    hint: "Revisa todas las descargas en el Panel de bomba: hay una salida de 2½″ abierta sin manguera descargando al suelo y consumiendo toda la curva de la bomba. Ciérrala.",
    explanation:
      "Una salida abierta sin manguera (punta abierta de 2½″) demanda un caudal enorme que empuja la bomba Waterous CX hasta su techo de 5000 rpm, hundiendo la presión común del múltiple. Cerrar la salida libre devuelve la bomba a su zona útil y restablece el ataque.",
    defaultView: "pump-panel",
    buildScenario: () =>
      withElementIds(
        parseScenario({
          schema: "simulador-hidraulico/scenario",
          version: 1,
          name: "Falla · Bomba en tope de giro",
          apparatusName: "M11-5 · bomba CX aproximada",
          methodId: "physical",
          source: {
            kind: "fixed-pressure",
            pressurePsi: 220,
            pump: { curve: structuredClone(WATEROUS_CX), mode: "pressure", speedRpm: 4500 },
            tank: { capacityGal: 500, remainingGal: 500 },
          },
          sections: [],
          nozzle: specNozzle("combination-selectable", false),
          discharges: [
            {
              id: "ataque-1",
              name: "Crosslay 1",
              outletSizeIn: 1.5,
              open: true,
              sections: [
                { hoseSizeId: "1-1/2", diameterIn: 1.5, frictionCoefficient: 24, lengthM: 45, endElevationM: 0 },
              ],
              nozzle: specNozzle("combination-selectable", true),
            },
            {
              id: "ataque-2",
              name: "Piloto 1",
              outletSizeIn: 2.5,
              open: true,
              sections: [
                { hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2, lengthM: 60, endElevationM: 0 },
              ],
              nozzle: specNozzle("fog-250", true),
            },
            {
              id: "descarga-libre",
              name: "Copiloto",
              outletSizeIn: 2.5,
              open: true,
              sections: [],
              nozzle: specNozzle("open-end", true),
            },
          ],
        }),
      ),
    buildEvents: () => [],
    evaluate: (scenario, solution) => {
      const pump = solution.root.result.pump;
      const openSpill = scenario.discharges?.some((d) => d.sections.length === 0 && d.open && (d.opening ?? 1) > 0) ?? false;
      const a1 = branchOf(solution, "ataque-1");
      const a2 = branchOf(solution, "ataque-2");
      const np1 = a1?.outletPressurePsi ?? 0;
      const np2 = a2?.outletPressurePsi ?? 0;
      const checks: DrillCheck[] = [
        { label: "Sin descargas abiertas al suelo", ok: !openSpill },
        { label: "Bomba fuera del límite de giro (gobernador en control)", ok: pump?.status === "holding" || pump?.status === "rpm" },
        { label: `Ambas líneas ≥ 95 psi en pitón (L1: ${Math.round(np1)}, L2: ${Math.round(np2)} psi)`, ok: np1 >= 95 && np2 >= 95 },
      ];
      const solved = checks.every((c) => c.ok);
      return {
        solved,
        summary: solved
          ? "Fuga controlada: el gobernador recuperó el control y ambas líneas tienen presión nominal."
          : "La bomba sigue saturada al máximo de giro o pierde agua por una descarga libre.",
        checks,
      };
    },
  },
  {
    id: "fault-pool-envelope",
    kind: "fault",
    difficulty: "Avanzado",
    title: "Aspiración fuera de rango (piscina)",
    symptom:
      "Operador en piscina portátil: «¡La bomba está cebada a 4500 rpm con succión de 5″ a 2,8 m de tiro, pero la lectura cayó fuera del rango seguro de aspiración!»",
    hint: "En el Panel de bomba, cambia la succión rígida de 5″ a 6″, baja el giro (RPM) o reduce la altura de aspiración para volver dentro de la curva de vacío segura.",
    explanation:
      "A 2,8 m de tiro y alto caudal por una succión de 5″, la pérdida en la manguera rígida + altura estática excede el límite de vacío aprovechable (cavitación). Pasar a succión de 6″ y/o moderar la demanda restablece una admisión estable con entrega continua.",
    defaultView: "pump-panel",
    buildScenario: () =>
      withElementIds(
        parseScenario({
          schema: "simulador-hidraulico/scenario",
          version: 1,
          name: "Falla · Aspiración fuera de rango",
          apparatusName: "M11-5 · bomba CX aproximada",
          methodId: "physical",
          source: {
            kind: "fixed-pressure",
            pressurePsi: 150,
            pump: { curve: structuredClone(WATEROUS_CX), mode: "rpm", speedRpm: 4500 },
            pool: { liftM: 2.8, diameterIn: 5 },
          },
          sections: [],
          nozzle: specNozzle("fog-250", false),
          discharges: [
            {
              id: "piloto-1",
              name: "Piloto 1",
              outletSizeIn: 2.5,
              open: true,
              sections: [
                { hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2, lengthM: 30, endElevationM: 0 },
              ],
              nozzle: specNozzle("fog-250", true),
            },
            {
              id: "piloto-2",
              name: "Piloto 2",
              outletSizeIn: 2.5,
              open: true,
              sections: [
                { hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2, lengthM: 30, endElevationM: 0 },
              ],
              nozzle: specNozzle("fog-250", true),
            },
            {
              id: "copiloto",
              name: "Copiloto",
              outletSizeIn: 2.5,
              open: true,
              sections: [
                { hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2, lengthM: 30, endElevationM: 0 },
              ],
              nozzle: specNozzle("fog-250", true),
            },
            {
              id: "ldh",
              name: "LDH · copiloto",
              outletSizeIn: 4,
              open: true,
              sections: [
                { hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2, lengthM: 30, endElevationM: 0 },
              ],
              nozzle: specNozzle("fog-250", true),
            },
          ],
        }),
      ),
    buildEvents: () => [],
    evaluate: (scenario, solution) => {
      const pump = solution.root.result.pump;
      const inPool = !!scenario.source.pool;
      const valid = pump !== undefined && pump.pressurePsi !== null && !pump.poolLimit;
      const flow = valid ? solution.totalFlowGpm : 0;
      const psi = valid ? (pump.pressurePsi ?? 0) : 0;
      const checks: DrillCheck[] = [
        { label: "Mantener abastecimiento desde piscina cebada", ok: inPool },
        { label: "Operación dentro del intervalo seguro de aspiración", ok: valid },
        { label: `Entrega útil ≥ 300 gpm y ≥ 100 psi (actual: ${Math.round(flow)} gpm · ${Math.round(psi)} psi)`, ok: flow >= 300 && psi >= 100 },
      ];
      const solved = checks.every((c) => c.ok);
      return {
        solved,
        summary: solved
          ? "Aspiración estabilizada dentro de la curva segura de vacío."
          : "La aspiración sigue fuera del intervalo válido o sin entrega útil.",
        checks,
      };
    },
  },
  {
    id: "fault-high-point",
    kind: "fault",
    difficulty: "Básico",
    title: "Colapso en cuarto piso",
    symptom:
      "Radio Piso 4: «¡Subimos 12 metros con 60 m de 1½″ y apenas nos llega un chorro caído!»",
    hint: "Activa Rayos X para ver cómo la línea piezométrica cae por fricción y desnivel. Sube la presión de la bomba (o reemplaza un tramo por 2½″) para entregar ≥ 95 psi y ≥ 90 gpm arriba.",
    explanation:
      "Subir 12 m cuesta ~17 psi de altura estática más ~40+ psi de fricción en 60 m de 1½″. Con solo 105 psi en bomba, el pitón queda por debajo de 65 psi. Compensar elevación + fricción (o reducir la fricción subiendo a 2½″) devuelve la presión nominal en altura.",
    defaultView: "lay",
    buildScenario: () =>
      withElementIds(
        parseScenario({
          schema: "simulador-hidraulico/scenario",
          version: 1,
          name: "Falla · Colapso en cuarto piso",
          methodId: "physical",
          source: { kind: "fixed-pressure", pressurePsi: 105 },
          sections: [
            { hoseSizeId: "1-1/2", diameterIn: 1.5, frictionCoefficient: 24, lengthM: 30, endElevationM: 6 },
            { hoseSizeId: "1-1/2", diameterIn: 1.5, frictionCoefficient: 24, lengthM: 30, endElevationM: 12 },
          ],
          nozzle: specNozzle("combination-selectable", true),
        }),
      ),
    buildEvents: () => [],
    evaluate: (_scenario, solution) => {
      const r = solution.root.result;
      const flow = r.state === "flowing" ? r.flowGpm : 0;
      const np = r.nozzlePressurePsi ?? 0;
      const checks: DrillCheck[] = [
        { label: `Presión en pitón (piso 4) ≥ 95 psi (actual: ${Math.round(np)} psi)`, ok: np >= 95 },
        { label: `Caudal entregado ≥ 90 gpm (actual: ${Math.round(flow)} gpm)`, ok: flow >= 90 },
      ];
      const solved = checks.every((c) => c.ok);
      return {
        solved,
        summary: solved
          ? "Línea en altura compensada: el cuarto piso recibe caudal y presión nominales."
          : "El cuarto piso sigue subalimentado por elevación y fricción.",
        checks,
      };
    },
  },
  // --- Scripted "Operar en vivo" Missions ---
  {
    id: "live-second-line",
    kind: "live",
    difficulty: "Intermedio",
    title: "En vivo · Segunda línea y cambio a hidrante",
    symptom:
      "Misión en vivo (RPM fijas, tanque 500 gal): a los 6 s entra Piloto 1 (2½″) y a los 14 s Crosslay 1 cierra brevemente. Estabiliza la presión (pasa a Gobernador o ajusta RPM) y cambia a Hidrante antes de vaciar el tanque.",
    hint: "En Panel de bomba, cambia de RPM fijas a Gobernador (PSI) ~140–160 psi para absorber la apertura de Piloto 1, y cambia Abastecimiento de Tanque a Hidrante.",
    explanation:
      "Con RPM fijas, abrir una segunda línea de 2½″ desplaza el punto de operación a la derecha sobre la curva CX y cae la descarga; el gobernador compensa subiendo el giro automáticamente. Además, pasar de tanque a hidrante evita quedar en seco durante el ataque sostenido.",
    defaultView: "pump-panel",
    buildScenario: () =>
      withElementIds(
        parseScenario({
          schema: "simulador-hidraulico/scenario",
          version: 1,
          name: "En vivo · Segunda línea y cambio a hidrante",
          apparatusName: "M11-5 · bomba CX aproximada",
          methodId: "physical",
          source: {
            kind: "fixed-pressure",
            pressurePsi: 145,
            pump: { curve: structuredClone(WATEROUS_CX), mode: "rpm", speedRpm: 3400 },
            tank: { capacityGal: 500, remainingGal: 500 },
          },
          sections: [],
          nozzle: specNozzle("combination-selectable", false),
          discharges: [
            {
              id: "crosslay-1",
              name: "Crosslay 1",
              outletSizeIn: 1.5,
              open: true,
              sections: [
                { hoseSizeId: "1-1/2", diameterIn: 1.5, frictionCoefficient: 24, lengthM: 30, endElevationM: 0 },
              ],
              nozzle: specNozzle("combination-selectable", true),
            },
            {
              id: "piloto-1",
              name: "Piloto 1",
              outletSizeIn: 2.5,
              open: false,
              sections: [
                { hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2, lengthM: 45, endElevationM: 0 },
              ],
              nozzle: specNozzle("fog-250", true),
            },
          ],
        }),
      ),
    buildEvents: () => [
      {
        id: "ev-open-piloto-1",
        atSec: 6,
        title: "Cuadrilla 2 pide agua en Piloto 1",
        detail: "Se abre la descarga de 2½″ (Piloto 1) en paralelo.",
        intent: { kind: "set-gate-opening", path: ["piloto-1"], opening: 1 },
      },
      {
        id: "ev-shut-crosslay-1",
        atSec: 14,
        title: "Crosslay 1 cierra manija brevemente",
        detail: "Cuadrilla 1 detiene chorro para reposicionarse.",
        intent: { kind: "set-nozzle-open", line: ["crosslay-1"], open: false },
      },
      {
        id: "ev-reopen-crosslay-1",
        atSec: 20,
        title: "Crosslay 1 reabre sobre el foco",
        detail: "Cuadrilla 1 vuelve a abrir al 100 %.",
        intent: { kind: "set-nozzle-open", line: ["crosslay-1"], open: true },
      },
    ],
    evaluate: (scenario, solution, liveTank) => {
      const c1 = branchOf(solution, "crosslay-1");
      const p1 = branchOf(solution, "piloto-1");
      const onHydrant = !!scenario.source.hydrant;
      const tankOk = onHydrant || (liveTank ? liveTank.remainingGal > 0 : true);
      const q1 = c1?.flowGpm ?? 0;
      const q2 = p1?.flowGpm ?? 0;
      const checks: DrillCheck[] = [
        { label: "Cambio completado a Hidrante", ok: onHydrant },
        { label: "Tanque sin vaciarse", ok: tankOk },
        { label: `Ambas descargas con caudal operativo (C1: ${Math.round(q1)}, P1: ${Math.round(q2)} gpm)`, ok: q1 >= 85 && q2 >= 210 },
      ];
      const solved = checks.every((c) => c.ok);
      return {
        solved,
        summary: solved
          ? "Misión cumplida: abastecimiento asegurado en hidrante y ambas líneas equilibradas."
          : "Atiende los eventos en vivo: estabiliza la presión y cambia de Tanque a Hidrante.",
        checks,
      };
    },
  },
  {
    id: "live-hydrant-drop",
    kind: "live",
    difficulty: "Avanzado",
    title: "En vivo · Caída de hidrante (2.º camión)",
    symptom:
      "Misión en vivo (Hidrante 1 línea): a los 8 s otro camión se conecta a la matriz y el caudal de prueba cae de 900 a 550 gpm. Evita que la admisión colapse cambiando a 2 líneas de alimentación o regulando descargas.",
    hint: "Observa el manómetro compuesto de admisión: al caer el hidrante, cambia «Conexión al camión» a «2 líneas → 2 entradas» y/o regula la presión para mantener admisión positiva (≥ 10 psi).",
    explanation:
      "Una sola línea de alimentación de 2½″ genera alta pérdida de carga al subir la demanda; cuando un segundo camión baja el residual de la matriz, la admisión cae hacia cero. Doblar la alimentación reduce a un cuarto la fricción de entrada y protege el residual.",
    defaultView: "pump-panel",
    buildScenario: () =>
      withElementIds(
        parseScenario({
          schema: "simulador-hidraulico/scenario",
          version: 1,
          name: "En vivo · Caída de hidrante",
          apparatusName: "M11-5 · bomba CX aproximada",
          methodId: "physical",
          source: {
            kind: "fixed-pressure",
            pressurePsi: 155,
            pump: { curve: structuredClone(WATEROUS_CX), mode: "pressure", speedRpm: 4000 },
            hydrant: { layout: "single", outlet: "2.5", testFlowGpm: 900, intakeRefPsi: 5, siameseRefPsi: 5 },
          },
          sections: [],
          nozzle: specNozzle("fog-250", false),
          discharges: [
            {
              id: "piloto-1",
              name: "Piloto 1",
              outletSizeIn: 2.5,
              open: true,
              sections: [
                { hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2, lengthM: 45, endElevationM: 0 },
              ],
              nozzle: specNozzle("fog-250", true),
            },
            {
              id: "piloto-2",
              name: "Piloto 2",
              outletSizeIn: 2.5,
              open: true,
              sections: [
                { hoseSizeId: "2-1/2", diameterIn: 2.5, frictionCoefficient: 2, lengthM: 45, endElevationM: 0 },
              ],
              nozzle: specNozzle("fog-250", true),
            },
          ],
        }),
      ),
    buildEvents: () => [
      {
        id: "ev-second-engine-hydrant",
        atSec: 8,
        title: "2.º camión conecta a la misma matriz",
        detail: "El caudal de prueba del hidrante cae de 900 a 550 gpm.",
        intent: { kind: "set-hydrant", changes: { testFlowGpm: 550 } },
      },
    ],
    evaluate: (scenario, solution) => {
      const pump = solution.root.result.pump;
      const intake = pump?.intakePsi ?? null;
      const dual = scenario.source.hydrant?.layout === "separate";
      const dropped = (scenario.source.hydrant?.testFlowGpm ?? 900) <= 600;
      const flow = pump?.pressurePsi !== null ? solution.totalFlowGpm : 0;
      const checks: DrillCheck[] = [
        { label: "Doble alimentación conectada (2 líneas → 2 entradas)", ok: dual },
        { label: `Admisión residual positiva ≥ 10 psi (actual: ${intake === null ? "—" : `${intake.toFixed(1)} psi`})`, ok: intake !== null && intake >= 10 },
        { label: `Entrega activa ≥ 350 gpm (actual: ${Math.round(flow)} gpm)`, ok: flow >= 350 },
      ];
      const solved = dropped && checks.every((c) => c.ok);
      return {
        solved,
        summary: !dropped
          ? "Esperando la caída del hidrante (t = 8 s) o dispara el evento para practicar."
          : solved
            ? "Admisión protegida con doble línea y caudal operativo sostenido."
            : "La admisión está comprometida o sigue en una sola línea de alimentación.",
        checks,
      };
    },
  },
];

export function drillById(id: string | null): DrillDefinition | null {
  return id ? (DRILLS.find((d) => d.id === id) ?? null) : null;
}

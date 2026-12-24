import { NOZZLE_SPECS } from "../hydraulics/catalog.ts";
import { WATEROUS_CX } from "../hydraulics/pump.ts";
import { parseScenario, withElementIds, type ParsedScenario, type Scenario } from "../hydraulics/scenario.ts";
import type { ScenarioTreeResult } from "../hydraulics/solve.ts";
import type { Tank } from "../hydraulics/tank.ts";
import { nozzleFromSpec } from "./commands/edit.ts";
import type { FiregroundEvent } from "./timeline.ts";

/**
 * `Simulacros`: a lay with something wrong and what counts as fixed. A fault
 * stands still; a mission has events on a clock. A title says what the crew
 * sees, never the cause. `tests/drills-timeline.test.mjs` starts each one,
 * follows its hint and checks every figure these texts give.
 */

export type DrillKind = "fault" | "live";
export type DrillDifficulty = "Básico" | "Intermedio" | "Avanzado";

export type DrillCheck = { label: string; ok: boolean };
export type DrillEvaluation = { solved: boolean; checks: DrillCheck[] };

export type DrillDefinition = {
  id: string;
  kind: DrillKind;
  difficulty: DrillDifficulty;
  title: string;
  /** What the radio says as it opens. */
  symptom: string;
  /** Only when it is asked for. */
  hint: string;
  /** Once it is solved. */
  explanation: string;
  defaultView: "lay" | "pump-panel";
  buildScenario: () => ParsedScenario;
  /** A mission's events; empty for a fault. */
  buildEvents: () => FiregroundEvent[];
  evaluate: (scenario: Scenario, solution: ScenarioTreeResult, tank?: Tank) => DrillEvaluation;
};

// ── Building the lays ───────────────────────────────────────────────────────

const HOSES = { "1-1/2": { diameterIn: 1.5, frictionCoefficient: 24 }, "2-1/2": { diameterIn: 2.5, frictionCoefficient: 2 } } as const;

const hose = (hoseSizeId: keyof typeof HOSES, lengthM: number, endElevationM = 0) => ({ hoseSizeId, ...HOSES[hoseSizeId], lengthM, endElevationM });

function nozzle(id: string, open = true) {
  const spec = NOZZLE_SPECS.find((s) => s.id === id);
  if (!spec) throw new Error(`Unknown nozzle spec: ${id}`);
  const { inletIn, ...rest } = nozzleFromSpec(spec);
  return { ...rest, ...(inletIn && rest.design !== "open-end" ? { inletIn } : {}), open };
}

const outlet = (id: string, name: string, outletSizeIn: number, sections: ReturnType<typeof hose>[], nozzleId: string, open = true, opening?: number) =>
  ({ id, name, outletSizeIn, open, ...(opening === undefined ? {} : { opening }), sections, nozzle: nozzle(nozzleId) });

function lay(name: string, rest: Record<string, unknown>): ParsedScenario {
  return withElementIds(parseScenario({ schema: "simulador-hidraulico/scenario", version: 1, name, methodId: "physical", ...rest }));
}

/** One line from an ideal pump: only the line matters. */
const oneLine = (name: string, pressurePsi: number, sections: ReturnType<typeof hose>[], nozzleId: string) =>
  lay(name, { source: { kind: "fixed-pressure", pressurePsi }, sections, nozzle: nozzle(nozzleId) });

/** A truck with its CX pump and its outlets. */
const truck = (name: string, pressurePsi: number, pump: { mode: "pressure" | "rpm"; speedRpm: number }, water: Record<string, unknown>, discharges: ReturnType<typeof outlet>[]) =>
  lay(name, {
    apparatusName: "M11-5 · bomba CX aproximada",
    source: { kind: "fixed-pressure", pressurePsi, pump: { curve: structuredClone(WATEROUS_CX), ...pump }, ...water },
    sections: [],
    nozzle: nozzle("combination-selectable", false),
    discharges,
  });

const FULL_TANK = { tank: { capacityGal: 500, remainingGal: 500 } };

// ── Judging them ────────────────────────────────────────────────────────────

const judge = (...checks: DrillCheck[]): DrillEvaluation => ({ solved: checks.every((c) => c.ok), checks });
const atLeast = (what: string, value: number, min: number, unit: string): DrillCheck => ({ label: `${what}: ${Math.round(value)} de ${min} ${unit}`, ok: value >= min });

/** The only line of a lay. */
function single({ root: { result } }: ScenarioTreeResult) {
  return { flow: result.state === "flowing" ? result.flowGpm : 0, psi: result.nozzlePressurePsi ?? 0 };
}
function branch(solution: ScenarioTreeResult, id: string) {
  const found = solution.root.branches.find((b) => b.id === id);
  return { flow: found?.flowGpm ?? 0, psi: found?.outletPressurePsi ?? 0 };
}

export const DRILLS: readonly DrillDefinition[] = [
  {
    id: "fault-auto-trap",
    kind: "fault",
    difficulty: "Básico",
    title: "Chorro firme que no enfría",
    symptom: "Pitón 1: «El manómetro del pitón marca 100 psi y el chorro sale firme, pero el cuarto no baja de temperatura.»",
    hint: "Mira cuántos galones salen, no solo la presión. Sube la bomba a unos 165 psi, o cambia la manguera a 2½″.",
    explanation: "El pitón es automático: se cierra solo para sostener 100 psi aunque le llegue poca agua. Con 118 psi en la bomba daba 62 gpm. Con más presión, o con menos fricción en la manguera, se abre y deja pasar los galones que apagan.",
    defaultView: "lay",
    buildScenario: () => oneLine("Chorro firme que no enfría", 118, [hose("1-1/2", 60)], "fog-auto-100"),
    buildEvents: () => [],
    evaluate: (_, solution) => {
      const { flow, psi } = single(solution);
      return judge(atLeast("Caudal", flow, 115, "gpm"), atLeast("Pitón", psi, 95, "psi"));
    },
  },
  {
    id: "fault-gated-valve",
    kind: "fault",
    difficulty: "Básico",
    title: "Una línea floja y la otra bien",
    symptom: "Crosslay 1: «Me llega un chorro flojo. El operador dice que la bomba marca 175 psi y a Piloto 1 le va bien.»",
    hint: "Lee la presión de cada salida, no solo la de la bomba, y revisa la válvula de Crosslay 1.",
    explanation: "La válvula de Crosslay 1 estaba al 20 %: se quedaba con unos 157 de los 175 psi y al pitón le llegaban 13. La presión de la bomba no dice nada de lo que pasa después de cada válvula. Abrirla no le quita agua a Piloto 1.",
    defaultView: "pump-panel",
    buildScenario: () => truck("Una línea floja y la otra bien", 175, { mode: "pressure", speedRpm: 4000 }, FULL_TANK, [
      outlet("crosslay-1", "Crosslay 1", 1.5, [hose("1-1/2", 45)], "combination-selectable", true, 0.2),
      outlet("piloto-1", "Piloto 1", 2.5, [hose("2-1/2", 45)], "fog-250"),
      outlet("copiloto", "Copiloto", 2.5, [], "open-end", false),
    ]),
    buildEvents: () => [],
    evaluate: (_, solution) => {
      const crosslay = branch(solution, "crosslay-1");
      return judge(
        atLeast("Crosslay 1", crosslay.flow, 90, "gpm"),
        atLeast("Pitón de Crosslay 1", crosslay.psi, 95, "psi"),
        atLeast("Piloto 1", branch(solution, "piloto-1").flow, 220, "gpm"),
      );
    },
  },
  {
    id: "fault-governor-wall",
    kind: "fault",
    difficulty: "Intermedio",
    title: "La bomba no llega a lo que le pido",
    symptom: "Operador: «Pedí 220 psi al gobernador y la bomba no los da. Las dos líneas se cayeron a la vez.»",
    hint: "Cuando se caen todas las líneas, el agua se va por otro lado. Revisa las salidas una por una y cierra la que no tiene manguera.",
    explanation: "Copiloto estaba abierta y sin manguera. A solo 100 psi bota 1679 de los 1985 gpm que da la bomba, y a 220 psi pediría más de lo que la bomba puede dar. Cerrada, las dos líneas usan 455 gpm y el gobernador sostiene sus 220 psi.",
    defaultView: "pump-panel",
    buildScenario: () => truck("La bomba no llega a lo que le pido", 220, { mode: "pressure", speedRpm: 4500 }, FULL_TANK, [
      outlet("ataque-1", "Crosslay 1", 1.5, [hose("1-1/2", 45)], "combination-selectable"),
      outlet("ataque-2", "Piloto 1", 2.5, [hose("2-1/2", 60)], "fog-250"),
      outlet("descarga-libre", "Copiloto", 2.5, [], "open-end"),
    ]),
    buildEvents: () => [],
    evaluate: (scenario, solution) => {
      const status = solution.root.result.pump?.status;
      return judge(
        { label: "Ninguna salida bota agua al suelo", ok: !scenario.discharges?.some((d) => !d.sections.length && d.open && (d.opening ?? 1) > 0) },
        { label: "La bomba sostiene lo que le pides", ok: status === "holding" || status === "rpm" },
        atLeast("Pitón de Crosslay 1", branch(solution, "ataque-1").psi, 95, "psi"),
        atLeast("Pitón de Piloto 1", branch(solution, "ataque-2").psi, 95, "psi"),
      );
    },
  },
  {
    id: "fault-pool-envelope",
    kind: "fault",
    difficulty: "Avanzado",
    title: "Aspirando de piscina, sin lectura",
    symptom: "Operador en la piscina: «Con tres líneas iba bien. Abrimos la cuarta a 4500 rpm y el panel se quedó sin lectura.»",
    hint: "Cuatro líneas piden más agua de la que la bomba puede aspirar. Cierra una y baja las revoluciones a unas 3600.",
    explanation: "Aspirando, la tabla de la bomba termina en 1000 gpm, y cuatro líneas a 4500 rpm piden más. Con tres líneas a 3600 rpm pide 887 gpm y da 157 psi. Una succión de 6″ o menos altura de aspiración gastan menos vacío, pero no suben ese tope.",
    defaultView: "pump-panel",
    buildScenario: () => truck("Aspirando de piscina, sin lectura", 150, { mode: "rpm", speedRpm: 4500 }, { pool: { liftM: 2.8, diameterIn: 5 } }, [
      outlet("piloto-1", "Piloto 1", 2.5, [hose("2-1/2", 30)], "fog-250"),
      outlet("piloto-2", "Piloto 2", 2.5, [hose("2-1/2", 30)], "fog-250"),
      outlet("copiloto", "Copiloto", 2.5, [hose("2-1/2", 30)], "fog-250"),
      outlet("ldh", "LDH · copiloto", 4, [hose("2-1/2", 30)], "fog-250"),
    ]),
    buildEvents: () => [],
    evaluate: (scenario, solution) => {
      const pump = solution.root.result.pump;
      const works = !!pump && pump.pressurePsi !== null && !pump.poolLimit;
      return judge(
        { label: "Sigue aspirando de la piscina", ok: !!scenario.source.pool },
        { label: "La bomba tiene lectura", ok: works },
        atLeast("Entrega", works ? solution.totalFlowGpm : 0, 300, "gpm"),
        atLeast("Bomba", works ? pump.pressurePsi! : 0, 100, "psi"),
      );
    },
  },
  {
    id: "fault-high-point",
    kind: "fault",
    difficulty: "Básico",
    title: "Quinto piso sin presión",
    symptom: "Piso 5: «Subimos 12 metros con 60 m de 1½″ y apenas nos llega un chorro caído.»",
    hint: "Suma lo que gasta la altura y lo que gasta la manguera. Sube la bomba a unos 160 psi, o cambia los dos tramos a 2½″ y súbela a 120.",
    explanation: "Subir 12 m cuesta 17 psi, haya o no haya agua corriendo, y los 60 m de 1½″ se llevaban otros 26. De los 105 psi de la bomba llegaban 62. La altura no se puede evitar: se paga con presión, o se ahorra en fricción con una manguera más ancha.",
    defaultView: "lay",
    buildScenario: () => oneLine("Quinto piso sin presión", 105, [hose("1-1/2", 30, 6), hose("1-1/2", 30, 12)], "combination-selectable"),
    buildEvents: () => [],
    evaluate: (_, solution) => {
      const { flow, psi } = single(solution);
      return judge(atLeast("Pitón", psi, 95, "psi"), atLeast("Caudal", flow, 90, "gpm"));
    },
  },
  {
    id: "live-second-line",
    kind: "live",
    difficulty: "Intermedio",
    title: "Entra la segunda línea",
    symptom: "Trabajas con el tanque de 500 gal y la bomba a RPM fijas. A los 6 segundos otra cuadrilla abre su línea de 2½″, y a los 40 Crosslay 1 cierra su pitón para moverse.",
    hint: "En «Agua», pasa de Tanque a Hidrante antes de quedarte sin agua. En «Bomba», pasa de RPM fijas a Gobernador, con unos 145 psi.",
    explanation: "Una línea sola gastaba 109 gpm; con las dos son casi 400, y el tanque pasa de durar más de 4 minutos a poco más de 1. Ya en el hidrante y a RPM fijas, cuando una línea cierra la otra recibe de golpe unos 24 psi más. El gobernador lo evita: baja el giro y sostiene la presión.",
    defaultView: "pump-panel",
    buildScenario: () => truck("Entra la segunda línea", 145, { mode: "rpm", speedRpm: 3400 }, FULL_TANK, [
      outlet("crosslay-1", "Crosslay 1", 1.5, [hose("1-1/2", 30)], "combination-selectable"),
      outlet("piloto-1", "Piloto 1", 2.5, [hose("2-1/2", 45)], "fog-250", false),
    ]),
    buildEvents: () => [
      { id: "ev-open-piloto-1", atSec: 6, title: "Piloto 1 pide agua", detail: "Se abre la salida de 2½″.", intent: { kind: "set-gate-opening", path: ["piloto-1"], opening: 1 } },
      { id: "ev-shut-crosslay-1", atSec: 40, title: "Crosslay 1 cierra su pitón", detail: "La cuadrilla se mueve.", intent: { kind: "set-nozzle-open", line: ["crosslay-1"], open: false } },
      { id: "ev-reopen-crosslay-1", atSec: 55, title: "Crosslay 1 vuelve a abrir", detail: "La cuadrilla ataca otra vez.", intent: { kind: "set-nozzle-open", line: ["crosslay-1"], open: true } },
    ],
    evaluate: (scenario, solution) => {
      const resting = !scenario.discharges?.find((d) => d.id === "crosslay-1")?.nozzle.open;
      return judge(
        { label: "Agua del hidrante", ok: !!scenario.source.hydrant },
        { label: "Bomba con gobernador", ok: scenario.source.pump?.mode === "pressure" },
        resting ? { label: "Crosslay 1: pitón cerrado", ok: true } : atLeast("Crosslay 1", branch(solution, "crosslay-1").flow, 85, "gpm"),
        atLeast("Piloto 1", branch(solution, "piloto-1").flow, 210, "gpm"),
      );
    },
  },
  {
    id: "live-hydrant-drop",
    kind: "live",
    difficulty: "Avanzado",
    title: "El hidrante se queda corto",
    symptom: "Alimentas dos líneas desde el hidrante con una sola manguera. A los 8 segundos otro camión se conecta a la misma red. Mantén la admisión en 10 psi o más.",
    hint: "Mira el manómetro de admisión. En «Agua», conecta dos líneas del hidrante al camión.",
    explanation: "El otro camión le quitó caudal a la red y tu admisión cayó de 13 a 2 psi: un poco más y la bomba se queda sin agua. Con dos mangueras cada una lleva la mitad del agua y pierde la cuarta parte de la presión, y la admisión sube a 36 psi.",
    defaultView: "pump-panel",
    buildScenario: () => truck("El hidrante se queda corto", 90, { mode: "pressure", speedRpm: 4000 },
      { hydrant: { layout: "single", outlet: "2.5", testFlowGpm: 1200, intakeRefPsi: 5, siameseRefPsi: 5 } }, [
        outlet("piloto-1", "Piloto 1", 2.5, [hose("2-1/2", 45)], "fog-250"),
        outlet("piloto-2", "Piloto 2", 2.5, [hose("2-1/2", 45)], "fog-250"),
      ]),
    buildEvents: () => [
      { id: "ev-second-engine-hydrant", atSec: 8, title: "Otro camión se conecta a la red", detail: "El caudal de prueba del hidrante baja de 1200 a 650 gpm.", intent: { kind: "set-hydrant", changes: { testFlowGpm: 650 } } },
    ],
    evaluate: (scenario, solution) => {
      const pump = solution.root.result.pump;
      const works = pump?.pressurePsi != null;
      return judge(
        { label: "Ya se conectó el otro camión", ok: (scenario.source.hydrant?.testFlowGpm ?? 0) <= 650 },
        atLeast("Admisión", works ? (pump.intakePsi ?? 0) : 0, 10, "psi"),
        atLeast("Entrega", works ? solution.totalFlowGpm : 0, 350, "gpm"),
      );
    },
  },
];

export function drillById(id: string | null): DrillDefinition | null {
  return id ? (DRILLS.find((d) => d.id === id) ?? null) : null;
}

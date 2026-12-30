import type { EvolutionId, Fault } from "../model/evolutions.ts";
import type { PanelReading, PrimeBlock, Refusal, Stream } from "../model/operator.ts";

// The words of the operator's panel, in the two languages it is offered in (UX.md §12).
export type Lang = "es" | "en";

type Practice = { name: string; brief: string; steps: Record<string, string> };
export type OperatorText = {
  title: string; intro: string; panel: string; other: string; others: string; seeLay: string; seePump: string; notSaved: string;
  tank: string; lights: (n: number) => string; intake: string; discharge: string;
  gear: string; gearOn: string; gearOff: string;
  tankValve: string; intakeValve: string; open: string; shut: string; part: (pct: number) => string;
  connected: string; supplies: { hydrant: string; pool: string };
  primer: string; primerHold: string; primed: string;
  fill: string; governor: string; rpmMode: string; psiMode: string; engine: string; setPoint: string; idle: string; less: string; more: string;
  outlet: (n: number, name: string) => string; outletNames: Record<string, string>;
  radio: string; line: (n: number) => string; streams: Record<Stream, string>; nozzle: (open: boolean) => string;
  numbers: string; atNozzle: string; asks: string; valveAt: string; flow: string;
  hide: string; reset: string;
  practices: string; free: string; freeBrief: string; start: string; restart: string; next: string; leave: string; step: (n: number, of: number) => string;
  done: string; time: string; clean: string; complaints: Record<Fault, string>;
  standard: string; noPump: string; install: string;
  refusals: Record<Refusal, string>; blocks: Record<PrimeBlock, string>; limits: Record<NonNullable<PanelReading["limit"]>, string>; churn: string;
  practice: Record<EvolutionId, Practice>;
};

export const OPERATOR_TEXT: Record<Lang, OperatorText> = {
  es: {
    title: "Operar la bomba", intro: "Un panel de autobomba con sus controles de siempre. Acopla, abre el agua, sube la presión y escucha a las cuadrillas.",
    panel: "Panel del operador", other: "English", others: "La misma tendida en otras pantallas", seeLay: "Tendida", seePump: "Panel de bomba", notSaved: "Tu tendida no se está guardando en este navegador.",
    tank: "Tanque", lights: (n) => (n === 0 ? "vacío" : `${n} de 4 luces`), intake: "Admisión", discharge: "Descarga",
    gear: "Bomba", gearOn: "Acoplada", gearOff: "Desacoplada",
    tankValve: "Tanque a bomba", intakeValve: "Entrada", open: "Abierta", shut: "Cerrada", part: (p) => `abierta al ${p} %`,
    connected: "Conectado a la entrada", supplies: { hydrant: "Hidrante", pool: "Piscina" },
    primer: "Cebador", primerHold: "Mantén apretado", primed: "Cebada",
    fill: "Llenar tanque", governor: "Gobernador", rpmMode: "RPM", psiMode: "Presión", engine: "Motor", setPoint: "Fijada", idle: "Ralentí", less: "Bajar", more: "Subir",
    outlet: (n, name) => `Salida ${n}, ${name}`, outletNames: {},
    radio: "Por radio", line: (n) => `Línea ${n}`,
    streams: { shut: "Pitón cerrado", dry: "Sin agua", weak: "Me llega flojo", good: "Buen chorro", hard: "Muy fuerte", spilling: "Bota agua al suelo" },
    nozzle: (open) => (open ? "Cerrar pitón" : "Abrir pitón"),
    numbers: "Ver los números", atNozzle: "En el pitón", asks: "Pide", valveAt: "Tras la válvula", flow: "Caudal",
    hide: "Ocultar los números", reset: "Dejar la bomba en reposo",
    practices: "Prácticas", free: "Libre", freeBrief: "Sin pasos ni reloj: prueba lo que quieras.", start: "Empezar", restart: "Repetir", next: "Siguiente", leave: "Dejar la práctica", step: (n, of) => `Paso ${n} de ${of}`,
    done: "Práctica completa", time: "Tiempo", clean: "Ninguna cuadrilla se quejó.",
    complaints: { dry: "Una línea se quedó sin agua", hard: "Un pitón recibió demasiada presión", weak: "Una línea perdió su chorro", churn: "La bomba giró sin mover agua" },
    standard: "Usar la autobomba estándar", noPump: "Esta tendida recibe presión fija: no tiene una bomba que operar.", install: "Ponerle una bomba",
    refusals: { "out-of-gear": "Primero acopla la bomba.", "engine-up": "Primero baja el motor a ralentí.", "intake-open": "Primero cierra la entrada." },
    blocks: { "no-draft": "El cebador es para aspirar: conecta la piscina.", "intake-shut": "Abre la entrada para cebar.", "tank-open": "Con el tanque abierto no se hace vacío.", "outlet-open": "Una salida abierta deja entrar aire: ciérrala." },
    limits: { "no-water": "La bomba no tiene agua.", speed: "El motor ya va al máximo.", idle: "El hidrante solo ya da más de lo fijado: el motor queda en ralentí.", supply: "Pides más agua de la que entra. Cierra una salida o baja la presión.", curve: "Pides más agua de la que la bomba puede dar. Cierra una salida." },
    churn: "La bomba gira sin mover agua y se calienta. Abre una salida o recircula al tanque.",
    practice: {
      "tank-line": { name: "Del tanque a la primera línea", brief: "Acabas de llegar. La cuadrilla de la línea 1 ya tendió 45 m de 1½″ con un pitón de 95 gpm a 100 psi.",
        steps: { gear: "Acopla la bomba", tank: "Abre el tanque a la bomba", "open-1": "Dale agua a la línea 1", "good-1": "Sube la presión hasta que tenga buen chorro, 5 s" } },
      "to-hydrant": { name: "Del tanque al hidrante", brief: "La línea 1 trabaja con medio tanque. Ya conectaron el hidrante: cambia de agua sin que la cuadrilla lo note.",
        steps: { intake: "Abre la entrada", "tank-shut": "Cierra el tanque a la bomba", refill: "Llena el tanque hasta ver las cuatro luces", "good-1": "Mantén el buen chorro de la línea 1, 5 s" } },
      "two-lines": { name: "Dos líneas, dos presiones", brief: "La línea 1 pide 132 psi en la bomba. La 4 es de 2½″ con chorro sólido de 50 psi y pide mucho menos.",
        steps: { "good-1": "Dale buen chorro a la línea 1", "open-4": "Abre la línea 4", "good-1-4": "Que las dos tengan buen chorro, 5 s. La válvula de la 4 no va abierta del todo" } },
      "second-line": { name: "Se abre otra línea", brief: "La línea 1 va bien con el motor a RPM fijas. A los 15 segundos la línea 3 abre su pitón de 250 gpm.",
        steps: { governor: "Pasa el gobernador a presión", "event-3": "Espera a que la línea 3 abra", "good-1": "La línea 1 conserva su buen chorro, 5 s" } },
      draft: { name: "Aspirar de una piscina", brief: "No hay hidrante y el tanque está vacío. La succión ya está en el agua, 2 m más abajo.",
        steps: { gear: "Acopla la bomba", intake: "Abre la entrada, con todo lo demás cerrado", prime: "Aprieta el cebador hasta tener agua", "good-3": "Dale buen chorro a la línea 3, 5 s" } },
    },
  },
  en: {
    title: "Pump panel simulator", intro: "A fire engine pump panel with the usual controls. Put it in gear, open the water, raise the pressure and listen to your crews.",
    panel: "Pump operator's panel", other: "Español", others: "The same hose lay on other screens (in Spanish)", seeLay: "Hose lay", seePump: "Pump numbers", notSaved: "Your hose lay is not being saved in this browser.",
    tank: "Tank", lights: (n) => (n === 0 ? "empty" : `${n} of 4 lights`), intake: "Intake", discharge: "Discharge",
    gear: "Pump", gearOn: "Engaged", gearOff: "Disengaged",
    tankValve: "Tank to pump", intakeValve: "Intake valve", open: "Open", shut: "Closed", part: (p) => `${p} % open`,
    connected: "Connected to the intake", supplies: { hydrant: "Hydrant", pool: "Pool" },
    primer: "Primer", primerHold: "Press and hold", primed: "Primed",
    fill: "Tank fill", governor: "Pressure governor", rpmMode: "RPM", psiMode: "Pressure", engine: "Engine", setPoint: "Set", idle: "Idle", less: "Lower", more: "Raise",
    outlet: (n, name) => `Discharge ${n}, ${name}`,
    outletNames: { "preconectada-1": "Crosslay 1", "preconectada-2": "Crosslay 2", "descarga-3": "Discharge 3", "descarga-4": "Discharge 4" },
    radio: "On the radio", line: (n) => `Line ${n}`,
    streams: { shut: "Nozzle closed", dry: "No water", weak: "Weak stream", good: "Good stream", hard: "Too strong", spilling: "Water on the ground" },
    nozzle: (open) => (open ? "Close nozzle" : "Open nozzle"),
    numbers: "Show the numbers", atNozzle: "At the nozzle", asks: "Needs", valveAt: "After the valve", flow: "Flow",
    hide: "Hide the numbers", reset: "Shut the pump down",
    practices: "Drills", free: "Free play", freeBrief: "No steps and no clock: try anything.", start: "Start", restart: "Again", next: "Next", leave: "Leave the drill", step: (n, of) => `Step ${n} of ${of}`,
    done: "Drill complete", time: "Time", clean: "No crew complained.",
    complaints: { dry: "A line ran out of water", hard: "A nozzle got too much pressure", weak: "A line lost its stream", churn: "The pump ran without moving water" },
    standard: "Use the standard engine", noPump: "This hose lay has a fixed pressure source: there is no pump to operate.", install: "Give it a pump",
    refusals: { "out-of-gear": "Engage the pump first.", "engine-up": "Bring the engine to idle first.", "intake-open": "Close the intake valve first." },
    blocks: { "no-draft": "The primer is for drafting: connect the pool.", "intake-shut": "Open the intake valve to prime.", "tank-open": "You cannot pull a vacuum with the tank valve open.", "outlet-open": "An open discharge lets air in: close it." },
    limits: { "no-water": "The pump has no water.", speed: "The engine is at its top speed.", idle: "The hydrant alone gives more than the set pressure: the engine stays at idle.", supply: "You are asking for more water than comes in. Close a discharge or lower the pressure.", curve: "You are asking for more water than the pump can move. Close a discharge." },
    churn: "The pump is running without moving water and will overheat. Open a discharge or recirculate to the tank.",
    practice: {
      "tank-line": { name: "Tank water to the first line", brief: "You have just arrived. Line 1 is 150 ft of 1½″ with a 95 gpm, 100 psi fog nozzle.",
        steps: { gear: "Engage the pump", tank: "Open tank to pump", "open-1": "Charge line 1", "good-1": "Raise the pressure until it has a good stream, 5 s" } },
      "to-hydrant": { name: "From the tank to the hydrant", brief: "Line 1 is working off half a tank. The hydrant is connected: change over without the crew noticing.",
        steps: { intake: "Open the intake valve", "tank-shut": "Close tank to pump", refill: "Refill the tank until all four lights are on", "good-1": "Keep line 1's good stream, 5 s" } },
      "two-lines": { name: "Two lines, two pressures", brief: "Line 1 needs 132 psi at the pump. Line 4 is a 2½″ with a 50 psi smooth bore and needs far less.",
        steps: { "good-1": "Give line 1 a good stream", "open-4": "Open line 4", "good-1-4": "Good streams on both, 5 s. Gate line 4 down" } },
      "second-line": { name: "A second line opens", brief: "Line 1 is fine with the engine at a fixed RPM. After 15 seconds line 3 opens its 250 gpm nozzle.",
        steps: { governor: "Switch the governor to pressure", "event-3": "Wait for line 3 to open", "good-1": "Line 1 keeps its good stream, 5 s" } },
      draft: { name: "Draft from a pool", brief: "No hydrant and an empty tank. The hard suction is already in the water, 6½ ft down.",
        steps: { gear: "Engage the pump", intake: "Open the intake valve, with everything else closed", prime: "Hold the primer until you have water", "good-3": "Give line 3 a good stream, 5 s" } },
    },
  },
};

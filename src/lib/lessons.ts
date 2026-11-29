/** The unit preference and formatters the wording needs, passed by the UI so this module stays pure. */
export type LessonUnits = {
  readonly pressure: string;
  readonly flow: string;
  readonly length: string;
  p(n: number | null | undefined, digits?: number): string;
  q(n: number | null | undefined, digits?: number): string;
  l(n: number | null | undefined, digits?: number): string;
};

export type Lesson = { question: string; action: string };

/** Teaching prompts are presentation; all displayed numbers come from the engine. */
export function lessons(units: LessonUnits): Record<string, Lesson> {
  return {
    "segunda-descarga": { question: "¿Qué le pasa a la primera línea al abrir otra?", action: "Toca la bomba y abre Descarga 2. Compara la presión real y el caudal de Descarga 1 antes y después. La familia CX tiene capacidad limitada." },
    "cambia-diametro": { question: "¿Cuánta presión se pierde en la manguera?", action: "Selecciona el tramo y cambia 1½″ por 2½″ sin tocar la bomba. Observa la fricción y el caudal entregado; el adaptador se añade automáticamente." },
    "sube-piso": { question: "¿Qué cambia al subir un piso?", action: `Selecciona el pitón y sube su altura ${units.l(3)} ${units.length} (un piso). Compara presión y caudal; después cierra el pitón para observar la pérdida por altura con agua detenida.` },
    "gira-selector": { question: "¿Más presión en el pitón significa más agua?", action: `Selecciona el Turbojet 1720 y baja el ajuste de ${units.q(95, 0)} a ${units.q(60, 0)} ${units.flow}. Observa que sube la presión y baja el caudal entregado: el ajuste es nominal.` },
    "waterous-cx": { question: `¿Por qué no alcanza los ${units.p(200, 0)} ${units.pressure} solicitados?`, action: "Selecciona la bomba y consulta su curva. Cambia entre Presión y RPM fijas para comparar la solicitud con la descarga real." },
  };
}

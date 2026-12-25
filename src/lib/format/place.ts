import type { u as Units } from "$lib/display-units.svelte.ts";

const minus = (text: string) => text.replace("-", "−");

/** A length without a needless decimal: "30 m", "27.7 m". The number and its unit stay on one line. */
export function lengthText(m: number, u: typeof Units, digits = 1): string {
  const shown = Number(u.to(m, "m").toFixed(digits));
  return `${minus(String(shown))}\u00A0${u.length}`;
}

/** The storey a height stands on, "Piso 3", or null between two. The street is Piso 1. */
export function floorText(m: number, floorM: number): string | null {
  const n = Math.round((m / floorM) * 1000) / 1000;
  return Number.isInteger(n) ? minus(`Piso ${n < 0 ? n : n + 1}`) : null;
}

export const heightText = (m: number, floorM: number, u: typeof Units) => floorText(m, floorM) ?? lengthText(m, u);

/** The next storey up or down from a height. */
export const stepFloor = (m: number, floorM: number, direction: 1 | -1) =>
  (direction > 0 ? Math.floor(m / floorM + 1e-6) + 1 : Math.ceil(m / floorM - 1e-6) - 1) * floorM;

/** For what is written on the street: "Piso 4", the floor below it when it stands between two, or null under the street. */
export function floorTag(m: number, floorM: number): string | null {
  const n = Math.round((m / floorM) * 1000) / 1000;
  return n < 0 ? null : Number.isInteger(n) ? `Piso ${n + 1}` : `Sobre piso ${Math.floor(n) + 1}`;
}

/** Where a held part stands: "Piso 4, a 9 m". */
export function standsAt(m: number, floorM: number, u: typeof Units): string {
  const tag = floorTag(m, floorM);
  return tag === null ? `A ${lengthText(m, u)}` : m === 0 ? tag : `${tag}, a ${lengthText(m, u)}`;
}

/** Which way a hose goes on the ground, as someone walking from the pump would say it. */
export function headingText(deg: number): string {
  const n = Math.round(deg);
  return n === 0 ? "recto" : `${Math.abs(n)}° a la ${n > 0 ? "derecha" : "izquierda"}`;
}

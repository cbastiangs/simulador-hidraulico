import { GUIDE_TOKEN } from "../../model/document.ts";

/** The unit formatters guide text needs, passed in so this stays pure. */
export type GuideUnits = {
  readonly pressure: string;
  readonly flow: string;
  readonly length: string;
  p(n: number, digits?: number): string;
  q(n: number, digits?: number): string;
  l(n: number, digits?: number): string;
};

/** Guide text with its `{p:n}` / `{q:n}` / `{l:n}` tokens in the person's units (UX.md "Guided scenarios"). */
export function guideText(text: string, units: GuideUnits): string {
  return text.replace(GUIDE_TOKEN, (_, kind: "p" | "q" | "l", value: string) => {
    const n = Number(value), digits = value.split(".")[1]?.length ?? 0;
    if (kind === "p") return `${units.p(n, digits)} ${units.pressure}`;
    if (kind === "q") return `${units.q(n, digits)} ${units.flow}`;
    return `${units.l(n, digits)} ${units.length}`;
  });
}

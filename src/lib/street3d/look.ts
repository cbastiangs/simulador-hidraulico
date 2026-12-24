import { mix, paint, type Paint } from "$lib/canvas/lima.ts";

/**
 * The street's colours in 3D, by day and by night (docs/UX.md §5). The same
 * values as the --street-* tokens in app.css: a canvas cannot read them while
 * the theme is changing. Full colour is only for hose, truck, crew and water.
 */
export type Look = Paint & {
  ink: string;
  plate: string;
  hose: string;
  water: string;
  spray: number;
  road: string;
  walk: string;
  kerb: string;
  lot: string;
  mark: string;
  pumpCrew: string;
  /** --line-1 to --line-6: a branched lay's lines, in outlet order (line-colors.ts). */
  lines: readonly string[];
  /** Light from the sky and from the sun, as shares of a face's own colour. */
  skyLight: number;
  sunLight: number;
  sunColour: string;
};

export function lookOf(night: boolean): Look {
  const p = paint(night);
  const road = night ? "#2B343F" : "#59626A";
  const walk = night ? "#4A5562" : "#C2C9CD";
  return {
    ...p,
    ink: night ? "#F3F6F9" : "#10213F",
    plate: night ? "#0F1B31" : "#FFFFFF",
    hose: night ? "#E2382B" : "#C8281D",
    water: night ? "#6CBDF5" : "#1C7BC0",
    spray: night ? 0.2 : 0.5,
    road,
    walk,
    kerb: night ? mix(walk, "#8FA0B4", 0.35) : "#E9EDEF",
    lot: night ? "#222E45" : "#D3DADD",
    mark: night ? "#93A2B2" : "#F1F4F5",
    pumpCrew: night ? "#4A6078" : "#2B3A46",
    lines: night ? ["#69DB7C", "#F783AC", "#FFD43B", "#66D9E8", "#D8A47F", "#CED4DA"] : ["#2B8A3E", "#C2255C", "#D98200", "#0C8599", "#8D5524", "#495057"],
    skyLight: night ? 0.62 : 0.5,
    sunLight: night ? 0.5 : 0.72,
    sunColour: night ? "#C9D6F0" : "#FFF6E6",
  };
}

/** Fixed in both themes: painted steel, bare metal, rubber and brass (UX.md §5, "Equipment illustrations"). */
export const GEAR = {
  dark: "#2B2F33", steel: "#8F989F", light: "#C9D0D5", brass: "#B08D57", label: "#E8EAEC", red: "#C0392B",
  yellow: "#E8C02A", orange: "#E07F2A", blue: "#2AA7C4", rubber: "#1A2025", canvas: "#D9C08F",
} as const;

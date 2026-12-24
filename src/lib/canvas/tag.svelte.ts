import { createSubscriber } from "svelte/reactivity";

/** The lettering of a street tag (StreetTag.svelte). */
const FONT = `700 17px "National Park", sans-serif`;

let pen: CanvasRenderingContext2D | null | undefined;
const known = new Map<string, number>();

/** Measured again once the street's own lettering has loaded. */
const lettering = createSubscriber((changed) => {
  const again = () => {
    known.clear();
    changed();
  };
  document.fonts.addEventListener("loadingdone", again);
  return () => document.fonts.removeEventListener("loadingdone", again);
});

/** How wide a tag is, px: its text as the typeface sets it, its margins and its line's dot. */
export function tagWidth(text: string, dot = false): number {
  lettering();
  let width = known.get(text);
  if (width === undefined) {
    pen ??= document.createElement("canvas").getContext("2d");
    if (pen) pen.font = FONT;
    width = pen ? pen.measureText(text).width : text.length * 8.9;
    if (known.size > 400) known.clear();
    known.set(text, width);
  }
  return width + 18 + (dot ? 14 : 0);
}

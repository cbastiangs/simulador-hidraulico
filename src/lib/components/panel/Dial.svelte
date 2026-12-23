<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";

  // An instrument of the pump panel (UX.md §5): cream face, black rim. The
  // intake reads vacuum in inHg to the left of zero and pressure to the right;
  // the others read 0 to 400 psi. The small one has marks without numbers.
  let { kind, psi, idealPsi = null }: { kind: "intake" | "discharge" | "outlet"; psi: number | null; idealPsi?: number | null } = $props();

  const small = $derived(kind === "outlet");
  const bar = $derived(u.pressure === "bar");
  /** Degrees for a pressure, held at the ends of the scale. −30 inHg is about −15 psi. */
  const angle = (p: number) => (kind === "intake" ? (p < 0 ? -45 + (Math.max(-15, p) / 15) * 90 : -45 + (Math.min(150, p) / 150) * 180) : -135 + (Math.min(400, Math.max(0, p)) / 400) * 270);
  const at = (deg: number, r: number) => `${(r * Math.sin((deg * Math.PI) / 180)).toFixed(1)} ${(-r * Math.cos((deg * Math.PI) / 180)).toFixed(1)}`;
  const tick = (deg: number, from: number) => `M${at(deg, from)}L${at(deg, 44)}`;

  type Mark = { deg: number; text: string };
  const majors = $derived.by((): Mark[] => {
    const marks = kind === "intake" ? (bar ? [0, 2, 4, 6, 8, 10] : [0, 50, 100, 150]) : bar ? [0, 5, 10, 15, 20, 25] : [0, 100, 200, 300, 400];
    const list = marks.map((v) => ({ deg: angle(u.from(v, "psi")), text: String(v) }));
    return kind === "intake" ? [{ deg: -135, text: "30" }, ...list] : list;
  });
  const minors = $derived.by((): number[] => {
    if (small) return [];
    const each = kind === "intake" ? (bar ? 1 : 10) : bar ? 1 : 25;
    const top = kind === "intake" ? 150 : 400;
    const list: number[] = [];
    for (let v = each; u.from(v, "psi") < top; v += each) list.push(angle(u.from(v, "psi")));
    return kind === "intake" ? [-105, -75, ...list] : list;
  });
</script>

<svg viewBox="-52 -52 104 104" aria-hidden="true">
  <circle class="rim" r="50" /><circle class="face" r="45" />
  {#if kind === "intake"}<path class="vacuum" d={`M${at(-135, 41)}A41 41 0 0 1 ${at(-45, 41)}`} />{/if}
  {#each minors as deg (deg)}<path class="minor" d={tick(deg, 40)} />{/each}
  {#each majors as m (m.text + m.deg)}
    <path class="major" class:small d={tick(m.deg, small ? 35 : 37)} />
    {#if !small}<text x={at(m.deg, 28.5).split(" ")[0]} y={Number(at(m.deg, 28.5).split(" ")[1]) + 3.3}>{m.text}</text>{/if}
  {/each}
  {#if kind === "intake"}<text class="unit" x="-18" y="7">inHg</text><text class="unit" x="18" y="7">{u.pressure}</text>
  {:else if !small}<text class="unit" y="25">{u.pressure}</text>{/if}
  {#if idealPsi !== null}<path class="ideal" d="M0 -37L-4 -47H4Z" transform={`rotate(${angle(idealPsi)})`} />{/if}
  {#if psi !== null || small}
    <path class="needle" style:transform={`rotate(${angle(psi ?? 0)}deg)`} d={small ? "M-3.4 8L-1.8 -38H1.8L3.4 8Z" : "M-1.9 9L-0.7 -38H0.7L1.9 9Z"} />
    <circle class="hub" r={small ? 6 : 4.5} />
  {:else}<text class="none" y="4">—</text>{/if}
</svg>

<style>
  svg { display: block; width: 100%; height: 100%; }
  .rim, .hub, .needle { fill: var(--gauge-black); }
  .face { fill: var(--gauge-face); }
  .vacuum { fill: none; stroke: #10213f; stroke-width: 5; opacity: 0.25; }
  .minor { stroke: var(--gauge-black); stroke-width: 1; }
  .major { stroke: var(--gauge-black); stroke-width: 2.2; }
  .major.small { stroke-width: 4; }
  text { fill: var(--gauge-black); font-family: var(--font-street); font-size: 9.5px; font-weight: 600; text-anchor: middle; }
  .unit { font-size: 7px; }
  .none { font-size: 16px; }
  .ideal { fill: #fff; stroke: var(--gauge-black); stroke-width: 1; }
  .needle { transform-origin: 0 0; transition: transform 220ms ease-out; }
  @media (prefers-reduced-motion: reduce) { .needle { transition: none; } }
</style>

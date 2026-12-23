<script lang="ts">
  import { TRUCK_OUTLET_X, outletHeightM } from "./street-equipment.ts";

  // The pumper from the side, in metres, y up negative, x = 0 at its rear
  // bumper (UX.md §5): the hose leaves its rear outlets to the right.
  let { ports, selected = false, night = false }: { ports: readonly unknown[]; selected?: boolean; night?: boolean } = $props();
  const glowId = `beacon-${Math.random().toString(36).slice(2, 7)}`;
  const shutters = [
    { x: -6.05, w: 1.3, h: 1.5 },
    { x: -4.55, w: 1.6, h: 0.76 },
    { x: -1.9, w: 1.15, h: 1.5 },
  ];
  const rungs = Array.from({ length: 12 }, (_, i) => `M${(-5.9 + i * 0.48).toFixed(2)} -3v.22`).join("");
</script>

<g class="truck">
  {#if night}
    {#each [{ x: -8.2, colour: "#FF4A3A" }, { x: -7.3, colour: "#59A8FF" }] as b, i (b.x)}
      <radialGradient id={`${glowId}-${i}`}><stop offset="0" stop-color={b.colour} stop-opacity=".6" /><stop offset="1" stop-color={b.colour} stop-opacity="0" /></radialGradient>
      <circle cx={b.x} cy="-3" r="3.4" fill={`url(#${glowId}-${i})`} />
    {/each}
  {/if}
  <ellipse cx="-4.8" cy=".05" rx="5.1" ry=".14" fill="#000" opacity=".25" />
  <g class="outlets">
    {#each ports as _, i (i)}<path d={`M-.14 ${-outletHeightM(i, ports.length)}H${TRUCK_OUTLET_X}`} />{/each}
  </g>
  <path d="M-9.55 -.48h9.4v-.4h-9.4z" fill="#20272D" />
  <path class="paint" d="M-9.62 -.78V-1.62L-9.24 -2.66Q-9.17 -2.86 -8.96 -2.86H-6.52Q-6.36 -2.86 -6.36 -2.7V-.78ZM-6.28 -.78V-2.62H-.12V-.78Z" />
  <path class="seam" d="M-6.32 -.78V-2.62M-8 -2.7V-.82M-6.6 -2.7V-.82" />
  <path d="M-9.74 -.5h.55v-.42h-.55z" fill="#AEB8C0" /><path d="M-9.58 -1.3h.2v.24h-.2z" fill="#FFF3C4" />
  <path d="M-9.22 -1.74-8.94 -2.52Q-8.9 -2.62-8.8 -2.62H-8.1V-1.74ZM-7.9 -1.74V-2.62H-6.72V-1.74Z" fill="#22323C" />
  <path d="M-8.96 -1.84-8.72 -2.5H-8.46L-8.7 -1.84ZM-7.7 -1.84-7.46 -2.5H-7.16L-7.4 -1.84Z" fill="#56707F" />
  <path d="M-9.6 -1.34H-.12" stroke="#fff" stroke-width=".22" /><path d="M-9.6 -1.17H-.12" stroke="#F2B51D" stroke-width=".07" />
  {#each shutters as s (s.x)}
    <rect x={s.x} y="-2.4" width={s.w} height={s.h} rx=".06" fill="#AEB8C0" />
    <path d={Array.from({ length: Math.floor(s.h / 0.2) - 1 }, (_, i) => `M${s.x + 0.05} ${(-2.4 + 0.2 * (i + 1)).toFixed(2)}h${(s.w - 0.1).toFixed(2)}`).join("")} stroke="#87939C" stroke-width=".04" />
  {/each}
  <path d="M-.52 -2.55h.4v1.7h-.4z" fill="#1A2025" /><path d="M-.52 -2.1l.4 -.35M-.52 -1.65l.4 -.35M-.52 -1.2l.4 -.35" stroke="#F2C21D" stroke-width=".14" />
  {#each [-7.7, -2.95] as x (x)}
    <path d={`M${x - 0.76} -.78A.76 .76 0 0 1 ${x + 0.76} -.78Z`} fill="#10161C" />
    <circle cx={x} cy="-.54" r=".54" fill="#1A2025" /><circle cx={x} cy="-.54" r=".3" fill="#C9D0D5" /><circle cx={x} cy="-.54" r=".12" fill="#6A757D" />
  {/each}
  <path d={`M-6.1 -2.78H-.4M-6.1 -3H-.4${rungs}`} stroke="#D0AE78" stroke-width=".07" />
  <rect x="-8.62" y="-3.1" width="1.6" height=".24" rx=".07" fill="#20272D" /><rect x="-8.56" y="-3.1" width=".62" height=".19" rx=".06" fill="#F1432F" /><rect x="-7.7" y="-3.1" width=".62" height=".19" rx=".06" fill="#4A97E6" />
  {#if selected}<path class="chosen" d="M-9.9 .22H.1" />{/if}
</g>

<style>
  .truck { pointer-events: none; }
  .paint { fill: var(--hose); }
  .seam { fill: none; stroke: var(--street-hose-dark); stroke-width: 0.06; }
  .outlets { fill: none; stroke: #8d98a0; stroke-width: 0.24; }
  .chosen { stroke: var(--ink); stroke-width: 0.22; }
</style>

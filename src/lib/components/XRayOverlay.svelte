<script lang="ts">
  import { drawnStream, polyline } from "$lib/canvas/stream.ts";
  import { HANDS } from "$lib/canvas/street-equipment.ts";
  import { u } from "$lib/display-units.svelte.ts";
  import { PX_PER_M } from "$lib/geometry/world.ts";
  import { wholeReach } from "$lib/readings.ts";
  import type { HglProfile, PinnedSnapshot } from "../../model/selectors/xray.ts";

  // SVG X-Ray layer (UX.md "X-Ray Physics"): draws the Hydraulic Grade Line
  // (static pump head, amber friction-loss wedge, live HGL polyline, vertical
  // pressure stems) and/or Ghost A's pinned HGL and stream arc. Pure view layer.
  let {
    showHgl = false,
    profile,
    nodes,
    xAt,
    groundY,
    k,
    vScale = 1,
    pinnedA = null,
    pin,
  }: {
    showHgl?: boolean;
    profile: HglProfile;
    nodes: readonly { x: number; y: number; elevationM: number }[];
    xAt: (distanceM: number) => number;
    groundY: number;
    k: number;
    vScale?: number;
    pinnedA?: PinnedSnapshot | null;
    /** The visible canvas's left edge, centre and top edge in world px, where the pinned band note lives. */
    pin?: { left: number; center: number; top: number } | null;
  } = $props();

  const topCouplingY = $derived(nodes.length ? Math.min(...nodes.map((n) => n.y)) : groundY);
  const ghostMaxHead = $derived(
    pinnedA ? Math.max(0, ...pinnedA.hgl.map((n) => n.headM ?? 0)) : 0,
  );
  const maxHeadM = $derived(Math.max(profile.maxHeadM, ghostMaxHead, 1));
  // Place max head cleanly above the highest coupling while staying inside the SVG sky.
  const targetTopY = $derived(Math.max(26 * k, topCouplingY - 96 * k));
  const headScale = $derived(Math.max(0.5, (groundY - targetTopY) / maxHeadM));
  const yHead = (headM: number) => groundY - headM * headScale;

  const livePts = $derived.by(() => {
    if (!showHgl || profile.pumpHeadM === null || nodes.length !== profile.nodes.length) return [];
    const pts: { x: number; yNode: number; yHgl: number; psi: number; lossPsi: number; low: boolean }[] = [];
    for (let i = 0; i < profile.nodes.length; i++) {
      const h = profile.nodes[i];
      const n = nodes[i];
      if (h.headM === null || h.pressurePsi === null) continue;
      pts.push({
        x: n.x,
        yNode: n.y,
        yHgl: yHead(h.headM),
        psi: h.pressurePsi,
        lossPsi: h.lossFromPumpPsi ?? 0,
        low: i > 0 && h.pressurePsi < 8,
      });
    }
    return pts;
  });

  const staticY = $derived(profile.pumpHeadM !== null ? yHead(profile.pumpHeadM) : null);
  const livePolyline = $derived(livePts.map((p) => `${p.x.toFixed(1)},${p.yHgl.toFixed(1)}`).join(" "));
  const wedgePolygon = $derived.by(() => {
    if (staticY === null || livePts.length < 2 || !profile.flowing) return "";
    const first = livePts[0];
    const last = livePts[livePts.length - 1];
    const topEdge = `${first.x.toFixed(1)},${staticY.toFixed(1)} ${last.x.toFixed(1)},${staticY.toFixed(1)}`;
    const bottomEdge = [...livePts].reverse().map((p) => `${p.x.toFixed(1)},${p.yHgl.toFixed(1)}`).join(" ");
    return `${topEdge} ${bottomEdge}`;
  });

  const ghostHglPolyline = $derived.by(() => {
    if (!showHgl || !pinnedA) return "";
    const pts = pinnedA.hgl
      .filter((n) => n.headM !== null)
      .map((n) => `${xAt(n.distanceM).toFixed(1)},${yHead(n.headM!).toFixed(1)}`);
    return pts.length >= 2 ? pts.join(" ") : "";
  });

  const ghostStream = $derived.by(() => {
    if (!pinnedA || pinnedA.levelSpanM <= 0.2) return null;
    // The same arc and fall as the live stream, from about where the nozzle is held.
    const x0 = xAt(pinnedA.nozzleDistanceM + HANDS.x);
    const y0 = groundY - pinnedA.nozzleElevationM * PX_PER_M * vScale - HANDS.y * PX_PER_M;
    const { points } = drawnStream(pinnedA.levelSpanM, pinnedA.aimDeg, pinnedA.nozzleElevationM + HANDS.y / vScale);
    return {
      d: polyline(points.map((p) => ({ x: x0 + p.x * PX_PER_M, y: y0 + p.y * PX_PER_M * vScale }))),
      x1: x0 + (pinnedA.reachM ?? 0) * PX_PER_M,
      y0,
      label: pinnedA.reachM === null ? null : `Guardado, ${wholeReach(pinnedA.reachM, u)} ${u.length}`,
    };
  });

  /** Unique id for this overlay's friction hatch (several overlays can share a page). */
  const hatchId = `friction-hatch-${Math.random().toString(36).slice(2, 7)}`;
</script>

<g class="xray-overlay" aria-hidden="true">
  {#if ghostStream}
    <path class="ghost-stream" d={ghostStream.d} stroke-width={3 * k} stroke-dasharray={`${7 * k} ${5 * k}`} />
    {#if ghostStream.label}
      <line class="ghost-tick" x1={ghostStream.x1} y1={ghostStream.y0 - 7 * k} x2={ghostStream.x1} y2={ghostStream.y0 + 7 * k} stroke-width={1.8 * k} />
      <text class="ghost-label" x={ghostStream.x1 + 4 * k} y={ghostStream.y0 + 22 * k} font-size={14 * k}>{ghostStream.label}</text>
    {/if}
  {/if}

  {#if showHgl && livePts.length >= 2 && staticY !== null}
    <defs>
      <pattern id={hatchId} width={6 * k} height={6 * k} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line class="hatch-line" x1="0" y1="0" x2="0" y2={6 * k} stroke-width={1 * k} />
      </pattern>
    </defs>
    <!-- Shaded amber friction-loss wedge between static pump head and live HGL,
         a flat fill plus a subtle hatch so it reads as a loss band, not sky. -->
    {#if wedgePolygon}
      <polygon class="friction-wedge" points={wedgePolygon} />
      <polygon class="friction-wedge-hatch" points={wedgePolygon} fill={`url(#${hatchId})`} />
    {/if}

    <!-- Static pump-head horizontal reference line -->
    <line
      class="static-hgl"
      x1={livePts[0].x}
      y1={staticY}
      x2={livePts[livePts.length - 1].x}
      y2={staticY}
      stroke-width={1.5 * k}
      stroke-dasharray={`${6 * k} ${4 * k}`}
    />
    <!-- Compact single-line HGL legend pill pinned cleanly inside the visible sky -->
    {#if pin}
      {@const base = `Bomba · ${u.p(profile.pumpPsi, 0)} ${u.pressure}`}
      {@const lastPt = livePts[livePts.length - 1]}
      {@const loss = profile.flowing && lastPt.lossPsi >= 0.5 ? `−${u.p(lastPt.lossPsi, 1)} ${u.pressure}` : ""}
      {@const totalText = loss ? `${base} · ${loss}` : base}
      {@const w = (totalText.length * 6.0 + 30) * k}
      <g class="hgl-note" transform={`translate(${pin.center} ${pin.top + 11 * k})`}>
        <rect x={-w / 2} y={-11 * k} width={w} height={22 * k} rx={6 * k} />
        <line class="note-swatch" x1={-w / 2 + 8 * k} y1={0} x2={-w / 2 + 21 * k} y2={0} stroke-width={1.6 * k} stroke-dasharray={`${3.5 * k} ${2.5 * k}`} />
        <text class="static-label" x={-w / 2 + 26 * k} y={3.5 * k} font-size={10.5 * k}>
          {base}{#if loss}<tspan class="sep">{"\u00a0·\u00a0"}</tspan><tspan class="loss-tspan">{loss}</tspan>{/if}
        </text>
      </g>
    {/if}

    <!-- Ghost A HGL reference line -->
    {#if ghostHglPolyline}
      <polyline
        class="ghost-hgl"
        points={ghostHglPolyline}
        stroke-width={2.2 * k}
        stroke-dasharray={`${6 * k} ${4 * k}`}
      />
    {/if}

    <!-- Vertical pressure stems from couplings up to HGL nodes: solid and thin, elevation vs. friction -->
    {#each livePts as pt, i (i)}
      <line
        class="stem"
        class:low={pt.low}
        x1={pt.x}
        y1={pt.yNode}
        x2={pt.x}
        y2={pt.yHgl}
        stroke-width={1.25 * k}
      />
    {/each}

    <!-- Live Hydraulic Grade Line -->
    <polyline class="live-hgl" points={livePolyline} stroke-width={2.8 * k} />

    {#each livePts as pt, i (i)}
      <circle class="hgl-node" class:low={pt.low} cx={pt.x} cy={pt.yHgl} r={4 * k} stroke-width={1.5 * k} />
    {/each}
  {/if}
</g>

<style>
  .xray-overlay { pointer-events: none; }
  .friction-wedge { fill: var(--friction); fill-opacity: 0.13; }
  .friction-wedge-hatch { opacity: 0.5; }
  .hatch-line { stroke: color-mix(in srgb, var(--friction) 60%, transparent); }
  .static-hgl { stroke: var(--muted); opacity: 0.75; }
  .static-label {
    font-family: var(--font-street);
    font-weight: 700;
    fill: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .hgl-note rect { fill: color-mix(in srgb, var(--surface) 92%, transparent); stroke: var(--line-strong); stroke-width: 1; vector-effect: non-scaling-stroke; }
  .hgl-note .static-label { paint-order: normal; stroke: none; fill: var(--ink); }
  .hgl-note .sep { fill: var(--muted); }
  .hgl-note .loss-tspan { fill: var(--friction); }
  .live-hgl { fill: none; stroke: var(--water); stroke-linecap: round; stroke-linejoin: round; }
  .stem { stroke: var(--water); opacity: 0.4; }
  .stem.low { stroke: var(--warn); opacity: 0.85; }
  .hgl-node { fill: var(--water); stroke: var(--surface); }
  .hgl-node.low { fill: var(--warn); }
  .note-swatch { stroke: var(--muted); opacity: 0.75; }
  .ghost-hgl { fill: none; stroke: var(--elevation); opacity: 0.8; stroke-linecap: round; stroke-linejoin: round; }
  .ghost-stream { fill: none; stroke: var(--elevation); opacity: 0.65; stroke-linecap: round; }
  .ghost-tick { stroke: var(--elevation); opacity: 0.85; }
  .ghost-label {
    font-family: var(--font-street);
    font-weight: 700;
    text-anchor: end;
    fill: var(--elevation);
    paint-order: stroke;
    stroke: var(--surface);
    stroke-width: calc(3px * var(--k, 1));
    stroke-linejoin: round;
  }
</style>

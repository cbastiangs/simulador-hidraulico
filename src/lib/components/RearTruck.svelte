<script lang="ts">
  import { rearBodyHeight, rearOutletY, rearTruckHeight } from "$lib/geometry/rear-truck";

  // Technical side-elevation fire apparatus (UX.md §5 & "2D profile visual overhaul"):
  // cab forward on the left, continuous steel chassis & wheel wells, hose bed on top,
  // brushed-aluminum roll-up shutters, and a flush dark-bezel discharge manifold panel
  // matching Panel de bomba at the exact rearOutletY contract.
  let { ports = [{ name: "Salida", open: true, active: true }], selected = false }: {
    ports?: { name: string; open: boolean; active?: boolean }[];
    selected?: boolean;
  } = $props();

  const bodyShift = $derived(rearTruckHeight(ports.length) - rearBodyHeight);
  const lastOutlet = $derived(rearOutletY(ports.length - 1));
  const panelTop = 6;
  const panelHeight = $derived(Math.max(30, lastOutlet + 4));
</script>

<g class="rear-truck" class:selected>
  <title>Autobomba en perfil técnico. Descargas numeradas en el panel trasero.</title>

  <g transform={`translate(-3 ${bodyShift})`}>
    <g stroke-linejoin="round" stroke-linecap="round">
      <!-- Ground contact shadow under chassis & tires -->
      <ellipse class="ground-shadow" cx="15" cy="70.5" rx="40" ry="2.2" />

      <!-- Continuous dark-steel chassis frame from front bumper to rear tailboard -->
      <rect class="chassis" x="-21" y="54.5" width="73" height="6.5" rx="1.6" />
      <!-- Chrome front bumper -->
      <rect class="bumper" x="-24.5" y="52.5" width="6" height="8" rx="1.6" />
      <!-- Diamond-plate rear tailboard step -->
      <rect class="step" x="48" y="55" width="9" height="5.8" rx="1.3" />
      <path class="step-ticks" d="M49.8 59l2.4-2.2m1.8 2.2l2.2-2.2" />

      <!-- Roof lightbar above cab -->
      <rect class="lightbar-base" x="-14.5" y="13.5" width="13" height="2.4" rx="0.8" />
      <rect class="light-red" x="-13.7" y="11.4" width="4.4" height="2.6" rx="1" />
      <rect class="light-clear" x="-9.1" y="11.4" width="3.2" height="2.6" rx="0.8" />
      <rect class="light-red" x="-5.7" y="11.4" width="3.4" height="2.6" rx="1" />

      <!-- Recessed hose bed along top of pumper body (canvas-tan hose folds + steel rail) -->
      <path class="bed-well" d="M 5 18.5 H 49 V 23.5 H 5 Z" />
      <path class="hose-pack" d="M 7.5 19.6 H 46.5 M 8.5 21.8 H 45.5" />
      <path class="hose-pack-hi" d="M 8 18.9 H 46" />
      <line class="bed-rail" x1="5" y1="17.4" x2="49.5" y2="17.4" />
      <line class="bed-post" x1="8" y1="17.4" x2="8" y2="21.5" />
      <line class="bed-post" x1="27" y1="17.4" x2="27" y2="21.5" />
      <line class="bed-post" x1="46.5" y1="17.4" x2="46.5" y2="21.5" />

      <!-- Unified apparatus body shell: forward cab seamlessly meeting rear pumper body -->
      <path
        class="body"
        d="M -22.5 55.5 V 36.5 L -18.5 18.5 Q -17.8 15.8 -14.8 15.8 H 1.5 Q 3 15.8 3 17.5 V 22 H 49.5 Q 51.5 22 51.5 24 V 55.5 H 44.5 A 9.5 9.5 0 0 0 26.5 55.5 H 2.5 A 9.5 9.5 0 0 0 -15.5 55.5 Z"
      />
      <!-- Subtle upper bevel highlight & lower shadow band on apparatus body -->
      <path class="paint-hi" d="M -14.5 17.2 H 1.2 M 4.5 23.6 H 49.5" />
      <path class="paint-dark" d="M 3 52.2 H 25.5 M 45 52.2 H 50.8 M -21.5 52.2 H -16.2" />
      <!-- Cab/body seam -->
      <line class="seam" x1="3" y1="22" x2="3" y2="55" />

      <!-- Cab windshield (sloped front) & crew side window -->
      <path class="glass" d="M -20.6 35 L -17.3 20.5 H -11.5 V 35 Z" />
      <path class="glass-hi" d="M -18.8 32.5 L -16.4 22.3 H -14.2 L -16.2 32.5 Z" />
      <rect class="glass" x="-9.2" y="21.2" width="9.8" height="13.8" rx="1.4" />
      <path class="glass-hi" d="M -7.6 22.8 H -4.4 L -6 33 H -7.6 Z" />
      <!-- Front headlight & grille louvers -->
      <rect class="headlight" x="-22.6" y="42.5" width="3" height="4.8" rx="1" />
      <path class="grille" d="M -21.8 49.5 H -17.8" />
      <!-- Side mirror -->
      <rect class="mirror" x="-20.5" y="25" width="2.4" height="6.8" rx="1" />

      <!-- NFPA reflective white/amber safety stripe along cab & body -->
      <rect class="stripe" x="-21.5" y="41.2" width="72" height="3.2" />
      <rect class="stripe-amber" x="-21.5" y="44.4" width="72" height="1.2" />

      <!-- Brushed-aluminum roll-up equipment compartment shutters -->
      <rect class="shutter" x="6.5" y="26.5" width="16.5" height="23" rx="1.6" />
      <path class="slats" d="M 7.8 30.2 H 21.7 M 7.8 33.8 H 21.7 M 7.8 37.4 H 21.7 M 7.8 41 H 21.7 M 7.8 44.6 H 21.7" />
      <rect class="shutter-bar" x="10.5" y="46.8" width="8.5" height="1.6" rx="0.8" />

      <rect class="shutter" x="26.2" y="26.5" width="17.5" height="14.5" rx="1.6" />
      <path class="slats" d="M 27.5 30.2 H 42.4 M 27.5 33.8 H 42.4 M 27.5 37.4 H 42.4" />
      <rect class="shutter-bar" x="31" y="38.8" width="8" height="1.5" rx="0.7" />

      <!-- Rear corner LED tail cluster & safety chevron -->
      <rect class="rear-trim" x="46.4" y="25.5" width="4.4" height="25.5" rx="1.2" />
      <rect class="tail-red" x="47.4" y="27.2" width="2.4" height="5" rx="0.8" />
      <rect class="tail-amber" x="47.4" y="33.4" width="2.4" height="3.8" rx="0.8" />
      <path class="chevron" d="M 47.2 42 L 50.1 39.5 M 47.2 46 L 50.1 43.5 M 47.2 49.5 L 50.1 47" />

      <!-- Heavy apparatus wheels & brushed alloy rims (ground contact at y = 70.5) -->
      {#each [-6.5, 35.5] as wx (wx)}
        <g class="wheel" transform={`translate(${wx} 61)`}>
          <circle class="tire" r="9.3" />
          <circle class="tire-wall" r="7.2" />
          <circle class="rim" r="4.9" />
          <circle class="hub" r="2.1" />
          <circle class="lug" cx="0" cy="-3.4" r="0.65" />
          <circle class="lug" cx="3" cy="-1.7" r="0.65" />
          <circle class="lug" cx="3" cy="1.7" r="0.65" />
          <circle class="lug" cx="0" cy="3.4" r="0.65" />
          <circle class="lug" cx="-3" cy="1.7" r="0.65" />
          <circle class="lug" cx="-3" cy="-1.7" r="0.65" />
        </g>
      {/each}

      <!-- Fender arches framing wheel wells cleanly -->
      <path class="fender" d="M -16.5 55.5 A 10 10 0 0 1 3.5 55.5" />
      <path class="fender" d="M 25.5 55.5 A 10 10 0 0 1 45.5 55.5" />
    </g>
  </g>

  <!-- Flush dark-bezel discharge manifold panel on the rear face (Panel de bomba materials),
       keyed to the exact rearOutletY contract. -->
  <rect class="strip" x="45" y={panelTop} width="24.5" height={panelHeight} rx="4" />
  <rect class="strip-accent" x="46.4" y={panelTop + 2} width="2" height={panelHeight - 4} rx="1" />
  {#each ports as port, i (i)}
    {@const y = rearOutletY(i)}
    <g class:active={port.active} class:closed={!port.open}>
      <title>{i + 1}. {port.name} · {port.open ? "abierta" : "cerrada"}</title>
      <text x="53" {y} dominant-baseline="middle">{i + 1}</text>
      <circle class="collar" cx="62.5" cy={y} r="5.4" />
      <circle class="port" cx="62.5" cy={y} r="3.6" />
      <rect class="stub" x="67" y={y - 2.5} width="4.2" height="5" rx="1.2" />
      {#if !port.open}<path class="cap" d={`M 60 ${y - 2.7} l 5 5.4`} />{/if}
    </g>
  {/each}
</g>

<style>
  .ground-shadow { fill: color-mix(in srgb, var(--ink) 32%, transparent); stroke: none; }
  .body { fill: #c93d2b; stroke: #2c1e1c; stroke-width: 1.6; }
  .selected .body { stroke: var(--accent); stroke-width: 2.8; }
  .paint-hi { fill: none; stroke: #ea7662; stroke-width: 1.4; opacity: 0.85; }
  .paint-dark { fill: none; stroke: #8d2518; stroke-width: 2.2; }
  .seam { stroke: #6e1f15; stroke-width: 1; opacity: 0.7; }

  .bed-well { fill: #3a2b28; stroke: #241b19; stroke-width: 1; }
  .hose-pack { fill: none; stroke: #d4b07d; stroke-width: 1.9; stroke-linecap: round; }
  .hose-pack-hi { fill: none; stroke: #ead0a5; stroke-width: 1; stroke-linecap: round; }
  .bed-rail, .bed-post { stroke: #c5ced6; stroke-width: 1.25; fill: none; }

  .chassis { fill: #1f252c; stroke: #14191e; stroke-width: 1; }
  .bumper { fill: #b4bec7; stroke: #3b4652; stroke-width: 1; }
  .step { fill: #7f8b97; stroke: #313b45; stroke-width: 1; }
  .step-ticks { stroke: #3a444f; stroke-width: 1; fill: none; }

  .lightbar-base { fill: #262e36; stroke: #14191e; stroke-width: 0.8; }
  .light-red { fill: #ef4444; stroke: #7f1d1d; stroke-width: 0.6; }
  .light-clear { fill: #e2edf7; stroke: #64748b; stroke-width: 0.6; }

  .glass { fill: #243444; stroke: #18232e; stroke-width: 1; }
  .glass-hi { fill: #698ba6; opacity: 0.55; stroke: none; }
  .headlight { fill: #fef3c7; stroke: #78716c; stroke-width: 0.7; }
  .grille { stroke: #cbd5e1; stroke-width: 1.4; }
  .mirror { fill: #475569; stroke: #1e293b; stroke-width: 0.8; }

  .stripe { fill: #f1f5f9; opacity: 0.92; stroke: none; }
  .stripe-amber { fill: #f59e0b; opacity: 0.9; stroke: none; }

  .shutter { fill: #94a3b2; stroke: #334150; stroke-width: 1.1; }
  .slats { stroke: #526273; stroke-width: 0.95; fill: none; }
  .shutter-bar { fill: #334150; stroke: none; }

  .rear-trim { fill: #2b323b; stroke: #191e24; stroke-width: 0.9; }
  .tail-red { fill: #ef4444; stroke: none; }
  .tail-amber { fill: #f59e0b; stroke: none; }
  .chevron { stroke: #facc15; stroke-width: 1.6; fill: none; }

  .tire { fill: #1c2127; stroke: #475569; stroke-width: 1.05; }
  .tire-wall { fill: none; stroke: #4b5868; stroke-width: 0.9; }
  .rim { fill: #cbd5e1; stroke: #475569; stroke-width: 1; }
  .hub { fill: #64748b; stroke: #334155; stroke-width: 0.7; }
  .lug { fill: #334155; stroke: none; }
  .fender { fill: none; stroke: #cbd5e1; stroke-width: 1.6; }

  .strip { fill: var(--panel); stroke: var(--panel-line); stroke-width: 1.4; }
  .strip-accent { fill: var(--signal); opacity: 0.85; stroke: none; }
  text { fill: var(--panel-ink); font: 700 10px var(--font-mono); text-anchor: middle; }
  .collar { fill: var(--panel-2); stroke: var(--panel-muted); stroke-width: 1.3; }
  .port { fill: var(--panel-well); stroke: var(--panel-muted); stroke-width: 1.4; }
  .active .port { fill: var(--water); stroke: var(--panel-ink); }
  .active .collar { stroke: var(--water); }
  .closed .port { fill: var(--panel-well); opacity: 0.7; }
  .stub { fill: #94a3b8; stroke: #334155; stroke-width: 0.8; }
  .closed .stub { fill: var(--panel-2); }
  .cap { stroke: var(--panel-muted); stroke-width: 1.6; }
</style>

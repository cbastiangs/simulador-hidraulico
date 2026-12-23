<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import type { Scenario } from "$hydraulics/scenario.ts";
import type { ScenarioTreeResult } from "$hydraulics/solve.ts";
  import { PIECES, type PieceId } from "$lib/format/pieces.ts";
  import type { Intent } from "../../model/commands/intents.ts";
  import { rearTruckHeight } from "$lib/geometry/rear-truck";
  import RearTruck from "./RearTruck.svelte";
  import PieceStrip from "./PieceStrip.svelte";
  let { scenario, network, onIntent, onPump }: {
    scenario: Scenario; network: ScenarioTreeResult;
    onIntent: (intent: Intent) => void; onPump: () => void;
  } = $props();
  let armed = $state<PieceId | null>(null);
</script>
<section class="empty-canvas" aria-label="Bomba sin mangueras">
  <h2>Bomba sin mangueras</h2>
  <p>Elige una manguera en Piezas y toca la descarga donde quieres conectarla.</p>
  <div class="pieces"><h3>Piezas</h3><PieceStrip {armed} row available={PIECES.filter(p => p.id.startsWith("hose"))} onPick={p => armed = p} /></div>
  <button type="button" class="truck" aria-label="Bomba: elegir salida" onclick={onPump}>
    <svg viewBox={`-30 -4 106 ${rearTruckHeight(scenario.discharges?.length ?? 1) + 12}`} aria-hidden="true">
      <RearTruck ports={scenario.discharges?.map(d => ({ name: d.name, open: d.open }))} />
    </svg>
    <span class="schematic">Vista trasera · salidas esquemáticas</span>
    Controlar bomba
  </button>
  <div class="ports">
    {#each scenario.discharges ?? [] as d (d.id)}
      {@const r = network.root.branches.find(b => b.id === d.id)}
      <div class="port">
        <button type="button" class="connection" class:armed={!!armed} aria-label={armed ? `Conectar una manguera a ${d.name}` : `${d.name}: salida vacía`} onclick={() => armed ? onIntent({ kind: "connect-outlet", path: [d.id], hoseSizeId: armed === "hose-2-1/2" ? "2-1/2" : "1-1/2" }) : onPump()}>
          <span class="ring">{armed ? "+" : "○"}</span><b>{d.name}</b><span>{d.outletSizeIn.toString().replace(".5", "½")}″</span>
        </button>
        <span>{r?.result.pump?.pressurePsi === null && r?.result.pump?.status !== "empty" ? "—" : u.q(r?.flowGpm, 0)} {u.flow}</span>
        <button type="button" aria-label={`${d.open ? "Cerrar" : "Abrir"} ${d.name}`} aria-pressed={d.open} onclick={() => onIntent({ kind: "toggle-gate", path: [d.id] })}>{d.open ? "Abierta" : "Cerrada"}</button>
      </div>
    {/each}
  </div>
</section>
<style>
  .empty-canvas { grid-auto-rows: max-content; min-height: 360px; height: 100%; max-height: 700px; box-sizing: border-box; overflow: auto; padding: 18px; display: grid; align-content: center; gap: 12px; border-radius: var(--radius); background: var(--surface); }
  h2,h3,p { margin: 0; } h2 { font-size: 18px; } h3 { font-size: 12px; text-transform: uppercase; color: var(--muted); } p { color: var(--muted); font-size: 13px; }
  button { min-height: 44px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: inherit; font-size: 13px; padding: 6px; cursor: pointer; }
  .truck { border: 0; color: var(--accent); }.truck svg { display: block; width: 100%; height: 144px; }
  .schematic { display: block; color: var(--muted); font-size: 11px; margin: 4px 0; }
  .ports { display: grid; grid-template-columns: repeat(auto-fit, minmax(90px, 1fr)); gap: 8px; }.port { display: grid; gap: 6px; font-size: 13px; text-align: center; }.connection { display: grid; gap: 3px; }.ring { font-size: 24px; }.armed { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .pieces { display: grid; gap: 4px; }
  @media(max-width:1023px) { .empty-canvas { min-height: 0; padding: 12px; gap: 8px; align-content: start; }.truck svg { height: 64px; }.schematic { display: none; } }
</style>

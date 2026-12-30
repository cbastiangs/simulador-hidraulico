<script lang="ts">
  import { resolve } from "$app/paths";
  import { elevationPressurePsi } from "$hydraulics/line.ts";
  import { feetToMeters } from "$hydraulics/units.ts";
  import Guide from "$lib/components/guide/Guide.svelte";
  import { addressOfLay, sumOf } from "$lib/ready-lay.ts";

  const line = (nozzleId: string, hoseId: string, lengthFt: number, heightFt: number) => ({ nozzleId, hoseId, lengthM: feetToMeters(lengthFt), heightM: feetToMeters(heightFt) });
  const EXAMPLES = [
    { what: "150 ft of 1½″ with a 95 gpm fog nozzle, on the level", name: "PDP: 150 ft of 1½″", line: line("combination-selectable", "1-1/2", 150, 0) },
    { what: "200 ft of 1¾″ with a 150 gpm fog nozzle, on the third floor (20 ft up)", name: "PDP: third floor", line: line("fog-150", "1-3/4", 200, 20) },
    { what: "200 ft of 2½″ with a 1⅛″ smooth bore, on the level", name: "PDP: 2½″ smooth bore", line: line("smooth-bore-1-1-8", "2-1/2", 200, 0) },
  ];
</script>

<Guide lang="en" path="/en/pump-discharge-pressure" title="How to calculate pump discharge pressure" lead="The pump has to give what the nozzle needs, plus everything lost on the way there.">
  <h2>The formula</h2>
  <p class="formula">PDP = NP + FL ± EP + AL</p>
  <ul>
    <li><b>NP, nozzle pressure.</b> What the maker rates it at: usually 100 psi for fog and 50 psi for a handline smooth bore. Low-pressure nozzles run at 75 or 50.</li>
    <li><b>FL, <a href={resolve("/en/friction-loss")}>friction loss</a></b> in the hose, at the nozzle's flow.</li>
    <li><b>EP, elevation.</b> Each foot up costs {elevationPressurePsi(feetToMeters(1)).toFixed(2)} psi, so a 10 ft floor is a little over {Math.floor(elevationPressurePsi(feetToMeters(10)))} psi. Going down, you subtract it. The Colorado DFPC chart rounds it to 0.5 psi per foot.</li>
    <li><b>AL, appliances.</b> The same chart adds 10 psi for each appliance once more than 350 gpm goes through it.</li>
  </ul>

  <h2>Three lines worked out</h2>
  <div class="scroll"><table>
    <thead><tr><th>Line</th><th>Nozzle</th><th>Friction</th><th>Elevation</th><th>Pump</th></tr></thead>
    <tbody>{#each EXAMPLES as e (e.name)}{@const s = sumOf(e.line)}<tr><td><a href={resolve("/") + addressOfLay(e.line, e.name).slice(1)} data-sveltekit-reload>{e.what}</a></td><td>{s.nozzlePsi}</td><td>{s.frictionPsi.toFixed(0)}</td><td>{s.heightPsi.toFixed(0)}</td><td><b>{s.pumpPsi.toFixed(0)} psi</b></td></tr>{/each}</tbody>
  </table></div>
  <p class="note">Tap one to open it in the hose lay simulator, which is in Spanish.</p>
  <p><a class="st-pill" href={resolve("/en/calculator")}>Work out your own line</a></p>

  <h2>Two lines at once</h2>
  <p>A pump has one discharge pressure. Set it for the line that needs the most, then gate the others down until each nozzle gets its own. That is the drill “Two lines, two pressures” on the pump panel.</p>
  <p><a class="st-pill on" href={resolve("/en/pump-panel")}>Practice on the pump panel</a></p>
</Guide>

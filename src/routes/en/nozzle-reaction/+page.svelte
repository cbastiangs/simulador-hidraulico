<script lang="ts">
  import { resolve } from "$app/paths";
  import Guide from "$lib/components/guide/Guide.svelte";
  import { LINE_NOZZLES, sumOf } from "$lib/ready-lay.ts";

  const NAMES: Record<(typeof LINE_NOZZLES)[number], string> = {
    "combination-selectable": "Fog, 95 gpm", "fog-100": "Fog, 100 gpm", "fog-150": "Fog, 150 gpm", "fog-250": "Fog, 250 gpm",
    "smooth-bore-7-8": "Smooth bore, 7/8″", "smooth-bore-15-16": "Smooth bore, 15/16″", "smooth-bore-1": "Smooth bore, 1″", "smooth-bore-1-1-8": "Smooth bore, 1⅛″",
  };
  const rows = LINE_NOZZLES.map((nozzleId) => ({ name: NAMES[nozzleId], ...sumOf({ nozzleId, hoseId: "1-3/4", lengthM: 1, heightM: 0 }) }));
</script>

<Guide lang="en" path="/en/nozzle-reaction" title="Nozzle reaction" lead="The water leaving the nozzle pushes it back. That force decides how many firefighters it takes to hold the line.">
  <h2>The formulas</h2>
  <p class="formula">Fog: NR = 0.0505 × Q × √NP</p>
  <p class="formula">Smooth bore: NR = 1.57 × d² × NP</p>
  <p>NR is in pounds, Q in gpm, NP is the nozzle pressure in psi and d the tip diameter in inches.</p>

  <h2>Chart at rated pressure</h2>
  <div class="scroll"><table>
    <thead><tr><th>Nozzle</th><th>Pressure</th><th>Flow</th><th>Reaction</th></tr></thead>
    <tbody>{#each rows as r (r.name)}<tr><th scope="row">{r.name}</th><td>{r.nozzlePsi} psi</td><td>{r.flowGpm.toFixed(0)} gpm</td><td><b>{r.reaction.lbf.toFixed(0)} lb</b></td></tr>{/each}</tbody>
  </table></div>

  <h2>What to do with it</h2>
  <ul>
    <li><b>More pressure than the nozzle needs is more push.</b> If the crew cannot hold it, check the pump first.</li>
    <li><b>At the same flow, less pressure pushes less.</b> That is why a smooth bore at 50 psi is easier to move with than a fog nozzle at 100.</li>
    <li><b>A loose line whips.</b> Open the nozzle slowly and braced.</li>
  </ul>
  <p>See the reaction of your own line in the <a href={resolve("/en/calculator")}>calculator</a>, or give a crew too much pressure on the <a href={resolve("/en/pump-panel")}>pump panel</a> and hear what they say.</p>
</Guide>

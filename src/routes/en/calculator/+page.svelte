<script lang="ts">
  import { resolve } from "$app/paths";
  import { frictionLossPsi } from "$hydraulics/line.ts";
  import { HOSE_SIZES } from "$hydraulics/references.ts";
  import { feetToMeters } from "$hydraulics/units.ts";
  import Calculator from "$lib/components/guide/Calculator.svelte";
  import Guide from "$lib/components/guide/Guide.svelte";

  const label = (h: (typeof HOSE_SIZES)[number]) => h.diameter.replace("-1/2", "½").replace("-3/4", "¾").replace('"', "″") + (h.couplings ? ` (${h.couplings.replace("-1/2", "½").replace('"', "″")} couplings)` : "");
  const FLOWS = [95, 125, 150, 200, 250, 350, 500];
  const cell = (c: number, q: number) => {
    const psi = frictionLossPsi({ lengthM: feetToMeters(100), frictionCoefficient: c }, q);
    return psi > 80 ? "—" : psi < 1 ? "< 1" : psi.toFixed(0);
  };
</script>

<Guide lang="en" path="/en/calculator" title="Friction loss and pump discharge pressure calculator" lead="Pick a line and see the pressure the pump has to give for its nozzle to work as rated.">
  <Calculator lang="en" />
  <h2>The formulas</h2>
  <p class="formula">PDP = NP + FL ± EP + AL</p>
  <p class="formula">FL = C × (Q ÷ 100)² × (L ÷ 100)</p>
  <ul>
    <li><b>NP</b> is the nozzle's rated pressure: usually 100 psi for fog and 50 psi for a handline smooth bore.</li>
    <li><b>FL</b> is friction loss in psi, with the flow Q in gpm, the length L in feet and the hose's coefficient C.</li>
    <li><b>EP</b> is elevation: 0.434 psi for each foot up, so a 10 ft floor costs a little over 4 psi.</li>
    <li><b>AL</b> is appliance loss: 10 psi for each appliance over 350 gpm. The calculator covers a single line with no appliances.</li>
  </ul>
  <h2>Friction loss per 100 ft, psi</h2>
  <div class="scroll"><table>
    <thead><tr><th>Hose</th><th>C</th>{#each FLOWS as q (q)}<th>{q}<br />gpm</th>{/each}</tr></thead>
    <tbody>{#each HOSE_SIZES as h (h.id)}<tr><th scope="row">{label(h)}</th><td>{h.frictionCoefficient}</td>{#each FLOWS as q (q)}<td>{cell(h.frictionCoefficient, q)}</td>{/each}</tr>{/each}</tbody>
  </table></div>
  <p class="note">A dash is more than 80 psi per 100 ft: the wrong hose for that flow. Coefficients are the ones in the Colorado DFPC driver/operator pumper chart (January 2020).</p>
  <p>Now pump it: <a href={resolve("/en/pump-panel")}>practice on the pump panel</a>.</p>
</Guide>

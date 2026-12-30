<script lang="ts">
  import { resolve } from "$app/paths";
  import Calculator from "$lib/components/guide/Calculator.svelte";
  import Guide from "$lib/components/guide/Guide.svelte";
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
  <p>The <a href={resolve("/en/friction-loss")}>friction loss chart</a> has every hose size with its coefficient, and there are <a href={resolve("/en/pump-discharge-pressure")}>three lines worked out step by step</a>.</p>
  <p>Now pump it: <a href={resolve("/en/pump-panel")}>practice on the pump panel</a>.</p>
</Guide>

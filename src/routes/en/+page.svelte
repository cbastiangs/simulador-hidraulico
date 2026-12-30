<script lang="ts">
  import { resolve } from "$app/paths";
  import Guide from "$lib/components/guide/Guide.svelte";
</script>

<Guide lang="en" path="/en" title="Firefighter hydraulics simulator" lead="Learn to run a fire pump and work out pump pressures. Free, in your browser, with no account.">
  <h2>Run the pump</h2>
  <p>A pump panel with the controls you find on most engines: pump shift, tank to pump, intake valve, primer, governor, tank fill, and a lever and gauge for each discharge. The panel shows only what a real one shows, and your crews tell you how their stream looks.</p>
  <p>Five drills check themselves and time you: tank water to the first line, changing over to a hydrant, two lines at two pressures, a second line opening, and drafting.</p>
  <p><a class="st-pill on" href={resolve("/en/pump-panel")}>Open the pump panel</a></p>

  <h2>Work out the pressure</h2>
  <p>Pick a nozzle, a hose, its length and the elevation. You get pump discharge pressure, friction loss and nozzle reaction, with the math written out.</p>
  <p><a class="st-pill on" href={resolve("/en/calculator")}>Open the calculator</a></p>

  <h2>Learn the sums</h2>
  <ul>
    <li><a href={resolve("/en/pump-discharge-pressure")}>Pump discharge pressure</a>: the formula and three worked lines.</li>
    <li><a href={resolve("/en/friction-loss")}>Friction loss</a>: coefficients and a chart per 100 ft.</li>
    <li><a href={resolve("/en/nozzle-reaction")}>Nozzle reaction</a>: how hard each nozzle pushes back.</li>
    <li><a href={resolve("/en/water-supply")}>Water supply</a>: tank time, hydrants and drafting.</li>
  </ul>

  <h2>Build a hose lay</h2>
  <p>In the full simulator you lay hose, add wyes and nozzles, send lines up floors and see the pressure and flow at every coupling, in a side view or in 3D. This part is in Spanish only for now; the numbers can be shown in psi, gpm and feet.</p>
  <p><a class="st-pill" href={resolve("/")}>Open the hose lay simulator</a></p>

  <h2>Where the numbers come from</h2>
  <p>Friction uses the coefficients of the Colorado DFPC driver/operator pumper chart. Flow is not typed in: it is solved from the pump, the hose, the elevation and the nozzle together. The pump follows a published Waterous CX curve.</p>
</Guide>

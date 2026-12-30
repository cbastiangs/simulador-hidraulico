<script lang="ts">
  import { resolve } from "$app/paths";
  import { frictionLossPsi } from "$hydraulics/line.ts";
  import { HOSE_SIZES } from "$hydraulics/references.ts";
  import { feetToMeters } from "$hydraulics/units.ts";
  import Guide from "$lib/components/guide/Guide.svelte";
  import { sumOf } from "$lib/ready-lay.ts";

  const label = (h: (typeof HOSE_SIZES)[number]) => h.diameter.replace("-1/2", "½").replace("-3/4", "¾").replace('"', "″") + (h.couplings ? ` (${h.couplings.replace("-1/2", "½").replace('"', "″")} couplings)` : "");
  const FLOWS = [60, 95, 125, 150, 200, 250, 350, 500];
  /** The flows each hose is used at; past them the loss is not a number anyone pumps. */
  const cell = (c: number, q: number) => {
    const psi = frictionLossPsi({ lengthM: feetToMeters(100), frictionCoefficient: c }, q);
    return psi > 80 ? "—" : psi < 1 ? "< 1" : psi.toFixed(0);
  };
  const example = { nozzleId: "combination-selectable", hoseId: "1-1/2", lengthM: feetToMeters(200), heightM: 0 };
  const wide = { ...example, hoseId: "2-1/2" };
</script>

<Guide lang="en" path="/en/friction-loss" title="Fire hose friction loss" lead="Friction loss is the pressure water spends moving through the hose. Three things set it: flow, diameter and length.">
  <h2>The formula</h2>
  <p class="formula">FL = C × (Q ÷ 100)² × (L ÷ 100)</p>
  <p>FL is in psi, Q in gallons per minute and L in feet. C is the coefficient of each hose.</p>

  <h2>Friction loss chart: psi per 100 ft</h2>
  <div class="scroll"><table>
    <thead><tr><th>Hose</th><th>C</th>{#each FLOWS as q (q)}<th>{q}<br />gpm</th>{/each}</tr></thead>
    <tbody>{#each HOSE_SIZES as h (h.id)}<tr><th scope="row">{label(h)}</th><td>{h.frictionCoefficient}</td>{#each FLOWS as q (q)}<td>{cell(h.frictionCoefficient, q)}</td>{/each}</tr>{/each}</tbody>
  </table></div>
  <p class="note">A dash is more than 80 psi per 100 ft: the wrong hose for that flow. Coefficients are the ones in the Colorado DFPC driver/operator pumper chart (January 2020). Your own hose may lose more or less.</p>

  <h2>A worked example</h2>
  <p>A 95 gpm nozzle on 200 ft of 1½″: 24 × 0.95² × 2 = <b>{sumOf(example).frictionPsi.toFixed(0)} psi</b>. The same water through 2½″ loses <b>{sumOf(wide).frictionPsi.toFixed(0)} psi</b>.</p>
  <p><a class="st-pill on" href={resolve("/en/calculator")}>Work out your own line</a></p>

  <h2>Worth remembering</h2>
  <ul>
    <li><b>Twice the flow costs four times the friction.</b> Going from 95 to 190 gpm in the same hose multiplies the loss by four.</li>
    <li><b>Twice the length costs twice the friction.</b></li>
    <li><b>Pressure is not in the formula.</b> Raising the pump adds friction only because more water flows.</li>
    <li><b>No flow, no friction.</b> With the nozzle shut and everything level, the pressure is the same along the whole line.</li>
  </ul>
  <p>The next step is to add it up: <a href={resolve("/en/pump-discharge-pressure")}>how to get pump discharge pressure</a>.</p>
</Guide>

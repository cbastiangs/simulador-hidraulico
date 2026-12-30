<script lang="ts">
  import { resolve } from "$app/paths";
  import { poolIntakePsi } from "$hydraulics/pool.ts";
  import { supplyAtFlow } from "$hydraulics/supply.ts";
  import { feetToMeters, psiToInchesOfMercury } from "$hydraulics/units.ts";
  import Guide from "$lib/components/guide/Guide.svelte";

  const TANK = 500;
  const TANK_FLOWS = [95, 125, 150, 250, 400];
  const FLOWS = [250, 350, 500];
  const LAYOUTS = [["single", "One 2½″ line"], ["separate", "Two 2½″ lines, two intakes"], ["siamese", "Two 2½″ lines into a siamese"]] as const;
  const intake = (layout: "single" | "separate" | "siamese", q: number) => {
    const p = supplyAtFlow({ layout, outlet: "2.5", testFlowGpm: 1000, intakeRefPsi: 0, siameseRefPsi: 5 }, q).intakePsi;
    return p > 0 ? p.toFixed(0) : "not enough";
  };
  const LIFTS = [3, 6, 9];
  const vacuum = (liftFt: number, q: number) => Math.abs(psiToInchesOfMercury(poolIntakePsi({ liftM: feetToMeters(liftFt), diameterIn: 5 }, q)!)).toFixed(0);
</script>

<Guide lang="en" path="/en/water-supply" title="Water supply for a fire engine" lead="A pump can only give the water that comes in. There are three sources, and each one runs out in its own way.">
  <h2>The tank: count the minutes</h2>
  <p class="formula">Minutes = gallons ÷ flow</p>
  <div class="scroll"><table>
    <thead><tr><th>Flow</th>{#each TANK_FLOWS as q (q)}<th>{q} gpm</th>{/each}</tr></thead>
    <tbody><tr><th scope="row">{TANK} gallons last</th>{#each TANK_FLOWS as q (q)}<td>{(TANK / q).toFixed(1)} min</td>{/each}</tr></tbody>
  </table></div>

  <h2>The hydrant: watch the intake gauge</h2>
  <p>The more water you ask for, the less pressure arrives. With two hoses, each carries half the water and loses a quarter of the friction.</p>
  <div class="scroll"><table>
    <thead><tr><th>Intake pressure, psi</th>{#each FLOWS as q (q)}<th>{q} gpm</th>{/each}</tr></thead>
    <tbody>{#each LAYOUTS as [id, name] (id)}<tr><th scope="row">{name}</th>{#each FLOWS as q (q)}<td>{intake(id, q)}</td>{/each}</tr>{/each}</tbody>
  </table></div>
  <p class="note">An example hydrant with a 1000 gpm test flow and a 2½″ outlet. A real main can give far more or far less: only a flow test tells.</p>

  <h2>Drafting: watch the vacuum</h2>
  <p>Nothing pushes the water when you draft. The pump lowers its own pressure and the atmosphere lifts the water. Lift and flow both use up that vacuum.</p>
  <div class="scroll"><table>
    <thead><tr><th>Vacuum with 5″ hard suction, inHg</th>{#each FLOWS as q (q)}<th>{q} gpm</th>{/each}</tr></thead>
    <tbody>{#each LIFTS as lift (lift)}<tr><th scope="row">Water {lift} ft down</th>{#each FLOWS as q (q)}<td>{vacuum(lift, q)}</td>{/each}</tr>{/each}</tbody>
  </table></div>
  <p>Prime before you draft: with everything else closed, the primer takes the air out and the water rises.</p>

  <h2>Practice it</h2>
  <p>The pump panel has a drill to change over from the tank to a hydrant without the crew noticing, and another to prime and draft from a pool.</p>
  <p><a class="st-pill on" href={resolve("/en/pump-panel")}>Run the pump</a></p>
</Guide>

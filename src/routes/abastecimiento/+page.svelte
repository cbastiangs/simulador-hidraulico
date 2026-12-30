<script lang="ts">
  import { resolve } from "$app/paths";
  import { poolIntakePsi } from "$hydraulics/pool.ts";
  import { supplyAtFlow } from "$hydraulics/supply.ts";
  import { psiToInchesOfMercury } from "$hydraulics/units.ts";
  import Guide from "$lib/components/guide/Guide.svelte";

  const TANK = 500;
  const TANK_FLOWS = [95, 125, 150, 250, 400];
  const FLOWS = [250, 350, 500];
  const LAYOUTS = [["single", "Una manguera de 2½″"], ["separate", "Dos mangueras, dos entradas"], ["siamese", "Dos mangueras con siamesa"]] as const;
  const intake = (layout: "single" | "separate" | "siamese", q: number) => {
    const p = supplyAtFlow({ layout, outlet: "2.5", testFlowGpm: 1000, intakeRefPsi: 0, siameseRefPsi: 5 }, q).intakePsi;
    return p > 0 ? p.toFixed(0) : "no alcanza";
  };
  const LIFTS = [1, 2, 3];
  const vacuum = (liftM: number, q: number) => Math.abs(psiToInchesOfMercury(poolIntakePsi({ liftM, diameterIn: 5 }, q)!)).toFixed(0);
</script>

<Guide path="/abastecimiento" title="Abastecimiento de la autobomba" lead="La bomba solo puede dar el agua que le entra. Hay tres fuentes, y cada una se acaba de una forma distinta.">
  <h2>El tanque: cuenta los minutos</h2>
  <p class="formula">Minutos = galones ÷ caudal</p>
  <div class="scroll"><table>
    <thead><tr><th>Caudal</th>{#each TANK_FLOWS as q (q)}<th>{q} gpm</th>{/each}</tr></thead>
    <tbody><tr><th scope="row">{TANK} galones duran</th>{#each TANK_FLOWS as q (q)}<td>{(TANK / q).toFixed(1)} min</td>{/each}</tr></tbody>
  </table></div>

  <h2>El hidrante: mira la admisión</h2>
  <p>Mientras más agua pides, menos presión llega. Con dos mangueras cada una lleva la mitad del agua y pierde la cuarta parte por fricción.</p>
  <div class="scroll"><table>
    <thead><tr><th>Presión de admisión, psi</th>{#each FLOWS as q (q)}<th>{q} gpm</th>{/each}</tr></thead>
    <tbody>{#each LAYOUTS as [id, name] (id)}<tr><th scope="row">{name}</th>{#each FLOWS as q (q)}<td>{intake(id, q)}</td>{/each}</tr>{/each}</tbody>
  </table></div>
  <p class="note">Hidrante de ejemplo, con caudal de prueba de 1000 gpm y su salida de 2½″. Una red real puede dar mucho más o mucho menos: se sabe probándola.</p>
  <p><a class="st-pill" href={resolve("/hidrante")}>Comparar las conexiones</a></p>

  <h2>La piscina: cuida el vacío</h2>
  <p>Al aspirar no hay presión que empuje: la bomba baja la suya y la atmósfera sube el agua. Altura y caudal gastan ese vacío.</p>
  <div class="scroll"><table>
    <thead><tr><th>Vacío con succión de 5″, inHg</th>{#each FLOWS as q (q)}<th>{q} gpm</th>{/each}</tr></thead>
    <tbody>{#each LIFTS as lift (lift)}<tr><th scope="row">Agua {lift} m más abajo</th>{#each FLOWS as q (q)}<td>{vacuum(lift, q)}</td>{/each}</tr>{/each}</tbody>
  </table></div>
  <p>Antes de aspirar hay que cebar: con todo cerrado, el cebador saca el aire y el agua sube.</p>
  <p><a class="st-pill" href={resolve("/piscina")}>Cambiar la altura de succión</a></p>

  <h2>Practicarlo</h2>
  <p>En el panel del operador hay una práctica para pasar del tanque al hidrante sin que la cuadrilla lo note, y otra para cebar y aspirar.</p>
  <p><a class="st-pill on" href={resolve("/operador")}>Operar la bomba</a></p>
</Guide>

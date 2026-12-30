<script lang="ts">
  import { resolve } from "$app/paths";
  import Guide from "$lib/components/guide/Guide.svelte";
  import { LINE_NOZZLES, sumOf } from "$lib/ready-lay.ts";

  const NAMES: Record<(typeof LINE_NOZZLES)[number], string> = {
    "combination-selectable": "Neblina, 95 gpm", "fog-100": "Neblina, 100 gpm", "fog-150": "Neblina, 150 gpm", "fog-250": "Neblina, 250 gpm",
    "smooth-bore-7-8": "Chorro sólido, 7/8″", "smooth-bore-15-16": "Chorro sólido, 15/16″", "smooth-bore-1": "Chorro sólido, 1″", "smooth-bore-1-1-8": "Chorro sólido, 1⅛″",
  };
  const rows = LINE_NOZZLES.map((nozzleId) => ({ name: NAMES[nozzleId], ...sumOf({ nozzleId, hoseId: "1-3/4", lengthM: 1, heightM: 0 }) }));
</script>

<Guide path="/reaccion-del-piton" title="Reacción del pitón" lead="El agua que sale empuja el pitón hacia atrás. Esa fuerza decide cuántos bomberos sostienen la línea.">
  <h2>Las fórmulas</h2>
  <p class="formula">Neblina: R = 0.0505 × Q × √PP</p>
  <p class="formula">Chorro sólido: R = 1.57 × d² × PP</p>
  <p>R en libras, Q en gpm, PP es la presión del pitón en psi y d el diámetro de la boquilla en pulgadas. Para pasar a kilos, multiplica por 0.45.</p>

  <h2>Tabla a la presión nominal</h2>
  <div class="scroll"><table>
    <thead><tr><th>Pitón</th><th>Presión</th><th>Caudal</th><th>Reacción</th><th></th></tr></thead>
    <tbody>{#each rows as r (r.name)}<tr><th scope="row">{r.name}</th><td>{r.nozzlePsi} psi</td><td>{r.flowGpm.toFixed(0)} gpm</td><td><b>{r.reaction.kgf.toFixed(0)} kg</b></td><td>{r.reaction.lbf.toFixed(0)} lb</td></tr>{/each}</tbody>
  </table></div>
  <p class="note">El manual del CGBVP usa una regla corta para neblina a 100 psi: 0.24 kg por cada gpm. Da casi lo mismo.</p>

  <h2>Qué hacer con ella</h2>
  <ul>
    <li><b>Más presión de la que pide el pitón es más empuje.</b> Si la cuadrilla no lo aguanta, revisa primero la bomba.</li>
    <li><b>Con el mismo caudal, menos presión empuja menos.</b> Por eso un chorro sólido a 50 psi se deja llevar mejor que una neblina a 100.</li>
    <li><b>Una línea suelta se sacude.</b> Abre el pitón despacio y con apoyo.</li>
  </ul>
  <p>Mira la reacción de tu línea en la <a href={resolve("/calculadora")}>calculadora</a>, o cómo cambia cuando mueves la bomba en el <a href={resolve("/")}>simulador</a>.</p>
</Guide>

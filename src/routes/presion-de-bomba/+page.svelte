<script lang="ts">
  import { resolve } from "$app/paths";
  import { elevationPressurePsi } from "$hydraulics/line.ts";
  import Guide from "$lib/components/guide/Guide.svelte";
  import { addressOfLay, sumOf } from "$lib/ready-lay.ts";

  const EXAMPLES = [
    { what: "45 m de 1½″ con neblina de 95 gpm, al mismo nivel", name: "Presión de bomba: 45 m de 1½″", line: { nozzleId: "combination-selectable", hoseId: "1-1/2", lengthM: 45, heightM: 0 } },
    { what: "60 m de 1¾″ con neblina de 150 gpm, en el tercer piso (6 m)", name: "Presión de bomba: tercer piso", line: { nozzleId: "fog-150", hoseId: "1-3/4", lengthM: 60, heightM: 6 } },
    { what: "60 m de 2½″ con chorro sólido de 1⅛″, al mismo nivel", name: "Presión de bomba: 2½″ con chorro sólido", line: { nozzleId: "smooth-bore-1-1-8", hoseId: "2-1/2", lengthM: 60, heightM: 0 } },
  ];
</script>

<Guide path="/presion-de-bomba" title="Cómo calcular la presión de bomba" lead="La bomba tiene que dar lo que pide el pitón más todo lo que se pierde en el camino.">
  <h2>La fórmula</h2>
  <p class="formula">PB = PP + PF ± PE + PA</p>
  <ul>
    <li><b>PP, presión del pitón.</b> La que pide el fabricante: casi siempre 100 psi en neblina y 50 psi en chorro sólido de mano. Hay pitones de baja presión de 75 y 50.</li>
    <li><b>PF, <a href={resolve("/perdida-por-friccion")}>pérdida por fricción</a></b> en la manguera, al caudal del pitón.</li>
    <li><b>PE, altura.</b> Cada metro hacia arriba cuesta {elevationPressurePsi(1).toFixed(2)} psi: un piso de 3 m, unos {elevationPressurePsi(3).toFixed(0)} psi. Hacia abajo se resta. El manual del CGBVP redondea a 1.5 psi por metro.</li>
    <li><b>PA, accesorios.</b> La tabla del Colorado DFPC suma 10 psi por accesorio cuando pasan más de 350 gpm. El manual del CGBVP suma 5 psi por cada uno.</li>
  </ul>

  <h2>Tres tendidas resueltas</h2>
  <div class="scroll"><table>
    <thead><tr><th>Tendida</th><th>Pitón</th><th>Fricción</th><th>Altura</th><th>Bomba</th></tr></thead>
    <tbody>{#each EXAMPLES as e (e.name)}{@const s = sumOf(e.line)}<tr><td><a href={resolve("/") + addressOfLay(e.line, e.name).slice(1)} data-sveltekit-reload>{e.what}</a></td><td>{s.nozzlePsi}</td><td>{s.frictionPsi.toFixed(0)}</td><td>{s.heightPsi.toFixed(0)}</td><td><b>{s.pumpPsi.toFixed(0)} psi</b></td></tr>{/each}</tbody>
  </table></div>
  <p class="note">Toca una para abrirla en el simulador y cambiarla.</p>

  <h2>Con dos líneas a la vez</h2>
  <p>La bomba tiene una sola presión de descarga. Ponla en la línea que más pide y cierra un poco la válvula de las otras hasta que cada pitón reciba lo suyo. Es la práctica «Dos líneas, dos presiones» del panel del operador.</p>
  <p><a class="st-pill on" href={resolve("/operador")}>Practicar en el panel</a></p>
</Guide>

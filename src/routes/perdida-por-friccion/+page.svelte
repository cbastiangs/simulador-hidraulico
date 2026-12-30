<script lang="ts">
  import { resolve } from "$app/paths";
  import { frictionLossPsi } from "$hydraulics/line.ts";
  import { HOSE_SIZES } from "$hydraulics/references.ts";
  import Guide from "$lib/components/guide/Guide.svelte";
  import { addressOfLay, sumOf } from "$lib/ready-lay.ts";

  const label = (h: (typeof HOSE_SIZES)[number]) => h.diameter.replace("-1/2", "½").replace("-3/4", "¾").replace('"', "″") + (h.couplings ? `, acople ${h.couplings.replace("-1/2", "½").replace('"', "″")}` : "");
  const FLOWS = [60, 95, 125, 150, 200, 250, 350, 500];
  /** The flows each hose is used at; past them the loss is not a number anyone pumps. */
  const cell = (h: (typeof HOSE_SIZES)[number], q: number) => {
    const psi = frictionLossPsi({ lengthM: 30, frictionCoefficient: h.frictionCoefficient }, q);
    return psi > 80 ? "—" : psi < 1 ? "< 1" : psi.toFixed(0);
  };
  const hoses = HOSE_SIZES.filter((h) => h.id !== "3/3");
  const example = { nozzleId: "combination-selectable", hoseId: "1-1/2", lengthM: 60, heightM: 0 };
  const wide = { ...example, hoseId: "2-1/2" };
</script>

<Guide path="/perdida-por-friccion" title="Pérdida por fricción en mangueras" lead="Es la presión que el agua gasta en rozar la manguera. Depende de tres cosas: el caudal, el diámetro y el largo.">
  <h2>La fórmula</h2>
  <p class="formula">PF = C × (Q ÷ 100)² × (L ÷ 100)</p>
  <p>PF en psi, Q en galones por minuto y L en pies (30 m son 98 pies). C es el coeficiente de cada manguera.</p>

  <h2>Tabla: psi que se pierden cada 30 m</h2>
  <div class="scroll"><table>
    <thead><tr><th>Manguera</th><th>C</th>{#each FLOWS as q (q)}<th>{q}<br />gpm</th>{/each}</tr></thead>
    <tbody>{#each hoses as h (h.id)}<tr><th scope="row">{label(h)}</th><td>{h.frictionCoefficient}</td>{#each FLOWS as q (q)}<td>{cell(h, q)}</td>{/each}</tr>{/each}</tbody>
  </table></div>
  <p class="note">La raya es más de 80 psi cada 30 m: esa manguera no es para ese caudal. Los coeficientes son los de la tabla de operadores del Colorado DFPC (2020). Una manguera nueva o gastada puede perder más o menos.</p>

  <h2>Un ejemplo</h2>
  <p>Un pitón de 95 gpm con 60 m de 1½″: 24 × 0.95² × 1.97 = <b>{sumOf(example).frictionPsi.toFixed(0)} psi</b>. Con la misma agua por una de 2½″ se pierden <b>{sumOf(wide).frictionPsi.toFixed(0)} psi</b>.</p>
  <p><a class="st-pill on" href={resolve("/") + addressOfLay(example, "Fricción: 60 m de 1½″").slice(1)} data-sveltekit-reload>Abrir este ejemplo en el simulador</a></p>

  <h2>Lo que conviene recordar</h2>
  <ul>
    <li><b>El doble de caudal gasta cuatro veces más.</b> Pasar de 95 a 190 gpm en la misma manguera multiplica la fricción por cuatro.</li>
    <li><b>El doble de largo gasta el doble.</b></li>
    <li><b>La presión no aparece en la fórmula.</b> Subir la bomba aumenta la fricción solo porque pasa más agua.</li>
    <li><b>Sin agua corriendo no hay fricción.</b> Con el pitón cerrado y todo al mismo nivel, la presión es igual en toda la manguera.</li>
  </ul>
  <p>Para tu propia línea usa la <a href={resolve("/calculadora")}>calculadora</a>. Lo que sigue es sumar: <a href={resolve("/presion-de-bomba")}>cómo sale la presión de bomba</a>.</p>
</Guide>

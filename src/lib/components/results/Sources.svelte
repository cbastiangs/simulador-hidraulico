<script lang="ts">
  import { resolve } from "$app/paths";
  import { LAWS } from "$hydraulics/laws.ts";
  import { METHODS, SOURCES, type MethodId, type SourceId } from "$hydraulics/references.ts";
  import { METHOD_LABELS } from "$lib/methods.ts";

  // "Fuentes" (UX.md §10.2, Method → inspect): what each term of the pump
  // pressure rests on under the chosen method, and the documents cited.
  let { methodId }: { methodId: MethodId } = $props();

  const method = $derived(METHODS[methodId]);
  const name = (id: SourceId) => SOURCES[id].title;
  const cited = $derived(
    [...new Set<SourceId>([...LAWS["hose.friction"].sources, ...(method.source ? [method.source] : []), ...(method.fittingStep ? [method.fittingStep.source] : [])])],
  );
</script>

<p><b>{METHOD_LABELS[methodId]}</b></p>
  <dl>
    <dt>Pitón</dt>
    <dd>Ley del orificio (física): el caudal crece con la raíz de la presión, Q ∝ √P.</dd>
    <dt>Fricción</dt>
    <dd>PF = C × (Q/100)² × (L/100), con Q en US gpm, L en ft, resultado en psi y C publicado por manguera: {LAWS["hose.friction"].sources.map(name).join(" · ")}.</dd>
    <dt>Desnivel</dt>
    <dd>
      {method.psiPerMeterOfHeight.toFixed(method.source ? 1 : 3)} psi por metro ·
      {method.source ? `${name(method.source)}, p. 44 (regla de entrenamiento)` : "hidrostática: 0.434 psi por pie de agua"}.
    </dd>
    <dt>Accesorios</dt>
    <dd>
      {#if method.fittingLossPsi}
        {method.fittingLossPsi.adapter} psi por accesorio, fija · {method.source ? `${name(method.source)}, p. 45` : ""} (aproximación de entrenamiento).
      {:else if method.fittingStep}
        Sin una curva medida. Hasta {method.fittingStep.aboveGpm} gpm no restan; por encima, {method.fittingStep.lossPsi} psi: {name(method.fittingStep.source)}, p. 1, «Appliances + 10 psi > 350 gpm». Es una convención de entrenamiento, no una medición, y contar una reducción o una válvula como «appliance» es criterio del simulador.
      {/if}
    </dd>
    <dt>Válvula a medio abrir</dt>
    <dd>Modelo de enseñanza, no una curva medida: la pérdida crece con el cuadrado del caudal y al cerrar el paso.</dd>
    <dt>Pitón automático</dt>
    <dd>Modelo ideal: mantiene su presión entre su caudal mínimo y máximo; fuera de ahí se porta como un orificio fijo.</dd>
  </dl>
  <h4>Documentos</h4>
  <ul>
    {#each cited as id (id)}
      {@const s = SOURCES[id]}
      <li>
        {#if "url" in s}<a href={s.url} target="_blank" rel="noopener">{s.title}</a>{:else}{s.title}{/if} · {s.publisher}, {s.published}
      </li>
    {/each}
  </ul>
  <p><a href={resolve("/acerca-de") + "#metodos"}>Ver todos los métodos y fuentes</a></p>

<style>
  dl { margin: 0; }
  dt { display: flex; justify-content: space-between; gap: 12px; margin-top: 12px; font-weight: 700; }
  dt:first-child { margin-top: 0; }
  dd { margin: 2px 0 0; font-size: 16px; line-height: 1.3; }
  p { margin: 0 0 10px; }
  h4 { margin: 16px 0 6px; font-size: 17px; }
  ul { display: grid; gap: 6px; margin: 0 0 12px; padding-left: 20px; font-size: 16px; line-height: 1.3; }
  a { color: inherit; text-underline-offset: 3px; }
  p a { display: inline-flex; align-items: center; min-height: 44px; font-weight: 600; }
</style>

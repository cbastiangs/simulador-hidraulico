<script lang="ts">
  import { resolve } from "$app/paths";
  import Calculator from "$lib/components/guide/Calculator.svelte";
  import Guide from "$lib/components/guide/Guide.svelte";
</script>

<Guide path="/calculadora" title="Calculadora de presión de bomba y pérdida por fricción" lead="Elige la línea y mira qué presión tiene que dar la bomba para que el pitón trabaje como fue hecho.">
  <Calculator />
  <h2>Qué calcula</h2>
  <p>Una línea de una sola manguera, desde la bomba hasta el pitón, con el pitón a su presión nominal. Suma tres cosas: lo que pide el <a href={resolve("/presion-de-bomba")}>pitón</a>, lo que se pierde por <a href={resolve("/perdida-por-friccion")}>fricción</a> y lo que cuesta la altura.</p>
  <p>Si tu tendida tiene un bifurco, dos medidas de manguera o varias descargas, ábrela en el <a href={resolve("/")}>simulador</a>: ahí el caudal sale de equilibrar toda la tendida.</p>
</Guide>

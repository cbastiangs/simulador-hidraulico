<script lang="ts" module>
  import { offers, type Feature } from "$lib/availability.ts";

  export type ManualSection = "lay" | "pump-panel" | "spatial" | "networks" | "fire" | "drills" | "glossary";

  type Topic = {
    title: string;
    body?: string;
    /** Abbreviations: the one we use, what it is, and the one in courses in English. */
    terms?: readonly (readonly [short: string, meaning: string, english: string])[];
    /** Shown only while this feature is offered. */
    needs?: Feature;
  };
  type Section = { id: ManualSection; label: string; needs?: Feature; topics: readonly Topic[] };

  const ALL_SECTIONS: readonly Section[] = [
    {
      id: "lay",
      label: "Tendida",
      topics: [
        {
          title: "La calle y la lista",
          body: "La lista sigue el agua, de la bomba al pitón. Toca una parte, en la lista o en la calle, para ver sus ajustes. «Agregar pieza» pone mangueras, bifurcos y pitones.",
        },
        {
          title: "Avisos y presión ideal",
          body: "Un triángulo ámbar marca lo que está mal, en la misma parte, y la lista dice qué falta: «94 psi, necesita 100». «Ideal» pone la bomba en la presión que pide el pitón; con varias líneas no aparece.",
        },
        {
          title: "Fricción C",
          body: "Cuánto frena una manguera: más alta, más fricción. La de 1½″ usa 24 y la de 2½″ usa 2. En los ajustes de la manguera puedes calcular la de las tuyas con una prueba en tu estación.",
        },
        {
          title: "Rayos X",
          body: "En «Vista». Dibuja la presión que queda en cada punto: la bajada inclinada es fricción y el escalón es un accesorio.",
        },
        {
          title: "Comparar tendidas",
          body: "En «Vista», «Guardar» recuerda la tendida de ahora. Cambia algo y cada tarjeta dice cuánto subió o bajó.",
        },
        {
          title: "Imprimir y compartir",
          body: "«Tabla de bomba» da la presión para las tendidas más usadas, por piso, y se imprime. «Compartir» envía esta tendida, o todas en un archivo.",
        },
        {
          title: "La tendida en 3D",
          needs: "street-3d",
          body: "«3D» muestra la misma tendida desde una esquina de la calle. Arrastra para girarla; con dos dedos o la rueda te acercas. Para llevar una manguera a un lado, abre su acople o su pitón y arrastra el punto, o cambia «Dirección». Eso no cambia el cálculo. Para comparar largos y alturas a escala, usa «Tendida».",
        },
        {
          title: "Golpe de ariete",
          needs: "water-hammer",
          body: "En el menú. Compara, con tu línea, cerrar el pitón de golpe (< 2L/a) y cerrarlo despacio (≥ 3 s).",
        },
      ],
    },
    {
      id: "pump-panel",
      label: "Panel de bomba",
      topics: [
        {
          title: "De dónde viene el agua",
          body: "En «Agua» eliges tanque, hidrante o piscina. El tanque se vacía según el caudal. Con hidrante o piscina, una bomba ideal pasa a ser la CX a rpm fijas, que sí tiene límites.",
        },
        {
          title: "Admisión",
          body: "La presión con que el agua entra a la bomba. Con hidrante, procura que no baje de 20 psi. Con piscina es vacío y se lee en inHg, pulgadas de mercurio.",
        },
        {
          title: "Gobernador o rpm fijas",
          body: "Con gobernador eliges la presión y la bomba busca las rpm. Con rpm fijas, la presión sube o baja cuando abres o cierras líneas.",
        },
        {
          title: "Palancas de las salidas",
          body: "Arriba está abierta. A medio cerrar le quita presión a esa línea, útil cuando otra más larga exige más a la bomba.",
        },
      ],
    },
    {
      id: "spatial",
      needs: "scene",
      label: "Escena y Fuego",
      topics: [
        {
          title: "Ruteo con obstáculos y longitud finita",
          body: "Arrastra los vértices de la ruta por puertas abiertas. Si la longitud necesaria supera la manguera instalada en tu tendida, el tramo faltante aparece resaltado y puedes agregar paños de 15 o 30 m en un toque.",
        },
        {
          title: "Puertas y ventanas",
          body: "Toca cualquier puerta o ventana del plano, o su botón P o V en Corte 3D, para abrirla o cerrarla: afecta tanto el paso de manguera y chorro como la ventilación, la capa de humo y las curvas de fuego.",
        },
      ],
    },
    {
      id: "networks",
      needs: "networks",
      label: "Redes y torre",
      topics: [
        {
          title: "Relevo de bombas (2 camiones)",
          body: "Conecta Camión 1 (fuente), manguera de gran diámetro y Camión 2 (ataque). Vigila la admisión de Camión 2 (< 20 psi aviso, < 0 psi colapso). Si la admisión supera la meta del gobernador, Camión 2 cae a ralentí en «Paso directo»: una bomba centrífuga no puede bajar la presión con que le entra el agua.",
        },
        {
          title: "Siamesa y líneas paralelas",
          body: "Compara líneas iguales o desiguales que llegan a un monitor por una siamesa (ideal, Humat paso directo o con clapeta). Dos mangueras iguales en paralelo reducen la fricción a un cuarto.",
        },
        {
          title: "Columna húmeda, conexión de bomberos y PRV",
          body: "Dos bombas alimentan la conexión de bomberos (FDC) de un edificio, con válvula de retención y una válvula reductora de presión (PRV) en el piso. En la tubería de acero, la C de Hazen–Williams va al revés que la de las mangueras: más alta, menos fricción (120 húmeda, 100 seca).",
        },
        {
          title: "PLT-11, plataforma aérea HT3S-85",
          body: "Verifica la placa de carga por ángulo, la altura hidrostática y el límite estructural lateral del monitor (2000 gpm paralelo ≤ 10°, 1500 gpm lateral) basándose únicamente en las placas fotografiadas.",
        },
      ],
    },
    {
      id: "fire",
      needs: "scene",
      label: "Fuego",
      topics: [
        {
          title: "Eficiencia térmica (η)",
          body: "La parte de la capacidad de enfriamiento del agua que se aprovecha. No existe una η universal en incendios reales: tú eliges el supuesto (5–40 %) y el mapa muestra qué caudal iguala la potencia del fuego (HRR). Sirve para comparar; no predice extinción ni seguridad de ingreso.",
        },
        {
          title: "Control de puerta y autonomía de tanque",
          body: "Cerrar o abrir puerta o ventana muestra el cambio entre incendio controlado por combustible y limitado por ventilación. Si el tanque se vacía sin hidrante, la temperatura rebota.",
        },
      ],
    },
    {
      id: "drills",
      needs: "drills",
      label: "Simulacros",
      topics: [
        {
          title: "Simulacros y Caja negra",
          body: "La radio te da el síntoma y tú buscas la causa: hay fallas quietas y misiones con eventos en vivo. Si te atascas, pide la pista. Al pausar puedes recorrer la Caja negra segundo a segundo. Los simulacros nunca sobrescriben tu tendida guardada.",
        },
      ],
    },
    {
      id: "glossary",
      label: "Glosario",
      topics: [
        {
          title: "Siglas",
          body: "Las del manual CGBVP. Entre paréntesis, las de los cursos en inglés.",
          terms: [
            ["PB", "presión de la bomba", "PDP"],
            ["PP", "presión en el pitón", "NP"],
            ["PF", "pérdida por fricción", "FL"],
            ["PE", "presión por altura", "EP"],
            ["PS", "pérdida en accesorios", "AL"],
          ],
        },
        {
          title: "Los dos métodos",
          body: "El modelo base cuenta 1.42 psi por metro de altura, y 10 psi por accesorio solo si pasan más de 350 gpm. El manual CGBVP 2019 cuenta 1.5 psi por metro y siempre 5 psi por accesorio.",
        },
      ],
    },
  ];
  const shown = (x: { needs?: Feature }) => !x.needs || offers(x.needs);
  const SECTIONS = ALL_SECTIONS.filter(shown).map((s) => ({ ...s, topics: s.topics.filter(shown) }));

  /** Lower case and without accents, so «friccion» finds «Fricción». */
  const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const textOf = (s: Section, t: Topic) => plain([s.label, t.title, t.body, ...(t.terms ?? []).flat()].join(" "));
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "./drawer/Icon.svelte";

  // `Manual` (UX.md §6), a page of the ☰ menu: one list of topics, each opens
  // in place. Searching shows only the topics that match, opened.
  let { at = null }: {
    /** Opened from a screen's own help: the section whose first topic starts open. */
    at?: ManualSection | null;
  } = $props();

  let query = $state("");
  let opened = $state<string | null>(untrack(() => SECTIONS.find((s) => s.id === at)?.topics[0]?.title ?? null));
  const words = $derived(plain(query).split(/\s+/).filter(Boolean));
  const found = $derived(
    SECTIONS.map((s) => ({ ...s, topics: s.topics.filter((t) => words.every((w) => textOf(s, t).includes(w))) })).filter((s) => s.topics.length),
  );
  const count = $derived(found.reduce((n, s) => n + s.topics.length, 0));
  /** A topic near the bottom opens past the edge: bring its text up, and keep its title in view. */
  const reveal = (node: HTMLElement) => {
    requestAnimationFrame(() => {
      node.scrollIntoView({ block: "nearest" });
      node.previousElementSibling?.scrollIntoView({ block: "nearest" });
    });
  };
</script>

{#snippet text(t: Topic)}
    {#if t.body}<p>{t.body}</p>{/if}
    {#if t.terms}
      <dl>
        {#each t.terms as [short, meaning, english] (short)}<div><dt>{short}</dt><dd>{meaning} <span>({english})</span></dd></div>{/each}
      </dl>
    {/if}
{/snippet}

<div class="manual">
  <input type="search" placeholder="Buscar" aria-label="Buscar en el manual" autocomplete="off" bind:value={query} />
  <p class="sr-only" role="status">{words.length ? (count === 1 ? "1 tema" : `${count} temas`) : ""}</p>
  {#each found as s (s.id)}
    <h3>{s.label}</h3>
    {#each s.topics as t, i (t.title)}
      {#if words.length}
        <h4>{t.title}</h4>
        <div class="text">{@render text(t)}</div>
      {:else}
        {@const on = opened === t.title}
        <button type="button" aria-expanded={on} aria-controls={on ? `manual-${s.id}-${i}` : undefined} onclick={() => (opened = on ? null : t.title)}>
          {t.title} <Icon name={on ? "up" : "down"} size={20} />
        </button>
        {#if on}<div class="text" id={`manual-${s.id}-${i}`} use:reveal>{@render text(t)}</div>{/if}
      {/if}
    {/each}
  {:else}
    <p class="none">Nada con «{query.trim()}». Prueba con otra palabra.</p>
  {/each}
</div>

<style>
  input { box-sizing: border-box; width: 100%; height: 46px; padding: 0 12px; border: 3px solid var(--street-ink); border-radius: 4px; background: var(--street-sign); color: inherit; font-family: inherit; font-size: 17px; font-weight: 500; }
  input::placeholder { color: inherit; opacity: 0.65; }
  input:focus-visible { outline: 3px solid var(--street-water); outline-offset: 2px; }
  h3 { margin: 8px 0 0; padding-top: 8px; border-top: 2.5px solid var(--street-ink); font-size: 14px; font-weight: 600; }
  button, h4 { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; min-height: 44px; margin: 0; padding: 0; border: 0; background: none; color: inherit; font-family: inherit; font-size: 18px; font-weight: 600; text-align: left; }
  button { cursor: pointer; }
  .text { padding: 0 20px 12px 0; font-size: 17px; line-height: 1.35; font-weight: 500; }
  p { margin: 0; }
  dl { display: grid; gap: 4px; margin: 8px 0 0; }
  dl div { display: flex; gap: 10px; }
  dt { flex: 0 0 30px; font-weight: 700; }
  dd { margin: 0; }
  dd span { white-space: nowrap; }
  .none { margin-top: 14px; font-size: 17px; font-weight: 500; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>

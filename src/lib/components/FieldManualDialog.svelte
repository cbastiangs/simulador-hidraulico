<script lang="ts">
  import { resolve } from "$app/paths";
  import { offers, type Feature } from "$lib/availability.ts";

  export type ManualSection =
    | "lay"
    | "pump-panel"
    | "spatial"
    | "networks"
    | "fire"
    | "academy"
    | "glossary";

  type ManualEntry = {
    title: string;
    body: string;
    note?: string;
    /** Shown only while this feature is offered. */
    needs?: Feature;
  };

  type SectionDef = {
    id: ManualSection;
    label: string;
    intro: string;
    needs?: Feature;
    entries: readonly ManualEntry[];
  };

  const ALL_SECTIONS: readonly SectionDef[] = [
    {
      id: "lay",
      label: "Tendida",
      intro: "Arma la tendida desde la descarga hasta el pitón. La presión de bomba manda y el caudal es siempre un resultado resuelto por las leyes físicas.",
      entries: [
        {
          title: "La calle y la lista",
          body: "La lista sigue el agua de la bomba al pitón. Toca una parte, en la lista o en la calle, para abrir sus ajustes. «Agregar pieza» pone mangueras, bifurcos y pitones.",
          note: "El dibujo arranca a escala física 1:1 real. En «Vista», «Equipo grande» agranda camión y mangueras en tendidas largas, y «Altura al doble» estira el dibujo hacia arriba; ninguno cambia el cálculo.",
        },
        {
          title: "La tendida en 3D",
          body: "La pestaña «3D» muestra la misma tendida desde una esquina de la calle. Arrastra para girarla; con dos dedos o la rueda te acercas. Para llevar una manguera a un lado, abre su acople o su pitón y arrastra el punto, o cambia «Dirección» en la lista.",
          note: "Hacia dónde va una manguera en el suelo no cambia el cálculo. Para comparar largos y alturas a escala, usa «Tendida».",
        },
        {
          title: "Golpe de ariete al cerrar el pitón",
          needs: "water-hammer",
          body: "Desde el menú ☰ puedes abrir el osciloscopio 1D (MOC) precargado con tu línea actual para comparar cierre brusco (< 2L/a) frente a cierre controlado (≥ 3 s).",
        },
        {
          title: "Rayos X (Línea piezométrica · HGL)",
          body: "En «Vista». Dibuja la energía disponible a lo largo de la manguera: cada bajada inclinada es pérdida por fricción (FL) y cada escalón vertical es un accesorio o válvula. Si la línea cae por debajo de un punto alto, el tramo se colapsa.",
        },
        {
          title: "Comparar",
          body: "En «Vista», «Guardar» conserva la tendida de ahora. Al cambiar diámetro, largo o presión, cada tarjeta dice cuánto cambió y la línea de abajo cuánto más lejos llega el chorro.",
        },
        {
          title: "Calibrar C",
          body: "En «Fricción C» de cada manguera, calcula el coeficiente real de tus mangueras a partir de una prueba de caudal en estación.",
        },
      ],
    },
    {
      id: "pump-panel",
      label: "Panel de bomba",
      intro: "Sigue el flujo real del agua de izquierda a derecha: fuente, admisión, descarga y salidas. Toca un manómetro para abrir su parte en la lista; la lista tiene los mismos mandos.",
      entries: [
        {
          title: "1. Agua (tanque, hidrante o piscina)",
          body: "Abre «Agua», la primera fila de la lista, y elige la fuente; debajo quedan solo sus ajustes. Tanque modela el volumen a bordo y su autonomía al caudal actual. Hidrante suma presión positiva de red (1 línea, 2 líneas o siamesa). Piscina modela aspiración en vacío (Waterous F-2093, 250–1000 gpm).",
          note: "Al conectar hidrante o piscina sobre una bomba ideal se activa automáticamente la curva Waterous CX para poder calcular la admisión y el techo real.",
        },
        {
          title: "2. Admisión compuesta (vacío o presión)",
          body: "Lecturas positivas muestran presión residual de hidrante; lecturas negativas en inHg muestran vacío al aspirar de piscina. Mantener ≥ 20 psi residual en hidrante evita colapsar la línea de abastecimiento.",
        },
        {
          title: "3. Gobernador vs. RPM fijas",
          body: "Se elige en «Bomba». En Gobernador fijas la presión de descarga objetivo y la bomba varía las RPM hasta su tope (curva CX). En RPM fijas la velocidad queda constante y la presión sube o baja cuando abres o cierras líneas.",
        },
        {
          title: "4. Válvulas de las salidas (0–100 %)",
          body: "Cada salida de camión (M11-5 o Genérico) tiene su palanca: arriba está abierta. Medio cerrada le da menos presión a una línea corta mientras una larga exige más a la bomba. Si deja al pitón sin caudal, su botón se pone ámbar.",
        },
      ],
    },
    {
      id: "spatial",
      needs: "scene",
      label: "Escena y Fuego",
      intro: "Unifica Planta 2D, Corte 3D y Curvas de fuego sobre el mismo edificio y el mismo caudal resuelto de tu tendida: puertas, ventanas, dimensiones y ruta permanecen sincronizadas al cambiar de sub-vista.",
      entries: [
        {
          title: "Ruteo con obstáculos y longitud finita",
          body: "Arrastra los vértices de la ruta por puertas abiertas. Si la longitud necesaria supera la manguera instalada en tu tendida, el tramo faltante aparece resaltado y puedes agregar paños de 15 o 30 m en un toque.",
        },
        {
          title: "Puertas y ventanas acopladas en vivo",
          body: "Toca cualquier puerta o ventana del plano, o su botón P o V en Corte 3D, para abrirla o cerrarla: afecta tanto el paso de manguera/chorro como la ventilación, la capa de humo y las curvas HRR en Curvas de fuego.",
        },
      ],
    },
    {
      id: "networks",
      needs: "networks",
      label: "Redes y torre",
      intro: "Toca el nombre de la tendida y elige «Redes y torre». Tu tendida principal queda guardada (vuelves con «Volver a mi tendida»). Impulsados por el solucionador de redes GGA y las placas de carga PLT-11.",
      entries: [
        {
          title: "Relevo de bombas (2 camiones)",
          body: "Conecta Camión 1 (fuente) → LDH (simple o doble paralela) → Camión 2 (ataque). Vigila la admisión de Camión 2 (< 20 psi aviso, < 0 psi colapso). Si la admisión supera la meta del gobernador, Camión 2 cae a ralentí en «Paso directo» porque una bomba centrífuga no puede reducir presión por debajo de su entrada.",
        },
        {
          title: "Siamesa / líneas paralelas",
          body: "Compara líneas iguales o desiguales convergiendo hacia un monitor a través de una siamesa (ideal, Humat paso directo o con clapeta). Dos mangueras iguales en paralelo reducen la fricción a un cuarto.",
        },
        {
          title: "Columna húmeda · FDC y válvula PRV",
          body: "Simula dos bombas alimentando una FDC hacia un montante de acero (Hazen–Williams, C = 120 húmeda / 100 seca) con protección de válvula de retención y PRV reguladora de piso.",
        },
        {
          title: "PLT-11 · Plataforma aérea HT3S-85",
          body: "Verifica la placa de carga por ángulo, la altura hidrostática y el límite estructural lateral del monitor (2000 gpm paralelo ≤ 10°, 1500 gpm lateral) basándose únicamente en las placas fotografiadas.",
        },
      ],
    },
    {
      id: "fire",
      needs: "scene",
      label: "Fuego",
      intro: "Modelo didáctico de compartimento en dos zonas (CFAST / Kawagoe–Huggett / MQH / NFPA 92) acoplado en vivo al caudal de tu tendida.",
      entries: [
        {
          title: "Eficiencia térmica explícita (η)",
          body: "No existe una η universal en incendios reales; tú eliges el supuesto (5–40 %) y el mapa Q vs. η muestra qué combinación de caudal y eficiencia iguala la potencia del fuego.",
          note: "Herramienta educativa para comparar tendencia térmica y caudal; no predice extinción garantizada ni seguridad de ingreso.",
        },
        {
          title: "Control de puerta y autonomía de tanque",
          body: "Cerrar o abrir puerta/ventana muestra el cambio entre incendio controlado por combustible y limitado por ventilación (flujo de aire). Si el tanque se vacía sin hidrante, la temperatura rebota.",
        },
      ],
    },
    {
      id: "academy",
      label: offers("drills") ? "Simulacros y tabla de bomba" : "Tabla de bomba",
      intro: "Presiones de referencia para imprimir, y paquetes para pasar tendidas a tu compañía.",
      entries: [
        {
          title: "Simulacros de diagnóstico y Caja negra",
          needs: "drills",
          body: "La radio te da el síntoma y tú buscas la causa: hay fallas quietas y misiones con eventos en vivo. Si te atascas, pide la pista. Al pausar puedes recorrer la Caja negra segundo a segundo. Los simulacros nunca sobrescriben tu tendida guardada.",
        },
        {
          title: "Tabla de bomba y paquetes",
          body: "En el menú ☰, «Tabla de bomba» compara lado a lado el modelo base y el Manual CGBVP 2019; puedes imprimirla o copiarla como CSV. «Paquetes de compañía» junta tus tendidas en un archivo .pack.json para pasarlas.",
        },
      ],
    },
    {
      id: "glossary",
      label: "Glosario",
      intro: "Siglas, símbolos y diferencias clave usadas en el simulador.",
      entries: [
        {
          title: "C (manguera) vs. C (Hazen–Williams)",
          body: "Son coeficientes distintos y en sentido inverso. En mangueras (FL = C·(Q/100)²·(L/100)), C más alto significa MÁS fricción (ej. 1½″ C = 24, 2½″ C = 2). En tuberías de acero Hazen–Williams (columnas), C más alto significa tubería MÁS lisa y MENOS fricción (C = 120 húmeda, 100 seca).",
        },
        {
          title: "PDP · NP · FL · EP · AL",
          body: "PDP: presión de descarga de bomba. NP: presión en pitón (boquilla). FL: pérdida por fricción en mangueras. EP: presión por desnivel/elevación (≈ 0,4335 psi/ft o 1,42 psi/m en modelo base). AL: pérdida/margen por accesorios.",
        },
        {
          title: "Modelo base vs. Manual CGBVP 2019",
          body: "Modelo base usa constantes físicas exactas (0,4335 psi/ft, regla de accesorios > 350 gpm = +10 psi). Manual CGBVP 2019 reproduce las reglas prácticas de enseñanza del manual (1,5 psi/m, 5 psi fijos por accesorio, reacción simplificada) para ver dónde coinciden o divergen.",
        },
        {
          title: "VAC / inHg",
          body: "VAC / inHg: presión negativa (vacío) en pulgadas de mercurio al aspirar de piscina (1 psi ≈ 2,04 inHg).",
        },
        {
          title: "PRV · FDC",
          needs: "networks",
          body: "PRV: válvula reductora de presión en columna. FDC: conexión siamesa de bomberos para presurizar la columna de un edificio.",
        },
        {
          title: "HRR · η · zᵢ",
          needs: "scene",
          body: "HRR: tasa de liberación de calor del incendio (kW o MW). η: fracción efectiva de la capacidad de enfriamiento del agua aprovechada sobre el gas caliente (supuesto explícito del usuario). zᵢ: altura de la interfaz de la capa de humo respecto al piso.",
        },
      ],
    },
  ];
  const shown = (x: { needs?: Feature }) => !x.needs || offers(x.needs);
  const SECTIONS = ALL_SECTIONS.filter(shown).map((s) => ({ ...s, entries: s.entries.filter(shown) }));

  let {
    open = false,
    initialSection = "lay",
    onClose,
  }: {
    open: boolean;
    initialSection?: ManualSection;
    onClose: () => void;
  } = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let activeSection = $state<ManualSection>("lay");
  let query = $state("");

  $effect(() => {
    if (open) {
      activeSection = initialSection;
      query = "";
      if (dialog && !dialog.open) dialog.showModal();
    } else if (dialog?.open) {
      dialog.close();
    }
  });

  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();

  const searchResults = $derived.by(() => {
    const q = norm(query.trim());
    if (!q) return null;
    const hits: { sectionLabel: string; entry: ManualEntry }[] = [];
    for (const sec of SECTIONS) {
      for (const entry of sec.entries) {
        const hay = norm(`${sec.label} ${entry.title} ${entry.body} ${entry.note ?? ""}`);
        if (hay.includes(q)) hits.push({ sectionLabel: sec.label, entry });
      }
    }
    return hits;
  });

  const currentSection = $derived(SECTIONS.find((s) => s.id === activeSection) ?? SECTIONS[0]);
</script>

<dialog
  bind:this={dialog}
  class="manual"
  aria-labelledby="manual-title"
  onclose={onClose}
  onclick={(e) => {
    if (e.target === dialog) onClose();
  }}
>
  <div class="box">
    <header class="head">
      <div>
        <span class="kicker">GUÍA DE CAMPO · EN LA APP</span>
        <h2 id="manual-title">Manual de uso y glosario</h2>
      </div>
      <button type="button" class="close" aria-label="Cerrar manual de uso" onclick={onClose}>×</button>
    </header>

    <label class="search">
      <span class="sr-only">Buscar en el manual y glosario</span>
      <input
        type="search"
        placeholder="Buscar tema o sigla (ej. gobernador, VAC, C, PRV, η, relevo)…"
        bind:value={query}
      />
    </label>

    {#if searchResults === null}
      <div class="tabs" role="tablist" aria-label="Secciones del manual">
        {#each SECTIONS as sec (sec.id)}
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === sec.id}
            class:on={activeSection === sec.id}
            onclick={() => (activeSection = sec.id)}
          >
            {sec.label}
          </button>
        {/each}
      </div>

      <div class="body">
        <p class="intro">{currentSection.intro}</p>
        <div class="cards">
          {#each currentSection.entries as entry (entry.title)}
            <article class="card">
              <h3>{entry.title}</h3>
              <p>{entry.body}</p>
              {#if entry.note}
                <p class="note">{entry.note}</p>
              {/if}
            </article>
          {/each}
        </div>
      </div>
    {:else}
      <div class="body">
        {#if searchResults.length === 0}
          <p class="empty" role="status">Sin coincidencias para «{query.trim()}». Prueba con otra palabra o limpia la búsqueda.</p>
        {:else}
          <p class="intro">{searchResults.length} {searchResults.length === 1 ? "resultado" : "resultados"} para «{query.trim()}»:</p>
          <div class="cards">
            {#each searchResults as hit (`${hit.sectionLabel}:${hit.entry.title}`)}
              <article class="card">
                <span class="hit-sec">{hit.sectionLabel}</span>
                <h3>{hit.entry.title}</h3>
                <p>{hit.entry.body}</p>
                {#if hit.entry.note}
                  <p class="note">{hit.entry.note}</p>
                {/if}
              </article>
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    <footer class="foot">
      <a href={resolve("/acerca-de")}>Ver métodos, fórmulas y fuentes completas →</a>
      <button type="button" class="done" onclick={onClose}>Cerrar</button>
    </footer>
  </div>
</dialog>

<style>
  dialog.manual {
    width: min(760px, calc(100% - 20px));
    max-height: calc(100dvh - 24px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--surface);
    color: var(--ink);
  }
  dialog.manual::backdrop { background: rgba(6, 10, 16, 0.6); }
  .box {
    display: grid;
    grid-template-rows: auto auto auto minmax(0, 1fr) auto;
    gap: 10px;
    padding: 16px;
    max-height: calc(100dvh - 28px);
    box-sizing: border-box;
  }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
  .kicker { font-size: 10.5px; font-weight: 750; letter-spacing: 0.08em; color: var(--accent); }
  h2 { margin: 2px 0 0; font-size: 19px; color: var(--ink); }
  .close {
    min-width: 44px;
    min-height: 44px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface-2);
    color: var(--ink);
    font-size: 20px;
    cursor: pointer;
  }
  .search { display: block; }
  .search input {
    width: 100%;
    min-height: 44px;
    padding: 8px 12px;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
    box-sizing: border-box;
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    padding-bottom: 4px;
    border-bottom: 1px solid var(--line);
  }
  .tabs button {
    min-height: 44px;
    padding: 0 11px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface-2);
    color: var(--muted);
    font: inherit;
    font-size: 13px;
    font-weight: 650;
    cursor: pointer;
  }
  .tabs button.on {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
  }
  .body {
    overflow: auto;
    display: grid;
    align-content: start;
    gap: 10px;
    padding-right: 2px;
  }
  .intro { margin: 0; font-size: 13.5px; line-height: 1.45; color: var(--muted); }
  .cards { display: grid; gap: 8px; }
  .card {
    display: grid;
    gap: 5px;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface-2);
  }
  .hit-sec {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--accent);
  }
  .card h3 { margin: 0; font-size: 14.5px; color: var(--ink); }
  .card p { margin: 0; font-size: 13.5px; line-height: 1.5; color: var(--ink); }
  .card .note {
    font-size: 12.5px;
    color: var(--muted);
    border-left: 3px solid var(--accent);
    padding-left: 8px;
  }
  .empty { margin: 12px 0; font-size: 14px; color: var(--muted); }
  .foot {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }
  .foot a { font-size: 13px; font-weight: 650; color: var(--accent); text-decoration: none; min-height: 44px; display: inline-flex; align-items: center; }
  .foot a:hover { text-decoration: underline; }
  .done {
    min-height: 44px;
    padding: 0 16px;
    border: 1px solid var(--accent);
    border-radius: 8px;
    background: var(--accent);
    color: #fff;
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
</style>

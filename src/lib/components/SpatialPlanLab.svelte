<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { streamReach } from "$hydraulics/reach.ts";
  import type { LineData } from "$hydraulics/scenario.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import type { BranchPath } from "../../model/line.ts";
  import type { Intent } from "../../model/commands/intents.ts";
  import { compareNfaFireFlow } from "../../extinguishment/fire-flow.ts";
  import { simulateCompartmentFire } from "../../extinguishment/compartment.ts";
  import { lazyComponent } from "$lib/lazy.svelte.ts";

  const spatial3DView = lazyComponent(() => import("./Spatial3DView.svelte"));
  import {
    SPATIAL_PRESETS,
    barrierSegments,
    evaluateHoseRoute,
    fireFloor,
    fireRoomVents,
    pointOnWall,
    raycastStreamReach,
    type Point3D,
    type SpatialPresetId,
  } from "../../model/spatial.ts";
  import {
    loadSpatialScenePreset,
    resetSpatialRoute,
    sceneSession,
    toggleSpatialOpening,
  } from "../../state/session.svelte.ts";

  // 2D Spatial Fireground & Obstacle-Aware Hose Deployment (Act III.1b).
  // Live-coupled to the active hydraulic lay: adding hose or changing diameter/elevation
  // dispatches real Intents into the Workspace (with full undo/redo and live re-solve).
  let {
    line,
    path,
    result,
    mode = "plan",
    onIntent,
    onOpenFireLab,
    onOpenManual,
  }: {
    line: LineData;
    path: BranchPath;
    result: SeriesResult;
    mode?: "plan" | "3d";
    onIntent: (intent: Intent) => void;
    onOpenFireLab?: () => void;
    onOpenManual?: () => void;
  } = $props();

  const presetId = $derived(sceneSession.presetId);
  const walls = $derived(sceneSession.walls);
  const waypoints = $derived(sceneSession.waypoints);
  let selectedIdx = $state<number | null>(null);

  $effect(() => {
    if (mode === "3d") spatial3DView.load();
  });
  const aimDeg = $derived(sceneSession.aimDeg);
  const involvedPct = $derived(sceneSession.involvedPct);

  // NFA Estimate -> Reveal -> Adjust practice state (PLAN-fire-flow-training.md §3)
  let estimateMode = $state(false);
  let guessAreaText = $state("");
  let guessFlowText = $state("");
  let revealed = $state(false);

  // Offline real-district pre-plan image underlay (in-memory only, zero storage keys)
  let underlayUrl = $state<string | null>(null);
  let underlayWidthM = $state(18);
  let underlayOpacity = $state(0.42);
  let fileInput: HTMLInputElement | undefined = $state();

  const preset = $derived(SPATIAL_PRESETS[presetId]);
  const fireRoom = $derived(preset.rooms.find((r) => r.id === preset.fireRoomId) ?? preset.rooms[0]);

  function loadPreset(id: SpatialPresetId) {
    loadSpatialScenePreset(id);
    selectedIdx = null;
    revealed = false;
    guessAreaText = "";
    guessFlowText = "";
  }

  function resetRoute() {
    resetSpatialRoute();
    selectedIdx = null;
  }

  function toggleOpening(wallId: string, openingId: string) {
    toggleSpatialOpening(wallId, openingId);
  }

  // Active hydraulic lay measurements
  const installedLengthM = $derived(line.sections.reduce((sum, s) => sum + s.lengthM, 0));
  const currentEndElevationM = $derived(line.sections.at(-1)?.endElevationM ?? 0);
  const deliveredFlowGpm = $derived(result.state === "flowing" ? result.flowGpm : 0);
  const nozzlePsi = $derived(result.nozzlePressurePsi ?? 0);
  const hydraulicReach = $derived(streamReach(line.nozzle, deliveredFlowGpm, nozzlePsi));
  const planMaxReachM = $derived(
    result.state === "flowing"
      ? (hydraulicReach.angleProjectionM ?? hydraulicReach.referenceM ?? Math.min(20, 4 + deliveredFlowGpm * 0.08))
      : 0,
  );

  // Exact obstacle-aware hose route evaluation
  const route = $derived(
    evaluateHoseRoute({
      waypoints,
      installedLengthM,
      walls,
    }),
  );

  const nozzlePt = $derived(waypoints[waypoints.length - 1] ?? { x: preset.truck.outletX, y: preset.truck.outletY, z: 0 });
  const streamRay = $derived(
    raycastStreamReach({
      origin: nozzlePt,
      aimDeg,
      maxReachM: route.valid && result.state === "flowing" ? planMaxReachM : 0,
      walls,
    }),
  );

  // Live two-zone compartment fire snapshot for the fire room, driven by shared session & floorplan doors/windows
  const roomVents = $derived(fireRoomVents(walls));
  const firePreview = $derived(
    simulateCompartmentFire({
      room: {
        lengthM: sceneSession.lengthM,
        widthM: sceneSession.widthM,
        heightM: sceneSession.heightM,
        wallMaterial: sceneSession.wallMaterial,
      },
      vents: roomVents,
      fire: {
        growthId: sceneSession.growthId,
        peakHrrKw: sceneSession.peakHrrKw,
        initialHrrKw: 35,
      },
      attack: {
        startSec: sceneSession.attackStartSec,
        deliveredFlowGpm: route.valid ? deliveredFlowGpm : 0,
        etaHeat: {
          value: sceneSession.etaPct / 100,
          basis: "assumed",
          rationale: `Supuesto compartido en Escena y Fuego (${sceneSession.etaPct} %)`,
        },
        tankCapacityGal: null,
      },
      durationSec: 180,
      dtSec: 0.5,
      sampleIntervalSec: 10,
    }),
  );
  const fireAt180 = $derived(firePreview.samples[firePreview.samples.length - 1]);

  // NFA room fire-flow comparison (exact engine conversion)
  // One base for every view: the fire room's floor (MODEL.md `extinguish.fire-flow`).
  const floor = $derived(fireFloor(preset));
  const buildingFloorAreaM2 = $derived(floor.areaM2);
  // The involved share of that floor, drawn from the floor corner nearest the fire room.
  const involvedBox = $derived.by(() => {
    const room = preset.rooms.find((r) => r.id === preset.fireRoomId) ?? preset.rooms[0];
    const k = Math.sqrt(involvedPct / 100);
    const w = floor.widthM * k;
    const d = floor.depthM * k;
    const right = room.x + room.widthM / 2 >= floor.x + floor.widthM / 2;
    const bottom = room.y + room.depthM / 2 > floor.y + floor.depthM / 2;
    return { x: right ? floor.x + floor.widthM - w : floor.x, y: bottom ? floor.y + floor.depthM - d : floor.y, w, d };
  });
  const nfa = $derived(
    compareNfaFireFlow(
      { floorAreaM2: buildingFloorAreaM2, involvedFraction: involvedPct / 100 },
      deliveredFlowGpm,
    ),
  );
  const involvedAreaM2 = $derived(buildingFloorAreaM2 * (involvedPct / 100));

  // Real hydraulic Intent dispatchers
  const lastSection = $derived(line.sections[line.sections.length - 1]);
  const mainDiameterIn = $derived(line.sections[0]?.diameterIn ?? 1.5);

  function addHoseLength(deltaM: number) {
    if (!lastSection?.id) return;
    onIntent({
      kind: "set-section-length",
      line: path,
      sectionId: lastSection.id,
      lengthM: Math.min(300, Math.round((lastSection.lengthM + deltaM) * 10) / 10),
    });
  }

  function swapLineHoseSize(hoseSizeId: "1-1/2" | "2-1/2") {
    for (const s of line.sections) {
      if (s.id) onIntent({ kind: "set-section-hose", line: path, sectionId: s.id, hoseSizeId });
    }
  }

  function syncElevationToLay() {
    if (!lastSection?.id) return;
    onIntent({
      kind: "set-end-elevation",
      line: path,
      sectionId: lastSection.id,
      endElevationM: route.endElevationM,
    });
  }

  const elevationDiffers = $derived(Math.abs(route.endElevationM - currentEndElevationM) > 0.2);

  // Waypoint editing (drag, insert corner, delete corner)
  let svgEl: SVGSVGElement | undefined = $state();
  let draggingIdx = $state<number | null>(null);

  function clientToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    if (!svgEl) return null;
    const ctm = svgEl.getScreenCTM();
    if (!ctm) return null;
    const pt = svgEl.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const local = pt.matrixTransform(ctm.inverse());
    return {
      x: Math.max(0.5, Math.min(preset.worldWidthM - 0.5, Math.round(local.x * 5) / 5)),
      y: Math.max(0.5, Math.min(preset.worldDepthM - 0.5, Math.round(local.y * 5) / 5)),
    };
  }

  function startDrag(idx: number, e: PointerEvent) {
    if (idx === 0) return; // Outlet anchored at truck discharge
    e.stopPropagation();
    draggingIdx = idx;
    selectedIdx = idx;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  function moveDrag(e: PointerEvent) {
    if (draggingIdx === null) return;
    const p = clientToWorld(e.clientX, e.clientY);
    if (!p) return;
    const idx = draggingIdx;
    // Preserve stairwell floor elevation if inside an upper-floor room
    const inRoom = preset.rooms.find(
      (r) => p.x >= r.x && p.x <= r.x + r.widthM && p.y >= r.y && p.y <= r.y + r.depthM,
    );
    const z = inRoom ? inRoom.floorZ : waypoints[idx].z;
    sceneSession.waypoints = waypoints.map((wp, i) => (i === idx ? { x: p.x, y: p.y, z } : wp));
  }

  function endDrag() {
    draggingIdx = null;
  }

  function insertCornerOnSegment(segIdx: number) {
    const a = waypoints[segIdx];
    const b = waypoints[segIdx + 1];
    if (!a || !b) return;
    const mid: Point3D = {
      x: Math.round(((a.x + b.x) / 2) * 5) / 5,
      y: Math.round(((a.y + b.y) / 2) * 5) / 5,
      z: b.z,
    };
    const next = [...waypoints];
    next.splice(segIdx + 1, 0, mid);
    sceneSession.waypoints = next;
    selectedIdx = segIdx + 1;
  }

  function nudgeWaypoint(idx: number, dx: number, dy: number) {
    if (idx <= 0 || idx >= waypoints.length) return;
    const wp = waypoints[idx];
    const nx = Math.max(0.5, Math.min(preset.worldWidthM - 0.5, Math.round((wp.x + dx) * 5) / 5));
    const ny = Math.max(0.5, Math.min(preset.worldDepthM - 0.5, Math.round((wp.y + dy) * 5) / 5));
    const inRoom = preset.rooms.find(
      (r) => nx >= r.x && nx <= r.x + r.widthM && ny >= r.y && ny <= r.y + r.depthM,
    );
    const nz = inRoom ? inRoom.floorZ : wp.z;
    sceneSession.waypoints = waypoints.map((p, i) => (i === idx ? { x: nx, y: ny, z: nz } : p));
  }

  function removeSelectedCorner() {
    if (selectedIdx === null || selectedIdx <= 0 || selectedIdx >= waypoints.length - 1) return;
    const next = waypoints.filter((_, i) => i !== selectedIdx);
    sceneSession.waypoints = next;
    selectedIdx = null;
  }

  function onUnderlayFile(file?: File) {
    if (!file) return;
    if (underlayUrl) URL.revokeObjectURL(underlayUrl);
    underlayUrl = URL.createObjectURL(file);
    if (fileInput) fileInput.value = "";
  }

  function clearUnderlay() {
    if (underlayUrl) URL.revokeObjectURL(underlayUrl);
    underlayUrl = null;
  }

  $effect(() => () => {
    if (underlayUrl) URL.revokeObjectURL(underlayUrl);
  });

  const solidBars = $derived(barrierSegments(walls, "hose"));
  const installedPts = $derived(route.installedPolyline.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" "));
  const shortagePts = $derived(route.shortagePolyline.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" "));

  const gridX = $derived(Array.from({ length: Math.floor(preset.worldWidthM / 2) + 1 }, (_, i) => i * 2));
  const gridY = $derived(Array.from({ length: Math.floor(preset.worldDepthM / 2) + 1 }, (_, i) => i * 2));

  // Stream spray cone polygon in plan view
  const streamConePts = $derived.by(() => {
    if (streamRay.distanceM <= 0.1) return "";
    const rad = (aimDeg * Math.PI) / 180;
    const halfSpread = ((line.nozzle.design === "fog" ? 6 + line.nozzle.pattern * 22 : 4) * Math.PI) / 180;
    const d = streamRay.distanceM;
    const x1 = nozzlePt.x + Math.cos(rad - halfSpread) * d;
    const y1 = nozzlePt.y + Math.sin(rad - halfSpread) * d;
    const x2 = nozzlePt.x + Math.cos(rad + halfSpread) * d;
    const y2 = nozzlePt.y + Math.sin(rad + halfSpread) * d;
    return `${nozzlePt.x.toFixed(2)},${nozzlePt.y.toFixed(2)} ${x1.toFixed(2)},${y1.toFixed(2)} ${streamRay.end.x.toFixed(2)},${streamRay.end.y.toFixed(2)} ${x2.toFixed(2)},${y2.toFixed(2)}`;
  });

  const canDeleteCorner = $derived(selectedIdx !== null && selectedIdx > 0 && selectedIdx < waypoints.length - 1);
  const firstCrossing = $derived(route.crossings[0] ?? null);
  const showNfaResults = $derived(!estimateMode || revealed);
</script>

<section class="spatial-lab" aria-label="Planta 2D del edificio y tendido con obstáculos">
  <!-- Header & Preset Switcher -->
  <header class="head">
    <div class="title-col">
      <span class="badge">{mode === "3d" ? "CORTE 3D · (X, Y, Z) SINCRONIZADO" : "PLANTA 2D · (X, Y, Z) CON OBSTÁCULOS"}</span>
      <h2>{preset.name}</h2>
      <p class="sub">{preset.subtitle}</p>
    </div>
    <div class="preset-row" role="group" aria-label="Planos de edificio">
      {#each Object.values(SPATIAL_PRESETS) as p (p.id)}
        <button type="button" class="pill" class:on={presetId === p.id} onclick={() => loadPreset(p.id)}>
          {p.id === "casa-1piso" ? "Casa 1 piso" : p.id === "comercio-pasillos" ? "Comercio · pasillos" : "Edificio 2.º piso"}
        </button>
      {/each}
      {#if onOpenManual}
        <button type="button" class="pill" onclick={onOpenManual}>? Manual</button>
      {/if}
    </div>
  </header>

  <!-- Live Deployment Telemetry -->
  <div class="kpi-row" aria-live="polite">
    <div class="kpi" class:ok={route.shortageM <= 0.01} class:warn={route.shortageM > 0.01}>
      <span>Manguera · ruta vs. instalada</span>
      <strong>{u.l(route.routeLengthM, 1)} <small>/ {u.l(route.installedLengthM, 0)} {u.length}</small></strong>
      <em>
        {#if route.shortageM > 0.01}
          ⚠ Faltan {u.l(route.shortageM, 1)} {u.length} para llegar al pitón
        {:else}
          ✓ Holgura {u.l(route.slackM, 1)} {u.length} · doblar esquinas no inventa pérdidas
        {/if}
      </em>
    </div>

    <div class="kpi" class:ok={route.valid} class:danger={route.crossings.length > 0} class:warn={!route.valid && route.crossings.length === 0}>
      <span>Validación de despliegue</span>
      <strong>
        {#if route.valid}
          Despliegue libre
        {:else if firstCrossing?.kind === "closed-door"}
          Puerta cerrada
        {:else if route.crossings.length > 0}
          Cruza muro ({route.crossings.length})
        {:else}
          Manguera corta
        {/if}
      </strong>
      <em>
        {#if firstCrossing?.kind === "closed-door"}
          Toca la puerta en el plano para abrirla
        {:else if route.crossings.length > 0}
          Arrastra los puntos para rodear por una puerta abierta
        {:else if route.shortageM > 0.01}
          Agrega un paño abajo para recalcular fricción real
        {:else}
          Sin cruces · desnivel final +{u.l(route.endElevationM, 1)} {u.length}
        {/if}
      </em>
    </div>

    <div class="kpi">
      <span>Entrega real de tu línea</span>
      <strong>{u.q(deliveredFlowGpm, 0)} <small>{u.flow}</small></strong>
      <em>
        {#if result.state === "flowing"}
          {u.p(nozzlePsi, 0)} {u.pressure} en pitón · alcance planta {u.l(streamRay.distanceM, 1)} {u.length}
        {:else}
          Sin flujo activo en la tendida
        {/if}
      </em>
    </div>

    <div class="kpi" class:danger={fireAt180.flashoverRisk}>
      <span>Cuarto en fuego · {fireRoom.name.split(" ")[0]}</span>
      <strong>{Math.round(fireAt180.upperTempC)} <small>°C (3 min)</small></strong>
      <em>
        Techo vent. {(firePreview.summary.initialVentLimitKw / 1000).toFixed(2)} MW ·
        {#if onOpenFireLab}
          <button type="button" class="inline-link" onclick={onOpenFireLab}>Abrir Fuego →</button>
        {/if}
      </em>
    </div>
  </div>

  <!-- Actionable Recovery Banner (when short of hose or elevation differs) -->
  {#if route.shortageM > 0.01 || elevationDiffers}
    <div class="action-banner" role="status">
      {#if route.shortageM > 0.01}
        <span>La ruta exige <b>{u.l(route.shortageM, 1)} {u.length}</b> más que los {u.l(installedLengthM, 0)} {u.length} instalados.</span>
        <div class="banner-btns">
          <button type="button" class="act primary" onclick={() => addHoseLength(15)}>+ Agregar 15 m</button>
          <button type="button" class="act" onclick={() => addHoseLength(30)}>+ Agregar 30 m</button>
        </div>
      {:else if route.endElevationM > currentEndElevationM}
        <span>La ruta sube a <b>+{u.l(route.endElevationM, 1)} {u.length}</b> por escalera (tu tendida está en {u.l(currentEndElevationM, 1)} {u.length}).</span>
        <button type="button" class="act primary" onclick={syncElevationToLay}>
          Subir mi tendida a +{u.l(route.endElevationM, 1)} {u.length}
        </button>
      {:else}
        <!-- The lay is higher than this plan: lowering it is offered, never suggested. -->
        <span>Tu tendida sube a <b>{u.l(currentEndElevationM, 1)} {u.length}</b>, pero la ruta en este plano termina en +{u.l(route.endElevationM, 1)} {u.length}. El plano no cambia tu tendida.</span>
        <button type="button" class="act" onclick={syncElevationToLay}>
          Bajar mi tendida a +{u.l(route.endElevationM, 1)} {u.length}
        </button>
      {/if}
    </div>
  {/if}

  <!-- Main Stage: 3D Architectural Cutaway OR 2D Editable Floorplan -->
  {#if mode === "3d"}
    {#if spatial3DView.Component}
      <spatial3DView.Component
        {preset}
        {walls}
        {fireRoom}
        {route}
        {nozzlePt}
        streamEnd={streamRay.end}
        streamDistanceM={streamRay.distanceM}
        {deliveredFlowGpm}
        {mainDiameterIn}
        nozzleAimDeg={line.nozzle.aimDeg}
        nozzlePattern={line.nozzle.pattern}
        nozzleDesign={line.nozzle.design}
        smokeInterfaceM={fireAt180.interfaceHeightM}
        smokeTempC={fireAt180.upperTempC}
        actualHrrKw={fireAt180.actualHrrKw}
      />
    {:else if spatial3DView.error}
      <div class="lazy-err" role="status">
        <span>{spatial3DView.error}</span>
        <button type="button" onclick={() => spatial3DView.retry()}>Reintentar</button>
      </div>
    {:else}
      <p class="lazy-note" role="status">Cargando vista Corte 3D…</p>
    {/if}
  {:else}
  <!-- Main 2D Architectural Floorplan SVG -->
  <div class="plan-wrap">
    <svg
      bind:this={svgEl}
      class="plan-svg"
      viewBox={`0 0 ${preset.worldWidthM} ${preset.worldDepthM}`}
      role="application"
      aria-label="Plano 2D interactivo: arrastra los puntos de manguera y toca puertas o ventanas para abrirlas o cerrarlas"
      onpointermove={moveDrag}
      onpointerup={endDrag}
      onpointercancel={endDrag}
    >
      <defs>
        <pattern id="fire-hatch" width="0.7" height="0.7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="0.7" stroke="#f97316" stroke-width="0.16" opacity="0.55" />
        </pattern>
      </defs>

      <!-- Exterior ground -->
      <rect x="0" y="0" width={preset.worldWidthM} height={preset.worldDepthM} class="lot-bg" />

      <!-- Optional real-district pre-plan image underlay -->
      {#if underlayUrl}
        <image
          href={underlayUrl}
          x={(preset.worldWidthM - underlayWidthM) / 2}
          y="0.5"
          width={underlayWidthM}
          height={preset.worldDepthM - 1}
          preserveAspectRatio="xMidYMid meet"
          opacity={underlayOpacity}
        />
      {/if}

      <!-- 2 m architectural grid -->
      {#each gridX as gx (gx)}
        <line x1={gx} y1="0" x2={gx} y2={preset.worldDepthM} class="grid-line" />
      {/each}
      {#each gridY as gy (gy)}
        <line x1="0" y1={gy} x2={preset.worldWidthM} y2={gy} class="grid-line" />
      {/each}

      <!-- Street band -->
      <rect x="0" y={preset.streetY} width={preset.worldWidthM} height={preset.worldDepthM - preset.streetY} class="street" />
      <line x1="0" y1={preset.streetY} x2={preset.worldWidthM} y2={preset.streetY} class="curb" />
      <text x="0.6" y={preset.worldDepthM - 0.5} class="street-lbl">CALLE · NIVEL 0 m</text>

      <!-- Rooms -->
      {#each preset.rooms as rm (rm.id)}
        <rect
          x={rm.x}
          y={rm.y}
          width={rm.widthM}
          height={rm.depthM}
          class={rm.isFireRoom ? "room-fire" : "room-floor"}
        />
      {/each}
      <!-- Involved share of the floor: the same area the NFA figure below uses -->
      <rect x={involvedBox.x} y={involvedBox.y} width={involvedBox.w} height={involvedBox.d} fill="url(#fire-hatch)" class="involved-box" />
      {#each preset.rooms as rm (rm.id)}
        <text x={rm.x + rm.widthM / 2} y={rm.y + rm.depthM / 2 - 0.15} text-anchor="middle" class="room-lbl">
          {rm.name}
        </text>
        <text x={rm.x + rm.widthM / 2} y={rm.y + rm.depthM / 2 + 0.55} text-anchor="middle" class="room-dim">
          {rm.widthM} × {rm.depthM} m ({(rm.widthM * rm.depthM).toFixed(0)} m²)
        </text>
      {/each}

      <!-- Stairwells -->
      {#each preset.stairwells as st (st.id)}
        <g class="stair">
          <rect x={st.x} y={st.y} width={st.widthM} height={st.depthM} />
          {#each [0.2, 0.4, 0.6, 0.8] as frac}
            <line x1={st.x} y1={st.y + st.depthM * frac} x2={st.x + st.widthM} y2={st.y + st.depthM * frac} />
          {/each}
          <text x={st.x + st.widthM / 2} y={st.y + st.depthM / 2 + 0.18} text-anchor="middle" class="stair-lbl">
            {st.label}
          </text>
        </g>
      {/each}

      <!-- Hydrant -->
      <g transform={`translate(${preset.hydrant.x} ${preset.hydrant.y})`}>
        <circle r="0.48" class="hydrant-dot" />
        <text y="0.16" text-anchor="middle" class="hydrant-txt">H</text>
      </g>

      <!-- Spotted Fire Apparatus (Truck) -->
      <g transform={`translate(${preset.truck.x} ${preset.truck.y})`}>
        <rect x="-2.1" y="-1.0" width="4.2" height="2.0" rx="0.28" class="truck-body" />
        <rect x="1.2" y="-0.82" width="0.7" height="1.64" rx="0.14" class="truck-cab" />
        <text x="-0.3" y="0.18" text-anchor="middle" class="truck-txt">BOMBA</text>
      </g>

      <!-- Solid Wall Segments -->
      {#each solidBars as seg, i (i)}
        {#if seg.kind === "intact-wall"}
          <line x1={seg.a.x} y1={seg.a.y} x2={seg.b.x} y2={seg.b.y} class="wall-solid" />
        {/if}
      {/each}

      <!-- Interactive Doors & Windows (click/tap to toggle open/closed!) -->
      {#each walls as w (w.id)}
        {#each w.openings as o (o.id)}
          {@const pA = pointOnWall(w, o.tStart)}
          {@const pB = pointOnWall(w, o.tEnd)}
          {@const mx = (pA.x + pB.x) / 2}
          {@const my = (pA.y + pB.y) / 2}
          <g
            class="opening"
            role="button"
            tabindex="0"
            aria-label={`${o.label}: ${o.open ? "abierta" : "cerrada"}. Tocar para ${o.open ? "cerrar" : "abrir"}`}
            onclick={() => toggleOpening(w.id, o.id)}
            onkeydown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggleOpening(w.id, o.id);
              }
            }}
          >
            <title>{o.label} ({o.open ? "abierta" : "cerrada"}) — clic para cambiar</title>
            <!-- Wide touch hit area -->
            <line x1={pA.x} y1={pA.y} x2={pB.x} y2={pB.y} class="opening-hit" />
            {#if o.kind === "door"}
              <line x1={pA.x} y1={pA.y} x2={pB.x} y2={pB.y} class={o.open ? "door-open" : "door-closed"} />
            {:else}
              <line x1={pA.x} y1={pA.y} x2={pB.x} y2={pB.y} class={o.open ? "win-open" : "win-closed"} />
            {/if}
            <circle cx={mx} cy={my} r="0.34" class={o.open ? "op-badge open" : "op-badge shut"} />
            <text x={mx} y={my + 0.13} text-anchor="middle" class="op-txt">{o.kind === "door" ? "P" : "V"}</text>
          </g>
        {/each}
      {/each}

      <!-- Water Stream Raycast Cone -->
      {#if streamConePts}
        <polygon points={streamConePts} class="stream-cone" />
        <line x1={nozzlePt.x} y1={nozzlePt.y} x2={streamRay.end.x} y2={streamRay.end.y} class="stream-core" />
      {/if}

      <!-- Clickable Segment Hit Targets (click a hose segment to insert a corner waypoint) -->
      {#each waypoints.slice(0, -1) as wp, i (i)}
        {@const next = waypoints[i + 1]}
        <line
          x1={wp.x}
          y1={wp.y}
          x2={next.x}
          y2={next.y}
          class="seg-hit"
          role="button"
          tabindex="0"
          aria-label={`Insertar esquina en tramo ${i + 1}`}
          onclick={() => insertCornerOnSegment(i)}
          onkeydown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              insertCornerOnSegment(i);
            }
          }}
        >
          <title>Clic para añadir punto de giro aquí</title>
        </line>
      {/each}

      <!-- Installed Hose Polyline (solid) -->
      {#if installedPts}
        <polyline
          points={installedPts}
          class="hose-installed"
          class:flowing={deliveredFlowGpm > 0 && route.valid}
          class:blocked={route.crossings.length > 0}
          stroke-width={mainDiameterIn >= 2.5 ? 0.34 : 0.24}
        />
      {/if}

      <!-- Unreachable Shortage Polyline (dashed red) -->
      {#if shortagePts}
        <polyline points={shortagePts} class="hose-shortage" />
      {/if}

      <!-- Wall Crossing Alert Markers -->
      {#each route.crossings as c, i (i)}
        <g transform={`translate(${c.point.x} ${c.point.y})`} class="cross-mark">
          <circle r="0.46" />
          <text y="0.17" text-anchor="middle">×</text>
        </g>
      {/each}

      <!-- Waypoint & Nozzle Handles -->
      {#each waypoints as wp, i (i)}
        {@const isOutlet = i === 0}
        {@const isNozzle = i === waypoints.length - 1}
        <g
          class="wp"
          class:outlet={isOutlet}
          class:nozzle={isNozzle}
          class:sel={selectedIdx === i}
          transform={`translate(${wp.x} ${wp.y})`}
          role="slider"
          tabindex={isOutlet ? -1 : 0}
          aria-label={isOutlet ? "Salida de bomba" : isNozzle ? "Pitón: arrastrar para mover" : `Esquina ${i}: arrastrar para mover`}
          aria-valuenow={Math.round(wp.x)}
          onpointerdown={(e) => startDrag(i, e)}
          onclick={(e) => {
            e.stopPropagation();
            if (!isOutlet) selectedIdx = i;
          }}
          onkeydown={(e) => {
            if (isOutlet) return;
            if (e.key === "ArrowLeft") { e.preventDefault(); nudgeWaypoint(i, -0.5, 0); }
            else if (e.key === "ArrowRight") { e.preventDefault(); nudgeWaypoint(i, 0.5, 0); }
            else if (e.key === "ArrowUp") { e.preventDefault(); nudgeWaypoint(i, 0, -0.5); }
            else if (e.key === "ArrowDown") { e.preventDefault(); nudgeWaypoint(i, 0, 0.5); }
            else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectedIdx = i; }
          }}
        >
          <circle r="0.85" class="wp-hit" />
          <circle r={isNozzle ? 0.44 : isOutlet ? 0.34 : 0.32} class="wp-dot" />
          {#if isNozzle}
            <text y="-0.65" text-anchor="middle" class="nozzle-tag">
              Pitón{wp.z > 0 ? ` (+${wp.z} m)` : ""}
            </text>
          {/if}
        </g>
      {/each}

      <!-- Scale Bar (5 m) -->
      <g transform={`translate(${preset.worldWidthM - 5.8} ${preset.worldDepthM - 0.7})`}>
        <line x1="0" y1="0" x2="5" y2="0" class="scale-line" />
        <line x1="0" y1="-0.2" x2="0" y2="0.2" class="scale-line" />
        <line x1="5" y1="-0.2" x2="5" y2="0.2" class="scale-line" />
        <text x="2.5" y="-0.32" text-anchor="middle" class="scale-lbl">{u.l(5, 0)} {u.length}</text>
      </g>
    </svg>

    <p class="plan-hint">
      Arrastra el <b>Pitón</b> o las esquinas · toca un tramo para añadir un giro · toca los círculos <b>P</b> / <b>V</b> para abrir o cerrar puertas y ventanas.
    </p>
  </div>
  {/if}

  <!-- Bottom Control Cards: Route & Hose Actions | NFA Estimate/Reveal | Pre-Plan Underlay -->
  <div class="ctrl-grid">
    <section class="card">
      <h3>Maniobra en planta</h3>
      <div class="btn-row">
        <button type="button" class="btn" onclick={() => addHoseLength(15)}>+ 15 m manguera</button>
        <button type="button" class="btn" onclick={() => addHoseLength(30)}>+ 30 m manguera</button>
      </div>
      <div class="btn-row">
        <button type="button" class="btn" class:on={mainDiameterIn < 2} onclick={() => swapLineHoseSize("1-1/2")}>
          Usar 1½″
        </button>
        <button type="button" class="btn" class:on={mainDiameterIn >= 2.5} onclick={() => swapLineHoseSize("2-1/2")}>
          Usar 2½″
        </button>
      </div>
      <label class="slider-field">
        <span>Dirección del chorro en planta · <b>{aimDeg}°</b></span>
        <input type="range" min="-180" max="180" step="5" bind:value={sceneSession.aimDeg} />
      </label>
      <div class="btn-row">
        <button type="button" class="btn" disabled={!canDeleteCorner} onclick={removeSelectedCorner}>
          Quitar esquina
        </button>
        <button type="button" class="btn" onclick={resetRoute}>Restablecer ruta</button>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <h3>Área comprometida y NFA</h3>
        <button
          type="button"
          class="mini-toggle"
          class:on={estimateMode}
          onclick={() => {
            estimateMode = !estimateMode;
            revealed = false;
          }}
        >
          {estimateMode ? "Modo estimación" : "Cálculo libre"}
        </button>
      </div>

      <label class="slider-field">
        <span>Fracción comprometida del piso ({buildingFloorAreaM2.toFixed(0)} m²) · <b>{involvedPct} %</b></span>
        <input
          type="range"
          min="10"
          max="100"
          step="5"
          bind:value={sceneSession.involvedPct}
          oninput={() => (revealed = false)}
        />
      </label>

      {#if estimateMode && !revealed}
        <div class="guess-grid">
          <label class="num-field">
            <span>Tu área estimada (m²)</span>
            <input type="number" inputmode="decimal" min="0" step="1" placeholder="ej. 40" bind:value={guessAreaText} />
          </label>
          <label class="num-field">
            <span>Tu caudal NFA ({u.flow})</span>
            <input type="number" inputmode="decimal" min="0" step="10" placeholder="ej. 140" bind:value={guessFlowText} />
          </label>
        </div>
        <button type="button" class="btn primary" onclick={() => (revealed = true)}>
          Comprobar estimación NFA
        </button>
      {/if}

      {#if showNfaResults}
        <dl class="nfa-dl">
          <div>
            <dt>Área comprometida</dt>
            <dd>{involvedAreaM2.toFixed(1)} m² ({Math.round(nfa.involvedAreaFt2)} ft²)</dd>
          </div>
          <div>
            <dt>Ref. NFA (A<sub>ft²</sub>/3 × f)</dt>
            <dd>{u.q(nfa.requiredFlowGpm, 0)} {u.flow}</dd>
          </div>
          <div>
            <dt>Tu línea entregada</dt>
            <dd class:ok={nfa.coverageRatio !== null && nfa.coverageRatio >= 1} class:warn={nfa.coverageRatio !== null && nfa.coverageRatio < 1}>
              {u.q(deliveredFlowGpm, 0)} {u.flow} ({nfa.coverageRatio !== null ? `${Math.round(nfa.coverageRatio * 100)} %` : "—"})
            </dd>
          </div>
        </dl>
        {#if estimateMode && revealed}
          <p class="note">
            {#if guessFlowText.trim()}
              Tu estimación: <b>{guessFlowText} {u.flow}</b> vs. referencia NFA <b>{u.q(nfa.requiredFlowGpm, 0)} {u.flow}</b>.
            {/if}
            La convención NFA agrupa ataque, confinamiento y respaldo; no es una predicción de extinción.
          </p>
        {/if}
      {/if}
    </section>

    <section class="card">
      <h3>Plano real de tu jurisdicción (offline)</h3>
      <p class="note">
        Carga una foto o plano de un edificio real de tu compañía para practicar tendidos sobre él. No se sube a ningún servidor.
      </p>
      <input
        class="hidden-file"
        type="file"
        accept="image/*"
        bind:this={fileInput}
        onchange={(e) => onUnderlayFile(e.currentTarget.files?.[0])}
      />
      <div class="btn-row">
        <button type="button" class="btn" onclick={() => fileInput?.click()}>
          {underlayUrl ? "Cambiar imagen…" : "Cargar plano (imagen)"}
        </button>
        {#if underlayUrl}
          <button type="button" class="btn" onclick={clearUnderlay}>Quitar plano</button>
        {/if}
      </div>
      {#if underlayUrl}
        <label class="slider-field">
          <span>Escala · ancho real <b>{u.l(underlayWidthM, 0)} {u.length}</b></span>
          <input type="range" min="10" max="40" step="1" bind:value={underlayWidthM} />
        </label>
        <label class="slider-field">
          <span>Opacidad · <b>{Math.round(underlayOpacity * 100)} %</b></span>
          <input type="range" min="0.15" max="0.85" step="0.05" bind:value={underlayOpacity} />
        </label>
      {/if}
    </section>
  </div>
</section>

<style>
  .spatial-lab {
    display: grid;
    gap: 10px;
    padding: 12px;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-card);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px 12px;
  }
  .title-col { display: grid; gap: 3px; min-width: 0; }
  .badge {
    width: fit-content;
    padding: 2px 7px;
    border-radius: 4px;
    background: var(--accent-soft);
    color: var(--accent);
    font-family: var(--font-mono);
    font-size: 10.5px;
    font-weight: 750;
    letter-spacing: 0.05em;
  }
  .head h2 { margin: 0; font-size: 16.5px; font-weight: 750; color: var(--ink); }
  .sub { margin: 0; font-size: 12.5px; color: var(--muted); line-height: 1.35; }
  .preset-row { display: flex; flex-wrap: wrap; gap: 5px; }
  .pill {
    min-height: 44px;
    padding: 0 11px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
  }
  .pill.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }

  .kpi-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
  }
  @media (max-width: 900px) { .kpi-row { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .kpi {
    display: grid;
    gap: 2px;
    padding: 9px 10px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    border: 1px solid var(--line);
  }
  .kpi.ok { border-color: color-mix(in srgb, #15803d 45%, var(--line)); }
  .kpi.warn { border-color: color-mix(in srgb, #d97706 55%, var(--line)); }
  .kpi.danger { border-color: color-mix(in srgb, var(--warn) 65%, var(--line)); }
  .kpi span { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
  .kpi strong { font-family: var(--font-mono); font-size: 16.5px; font-weight: 750; color: var(--ink); font-variant-numeric: tabular-nums; }
  .kpi strong small { font-family: var(--font-ui); font-size: 11.5px; font-weight: 600; color: var(--muted); }
  .kpi em { font-style: normal; font-size: 11.5px; color: var(--muted); line-height: 1.3; }
  .kpi.warn em { color: #b45309; font-weight: 600; }
  .kpi.danger em { color: var(--warn); font-weight: 650; }
  @media (prefers-color-scheme: dark) { .kpi.warn em { color: #fbbf24; } }
  .inline-link { border: 0; padding: 0; background: transparent; color: var(--accent); font: inherit; font-weight: 700; cursor: pointer; text-decoration: underline; }

  .action-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 9px 12px;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, #f59e0b 12%, var(--surface-2));
    border: 1px solid color-mix(in srgb, #d97706 50%, var(--line));
    font-size: 12.5px;
    color: var(--ink);
  }
  .banner-btns { display: flex; flex-wrap: wrap; gap: 6px; }
  .act {
    min-height: 44px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line-strong);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;
  }
  .act.primary { border-color: var(--accent); background: var(--accent); color: #fff; }

  .plan-wrap { display: grid; gap: 6px; }
  .plan-svg {
    width: 100%;
    height: auto;
    max-height: 520px;
    display: block;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line-strong);
    touch-action: none;
    user-select: none;
  }
  .lot-bg { fill: #0f1722; }
  .grid-line { stroke: rgba(148, 163, 184, 0.14); stroke-width: 0.04; }
  .street { fill: #1e293b; }
  .curb { stroke: #64748b; stroke-width: 0.1; stroke-dasharray: 0.35 0.25; }
  .street-lbl { fill: #94a3b8; font-family: var(--font-mono); font-size: 0.48px; font-weight: 700; letter-spacing: 0.04em; }

  .room-floor { fill: #172334; stroke: rgba(148, 163, 184, 0.15); stroke-width: 0.04; }
  .room-fire { fill: #2b1a1c; stroke: rgba(249, 115, 22, 0.35); stroke-width: 0.05; }
  .involved-box { stroke: #f97316; stroke-width: 0.06; stroke-dasharray: 0.25 0.15; }
  .room-lbl { fill: #e2e8f0; font-size: 0.56px; font-weight: 700; pointer-events: none; }
  .room-dim { fill: #94a3b8; font-family: var(--font-mono); font-size: 0.42px; pointer-events: none; }

  .stair rect { fill: #253447; stroke: #60a5fa; stroke-width: 0.07; }
  .stair line { stroke: rgba(147, 197, 253, 0.45); stroke-width: 0.05; }
  .stair-lbl { fill: #bae6fd; font-family: var(--font-mono); font-size: 0.38px; font-weight: 700; pointer-events: none; }

  .hydrant-dot { fill: #ef4444; stroke: #fff; stroke-width: 0.08; }
  .hydrant-txt { fill: #fff; font-family: var(--font-mono); font-size: 0.46px; font-weight: 800; }
  .truck-body { fill: #c0392b; stroke: #f8fafc; stroke-width: 0.09; }
  .truck-cab { fill: #991b1b; stroke: #fca5a5; stroke-width: 0.05; }
  .truck-txt { fill: #fff; font-family: var(--font-mono); font-size: 0.48px; font-weight: 800; }

  .wall-solid { stroke: #cbd5e1; stroke-width: 0.24; stroke-linecap: square; }
  .opening { cursor: pointer; outline: none; }
  .opening-hit { stroke: transparent; stroke-width: 1.25; }
  .door-open { stroke: #22c55e; stroke-width: 0.14; stroke-dasharray: 0.22 0.16; }
  .door-closed { stroke: #f59e0b; stroke-width: 0.28; }
  .win-open { stroke: #38bdf8; stroke-width: 0.16; stroke-dasharray: 0.2 0.14; }
  .win-closed { stroke: #64748b; stroke-width: 0.26; }
  .op-badge.open { fill: #16a34a; stroke: #fff; stroke-width: 0.06; }
  .op-badge.shut { fill: #d97706; stroke: #fff; stroke-width: 0.06; }
  .op-txt { fill: #fff; font-family: var(--font-mono); font-size: 0.38px; font-weight: 800; pointer-events: none; }

  .stream-cone { fill: rgba(56, 189, 248, 0.24); stroke: rgba(125, 211, 252, 0.55); stroke-width: 0.06; pointer-events: none; }
  .stream-core { stroke: #38bdf8; stroke-width: 0.12; stroke-dasharray: 0.35 0.2; pointer-events: none; }

  .seg-hit { stroke: transparent; stroke-width: 0.9; cursor: copy; }
  .hose-installed { fill: none; stroke: #94a3b8; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
  .hose-installed.flowing { stroke: #38bdf8; }
  .hose-installed.blocked { stroke: #ef4444; }
  .hose-shortage { fill: none; stroke: #ef4444; stroke-width: 0.22; stroke-dasharray: 0.42 0.3; stroke-linecap: round; pointer-events: none; }

  .cross-mark circle { fill: #dc2626; stroke: #fff; stroke-width: 0.08; }
  .cross-mark text { fill: #fff; font-size: 0.55px; font-weight: 800; pointer-events: none; }

  .wp { cursor: grab; outline: none; }
  .wp.outlet { cursor: default; }
  .wp-hit { fill: transparent; }
  .wp-dot { fill: #f8fafc; stroke: #2563eb; stroke-width: 0.1; }
  .wp.nozzle .wp-dot { fill: #38bdf8; stroke: #fff; stroke-width: 0.12; }
  .wp.outlet .wp-dot { fill: #f59e0b; stroke: #fff; stroke-width: 0.09; }
  .wp.sel .wp-dot { fill: #facc15; stroke: #111; stroke-width: 0.12; }
  .nozzle-tag { fill: #bae6fd; font-family: var(--font-mono); font-size: 0.48px; font-weight: 700; pointer-events: none; }

  .scale-line { stroke: #e2e8f0; stroke-width: 0.08; }
  .scale-lbl { fill: #e2e8f0; font-family: var(--font-mono); font-size: 0.44px; font-weight: 700; }

  .plan-hint { margin: 0; font-size: 12px; color: var(--muted); }
  .plan-hint b { color: var(--ink); }

  .ctrl-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }
  @media (max-width: 960px) { .ctrl-grid { grid-template-columns: minmax(0, 1fr); } }
  .card {
    display: grid;
    align-content: start;
    gap: 8px;
    padding: 11px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    border: 1px solid var(--line);
  }
  .card h3 { margin: 0; font-size: 13px; font-weight: 750; color: var(--ink); }
  .card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .mini-toggle {
    min-height: 44px;
    padding: 0 9px;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--surface);
    color: var(--muted);
    font: inherit;
    font-size: 11.5px;
    font-weight: 700;
    cursor: pointer;
  }
  .mini-toggle.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }

  .btn-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .btn {
    flex: 1 1 0;
    min-height: 44px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .btn.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .btn.primary { border-color: var(--accent); background: var(--accent); color: #fff; }
  .btn:disabled { opacity: 0.45; cursor: default; }

  .slider-field, .num-field { display: grid; gap: 4px; font-size: 12px; color: var(--muted); }
  .slider-field b { color: var(--ink); font-family: var(--font-mono); }
  .slider-field input { width: 100%; min-height: 32px; accent-color: var(--accent); }
  .guess-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .num-field input {
    min-height: 44px;
    width: 100%;
    box-sizing: border-box;
    padding: 0 8px;
    border-radius: 7px;
    border: 1px solid var(--line-strong);
    background: var(--surface);
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: 15px;
  }

  .nfa-dl { margin: 0; display: grid; gap: 5px; }
  .nfa-dl div { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; padding-bottom: 4px; border-bottom: 1px solid var(--line); }
  .nfa-dl dt { font-size: 11.5px; color: var(--muted); }
  .nfa-dl dd { margin: 0; font-family: var(--font-mono); font-size: 12.5px; font-weight: 700; color: var(--ink); }
  .nfa-dl dd.ok { color: #15803d; }
  .nfa-dl dd.warn { color: #b45309; }
  @media (prefers-color-scheme: dark) {
    .nfa-dl dd.ok { color: #86efac; }
    .nfa-dl dd.warn { color: #fbbf24; }
  }
  .note { margin: 0; font-size: 12px; color: var(--muted); line-height: 1.4; }
  .note b { color: var(--ink); font-family: var(--font-mono); }
  .hidden-file { display: none; }
  .lazy-note, .lazy-err {
    margin: 0;
    padding: 18px 14px;
    border-radius: 10px;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--muted);
    font-size: 13px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .lazy-err button { min-height: 44px; padding: 0 12px; border-radius: 7px; border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); font: inherit; cursor: pointer; }
</style>

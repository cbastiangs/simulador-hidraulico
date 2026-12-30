<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import { CAPACITY, LOSS_REFERENCE_GPM, MAX_REFERENCE_PSI, type HydrantCase, type HydrantOutlet, type HydrantSupply } from "$hydraulics/supply.ts";
  import { POOL } from "$hydraulics/pool.ts";
  import type { PumpOperation } from "$hydraulics/pump.ts";
  import type { Scenario } from "$hydraulics/scenario.ts";
  import type { Intent } from "../../../model/commands/intents.ts";
  import Icon from "../drawer/Icon.svelte";
  import Row from "../drawer/Row.svelte";
  import Stepper from "../drawer/Stepper.svelte";
  import Stops from "../drawer/Stops.svelte";
  import JetAssist from "./JetAssist.svelte";

  // The open `Agua` (UX.md §6): which source, and only that source's settings.
  // What is seldom touched, and what the model assumes, is behind `Más ajustes`.
  let { tree, operation, up, short, onIntent }: { tree: Scenario; operation?: PumpOperation; up: number; /** The tank is not full now. */ short: boolean; onIntent: (intent: Intent) => void } = $props();

  type Source = "tank" | "hydrant" | "pool";
  const source = $derived(tree.source);
  const hydrant = $derived(source.hydrant);
  const pool = $derived(source.pool);
  const tank = $derived(source.tank);
  const kind = $derived<Source>(hydrant ? "hydrant" : pool ? "pool" : "tank");

  let switched = $state(false);
  let more = $state(false);
  let otherSize = $state(false);
  function choose(next: Source) {
    switched = next !== "tank" && !source.pump;
    more = false;
    onIntent({ kind: "set-water-source", source: next });
  }

  const editHydrant = (changes: Partial<HydrantSupply>) => onIntent({ kind: "set-hydrant", changes });
  const LINES: { value: HydrantCase; text: string; name: string; says: string }[] = [
    { value: "single", text: "Una línea", name: "Una línea a una entrada", says: "una línea a una entrada" },
    { value: "separate", text: "Dos líneas", name: "Dos líneas a dos entradas", says: "dos líneas a dos entradas" },
    { value: "siamese", text: "Siamesa", name: "Dos líneas por una siamesa a una entrada", says: "dos líneas a una entrada" },
  ];
  const OUTLETS: { value: HydrantOutlet; text: string; name?: string }[] = [
    { value: "ideal", text: "Ideal", name: "Ideal, sin pérdida" }, { value: "2.5", text: "2½″" }, { value: "4", text: "4″" }, { value: "4.5", text: "4½″" },
  ];
  /** To the next round number in the shown unit. */
  const roundStep = (shown: number, step: number, d: 1 | -1) => (d > 0 ? Math.floor(shown / step + 1e-6) + 1 : Math.ceil(shown / step - 1e-6) - 1) * step;
  const stepFlow = (d: 1 | -1) => editHydrant({ testFlowGpm: u.from(roundStep(u.to(hydrant!.testFlowGpm, "gpm"), u.flow === "gpm" ? 50 : 100, d), "gpm") });
  const ASSUMED = [{ key: "intakeRefPsi", text: "Entrada" }, { key: "siameseRefPsi", text: "Siamesa" }] as const;

  const setLift = (liftM: number) => onIntent({ kind: "set-pool", changes: { liftM } });
  const stepLift = (d: 1 | -1) => setLift(u.from(roundStep(u.to(pool!.liftM, "m"), u.length === "ft" ? 0.5 : 0.1, d), "m"));

  const setTank = (capacityGal: number | null) => onIntent({ kind: "set-tank", capacityGal });
  const SIZES = [500, 1000];
  const common = $derived(!tank || SIZES.includes(tank.capacityGal));
  const sizes = $derived([
    { value: 0, text: "Sin límite", on: !tank },
    ...SIZES.map((g) => ({ value: g, text: String(g), on: tank?.capacityGal === g, name: `${g} galones` })),
    { value: -1, text: "Otro", on: !common, name: "Otra capacidad" },
  ]);
  function pickSize(v: number) {
    otherSize = v === -1;
    if (v === 0) setTank(null);
    else if (v > 0) setTank(v);
    else if (!tank) setTank(750);
  }
</script>

<Row {up} wet height={58}>
  <span class="label">Fuente</span>
  <Stops label="Fuente de agua" width={194} options={[{ value: "tank" as Source, text: "Tanque", on: kind === "tank" }, { value: "hydrant" as Source, text: "Hidrante", on: kind === "hydrant" }, { value: "pool" as Source, text: "Piscina", on: kind === "pool" }]} onpick={choose} />
</Row>
{#if switched && source.pump}
  <Row {up} wet><p class="why" role="status">La bomba ahora es la CX, a {source.pump.speedRpm} rpm fijas: la ideal no puede leer la admisión.</p></Row>
{/if}

{#if hydrant}
  <Row {up} wet height={30}><span class="label">Al camión: {LINES.find((l) => l.value === hydrant.layout)!.says}</span></Row>
  <Row {up} wet height={58}>
    <Stops label="Líneas del hidrante al camión" width={230} options={LINES.map((l) => ({ ...l, on: l.value === hydrant.layout }))} onpick={(layout) => editHydrant({ layout })} />
  </Row>
  <Row {up} wet height={58}>
    <span class="label">Salida<small>hidrante</small></span>
    <Stops label="Salida del hidrante" width={176} options={OUTLETS.map((o) => ({ ...o, on: o.value === hydrant.outlet }))} onpick={(outlet) => editHydrant({ outlet })} />
  </Row>
  <Row {up} wet height={56}>
    <span class="label">Caudal de la red<small>{u.flow} a {u.p(30, 0)} {u.pressure}</small></span>
    <Stepper label={`Caudal de la red a ${u.p(30, 0)} ${u.pressure}`} text={u.q(hydrant.testFlowGpm, 0)} value={Number(u.q(hydrant.testFlowGpm, 0))} atMin={hydrant.testFlowGpm <= CAPACITY.min} atMax={hydrant.testFlowGpm >= CAPACITY.max} onstep={stepFlow} ontype={(v) => editHydrant({ testFlowGpm: u.from(v, "gpm") })} />
  </Row>
{:else if pool}
  <Row {up} wet height={50}>
    <span class="label">Altura<small>de succión</small></span>
    <Stepper label="Altura de aspiración" text={`${u.l(pool.liftM, 1)} ${u.length}`} value={Number(u.l(pool.liftM, 1))} atMin={pool.liftM <= POOL.minLiftM + 1e-6} atMax={pool.liftM >= POOL.maxLiftM - 1e-6} onstep={stepLift} ontype={(v) => setLift(u.from(v, "m"))} />
  </Row>
  <Row {up} wet height={58}>
    <span class="label">Succión<small>rígida, 20 pies</small></span>
    <Stops label="Diámetro de la succión" width={110} options={([5, 6] as const).map((d) => ({ value: d, text: `${d}″`, on: (pool.diameterIn ?? 5) === d }))} onpick={(diameterIn) => onIntent({ kind: "set-pool", changes: { diameterIn } })} />
  </Row>
{:else}
  <Row {up} wet height={30}><span class="label">Tamaño del tanque, galones</span></Row>
  <Row {up} wet height={58}>
    <Stops label="Tamaño del tanque" width={250} options={sizes} onpick={pickSize} />
  </Row>
  {#if tank && (otherSize || !common)}
    <Row {up} wet height={50}>
      <span class="label">Capacidad</span>
      <Stepper label="Capacidad del tanque" text={`${tank.capacityGal.toFixed(0)} gal`} value={tank.capacityGal} atMin={tank.capacityGal <= 50} onstep={(d) => setTank(Math.max(50, roundStep(tank.capacityGal, 50, d)))} ontype={(v) => v > 0 && setTank(v)} />
    </Row>
  {/if}
{/if}
{#if kind !== "tank" || tank}
  <Row {up} wet height={46}><button type="button" class="st-link" aria-expanded={more} onclick={() => (more = !more)}>Más ajustes <Icon name={more ? "up" : "down"} size={18} /></button>
    {#if kind === "tank" && short}<button type="button" class="st-pill" onclick={() => onIntent({ kind: "refill-tank" })}>Llenar</button>{/if}</Row>
{/if}
{#if more}
  {#if hydrant}
    {#each ASSUMED as a (a.key)}
      <Row {up} wet height={54}>
        <span class="label">{a.text}<small>a {u.q(LOSS_REFERENCE_GPM, 0)} {u.flow}</small></span>
        <Stepper label={`Pérdida en la ${a.text.toLowerCase()}`} text={`${u.p(hydrant[a.key], 1)} ${u.pressure}`} value={Number(u.p(hydrant[a.key], 1))} atMin={hydrant[a.key] <= 0} atMax={hydrant[a.key] >= MAX_REFERENCE_PSI} onstep={(d) => editHydrant({ [a.key]: hydrant[a.key] + d * 0.5 })} ontype={(v) => editHydrant({ [a.key]: u.from(v, "psi") })} />
      </Row>
    {/each}
    <Row {up} wet><p class="note">Estas dos pérdidas son supuestas y crecen con el cuadrado del caudal.{#if hydrant.layout !== "single" && hydrant.intakeRefPsi === 0 && hydrant.siameseRefPsi === 0} En cero, dos entradas o una siamesa dan lo mismo.{/if} Cada línea es de 2½″ y mide {u.l(30, 0)} {u.length}. La red tiene {u.p(65, 0)} {u.pressure} en reposo.</p></Row>
  {:else if pool}
    <Row {up} wet><p class="note">Bomba y succión ya cebadas, agua fría al nivel del mar. La tabla de la succión va de {u.q(POOL.minGpm, 0)} a {u.q(POOL.maxGpm, 0)} {u.flow}; con menos caudal se estima.</p></Row>
    <Row {up} wet>{#if pool.diameterIn === 6}<JetAssist {tree} {operation} />{:else}<p class="note">Con la succión de 6″ puedes comparar la ayuda de un chorro de 1½″.</p>{/if}</Row>
  {:else if tank}
    <Row {up} wet height={50}>
      <span class="label">Al empezar</span>
      <Stepper label="Agua al empezar" text={`${tank.remainingGal.toFixed(0)} gal`} value={tank.remainingGal} atMin={tank.remainingGal <= 0} atMax={tank.remainingGal >= tank.capacityGal} onstep={(d) => onIntent({ kind: "set-tank-level", remainingGal: roundStep(tank.remainingGal, 50, d) })} ontype={(v) => onIntent({ kind: "set-tank-level", remainingGal: v })} />
    </Row>
    <Row {up} wet><p class="note">El reloj descuenta el caudal total y se pausa si sales de la pestaña. No calcula la tubería del tanque a la bomba ni la cavitación.</p></Row>
  {/if}
{/if}

<style>
  p { margin: 0; }
  .note { padding: 4px 0 8px; }
</style>

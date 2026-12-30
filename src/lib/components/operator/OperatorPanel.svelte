<script lang="ts">
  import { browser } from "$app/environment";
  import { resolve } from "$app/paths";
  import { untrack } from "svelte";
  import { u } from "$lib/display-units.svelte.ts";
  import { OPERATOR_TEXT, type Lang } from "$lib/operator-text.ts";
  import { linkOf } from "$lib/share.ts";
  import { parseScenario } from "$hydraulics/scenario.ts";
  import { ENGINE, layFromPanel, primeBlock, tankLights, type Action, type OutletReading } from "../../../model/operator.ts";
  import { EVOLUTIONS, type EvolutionId, type Fault } from "../../../model/evolutions.ts";
  import { wrapScenario } from "../../../model/document.ts";
  import { STANDARD_RIG } from "$lib/operator-rig.ts";
  import { OperatorSession } from "../../../state/operator.svelte.ts";
  import { readWorking } from "../../../state/storage.ts";
  import { sizeLabel } from "$lib/names.ts";
  import Digits from "../drawer/Digits.svelte";
  import Icon from "../drawer/Icon.svelte";
  import Round from "../drawer/Round.svelte";
  import Dial from "../panel/Dial.svelte";
  import Lever from "../panel/Lever.svelte";

  // The operator's panel (UX.md §12). It shows what a real panel shows; the
  // numbers behind it are one tap away and shut at the start.
  let { lang = "es" }: { lang?: Lang } = $props();
  const t = $derived(OPERATOR_TEXT[lang]);
  const s = new OperatorSession(STANDARD_RIG);
  const r = $derived(s.reading);
  const c = $derived(s.controls);

  let numbers = $state(false);
  let list = $state(false);
  let said = $state("");
  let saidTimer: ReturnType<typeof setTimeout> | undefined;

  // The clock stops with the page hidden, and a slow frame never jumps ahead.
  $effect(() => {
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      if (!document.hidden) untrack(() => s.tick(dt));
    }, 100);
    return () => { clearInterval(timer); clearTimeout(saidTimer); };
  });
  $effect(() => { if (s.run?.doneSec != null) list = true; });

  function say(text: string) {
    said = text;
    clearTimeout(saidTimer);
    saidTimer = setTimeout(() => (said = ""), 4000);
  }
  function press(action: Action) {
    const no = s.do(action);
    if (no) say(t.refusals[no]);
    else said = "";
  }
  function prime(on: boolean) {
    const no = on && s.levels.prime < 1 ? primeBlock(c) : null;
    if (no) say(t.blocks[no]);
    s.prime(on && !no);
  }
  function begin(id: EvolutionId | null) {
    s.begin(id);
    numbers = false;
    list = false;
    said = "";
  }
  function operateMine() {
    try {
      if (!s.operate(readWorking()?.scenario ?? null) || s.rig === STANDARD_RIG) return say(t.needsTruck);
      list = false;
    } catch { say(t.lost); }
  }
  async function seeLay() {
    try {
      const lay = parseScenario(layFromPanel(s.rig, c, s.levels, r));
      location.assign(await linkOf(wrapScenario(lay), location.origin + resolve("/")));
    } catch { say(t.lost); }
  }

  const evolution = $derived(s.evolution);
  const words = $derived(evolution ? t.practice[evolution.id] : null);
  const step = $derived(evolution && s.run && s.run.doneSec === null ? evolution.steps[s.run.step] : null);
  const following = $derived(evolution ? EVOLUTIONS[EVOLUTIONS.indexOf(evolution) + 1] : undefined);
  const wrong = $derived(said || (s.levels.churnSec > 30 ? t.churn : r.limit ? t.limits[r.limit] : ""));
  const lights = $derived(tankLights(s.rig, s.levels.tankGal));
  const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
  const complaints = $derived(Object.entries((s.run?.faults ?? []).reduce<Partial<Record<Fault, number>>>((n, f) => ({ ...n, [f]: (n[f] ?? 0) + 1 }), {})) as [Fault, number][]);
  const nameOf = (o: OutletReading) => t.outletNames[o.id] ?? o.name;
  const turn = (by: 1 | -1) => press(c.mode === "pressure" ? { kind: "set-psi", psi: c.setPsi + by * 5 } : { kind: "rpm", engineRpm: c.engineRpm + by * ENGINE.stepRpm });
</script>

<main class="app st operator" {lang}>
  <header>
    <a class="st-link" href={resolve("/")}><Icon name="left" size={20} />{t.back}</a>
    <h1>{t.title}</h1>
    <a class="st-link other" href={resolve(lang === "es" ? "/en/pump-panel" : "/operador")} hreflang={lang === "es" ? "en" : "es"}>{t.other}</a>
  </header>

  <div class="top">
    <div class="masters">
      <div class="tank">
        <b>{t.tank}</b>
        <span class="lights" role="img" aria-label={`${t.tank}: ${t.lights(lights)}`}>{#each [4, 3, 2, 1] as n (n)}<i class:lit={lights >= n} class:low={lights === 1}></i>{/each}</span>
      </div>
      <div class="gauge"><b>{t.intake}</b><div class="dial"><Dial kind="intake" psi={r.intakePsi} /></div><span class="st-hidden">{u.p(r.intakePsi, 0)} {u.pressure}</span></div>
      <div class="gauge"><b>{t.discharge}</b><div class="dial"><Dial kind="discharge" psi={r.dischargePsi} /></div><span class="st-hidden">{u.p(r.dischargePsi, 0)} {u.pressure}</span></div>
    </div>
    <p class="says" class:warn={!!wrong} role="status">
      {#if wrong}<Icon name="warn" size={20} /><span>{wrong}</span>
      {:else if s.run?.doneSec != null}<Icon name="check" size={20} /><span>{t.done}</span>
      {:else if step && words && s.run}<span><b>{t.step(s.run.step + 1, evolution!.steps.length)}.</b> {words.steps[step.id]}</span>
      {:else}<span>{t.freeBrief}</span>{/if}
    </p>
  </div>

  <aside>
    <div class="head">
      <h2>{words?.name ?? t.practices}</h2>
      <button type="button" class="st-small fold" aria-expanded={list} aria-controls="practice" onclick={() => (list = !list)}><span><Icon name={list ? "up" : "down"} size={18} /><span class="st-hidden">{t.practices}</span></span></button>
    </div>
    <p>{words?.brief ?? t.intro}</p>
    <div id="practice" class:shown={list}>
      {#if s.run && evolution && words}
        <ol>
          {#each evolution.steps as e, i (e.id)}
            <li class:done={i < s.run.step} aria-current={i === s.run.step ? "step" : undefined}><i>{#if i < s.run.step}<Icon name="check" size={16} />{:else}{i + 1}{/if}</i>{words.steps[e.id]}</li>
          {/each}
        </ol>
        {#if s.run.doneSec !== null}<p class="result"><b>{t.done}. {t.time}: {clock(s.run.doneSec)}</b></p>{/if}
        {#each complaints as [fault, n] (fault)}<p class="st-warn"><Icon name="warn" size={20} /><span>{t.complaints[fault]}{n > 1 ? ` × ${n}` : ""}</span></p>{/each}
        {#if s.run.doneSec !== null && !complaints.length}<p>{t.clean}</p>{/if}
        <div class="acts">
          {#if s.run.doneSec !== null && following}<button type="button" class="st-pill on" onclick={() => begin(following.id)}>{t.next}</button>{/if}
          <button type="button" class="st-pill" onclick={() => begin(evolution.id)}>{t.restart}</button>
          <button type="button" class="st-link" onclick={() => begin(null)}>{t.leave}</button>
        </div>
      {:else}
        {#each EVOLUTIONS as e (e.id)}<button type="button" class="st-menu" onclick={() => begin(e.id)}>{t.practice[e.id].name}<Icon name="right" size={20} /></button>{/each}
        <div class="acts">
          <button type="button" class="st-link" onclick={() => begin(null)}>{t.reset}</button>
          {#if s.rig === STANDARD_RIG}<button type="button" class="st-link" onclick={operateMine}>{t.mine}</button>
          {:else}<button type="button" class="st-link" onclick={() => s.operate(null)}>{t.standard}</button>{/if}
        </div>
      {/if}
    </div>
    <div class="check">
      <button type="button" class="st-small" aria-expanded={numbers} onclick={() => (numbers = !numbers)}><span>{numbers ? t.hide : t.numbers}</span></button>
      {#if numbers}
        <table>
          <thead><tr><th></th><th>{t.atNozzle}<small>{u.pressure}</small></th><th>{t.asks}<small>{u.pressure}</small></th><th>{t.flow}<small>{u.flow}</small></th></tr></thead>
          <tbody>{#each r.outlets as o, i (o.id)}<tr><th scope="row">{t.line(i + 1)}</th><td>{o.empty ? "—" : u.p(o.nozzlePsi, 0)}</td><td>{o.empty ? "—" : u.p(o.ratedPsi, 0)}</td><td>{u.q(o.flowGpm, 0)}</td></tr>{/each}</tbody>
        </table>
      {/if}
      <button type="button" class="st-link" onclick={seeLay}>{t.seeLay}<Icon name="right" size={18} /></button>
    </div>
  </aside>

  <section class="steel" aria-label={t.panel}>
    <div class="group">
      <div class="valve"><b>{t.gear}</b>
        <button type="button" class="st-pill" class:on={c.inGear} aria-pressed={c.inGear} aria-label={t.gear} onclick={() => press({ kind: "gear", on: !c.inGear })}><i class="lamp" class:lit={c.inGear}></i>{c.inGear ? t.gearOn : t.gearOff}</button></div>
      <div class="valve"><b>{t.tankValve}</b>
        <button type="button" class="st-pill" class:on={c.tankValve} aria-pressed={c.tankValve} aria-label={t.tankValve} onclick={() => press({ kind: "tank-valve", open: !c.tankValve })}>{c.tankValve ? t.open : t.shut}</button></div>
      <div class="valve"><b>{t.intakeValve}</b>
        <button type="button" class="st-pill" class:on={c.intakeValve} aria-pressed={c.intakeValve} aria-label={t.intakeValve} onclick={() => press({ kind: "intake", open: !c.intakeValve })}>{c.intakeValve ? t.open : t.shut}</button></div>
      <div class="valve"><b>{t.primer}</b>
        <button type="button" class="st-pill" class:on={s.levels.priming}
          onpointerdown={(e) => e.button === 0 && prime(true)} onpointerup={() => prime(false)} onpointerleave={() => prime(false)} onpointercancel={() => prime(false)}
          onkeydown={(e) => { if (!e.repeat && (e.key === " " || e.key === "Enter")) prime(true); }} onkeyup={() => prime(false)} onblur={() => prime(false)} oncontextmenu={(e) => e.preventDefault()}
        >{s.levels.prime >= 1 ? t.primed : t.primerHold}</button></div>
      <fieldset class="supply">
        <legend>{t.connected}</legend>
        {#each ["hydrant", "pool"] as const as kind (kind)}<button type="button" class="st-pill" class:on={c.supply === kind} aria-pressed={c.supply === kind} onclick={() => press({ kind: "supply", supply: kind })}>{t.supplies[kind]}</button>{/each}
      </fieldset>
    </div>

    <div class="governor" role="group" aria-label={t.governor}>
      <div class="screen">
        <span><small>{t.engine}</small><b><Digits text={browser ? r.engineRpm.toFixed(0) : String(ENGINE.idleRpm)} /></b><small>rpm</small></span>
        <span><small>{t.discharge}</small><b><Digits text={u.p(r.dischargePsi, 0)} /></b><small>{u.pressure}</small></span>
        <span class:off={c.mode !== "pressure"}><small>{t.setPoint}</small><b><Digits text={c.mode === "pressure" ? u.p(c.setPsi, 0) : "—"} /></b><small>{u.pressure}</small></span>
      </div>
      <div class="keys">
        <button type="button" class="st-pill" class:on={c.mode === "rpm"} aria-pressed={c.mode === "rpm"} onclick={() => press({ kind: "mode", mode: "rpm" })}>{t.rpmMode}</button>
        <button type="button" class="st-pill" class:on={c.mode === "pressure"} aria-pressed={c.mode === "pressure"} onclick={() => press({ kind: "mode", mode: "pressure" })}>{t.psiMode}</button>
        <Round icon="minus" label={t.less} hold onpress={() => turn(-1)} />
        <Round icon="plus" label={t.more} hold onpress={() => turn(1)} />
        <button type="button" class="st-pill idle" onclick={() => press({ kind: "idle" })}>{t.idle}</button>
      </div>
    </div>

    <div class="bank" style:--n={Math.min(5, r.outlets.length + 1)}>
      {#each r.outlets as o, i (o.id)}
        <div class="outlet">
          <div class="dial"><Dial kind="outlet" psi={o.psi} /></div>
          <span class="plate"><Digits text={u.p(o.psi, 0)} /></span>
          <Lever opening={o.opening} scrolls label={t.outlet(i + 1, nameOf(o))} say={(p) => (p === 0 ? t.shut : p === 100 ? t.open : t.part(p))} onset={(opening) => press({ kind: "gate", id: o.id, opening })} ongrab={() => {}} />
          <span class="tag" title={nameOf(o)}>{t.line(i + 1)}<small>{sizeLabel(o.sizeIn)}</small></span>
          <span class="radio {o.stream}" aria-live="polite">{t.streams[o.stream]}</span>
          {#if !o.empty}<button type="button" class="st-small" aria-label={`${t.line(i + 1)}: ${t.nozzle(o.nozzleOpen)}`} onclick={() => press({ kind: "nozzle", id: o.id, open: !o.nozzleOpen })}><span>{t.nozzle(o.nozzleOpen)}</span></button>{/if}
        </div>
      {/each}
      <div class="outlet fill">
        <Lever opening={c.tankFill} scrolls label={t.fill} say={(p) => (p === 0 ? t.shut : p === 100 ? t.open : t.part(p))} onset={(opening) => press({ kind: "fill", opening })} ongrab={() => {}} />
        <span class="tag">{t.fill}</span>
      </div>
    </div>
  </section>
</main>

<style>
  .operator { min-height: 100dvh; display: grid; align-content: start; }
  header { display: flex; align-items: center; gap: 12px; padding: 4px max(14px, env(safe-area-inset-right)) 4px max(10px, env(safe-area-inset-left)); border-bottom: 3px solid var(--street-ink); }
  header a { color: inherit; text-decoration: none; }
  h1 { flex: 1; margin: 0; font-size: 21px; line-height: 1.15; text-align: center; }
  h2 { margin: 0; font-size: 21px; line-height: 1.15; }
  p { margin: 0; }
  .top { padding: 8px 10px; border-bottom: 3px solid var(--street-ink); background: var(--steel); }
  .masters { display: flex; justify-content: center; align-items: stretch; gap: 14px; }
  .gauge, .tank { display: grid; justify-items: center; align-content: start; gap: 3px; font-size: 15px; }
  .gauge .dial { width: min(124px, 33vw); }
  .tank { grid-template-rows: auto 1fr; }
  .lights { display: grid; gap: 4px; width: 34px; padding: 5px; border-radius: 6px; background: var(--gauge-black); }
  .lights i { min-height: 16px; border-radius: 3px; background: #3a403d; }
  .lights .lit { background: #58c4ff; }
  .lights .lit.low { background: #ff6a4d; }
  .says { display: flex; align-items: center; gap: 7px; min-height: 48px; margin-top: 8px; padding: 5px 11px; border: 2.5px solid var(--street-ink); border-radius: 5px; background: var(--street-sign); font-size: 16px; }
  .says.warn { background: var(--street-warn); color: var(--street-on-warn); border-color: var(--street-on-warn); font-weight: 600; }

  aside { display: grid; align-content: start; gap: 8px; padding: 12px 14px; }
  .head { display: flex; align-items: center; justify-content: space-between; }
  #practice { display: none; }
  #practice.shown { display: grid; gap: 6px; }
  .st-menu { font-size: 18px; border-bottom: 1.5px solid color-mix(in srgb, var(--street-ink) 22%, transparent); }
  ol { display: grid; gap: 7px; margin: 0 0 6px; padding: 0; list-style: none; }
  li { display: flex; gap: 9px; align-items: flex-start; }
  li i { flex: none; display: grid; place-items: center; width: 25px; height: 25px; border: 2.5px solid var(--street-ink); border-radius: 50%; font-size: 14px; font-style: normal; font-weight: 700; }
  li[aria-current] { font-weight: 700; }
  li.done i { background: var(--street-ink); color: var(--street-sign); }
  .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; }
  .st-link { text-decoration: underline; text-underline-offset: 3px; }
  header .st-link { text-decoration: none; }
  .check { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 16px; }
  table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  th, td { padding: 5px 4px; border-bottom: 1.5px solid color-mix(in srgb, var(--street-ink) 22%, transparent); text-align: right; font-size: 16px; }
  th { font-weight: 600; } th small { display: block; font-size: 14px; font-weight: 500; } th[scope] { text-align: left; }

  .steel { display: grid; gap: 14px; align-content: start; padding: 14px 10px max(20px, env(safe-area-inset-bottom)); border-top: 3px solid var(--street-ink); background: var(--steel); }
  .group { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .valve { display: grid; gap: 4px; }
  .valve .st-pill, .supply .st-pill { width: 100%; padding: 0 8px; }
  .valve button { touch-action: manipulation; user-select: none; -webkit-user-select: none; }
  .lamp { width: 13px; height: 13px; border: 2px solid currentColor; border-radius: 50%; }
  .lamp.lit { background: #5fd47a; }
  .supply { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 0; padding: 0; border: 0; }
  legend { padding: 0 0 4px; font-weight: 700; }
  .governor { display: grid; gap: 10px; padding: 10px; border: 3px solid var(--street-ink); border-radius: 8px; background: var(--steel-line); }
  .screen { display: grid; grid-template-columns: repeat(3, 1fr); padding: 8px 4px; border-radius: 5px; background: var(--gauge-black); color: #ffe9a8; text-align: center; }
  .screen span { display: grid; }
  .screen small { font-size: 14px; }
  .screen b { font-size: 27px; line-height: 1.1; }
  .screen .off { opacity: 0.55; }
  .keys { display: flex; flex-wrap: wrap; justify-content: center; gap: 9px; }
  .bank { display: grid; grid-template-columns: repeat(auto-fill, minmax(66px, 1fr)); gap: 16px 3px; }
  .tag small { display: block; font-size: 14px; font-weight: 500; }
  .outlet { --lever: 128px; display: grid; justify-items: center; align-content: start; gap: 6px; min-width: 0; text-align: center; }
  .outlet .dial { width: 64px; }
  .plate { padding: 1px 7px 0; border: 2.5px solid var(--street-ink); border-radius: 4px; background: var(--street-sign); font-size: 19px; font-weight: 700; }
  .tag { max-width: 100%; padding: 4px 6px 3px; border-radius: 3px; background: var(--gauge-black); color: #fff; font-size: 14px; font-weight: 600; line-height: 1.15; overflow-wrap: anywhere; }
  .radio { display: grid; place-items: center; min-height: 40px; font-size: 15px; font-weight: 600; line-height: 1.15; }
  .radio.good { text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 3px; }
  .radio:is(.weak, .hard, .spilling) { padding: 2px 5px; border-radius: 3px; background: var(--street-warn); color: var(--street-on-warn); }
  .outlet .st-small { font-size: 14px; }
  .outlet .st-small > span { padding: 4px 6px 3px; line-height: 1.1; background: var(--street-sign); }
  .fill { align-content: end; }

  @media (max-width: 899px) and (min-height: 560px) { .top { position: sticky; top: 0; z-index: 5; } }
  @media (min-width: 900px) {
    /* One steel plate: what the phone stacks is laid out on it, the governor beside the gauges. */
    .operator { grid-template: auto auto auto auto 1fr / auto minmax(0, 1fr) 336px; column-gap: 20px; row-gap: 9px; background: var(--steel); }
    .top, .steel { display: contents; }
    header { grid-column: 1 / -1; background: var(--street-sign); }
    aside { grid-area: 2 / 3 / 6 / 4; margin-top: -9px; border-left: 3px solid var(--street-ink); padding: 16px; gap: 12px; background: var(--street-sign); }
    .masters { grid-area: 2 / 1; padding-left: 20px; gap: 16px; }
    .gauge .dial { width: clamp(130px, 21vh, 210px); }
    .lights { width: 40px; }
    .masters { margin-top: 3px; }
    .governor { grid-area: 2 / 2; align-self: center; max-width: 420px; padding: 8px; gap: 8px; }
    .screen b { font-size: 24px; }
    .keys { display: grid; grid-template-columns: 44px 44px 1fr; justify-content: stretch; gap: 8px; }
    .keys .st-pill { padding: 0 6px; font-size: 16px; }
    .keys .st-pill:first-child { grid-column: 1 / 3; }
    .keys .idle { grid-column: 3; }
    .says { grid-area: 3 / 1 / 4 / 3; margin: 0 0 0 20px; }
    .group { grid-area: 4 / 1 / 5 / 3; margin-left: 20px; }
    .bank { grid-area: 5 / 1 / 6 / 3; margin: 0 0 14px 20px; align-content: start; }
    .outlet { --lever: clamp(84px, 100vh - 670px, 170px); grid-template-columns: auto auto; justify-content: center; column-gap: 6px; row-gap: 4px; }
    .outlet > :global(:not(.dial, .plate)) { grid-column: 1 / 3; }
    .outlet .dial { width: 56px; }
    .plate { align-self: center; }
    .radio { min-height: 24px; }
    .valve .st-pill { font-size: 16px; }
    #practice { display: grid; gap: 6px; }
    .fold { display: none; }
    .group { grid-template-columns: repeat(4, 1fr); gap: 8px 10px; }
    .supply { display: flex; align-items: center; }
    .supply legend { float: left; padding: 0 12px 0 0; }
    .supply .st-pill { width: auto; padding: 0 16px; }
    .bank { grid-template-columns: repeat(var(--n), minmax(0, 1fr)); }
  }
</style>

<script lang="ts">
  import { beforeNavigate } from "$app/navigation";
  import { u } from "$lib/display-units.svelte.ts";
  import { deliveredFlow, idealPumpPsi, isUnderRated, pumpLimitMessage, pumpNoteText, supplyFails } from "$lib/readings.ts";
  import { outletPart, panelOutlets, panelWater, type PanelPart } from "$lib/pump-panel.ts";
  import { resolvedNozzle, withElementIds } from "$hydraulics/scenario.ts";
  import { pathResult, readingsById, solveScenarioTreeWithTank, type TreeSegmentResult } from "$hydraulics/solve.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import Breakdown from "$lib/components/Breakdown.svelte";
  import PowerSplit from "$lib/components/PowerSplit.svelte";
  import { powerSplit } from "$hydraulics/power.ts";
  import { tick, untrack } from "svelte";
  import EmptyPumpCanvas from "$lib/components/EmptyPumpCanvas.svelte";
  import Canvas from "$lib/components/Canvas.svelte";
  import Concepts from "$lib/components/Concepts.svelte";
  import Sources from "$lib/components/Sources.svelte";
  import Drawer from "$lib/components/drawer/Drawer.svelte";
  import Icon from "$lib/components/drawer/Icon.svelte";
  import HeaderTools from "$lib/components/HeaderTools.svelte";
  import MainMenu from "$lib/components/MainMenu.svelte";
  import { blankLine, setSectionHose } from "../model/commands/edit.ts";
  import { METHOD_LABELS } from "$lib/methods.ts";
  import Settings from "$lib/components/Settings.svelte";
  import ScenarioText from "$lib/components/ScenarioText.svelte";
  import Tour, { tourSeen } from "$lib/components/Tour.svelte";
  import * as share from "$lib/share.ts";
  import { selectionExists, type Selection } from "../model/selection.ts";
  import TreeResults from "$lib/components/TreeResults.svelte";
  import { leafPaths } from "../model/commands/branch.ts";
  import { lineTo, segmentAt } from "../model/line.ts";
  import { EXAMPLES, PRACTICES } from "../model/content/catalog.ts";
  import { loadContentLibrary } from "../model/content/library.ts";
  import { leafColor } from "$lib/line-colors.ts";
  import ScenarioPicker, { type PickerGroup } from "$lib/components/ScenarioPicker.svelte";
  import Novedades from "$lib/components/Novedades.svelte";
  import { markSeen, unreadOnOpen, type Release } from "$lib/novedades.ts";
  import { tankMinutes } from "$hydraulics/tank.ts";
  import { downloadScenario } from "$lib/library.ts";
  import ReadingCards from "$lib/components/ReadingCards.svelte";
  import Strip from "$lib/components/strip/Strip.svelte";
  import { GuideRun } from "$lib/guide-run.svelte.ts";
  import { changeTags, changeText } from "$lib/format/xray.ts";
  import LiveRunBar from "$lib/components/LiveRunBar.svelte";
  import TargetFlowPlanner from "$lib/components/TargetFlowPlanner.svelte";
  import UpdateBanner from "$lib/components/UpdateBanner.svelte";
  import { lazyComponent } from "$lib/lazy.svelte.ts";

  // Heavy on-demand views and dialogs are code-split into separate immutable chunks
  // (still pre-cached offline by src/service-worker.ts) to keep initial mobile loads fast.
  const pumpPanel = lazyComponent(() => import("$lib/components/panel/PumpPanel.svelte"));
  const panelDrawer = lazyComponent(() => import("$lib/components/panel/PanelDrawer.svelte"));
  const networksLab = lazyComponent(() => import("$lib/components/NetworksLab.svelte"));
  const plt11Lab = lazyComponent(() => import("$lib/components/Plt11Lab.svelte"));
  const fireLab = lazyComponent(() => import("$lib/components/FireLab.svelte"));
  const spatialPlanLab = lazyComponent(() => import("$lib/components/SpatialPlanLab.svelte"));
  const waterHammerDialog = lazyComponent(() => import("$lib/components/WaterHammerDialog.svelte"));
  const drillsDialog = lazyComponent(() => import("$lib/components/DrillsDialog.svelte"));
  const academyDialog = lazyComponent(() => import("$lib/components/AcademyDialog.svelte"));
  const fieldManualDialog = lazyComponent(() => import("$lib/components/FieldManualDialog.svelte"));
  import type { ManualSection } from "$lib/components/FieldManualDialog.svelte";
  import type { WaterHammerSeed } from "$lib/components/WaterHammerLab.svelte";
  import { quickEventsFor, type QuickEvent } from "../model/timeline.ts";
  import { drillById, type DrillDefinition } from "../model/drills.ts";
  import { runsOf } from "$lib/geometry/world.ts";
  import {
    captureSnapshot,
    compareSnapshots,
    operatingCliffs,
    type OperatingCliff,
    type PinnedSnapshot,
  } from "../model/selectors/xray.ts";
  import { parseDocument, pathKey, wrapScenario, type AppDocument } from "../model/document.ts";
  import { exerciseReadings } from "$lib/fire-flow.ts";
  import DischargeComparison from "$lib/components/DischargeComparison.svelte";
  import PracticeSummary from "$lib/components/PracticeSummary.svelte";
  import FireFlowPractice from "$lib/components/FireFlowPractice.svelte";
  import type { Intent } from "../model/commands/intents.ts";
  import type { ExerciseIntent } from "../model/commands/exercise.ts";
  import { exerciseReasonText, intentReasonText } from "$lib/format/intents.ts";
  import { getWorkspace, type SaveState } from "../state/workspace.svelte.ts";
  import { setCompare, setTheme, setViewPreference, viewPrefs } from "../state/prefs.svelte.ts";
  import { sceneSession, specialScenarioTitle, type SpecialScenarioId } from "../state/session.svelte.ts";

  $effect(() => {
    if (sceneSession.specialScenario === "plt11") plt11Lab.load();
    else if (sceneSession.specialScenario !== null) networksLab.load();
    else if (workspaceView === "pump-panel") { pumpPanel.load(); panelDrawer.load(); }
    else if (workspaceView === "scene") {
      if (sceneSession.subView === "fire") fireLab.load();
      else spatialPlanLab.load();
    }
  });
  $effect(() => {
    if (waterHammerOpen) waterHammerDialog.load();
  });
  $effect(() => {
    if (drillsOpen) drillsDialog.load();
  });
  $effect(() => {
    if (academyOpen) academyDialog.load();
  });
  $effect(() => {
    if (manualOpen) fieldManualDialog.load();
  });

  // Built to docs/design/main-screen.html (UX.md §6).
  // Presets are parsed like any outside document: the same gate as a share link.
  // The first lay a visitor sees and the welcome tour runs on (UX.md §8.4).
  const files: Record<string, unknown> = import.meta.glob(["/data/presets/*.json", "/data/exercises/*.json"], { eager: true, import: "default" });
  const content = loadContentLibrary(files);
  const DEFAULT_PRESET = content.defaultEntry.id;
  const examples = EXAMPLES;
  const practices = PRACTICES;
  let picker: ScenarioPicker;
  let pickerOpen = $state(false);

  // One workspace owns the document, its history, the practice session and
  // autosave, so a visit to another route does not lose the editing session.
  const workspace = getWorkspace(content.defaultEntry.scenario, DEFAULT_PRESET);
  const activeDocument = $derived(workspace.document);
  const base = $derived(workspace.base);
  const presetId = $derived(workspace.presetId);
  const practiceEpoch = $derived(workspace.practiceEpoch);
  const edited = $derived(workspace.edited);
  const canUndo = $derived(workspace.canUndo);
  const canRedo = $derived(workspace.canRedo);
  // Counts loads, so reloading the same preset also refits the canvas.
  let loads = $state(0);
  /** Counts lays opened or started over, which starts their guide over too. */
  let opened = $state(0);
  const scrubbed = $derived(workspace.scrubbedFrame);
  const scenario = $derived(scrubbed ? scrubbed.scenario : activeDocument.scenario);
  const scenarioTitle = $derived(scenario.name.trim() || "Escenario sin nombre");
  const activeSpecial = $derived(sceneSession.specialScenario);
  const displayTitle = $derived(activeSpecial ? specialScenarioTitle(activeSpecial) : scenarioTitle);
  /** The document's tank with this sitting's drained level (D2), or the scrubbed black-box frame. */
  const liveTank = $derived(scenario.source.tank
    ? {
        ...scenario.source.tank,
        remainingGal: scrubbed
          ? (scrubbed.remainingGal ?? scenario.source.tank.remainingGal)
          : (workspace.run.remainingGal ?? scenario.source.tank.remainingGal),
      }
    : undefined);
  const tankEmpty = $derived(liveTank?.remainingGal === 0);
  const activeDrill = $derived(workspace.activeDrill);
  const timeline = $derived(workspace.timeline);
  let drillsOpen = $state(false);
  let academyOpen = $state(false);
  let manualOpen = $state(false);
  let manualSection = $state<ManualSection>("lay");
  function openManual(section: ManualSection = "lay") {
    manualSection = section;
    manualOpen = true;
  }
  // The NFA practice (area → reference flow dialog and its summary strip) is
  // hidden until its redesign (owner, 2026-12-03; UX.md "NFA practice
  // hidden"). Documents with an exercise still parse and open; practices
  // load as guided lays.
  const NFA_PRACTICE = false;
  let practiceOpen = $state(false);
  const practiceKey = $derived(JSON.stringify([practiceEpoch, activeDocument.exercise?.lengthM, activeDocument.exercise?.widthM, activeDocument.exercise?.involvedFraction]));
  const practiceRevealed = $derived(!!activeDocument.exercise && workspace.revealedPracticeKey === practiceKey);
  const nfa = $derived(NFA_PRACTICE && !!activeDocument.exercise);
  const dischargePractice = $derived(activeDocument.exercise?.lessonId === 'second-discharge' && (!NFA_PRACTICE || practiceRevealed));
  function revealPractice(value: boolean) { workspace.revealedPracticeKey = value ? practiceKey : null; }
  function openPractice() { practiceOpen = true; }
  // Nothing is selected until the user taps something (UX.md §2 "Selecting").
  let selection: Selection | null = $state(null);
  /** Ephemeral workspace mode: 1:1 side-profile lay, interactive pump panel, or unified Escena y Fuego (Planta 2D / Corte 3D / Fuego). */
  let workspaceView = $state<"lay" | "pump-panel" | "scene">("lay");
  let waterHammerOpen = $state(false);
  /** A branched lay's drawn line: one branch id per wye, from the pump to a nozzle (UX.md §2). */
  let selectedPath: string[] = $state([]);

  // Phones and tablets (UX.md §6): the page does not scroll; the street stays put
  // and the drawer scrolls under it, or beside it on its side.
  // Read from media queries, not innerWidth: a phone can report its 980 px
  // layout width when the page starts and send no resize once it settles.
  let phone = $state(false);
  let landscape = $state(false);
  let viewportHeight = $state(800);
  let keyboardBottom = $state(0);
  // Desktop (UX.md §6): the drawer on the right, from the top of the window to the bottom.
  let wide = $state(false);
  $effect(() => {
    const queries = [matchMedia("(max-width: 1023.98px)"), matchMedia("(min-width: 1024px)")];
    const compactLandscape = matchMedia("(min-width: 640px) and (max-width: 1023.98px) and (max-height: 600px) and (orientation: landscape)");
    const sync = () => { [phone, wide] = queries.map((q) => q.matches); landscape = compactLandscape.matches; };
    queries.push(compactLandscape);
    sync();
    queries.forEach((q) => q.addEventListener("change", sync));
    return () => queries.forEach((q) => q.removeEventListener("change", sync));
  });
  $effect(() => {
    const viewport = window.visualViewport;
    let frame = 0;
    const sync = () => {
      const usable = viewport && Math.abs(viewport.scale - 1) < 0.05;
      viewportHeight = usable ? viewport.height : window.innerHeight;
      keyboardBottom = usable ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && focused.matches('input, textarea, select') &&
            (keyboardBottom > 100 || viewportHeight < 500)) focused.scrollIntoView({ block: 'center', inline: 'nearest' });
      });
    };
    sync();
    viewport?.addEventListener('resize', sync);
    viewport?.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
    document.addEventListener('focusin', sync);
    return () => { cancelAnimationFrame(frame); viewport?.removeEventListener('resize', sync); viewport?.removeEventListener('scroll', sync); window.removeEventListener('resize', sync); document.removeEventListener('focusin', sync); };
  });
  let showXRay = $state(false);
  let pinnedA = $state<PinnedSnapshot | null>(null);
  /** The street, for the drawer's `Vista` and `Agregar pieza`. */
  let canvas = $state<ReturnType<typeof Canvas>>();

  function select(s: Selection) {
    selection = s;
  }
  /** Tap on empty street or Esc: no part is open. */
  function deselect() {
    selection = null;
  }
  /** A tap on the open part's row closes it again. */
  const toggleSelect = (s: Selection) => (JSON.stringify(s) === JSON.stringify(selection) ? deselect() : select(s));

  // Every edit is a typed intent; the workspace applies it and owns history.
  let fitSignal = $state(0);
  function runIntent(intent: Intent) {
    const pausesClock = intent.kind === "set-tank" || intent.kind === "set-tank-level" ||
      intent.kind === "refill-tank" || intent.kind === "set-water-source" ||
      intent.kind === "set-hydrant" || intent.kind === "set-pool" || intent.kind === "apply-apparatus";
    if (pausesClock) pauseClock();
    else advanceClock();
    // A spot on another line edits that line: it becomes the drawn one, as a tap on it would.
    if (intent.kind === "place") selectedPath = intent.line;
    // Otherwise the drawn line stays drawn: shutting its gate (or editing another
    // line's nozzle) must not hand the drawing to another outlet.
    else if (network) selectedPath = view.path;
    const { outcome, removed, changed } = workspace.dispatch(intent);
    if (!outcome.ok) {
      say(intentReasonText(outcome.reason, u));
      return;
    }
    if (outcome.path) selectedPath = outcome.path;
    if (outcome.select === null) deselect();
    else if (outcome.select) select(outcome.select);
    // An edit can remove the selected element (a wye's outlet, a disconnected line).
    else keepSelection();
    if (outcome.view === "fit") fitSignal += 1;
    if (outcome.refit) loads += 1;
    const resetsRun = intent.kind === "set-tank" || intent.kind === "set-tank-level" ||
      intent.kind === "refill-tank" || intent.kind === "apply-apparatus";
    if (changed && resetsRun) workspace.resetRun();
    if (changed && removed > 0 && NFA_PRACTICE) say("Práctica NFA: cambió un pitón asignado. Revisa las líneas que participan.");
  }

  function runExerciseIntent(intent: ExerciseIntent) {
    advanceClock();
    const outcome = workspace.dispatchExercise(intent);
    if (!outcome.ok) say(exerciseReasonText(outcome.reason));
  }

  function applyDocument(next: AppDocument, key = "") {
    if (next === activeDocument) return;
    advanceClock();
    workspace.replace(next, key);
  }

  /** Keeps the selection pointing at something that still exists. */
  function keepSelection() {
    if (selection && !selectionExists(lineScenario, selection)) selection = null;
  }

  /** Draw another outlet's line; what stays on the drawing stays selected. */
  function selectLine(path: string[]) {
    selectedPath = path;
    keepSelection();
  }

  /** Undo and redo pause the draining tank, then restore through the workspace. */
  function undo() {
    pauseClock();
    const outcome = workspace.undo();
    if (!outcome) return;
    if (outcome === "context") {
      loads += 1;
      selectedPath = [];
      practiceOpen = false;
      deselect();
    } else keepSelection();
  }

  function redo() {
    pauseClock();
    const outcome = workspace.redo();
    if (!outcome) return;
    if (outcome === "context") {
      loads += 1;
      selectedPath = [];
      practiceOpen = false;
      deselect();
    } else keepSelection();
  }

  function stepPart(delta: 1 | -1) {
    const parts: Selection[] = [{ kind: "pump" }];
    const sections = lineScenario.sections;
    sections.forEach((s, i) => {
      if (s.id) parts.push({ kind: "section", id: s.id });
      if (i < sections.length - 1 && s.id) parts.push({ kind: "joint", id: s.id });
    });
    if (sections.length && lineScenario.nozzle.id) parts.push({ kind: "nozzle", id: lineScenario.nozzle.id });
    const current = selection ? parts.findIndex((p) => JSON.stringify(p) === JSON.stringify(selection)) : -1;
    const next = current < 0 ? (delta > 0 ? 0 : parts.length - 1) : (current + delta + parts.length) % parts.length;
    select(parts[next]);
  }

  function onKey(event: KeyboardEvent) {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select, [contenteditable]") || document.querySelector("dialog[open]")) return;
    // Esc clears the selection, unless it is closing a menu.
    if (event.key === "Escape" && !document.querySelector("[role=menu]")) return workspaceView === "pump-panel" ? void (panelPart = null) : deselect();
    if (workspaceView !== "pump-panel" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.key === "[") { event.preventDefault(); stepPart(-1); return; }
      if (event.key === "]") { event.preventDefault(); stepPart(1); return; }
    }
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === "z" && !event.shiftKey) undo();
    else if ((key === "z" && event.shiftKey) || key === "y") redo();
    else return;
    event.preventDefault();
  }

  // A branched lay is drawn, edited and split one pump-to-nozzle line at a
  // time (UX.md §2): `lineScenario` is that line as an ordinary one-line
  // scenario, `result` its reading from the tree solve; the pump shows the total.
  const solution = $derived(solveScenarioTreeWithTank(scenario, tankEmpty ? 0 : null));
  const network = $derived((scenario.wye || scenario.discharges) ? solution : null);
  const readings = $derived(readingsById(solution));
  const view = $derived(lineTo(scenario, selectedPath));
  const lineScenario = $derived(view.line);
  /** A path from the current view is always known; a stale one must not borrow another line's numbers. */
  function pathReading(root: TreeSegmentResult, path: string[]): SeriesResult {
    const reading = pathResult(root, path);
    if (reading.ok) return reading.result;
    return {
      ...root.result,
      state: "isolated",
      issues: [],
      flowGpm: 0,
      nozzlePressurePsi: null,
      nodes: root.result.nodes.map((node) => ({ ...node, pressurePsi: null })),
      terms: [],
      frictionLossPsi: 0,
      fittingLossPsi: 0,
      elevationPressurePsi: 0,
      requiredPumpPressurePsi: null,
      unsatisfied: null,
    };
  }
  const result = $derived(network ? pathReading(network.root, view.path) : solution.root.result);
  const practiceReadings = $derived(exerciseReadings(activeDocument, result, network, readings));
  const diameterPractice = $derived(activeDocument.exercise?.lessonId === "diameter" &&
    !network && scenario.sections.length === 1 && !!practiceReadings?.lines[0]?.assigned);
  // The 1½″ counterfactual of the canonical lay, solved only while the practice shows it.
  const diameterSmall = $derived(diameterPractice && practiceRevealed && scenario.sections[0]?.hoseSizeId !== "1-1/2"
    ? solveScenarioTreeWithTank(setSectionHose(scenario, 0, "1-1/2"), tankEmpty ? 0 : null).root.result
    : null);
  async function inspectPracticeHose() {
    practiceOpen = false;
    const first = lineScenario.sections[0]?.id;
    if (first) select({ kind: "section", id: first });
    await tick();
    document.getElementById("section-hose-size")?.focus();
  }
  const pumpResult = $derived(network?.root.result ?? result);
  const dischargeBaseline = $derived(workspace.dischargeBaseline);
  const dischargeValues = $derived.by(() => {
    const valid = network?.balanced && pumpResult.pump?.status !== 'empty';
    return [valid ? network?.root.branches[0]?.flowGpm ?? null : null,
      valid ? pumpResult.flowGpm : null,
      valid ? pumpResult.pump?.pressurePsi ?? pumpResult.nodes[0]?.pressurePsi ?? null : null];
  });
  const dischargeKey = $derived(JSON.stringify([practiceKey, scenario.source]));
  const baselineValues = $derived(dischargeBaseline?.key === dischargeKey ? dischargeBaseline.values : null);
  $effect(() => { if (NFA_PRACTICE && !practiceRevealed) workspace.dischargeBaseline = null; });
  function captureDischargeBaseline() {
    if (dischargeValues.every(v => v !== null)) workspace.dischargeBaseline = { key: dischargeKey, values: dischargeValues as number[] };
  }

  /** Each outlet's reading, keyed by the one canonical path key. */
  const outlets = $derived.by(() => {
    const out: Record<string, { flowGpm: number | null; isolated: boolean; nozzlePsi: number | null }> = {};
    const walk = (node: TreeSegmentResult, path: string[]) => {
      if (path.length) out[pathKey(path)] = { flowGpm: deliveredFlow(node.result), isolated: node.isolated, nozzlePsi: node.branches.length ? null : node.outletPressurePsi };
      for (const b of node.branches) walk(b, [...path, b.id!]);
    };
    if (network) walk(network.root, []);
    return out;
  });
  /** The lay's other lines, drawn beside the edited one: each from the wye where it leaves it. */
  const others = $derived.by(() => {
    if (!network) return [];
    const drawn = view.path;
    return leafPaths(scenario)
      .filter((p) => pathKey(p) !== pathKey(drawn))
      .map((p) => {
        const v = lineTo(scenario, p);
        const shared = p.findIndex((id, i) => drawn[i] !== id);
        const shut = p.some((_, i) => !(segmentAt(scenario, p.slice(0, i + 1)) as { open: boolean }).open);
        return { path: p, key: pathKey(p), name: v.junctions[shared].outlets.find((o) => o.id === p[shared])!.name, view: v, result: pathReading(network.root, p), from: v.junctions[shared].joint, shut };
      });
  });
  /** Every line of a branched lay, outlet order, the edited one marked. */
  const budgetLines = $derived.by(() => {
    if (!network) return [];
    const edited = pathKey(view.path);
    return leafPaths(scenario).map((p) => {
      const key = pathKey(p);
      if (key === edited) {
        return { key, path: p, name: lineName.split(" › ").at(-1) ?? "", color: leafColor(scenario, p) ?? "", result, openEnd: lineScenario.nozzle.design === "open-end", shut: false, edited: true };
      }
      const o = others.find((x) => pathKey(x.path) === key)!;
      return { key, path: p, name: o.name, color: leafColor(scenario, p) ?? "", result: o.result, openEnd: o.view.line.nozzle.design === "open-end", shut: o.shut, edited: false };
    });
  });
  const budgetLine = $derived(budgetLines.find((l) => l.edited) ?? null);
  const lineName = $derived(view.path.map((id, i) => view.junctions[i].outlets.find((o) => o.id === id)!.name).join(" › "));
  // "Comparar con" (MODEL.md §4): a second method solved beside the first, or
  // none; a view choice, remembered per browser, off when it equals "Método".
  const compareId = $derived(viewPrefs.compareId);
  // Ajustes › Vista (UX.md §10.1): changes no number; remembered per browser.
  const showGauges = $derived(viewPrefs.showGauges);
  const trueScale = $derived(viewPrefs.trueScale);
  let settingsOpen = $state(false);
  // Novedades (UX.md §8.6): once after an update, or from the menu.
  let novedadesOpen = $state(false);
  let unread = $state<Release[]>([]);
  function openNovedades() { unread = []; novedadesOpen = true; }
  function closeNovedades() { novedadesOpen = false; unread = []; markSeen(); }
  const comparing = $derived(compareId !== null && compareId !== scenario.methodId ? compareId : null);
  const referenceNetwork = $derived(comparing && network ? solveScenarioTreeWithTank(scenario, tankEmpty ? 0 : null, comparing) : null);
  const comparisonResult = $derived(comparing ? referenceNetwork ? pathReading(referenceNetwork.root, view.path) : solveScenarioTreeWithTank(scenario, tankEmpty ? 0 : null, comparing).root.result : null);
  /** The whole lay's power split (MODEL.md §3.8): on a single line, the Conceptos card's pump power instead. */
  const power = $derived(powerSplit(network?.root ?? result));
  const reference = $derived(comparisonResult?.pump?.pressurePsi === null ? null : comparisonResult);
  const referencePower = $derived(referenceNetwork && referenceNetwork.root.result.pump?.pressurePsi !== null ? powerSplit(referenceNetwork.root) : null);
  const methodName = $derived(METHOD_LABELS[scenario.methodId]);
  const refName = $derived(comparing ? METHOD_LABELS[comparing] : "");

  function choosePreset(id: string) {
    const preset = content.byId.get(id)!;
    sceneSession.specialScenario = null;
    loadShared(preset.scenario, true, id);
  }

  function chooseSpecialScenario(id: SpecialScenarioId) {
    sceneSession.specialScenario = id;
    clearTimeout(noticeTimer);
    notice = "";
    noticeAction = null;
    deselect();
  }

  function returnToLay() {
    sceneSession.specialScenario = null;
  }

  let menuOpen = $state(false);
  let plannerOpen = $state(false);
  function openPicker(group?: PickerGroup) {
    picker.show(group ?? (activeSpecial ? "special" : activeDocument.exercise ? "practices" : "examples"));
  }
  /** Changed since the preset was loaded, or the tank run has moved: what "Reiniciar" would undo. */
  const runMoved = $derived(workspace.run.remainingGal !== null && workspace.run.remainingGal !== (scenario.source.tank?.remainingGal ?? null));
  const canReset = $derived(edited || runMoved);
  function newLine() {
    sceneSession.specialScenario = null;
    workspace.restartPractice();
    pauseClock();
    applyDocument(wrapScenario(withElementIds(blankLine(scenario))));
    workspace.resetRun();
    selectedPath = [];
    loads += 1;
    deselect();
  }
  function resetPreset() {
    sceneSession.specialScenario = null;
    workspace.restartPractice();
    pauseClock();
    applyDocument(base);
    workspace.resetRun();
    selectedPath = [];
    opened += 1;
    loads += 1;
    deselect();
  }

  // Copy, paste and links: the document travels; guesses and view settings stay local.
  let notice = $state("");
  /** A button in the notice, e.g. the tour offered to a first visit that came by a link. */
  let noticeAction = $state<{ label: string; run: () => void } | null>(null);
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  function say(text: string, action: typeof noticeAction = null) {
    notice = text;
    noticeAction = action;
    clearTimeout(noticeTimer);
    // Long enough to read, and to reach its button.
    noticeTimer = setTimeout(() => ((notice = ""), (noticeAction = null)), Math.max(action ? 8000 : 3000, text.length * 70));
  }
  /** A scenario from outside becomes what Reiniciar returns to; a paste is an undo step, a link opens fresh. */
  function loadShared(next: AppDocument, undoable: boolean, preset: string | null = null) {
    sceneSession.specialScenario = null;
    // A notice about the lay being replaced (e.g. "Tendida anterior") must not outlive it.
    clearTimeout(noticeTimer);
    notice = "";
    noticeAction = null;
    pauseClock();
    workspace.load(next, undoable, preset);
    practiceOpen = NFA_PRACTICE && !!next.exercise;
    selectedPath = [];
    opened += 1;
    loads += 1;
    deselect();
  }
  /** Opens the lay a link names; false when the address names none. */
  async function openLink(undoable: boolean) {
    const fragment = location.hash;
    if (!fragment) return false;
    const drillMatch = fragment.match(/^#simulacro=([a-z0-9-]+)$/i);
    if (drillMatch) {
      const drill = drillById(drillMatch[1]);
      if (drill) {
        startDrill(drill);
        history.replaceState(history.state, "", location.pathname + location.search);
        return true;
      }
    }
    let opened = false;
    try {
      const next = await share.fromFragment(fragment);
      if (!next) return false;
      loadShared(next, undoable);
      opened = true;
      // A first visit by a link is offered the tour rather than shown it over the lay it was sent (UX.md §8.4).
      say(`Abierto desde el enlace: ${next.scenario.name}`, tourSeen() ? null : { label: "¿Primera vez? Ver recorrido", run: startTour });
    } catch (error) {
      say(error instanceof share.ShareError ? error.message : "No se pudo abrir el enlace.");
    }
    // The address stops naming the lay once it is open: edits would make it stale.
    history.replaceState(history.state, "", location.pathname + location.search);
    return opened;
  }
  // The welcome tour (UX.md §8.4): on a first visit, unless a link opened a lay.
  let touring = $state(false);
  function startTour() {
    notice = "";
    noticeAction = null;
    touring = true;
  }
  $effect(() => {
    untrack(async () => {
      const wasReady = workspace.ready;
      const linked = await openLink(false);
      let restored = false;
      if (!workspace.ready) {
        // A first visit opens the linked lay first; the probe still protects corrupt bytes.
        restored = workspace.restore(!linked);
        workspace.finishBoot();
      }
      // A first visit gets the tour (or its offer), never the history of changes.
      unread = unreadOnOpen(!tourSeen());
      // A reopened lay is named, with the way back to the starting example (UX.md "Guided scenarios").
      if (restored) say("Abrimos tu tendida anterior", { label: "Volver al ejemplo", run: () => { notice = ""; noticeAction = null; choosePreset(DEFAULT_PRESET); } });
      if (!wasReady && !linked && !restored && !tourSeen()) startTour();
      else if (unread.length > 0) novedadesOpen = true;
    });
    const changed = () => openLink(true);
    addEventListener("hashchange", changed);
    return () => removeEventListener("hashchange", changed);
  });
  let textMode = $state<"copy" | "paste" | null>(null);
  let textCopy = $state("");
  let pasteError = $state("");
  async function copy(kind: "link" | "text") {
    const text = kind === "link" ? await share.linkOf(activeDocument, location.href) : share.toText(activeDocument);
    try {
      await navigator.clipboard.writeText(text);
      say(kind === "link" ? "Enlace copiado: quien lo abra ve este escenario" : "Escenario copiado como texto");
    } catch {
      textCopy = text;
      textMode = "copy";
    }
  }
  function paste() {
    pasteError = "";
    textMode = "paste";
  }
  async function openPasted(text: string) {
    try {
      const next = await share.fromText(text);
      textMode = null;
      loadShared(next, true);
      say(`Escenario pegado: ${next.scenario.name}`);
    } catch (error) {
      pasteError = error instanceof share.ShareError ? error.message : "No se pudo abrir.";
    }
  }
  let fileInput: HTMLInputElement | undefined;
  const storageReady = $derived(workspace.ready);
  const SAVE_STATUS: Record<SaveState, string> = {
    restoring: "Recuperando la última tendida…",
    saved: "Última tendida guardada automáticamente en este navegador",
    pending: "Guardando la última tendida…",
    "restore-failed": "No se pudo recuperar la última tendida. No se sobrescribirá: guarda una copia en Mis líneas o exporta tu trabajo.",
    "save-failed": "No se pudo guardar automáticamente. Exporta un archivo para conservar tu trabajo.",
  };
  const saveStatus = $derived(SAVE_STATUS[workspace.saveState]);
  function persist() { workspace.persist(); }
  beforeNavigate(({ to }) => {
    if (!workspace.ready || !to || to.route.id === "/") return;
    pauseClock();
    persist();
  });
  async function importFile(file?: File) {
    if (!file) return;
    try {
      if (file.size > share.MAX_DOCUMENT_BYTES) throw new Error("El archivo supera 1 MB.");
      const next = parseDocument(JSON.parse(await file.text()));
      loadShared(next, true); say(`Archivo abierto: ${next.scenario.name}`);
    } catch { say("No se pudo abrir: el archivo debe contener un escenario JSON válido de hasta 1 MB."); }
    if (fileInput) fileInput.value = "";
  }

  const clockRunning = $derived(workspace.run.running);
  const totalFlow = $derived(pumpResult.pump?.status === "empty" ? 0 :
    (pumpResult.pump?.pressurePsi === null || (network ? !network.balanced : pumpResult.issues.length > 0)) ? null : pumpResult.flowGpm);
  const endurance = $derived(liveTank ? tankMinutes(liveTank, totalFlow) : null);
  const liveDistancesM = $derived.by(() => {
    const runs = runsOf(lineScenario.sections);
    const out = [0];
    let acc = 0;
    for (const r of runs) { acc += r; out.push(acc); }
    return out;
  });
  const liveSnapshot = $derived(
    captureSnapshot(network ? lineName : scenario.name, lineScenario, result, pumpResult, totalFlow, liveDistancesM),
  );
  const compareDelta = $derived(pinnedA ? compareSnapshots(pinnedA, liveSnapshot) : null);
  // A nozzle under its pressure is said on the nozzle, its card and its row, not again above the street.
  const cliffs = $derived(operatingCliffs(lineScenario, result, pumpResult, liveTank).filter((c) => c.code !== "nozzle-under-rated"));
  const togglePinA = () => { pinnedA = pinnedA ? null : liveSnapshot; };
  const updatePinA = () => { pinnedA = liveSnapshot; };
  const clearPinA = () => { pinnedA = null; };
  // The list says beside the part what is already wrong; the strip says what is close, and what the list leaves out.
  const pumpSays = $derived(pumpNoteText(scenario, pumpResult, network, u, true) !== "");
  const unsaid = (c: OperatingCliff) => c.code === "step-350" && c.severity === "active" && !pumpSays;
  const layLimits = $derived(cliffs.filter((c) => c.severity === "approaching" || unsaid(c) || (c.code === "automatic-under-pumped" && selection?.kind !== "nozzle")));
  const changes = $derived(compareDelta ? changeTags(compareDelta, u) : null);
  const compare = $derived(pinnedA && compareDelta ? { with: pinnedA.label === liveSnapshot.label ? "Comparas con lo guardado." : `Comparas con «${pinnedA.label}».`, text: changeText(compareDelta, u) } : null);
  function showLimit({ code, target }: OperatingCliff) {
    if (code === "tank-low" || code === "hydrant-zero-intake" || code === "pool-envelope") return openPanel("water");
    if (workspaceView === "pump-panel" && target === "pump") return openPanel("pump");
    workspaceView = "lay";
    if (target === "pump") { select({ kind: "pump" }); return; }
    if (typeof target === "string") { if (lineScenario.nozzle.id) select({ kind: "nozzle", id: lineScenario.nozzle.id }); return; }
    const section = lineScenario.sections[target.index - 1];
    if (section?.id) select({ kind: "joint", id: section.id });
  }

  // ── `Panel de bomba` (UX.md §6) ────────────────────────────────────────────
  let panelPart = $state<PanelPart | null>(null);
  const outletRows = $derived(panelOutlets(scenario, network));
  /** A part that an undo or another truck took away is not open. */
  const panelOpen = $derived(panelPart?.startsWith("outlet:") && !outletRows.some((o) => outletPart(o.id) === panelPart) ? null : panelPart);
  const water = $derived(panelWater(scenario, pumpResult.pump, liveTank ?? null, u));
  const idealPsi = $derived(idealPumpPsi(lineScenario, scenario, result, network !== null));
  const dischargePsi = $derived(pumpResult.pump ? pumpResult.pump.pressurePsi : scenario.source.pressurePsi);
  const lineLow = $derived(!network && lineScenario.sections.length > 0 && isUnderRated(lineScenario.nozzle, result.state, result.nozzlePressurePsi));
  /** Opens a part of the panel; an outlet's line becomes the drawn one, so the cards read it. */
  function openPanel(part: PanelPart | null) {
    workspaceView = "pump-panel";
    panelPart = part;
    const outlet = outletRows.find((o) => part === outletPart(o.id));
    if (outlet && !outlet.empty && view.path[0] !== outlet.id) selectLine(leafPaths(scenario).find((p) => p[0] === outlet.id) ?? view.path);
  }
  const togglePanel = (part: PanelPart, keep = false) => openPanel(part === panelOpen && !keep ? null : part);
  /** Follow an outlet's line on the street. */
  function openLine(outletId: string | null) {
    if (outletId !== null) openPanel(outletPart(outletId));
    workspaceView = "lay";
    deselect();
  }
  /** The cards on the panel: the pump and the line's outlet open here, the rest of the line on the street. */
  const panelSelection = $derived<Selection | null>(panelOpen === "pump" ? { kind: "pump" } : panelOpen?.startsWith("outlet:") && panelOpen === `outlet:${view.path[0]}` && lineScenario.nozzle.id ? { kind: "nozzle", id: lineScenario.nozzle.id } : null);
  function openCard(s: Selection, i: number) {
    if (s.kind === "pump") return togglePanel("pump");
    if (i === 1 && scenario.discharges && view.path.length) return togglePanel(outletPart(view.path[0]));
    workspaceView = "lay";
    select(s);
  }
  // What the list already says at `Agua` or `Bomba` is not said again above it.
  const panelCliffs = $derived(cliffs.filter((c) => c.severity !== "active" || unsaid(c) || (c.target !== "pump" && c.target !== "tank") || (c.code === "pool-envelope" && !supplyFails(pumpResult.pump))));
  const drillEvaluation = $derived(activeDrill ? activeDrill.evaluate(scenario, solution, liveTank) : null);
  const quickEvents = $derived(timeline.active ? quickEventsFor(activeDocument.scenario) : []);

  const waterHammerSeed = $derived.by<WaterHammerSeed | null>(() => {
    if (!lineScenario.sections.length) return null;
    const totalLengthM = lineScenario.sections.reduce((acc, s) => acc + s.lengthM, 0);
    const lastSection = lineScenario.sections.at(-1)!;
    const resolved = resolvedNozzle(lineScenario.sections, lineScenario.nozzle);
    const pumpPsi = pumpResult.pump?.pressurePsi ?? scenario.source.pressurePsi;
    const mixedDiameters = new Set(lineScenario.sections.map((s) => s.diameterIn)).size > 1;
    const notes: string[] = [];
    if (mixedDiameters) {
      notes.push(`modelo 1D uniforme con el diámetro del último tramo (${lastSection.diameterIn.toString().replace(".5", "½").replace(".75", "¾")}″)`);
    }
    if (network) notes.push("sobre la rama seleccionada (el modelo 1D no incluye ondas reflejadas en el bifurco)");
    if (lineScenario.nozzle.design === "open-end") notes.push("punta abierta aproximada por descarga libre");
    return {
      label: network ? `${scenarioTitle} · ${lineName}` : scenarioTitle,
      hoseSizeId: lastSection.hoseSizeId ?? null,
      diameterIn: lastSection.diameterIn,
      frictionCoefficient: lastSection.frictionCoefficient,
      lengthM: Math.max(15, totalLengthM),
      pumpPsi: Math.max(20, pumpPsi),
      nozzleRatedFlowGpm: resolved.ratedFlowGpm,
      nozzleRatedPsi: resolved.ratedPressurePsi,
      uniformNote: notes.length ? `Tramo equivalente: ${notes.join("; ")}.` : undefined,
    };
  });

  function openWaterHammer() {
    if (!waterHammerSeed) return;
    waterHammerOpen = true;
  }

  function adjustLayPressure(deltaPsi: number) {
    if (scenario.source.pump?.mode === "rpm") {
      const nextRpm = Math.max(
        scenario.source.pump.curve.minRpm,
        Math.min(scenario.source.pump.curve.maxRpm, scenario.source.pump.speedRpm + (deltaPsi > 0 ? 150 : -150)),
      );
      runIntent({ kind: "set-pump-speed", speedRpm: nextRpm });
      return;
    }
    const nextPsi = Math.max(0, Math.min(400, Math.round(scenario.source.pressurePsi + deltaPsi)));
    runIntent({ kind: "set-source-pressure", pressurePsi: nextPsi });
  }

  function swapActiveLineHose(hoseSizeId: string) {
    const ids = lineScenario.sections.map((s) => s.id).filter((id): id is string => !!id);
    for (const sectionId of ids) {
      runIntent({ kind: "set-section-hose", line: view.path, sectionId, hoseSizeId });
    }
  }

  function startDrill(drill: DrillDefinition) {
    sceneSession.specialScenario = null;
    workspace.startDrill(drill.id, performance.now());
    workspaceView = drill.defaultView;
    selectedPath = [];
    loads += 1;
    deselect();
    say(`Simulacro: ${drill.title}`);
  }
  function restartDrill() {
    const d = workspace.restartDrill(performance.now());
    if (!d) return;
    selectedPath = [];
    loads += 1;
    deselect();
  }
  function exitDrill() {
    if (!workspace.exitDrill()) return;
    selectedPath = [];
    loads += 1;
    deselect();
  }
  function startLiveCurrent() {
    if (!workspace.timeline.active) {
      workspace.startLive([], true, performance.now());
    } else if (!workspace.timeline.running) {
      workspace.toggleLive(performance.now());
    }
  }
  function triggerQuickEvent(ev: QuickEvent) {
    if (workspace.triggerQuickEvent(ev, performance.now())) {
      say(`Evento: ${ev.label}`);
    }
  }

  function advanceClock() {
    const fired = workspace.tickLive(performance.now());
    for (const ev of fired) {
      say(`Radio · ${ev.title}`);
    }
  }
  function pauseClock() { workspace.pauseLive(performance.now()); }
  function toggleClock() {
    if (clockRunning) pauseClock();
    else workspace.resume(totalFlow, performance.now());
  }
  $effect(() => {
    const timer = setInterval(advanceClock, 500);
    const hidden = () => { if (document.hidden) { pauseClock(); persist(); } };
    const leaving = () => { pauseClock(); persist(); };
    document.addEventListener("visibilitychange", hidden);
    addEventListener("pagehide", leaving);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", hidden); removeEventListener("pagehide", leaving); };
  });
  // The lay's guide (UX.md §6): it starts over when a lay is opened, never because of an edit.
  const guide = $derived(activeDocument.guide);
  const guideRun = $derived.by(() => {
    void opened;
    return guide ? new GuideRun() : null;
  });
  const showGuide = $derived(!!guideRun && !guideRun.hidden);
  /** On the panel only a guide under way: some of its steps are done there. */
  const panelGuide = $derived(showGuide && guideRun!.page > 0);


  // ── The menu (UX.md §6) ───────────────────────────────────────────────────
  const plannerOff = $derived(!lineScenario.sections.length ? "Primero conecta una manguera" : network ? "Solo con una línea" : "");
  const manualHere = $derived<ManualSection>(activeSpecial ? "networks" : workspaceView === "pump-panel" ? "pump-panel" : workspaceView === "scene" ? (sceneSession.subView === "fire" ? "fire" : "spatial") : "lay");
  type Entry = { label: string; run: () => unknown; off?: string | boolean; live?: boolean };
  const menu: { redo: Entry; scene: Entry; practice: Entry[]; lines: Entry[]; files: Entry[]; help: Entry[]; app: Entry[] } = $derived({
    redo: { label: "Rehacer", run: redo, off: !canRedo || activeSpecial !== null },
    scene: { label: "Escena y Fuego", run: () => { sceneSession.specialScenario = null; workspaceView = "scene"; } },
    practice: [
      { label: "Simulacros", run: () => (drillsOpen = true), live: !!activeDrill || timeline.active },
      ...(nfa ? [{ label: "Práctica NFA", run: openPractice }] : []),
      { label: "Caudal objetivo", run: () => (plannerOpen = true), off: plannerOff },
      { label: "Golpe de ariete", run: openWaterHammer, off: waterHammerSeed ? "" : "Primero conecta una manguera" },
    ],
    lines: [
      { label: "Línea en blanco", run: newLine },
      { label: "Abrir o guardar", run: () => openPicker("saved") },
      { label: "Compartir enlace", run: () => void copy("link") },
    ],
    files: [
      { label: "Copiar como texto", run: () => void copy("text") },
      { label: "Pegar escenario", run: paste },
      { label: "Guardar en un archivo", run: () => downloadScenario(activeDocument) },
      { label: "Abrir un archivo", run: () => fileInput?.click() },
      { label: "Reiniciar este escenario", run: resetPreset, off: canReset ? "" : "Está como se abrió" },
    ],
    help: [
      { label: "Ver recorrido", run: () => { sceneSession.specialScenario = null; workspaceView = "lay"; void tick().then(startTour); } },
      { label: "Manual y glosario", run: () => openManual(manualHere) },
    ],
    app: [
      { label: "Ajustes", run: () => (settingsOpen = true) },
      { label: "Academia", run: () => (academyOpen = true) },
      { label: "Novedades", run: openNovedades },
    ],
  });
  let planner: HTMLDialogElement | undefined = $state();
  $effect(() => {
    if (plannerOpen) planner?.showModal();
    else planner?.close();
  });
  const layView = $derived(!activeSpecial && workspaceView === "lay");
  /** The two screens with the cards on top and a drawer: the street and the pump panel. */
  const split = $derived(layView || (!activeSpecial && workspaceView === "pump-panel"));
  /** The street's height on a phone held upright: a fixed share, so nothing jumps as parts open. A pump without hoses shows its outlets there and needs more. */
  let appWidth = $state(390);
  const streetHeight = $derived(!lineScenario.sections.length ? Math.round(viewportHeight * 0.45) : Math.round(Math.max(150, Math.min(appWidth * 0.44, viewportHeight * 0.4))));
  // While typing on a phone the keyboard takes half the window; the cards give way.
  const typing = $derived(phone && keyboardBottom > 100);
  const layStrip = $derived(showGuide || !!pinnedA || layLimits.length > 0 || dischargePractice);
  const panelStrip = $derived(panelGuide || !!pinnedA || panelCliffs.length > 0 || dischargePractice);
</script>

<svelte:head><title>{displayTitle} · Simulador hidráulico</title></svelte:head>
<svelte:window onkeydown={onKey} />

{#snippet results()}
  {#if pumpResult.pump?.pressurePsi === null && network}
    <TreeResults {scenario} {network} reference={referenceNetwork} referenceLabel={refName} />
  {:else if pumpResult.pump?.pressurePsi === null}
    <p class="card" role="status">{pumpLimitMessage(pumpResult.pump, u)}</p>
  {:else if !lineScenario.sections.length && network}
    <TreeResults {scenario} {network} reference={referenceNetwork} referenceLabel={refName} />
  {:else}
  {#if !network && comparisonResult?.pump?.pressurePsi === null}<p class="card">{refName} · {pumpLimitMessage(comparisonResult.pump, u)}</p>{/if}
  {#if network}<PowerSplit split={power} flowGpm={network.totalFlowGpm} pumpPsi={pumpResult.pump?.pressurePsi ?? scenario.source.pressurePsi} lines={budgetLines} reference={referencePower} referenceLabel={refName} />{/if}
  <details class="card">
    <summary>Ver cálculo ({result.terms.length} fórmulas) · {methodName}{comparing ? ` y ${refName}` : ""}</summary>
    <table>
      <thead><tr><th></th><th>{methodName}</th>{#if reference}<th>{refName} (comparación)</th>{/if}</tr></thead>
      <tbody>
        <tr><td>Caudal</td><td>{u.q(result.flowGpm)} {u.flow}</td>{#if reference}<td>{u.q(reference.flowGpm)} {u.flow}</td>{/if}</tr>
        <tr><td>Accesorios</td><td>{result.terms.some((t) => t.lawId === "appliance.fixed" && t.inputs.lossPsi === null) ? "sin dato" : `${u.p(result.fittingLossPsi)} ${u.pressure}`}</td>{#if reference}<td>{reference.terms.some((t) => t.lawId === "appliance.fixed" && t.inputs.lossPsi === null) ? "sin dato" : `${u.p(reference.fittingLossPsi)} ${u.pressure}`}</td>{/if}</tr>
        <tr><td>{lineScenario.nozzle.design === "open-end" ? "Presión en la punta" : "Presión en pitón"}</td><td>{u.p(result.nozzlePressurePsi)} {u.pressure}</td>{#if reference}<td>{u.p(reference.nozzlePressurePsi)} {u.pressure}</td>{/if}</tr>
        {#if !network && lineScenario.nozzle.design !== "open-end"}<tr><td>Presión requerida</td><td>{u.p(result.requiredPumpPressurePsi)} {u.pressure}</td>{#if reference}<td>{u.p(reference.requiredPumpPressurePsi)} {u.pressure}</td>{/if}</tr>{/if}
      </tbody>
    </table>
    <Breakdown terms={result.terms} methodId={scenario.methodId} scenario={lineScenario} junctions={view.junctions} />
  </details>
  {#if network}<TreeResults {scenario} {network} reference={referenceNetwork} referenceLabel={refName} />{/if}
  <Sources methodId={scenario.methodId} />
  <Concepts scenario={lineScenario} {result} power={network ? null : power} />
  {/if}
{/snippet}

{#snippet runBar()}
  {#if activeDrill || timeline.active}
    <LiveRunBar
      drill={activeDrill}
      evaluation={drillEvaluation}
      {timeline}
      {quickEvents}
      onToggleLive={() => workspace.toggleLive(performance.now())}
      onStopLive={() => workspace.stopLive()}
      onScrub={(idx) => workspace.scrubTo(idx)}
      onQuickEvent={triggerQuickEvent}
      onRestartDrill={restartDrill}
      onExitDrill={exitDrill}
    />
  {/if}
{/snippet}

{#snippet discharges()}
  <DischargeComparison values={dischargeValues} baseline={baselineValues} canCapture={scenario.discharges?.[1]?.open === false} onCapture={captureDischargeBaseline} pump={scenario.source.pump} status={pumpResult.pump?.status} />
{/snippet}

<!-- The guide, the comparison and near limits: joined under the cards on a computer, atop the list on a phone. -->
{#snippet strip(withGuide: boolean, limits: readonly OperatingCliff[])}
  <Strip guide={withGuide ? guide : null} run={guideRun} {compare} {limits} stacked={phone} extra={dischargePractice ? discharges : undefined} onSaveAgain={updatePinA} onStopComparing={clearPinA} onLimit={showLimit} />
{/snippet}

{#snippet notices()}
  {#if layStrip}{@render strip(showGuide, layLimits)}{/if}
  {#if activeDrill || timeline.active || (nfa && practiceReadings)}
    <div class="notices">
      {@render runBar()}
      {#if nfa && practiceReadings}<PracticeSummary readings={practiceReadings} revealed={practiceRevealed} compact onOpen={openPractice} />{/if}
    </div>
  {/if}
{/snippet}

{#snippet panelNotices()}
  {#if panelStrip}{@render strip(panelGuide, panelCliffs)}{/if}
  {#if activeDrill || timeline.active}<div class="notices">{@render runBar()}</div>{/if}
{/snippet}

{#snippet headerTools()}
  <HeaderTools {canUndo} {canRedo} onUndo={undo} onRedo={redo} onMenu={() => (menuOpen = true)} live={!!activeDrill || timeline.active} history={!activeSpecial} redo={!phone || landscape} spread={split && !(phone && !landscape)} />
{/snippet}

{#snippet resultsBelow()}<div class="results in-drawer">{@render results()}</div>{/snippet}

{#snippet header(tools: boolean)}
  <header class="top st">
    <h1><button type="button" class="scenario" data-tour="escenario" aria-haspopup="dialog" aria-expanded={pickerOpen} title="Cambiar de tendida" aria-label={`${displayTitle}. Cambiar de tendida`} onclick={() => openPicker()}><span>{displayTitle}</span><Icon name={pickerOpen && !phone ? "up" : "down"} size={phone ? 18 : 24} /></button></h1>
    {#if activeSpecial}
      <button type="button" class="st-pill back" onclick={returnToLay}>Volver a mi tendida</button>
    {:else}
      <div class="tabs" role="tablist" aria-label="Vista de trabajo">
        <button type="button" role="tab" aria-selected={workspaceView === "lay"} onclick={() => (workspaceView = "lay")}>Tendida</button>
        <button type="button" role="tab" aria-selected={workspaceView === "pump-panel"} onclick={() => (workspaceView = "pump-panel")}>Panel de bomba</button>
        {#if !phone || workspaceView === "scene"}<button type="button" role="tab" aria-selected={workspaceView === "scene"} onclick={() => (workspaceView = "scene")}>{phone ? "Escena" : "Escena y Fuego"}</button>{/if}
      </div>
    {/if}
    {#if tools}<div class="tools">{@render headerTools()}</div>{/if}
  </header>
{/snippet}

{#snippet street()}
  <div class="street" data-tour="canvas">
    {#if !lineScenario.sections.length && network}
      <EmptyPumpCanvas {scenario} {network} onIntent={runIntent} onPump={() => select({ kind: "pump" })} />
    {:else}
      <Canvas
        bind:this={canvas}
        scenario={lineScenario}
        {view}
        tree={scenario}
        {result}
        {readings}
        {selection}
        {phone}
        floorM={scenario.floorHeightM}
        resetKey={`${presetId}#${loads}`}
        onSelect={select}
        onTapEmpty={deselect}
        onDeselect={deselect}
        onIntent={runIntent}
        {fitSignal}
        {others}
        editedPath={view.path}
        editedName={lineName.split(" › ").at(-1)}
        linePaths={network ? leafPaths(scenario) : []}
        outletFlows={Object.fromEntries(Object.entries(outlets).map(([key, o]) => [key, o.flowGpm]))}
        onPick={(path, sel) => {
          selectedPath = path;
          select(sel);
        }}
        {showGauges}
        {trueScale}
        {showXRay}
        {pinnedA}
      />
    {/if}
  </div>
{/snippet}

{#snippet cards()}
  <div class="cards-wrap">
    <ReadingCards {lineScenario} {result} {pumpResult} branched={!!network} line={budgetLine} {totalFlow} tank={liveTank} enduranceMin={endurance} selection={layView ? selection : panelSelection} onSelect={(s, i) => (layView ? select(s) : openCard(s, i))} onOpenTank={() => (layView ? openPanel("water") : togglePanel("water"))} tankOpen={!layView && panelOpen === "water"} compact={phone} short={landscape} {changes} />
  </div>
{/snippet}

{#snippet drawer()}
  <Drawer
    scenario={lineScenario}
    {view}
    tree={scenario}
    {result}
    {pumpResult}
    {network}
    {readings}
    {outlets}
    {selection}
    floorM={scenario.floorHeightM}
    tank={liveTank ?? null}
    {totalFlow}
    enduranceMin={endurance}
    {clockRunning}
    diameterReferenceGpm={diameterPractice && practiceRevealed ? practiceReadings?.reference.requiredFlowGpm : undefined}
    {diameterSmall}
    portrait={phone && !landscape}
    {landscape}
    tools={canvas?.tools}
    xray={showXRay}
    onXRay={() => (showXRay = !showXRay)}
    large={!trueScale}
    onLarge={() => setViewPreference("scale", !trueScale)}
    comparing={!!pinnedA}
    onCompare={togglePinA}
    top={phone && !landscape ? undefined : headerTools}
    notices={phone ? notices : undefined}
    rest={phone ? resultsBelow : undefined}
    onIntent={runIntent}
    onSelect={toggleSelect}
    onLine={selectLine}
    onPumpPanel={openPanel}
    onPauseClock={pauseClock}
  />
{/snippet}

<div class="app" class:split class:wide class:portrait={phone && !landscape} class:landscape bind:clientWidth={appWidth} style:--viewport-height={`${viewportHeight}px`} style:--street-height={`${streetHeight}px`}>
  {#if split}
    <div class="stage" class:tall={!layView} class:joined={!phone && (layView ? layStrip : panelStrip)}>
      {@render header(phone && !landscape)}
      {#if !typing}{@render cards()}{/if}
      {#if layView}
        {#if !phone}{@render notices()}{/if}
        {@render street()}
      {:else}
        {#if !phone}{@render panelNotices()}{/if}
        {#if pumpPanel.Component}
          <pumpPanel.Component tree={scenario} outlets={outletRows} {water} {dischargePsi} {idealPsi} flowGpm={totalFlow} tank={liveTank ?? null} open={panelOpen} compact={landscape ? "landscape" : phone ? "portrait" : null} onOpen={togglePanel} onIntent={runIntent} />
        {:else if pumpPanel.error}
          <div class="lazy-err" role="status"><span>{pumpPanel.error}</span><button type="button" onclick={() => { pumpPanel.retry(); panelDrawer.retry(); }}>Reintentar</button></div>
        {:else}
          <p class="lazy-note" role="status">Cargando Panel de bomba…</p>
        {/if}
      {/if}
    </div>
    <div class="drawer-wrap">
      {#if layView}{@render drawer()}
      {:else if panelDrawer.Component}
        <panelDrawer.Component
          tree={scenario}
          outlets={outletRows}
          {water}
          {pumpResult}
          {network}
          ideal={idealPsi}
          low={lineLow}
          tank={liveTank ?? null}
          {totalFlow}
          enduranceMin={endurance}
          {clockRunning}
          ghostPoint={pinnedA?.pumpPoint ?? null}
          open={panelOpen}
          portrait={phone && !landscape}
          {landscape}
          top={phone && !landscape ? undefined : headerTools}
          notices={phone ? panelNotices : undefined}
          onOpen={togglePanel}
          onIntent={runIntent}
          onToggleClock={toggleClock}
          onLine={openLine}
        />
      {:else if !(phone && !landscape)}<div class="tools wait">{@render headerTools()}</div>{/if}
    </div>
    {#if layView && !phone}<div class="results">{@render results()}</div>{/if}
  {:else}
  {@render header(true)}
  {#if activeSpecial === "plt11"}
    <main class="deck-stage">
      <section class="plt-shell" aria-label="Plataforma aérea PLT-11">
        <header class="plt-head">
          <div class="plt-title">
            <span class="plt-badge">Aparato especial</span>
            <h2>PLT-11 · Plataforma aérea HT3S-85</h2>
            <span class="plt-pill">Escenario especial · tu tendida sigue guardada</span>
          </div>
          <div class="plt-actions">
            <button type="button" class="plt-btn" onclick={() => openManual("networks")}>? Manual</button>
          </div>
        </header>
        {#if plt11Lab.Component}
          <plt11Lab.Component />
        {:else if plt11Lab.error}
          <div class="lazy-err" role="status"><span>{plt11Lab.error}</span><button type="button" onclick={() => plt11Lab.retry()}>Reintentar</button></div>
        {:else}
          <p class="lazy-note" role="status">Cargando módulo PLT-11…</p>
        {/if}
      </section>
    </main>
  {:else if activeSpecial !== null}
    <main class="deck-stage">
      {#if networksLab.Component}
        <networksLab.Component
          methodId={scenario.methodId}
          activeLab={activeSpecial}
          onSelectLab={(lab) => (sceneSession.specialScenario = lab)}
          onOpenManual={() => openManual("networks")}
        />
      {:else if networksLab.error}
        <div class="lazy-err" role="status"><span>{networksLab.error}</span><button type="button" onclick={() => networksLab.retry()}>Reintentar</button></div>
      {:else}
        <p class="lazy-note" role="status">Cargando escenario de red…</p>
      {/if}
    </main>
  {:else if workspaceView === "scene"}
    <main class="deck-stage">
      <div class="scene-subtabs" role="tablist" aria-label="Vistas de Escena y Fuego">
        <button type="button" role="tab" aria-selected={sceneSession.subView === "plan"} class:on={sceneSession.subView === "plan"} onclick={() => (sceneSession.subView = "plan")}>
          {phone ? "Planta 2D" : "Planta 2D · edificio y ruta"}
        </button>
        <button type="button" role="tab" aria-selected={sceneSession.subView === "3d"} class:on={sceneSession.subView === "3d"} onclick={() => (sceneSession.subView = "3d")}>
          {phone ? "Corte 3D" : "Corte 3D · estructura y humo"}
        </button>
        <button type="button" role="tab" aria-selected={sceneSession.subView === "fire"} class:on={sceneSession.subView === "fire"} onclick={() => (sceneSession.subView = "fire")}>
          {phone ? "Curvas fuego" : "Curvas de fuego · enfriamiento"}
        </button>
      </div>
      {#if sceneSession.subView === "fire"}
        {#if fireLab.Component}
          <fireLab.Component
            layFlowGpm={deliveredFlow(result) ?? 0}
            totalPumpFlowGpm={totalFlow ?? deliveredFlow(result) ?? 0}
            nozzlePressurePsi={result.nozzlePressurePsi}
            nozzlePattern={lineScenario.nozzle.pattern}
            nozzleDesign={lineScenario.nozzle.design}
            tankRemainingGal={liveTank && !scenario.source.hydrant && !scenario.source.pool ? liveTank.remainingGal : null}
            scenarioName={scenarioTitle}
            pumpPsi={pumpResult.pump?.pressurePsi ?? scenario.source.pressurePsi}
            mainHoseSizeId={lineScenario.sections[0]?.hoseSizeId ?? null}
            onAdjustPressure={adjustLayPressure}
            onSwapHose={lineScenario.sections.length ? swapActiveLineHose : undefined}
            onReturnToLay={() => (workspaceView = "lay")}
            onOpenManual={() => openManual("fire")}
          />
        {:else if fireLab.error}
          <div class="lazy-err" role="status"><span>{fireLab.error}</span><button type="button" onclick={() => fireLab.retry()}>Reintentar</button></div>
        {:else}
          <p class="lazy-note" role="status">Cargando curvas de fuego…</p>
        {/if}
      {:else if !lineScenario.sections.length}
        <div class="scene-empty" role="status">
          <strong>Esta descarga aún no tiene manguera conectada.</strong>
          <p>Agrega al menos un tramo en Tendida para trazar la ruta en Planta 2D y Corte 3D, o pasa a Curvas de fuego.</p>
          <div class="scene-empty-actions">
            <button type="button" onclick={() => (workspaceView = "lay")}>Ir a Tendida</button>
            <button type="button" onclick={() => (sceneSession.subView = "fire")}>Ver Curvas de fuego</button>
          </div>
        </div>
      {:else if spatialPlanLab.Component}
        <spatialPlanLab.Component
          line={lineScenario}
          path={view.path}
          {result}
          mode={sceneSession.subView === "3d" ? "3d" : "plan"}
          onIntent={runIntent}
          onOpenFireLab={() => (sceneSession.subView = "fire")}
          onOpenManual={() => openManual("spatial")}
        />
      {:else if spatialPlanLab.error}
        <div class="lazy-err" role="status"><span>{spatialPlanLab.error}</span><button type="button" onclick={() => spatialPlanLab.retry()}>Reintentar</button></div>
      {:else}
        <p class="lazy-note" role="status">Cargando escena espacial…</p>
      {/if}
    </main>
  {/if}
  {/if}
</div>

<MainMenu open={menuOpen} full={phone} {...menu} name={scenario.name} onName={(name) => runIntent({ kind: "set-name", name })} {saveStatus} onClose={() => (menuOpen = false)} />
<dialog class="planner st" bind:this={planner} aria-labelledby="planner-title" onclose={() => (plannerOpen = false)} onclick={(e) => e.target === planner && planner?.close()}>
  <header><h2 id="planner-title">Caudal objetivo</h2><button type="button" class="st-icon" aria-label="Cerrar" onclick={() => (plannerOpen = false)}><Icon name="close" size={24} /></button></header>
  {#if plannerOpen && !plannerOff}
    <TargetFlowPlanner line={lineScenario} pump={scenario.source.pump} currentPumpPsi={pumpResult.pump ? pumpResult.pump.pressurePsi : scenario.source.pressurePsi} onApplyPressure={(pressurePsi) => runIntent({ kind: "set-source-pressure", pressurePsi })} />
  {/if}
</dialog>
<input class="file-input" type="file" accept=".json,application/json" bind:this={fileInput} onchange={e => importFile(e.currentTarget.files?.[0])} aria-label="Importar archivo de escenario" />
<ScenarioPicker
  bind:this={picker}
  {examples}
  {practices}
  documentOf={(id) => content.byId.get(id)?.scenario}
  document={activeDocument}
  current={edited ? null : presetId}
  {activeSpecial}
  full={phone}
  beside={split}
  bind:open={pickerOpen}
  onPick={choosePreset}
  onPickSpecial={chooseSpecialScenario}
  onOpenSaved={(s) => loadShared(s, true)}
/>
<ScenarioText mode={textMode} text={textMode === "copy" ? textCopy : ""} error={pasteError} onOpen={openPasted} onClose={() => (textMode = null)} />
{#if notice}
  <div class="notice st" class:beside={wide && split} role="status">
    <span>{notice}</span>
    {#if noticeAction}<button type="button" class="st-pill" onclick={noticeAction.run}>{noticeAction.label}</button>{/if}
  </div>
{/if}
<Tour running={touring} {phone} {scenario} {selection} onFit={() => (fitSignal += 1)} onDeselect={deselect} onEnd={() => (touring = false)} />

{#if storageReady && NFA_PRACTICE}
  {#key practiceEpoch}
  <FireFlowPractice open={practiceOpen} doc={activeDocument} readings={practiceReadings} revealed={practiceRevealed} guesses={workspace.guesses} onReveal={revealPractice} onClose={() => practiceOpen = false} onCompareHoses={diameterPractice ? inspectPracticeHose : undefined} onExerciseIntent={runExerciseIntent} />
{/key}
{/if}

<Novedades open={novedadesOpen} {unread} onClose={closeNovedades} />
{#if drillsDialog.Component}
  <drillsDialog.Component
    open={drillsOpen}
    activeDrillId={activeDrill?.id ?? null}
    liveActive={timeline.active}
    onStartDrill={startDrill}
    onStartLiveCurrent={startLiveCurrent}
    onClose={() => (drillsOpen = false)}
  />
{/if}

{#if academyDialog.Component}
  <academyDialog.Component
    open={academyOpen}
    {activeDocument}
    activeLine={!network && lineScenario.sections.length ? lineScenario : null}
    pump={scenario.source.pump}
    onLoadDocument={(doc) => loadShared(doc, true)}
    onClose={() => (academyOpen = false)}
  />
{/if}

{#if fieldManualDialog.Component}
  <fieldManualDialog.Component
    open={manualOpen}
    initialSection={manualSection}
    onClose={() => (manualOpen = false)}
  />
{/if}

{#if waterHammerDialog.Component}
  <waterHammerDialog.Component
    open={waterHammerOpen}
    seed={waterHammerSeed}
    onClose={() => (waterHammerOpen = false)}
    onOpenManual={() => {
      waterHammerOpen = false;
      openManual("lay");
    }}
  />
{/if}

<UpdateBanner />

<Settings
  open={settingsOpen}
  onClose={() => (settingsOpen = false)}
  {scenario}
  onIntent={runIntent}
  compareId={comparing}
  onCompare={setCompare}
  {showGauges}
  {trueScale}
  onView={setViewPreference}
  theme={viewPrefs.theme}
  onTheme={setTheme}
/>

<style>
  /* Layout by width: docs/UX.md §6. */
  .app { min-width: 0; }
  .app.split { background: var(--street-sign); color: var(--street-ink); }
  .wait { padding: 14px 12px 8px 20px; }
  .stage { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .street { flex: 1; min-width: 0; min-height: 0; overflow: hidden; background: var(--street-sky); }
  .drawer-wrap { display: grid; min-width: 0; min-height: 0; background: var(--street-sign); }

  /* A computer: the street and what is under it | the drawer, always in view. */
  .app.split.wide { display: grid; grid-template-columns: minmax(0, 1fr) 336px; grid-template-areas: "stage drawer" "results drawer"; }
  .wide .stage { grid-area: stage; height: 100dvh; min-height: 520px; }
  /* The pump panel grows under a notice instead of squeezing its gauges. */
  .wide .stage.tall { height: auto; min-height: 100dvh; }
  .wide .drawer-wrap { grid-area: drawer; position: sticky; top: 0; height: 100dvh; align-self: start; border-left: 3px solid var(--street-ink); }
  .wide .street { border-top: 3px solid var(--street-ink); }
  .wide .results { grid-area: results; padding: 14px 20px 24px; border-top: 3px solid var(--street-ink); background: var(--bg); color: var(--ink); }

  /* A phone upright: the street stays, the drawer scrolls under it. */
  .app.split.portrait { display: flex; flex-direction: column; height: var(--viewport-height, 100dvh); overflow: hidden; }
  .portrait .stage { flex: none; }
  .portrait .street { flex: none; height: var(--street-height); border-block: 3px solid var(--street-ink); }
  .portrait .drawer-wrap { flex: 1; }
  /* On its side: the drawer goes to the right. */
  .app.split.landscape { display: grid; grid-template-columns: minmax(0, 1fr) 336px; height: var(--viewport-height, 100dvh); overflow: hidden; padding: 0 env(safe-area-inset-right) 0 env(safe-area-inset-left); }
  .landscape .drawer-wrap { border-left: 3px solid var(--street-ink); }
  .landscape .street { border-top: 3px solid var(--street-ink); }

  .top { display: flex; align-items: center; gap: 8px 22px; min-height: 62px; padding: 0 20px; }
  h1 { min-width: 0; margin: 0; font-size: 26px; font-weight: 700; line-height: 1.05; }
  .scenario { display: flex; align-items: center; gap: 8px; max-width: 100%; min-height: 46px; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; }
  .scenario span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  .tabs { display: flex; flex: none; border: 2.5px solid var(--street-ink); border-radius: 4px; overflow: hidden; margin-left: auto; }
  .tabs button { min-height: 44px; padding: 0 14px; border: 0; background: none; font-size: 17px; font-weight: 600; white-space: nowrap; }
  .tabs button + button { border-left: 2.5px solid var(--street-ink); }
  .tabs button[aria-selected="true"] { background: var(--street-ink); color: var(--street-sign); }
  .tabs button:focus-visible { outline-offset: -5px; }
  .tools { flex: none; }
  .back { margin-left: auto; }
  .app:not(.split) .top { border-bottom: 3px solid var(--street-ink); }
  .portrait .top { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 8px; min-height: 0; padding: 4px 8px 8px 12px; }
  .portrait .tools { grid-area: 1 / 2; }
  .portrait h1 { grid-area: 1 / 1; font-size: 21px; }
  .portrait :is(.tabs, .back) { grid-column: 1 / -1; margin: 4px 4px 0 0; }
  .portrait .tabs button { flex: 1; }
  .landscape .top { min-height: 52px; padding: 0 10px 0 12px; gap: 8px; }
  .landscape h1 { font-size: 17px; }
  .landscape .tabs button { padding: 0 9px; font-size: 14px; }
  @media (min-width: 1024px) and (max-width: 1240px) {
    .wide .top { gap: 12px; padding: 0 14px; }
    .wide h1 { font-size: 21px; }
    .wide .tabs button { padding: 0 9px; }
  }
  .cards-wrap { padding: 0 20px 14px; }
  .portrait .cards-wrap { padding: 0 10px 8px; }
  .landscape .cards-wrap { padding: 0 8px 6px; }
  @media (min-width: 1024px) and (max-width: 1240px) { .wide .cards-wrap { padding: 0 14px 12px; } }
  /* The strip closes the cards' board from below. */
  .joined .cards-wrap { --cards-radius: 4px 4px 0 0; padding-bottom: 0; }
  .stage :global(.strip) { flex: none; margin: 0 20px 14px; }
  @media (min-width: 1024px) and (max-width: 1240px) { .stage :global(.strip) { margin: 0 14px 12px; } }
  .notices { display: grid; gap: 6px; }
  /* Above the street they never take more than a third of the window. */
  .stage .notices { flex: none; max-height: 34dvh; overflow-y: auto; padding: 0 20px 12px; }
  .drawer-wrap .notices { padding: 8px 10px; }

  .results { display: grid; gap: var(--gap); align-content: start; min-width: 0; }
  .results.in-drawer { padding: 10px; background: var(--bg); color: var(--ink); font-family: var(--font-ui); font-size: 14px; }
  .deck-stage { display: grid; gap: 10px; min-width: 0; max-width: 2000px; margin: 0 auto; padding: 12px 12px 24px; align-content: start; }
  .file-input { display: none; }
  .planner { width: min(420px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); margin: auto; padding: 8px 16px 16px; border: 3px solid var(--street-ink); border-radius: 6px; overflow-y: auto; }
  .planner::backdrop { background: rgb(16 33 63 / 0.35); }
  .planner header { display: flex; align-items: center; justify-content: space-between; margin-right: -10px; }
  .planner h2 { margin: 0; font-size: 26px; }
  .scene-subtabs {
    display: flex;
    gap: 4px;
    padding: 3px;
    border-radius: var(--radius-sm);
    background: var(--band);
    border: 1px solid var(--line);
  }
  .scene-subtabs button {
    flex: 1 1 0;
    min-height: 44px;
    padding: 4px 10px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 13px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .scene-subtabs button.on {
    background: var(--surface);
    border-color: var(--line-strong);
    color: var(--accent);
    box-shadow: 0 1px 2px rgba(15, 23, 34, 0.08);
  }
  .scene-empty {
    display: grid;
    gap: 8px;
    padding: 18px 16px;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-card);
  }
  .scene-empty p { margin: 0; color: var(--muted); font-size: 13.5px; line-height: 1.45; }
  .scene-empty-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .scene-empty-actions button {
    min-height: 44px;
    padding: 0 14px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line-strong);
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: 13px;
    font-weight: 650;
    cursor: pointer;
  }
  .scene-empty-actions button:first-child { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .plt-shell {
    display: grid;
    gap: 12px;
    padding: 14px;
    border-radius: var(--radius);
    background: var(--panel);
    color: var(--panel-ink);
    border: 1px solid var(--panel-line);
    box-shadow: var(--shadow-card);
  }
  .plt-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 14px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--panel-line);
  }
  .plt-title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
  .plt-badge {
    padding: 3px 8px;
    border-radius: 4px;
    background: rgba(56, 189, 248, 0.16);
    border: 1px solid rgba(56, 189, 248, 0.45);
    color: #7dd3fc;
    font-size: 11px;
    font-weight: 750;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .plt-title h2 { margin: 0; font-size: 17px; color: #fff; }
  .plt-pill {
    padding: 3px 9px;
    border-radius: 999px;
    border: 1px solid var(--panel-line);
    background: var(--panel-well);
    color: var(--panel-muted);
    font-size: 11px;
    font-weight: 600;
  }
  .plt-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .plt-btn {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 7px;
    border: 1px solid var(--panel-line);
    background: var(--panel-2);
    color: var(--panel-muted);
    font: inherit;
    font-size: 12.5px;
    font-weight: 650;
    cursor: pointer;
  }
  .plt-btn:hover { color: #fff; border-color: var(--accent); }
  /* A brief message: a filled sign at the bottom, clear of the header and the drawer. */
  .notice { position: fixed; left: 20px; bottom: max(20px, env(safe-area-inset-bottom)); z-index: 60; display: flex; align-items: center; justify-content: space-between; gap: 16px; max-width: min(640px, calc(100vw - 40px)); min-height: 56px; padding: 6px 16px; border: 2.5px solid var(--street-sign); border-radius: 6px; background: var(--street-ink); color: var(--street-sign); font-weight: 600; }
  .notice.beside { max-width: min(640px, calc(100vw - 376px)); }
  .notice:has(button) { padding-right: 7px; }
  .notice .st-pill { border-color: var(--street-sign); background: none; }
  @media (max-width: 639px) { .notice { left: 10px; right: 10px; bottom: max(10px, env(safe-area-inset-bottom)); max-width: none; } }
  .card { background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-card); padding: 12px 14px; }
  .card summary { cursor: pointer; color: var(--accent); }
  .card[open] summary { margin-bottom: 12px; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 14px; }
  td, th { padding: 6px 8px; text-align: right; border-bottom: 1px solid var(--line); }
  td:first-child, th:first-child { text-align: left; }

  .lazy-note, .lazy-err {
    margin: 0;
    padding: 18px 14px;
    border-radius: var(--radius);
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

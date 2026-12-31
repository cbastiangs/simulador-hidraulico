<script lang="ts">
  import { beforeNavigate } from "$app/navigation";
  import { u } from "$lib/display-units.svelte.ts";
  import { deliveredFlow, idealPumpPsi, isUnderRated, pumpNoteText, supplyFails, type OutletReading } from "$lib/readings.ts";
  import { lowNozzle, outletPart, panelOutlets, panelWater, type PanelPart } from "$lib/pump-panel.ts";
  import { resolvedNozzle, withElementIds, type ScenarioBranch } from "$hydraulics/scenario.ts";
  import { pathResult, readingsById, type TreeSegmentResult } from "$hydraulics/solve.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import { powerSplit } from "$hydraulics/power.ts";
  import { tick, untrack } from "svelte";
  import EmptyPumpCanvas from "$lib/components/EmptyPumpCanvas.svelte";
  import Canvas from "$lib/components/Canvas.svelte";
  import Drawer from "$lib/components/drawer/Drawer.svelte";
  import Icon from "$lib/components/drawer/Icon.svelte";
  import HeaderTools from "$lib/components/HeaderTools.svelte";
  import FieldManual, { type ManualSection } from "$lib/components/FieldManual.svelte";
  import CommentForm from "$lib/components/CommentForm.svelte";
  import MainMenu from "$lib/components/MainMenu.svelte";
  import { blankLine, setSectionHose } from "../model/commands/edit.ts";
  import Settings from "$lib/components/Settings.svelte";
  import SiteNote from "$lib/components/SiteNote.svelte";
  import PumpTable from "$lib/components/PumpTable.svelte";
  import { isTyping } from "$lib/typing.ts";
  import { addCompanyFile, CompanyFileError, isCompanyFile, saveAllLays } from "$lib/company-file.ts";
  import ScenarioText from "$lib/components/ScenarioText.svelte";
  import Tour, { tourSeen } from "$lib/components/Tour.svelte";
  import * as share from "$lib/share.ts";
  import { selectionExists, type Selection } from "../model/selection.ts";
  import { leafPaths } from "../model/commands/branch.ts";
  import { lineTo, segmentAt } from "../model/line.ts";
  import { EXAMPLES, PRACTICES } from "../model/content/catalog.ts";
  import { loadContentLibrary } from "../model/content/library.ts";
  import { leafColor } from "$lib/line-colors.ts";
  import ScenarioPicker, { type PickerGroup } from "$lib/components/ScenarioPicker.svelte";
  import Novedades from "$lib/components/Novedades.svelte";
  import { markSeen, unreadOnOpen, type Release } from "$lib/novedades.ts";
  import { tankMinutes } from "$hydraulics/tank.ts";
  import { downloadJson, downloadScenario } from "$lib/library.ts";
  import ReadingCards from "$lib/components/ReadingCards.svelte";
  import Results from "$lib/components/results/Results.svelte";
  import SaveRow from "$lib/components/strip/SaveRow.svelte";
  import Strip from "$lib/components/strip/Strip.svelte";
  import type { TourHands, TourView } from "$lib/tour-steps.ts";
  import { GuideRun } from "$lib/guide-run.svelte.ts";
  import { changeTags, changeText } from "$lib/format/xray.ts";
  import { offers } from "$lib/availability.ts";
  import FaultCard from "$lib/components/FaultCard.svelte";
  import LiveRunBar from "$lib/components/LiveRunBar.svelte";
  import UpdateBanner from "$lib/components/UpdateBanner.svelte";
  import { lazyComponent } from "$lib/lazy.svelte.ts";

  // Heavy on-demand views and dialogs are code-split into separate immutable chunks
  // (still pre-cached offline by src/service-worker.ts) to keep initial mobile loads fast.
  const street3d = lazyComponent(() => import("$lib/components/Street3D.svelte"));
  const operatorPanel = lazyComponent(() => import("$lib/components/operator/OperatorPanel.svelte"));
  const pumpPanel = lazyComponent(() => import("$lib/components/panel/PumpPanel.svelte"));
  const panelDrawer = lazyComponent(() => import("$lib/components/panel/PanelDrawer.svelte"));
  const networksLab = lazyComponent(() => import("$lib/components/NetworksLab.svelte"));
  const plt11Lab = lazyComponent(() => import("$lib/components/Plt11Lab.svelte"));
  const fireLab = lazyComponent(() => import("$lib/components/FireLab.svelte"));
  const spatialPlanLab = lazyComponent(() => import("$lib/components/SpatialPlanLab.svelte"));
  const waterHammerDialog = lazyComponent(() => import("$lib/components/WaterHammerDialog.svelte"));
  const drillsDialog = lazyComponent(() => import("$lib/components/DrillsDialog.svelte"));
  const academyDialog = lazyComponent(() => import("$lib/components/AcademyDialog.svelte"));
  import type { WaterHammerSeed } from "$lib/components/WaterHammerLab.svelte";
  import { quickEventsFor, type QuickEvent } from "../model/timeline.ts";
  import { drillById, type DrillDefinition } from "../model/drills.ts";
  import { runsOf } from "$lib/geometry/world.ts";
  import {
    captureSnapshot,
    operatingCliffs,
    type OperatingCliff,
    type PinnedSnapshot,
  } from "../model/selectors/xray.ts";
  import { PAGES } from "$lib/seo.ts";
  import { layKey, parseDocument, pathKey, wrapScenario, type AppDocument } from "../model/document.ts";
  import { exerciseReadings } from "$lib/fire-flow.ts";
  import DischargeComparison from "$lib/components/DischargeComparison.svelte";
  import PracticeSummary from "$lib/components/PracticeSummary.svelte";
  import FireFlowPractice from "$lib/components/FireFlowPractice.svelte";
  import type { Intent } from "../model/commands/intents.ts";
  import type { CanvasTools } from "$lib/canvas/tools.ts";
  import type { ExerciseIntent } from "../model/commands/exercise.ts";
  import { exerciseReasonText, intentReasonText } from "$lib/format/intents.ts";
  import { getWorkspace, type SaveState, type SaveTrouble } from "../state/workspace.svelte.ts";
  import { workingText } from "../state/storage.ts";
  import { setCompare, setTheme, setViewPreference, viewPrefs } from "../state/prefs.svelte.ts";
  import { running, solveTruck, tankOutGpm } from "../model/operator.ts";
  import HeldRow from "$lib/components/strip/HeldRow.svelte";
  import { sceneSession, specialScenarioTitle, type SpecialScenarioId } from "../state/session.svelte.ts";

  $effect(() => {
    if (sceneSession.specialScenario === "plt11") plt11Lab.load();
    else if (sceneSession.specialScenario !== null) networksLab.load();
    else if (workspaceView === "pump-panel") { pumpPanel.load(); panelDrawer.load(); }
    else if (workspaceView === "operate") operatorPanel.load();
    else if (workspaceView === "scene") {
      if (sceneSession.subView === "fire") fireLab.load();
      else spatialPlanLab.load();
    }
  });
  $effect(() => {
    if (inSpace) street3d.load();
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
  const scenarioTitle = $derived(scenario.name.trim() || "Tendida sin nombre");
  const activeSpecial = $derived(sceneSession.specialScenario);
  const displayTitle = $derived(activeSpecial ? specialScenarioTitle(activeSpecial) : scenarioTitle);
  /** The lay a first visit opens on, as it came: the tab then names the simulator, not the lay (UX.md §4). */
  const untouched = $derived(!activeSpecial && !edited && presetId === DEFAULT_PRESET);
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
  /** The section a screen's own help opened the manual at. */
  let manualSection = $state<ManualSection>("lay");
  function openManual(section: ManualSection) {
    manualSection = section;
    menuStart = "manual";
    menuOpen = true;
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
  /** Which window on the one simulation is open: the lay, the pump with its numbers, the truck's own controls, or Escena y Fuego. `/operador` opens them too. */
  const workspaceView = $derived(sceneSession.screen);
  /** The lay's street in 3D (UX.md §11): a way to look at it, so it is not remembered. */
  const inSpace = $derived(sceneSession.inSpace);
  function showLay(space: boolean) {
    sceneSession.inSpace = space;
    sceneSession.screen = "lay";
  }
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
    const compactLandscape = matchMedia("(min-width: 560px) and (max-width: 1023.98px) and (max-height: 600px) and (orientation: landscape)");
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
  let canvas = $state<{ tools: CanvasTools }>();

  function select(s: Selection) {
    selection = s;
  }
  /** Tap on empty street or Esc: no part is open. */
  function deselect() {
    selection = null;
  }
  /** A part of another line was tapped on the street: that line becomes the edited one. */
  function pickOn(path: string[], s: Selection) {
    selectedPath = path;
    select(s);
  }
  /** A tap on the open part's row closes it again. */
  const toggleSelect = (s: Selection) => (JSON.stringify(s) === JSON.stringify(selection) ? deselect() : select(s));

  // Every edit is a typed intent; the workspace applies it and owns history.
  let fitSignal = $state(0);
  function runIntent(intent: Intent) {
    const changesWater = intent.kind === "set-tank" || intent.kind === "set-tank-level" ||
      intent.kind === "refill-tank" || intent.kind === "set-water-source" ||
      intent.kind === "set-hydrant" || intent.kind === "set-pool" || intent.kind === "apply-apparatus";
    if (changesWater) pauseTank();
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

  const takeBack = (drag: string) => workspace.takeBack(drag);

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
    pauseTank();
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
    pauseTank();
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
    if (isTyping(event) || document.querySelector("dialog[open]")) return;
    // Esc clears the selection, unless something is open over the street or the list: that closes first, and by itself.
    if (event.key === "Escape" && !document.querySelector("[role=menu], [data-over]")) return workspaceView === "pump-panel" ? void (panelPart = null) : deselect();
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
  /** The truck as every screen shows it; a black-box frame has only its lay. */
  const truck = $derived(scrubbed ? solveTruck(scenario, running(scenario), { wet: !tankEmpty, primed: true }) : workspace.truck);
  const solution = $derived(truck.solution);
  const held = $derived(scrubbed ? null : workspace.held);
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
    ? workspace.solve(setSectionHose(scenario, 0, "1-1/2")).solution.root.result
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
    const out: Record<string, OutletReading> = {};
    const walk = (node: TreeSegmentResult, path: string[]) => {
      if (path.length) out[pathKey(path)] = { flowGpm: deliveredFlow(node.result), isolated: node.isolated, nozzlePsi: node.branches.length ? null : node.outletPressurePsi, low: lowNozzle(segmentAt(scenario, path) as ScenarioBranch, node) };
      for (const b of node.branches) walk(b, [...path, b.id!]);
    };
    if (network) walk(network.root, []);
    return out;
  });
  const outletFlows = $derived(Object.fromEntries(Object.entries(outlets).map(([key, o]) => [key, o.flowGpm])));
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
  // `Vista` (UX.md §6): changes no number; remembered per browser.
  const showGauges = $derived(viewPrefs.showGauges);
  const trueScale = $derived(viewPrefs.trueScale);
  // Novedades (UX.md §8.6): said once after an update, and marked in the menu until read.
  let unread = $state<Release[]>([]);
  function readNews() { unread = []; markSeen(); }
  function sayNews() {
    say("El simulador cambió.", { label: "Ver novedades", run: () => { notice = ""; noticeAction = null; menuStart = "news"; menuOpen = true; } });
    markSeen();
  }
  const comparing = $derived(compareId !== null && compareId !== scenario.methodId ? compareId : null);
  const referenceNetwork = $derived(comparing && network ? workspace.solve(scenario, comparing).solution : null);
  const comparisonResult = $derived(comparing ? referenceNetwork ? pathReading(referenceNetwork.root, view.path) : workspace.solve(scenario, comparing).solution.root.result : null);
  /** The whole lay's power split (MODEL.md §3.8); on a single line, only the pump's power is read from it. */
  const power = $derived(powerSplit(network?.root ?? result));
  const reference = $derived(comparisonResult?.pump?.pressurePsi === null ? null : comparisonResult);
  const referencePower = $derived(referenceNetwork && referenceNetwork.root.result.pump?.pressurePsi !== null ? powerSplit(referenceNetwork.root) : null);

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
  /** The menu opens at its first page, or at the text the browser would not copy. */
  let menuStart = $state<"main" | "copy" | "manual" | "news">("main");
  function openPicker(group?: PickerGroup) {
    picker.show(group ?? (activeSpecial ? "special" : activeDocument.exercise ? "practices" : "examples"));
  }
  /** Changed since the preset was loaded, or the tank run has moved: what "Reiniciar" would undo. */
  const runMoved = $derived(workspace.run.remainingGal !== null && workspace.run.remainingGal !== (scenario.source.tank?.remainingGal ?? null));
  const canReset = $derived(edited || runMoved || held !== null);
  function newLine() {
    sceneSession.specialScenario = null;
    workspace.restartPractice();
    pauseClock();
    endTour();
    applyDocument(wrapScenario(withElementIds(blankLine(scenario))));
    workspace.resetRun();
    workspace.putToWork();
    selectedPath = [];
    loads += 1;
    deselect();
  }
  function resetPreset() {
    sceneSession.specialScenario = null;
    workspace.restartPractice();
    pauseClock();
    endTour();
    applyDocument(base);
    workspace.resetRun();
    workspace.putToWork();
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
  let noticeBox: HTMLDivElement | undefined = $state();
  /** A notice with a button stays longer, so a tap anywhere else puts it away. */
  function tapAway(event: PointerEvent) {
    if (!noticeAction || noticeBox?.contains(event.target as Node)) return;
    clearTimeout(noticeTimer);
    notice = "";
    noticeAction = null;
  }
  /** A scenario from outside becomes what Reiniciar returns to, and is an undo step when it replaces another. */
  function loadShared(next: AppDocument, undoable: boolean, preset: string | null = null, keep = true) {
    sceneSession.specialScenario = null;
    // A notice about the lay being replaced (e.g. "Tendida anterior") must not outlive it.
    clearTimeout(noticeTimer);
    notice = "";
    noticeAction = null;
    pauseClock();
    endTour();
    workspace.load(next, undoable, preset, keep);
    practiceOpen = NFA_PRACTICE && !!next.exercise;
    selectedPath = [];
    opened += 1;
    loads += 1;
    deselect();
  }
  const TOUR_OFFER = { label: "Ver recorrido", run: () => startTour() };
  /** The address asked for a drill, which is not offered: its notice is not covered by another. */
  let drillAsked = false;
  /** Opens the lay a link names; false when the address names none. */
  async function openLink() {
    const fragment = location.hash;
    if (!fragment) return false;
    const drillMatch = fragment.match(/^#simulacro=([a-z0-9-]+)$/i);
    const asked = drillMatch ? drillById(drillMatch[1]) : null;
    if (drillMatch && !(asked && offers(asked.kind === "live" ? "live-runs" : "drills"))) {
      // Old links and printed QR codes still open the app, and say why there is no drill.
      drillAsked = true;
      say("Ese simulacro no está disponible por ahora.", tourSeen() ? null : TOUR_OFFER);
      history.replaceState(history.state, "", location.pathname + location.search);
      return false;
    }
    if (asked) {
      startDrill(asked);
      history.replaceState(history.state, "", location.pathname + location.search);
      return true;
    }
    let opened = false;
    try {
      const next = await share.fromFragment(fragment);
      if (!next) return false;
      // The person's own lay is opened first, so that the link's replaces it as one step that can be undone.
      // It also stays the stored one until the link's is edited: closing the page loses nothing.
      const mine = workspace.ready || boot();
      const same = mine && layKey(next) === layKey(activeDocument);
      loadShared(next, mine, null, !mine);
      showLay(false);
      opened = true;
      // A first visit by a link is offered the tour rather than shown it over the lay it was sent (UX.md §8.4).
      // The header names the lay, so the notice does not repeat it.
      if (mine && !same) say("Tendida abierta desde el enlace", { label: "Volver a la mía", run: () => { notice = ""; noticeAction = null; undo(); } });
      else if (tourSeen()) say("Tendida abierta desde el enlace");
      else say("Tendida abierta desde el enlace. ¿Primera vez aquí?", TOUR_OFFER);
    } catch (error) {
      say(error instanceof share.ShareError ? error.message : "No se pudo abrir el enlace.");
    }
    // The address stops naming the lay once it is open: edits would make it stale.
    history.replaceState(history.state, "", location.pathname + location.search);
    return opened;
  }
  // The welcome tour (UX.md §8.4): on a first visit, unless a link opened a lay.
  let touring = $state(false);
  /** The tour's card is this tall; a phone's list ends above it. */
  let tourTall = $state(0);
  /** Its story is about one lay: opening another ends it. */
  function endTour() {
    touring = false;
    tourTall = 0;
  }
  let tourInvites = $state(false);
  function startTour(invite = false) {
    tourInvites = invite;
    notice = "";
    noticeAction = null;
    sceneSession.specialScenario = null;
    workspace.putToWork();
    showLay(false);
    deselect();
    fitSignal += 1;
    touring = true;
  }
  /** Opens the lay left here last time, and starts saving; whether there was one. */
  function boot(): boolean {
    const restored = workspace.restore();
    workspace.finishBoot();
    return restored;
  }
  $effect(() => {
    untrack(async () => {
      const wasReady = workspace.ready;
      const linked = await openLink();
      const restored = !workspace.ready && boot();
      // A first visit gets the tour (or its offer), never the history of changes.
      unread = unreadOnOpen(!tourSeen());
      // A reopened lay is named, with the way back to the starting example (UX.md "Guided scenarios").
      if (drillAsked) return;
      // What is new comes before it: the example is always in `Abrir o guardar`.
      if (!linked && unread.length > 0) sayNews();
      else if (restored) say("Abrimos tu tendida anterior", { label: "Volver al ejemplo", run: () => { notice = ""; noticeAction = null; choosePreset(DEFAULT_PRESET); } });
      if (!wasReady && !linked && !restored && !tourSeen()) startTour(true);
    });
    const changed = () => openLink();
    addEventListener("hashchange", changed);
    return () => removeEventListener("hashchange", changed);
  });
  let textCopy = $state("");
  async function copy(kind: "link" | "text") {
    const text = kind === "link" ? await share.linkOf(activeDocument, location.href) : share.toText(activeDocument);
    try {
      await navigator.clipboard.writeText(text);
      say(kind === "link" ? "Enlace copiado: quien lo abra ve esta tendida" : "Tendida copiada como texto");
    } catch {
      textCopy = text;
      menuStart = "copy";
      menuOpen = true;
    }
  }
  /** Why the text could not be opened, or null once it is. */
  async function openPasted(text: string): Promise<string | null> {
    try {
      const next = await share.fromText(text);
      menuOpen = false;
      loadShared(next, true);
      say(`Tendida pegada: ${next.scenario.name}`);
      return null;
    } catch (error) {
      return error instanceof share.ShareError ? error.message : "No se pudo abrir.";
    }
  }
  let fileInput: HTMLInputElement | undefined;
  const storageReady = $derived(workspace.ready);
  const SAVE_STATUS: Record<SaveState, string> = {
    restoring: "Recuperando la última tendida…",
    saved: "Última tendida guardada automáticamente en este navegador",
    pending: "Guardando la última tendida…",
    "restore-failed": "No se pudo recuperar la última tendida. No se sobrescribirá: guarda una copia en Mis tendidas o exporta tu trabajo.",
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
      const text = await file.text();
      const raw: unknown = JSON.parse(text);
      if (isCompanyFile(raw)) {
        const { lays, added } = addCompanyFile(text);
        loadShared(lays[0], true);
        say(added === 0 ? (lays.length === 1 ? "Archivo abierto: la tendida ya estaba en «Mis tendidas»" : "Archivo abierto: sus tendidas ya estaban en «Mis tendidas»; esta es la primera")
          : added < lays.length ? `${added === 1 ? "Una tendida guardada" : `${added} tendidas guardadas`} en «Mis tendidas»; las demás ya estaban`
          : lays.length === 1 ? "Una tendida guardada en «Mis tendidas»" : `${lays.length} tendidas guardadas en «Mis tendidas»; esta es la primera`, { label: "Ver todas", run: () => { notice = ""; noticeAction = null; openPicker("saved"); } });
      } else {
        const next = parseDocument(raw);
        loadShared(next, true); say(`Archivo abierto: ${next.scenario.name}`);
      }
    } catch (error) { say(error instanceof CompanyFileError ? error.message : "No se pudo abrir: el archivo debe ser una tendida guardada desde el simulador, de hasta 1 MB."); }
    if (fileInput) fileInput.value = "";
  }

  function saveAll() {
    try {
      const { saved, total } = saveAllLays(activeDocument);
      say(saved < total ? `Guardadas ${saved} de ${total} tendidas: es el máximo de un archivo` : saved === 1 ? "Archivo guardado con esta tendida" : `Archivo guardado con ${saved} tendidas`);
    } catch (error) { say(error instanceof CompanyFileError ? error.message : "No se pudo guardar el archivo."); }
  }

  const clockRunning = $derived(workspace.run.running);
  const totalFlow = $derived(pumpResult.pump?.status === "empty" ? 0 :
    (pumpResult.pump?.pressurePsi === null || (network ? !network.balanced : pumpResult.issues.length > 0)) ? null : pumpResult.flowGpm);
  /** What the tank gives, net of what goes back to it. */
  const tankOut = $derived(truck.feed === "tank" ? tankOutGpm(truck) : totalFlow);
  const endurance = $derived(liveTank ? tankMinutes(liveTank, tankOut === null ? null : Math.max(0, tankOut)) : null);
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
  // A nozzle under its pressure is said on the nozzle, its card and its row, not again above the street.
  const cliffs = $derived(operatingCliffs(lineScenario, result, pumpResult, liveTank).filter((c) => c.code !== "nozzle-under-rated"));
  const togglePinA = () => { pinnedA = pinnedA ? null : liveSnapshot; };
  const updatePinA = () => { pinnedA = liveSnapshot; };
  const clearPinA = () => { pinnedA = null; };
  // The list says beside the part what is already wrong; the strip says what is close, and what the list leaves out.
  const pumpSays = $derived(pumpNoteText(scenario, pumpResult, network, u, true) !== "");
  const unsaid = (c: OperatingCliff) => c.code === "step-350" && c.severity === "active" && !pumpSays;
  const layLimits = $derived(cliffs.filter((c) => c.severity === "approaching" || unsaid(c) || (c.code === "automatic-under-pumped" && selection?.kind !== "nozzle")));
  const changes = $derived(pinnedA ? changeTags(pinnedA, liveSnapshot, u) : null);
  const compare = $derived(pinnedA ? { with: pinnedA.label === liveSnapshot.label ? "Comparas con lo guardado." : `Comparas con «${pinnedA.label}».`, text: changeText(pinnedA, liveSnapshot, u) } : null);
  function showLimit({ code, target }: OperatingCliff) {
    if (code === "tank-low" || code === "hydrant-zero-intake" || code === "pool-envelope") return openPanel("water");
    if (workspaceView === "pump-panel" && target === "pump") return openPanel("pump");
    sceneSession.screen = "lay";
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
  const water = $derived(panelWater(truck.scenario, pumpResult.pump, liveTank ?? null, u));
  const idealPsi = $derived(idealPumpPsi(lineScenario, scenario, result, network !== null));
  const dischargePsi = $derived(pumpResult.pump ? pumpResult.pump.pressurePsi : scenario.source.pressurePsi);
  const lineLow = $derived(!network && lineScenario.sections.length > 0 && isUnderRated(lineScenario.nozzle, result.state, result.nozzlePressurePsi));
  // What the welcome tour reads and does (UX.md §8.4).
  const tourView: TourView = $derived({
    hoses: lineScenario.sections.map((s) => ({ id: s.id!, hoseSizeId: s.hoseSizeId, diameterIn: s.diameterIn, lossPsi: readings.hoses.get(s.id!)?.frictionLossPsi ?? 0 })),
    selection,
    hasNozzle: lineScenario.nozzle.design !== "open-end",
    nozzleHeightM: lineScenario.sections.at(-1)?.endElevationM ?? 0,
    nozzlePsi: result.nozzlePressurePsi,
    low: lineLow,
    floorM: scenario.floorHeightM,
    pumpPsi: dischargePsi,
    idealPsi,
  });
  const tourHands: TourHands = {
    raiseNozzle: (byM) => {
      const last = lineScenario.sections.at(-1);
      if (last) runIntent({ kind: "move-coupling", line: view.path, sectionId: last.id!, runM: runsOf(lineScenario.sections).at(-1)!, elevationM: last.endElevationM + byM });
    },
    setPump: (pressurePsi) => runIntent({ kind: "set-source-pressure", pressurePsi }),
    open: (id) => select({ kind: "section", id }),
    setHose: (sectionId, hoseSizeId) => runIntent({ kind: "set-section-hose", line: view.path, sectionId, hoseSizeId }),
  };
  /** Opens a part of the panel; an outlet's line becomes the drawn one, so the cards read it. */
  function openPanel(part: PanelPart | null) {
    sceneSession.screen = "pump-panel";
    panelPart = part;
    const outlet = outletRows.find((o) => part === outletPart(o.id));
    if (outlet && !outlet.empty && view.path[0] !== outlet.id) selectLine(leafPaths(scenario).find((p) => p[0] === outlet.id) ?? view.path);
  }
  /** Taking a lever opens its outlet too, unless the list would then move the lever from under the finger. */
  const togglePanel = (part: PanelPart, taken = false) => {
    if (!taken || !panelOver) openPanel(part === panelOpen && !taken ? null : part);
  };
  /** Follow an outlet's line on the street. */
  function openLine(outletId: string | null) {
    if (outletId !== null) openPanel(outletPart(outletId));
    sceneSession.screen = "lay";
    deselect();
  }
  /** The cards on the panel: the pump and the line's outlet open here, the rest of the line on the street. */
  const panelSelection = $derived<Selection | null>(panelOpen === "pump" ? { kind: "pump" } : panelOpen?.startsWith("outlet:") && panelOpen === `outlet:${view.path[0]}` && lineScenario.nozzle.id ? { kind: "nozzle", id: lineScenario.nozzle.id } : null);
  function openCard(s: Selection, i: number) {
    if (s.kind === "pump") return togglePanel("pump");
    if (i === 1 && scenario.discharges && view.path.length) return togglePanel(outletPart(view.path[0]));
    sceneSession.screen = "lay";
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
    sceneSession.screen = drill.defaultView;
    selectedPath = [];
    loads += 1;
    deselect();
    if (drill.kind === "live") say(`Simulacro: ${drill.title}`);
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
  /** A practice of the operator's panel brings its own lay, and gives back the one that was open. */
  function changedLay() {
    selectedPath = [];
    loads += 1;
    deselect();
  }
  function leavePractice() {
    if (workspace.exitEvolution()) changedLay();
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

  const announce = (fired: ReturnType<typeof workspace.tickLive>) => { for (const ev of fired) say(`Radio · ${ev.title}`); };
  function advanceClock() { announce(workspace.tickLive(performance.now())); }
  /** Changing the water stops the draining tank, never a mission. */
  function pauseTank() { announce(workspace.pauseTank(performance.now())); }
  function pauseClock() { workspace.pauseLive(performance.now()); }
  function toggleClock() {
    if (clockRunning) pauseClock();
    else workspace.resume(performance.now());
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
  // The welcome tour speaks alone.
  const showGuide = $derived(!!guideRun && !guideRun.hidden && !touring);
  /** On the panel only a guide under way: some of its steps are done there. */
  const panelGuide = $derived(showGuide && guideRun!.page > 0);


  // ── The menu (UX.md §6) ───────────────────────────────────────────────────
  type Entry = { label: string; run: () => unknown; off?: string | boolean; live?: boolean };
  type MenuEntries = { redo: Entry; scene: Entry | null; practice: Entry[]; lay: Entry[]; send: Entry[]; bring: Entry[]; reset: Entry; help: Entry[] };
  const menu: MenuEntries = $derived({
    redo: { label: "Rehacer", run: redo, off: !canRedo || activeSpecial !== null },
    scene: offers("scene") ? { label: "Escena y Fuego", run: () => { sceneSession.specialScenario = null; sceneSession.screen = "scene"; } } : null,
    practice: [
      ...(offers("drills") ? [{ label: "Simulacros", run: () => (drillsOpen = true), live: !!activeDrill || timeline.active }] : []),
      ...(offers("live-runs") ? [{ label: "Simulacros por QR", run: () => (academyOpen = true) }] : []),
      ...(nfa ? [{ label: "Práctica NFA", run: openPractice }] : []),
      ...(offers("water-hammer") ? [{ label: "Golpe de ariete", run: openWaterHammer, off: waterHammerSeed ? "" : "Primero conecta una manguera" }] : []),
    ],
    lay: [
      { label: "Tendida nueva", run: newLine },
      { label: "Abrir o guardar", run: () => openPicker("saved") },
    ],
    send: [
      { label: "Copiar enlace", run: () => void copy("link") },
      { label: "Copiar como texto", run: () => void copy("text") },
      { label: "Guardar en un archivo", run: () => downloadScenario(activeDocument) },
      { label: "Guardar todas en un archivo", run: saveAll },
    ],
    bring: [
      { label: "Abrir un archivo", run: () => fileInput?.click() },
    ],
    reset: { label: "Reiniciar esta tendida", run: resetPreset, off: canReset ? "" : "Está como se abrió" },
    help: [
      { label: "Ver recorrido", run: () => startTour() },
    ],
  });
  const layView = $derived(!activeSpecial && workspaceView === "lay");
  /** The two screens with the cards on top and a drawer: the street and the pump panel. */
  const split = $derived(layView || (!activeSpecial && workspaceView === "pump-panel"));
  /** The street's height on a phone held upright: a fixed share, so nothing jumps as parts open. A pump without hoses shows its outlets there and needs more. */
  let appWidth = $state(390);
  /** The four tabs do not fit with their whole names. */
  const narrow = $derived(phone && appWidth < 360);
  // In 3D a street has depth as well as length, so it gets more of a phone's height.
  const streetHeight = $derived(!lineScenario.sections.length ? Math.round(viewportHeight * 0.45) : Math.round(Math.max(150, Math.min(appWidth * (inSpace ? 0.78 : 0.44), viewportHeight * (inSpace ? 0.37 : 0.4)))));
  // While typing on a phone the keyboard takes half the window; the cards give way.
  const typing = $derived(phone && keyboardBottom > 100);
  /** What the panel's list needs to be of use on a phone, px: about what the street leaves its own. */
  const LEAST_LIST_PX = 220;
  let windowHeight = $state(800);
  /** The heights of what is over the steel panel, of the panel, and of its place on a phone on its side. */
  let aboveTall = $state(0);
  let panelTall = $state(0);
  let placeTall = $state(0);
  /** While something is typed the cards are away and the window is shorter, and nothing moves for that. */
  const settled = (height: number, before: number) => (typing ? before : height);
  /** Upright it would leave the list a few lines: there both go in one scroll. */
  const panelOver = $derived(phone && !landscape && !layView && windowHeight - aboveTall - panelTall < LEAST_LIST_PX);
  const panelScrolls = $derived(panelOver || (landscape && panelTall > placeTall + 1));
  // The lay is not being kept: said on both screens until it is, or until it is hidden (UX.md §10.13).
  let troubleHidden = $state<SaveTrouble | null>(null);
  const downloadUnreadable = () => {
    try {
      downloadJson(workingText() ?? "", "tendida-anterior.json");
    } catch {
      say("Este navegador no deja leerla.");
    }
  };
  const trouble = $derived(workspace.saveTrouble === troubleHidden ? null : workspace.saveTrouble);
  const said = $derived(!!trouble || !!held || !!workspace.evolution);
  const layStrip = $derived(said || showGuide || !!pinnedA || layLimits.length > 0 || dischargePractice);
  const panelStrip = $derived(said || panelGuide || !!pinnedA || panelCliffs.length > 0 || dischargePractice);
</script>

<svelte:head><title>{untouched ? PAGES["/"].title : `${displayTitle} · Simulador hidráulico`}</title></svelte:head>
<svelte:window bind:innerHeight={windowHeight} onkeydown={onKey} onpointerdown={tapAway} />

{#snippet results()}
  <Results tree={scenario} line={lineScenario} {view} {result} {network} split={power} lines={budgetLines} compareId={comparing} {reference} {referenceNetwork} referenceSplit={referencePower} />
{/snippet}

{#snippet runBar()}
  {#if activeDrill?.kind === "fault" && drillEvaluation}
    <FaultCard drill={activeDrill} evaluation={drillEvaluation} onRestart={restartDrill} onOther={() => (drillsOpen = true)} onExit={exitDrill} />
  {:else if activeDrill || timeline.active}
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

{#snippet saving()}
  {#if trouble}<SaveRow {trouble} onDownload={downloadUnreadable} onForget={() => workspace.forgetUnreadable()} onSave={() => downloadScenario(activeDocument)} onHide={() => (troubleHidden = trouble)} />{/if}
  {#if held || workspace.evolution}<HeldRow {held} practice={workspace.evolution?.id ?? null} onWork={() => workspace.putToWork()} onOperate={() => (sceneSession.screen = "operate")} onLeave={leavePractice} />{/if}
{/snippet}

<!-- The guide, the comparison and near limits: joined under the cards on a computer, atop the list on a phone. -->
{#snippet strip(withGuide: boolean, limits: readonly OperatingCliff[])}
  <Strip saving={said ? saving : undefined} guide={withGuide ? guide : null} run={guideRun} first={layView ? 0 : 1} {compare} {limits} stacked={phone} extra={dischargePractice ? discharges : undefined} onSaveAgain={updatePinA} onStopComparing={clearPinA} onLimit={showLimit} />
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
  <HeaderTools {canUndo} {canRedo} onUndo={undo} onRedo={redo} onMenu={() => { menuStart = "main"; menuOpen = true; }} live={!!activeDrill || timeline.active} history={!activeSpecial} redo={!phone || landscape} spread={split && !(phone && !landscape)} />
{/snippet}

{#snippet resultsBelow()}<div class="results in-drawer">{@render results()}<SiteNote /></div>{/snippet}

{#snippet header(tools: boolean)}
  <header class="top st">
    <h1><button type="button" class="scenario" data-tour="escenario" aria-haspopup="dialog" aria-expanded={pickerOpen} title="Cambiar de tendida" aria-label={`${displayTitle}. Cambiar de tendida`} onclick={() => openPicker()}><span>{displayTitle}</span><Icon name={pickerOpen && !phone ? "up" : "down"} size={phone ? 18 : 24} /></button></h1>
    {#if activeSpecial}
      <button type="button" class="st-pill back" onclick={returnToLay}>Volver a mi tendida</button>
    {:else}
      <div class="tabs" role="tablist" aria-label="Vista de trabajo">
        <button type="button" role="tab" aria-selected={layView && !inSpace} onclick={() => showLay(false)}>Tendida</button>
        {#if offers("street-3d")}<button type="button" role="tab" aria-selected={layView && inSpace} aria-label="Tendida en 3D" onpointerenter={() => street3d.load()} onclick={() => showLay(true)}>3D</button>{/if}
        <button type="button" role="tab" aria-selected={workspaceView === "pump-panel"} aria-label="Panel de bomba" onclick={() => (sceneSession.screen = "pump-panel")}>{narrow ? "Bomba" : "Panel de bomba"}</button>
        <button type="button" role="tab" aria-selected={workspaceView === "operate"} aria-label="Operar la bomba" onpointerenter={() => operatorPanel.load()} onclick={() => (sceneSession.screen = "operate")}>Operar</button>
        {#if offers("scene") && (!phone || workspaceView === "scene")}<button type="button" role="tab" aria-selected={workspaceView === "scene"} onclick={() => (sceneSession.screen = "scene")}>{phone ? "Escena" : "Escena y Fuego"}</button>{/if}
      </div>
    {/if}
    {#if tools}<div class="tools">{@render headerTools()}</div>{/if}
  </header>
{/snippet}

{#snippet street()}
  <div class="street" data-tour="canvas">
    {#if !lineScenario.sections.length && network}
      <EmptyPumpCanvas {scenario} {network} onIntent={runIntent} onPump={() => select({ kind: "pump" })} />
    {:else if inSpace}
      {#if street3d.Component}
        <street3d.Component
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
          onTakeBack={takeBack}
          {fitSignal}
          {others}
          editedPath={view.path}
          editedName={lineName.split(" › ").at(-1)}
          linePaths={network ? leafPaths(scenario) : []}
          {outletFlows}
          onPick={pickOn}
          {showGauges}
          onFlat={() => showLay(false)}
        />
      {:else}
        <div class="opening st" role="status">
          {#if street3d.error}
            <p>No se pudo abrir la vista 3D.</p>
            <div><button type="button" class="st-pill" onclick={() => street3d.retry()}>Reintentar</button><button type="button" class="st-pill" onclick={() => showLay(false)}>Volver a Tendida</button></div>
          {:else}<p>Abriendo la vista 3D…</p>{/if}
        </div>
      {/if}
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
        onTakeBack={takeBack}
        {fitSignal}
        {others}
        editedPath={view.path}
        editedName={lineName.split(" › ").at(-1)}
        linePaths={network ? leafPaths(scenario) : []}
        {outletFlows}
        onPick={pickOn}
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

{#snippet steelPanel()}
  {#if pumpPanel.Component}
    <pumpPanel.Component tree={scenario} outlets={outletRows} {water} {dischargePsi} {idealPsi} flowGpm={totalFlow} tank={liveTank ?? null} open={panelOpen} compact={landscape ? "landscape" : phone ? "portrait" : null} scrolls={panelScrolls} onOpen={togglePanel} onIntent={runIntent} />
  {:else if pumpPanel.error}
    <div class="lazy-err" role="status"><span>{pumpPanel.error}</span><button type="button" onclick={() => { pumpPanel.retry(); panelDrawer.retry(); }}>Reintentar</button></div>
  {:else}
    <p class="lazy-note" role="status">Cargando Panel de bomba…</p>
  {/if}
{/snippet}

{#snippet drawnPanel()}<div class="drawn" bind:clientHeight={() => panelTall, (height) => (panelTall = settled(height, panelTall))}>{@render steelPanel()}</div>{/snippet}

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
    signs={showGauges}
    onSigns={() => setViewPreference("gauges", !showGauges)}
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

<div class="app" class:split class:wide class:portrait={phone && !landscape} class:landscape bind:clientWidth={appWidth} style:--viewport-height={`${viewportHeight}px`} style:--street-height={`${streetHeight}px`} style:--tour={`${tourTall}px`} class:touring={touring && tourTall > 0}>
  {#if split}
    <div class="stage" class:tall={!layView} class:joined={!phone && (layView ? layStrip : panelStrip)}>
      <div class="above" bind:clientHeight={() => aboveTall, (height) => (aboveTall = settled(height, aboveTall))}>
        {@render header(phone && !landscape)}
        {#if !typing}{@render cards()}{/if}
      </div>
      {#if layView}
        {#if !phone}{@render notices()}{/if}
        {@render street()}
      {:else}
        {#if !phone}{@render panelNotices()}{/if}
        {#if !phone}{@render steelPanel()}
        {:else if !panelOver || !panelDrawer.Component}<div class="place" bind:clientHeight={() => placeTall, (height) => (placeTall = settled(height, placeTall))}>{@render drawnPanel()}</div>{/if}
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
          over={panelOver ? drawnPanel : undefined}
          notices={phone ? panelNotices : undefined}
          onOpen={togglePanel}
          onIntent={runIntent}
          onToggleClock={toggleClock}
          onLine={openLine}
        />
      {:else if !(phone && !landscape)}<div class="tools wait">{@render headerTools()}</div>{/if}
    </div>
    {#if layView && !phone}<div class="results">{@render results()}<SiteNote /></div>{/if}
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
  {:else if workspaceView === "operate"}
    {#if trouble}<div class="notices"><SaveRow {trouble} onDownload={downloadUnreadable} onForget={() => workspace.forgetUnreadable()} onSave={() => downloadScenario(activeDocument)} onHide={() => (troubleHidden = trouble)} /></div>{/if}
    {#if activeDrill || timeline.active}<div class="notices">{@render runBar()}</div>{/if}
    {#if operatorPanel.Component}
      <main><operatorPanel.Component {workspace} onLay={changedLay} /></main>
    {:else if operatorPanel.error}
      <div class="lazy-err" role="status"><span>{operatorPanel.error}</span><button type="button" onclick={() => operatorPanel.retry()}>Reintentar</button></div>
    {:else}
      <p class="lazy-note" role="status">Cargando el panel del operador…</p>
    {/if}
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
            onReturnToLay={() => (sceneSession.screen = "lay")}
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
            <button type="button" onclick={() => (sceneSession.screen = "lay")}>Ir a Tendida</button>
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

{#snippet settings()}
  <Settings {scenario} onIntent={runIntent} comparing={comparing !== null} onCompare={setCompare} theme={viewPrefs.theme} onTheme={setTheme} />
{/snippet}
{#snippet layText(mode: "copy" | "paste")}<ScenarioText {mode} text={textCopy} onOpen={openPasted} />{/snippet}
{#snippet pumpTable()}<PumpTable line={lineScenario} {idealPsi} />{/snippet}
{#snippet news()}<Novedades {unread} onRead={readNews} />{/snippet}
{#snippet manual()}<FieldManual at={menuStart === "manual" ? manualSection : null} />{/snippet}
{#snippet comment()}<CommentForm linkOf={() => share.linkOf(activeDocument, location.href)} onDone={() => (menuOpen = false)} />{/snippet}
<MainMenu {settings} {pumpTable} {layText} {manual} {news} comment={offers("comments") ? comment : null} unread={unread.length > 0} start={menuStart} open={menuOpen} full={phone} {...menu} redo={phone && !landscape ? menu.redo : null} name={scenario.name} onName={(name) => runIntent({ kind: "set-name", name })} {saveStatus} onClose={() => (menuOpen = false)} />
<input class="file-input" type="file" accept=".json,application/json" bind:this={fileInput} onchange={e => importFile(e.currentTarget.files?.[0])} aria-label="Abrir un archivo de tendida" />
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
{#if notice}
  <div class="st st-bar" class:beside={wide && split} role="status" bind:this={noticeBox}>
    <span>{notice}</span>
    {#if noticeAction}<button type="button" class="st-pill" onclick={noticeAction.run}>{noticeAction.label}</button>{/if}
  </div>
{/if}
{#if touring}<Tour now={tourView} hands={tourHands} invite={tourInvites} covered={!layView || inSpace || typing || !lineScenario.sections.length} bind:tall={tourTall} onDeselect={deselect} onEnd={endTour} />{/if}

{#if storageReady && NFA_PRACTICE}
  {#key practiceEpoch}
  <FireFlowPractice open={practiceOpen} doc={activeDocument} readings={practiceReadings} revealed={practiceRevealed} guesses={workspace.guesses} onReveal={revealPractice} onClose={() => practiceOpen = false} onCompareHoses={diameterPractice ? inspectPracticeHose : undefined} onExerciseIntent={runExerciseIntent} />
{/key}
{/if}

{#if drillsDialog.Component}
  <drillsDialog.Component
    open={drillsOpen}
    live={offers("live-runs")}
    activeDrillId={activeDrill?.id ?? null}
    onStartDrill={startDrill}
    onStartLiveCurrent={startLiveCurrent}
    onOperate={() => { sceneSession.specialScenario = null; sceneSession.screen = "operate"; }}
    onClose={() => (drillsOpen = false)}
  />
{/if}

{#if academyDialog.Component}
  <academyDialog.Component
    open={academyOpen}
    {activeDocument}
    onClose={() => (academyOpen = false)}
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

<UpdateBanner beside={wide && split} wait={!!notice || touring} />

<style>
  /* Layout by width: docs/UX.md §6. */
  .app { min-width: 0; }
  .app.split { background: var(--street-sign); color: var(--street-ink); }
  .wait { padding: 14px 12px 8px 20px; }
  .stage { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .above { display: flex; flex-direction: column; flex: none; min-width: 0; }
  .street { flex: 1; min-width: 0; min-height: 0; overflow: hidden; background: var(--street-sky); }
  .opening { height: 100%; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 16px; background: var(--street-sky); font-size: 19px; font-weight: 600; text-align: center; }
  .opening p { margin: 0; }
  .opening div { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  .drawer-wrap { display: grid; min-width: 0; min-height: 0; background: var(--street-sign); }

  /* A computer: the street and what is under it | the drawer, always in view. */
  .app.split.wide { display: grid; grid-template-columns: minmax(0, 1fr) 336px; grid-template-areas: "stage drawer" "results drawer"; align-content: start; }
  /* The bar under the street stays in the first screen and shows there is more below. */
  .wide .stage { grid-area: stage; height: calc(100dvh - 88px); min-height: 520px; }
  /* Narrower, the bar's names take a row of their own. */
  @media (max-width: 1300px) { .wide .stage { height: calc(100dvh - 112px); } }
  /* The pump panel grows under a notice instead of squeezing its gauges. */
  .wide .stage.tall { height: auto; min-height: 100dvh; }
  .wide .drawer-wrap { grid-area: drawer; position: sticky; top: 0; height: 100dvh; align-self: start; border-left: 3px solid var(--street-ink); }
  .wide .street { border-top: 3px solid var(--street-ink); }
  .wide .results { grid-area: results; border-top: 3px solid var(--street-ink); }

  /* A phone upright: the street stays, the drawer scrolls under it. */
  .app.split.portrait { display: flex; flex-direction: column; height: var(--viewport-height, 100dvh); overflow: hidden; }
  .portrait .stage { flex: none; }
  .portrait .street { flex: none; height: var(--street-height); border-block: 3px solid var(--street-ink); }
  .portrait .drawer-wrap { flex: 1; }
  /* The list, and the page on a computer, end above the welcome tour's card. */
  .touring:is(.portrait, .landscape) .drawer-wrap { padding-bottom: calc(var(--tour) + 16px); }
  .touring.wide .results { padding-bottom: calc(var(--tour) + 24px); }
  /* On its side: the drawer goes to the right. */
  .app.split.landscape { display: grid; grid-template-columns: minmax(0, 1fr) min(336px, 50vw); height: var(--viewport-height, 100dvh); overflow: hidden; padding: 0 env(safe-area-inset-right) 0 env(safe-area-inset-left); }
  .landscape .drawer-wrap { border-left: 3px solid var(--street-ink); }
  .landscape .street { border-top: 3px solid var(--street-ink); }
  /* The pump panel there scrolls by itself when it is taller than the window. */
  .landscape .place { flex: 1; display: flex; flex-direction: column; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
  .landscape .drawn { flex: 1 0 auto; display: flex; flex-direction: column; }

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
  .app:not(.split) > .notices { padding: 8px 12px; }
  .portrait .top { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 8px; min-height: 0; padding: 4px 8px 8px 12px; }
  .portrait .tools { grid-area: 1 / 2; }
  .portrait h1 { grid-area: 1 / 1; font-size: 21px; }
  .portrait :is(.tabs, .back) { grid-column: 1 / -1; margin: 4px 4px 0 0; }
  .portrait .tabs button { flex: 1 1 auto; padding: 0 6px; }
  .landscape .top { min-height: 52px; padding: 0 10px 0 12px; gap: 8px; }
  .landscape h1 { font-size: 17px; }
  .landscape .tabs button { padding: 0 9px; font-size: 14px; }
  /* The smallest phones show the lay's whole name, smaller; on their side it takes a row of its own when the tabs leave it none. */
  @media (max-width: 343.98px) { .portrait h1 { font-size: 17px; } }
  @media (max-width: 760px) {
    .landscape .tabs button { padding: 0 6px; }
    .landscape h1 { font-size: 14px; }
    .landscape .scenario { gap: 4px; }
    .landscape .scenario span { -webkit-line-clamp: 3; line-clamp: 3; }
  }
  @media (max-width: 699.98px) {
    .landscape .top { flex-direction: column; align-items: stretch; gap: 0; padding: 0 8px 6px; }
    .landscape h1 { font-size: 17px; }
    .landscape .scenario { min-height: 44px; }
    .landscape .scenario span { -webkit-line-clamp: 2; line-clamp: 2; }
    .landscape .tabs { margin: 0; }
    .landscape .tabs button { flex: 1 1 auto; }
  }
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

  .results { min-width: 0; }
  .results.in-drawer { border-top: 2.5px solid var(--street-ink); }
  .deck-stage { display: grid; gap: 10px; min-width: 0; max-width: 2000px; margin: 0 auto; padding: 12px 12px 24px; align-content: start; }
  .file-input { display: none; }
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

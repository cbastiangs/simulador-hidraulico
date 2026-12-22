<script lang="ts">
  import { beforeNavigate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { u } from "$lib/display-units.svelte.ts";
  import { poolRangeMessage, hydrantLimitMessage, pumpLimitMessage, deliveredFlow, enduranceLabel } from "$lib/readings.ts";
  import { resolvedNozzle, withElementIds } from "$hydraulics/scenario.ts";
  import { pathResult, readingsById, solveScenarioTreeWithTank, type TreeSegmentResult } from "$hydraulics/solve.ts";
  import type { SeriesResult } from "$hydraulics/series.ts";
  import Breakdown from "$lib/components/Breakdown.svelte";
  import BudgetBar from "$lib/components/BudgetBar.svelte";
  import PowerSplit from "$lib/components/PowerSplit.svelte";
  import { powerSplit } from "$hydraulics/power.ts";
  import { tick, untrack } from "svelte";
  import EmptyPumpCanvas from "$lib/components/EmptyPumpCanvas.svelte";
  import Canvas from "$lib/components/Canvas.svelte";
  import Concepts from "$lib/components/Concepts.svelte";
  import Inspector from "$lib/components/Inspector.svelte";
  import PumpCurvePanel from "$lib/components/PumpCurvePanel.svelte";
  import PumpPanel from "$lib/components/PumpPanel.svelte";
  import Sources from "$lib/components/Sources.svelte";
  import Sheet, { CLOSED_PX, sheetHeights, type SheetState } from "$lib/components/Sheet.svelte";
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
  import DischargesPanel from "$lib/components/DischargesPanel.svelte";
  import TruckPanel from "$lib/components/TruckPanel.svelte";
  import SupplyPanel from "$lib/components/SupplyPanel.svelte";
  import TankPanel from "$lib/components/TankPanel.svelte";
  import ScenarioPicker, { type PickerGroup } from "$lib/components/ScenarioPicker.svelte";
  import SavedLays from "$lib/components/SavedLays.svelte";
  import Offline from "$lib/components/Offline.svelte";
  import Novedades from "$lib/components/Novedades.svelte";
  import NinuSignature from "$lib/components/NinuSignature.svelte";
  import { markSeen, unreadOnOpen, type Release } from "$lib/novedades.ts";
  import { tankMinutes } from "$hydraulics/tank.ts";
  import { downloadScenario } from "$lib/library.ts";
  import GuideCard from "$lib/components/GuideCard.svelte";
  import TelemetryStrip from "$lib/components/TelemetryStrip.svelte";
  import CompareBar from "$lib/components/CompareBar.svelte";
  import LiveRunBar from "$lib/components/LiveRunBar.svelte";
  import TargetFlowPlanner from "$lib/components/TargetFlowPlanner.svelte";
  import UpdateBanner from "$lib/components/UpdateBanner.svelte";
  import { lazyComponent } from "$lib/lazy.svelte.ts";

  // Heavy on-demand views and dialogs are code-split into separate immutable chunks
  // (still pre-cached offline by src/service-worker.ts) to keep initial mobile loads fast.
  const operatorDeck = lazyComponent(() => import("$lib/components/OperatorDeck.svelte"));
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
    type CliffTarget,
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
    else if (workspaceView === "pump-panel") operatorDeck.load();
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
    closeMenu(helpMenu);
    manualSection = section;
    manualOpen = true;
  }
  let liveBarHeight = $state(0);
  // The NFA practice (area → reference flow dialog and its summary strip) is
  // hidden until its redesign (owner, 2026-12-03; UX.md "NFA practice
  // hidden"). Documents with an exercise still parse and open; practices
  // load as guided lays.
  const NFA_PRACTICE = false;
  let practiceOpen = $state(false);
  let practiceHeaderHeight = $state(0);
  let pressureDockHeight = $state(70);
  const practiceKey = $derived(JSON.stringify([practiceEpoch, activeDocument.exercise?.lengthM, activeDocument.exercise?.widthM, activeDocument.exercise?.involvedFraction]));
  const practiceRevealed = $derived(!!activeDocument.exercise && workspace.revealedPracticeKey === practiceKey);
  const nfa = $derived(NFA_PRACTICE && !!activeDocument.exercise);
  const dischargePractice = $derived(activeDocument.exercise?.lessonId === 'second-discharge' && (!NFA_PRACTICE || practiceRevealed));
  function revealPractice(value: boolean) { workspace.revealedPracticeKey = value ? practiceKey : null; }
  function openPractice() { practiceOpen = true; if (scenarioMenu) scenarioMenu.open = false; }
  // Nothing is selected until the user taps something (UX.md §2 "Selecting").
  let selection: Selection | null = $state(null);
  /** Ephemeral workspace mode: 1:1 side-profile lay, interactive pump panel, or unified Escena y Fuego (Planta 2D / Corte 3D / Fuego). */
  let workspaceView = $state<"lay" | "pump-panel" | "scene">("lay");
  let waterHammerOpen = $state(false);
  /** A branched lay's drawn line: one branch id per wye, from the pump to a nozzle (UX.md §2). */
  let selectedPath: string[] = $state([]);

  // Phones and tablets (UX.md §10.9): the page does not scroll; a bottom sheet holds the
  // inspector and results, and opens at peek when something is selected.
  // Read from media queries, not innerWidth: a phone can report its 980 px
  // layout width when the page starts and send no resize once it settles.
  let phone = $state(false);
  let landscape = $state(false);
  let viewportHeight = $state(800);
  let keyboardBottom = $state(0);
  // Desktop (UX.md §4): one panel on the right, the pump header atop it.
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
  let sheet = $state<SheetState>("closed");
  let windowHeight = $state(800);
  let closedSheetHeight = $state(CLOSED_PX);
  /** Viewport edge available to the drawing above the peek or closed sheet. */
  const shortPortrait = $derived(phone && !landscape && viewportHeight < 650);
  /** Phones (portrait and landscape) use the compact scenario button and tucked undo/redo so the top bar stays lean. */
  const compactHeader = $derived(phone);
  const canvasBottom = $derived(landscape ? Infinity : windowHeight - keyboardBottom - (sheet === "peek" ? sheetHeights(viewportHeight).peek : closedSheetHeight));
  let headerHeight = $state(68);
  let pumpHeaderHeight = $state(0);
  let telemetryHeight = $state(0);
  let compareBarHeight = $state(0);
  let showXRay = $state(false);
  let pinnedA = $state<PinnedSnapshot | null>(null);
  let desktopPanel: HTMLDivElement | undefined = $state();
  let landscapePanel: HTMLDivElement | undefined = $state();

  function select(s: Selection, open = true) {
    if (JSON.stringify(s) !== JSON.stringify(selection)) {
      (landscapePanel ?? desktopPanel)?.scrollTo({ top: 0 });
    }
    selection = s;
    if (open && sheet === "closed") sheet = "peek";
  }

  /** Tap on empty canvas, Esc, or a panel's ×: nothing selected; the phone's sheet closes. */
  function deselect() {
    selection = null;
    sheet = "closed";
  }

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
    else if (outcome.select) select(outcome.select, intent.kind !== "place");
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
    if (landscapePanel) landscapePanel.scrollTop = 0;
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
    if (event.key === "Escape") {
      const openMenu = [scenarioMenu, helpMenu].find(menu => menu?.open);
      if (openMenu) {
        closeMenu(openMenu);
        return;
      }
    }
    if (event.key === "Escape" && !document.querySelector("[role=menu]")) return deselect();
    if (!event.ctrlKey && !event.metaKey && !event.altKey) {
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
  /** The pressure split's rows on a branched lay (BudgetBar): every line, outlet order, the edited one marked. */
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
  // Novedades (UX.md §8.6): once after an update, or from the Escenario menu.
  let novedadesOpen = $state(false);
  let unread = $state<Release[]>([]);
  function openNovedades() { closeMenu(helpMenu); unread = []; novedadesOpen = true; }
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

  // The pressure split lives below the canvas, which now fills the window: while it
  // is off screen, a slim copy floats at the bottom (UX.md §2).
  let budgetEl: HTMLDivElement | undefined = $state();
  let budgetVisible = $state(true);
  $effect(() => {
    if (!budgetEl) return;
    // Half of it in view counts as visible: a sliver at the window's edge is no use.
    const watcher = new IntersectionObserver(([entry]) => (budgetVisible = entry.intersectionRatio >= 0.5), { threshold: [0, 0.5, 1] });
    watcher.observe(budgetEl);
    return () => watcher.disconnect();
  });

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

  let scenarioMenu: HTMLDetailsElement | undefined = $state();
  let helpMenu: HTMLDetailsElement | undefined = $state();
  function closeMenu(menu: HTMLDetailsElement | undefined) {
    if (!menu?.open) return;
    menu.open = false;
    menu.querySelector("summary")?.focus();
  }
  function openPicker(group?: PickerGroup) {
    closeMenu(scenarioMenu);
    picker.show(group ?? (activeSpecial ? "special" : activeDocument.exercise ? "practices" : "examples"));
  }
  function closeOutsideMenus(event: PointerEvent) {
    for (const menu of [scenarioMenu, helpMenu]) {
      if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
    }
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
    if (scenarioMenu) scenarioMenu.open = false;
  }
  function resetPreset() {
    sceneSession.specialScenario = null;
    workspace.restartPractice();
    pauseClock();
    applyDocument(base);
    workspace.resetRun();
    selectedPath = [];
    loads += 1;
    deselect();
    if (scenarioMenu) scenarioMenu.open = false;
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
    noticeTimer = setTimeout(() => ((notice = ""), (noticeAction = null)), action ? 8000 : 3000);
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
    if (scenarioMenu) scenarioMenu.open = false;
    closeMenu(helpMenu);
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
      if (restored) say(`Tendida anterior: ${workspace.document.scenario.name.trim() || "sin nombre"}`, { label: "Cargar el ejemplo inicial", run: () => { notice = ""; noticeAction = null; choosePreset(DEFAULT_PRESET); } });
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
    if (scenarioMenu) scenarioMenu.open = false;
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
    if (scenarioMenu) scenarioMenu.open = false;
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
  let pumpTab = $state<"truck" | "discharges" | "tank" | "curve">("discharges");
  let libraryOpen = $state(false);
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
  const cliffs = $derived(operatingCliffs(lineScenario, result, pumpResult, liveTank));
  const togglePinA = () => { pinnedA = pinnedA ? null : liveSnapshot; };
  const updatePinA = () => { pinnedA = liveSnapshot; };
  const clearPinA = () => { pinnedA = null; };
  function selectCliff(target: CliffTarget) {
    if (workspaceView === "pump-panel" && target !== "pump" && target !== "tank") workspaceView = "lay";
    if (target === "pump") { select({ kind: "pump" }); return; }
    if (target === "tank") { pumpTab = "tank"; select({ kind: "pump" }); return; }
    if (target === "nozzle") { if (lineScenario.nozzle.id) select({ kind: "nozzle", id: lineScenario.nozzle.id }); return; }
    const section = lineScenario.sections[target.index - 1];
    if (section?.id) select({ kind: "joint", id: section.id });
  }
  function openLineFromDeck(path: string[]) {
    workspaceView = "lay";
    if (path.length) selectLine(path);
    deselect();
  }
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
  // The guide card (UX.md "Guided scenarios"): hidden for this sitting only; any load shows it again.
  let guideHiddenAt = $state(-1);
  const guide = $derived(activeDocument.guide);
  const showGuide = $derived(!!guide && guideHiddenAt !== loads);
  const hideGuide = () => (guideHiddenAt = loads);

</script>

<svelte:head><title>{displayTitle} · Simulador hidráulico</title></svelte:head>
<svelte:window
  onkeydown={onKey}
  onpointerdown={closeOutsideMenus}
  bind:innerHeight={windowHeight}
/>

{#snippet line()}
  <section class="line-tools" aria-label="Línea">
    {#if nfa}<button type="button" class="practice-entry" onclick={openPractice}>Continuar práctica NFA</button>{/if}
    <label class="field line-name-field">
      <span>Línea</span>
      <input type="text" value={scenario.name} maxlength="80" aria-label="Nombre de la línea" oninput={(e) => runIntent({ kind: "set-name", name: e.currentTarget.value })} />
    </label>
  </section>
{/snippet}

{#snippet side()}
  {#if selection === null}
    {@render line()}
    {#if !network && lineScenario.sections.length}
      <TargetFlowPlanner
        line={lineScenario}
        pump={scenario.source.pump}
        currentPumpPsi={pumpResult.pump ? pumpResult.pump.pressurePsi : scenario.source.pressurePsi}
        onApplyPressure={(pressurePsi) => runIntent({ kind: "set-source-pressure", pressurePsi })}
      />
    {/if}
    {#if waterHammerSeed}
      <section class="hammer-card" aria-label="Prueba de golpe de ariete">
        <button type="button" class="hammer-trigger" onclick={openWaterHammer}>
          <strong>⚡ Golpe de ariete</strong>
          <span>Prueba el pico de presión al cerrar este pitón rápido vs. lento</span>
        </button>
      </section>
    {/if}
  {/if}
  {#if selection?.kind === "pump"}
    {#if scenario.apparatusName}<p class="truck-name">Camión aplicado: <strong>{scenario.apparatusName}</strong></p>{/if}
    <nav class="pump-tabs" aria-label="Panel de bomba">
      <button type="button" aria-pressed={pumpTab === "truck"} onclick={() => pumpTab = "truck"}>Camión</button>
      <button type="button" aria-pressed={pumpTab === "discharges"} onclick={() => pumpTab = "discharges"}>Descargas</button>
      <button type="button" aria-pressed={pumpTab === "tank"} onclick={() => pumpTab = "tank"}>Abastecimiento</button>
      <button type="button" aria-pressed={pumpTab === "curve"} onclick={() => pumpTab = "curve"}>Curva y control</button>
    </nav>
    {#if pumpTab === "truck"}
      <TruckPanel {scenario} onIntent={runIntent} />
    {:else if pumpTab === "discharges"}
      <DischargesPanel {scenario} {network} onIntent={runIntent} onConfigure={() => pumpTab = "truck"} onLine={(path) => { selectLine(path); const first = lineTo(scenario, path).line.sections[0]?.id; if (first) select({ kind: "section", id: first }); }} />
    {:else if pumpTab === "tank"}
      <SupplyPanel {scenario} operation={pumpResult.pump} onIntent={runIntent} />
      {#if !scenario.source.hydrant && !scenario.source.pool}<TankPanel {scenario} tank={liveTank} flowGpm={totalFlow} running={clockRunning} onIntent={runIntent} onToggle={toggleClock} />{/if}
    {:else}
      <PumpCurvePanel {scenario} operation={pumpResult.pump} ghostPoint={pinnedA?.pumpPoint ?? null} onIntent={runIntent} />
    {/if}
  {/if}
  {#if lineScenario.sections.length && (selection?.kind !== "pump" || pumpTab === "discharges")}
  <Inspector
    scenario={lineScenario}
    {view}
    {selection}
    floorM={scenario.floorHeightM}
    onClose={deselect}
    onIntent={runIntent}
    onSelect={select}
    requiredPsi={result.requiredPumpPressurePsi}
    diameterReferenceGpm={diameterPractice && practiceRevealed ? practiceReadings?.reference.requiredFlowGpm : undefined}
    diameterSmall={diameterSmall}
    {result}
    {readings}
    branched={!!network}
    tree={scenario}
    {outlets}
    onLine={selectLine}
    onOpenWaterHammer={waterHammerSeed ? openWaterHammer : undefined}
  />
  {/if}
{/snippet}

{#snippet results()}
  {#if pumpResult.pump?.pressurePsi === null && network}
    <TreeResults {scenario} {network} reference={referenceNetwork} referenceLabel={refName} />
  {:else if pumpResult.pump?.pressurePsi === null}
    <p class="card" role="status">{pumpLimitMessage(pumpResult.pump, u)}</p>
  {:else if !lineScenario.sections.length && network}
    <TreeResults {scenario} {network} reference={referenceNetwork} referenceLabel={refName} />
  {:else}
  {#if !network && comparisonResult?.pump?.pressurePsi === null}<p class="card">{refName} · {pumpLimitMessage(comparisonResult.pump, u)}</p>{/if}
  <div bind:this={budgetEl} data-tour="budget"><BudgetBar {result} {reference} referenceLabel={refName} openEnd={lineScenario.nozzle.design === "open-end"} line={budgetLine} lines={budgetLines} onPickLine={selectLine} /></div>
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

{#snippet pumpPanel(mode: "strip" | "head" | "full" | "bar")}
  <PumpPanel {scenario} result={pumpResult} {network} onIntent={runIntent} strip={mode === "strip"} head={mode === "head"} full={mode === "full"} onOpen={() => select({ kind: "pump" })} />
  {#if (scenario.source.hydrant || scenario.source.pool) && mode !== "full"}
    {@const op = pumpResult.pump}
    <button class="supply-readings" type="button" title="Abrir abastecimiento" onclick={() => { pumpTab = "tank"; select({ kind: "pump" }); }}>
      {#each [...(scenario.source.hydrant ? [["Hidrante", op?.hydrantPsi]] : [["Piscina", 0]]), ["Admisión", op?.intakePsi], ["Aporte bomba", op?.addedPsi], ["Descarga", op?.pressurePsi]] as [label, value]}
        <span>{label}<b>{u.p(value as number | null | undefined)} <small>{u.pressure}</small></b></span>
      {/each}
      {#if op?.poolLimit}<em>{poolRangeMessage(u)}</em>{:else if op?.hydrantLimit}<em>{hydrantLimitMessage(op.hydrantLimit, u)}</em>
      {:else if op?.status === "stopped"}<em>Bomba detenida · descarga aislada</em>{/if}
    </button>
  {:else if liveTank && !scenario.source.hydrant && mode !== "full"}
    <div class="tank-strip"><button type="button" onclick={() => { pumpTab = "tank"; select({ kind: "pump" }); }}>Tanque · {liveTank.remainingGal.toFixed(0)} gal · {liveTank.remainingGal === 0 ? "vacío" : totalFlow === null ? "autonomía —" : totalFlow === 0 ? "sin consumo" : enduranceLabel(endurance!)}</button>
      {#if clockRunning}<button type="button" onclick={pauseClock}>Pausar</button>{/if}</div>
  {/if}
{/snippet}

{#snippet summary()}
  {#if !lineScenario.sections.length && network}
    <div class="empty-summary"><strong>Bomba · {u.q(totalFlow, 0)} {u.flow}</strong><span>{u.p(pumpResult.nodes[0]?.pressurePsi, 0)} {u.pressure} · salidas sin manguera</span></div>
  {:else}
  <div data-tour="budget"><BudgetBar {result} {reference} referenceLabel={refName} openEnd={lineScenario.nozzle.design === "open-end"} line={budgetLine} compact /></div>
  {/if}
{/snippet}

{#snippet historyControls()}
  <div class="history">
    <button type="button" onclick={undo} disabled={!canUndo} aria-label="Deshacer" title="Deshacer (Ctrl+Z)">↶<span class="word">Deshacer</span></button>
    <button type="button" onclick={redo} disabled={!canRedo} aria-label="Rehacer" title="Rehacer (Ctrl+Shift+Z)">↷<span class="word">Rehacer</span></button>
  </div>
{/snippet}

<div class="app" class:phone class:wide class:landscape class:short-portrait={shortPortrait} class:panel-mode={activeSpecial !== null || workspaceView !== "lay"} class:has-practice={!activeSpecial && workspaceView === "lay" && (nfa || dischargePractice || showGuide)} style:--dock-space={`${Math.max(90, pressureDockHeight + 12)}px`} style:--sheet-closed={`${closedSheetHeight}px`} style:--viewport-height={`${viewportHeight}px`}>
  <header class="top" bind:clientHeight={headerHeight}>
    <div class="scenario-heading">
      {#if compactHeader}
        <h1><button type="button" class="compact-scenario" data-tour="escenario" aria-haspopup="dialog"
          aria-label={`Cambiar escenario: ${displayTitle}`} onclick={() => openPicker()}>
          <span>{displayTitle}</span> <em aria-hidden="true">▾</em>
        </button></h1>
      {:else}
        <div class="scenario-title">
          <span class="scenario-label">{activeSpecial ? "Escenario especial" : "Escenario actual"}</span>
          <h1>{displayTitle}</h1>
        </div>
        <button type="button" class="switch-scenario" data-tour="escenario" aria-haspopup="dialog"
          onclick={() => openPicker()}>Cambiar escenario</button>
      {/if}
    </div>
    <div class="nav-group">
      {#if activeSpecial}
        <button type="button" class="return-lay-btn" onclick={returnToLay}>
          ← Volver a mi tendida
        </button>
      {:else}
        <div class="view-switch" role="tablist" aria-label="Vista de trabajo">
          <button type="button" role="tab" aria-selected={workspaceView === "lay"} class:on={workspaceView === "lay"} onclick={() => (workspaceView = "lay")}>Tendida</button>
          <button type="button" role="tab" aria-selected={workspaceView === "pump-panel"} aria-label="Panel de bomba" class:on={workspaceView === "pump-panel"} onclick={() => (workspaceView = "pump-panel")}>{compactHeader ? "Bomba" : "Panel de bomba"}</button>
          <button type="button" role="tab" aria-selected={workspaceView === "scene"} aria-label="Escena y Fuego" class:on={workspaceView === "scene"} onclick={() => (workspaceView = "scene")}>{compactHeader ? "Escena" : "Escena y Fuego"}</button>
        </div>
        <button
          type="button"
          class="drills-btn"
          class:active={!!activeDrill || timeline.active}
          aria-haspopup="dialog"
          onclick={() => (drillsOpen = true)}
        >
          {#if timeline.running}<span class="rec-dot" aria-hidden="true"></span>{/if}
          Simulacros
        </button>
      {/if}
    </div>
    {#if !compactHeader && !activeSpecial}{@render historyControls()}{/if}
    <details class="scenario" bind:this={scenarioMenu}>
      <summary aria-label="Opciones del escenario" title="Opciones del escenario" onclick={() => { if (helpMenu) helpMenu.open = false; }}>
        Opciones <span aria-hidden="true">▾</span>
      </summary>
      <div class="scenario-menu">
        {#if compactHeader}{@render historyControls()}{/if}
        <button type="button" onclick={newLine}>Línea en blanco</button>
        <hr />
        <button type="button" onclick={() => { closeMenu(scenarioMenu); libraryOpen = true; }}>Mis líneas…</button>
        <button type="button" onclick={() => { closeMenu(scenarioMenu); academyOpen = true; }}>Academia · QR, tabla y paquetes…</button>
        <button type="button" onclick={() => copy("link")}>Copiar enlace</button>
        <details class="more-file">
          <summary>Archivos, texto y reinicio</summary>
          <button type="button" onclick={() => copy("text")}>Copiar como texto</button>
          <button type="button" onclick={paste}>Pegar escenario…</button>
          <button type="button" onclick={() => downloadScenario(activeDocument)}>Exportar archivo (.json)</button>
          <button type="button" onclick={() => { closeMenu(scenarioMenu); fileInput?.click(); }}>Importar archivo…</button>
          <button type="button" disabled={!canReset} onclick={resetPreset}>Reiniciar este escenario</button>
        </details>
        <p class="save-status">{saveStatus}</p>
      </div>
    </details>
    <details class="help" bind:this={helpMenu}>
      <summary class="gear" data-tour="help" aria-label="Ayuda" title="Ayuda" onclick={() => { if (scenarioMenu) scenarioMenu.open = false; }}>?</summary>
      <div class="scenario-menu">
        <button type="button" onclick={() => openManual(activeSpecial ? "networks" : workspaceView === "pump-panel" ? "pump-panel" : workspaceView === "scene" ? (sceneSession.subView === "fire" ? "fire" : "spatial") : "lay")}>Manual de uso y glosario</button>
        <a href={resolve("/acerca-de")}>Acerca de · métodos y fuentes</a>
        <button type="button" onclick={startTour}>Ver recorrido</button>
        <button type="button" onclick={openNovedades}>Novedades</button>
        <hr />
        <Offline />
        <NinuSignature />
      </div>
    </details>
    <button type="button" class="gear" aria-label="Ajustes" title="Ajustes: método, altura de piso, accesorios, vista" onclick={() => (settingsOpen = true)}>⚙</button>
  </header>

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
  {:else if workspaceView === "pump-panel"}
    <main class="deck-stage">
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
      {#if pinnedA || cliffs.length > 0}
        <div class="compare-wrap">
          <CompareBar {pinnedA} delta={compareDelta} {cliffs} onUpdateA={updatePinA} onClearA={clearPinA} onSelectCliff={selectCliff} />
        </div>
      {/if}
      {#if operatorDeck.Component}
        <operatorDeck.Component
          {scenario}
          {result}
          {pumpResult}
          {network}
          tank={liveTank}
          {totalFlow}
          {clockRunning}
          ghostPoint={pinnedA?.pumpPoint ?? null}
          onIntent={runIntent}
          onToggleClock={toggleClock}
          onViewLine={openLineFromDeck}
          onOpenWaterHammer={waterHammerSeed ? openWaterHammer : undefined}
          onOpenManual={() => openManual("pump-panel")}
        />
      {:else if operatorDeck.error}
        <div class="lazy-err" role="status"><span>{operatorDeck.error}</span><button type="button" onclick={() => operatorDeck.retry()}>Reintentar</button></div>
      {:else}
        <p class="lazy-note" role="status">Cargando Panel de bomba…</p>
      {/if}
    </main>
  {:else}
  <div class="operating-header">
    {#if !wide && !landscape}
      <div class="pump" data-tour="pump">{@render pumpPanel(phone ? "strip" : "bar")}</div>
    {/if}

    {#if !landscape && !shortPortrait && (showGuide || dischargePractice || (nfa && practiceReadings))}
      <div class="practice-summary" bind:clientHeight={practiceHeaderHeight} inert={phone && sheet === "full"} style:visibility={phone && sheet === "full" ? "hidden" : undefined}>
        {#if showGuide && guide}{#key loads}<GuideCard {guide} onHide={hideGuide} />{/key}{/if}
        {#if nfa && practiceReadings}<PracticeSummary readings={practiceReadings} revealed={practiceRevealed} compact onOpen={openPractice} />{/if}
        {#if dischargePractice}
          <DischargeComparison values={dischargeValues} baseline={baselineValues} canCapture={scenario.discharges?.[1]?.open === false} onCapture={captureDischargeBaseline} pump={scenario.source.pump} status={pumpResult.pump?.status} />
        {/if}
      </div>
    {/if}

    {#if shortPortrait && (nfa || dischargePractice)}
      <button type="button" class="practice-short" onclick={() => { selection = null; sheet = 'full'; }}>{nfa ? "Práctica NFA · ver resultados y comparación ›" : "Ver comparación de descargas ›"}</button>
    {/if}
  </div>
  <div class="canvas" data-tour="canvas">
    {#if activeDrill || timeline.active}
      <div class="live-wrap" bind:clientHeight={liveBarHeight}>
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
      </div>
    {/if}
    {#if !phone}
      <div class="telemetry-wrap" bind:clientHeight={telemetryHeight}>
        <TelemetryStrip
          {lineScenario}
          {result}
          {pumpResult}
          branched={!!network}
          line={budgetLine}
          {totalFlow}
          tank={liveTank}
          enduranceMin={endurance}
          {selection}
          onSelect={select}
          onOpenTank={() => { pumpTab = "tank"; select({ kind: "pump" }); }}
        />
      </div>
    {/if}
    {#if pinnedA || cliffs.length > 0}
      <div class="compare-wrap" bind:clientHeight={compareBarHeight}>
        <CompareBar {pinnedA} delta={compareDelta} {cliffs} onUpdateA={updatePinA} onClearA={clearPinA} onSelectCliff={selectCliff} />
      </div>
    {/if}
    {#if !lineScenario.sections.length && network}
      <EmptyPumpCanvas {scenario} {network} onIntent={runIntent} onPump={() => select({ kind: "pump" })} />
    {:else}
    <Canvas
      scenario={lineScenario}
      {view}
      tree={scenario}
      {result}
      {readings}
      {selection}
      {phone}
      {landscape}
      {shortPortrait}
      {wide}
      visibleBottom={canvasBottom}
      headerHeightPx={headerHeight}
      bottomInsetPx={pressureDockHeight}
      topInsetPx={(nfa || dischargePractice || showGuide ? practiceHeaderHeight + 10 : 0) + ((activeDrill || timeline.active) && liveBarHeight > 0 ? liveBarHeight + 8 : 0) + (!phone && telemetryHeight > 0 ? telemetryHeight + 8 : 0) + ((pinnedA || cliffs.length > 0) && compareBarHeight > 0 ? compareBarHeight + 8 : 0)}
      floorM={scenario.floorHeightM}
      onShowReach={() => { select({ kind: "nozzle", id: lineScenario.nozzle.id!, reachFirst: true }); if (phone && !landscape) sheet = "full"; }}
      onFocusMissing={(joint) => {
        if (joint === 0) {
          pumpTab = "discharges";
          select({ kind: "pump" });
          if (phone && !landscape) sheet = "full";
        } else {
          const section = lineScenario.sections[joint - 1];
          if (section?.id) select({ kind: "joint", id: section.id });
        }
      }}
      initialOverview={presetId === DEFAULT_PRESET || others.length > 0}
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
      onPick={(path, sel, open) => {
        selectedPath = path;
        select(sel, open);
      }}
      {showGauges}
      {trueScale}
      {showXRay}
      {pinnedA}
      onToggleXRay={() => (showXRay = !showXRay)}
      onPinA={togglePinA}
      onToggleScale={() => setViewPreference("scale", !trueScale)}
    />
    {/if}
  </div>

  {#if !phone}
    <div class="side" bind:this={desktopPanel} style:--pump-height={`${pumpHeaderHeight}px`}>
      {#if wide}<div class="head" bind:offsetHeight={pumpHeaderHeight} data-tour="pump">{@render pumpPanel("head")}</div>{/if}
      {@render side()}
    </div>
    <div class="results">{@render results()}</div>
  {:else if landscape}
    <div class="side landscape-panel" bind:this={landscapePanel} style:--pump-height={`${pumpHeaderHeight}px`} aria-label="Controles y resultados">
      <div class="landscape-pump" bind:offsetHeight={pumpHeaderHeight}>{@render pumpPanel("strip")}</div>
      {#if showGuide && guide}{#key loads}<GuideCard {guide} onHide={hideGuide} />{/key}{/if}
      {@render side()}
      {@render summary()}
      {#if nfa && practiceReadings}<PracticeSummary readings={practiceReadings} revealed={practiceRevealed} compact onOpen={openPractice} />{/if}
      {#if dischargePractice}
        <DischargeComparison values={dischargeValues} baseline={baselineValues} canCapture={scenario.discharges?.[1]?.open === false} onCapture={captureDischargeBaseline} pump={scenario.source.pump} status={pumpResult.pump?.status} />
      {/if}
      {@render results()}
    </div>
  {/if}
  {/if}
</div>

<input class="file-input" type="file" accept=".json,application/json" bind:this={fileInput} onchange={e => importFile(e.currentTarget.files?.[0])} aria-label="Importar archivo de escenario" />
<ScenarioPicker
  bind:this={picker}
  {examples}
  {practices}
  current={edited ? null : presetId}
  {activeSpecial}
  onPick={choosePreset}
  onPickSpecial={chooseSpecialScenario}
  onOpenSaved={s => loadShared(s, true)}
  onManageSaved={() => libraryOpen = true}
/>
<SavedLays open={libraryOpen} scenario={activeDocument} onOpen={s => loadShared(s, true)} onClose={() => libraryOpen = false} />
<ScenarioText mode={textMode} text={textMode === "copy" ? textCopy : ""} error={pasteError} onOpen={openPasted} onClose={() => (textMode = null)} />
{#if notice}
  <div class="notice" role="status">
    {notice}
    {#if noticeAction}<button type="button" onclick={noticeAction.run}>{noticeAction.label}</button>{/if}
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

{#if !activeSpecial && workspaceView === "lay" && phone && !landscape}
  <Sheet viewportHeight={viewportHeight} bottomInset={keyboardBottom} onClosedHeight={(height) => (closedSheetHeight = height)} selectionKey={JSON.stringify([selectedPath, selection])} {summary} {sheet} onSheet={(s) => (sheet = s)}>
    {#if sheet === "full" && selection?.kind === "pump" && !(activeDocument.exercise && pumpTab === "discharges")}
      {@render pumpPanel("full")}
    {/if}
    {#if !shortPortrait || selection !== null}{@render side()}{/if}
    {#if sheet === "full" && selection?.kind === "pump" && activeDocument.exercise && pumpTab === "discharges"}
      {@render pumpPanel("full")}
    {/if}
    {#if sheet === "full" && ((nfa && practiceReadings) || dischargePractice)}
      <div class="sheet-practice">{#if nfa && practiceReadings}<PracticeSummary readings={practiceReadings} revealed={practiceRevealed} compact onOpen={openPractice} />{/if}
      {#if dischargePractice}
        <DischargeComparison values={dischargeValues} baseline={baselineValues} canCapture={scenario.discharges?.[1]?.open === false} onCapture={captureDischargeBaseline} pump={scenario.source.pump} status={pumpResult.pump?.status} />
      {/if}</div>
    {/if}
    {#if shortPortrait && selection === null}{#if showGuide && guide}{#key loads}<GuideCard {guide} onHide={hideGuide} />{/key}{/if}{@render side()}{/if}
    {@render results()}
  </Sheet>
{:else if !activeSpecial && workspaceView === "lay" && !landscape && !budgetVisible && lineScenario.sections.length}
  <div class="dock" bind:clientHeight={pressureDockHeight} data-tour="budget"><BudgetBar {result} {reference} referenceLabel={refName} openEnd={lineScenario.nozzle.design === "open-end"} line={budgetLine} compact /></div>
{/if}

<style>
  .empty-summary { display: grid; gap: 6px; padding: 12px; border-radius: var(--radius); background: var(--surface); box-shadow: var(--shadow-card); font-size: 13px; }.empty-summary span { color: var(--muted); }
  .telemetry-wrap, .compare-wrap, .live-wrap { margin-bottom: 8px; }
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
  .return-lay-btn {
    min-height: 44px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .return-lay-btn:hover { background: var(--accent); color: #fff; }
  .hammer-card {
    background: var(--surface);
    border-radius: var(--radius);
    box-shadow: var(--shadow-card);
    padding: 8px;
  }
  .hammer-trigger {
    width: 100%;
    min-height: 44px;
    display: grid;
    gap: 2px;
    padding: 8px 10px;
    text-align: left;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line));
    background: var(--accent-soft);
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .hammer-trigger strong { font-size: 13px; color: var(--accent); }
  .hammer-trigger span { font-size: 12px; color: var(--muted); line-height: 1.3; }
  .hammer-trigger:hover { border-color: var(--accent); }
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
  @media (min-width: 1024px) {
    .telemetry-wrap { margin-bottom: 5px; }
  }
  .app.phone .compare-wrap, .app.phone .live-wrap { margin-bottom: 4px; }
  .app.phone .live-wrap { max-height: 36dvh; overflow-y: auto; flex: none; }
  .pump-tabs { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px; background: var(--band); border: 1px solid var(--line); border-radius: var(--radius); }
  .truck-name { margin: 0; font-size: 13px; color: var(--muted); overflow-wrap: anywhere; }
  .pump-tabs button { flex: 1 1 auto; min-height: 44px; padding: 6px 8px; font: inherit; font-size: 12px; font-weight: 650; color: var(--muted); background: transparent; border: 1px solid transparent; border-radius: var(--radius-sm); cursor: pointer; white-space: nowrap; }
  .pump-tabs button:hover { color: var(--ink); }
  .pump-tabs button[aria-pressed=true] { background: var(--surface); border-color: var(--line-strong); color: var(--accent); box-shadow: 0 1px 2px rgba(15, 23, 34, 0.08); }
  .file-input { display: none; }.save-status { padding: 4px 12px; margin: 0; font-size: 12px; color: var(--muted); max-width: 310px; }
  .supply-readings { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); width:100%; min-height:44px; padding:6px 2px; border:1px solid var(--line); border-radius:var(--radius); background:var(--surface); box-shadow:var(--shadow-card); color:var(--ink); font:inherit; cursor:pointer; }
  .supply-readings span { display:grid; gap:2px; text-align:center; color:var(--muted); font-size:11px; }
  .supply-readings span + span { border-left:1px solid var(--line); }
  .supply-readings b { font-family:var(--font-mono); color:var(--ink); font-size:14px; }
  .supply-readings small { font-family:var(--font-ui); font-weight:400; }
  .supply-readings em { grid-column:1/-1; padding:5px; font-size:12px; font-style:normal; }
  .tank-strip { display: flex; gap: 4px; background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-card); }
  .tank-strip button { min-height: 44px; padding: 6px 10px; background: transparent; border: 0; color: var(--ink); font: inherit; font-size: 12px; cursor: pointer; }.tank-strip button:first-child { flex: 1; text-align: left; }
  /* Layout by width: docs/UX.md §4. */
  .app {
    display: grid;
    gap: var(--gap);
    padding: var(--gap) var(--gap) var(--dock-space);
    max-width: 2000px;
    margin: 0 auto;
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "top" "pump" "canvas" "side" "results";
  }
  /* Desktop: canvas and results | the panel, which stays in view while the results scroll. */
  .app.wide {
    grid-template-columns: minmax(0, 1fr) 360px;
    grid-template-areas: "top top" "canvas side" "results side";
    grid-template-rows: auto auto 1fr;
  }
  .sheet-practice { display: grid; gap: 6px; }
  .practice-summary { grid-area: practice; min-width: 0; display: grid; gap: 6px; }
  .app.wide.has-practice { overflow-anchor: none; grid-template-areas: "top top" "practice side" "canvas side" "results side"; grid-template-rows: auto auto auto 1fr; }
  .app.wide .practice-summary { align-self: start; }
  .app.wide .head { position: sticky; top: 0; z-index: 5; }
  /* Reserve the measured dock, including wrapped pressure labels. */
  .app.wide .side { scroll-padding-top: var(--pump-height); position: sticky; top: var(--gap); align-self: start; max-height: calc(100dvh - 2 * var(--gap) - 44px - var(--dock-space)); overflow: auto; }
  .dock { position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; padding: 8px var(--gap) calc(8px + env(safe-area-inset-bottom)); background: color-mix(in srgb, var(--bg) 94%, transparent); backdrop-filter: blur(8px); border-top: 1px solid var(--line); box-shadow: 0 -4px 18px rgba(10, 16, 24, 0.14); }
  .dock > :global(*) { max-width: 1976px; margin: 0 auto; }
  .top { grid-area: top; display: flex; flex-wrap: wrap; gap: 6px 7px; align-items: center; justify-content: space-between; padding: 8px 10px; background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-card); }
  .scenario-heading { display: flex; flex: 1 1 280px; min-width: 0; align-items: center; gap: 8px; }
  .nav-group { display: contents; }
  .top h1 { margin: 0; font-size: clamp(15px, 1.6vw, 19px); font-weight: 750; letter-spacing: -0.015em; line-height: 1.18; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  .switch-scenario { flex: none; min-height: 44px; padding: 0 12px; border: 1px solid var(--accent); border-radius: var(--radius-sm); background: var(--accent); color: #fff; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; box-shadow: 0 1px 2px rgba(24, 95, 209, 0.25); }
  .switch-scenario:hover { filter: brightness(1.06); }
  .view-switch { display: flex; gap: 0; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--band); overflow: hidden; }
  .view-switch button { min-height: 44px; padding: 0 9px; border: 0; border-radius: 0; background: transparent; color: var(--muted); font: inherit; font-size: 13px; font-weight: 650; cursor: pointer; white-space: nowrap; }
  .view-switch button + button { border-left: 1px solid var(--line); }
  .view-switch button:hover { color: var(--ink); }
  .view-switch button.on { background: var(--surface); color: var(--accent); box-shadow: inset 0 -2px 0 var(--accent); }
  .drills-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: 13px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .drills-btn:hover { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
  .drills-btn.active { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .rec-dot { width: 8px; height: 8px; border-radius: 50%; background: #ef4444; box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.25); }
  .deck-stage { grid-area: deck; display: grid; gap: 10px; min-width: 0; align-content: start; }
  .scenario-heading .scenario-title { flex: 1 1 115px; min-width: 0; }
  .history { display: flex; gap: 0; margin-left: auto; border: 1px solid var(--line); border-radius: var(--radius-sm); overflow: hidden; background: var(--surface-2); }
  .history button { height: 44px; padding: 0 12px; border: 0; border-radius: 0; background: transparent; font-weight: 600; font-size: 13px; cursor: pointer; }
  .history button + button { border-left: 1px solid var(--line); }
  .history button:hover:not(:disabled) { background: var(--accent-soft); color: var(--accent); }
  .history button:disabled { opacity: 0.38; cursor: default; }
  .notice { position: fixed; left: 50%; top: 64px; transform: translateX(-50%); z-index: 60; max-width: calc(100vw - 32px); padding: 10px 14px; border-radius: 10px; background: var(--panel); color: var(--panel-ink); border: 1px solid var(--panel-line); font-size: 14px; font-weight: 600; box-shadow: var(--shadow-float); }
  .notice { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; width: max-content; }
  .notice button { min-height: 44px; padding: 0 12px; border-radius: var(--radius-sm); border: 0; background: var(--accent); color: #fff; font: inherit; cursor: pointer; }
  .gear { width: 44px; height: 44px; border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--surface-2); font-size: 18px; cursor: pointer; color: var(--ink); }
  .gear:hover { border-color: var(--line-strong); background: var(--accent-soft); color: var(--accent); }
  .scenario { position: relative; min-width: 0; max-width: 420px; }
  .scenario > summary { list-style: none; display: flex; align-items: center; gap: 6px; height: 44px; padding: 0 12px; border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--surface-2); cursor: pointer; font-weight: 650; font-size: 13px; }
  .scenario > summary:hover { border-color: var(--line-strong); background: var(--accent-soft); }
  .scenario > summary::-webkit-details-marker, .help > summary::-webkit-details-marker { display: none; }
  .scenario-title { display: grid; gap: 1px; min-width: 0; }
  .scenario-label { color: var(--muted); font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
  .help { position: relative; flex: none; }
  .help > summary { display: grid; place-items: center; list-style: none; }
  .help .scenario-menu { max-width: min(320px, calc(100vw - 76px)); }
  .more-file[open] { display: grid; }
  .more-file > summary { min-height: 44px; padding: 11px 12px; cursor: pointer; font-size: 14px; border-radius: 6px; }
  .more-file > summary:hover { background: var(--accent-soft); }
  .more-file > button { display: block; width: 100%; }
  .scenario-menu { max-height: calc(100dvh - 130px); overflow-y: auto; position: absolute; right: 0; top: 50px; z-index: 65; width: max-content; min-width: 100%; max-width: min(420px, calc(100vw - 16px)); display: grid; padding: 6px; background: var(--surface); border: 1px solid var(--line-strong); border-radius: var(--radius); box-shadow: var(--shadow-float); }
  .scenario-menu :is(button, a) { min-height: 44px; padding: 0 12px; text-align: left; border: 0; border-radius: 6px; background: transparent; color: var(--ink); font-size: 14px; cursor: pointer; position: relative; }
  .scenario-menu a { display: flex; align-items: center; text-decoration: none; }
  .scenario-menu :is(button, a):hover:not(:disabled) { background: var(--accent-soft); }
  .scenario-menu button:disabled { opacity: 0.45; cursor: default; }
  .scenario-menu hr { width: 100%; margin: 4px 0; border: 0; border-top: 1px solid var(--line); }
  .pump { grid-area: pump; display: grid; gap: var(--gap); align-content: start; }
  .line-tools { display: grid; gap: 6px; background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-card); padding: 8px 10px; }
  .field { display: grid; gap: 6px; font-size: 11px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
  .line-name-field { grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 8px; }
  .field input { height: 44px; min-width: 0; border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--surface-2); padding: 0 10px; font-size: 14px; font-weight: 500; color: var(--ink); text-transform: none; letter-spacing: 0; }
  @media (min-width: 1024px) {
    .line-name-field input { height: 34px; font-size: 13.5px; }
  }
  .canvas { grid-area: canvas; min-width: 0; }
  .side { grid-area: side; display: grid; gap: var(--gap); align-content: start; }
  .results { grid-area: results; display: grid; gap: var(--gap); min-width: 0; }
  .card { background: var(--surface); border-radius: var(--radius); box-shadow: var(--shadow-card); padding: 12px 14px; }
  .card summary { cursor: pointer; color: var(--accent); }
  .card[open] summary { margin-bottom: 12px; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 14px; }
  td, th { padding: 6px 8px; text-align: right; border-bottom: 1px solid var(--line); }
  td:first-child, th:first-child { text-align: left; }

  /* Phones (UX.md §8): one screen, no page scroll; the sheet sits below the canvas. */
  .app.phone {
    height: var(--viewport-height, 100dvh);
    overflow: hidden;
    padding: 8px 8px calc(var(--sheet-closed) + 4px);
    gap: 6px;
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "top" "pump" "canvas";
    grid-template-rows: auto auto minmax(0, 1fr);
  }
  .app.phone.has-practice { grid-template-areas: "top" "pump" "practice" "canvas"; grid-template-rows: auto auto auto minmax(0, 1fr); }
  .operating-header { display: contents; }
  /* In a short window, long supply or practice readings scroll within their own row. */
  .app.phone.short-portrait {
    grid-template-areas: "top" "pump" "canvas";
    grid-template-rows: auto minmax(0, max-content) minmax(min(234px, calc(var(--viewport-height) / 2)), 1fr);
  }
  .short-portrait .operating-header {
    display: flex; flex-direction: column; gap: 6px; grid-area: pump; overflow-y: auto;
  }
  .short-portrait .operating-header > * { flex: none; }
  .app.phone.short-portrait .scenario-heading { flex-basis: 0; }
  .compact-scenario {
    display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; max-width: 100%; min-height: 44px; padding: 4px 9px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--line)); border-radius: var(--radius-sm); background: var(--surface-2); color: var(--ink); font: inherit; font-size: 14px; font-weight: 700; text-align: left; cursor: pointer;
  }
  .compact-scenario span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; line-height: 1.2; }
  .compact-scenario em { font-style: normal; color: var(--accent); flex: none; font-size: 12px; }
  .app.phone:not(.landscape) .top {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto auto;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
  }
  .app.phone:not(.landscape) .scenario-heading { grid-row: 1; grid-column: 1; min-width: 0; }
  .app.phone:not(.landscape) .scenario { grid-row: 1; grid-column: 2; }
  .app.phone:not(.landscape) .help { grid-row: 1; grid-column: 3; }
  .app.phone:not(.landscape) .top > .gear { grid-row: 1; grid-column: 4; }
  .app.phone:not(.landscape) .scenario-heading h1 { width: 100%; min-width: 0; font-size: 14px; }
  .app.phone:not(.landscape) .nav-group {
    grid-row: 2;
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .app.phone:not(.landscape) .view-switch { flex: 1 1 0; min-width: 0; }
  .app.phone:not(.landscape) .view-switch button { flex: 1 1 auto; min-height: 44px; padding: 0 5px; font-size: 12px; }
  .app.phone:not(.landscape) .drills-btn { flex: none; padding: 0 7px; font-size: 12px; }
  .app.phone:not(.landscape) .scenario > summary { padding: 0 9px; font-size: 12.5px; }
  @media (max-width: 1023.98px) {
    .pump-tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .app.phone .scenario-menu .history { margin: 0; }
  .app.phone .scenario-menu .history button { width: auto; padding: 0 8px; }
  .app.phone .scenario-menu .word { display: inline; }
  .app.phone:not(.landscape) .history { margin-left: 0; margin-right: auto; }
  .landscape .scenario-title h1 { overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; }
  .landscape .scenario-label { display: none; }
  .app.phone .scenario > .scenario-menu { right: -96px; }
  /* Svelte trims a leading space inside the span, so the gap after the arrow is a margin. */
  .word { margin-left: 0.35em; }
  @media (min-width: 768px) and (max-width: 1180px) {
    .top .word { display: none; }
    .history button { min-width: 44px; padding: 0 8px; }
    .scenario-heading { flex: 1 1 200px; }
    .switch-scenario { padding: 0 9px; font-size: 12px; }
    .view-switch button { padding: 0 7px; font-size: 12px; }
    .drills-btn { padding: 0 8px; font-size: 12px; }
    .scenario > summary { padding: 0 8px; font-size: 12px; }
  }
  .app.phone .word { display: none; }
  .app.phone .history button { min-width: 44px; padding: 0; font-size: 20px; }
  .app.phone .canvas { min-height: 0; display: flex; flex-direction: column; }
  .app.phone .canvas > :global(.canvas) { flex: 1; min-height: 0; height: auto; }
  .practice-entry { min-height: 44px; border: 1px solid var(--line); border-radius: 8px; background: var(--accent-soft); color: var(--accent); font: inherit; font-size: 13px; padding: 8px; cursor: pointer; }
  .practice-short { grid-area: practice; min-height: 44px; text-align: left; padding: 8px 12px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--accent-soft); color: var(--accent); font: inherit; font-size: 13px; }
  .app.phone.landscape, .app.phone.landscape.has-practice {
    padding: max(6px, env(safe-area-inset-top)) max(6px, env(safe-area-inset-right)) max(6px, env(safe-area-inset-bottom)) max(6px, env(safe-area-inset-left));
    grid-template-columns: minmax(0, 1fr) clamp(350px, 40vw, 380px);
    grid-template-areas: "top top" "canvas side";
    grid-template-rows: auto minmax(0, 1fr);
  }
  .app.phone.landscape .top { gap: 4px 6px; padding: 4px 8px; }
  .app.phone.landscape .scenario-heading { flex: 1 1 160px; min-width: 120px; }
  .app.phone.landscape .scenario-heading h1 { width: 100%; font-size: 13.5px; }
  .app.phone.landscape .compact-scenario { min-height: 40px; font-size: 13px; padding: 2px 8px; }
  .app.phone.landscape .view-switch button,
  .app.phone.landscape .drills-btn,
  .app.phone.landscape .switch-scenario,
  .app.phone.landscape .scenario > summary { min-height: 40px; height: 40px; font-size: 12px; padding: 0 8px; }
  .app.phone.landscape .gear,
  .app.phone.landscape .history button { width: 40px; height: 40px; min-width: 40px; }
  .landscape-panel { min-height: 0; min-width: 0; overflow: auto; overscroll-behavior: contain; border-radius: var(--radius); scroll-padding-top: var(--pump-height); }
  .landscape-pump { position: sticky; top: 0; z-index: 8; background: var(--bg); }
  /* Panel-mode views (Panel de bomba / Redes) must always override portrait, short-portrait, and landscape lay grids. */
  .app.panel-mode,
  .app.wide.panel-mode,
  .app.phone.panel-mode,
  .app.phone.short-portrait.panel-mode,
  .app.phone.landscape.panel-mode {
    height: auto;
    min-height: var(--viewport-height, 100dvh);
    overflow: visible;
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "top" "deck";
    grid-template-rows: auto auto;
    padding-bottom: 24px;
  }
  .app.phone.panel-mode {
    padding: 8px 8px 24px;
  }
  @media (max-width: 1023px) { .field input { font-size: 16px; } }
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

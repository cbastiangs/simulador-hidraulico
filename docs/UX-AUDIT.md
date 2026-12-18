# Simulator workflows and UX audit

The simulator opens on a working hose lay. Its central task is to change one physical condition and explain what happened to the delivered flow. Three distinctions matter for both navigation and teaching: the whole lay versus the selected line, an exercise on that lay versus a separate demonstration, and the current working state versus a copy someone can reopen.

## Evidence and scope

This is a snapshot of the **2026-11-25 working tree** at commit `6750fb7` with local changes included. In fresh browser sessions at 390 × 844 and 1024 × 768, the walkthrough started and skipped the tour, inspected the initial workspace, opened the guided-practice picker, changed lift in the pool exercise, returned to the lay, revealed the diameter exercise without entering an estimate, returned to its editor and saved a named copy. The inventory below also includes controls and state transitions traced in the implementation. The usage patterns and consequences in the findings are hypotheses. Frequency, first-time task success and real-device touch behavior need user observation. The existing [phone walkthrough](PHONE-WALKTHROUGH.md) is a test script, not a record of participant results.

> **Postscript (2026-11-26, second architecture pass).** This audit predates
> `f495764`. The current header names the active scenario, **Cambiar escenario**
> opens the picker and **Opciones del escenario** holds saved lays, links and
> reset; the fitted reach reading is now "Alcance total" with the nearest
> published test point. The task findings below — especially saved work still
> living under Options — remain the evidence to test; this note only keeps the
> navigation description from being read as current.
>
> **Postscript (2026-12-17, Track 0 fixes).** Three findings below were
> addressed directly: **Accesorios automáticos** now points to tapping the
> coupling or the adapter-warning button (which focuses the mismatched coupling
> or pump discharge tab directly); **Cambiar escenario** now includes a
> **Mis líneas** tab with autosave-vs-copy wording and a direct link to manage
> saved lays; and **Prácticas guiadas** distinguishes editor exercises from
> standalone `/hidrante` and `/piscina` routes (`Abre banco aparte ↗`).

## Where users go

| Entry in the current UI | Destination and scope |
| --- | --- |
| Open the app at `/` | A fresh visit offers **Empezar** or **Ahora no** over *Alcance · Akron Turbojet 1720*. A normal return restores the browser's working lay. A valid shared link takes precedence and opens its snapshot. |
| **Cambiar escenario → Ejemplos** | Eleven starting lays cover basic and branched lines, diameter, elevation, nozzle selection and reach, a second discharge and pump capacity. Picking one loads it into the editor immediately. |
| **Cambiar escenario → Prácticas guiadas → Practicar en el editor** | Five entries cover hose diameter, nozzle capacity, second discharge, its capacity-reserve variant and a general NFA area exercise. Each loads a working lay and opens the practice dialog. |
| **Cambiar escenario → Prácticas guiadas → Prácticas independientes** | **Abastecimiento desde hidrante** (`/hidrante`) and **Abastecimiento desde piscina** (`/piscina`) open dedicated rigs. **Volver a la tendida** returns to the working document. |
| **Opciones** | Start **Línea en blanco**, open **Mis líneas…**, or **Copiar enlace**. Expand **Archivos, texto y reinicio** for text copy/paste, JSON export/import and reset. Autosave status is inside this menu. |
| **?** and **⚙** | Help contains the replayable tour, **Novedades**, offline status/install when available, and **Acerca de · métodos y fuentes** (`/acerca-de`). Settings contains scenario rules and browser display preferences. The development contact sheet at `/boquillas` serves equipment-art review. |

On desktop, **Piezas** is visible beside the drawing. Pump controls and the selected object's inspector sit to its right, with calculations below. In phone portrait the pump becomes a strip, **+ Piezas** opens a tray, and the bottom sheet initially shows the pressure budget. Selecting a part exposes its controls. Expand the sheet for the parts list, practice and results, then collapse it to regain drawing space. Compact phone landscape uses a scrollable side panel. A guide that says “look below the drawing” will work on only some layouts. [Editor and responsive layout](../src/routes/+page.svelte) · [Picker](../src/lib/components/ScenarioPicker.svelte) · [Bottom sheet](../src/lib/components/Sheet.svelte)

## Tasks in the working lay

| User's task | Path and observable result |
| --- | --- |
| Change one condition and explain the result | Step or type a pump setting, or select the hose on the drawing or in **Partes** and change diameter, length or end elevation. The gauges, delivered flow and pressure budget update together. On the default desktop lay the pump was at 125 psi, the selected nozzle rating was 95 gpm, and delivered flow was 96.4 gpm. **Ver cálculo** exposes terms and formulas for the selected line. **Fuentes** and **Conceptos** give method assumptions and explain quantities including velocity and power. |
| Lay or remove equipment | Choose a hose, bifurco, trifurco or pitón from **Piezas**, then touch a marked attachment point. **Quitar** also needs a target. Select a part for its inspector. Right-click or long-press for contextual actions such as splitting a hose or joining sections. Dragging a coupling changes geometry subject to the hose length constraint. Drag the background to pan, zoom with the wheel/pinch or buttons, and use **Ver todo** to recover the view. |
| Operate or replace a nozzle | Select the pitón. Operate the handle and, where supported, the selector ring and spray pattern in the close-up or **Ver controles simples**. Choose a generic nozzle or manufacturer model in the inspector. The rating describes the selected setting. The delivery reading comes from the solve. **Alcance** on the drawing opens the relevant nozzle detail. Reach depends on the model and operating conditions. |
| Diagnose a line with little or no flow | Select the affected discharge or branch, inspect its gate, couplings and nozzle, then read its pressure budget and status. A closed nozzle can retain pressure. A missing reducer can disconnect the line. An open hose end can discharge water. The pump total can therefore include flow outside the nozzle being inspected. |
| Work with a truck and several lines | Select the pump → **Camión** to choose a profile. Clone, edit and **Guardar perfil** to keep a local custom truck. **Aplicar camión a la tendida** changes the scenario. **Descargas** operates individual gates and offers **Ver línea** for a connected line. Attach a hose to an empty outlet via **Piezas**. Read the pump total alongside per-line results. **Curva y control** exposes pump capacity and pressure or fixed-RPM operation. The M11-5 profile uses an approximate family curve. |
| Change the water supply on this lay | Pump → **Abastecimiento → Fuente de agua** selects tank/unlimited supply, hydrant or primed pool. A finite tank has remaining volume, endurance, a user-started clock and refill. Hiding the page pauses the clock. Hydrant configuration and pool lift affect the same pump and discharge network. Selecting an external supply on an ideal source introduces a CX pump. The 6-inch pool suction exposes the jet-assist comparison, which needs fixed RPM and a valid operating point. |
| Compare calculation methods or units | **⚙ → Escenario → Método de cálculo** changes the active model and is saved with the lay. **Vista → Comparar con** adds a local reference method to the results. Display units, gauge visibility and hose drawing thickness also belong to this browser. Floor height and automatic fittings belong to the scenario. Source formulas can retain their published units. |

[Canvas](../src/lib/components/Canvas.svelte) · [Equipment inspector](../src/lib/components/Inspector.svelte) · [Pump and line results](../src/routes/+page.svelte) · [Supply controls](../src/lib/components/SupplyPanel.svelte) · [Settings](../src/lib/components/Settings.svelte)

## Practicing and explaining a result

**Practice on a lay.** Pick a guided editor exercise, or use **Práctica NFA · área y caudal → Añadir práctica a esta tendida** in the current editor. Inspect the floor dimensions and affected fraction. Enter an estimate and choose **Comprobar**, or choose **Explorar sin estimar**. Assign eligible nozzles to attack, confinement or backup. The summary compares their combined delivered flow with the reference. Changing the affected area changes demand. Changing the hoses, pump or gates changes delivery. Open outlets may contribute to pump flow even though the exercise excludes them from assigned nozzle delivery. **Volver a la tendida** lets the user edit equipment with the practice still attached. The diameter exercise links to a hose comparison. The second-discharge exercise can capture a closed-second-outlet baseline and repeat the comparison with different pump capacity. [Practice dialog](../src/lib/components/FireFlowPractice.svelte) · [Discharge comparison](../src/lib/components/DischargeComparison.svelte)

**Isolate a supply question.** In the independent pool exercise, a single lift slider changes suction height at fixed pump speed. The paired intake, discharge and nozzle-flow readings make a before/after comparison possible without assembling equipment. In the hydrant exercise, compare one feed, two separate intakes and two feeds through a siamese, then vary the supply and assumed losses. Returning restores the editor lay. To investigate a similar change on one's own lines, use the pump's **Abastecimiento** tab. The independent rigs have no apply-to-lay action. [Pool exercise](../src/routes/piscina/+page.svelte) · [Hydrant exercise](../src/routes/hidrante/+page.svelte)

## Keeping and recovering work

| Intent | Current behavior |
| --- | --- |
| Continue where I left off | The working lay is autosaved in this browser. Loading an example makes it the current work. A reload restores the saved document and starts a fresh edit history. |
| Recover from an edit or scenario switch | **Deshacer / Rehacer** traverses session edits, including a preset selection or library open. **Reiniciar este escenario** restores the last loaded baseline. After restoring an autosave on reload, that recovered document is the baseline. **Línea en blanco** creates a starter with hose and nozzle, resets the source and preserves the calculation method. |
| Keep a baseline for tomorrow | **Opciones → Mis líneas… → Guardar copia** creates a separate named record. Editing the working lay leaves that copy intact. Library rows support open, rename, duplicate, export and delete with a recovery action. |
| Give someone the same exercise | **Opciones → Copiar enlace** captures the document at copy time. Text copy/paste and JSON export/import are alternatives. The lay and attached exercise configuration travel together. Learner guesses, revealed answers, method comparison and display preferences do not travel. A new link is needed to send later edits. |
| Use the app offline | Check **?** for readiness after a supported production visit. Install is offered when the browser provides the prompt. Local working state, named copies and truck profiles depend on browser storage. JSON export is the portable backup. |

[Load, history and restore](../src/routes/+page.svelte) · [Named copies](../src/lib/components/SavedLays.svelte) · [Sharing](../src/lib/share.ts) · [Offline status](../src/lib/components/Offline.svelte)

## Likely usage patterns to validate

- **A crew member learning one relationship** may start from a named example, change a single control, watch the gauges and undo. The examples and live pressure terms support that sequence. Observe whether the person can explain a flow change before opening the formulas.
- **An instructor preparing a repeatable exercise** may keep a baseline, share a snapshot and ask learners to predict the second discharge's effect. Named copies, exercise assignments and the reserve variant support this. Ask the recipient to identify what the instructor configured and what they must reveal or choose locally.
- **A returning phone user** may rely on autosave and the compact pump strip for short experiments. A longer analysis requires finding the sheet and selecting the correct line. Observe whether the user can trace an unexpected total to a specific outlet and return to the drawing unaided.

## Findings and opportunities

Priorities below reflect the consequence for task completion and the specificity of the evidence. They do not estimate how many users encounter a problem.

| Priority and task | Observed evidence | Likely friction and opportunity to test |
| --- | --- | --- |
| High · restore flow at a mismatch | **Accesorios automáticos** tells the reader to place the adapter via **Piezas**. That palette offers hoses, branches, nozzles and removal. With automation off, the mismatched coupling exposes **Reducción** or **Ampliación**. [Settings](../src/lib/components/Settings.svelte) · [Palette](../src/model/commands/pieces.ts) · [Coupling controls](../src/lib/components/JointControls.svelte) | Following the instruction can leave the line disconnected. Test a recovery cue on the mismatch that opens the relevant coupling control. Document that route first. |
| High · preserve or reopen a lay | **Cambiar escenario** lists built-ins. Saved work sits in **Opciones → Mis líneas…**. Autosave tracks the active document, and **Guardar copia** adds a record each time. The older phone walkthrough directs the reader to the scenario name. [Header and load behavior](../src/routes/+page.svelte) · [Phone checklist](PHONE-WALKTHROUGH.md) | A user can reasonably look in the picker for yesterday's named copy, or expect autosave to update it. Test “save this version, try another, then reopen the first” without naming a menu. Evaluate a saved-work entry in the picker and wording that distinguishes resume from save-a-copy. |
| Medium · choose the right practice | The picker groups editor practices and independent rigs under the same tab. Selecting a diameter practice loads a new lay and opens **Práctica NFA**. Selecting the pool opens another page. A separate NFA entry can also add a practice to existing work. [Picker](../src/lib/components/ScenarioPicker.svelte) · [Practice dialog](../src/lib/components/FireFlowPractice.svelte) | “Practice with my setup” and “show me a fixed comparison” have different entry points and consequences. Test whether users can predict what happens to their current lay before choosing. Try labels that state which equipment will be used and retain the selected exercise name in its dialog. |
| Medium · interpret several flow readings | The pump shows total delivery, the nozzle shows its rating and actual flow, the budget follows a selected line, and NFA sums assigned nozzles. They can all show gpm at once. [Budget](../src/lib/components/BudgetBar.svelte) · [Practice readings](../src/lib/components/FireFlowPractice.svelte) | Changing branch selection or assignments can change the number under discussion. Test whether a learner can point to the reading for “all outlets,” “this nozzle” and “lines counted in this exercise.” Carry the corresponding names into compact readings where needed. |
| Medium · find controls on a phone | At 390 px the initial pressure summary and grab handle occupy the bottom edge. **Partes** and detailed results are in the sheet. The reach value has an explicit button while the budget doubles as an entry to more content. Desktop exposes a parts list beside the canvas. [Sheet](../src/lib/components/Sheet.svelte) · [Inspector](../src/lib/components/Inspector.svelte) | Someone who reads the summary as a gauge may never open the formulas or alternative selection list. Test whether first-time users can get from the pressure bar to the explanation and back. Preserve the list as a larger target for small drawn parts. |
| Medium · compare supplies fairly | From an ideal source, choosing hydrant or pool installs a CX pump. Switching the source back to tank keeps that pump. The independent pool rig has a fixed configuration. [Supply transition](../src/lib/components/SupplyPanel.svelte) | Switching back can leave a second variable changed. In a before/after guide, use undo or reopen the baseline. Test whether the source selector should show the resulting pump configuration before applying it. |
| Lower · reduce repeated or ambiguous actions | With both NFA estimates blank, **Comprobar** and **Explorar sin estimar** both reveal the reference. **Exportar** appears in the file menu and the saved library, where it can act on either the active lay or a stored row. Drawn and simple nozzle controls operate the same settings. [Practice](../src/lib/components/FireFlowPractice.svelte) · [Library](../src/lib/components/SavedLays.svelte) · [Inspector](../src/lib/components/Inspector.svelte) | Test one reveal action for blank estimates. Name the export target explicitly wherever current and saved versions coexist. Retain alternative nozzle controls in testing because they serve different input preferences. |

## Foundation for user documentation

Organize the first guide around **change one hose and explain the result**. Begin with the default lay, record pump pressure and delivered flow, select the hose, change its diameter, inspect friction in the pressure budget, then undo. Give the phone sheet and desktop results paths at the point where they diverge.

Use three follow-up guides for tasks with different consequences: **build and troubleshoot a branched lay**, **run a practice on this lay or a fixed rig**, and **resume, save a version or send a copy**. Use the Spanish labels in the tables above. Define *tendida/escenario* as the complete saved setup, *descarga* as a pump outlet, *tramo* as one hose section, and *línea* in relation to the selected outlet or nozzle. In particular, **Mis líneas** stores whole scenarios, including branches and attached exercises.

Before restructuring the menus, run the save/reopen, supply-choice and multiple-flow tasks above with a first-time learner and an instructor on their usual devices. Record the first control chosen, whether the user can describe what changed, and whether recovery requires a hint. These observations would distinguish a wording problem from a misplaced feature.

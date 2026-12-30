import type { Scenario } from "../hydraulics/scenario.ts";
import { act, coldRig, readPanel, rigOf, tickLevels, type Action, type Controls, type Levels, type PanelReading, type Refusal, type Rig } from "../model/operator.ts";
import { advanceEvolution, dueEvent, evolutionById, startEvolution, type Evolution, type EvolutionId, type EvolutionRun } from "../model/evolutions.ts";

/**
 * A sitting at the operator's panel (ARCHITECTURE.md §5.5, run state): it is
 * neither saved nor shared, and never writes the document.
 */
export class OperatorSession {
  rig = $state.raw<Rig>(undefined!);
  private readonly standard: Rig;
  controls = $state.raw<Controls>(undefined!);
  levels = $state.raw<Levels>(undefined!);
  run = $state.raw<EvolutionRun | null>(null);
  // The clock moves the levels many times a second; the lay is solved again only when these change.
  private wet = $derived(this.levels.tankGal > 0);
  private primed = $derived(this.levels.prime >= 1);
  readonly reading: PanelReading = $derived(readPanel(this.rig, this.controls, this.wet, this.primed));
  readonly evolution: Evolution | null = $derived(evolutionById(this.run?.id ?? null));

  /** `standard`: the truck it opens on, and the one the practices are written for. */
  constructor(standard: Rig) {
    this.standard = standard;
    this.rig = standard;
    this.begin(null);
  }

  /** The truck as it arrives, or as a practice finds it. */
  begin(id: EvolutionId | null): void {
    const evolution = evolutionById(id);
    if (evolution) this.rig = this.standard;
    const start = evolution ? evolution.start(this.rig) : coldRig(this.rig);
    this.controls = start.controls;
    this.levels = start.levels;
    this.run = evolution && startEvolution(evolution);
  }

  /** False when this lay has no truck to operate. */
  operate(scenario: Scenario | null): boolean {
    const rig = scenario ? rigOf(scenario) : this.standard;
    if (!rig) return false;
    this.rig = rig;
    this.begin(null);
    return true;
  }

  do(action: Action): Refusal | null {
    const next = act(this.controls, action, this.reading);
    if (typeof next === "string") return next;
    this.controls = next;
    return null;
  }

  prime(on: boolean): void {
    this.levels = { ...this.levels, priming: on };
  }

  tick(dtSec: number): void {
    const { evolution } = this;
    if (evolution && this.run) {
      const event = dueEvent(evolution, this.run, this.levels.elapsedSec);
      if (event) {
        this.controls = event.apply(this.controls, this.rig);
        this.run = { ...this.run, fired: this.run.fired + 1 };
      }
    }
    this.levels = tickLevels(this.rig, this.controls, this.levels, this.reading, dtSec);
    if (evolution && this.run) {
      this.run = advanceEvolution(evolution, this.run, { c: this.controls, levels: this.levels, r: this.reading, rig: this.rig }, dtSec);
    }
  }
}

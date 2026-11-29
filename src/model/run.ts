import { drainTank, type Tank } from "../hydraulics/tank.ts";

export type TankRun = {
  remainingGal: number | null;
  running: boolean;
  lastTickMs: number | null;
};

function stopped(run: TankRun): TankRun {
  return run.running || run.lastTickMs !== null
    ? { ...run, running: false, lastTickMs: null }
    : run;
}

export function startRun(tank: Tank | undefined): TankRun {
  return { remainingGal: tank?.remainingGal ?? null, running: false, lastTickMs: null };
}

export function resumeRun(run: TankRun, nowMs: number): TankRun {
  if (run.remainingGal === null || run.remainingGal <= 0) return stopped(run);
  if (run.running) return run;
  if (!Number.isFinite(nowMs)) return run;
  return { ...run, running: true, lastTickMs: nowMs };
}

export function pauseRun(run: TankRun): TankRun {
  return stopped(run);
}

export function advanceRun(
  run: TankRun,
  tank: Tank | undefined,
  flowGpm: number | null,
  nowMs: number,
): TankRun {
  if (!run.running) return run;
  if (run.remainingGal === null || run.lastTickMs === null) return stopped(run);
  if (!tank || flowGpm === null || !Number.isFinite(flowGpm) || flowGpm < 0 || !Number.isFinite(nowMs)) return stopped(run);
  const elapsedMs = nowMs - run.lastTickMs;
  if (elapsedMs < 0) return run;
  if (elapsedMs === 0) return run;
  let remainingGal: number;
  try {
    remainingGal = drainTank({ ...tank, remainingGal: run.remainingGal }, flowGpm, elapsedMs / 1000).remainingGal;
  } catch {
    return stopped(run);
  }
  if (remainingGal === 0) return { ...run, remainingGal, running: false, lastTickMs: null };
  return { ...run, remainingGal, running: true, lastTickMs: nowMs };
}

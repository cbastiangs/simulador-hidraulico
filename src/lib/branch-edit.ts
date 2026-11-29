/** Moved to `src/model/commands/branch.ts`; re-exported so existing imports keep working. */
export * from "../model/commands/branch.ts";

import type { WyeDevice } from "../hydraulics/catalog.ts";
import type { Scenario } from "../hydraulics/scenario.ts";
import type { LineView } from "../model/line.ts";
import {
  disconnectLimit as disconnectReason,
  deviceLimit as deviceReason,
  wyeLimit as wyeReason,
} from "../model/commands/branch.ts";
import { branchReasonText } from "./format/reasons.ts";

export function disconnectLimit(scenario: Scenario, path: readonly string[]): string | null {
  const reason = disconnectReason(scenario, path);
  return reason === null ? null : branchReasonText(reason);
}

export function deviceLimit(scenario: Scenario, path: readonly string[], device: WyeDevice): string | null {
  const reason = deviceReason(scenario, path, device);
  return reason === null ? null : branchReasonText(reason);
}

export function wyeLimit(tree: Scenario, view: LineView, joint: number, device: WyeDevice = "wye"): string | null {
  const reason = wyeReason(tree, view, joint, device);
  return reason === null ? null : branchReasonText(reason);
}

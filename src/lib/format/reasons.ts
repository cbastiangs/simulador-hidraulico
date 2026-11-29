import { BRANCH_LIMITS, type BranchReason } from "../../model/commands/branch.ts";

export function branchReasonText(reason: BranchReason): string {
  switch (reason) {
    case "only-connected-outlet": return "Es la única salida con manguera: quita el bifurco en su lugar";
    case "no-wye": return "Esta sección no tiene un bifurco.";
    case "disconnect-outlet-first": return "Desconecta una salida primero";
    case "branch-limit": return `Máximo ${BRANCH_LIMITS.branches} líneas en total.`;
    case "wye-needs-hose": return "Pon al menos un tramo antes del bifurco";
    case "existing-wye": return "Ya hay un bifurco aquí";
    case "unknown-joint": return "Ese acople no está en la línea";
    case "wye-depth-limit": return `Máximo ${BRANCH_LIMITS.wyeDepth} bifurcos encadenados.`;
    case "section-limit": return `Máximo ${BRANCH_LIMITS.sections} tramos en total.`;
  }
}

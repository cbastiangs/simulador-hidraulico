import type { ScenarioNozzle } from "$hydraulics/scenario.ts";
import type { NozzleArt } from "./types.ts";

/**
 * One lazy loader per researched row of `data/catalog/nozzles.csv`, by
 * specId. The map is the exact allow-list, so an unknown or hand-entered id
 * never requests a chunk; each dynamic import is emitted as its own build
 * chunk, which the offline service worker precaches with the rest of
 * `$service-worker`'s `build`.
 */
type ArtLoader = () => Promise<NozzleArt>;

const LOADERS = new Map<string, ArtLoader>([
  ["TFT-HM-VPGI", () => import("./tft-hm-vpgi.ts").then((module) => module.default)],
  ["TFT-H-2VPGI", () => import("./tft-h-2vpgi.ts").then((module) => module.default)],
  ["TFT-GF3D2S", () => import("./tft-gf3d2s.ts").then((module) => module.default)],
  ["TFT-GF3C2S", () => import("./tft-gf3c2s.ts").then((module) => module.default)],
  ["TFT-FQS125F", () => import("./tft-fqs125f.ts").then((module) => module.default)],
  ["TFT-FTS200PS", () => import("./tft-fts200ps.ts").then((module) => module.default)],
  ["TFT-JTS250PS", () => import("./tft-jts250ps.ts").then((module) => module.default)],
  ["TFT-H-VPGI", () => import("./tft-h-vpgi.ts").then((module) => module.default)],
  ["TFT-BGH-125", () => import("./tft-bgh-125.ts").then((module) => module.default)],
  ["TFT-M-RS1000-NJ", () => import("./tft-m-rs1000-nj.ts").then((module) => module.default)],
  ["ELK-CHIEF-XD-MID-TIP", () => import("./elk-chief-xd-mid-tip.ts").then((module) => module.default)],
  ["ELK-CHIEF-XD-HIGH-TIP", () => import("./elk-chief-xd-high-tip.ts").then((module) => module.default)],
  ["ELK-PHANTOM-XD-MID", () => import("./elk-phantom-xd-mid.ts").then((module) => module.default)],
  ["ELK-PHANTOM-XD-HIGH", () => import("./elk-phantom-xd-high.ts").then((module) => module.default)],
  ["ELK-SM-XD-MID", () => import("./elk-sm-xd-mid.ts").then((module) => module.default)],
  ["ELK-SM-XD-HIGH", () => import("./elk-sm-xd-high.ts").then((module) => module.default)],
  ["ELK-SM1250-XSTREAM", () => import("./elk-sm1250-xstream.ts").then((module) => module.default)],
  ["ELK-CSW-LB", () => import("./elk-csw-lb.ts").then((module) => module.default)],
  ["MAF-SS402", () => import("./maf-ss402.ts").then((module) => module.default)],
  ["PRO-368", () => import("./pro-368.ts").then((module) => module.default)],
  ["AKR-17204001", () => import("./akr-17204001.ts").then((module) => module.default)],
  ["AKR-1723P", () => import("./akr-1723p.ts").then((module) => module.default)],
  ["AKR-1420", () => import("./akr-1420.ts").then((module) => module.default)],
  ["AKR-48634028", () => import("./akr-48634028.ts").then((module) => module.default)],
  ["AKR-51600004", () => import("./akr-51600004.ts").then((module) => module.default)],
  ["AKR-20690001", () => import("./akr-20690001.ts").then((module) => module.default)],
  ["POK-SOM-150", () => import("./pok-som-150.ts").then((module) => module.default)],
  ["POK-SOM-300", () => import("./pok-som-300.ts").then((module) => module.default)],
]);

/** One request per model, shared by every view that draws it. */
const arts = new Map<string, Promise<NozzleArt | null>>();

/**
 * The art a nozzle asks for, by spec id; null keeps the generic drawing (an
 * open end, a hand-entered nozzle, or a row whose art has not landed yet).
 */
export function artSpecOf(nozzle: ScenarioNozzle): string | null {
  if (nozzle.design === "open-end") return null;
  const specId = nozzle.specId;
  return specId !== null && LOADERS.has(specId) ? specId : null;
}

/**
 * Loads one model's two views, coalescing every caller onto one promise. A
 * failed chunk (offline before the cache installs) resolves to null so the
 * generic drawing stays; the failure is forgotten so a later visit can retry.
 */
export function loadNozzleArt(specId: string): Promise<NozzleArt | null> {
  const loader = LOADERS.get(specId);
  if (!loader) return Promise.resolve(null);
  const pending = arts.get(specId);
  if (pending) return pending;
  const art = loader().catch(() => {
    arts.delete(specId);
    return null;
  });
  arts.set(specId, art);
  return art;
}

/**
 * Feeds a component's `$effect` the art for `specId`: null immediately (the
 * generic fallback), then the model once its chunk lands. The returned
 * cleanup marks the pending result stale, so a model change mid-load cannot
 * overwrite the newer artwork.
 */
export function watchNozzleArt(
  specId: string | null,
  receive: (art: NozzleArt | null) => void,
): () => void {
  receive(null);
  if (specId === null) return () => {};
  let stale = false;
  loadNozzleArt(specId).then((art) => {
    if (!stale) receive(art);
  });
  return () => {
    stale = true;
  };
}

// The demo video (ROADMAP.md §10e, "Next, small"): the real app, driven by a
// script and drawn frame by frame, so the gauges and numbers are the app's own.
// Its clock is ours: a frame is 1/30 s of the simulation however long it takes.
//
//   pnpm build && pnpm preview --port 4231
//   python voice.py MODEL_DIR AUDIO_DIR            (tools/demo-video/voice.py)
//   node tools/demo-video/record.mjs AUDIO_DIR OUT_DIR [--draft]
//
// FFMPEG names the ffmpeg to use when it is not on the path.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const APP = "http://localhost:4231";
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const [audioDir, outDir] = process.argv.slice(2);
const draft = process.argv.includes("--draft");
const FPS = draft ? 6 : 30;
const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const script = JSON.parse(readFileSync(here("script.json"), "utf8"));
const voices = Object.keys(script.voices).filter((v) => existsSync(`${audioDir}/${v}`));
mkdirSync(outDir, { recursive: true });

/** Seconds of a 16-bit WAV. */
function lengthOf(file) {
  const b = readFileSync(file);
  const at = b.indexOf("data", 12, "latin1");
  return b.readUInt32LE(at + 4) / b.readUInt32LE(28);
}
// Every voice speaks over the same picture: a line lasts what the slowest one takes, and a breath.
const PAUSE = { gancho: 0.35, causa: 0.35, arreglo: 1.5, listo: 0.7, porque: 1.1, cierre: 1.4 };
const LEAD = 0.9;
let at = LEAD;
const cue = {};
for (const line of script.lines) {
  const long = Math.max(...voices.map((v) => lengthOf(`${audioDir}/${v}/${line.id}.wav`)));
  cue[line.id] = { ...line, from: at, until: at + long + PAUSE[line.id] };
  at = cue[line.id].until;
}
const TOTAL = at;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: draft ? 1 : 3, hasTouch: true, colorScheme: "light" });
const page = await context.newPage();
await page.clock.install();
await page.goto(`${APP}/robots.txt`);
await page.setContent(readFileSync(here("stage.html"), "utf8").replaceAll("{APP}", APP));
const app = () => page.frames().find((f) => f.url().startsWith(APP) && f !== page.mainFrame());
const settle = async (ms) => { for (let t = 0; t < ms; t += 100) { await page.clock.runFor(100); await page.waitForTimeout(25); } };
await settle(3000);
const f = app();
// A visitor who has already seen the tour.
const skip = f.getByRole("button", { name: /Omitir|Saltar|Ahora no|Cerrar el recorrido/ }).first();
const click = (what) => what.evaluate((e) => e.click()); // Off the frame there is nothing for a mouse to reach.
if (await skip.count()) await click(skip);
await click(f.getByRole("tab", { name: "Operar la bomba" }));
await settle(1500);
await click(f.locator(".fold"));
await click(f.getByRole("button", { name: /Se abre otra/ }));
// The crew opens the second line 15 s into the practice; the video starts just before.
await settle(200);
await page.clock.runFor(Math.round((15 - 0.2 - LEAD) * 1000) + 100);

const boxOf = (selector) => f.evaluate((s) => {
  const all = [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect());
  const x = Math.min(...all.map((r) => r.left)), y = Math.min(...all.map((r) => r.top));
  return { x, y, w: Math.max(...all.map((r) => r.right)) - x, h: Math.max(...all.map((r) => r.bottom)) - y };
}, selector);

/** The first three outlets, from their gauge's number to what the crew says. */
const CREWS = ".outlet:nth-child(-n+3) .plate, .outlet:nth-child(-n+3) .radio";
// What the camera looks at, and what a finger does, in the order of the script.
const shots = [
  { t: 0, look: CREWS },
  { t: cue.causa.from, look: ".gauge:last-child" },
  { t: cue.arreglo.from - 0.2, look: ".governor" },
  { t: cue.listo.from - 0.15, look: CREWS },
  { t: cue.porque.from - 0.2, look: ".app" },
];
const press = (name) => () => f.getByRole("button", { name, exact: true });
const first = cue.arreglo.from + 0.9;
const taps = [
  { t: first, target: press("Presión") },
  ...[0, 1, 2, 3, 4].map((i) => ({ t: first + 1 + i * 0.42, target: press("Subir") })),
  { t: cue.porque.from - 0.2, target: () => f.getByRole("tab", { name: "Tendida", exact: true }), quiet: true },
];
/** Under the lay's name and the tabs. */
const STREET_Y = 104;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const mix = (a, b, k) => Object.fromEntries(Object.keys(a).map((key) => [key, a[key] + (b[key] - a[key]) * k]));

/** CSS animations (the running water) keep the browser's own time: they are held, and moved one frame at a time. */
const animate = (ms) => f.evaluate((ms) => {
  for (const a of document.getAnimations()) {
    if (a.playState !== "paused") a.pause();
    a.currentTime = Number(a.currentTime ?? 0) + ms;
  }
}, ms);

/** The frame once it is whole: two captures in a row must agree. */
async function painted() {
  const take = () => page.screenshot({ type: "jpeg", quality: 95 });
  let last = await take();
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(12);
    const next = await take();
    if (next.equals(last)) return next;
    last = next;
  }
  throw new Error("A frame never settled");
}

const silent = `${outDir}/silent.mp4`;
const video = spawn(FFMPEG, ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
  "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-vf", "scale=out_range=tv:out_color_matrix=bt709,format=yuv420p",
  "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-r", String(FPS), silent], { stdio: ["pipe", "inherit", "inherit"] });
let shot = 0, from = await boxOf(shots[0].look), to = from, movedAt = -1, tapped = 0, finger = null;
const frames = Math.round(TOTAL * FPS);
for (let n = 0; n < frames; n++) {
  const t = n / FPS;
  while (shots[shot + 1] && t >= shots[shot + 1].t) {
    shot += 1;
    from = mix(from, to, ease((t - movedAt) / 0.6));
    if (shots[shot].look === ".app") from = null;
    else to = await boxOf(shots[shot].look);
    movedAt = t;
  }
  while (taps[tapped] && t >= taps[tapped].t) {
    const { target, quiet } = taps[tapped++];
    if (quiet) {
      // The whole lay, as a phone shows it.
      await page.evaluate(() => { document.getElementById("app").style.height = "1000px"; });
      await click(target());
      await settle(1200);
      from = to = { x: 0, y: STREET_Y, w: 390, h: 380 };
    } else {
      const inside = await target().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await click(target());
      finger = { dx: inside.x - to.x, dy: inside.y - to.y, t };
    }
  }
  // A message that opens above pushes the panel down: the camera stays on what it was looking at.
  if (shots[shot].look !== ".app") to = await boxOf(shots[shot].look);
  const view = mix(from, to, ease((t - movedAt) / 0.6));
  const line = script.lines.findLast((l) => t >= (l.id === "gancho" ? 0 : cue[l.id].from - 0.1));
  await page.evaluate(([view, finger, line, end]) => window.stage(view, finger, line, end), [
    view, finger && t - finger.t < 0.45 ? { x: to.x + finger.dx, y: to.y + finger.dy, k: (t - finger.t) / 0.45 } : null,
    line?.id === "cierre" ? null : (line?.caption ?? ""), ease((t - cue.cierre.from + 0.2) / 0.45),
  ]);
  await page.clock.runFor(Math.round(((n + 1) * 1000) / FPS) - Math.round((n * 1000) / FPS));
  await animate(1000 / FPS);
  const jpeg = await painted();
  if (!video.stdin.write(jpeg)) await new Promise((ok) => video.stdin.once("drain", ok));
  if (draft && n % FPS === 0) writeFileSync(`${outDir}/draft-${String(Math.round(t)).padStart(2, "0")}.jpg`, jpeg);
}
video.stdin.end();
await new Promise((ok) => video.once("close", ok));
await browser.close();

for (const v of voices) {
  const inputs = script.lines.flatMap((l) => ["-i", `${audioDir}/${v}/${l.id}.wav`]);
  const delays = script.lines.map((l, i) => `[${i + 1}:a]aresample=48000,adelay=${Math.round(cue[l.id].from * 1000)}[a${i}]`).join(";");
  execFileSync(FFMPEG, ["-y", "-loglevel", "error", "-i", silent, ...inputs, "-filter_complex",
    `${delays};${script.lines.map((_, i) => `[a${i}]`).join("")}amix=inputs=${script.lines.length}:normalize=0,aformat=channel_layouts=stereo,loudnorm=I=-15:TP=-1.5:LRA=11,volume=2.5dB,alimiter=limit=0.8:level=false,apad[a]`,
    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2", "-t", TOTAL.toFixed(3), "-movflags", "+faststart", `${outDir}/demo-${v}.mp4`]);
}
console.log(`${TOTAL.toFixed(1)} s, ${frames} frames, ${voices.join(" and ")}`);

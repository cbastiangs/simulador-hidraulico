import { AmbientLight, Color, DirectionalLight, Fog, Matrix4, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import type { Vec3 } from "$lib/geometry/hose3d.ts";
import { axes, eyeOf, FOV_DEG, focalPx, type Orbit, type Viewport } from "$lib/geometry/orbit.ts";
import type { Look } from "./look.ts";
import type { PerPx } from "./rope.ts";

/**
 * The 3D street's renderer (docs/ARCHITECTURE.md D10): one canvas, its camera
 * and its light. It draws when something changed, and keeps drawing only while
 * water moves; its shadows are worked out once per change of the lay.
 */

/** Afternoon sun from the road's side, a little ahead of the nozzle: fronts, roofs and the truck's rear are lit. */
const SUN = new Vector3(0.38, 0.85, 0.62).normalize();
const SHADOW_PX = 2048;
const MOST_DPR = 2;
/** With only water moving, about 30 pictures a second: it looks the same and a phone stays cool. */
const WATER_FRAME_MS = 28;

export type Stage = {
  scene: Scene;
  perPx: PerPx;
  setLook(look: Look): void;
  resize(view: Viewport): void;
  /** Places the camera; draws. */
  look(orbit: Orbit): void;
  /** What casts shadows, as a box on the ground; call after anything that casts one changes. */
  shade(box: { min: Vec3; max: Vec3 }): void;
  /** Asks for one frame. */
  draw(): void;
  /** Called before each frame with the seconds since the last; true asks for another. */
  onFrame: (seconds: number) => boolean;
  dispose(): void;
};

/** Throws when the browser cannot give a WebGL context. */
export function createStage(canvas: HTMLCanvasElement, on: { lost(): void; restored(): void }): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  // Asking for shader errors makes the page wait for the graphics card.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  scene.matrixAutoUpdate = false;
  const camera = new PerspectiveCamera(FOV_DEG, 1, 0.5, 900);
  camera.matrixAutoUpdate = false;
  const sky = new AmbientLight();
  const sun = new DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_PX, SHADOW_PX);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  const fog = new Fog(0xffffff, 100, 500);
  scene.fog = fog;
  scene.background = new Color();
  scene.add(sky, sun, sun.target);

  const perPx: PerPx = { value: 0.001 };
  let view: Viewport = { width: 1, height: 1 };
  let orbit: Orbit | null = null;
  let asked = 0;
  let last = 0;
  /** How far the camera was when the shadows were worked out. */
  let shadedFrom = 0;
  let reshading: ReturnType<typeof setTimeout> | undefined;
  /** Something other than the water changed: draw at the next chance. */
  let changed = false;
  let alive = true;

  const basis = new Matrix4();
  function place() {
    if (!orbit) return;
    const a = axes(orbit.yawDeg, orbit.pitchDeg);
    const eye = eyeOf(orbit);
    basis.makeBasis(new Vector3(a.right.x, a.right.y, a.right.z), new Vector3(a.up.x, a.up.y, a.up.z), new Vector3(-a.forward.x, -a.forward.y, -a.forward.z));
    camera.matrix.copy(basis).setPosition(eye.x, eye.y, eye.z);
    camera.matrixWorldNeedsUpdate = true;
    camera.near = Math.max(0.2, orbit.distanceM * 0.03);
    camera.far = orbit.distanceM + 900;
    camera.aspect = view.width / view.height;
    camera.updateProjectionMatrix();
    fog.near = orbit.distanceM + 45;
    fog.far = orbit.distanceM + 330;
    perPx.value = 1 / focalPx(view);
  }

  const ask = () => { if (alive && !asked) asked = requestAnimationFrame(frame); };
  function frame(now: number) {
    asked = 0;
    if (!alive || renderer.getContext().isContextLost()) return;
    if (!changed && last && now - last < WATER_FRAME_MS) return ask();
    changed = false;
    // A tab that slept does not make the water jump.
    const seconds = last ? Math.min(0.1, (now - last) / 1000) : 0;
    const more = stage.onFrame(seconds);
    renderer.render(scene, camera);
    last = more ? now : 0;
    if (more) ask();
  }

  function reshade() {
    shadedFrom = orbit?.distanceM ?? 0;
    renderer.shadowMap.needsUpdate = true;
    stage.draw();
  }

  const lost = (e: Event) => {
    e.preventDefault();
    on.lost();
  };
  const restored = () => {
    renderer.shadowMap.needsUpdate = true;
    on.restored();
    stage.draw();
  };
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restored);

  const stage: Stage = {
    scene,
    perPx,
    onFrame: () => false,
    setLook(look) {
      (scene.background as Color).set(look.sky);
      fog.color.set(look.sky);
      sky.color.set(look.night ? "#DDE6F6" : "#F4F8FF");
      sky.intensity = look.skyLight * Math.PI;
      sun.color.set(look.sunColour);
      sun.intensity = look.sunLight * Math.PI;
    },
    resize(next) {
      view = next;
      renderer.setPixelRatio(Math.min(MOST_DPR, globalThis.devicePixelRatio || 1));
      renderer.setSize(next.width, next.height, false);
      place();
    },
    look(next) {
      orbit = next;
      place();
      stage.draw();
      // Equipment is drawn larger from further away: its shadows follow once the camera rests.
      if (!shadedFrom || Math.abs(Math.log(next.distanceM / shadedFrom)) <= 0.1) return;
      clearTimeout(reshading);
      reshading = setTimeout(reshade, 120);
    },
    shade({ min, max }) {
      const middle = new Vector3((min.x + max.x) / 2, 0, (min.z + max.z) / 2);
      const reach = Math.hypot(max.x - min.x, max.z - min.z) / 2 + 0.6 * max.y + 4;
      sun.target.position.copy(middle);
      sun.position.copy(middle).addScaledVector(SUN, reach + 40);
      sun.target.updateMatrixWorld();
      const box = sun.shadow.camera;
      [box.left, box.right, box.top, box.bottom, box.near, box.far] = [-reach, reach, reach, -reach, 1, 2 * reach + 90];
      box.updateProjectionMatrix();
      reshade();
    },
    draw() {
      changed = true;
      ask();
    },
    dispose() {
      alive = false;
      cancelAnimationFrame(asked);
      clearTimeout(reshading);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      sun.shadow.dispose();
      renderer.dispose();
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
  };
  return stage;
}

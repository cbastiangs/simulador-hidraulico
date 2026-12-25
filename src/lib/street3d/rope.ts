import {
  BackSide, BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, FrontSide, GreaterDepth, MeshBasicMaterial, MeshDepthMaterial, MeshLambertMaterial, OneFactor, RGBADepthPacking,
  type Material,
} from "three";
import type { HosePoint } from "$lib/geometry/hose3d.ts";

/**
 * Hoses and streams: a round line in space that never gets thinner than it can
 * be seen (docs/UX.md §11, "every hose has a thin outline"). Its thickness is
 * worked out on the graphics card from its distance, so zooming rebuilds
 * nothing; it lies on what is under it at any thickness (hose3d.ts, `HosePoint`).
 */

/** Metres per pixel at one metre from the eye: one value for every rope, set each frame. */
export type PerPx = { value: number };

/** `girthM` is its radius at each point. */
export function ropeGeometry(points: readonly HosePoint[], girthM: number | ((alongM: number) => number), sides = 10) {
  const n = points.length;
  const ring = sides + 1;
  const position = new Float32Array(n * ring * 3);
  const normal = new Float32Array(n * ring * 3);
  const lift = new Float32Array(n * ring * 3);
  const run = new Float32Array(n * ring * 2);
  const index: number[] = [];
  // A frame carried along the line without twisting.
  let [ux, uy, uz] = [0, 1, 0];
  let along = 0;
  points.forEach((p, i) => {
    const [before, after] = [points[Math.max(0, i - 1)], points[Math.min(n - 1, i + 1)]];
    const [dx, dy, dz] = [after.x - before.x, after.y - before.y, after.z - before.z];
    const m = Math.hypot(dx, dy, dz) || 1;
    const [tx, ty, tz] = [dx / m, dy / m, dz / m];
    if (!i && Math.abs(ty) > 0.95) [ux, uy, uz] = [1, 0, 0];
    const d = ux * tx + uy * ty + uz * tz;
    [ux, uy, uz] = [ux - tx * d, uy - ty * d, uz - tz * d];
    const l = Math.hypot(ux, uy, uz) || 1;
    [ux, uy, uz] = [ux / l, uy / l, uz / l];
    const [vx, vy, vz] = [ty * uz - tz * uy, tz * ux - tx * uz, tx * uy - ty * ux];
    if (i) along += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y, p.z - points[i - 1].z);
    const r = typeof girthM === "number" ? girthM : girthM(along);
    for (let j = 0; j < ring; j++) {
      const t = (j / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(t), Math.sin(t)];
      const at = (i * ring + j) * 3;
      position.set([p.x, p.y, p.z], at);
      normal.set([ux * c + vx * s, uy * c + vy * s, uz * c + vz * s], at);
      lift.set([p.ux, p.uy, p.uz], at);
      run.set([along, r], (i * ring + j) * 2);
      if (i && j) {
        const [a, b] = [(i - 1) * ring + j - 1, i * ring + j - 1];
        index.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(position, 3));
  g.setAttribute("normal", new BufferAttribute(normal, 3));
  g.setAttribute("lift", new BufferAttribute(lift, 3));
  g.setAttribute("run", new BufferAttribute(run, 2));
  g.setIndex(index);
  return g;
}

/**
 * The drops of a fog: a thin rope along each way they take inside the cone,
 * all in one geometry, so a fog is drawn at once. `seed` sets each one's first
 * drop apart.
 */
export function dropsGeometry(ways: readonly { points: readonly HosePoint[]; seed: number }[], girthM: number) {
  const position: number[] = [], normal: number[] = [], lift: number[] = [], run: number[] = [], seeds: number[] = [], index: number[] = [];
  for (const { points, seed } of ways) {
    if (points.length < 2) continue;
    const from = position.length / 3;
    const g = ropeGeometry(points, girthM, 4);
    position.push(...g.getAttribute("position").array);
    normal.push(...g.getAttribute("normal").array);
    lift.push(...g.getAttribute("lift").array);
    run.push(...g.getAttribute("run").array);
    for (let i = 0; i < g.getAttribute("position").count; i++) seeds.push(seed);
    for (const i of g.getIndex()!.array) index.push(from + i);
    g.dispose();
  }
  const all = new BufferGeometry();
  for (const [name, values, size] of [["position", position, 3], ["normal", normal, 3], ["lift", lift, 3], ["run", run, 2], ["seed", seeds, 1]] as const)
    all.setAttribute(name, new BufferAttribute(new Float32Array(values), size));
  all.setIndex(index);
  return all;
}

/** What one rope looks like now. Every value can change without rebuilding it. */
export type RopeLook = {
  /** Its least radius on the screen, and how much an outline adds to it. */
  leastPx: { value: number };
  morePx: { value: number };
  /** Its water: metres from drop to drop (0 for none), the phase they are at, and how strong they show. */
  gapM: { value: number };
  phase: { value: number };
  shine: { value: number };
  /** Where a spray ends and how much of it is still seen there; 0 m for one that does not fade. */
  endM: { value: number };
  left: { value: number };
};

const HEAD = /* glsl */ `
attribute vec3 lift;
attribute vec2 run;
attribute float seed;
uniform float perPx;
uniform float leastPx;
uniform float morePx;
varying float vAlong;
varying float vGirth;
varying float vEdge;
varying float vPx;
varying float vSeed;
`;

const PLACE = /* glsl */ `
vec3 transformed = position;
{
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  vPx = max(-seen.z, 0.05) * perPx;
  vGirth = max(run.y, leastPx * vPx);
  vAlong = run.x;
  vSeed = seed;
  transformed = position + lift * vGirth + normal * (vGirth + morePx * vPx);
  // What would go under the street or into a wall spreads on it, so an outline shows on both sides.
  transformed += lift * max(0.0, 0.012 - dot(transformed - position, lift));
  vec3 out3 = normalize(normalMatrix * normal);
  vec3 eye3 = normalize(-seen.xyz);
  vEdge = clamp(dot(out3, eye3), 0.0, 1.0);
}
`;

/** Drops: white streaks on the side that faces the eye, 45 % of their spacing long, with round ends. */
const WATER = /* glsl */ `
if (gapM > 0.0 && shine > 0.0) {
  float across = sqrt(max(0.0, 1.0 - vEdge * vEdge));
  float ends = abs(fract(vAlong / gapM + phase) - 0.5) * gapM - 0.225 * gapM + STREAK * vGirth;
  float off = length(vec2(max(0.0, ends) / vGirth, across));
  float soft = clamp(vPx / vGirth, 0.02, 0.6);
  float seen = smoothstep(3.0, 9.0, gapM / vPx);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), shine * seen * (1.0 - smoothstep(STREAK - soft * 0.6, STREAK + soft * 0.6, off)));
}
`;

/** Fades a spray along its way, the last half of it most. */
const FADE = /* glsl */ `
if (endM > 0.0) {
  float gone = clamp(vAlong / endM, 0.0, 1.0);
  diffuseColor.a *= mix(1.0, left, gone * gone * (3.0 - 2.0 * gone));
}
`;

/** A fog's drops: only the drops, short and round; the way between them is not there. */
const DROPS = /* glsl */ `
if (gapM <= 0.0) discard;
float off = abs(fract(vAlong / gapM + phase + vSeed) - 0.5) * gapM;
float half_ = max(0.09 * gapM, vGirth);
float soft = max(vPx, 0.2 * half_);
diffuseColor.a *= 1.0 - smoothstep(half_ - soft, half_ + soft, off);
if (diffuseColor.a < 0.02) discard;
`;

const INSIDE = { water: WATER, spray: `\ndiffuseColor.a *= vEdge * vEdge;${FADE}`, drops: `${DROPS}${FADE}` } as const;

function patch<M extends Material>(material: M, look: RopeLook, perPx: PerPx, streak: number, inside: keyof typeof INSIDE): M {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { perPx, leastPx: look.leastPx, morePx: look.morePx, gapM: look.gapM, phase: look.phase, shine: look.shine, endM: look.endM, left: look.left });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>${HEAD}`).replace("#include <begin_vertex>", PLACE);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
#define STREAK ${streak.toFixed(2)}
uniform float gapM;
uniform float phase;
uniform float shine;
uniform float endM;
uniform float left;
varying float vAlong;
varying float vGirth;
varying float vEdge;
varying float vPx;
varying float vSeed;`)
      .replace("#include <color_fragment>", `#include <color_fragment>${INSIDE[inside]}`);
  };
  // Three keeps one program per different shader text.
  material.customProgramCacheKey = () => `rope ${streak} ${inside}`;
  return material;
}

export function ropeLook(leastPx: number, morePx = 0): RopeLook {
  return { leastPx: { value: leastPx }, morePx: { value: morePx }, gapM: { value: 0 }, phase: { value: 0 }, shine: { value: 0 }, endM: { value: 0 }, left: { value: 0 } };
}

/**
 * What the street hides of the lay shows through it, faint. Drawn with the
 * solid things (`transparent` stays off), after the street and before the lay,
 * so the lay never shows through itself. The canvas itself stays opaque.
 */
export const HIDDEN = { blending: CustomBlending, blendSrcAlpha: OneFactor, depthFunc: GreaterDepth, depthWrite: false, opacity: 0.55 } as const;

export type RopeKind = "hose" | "hidden" | "outline" | "core" | "spray" | "drops";

/** A material for one rope, that reads `look` as it changes. */
export function ropeMaterial(kind: RopeKind, hex: string, look: RopeLook, perPx: PerPx): MeshBasicMaterial | MeshLambertMaterial {
  const color = new Color(hex);
  switch (kind) {
    // Lit like the rest of the street.
    case "hose": return patch(new MeshLambertMaterial({ color }), look, perPx, 0.36, "water");
    case "hidden": return patch(new MeshBasicMaterial({ color, ...HIDDEN }), look, perPx, 0.36, "water");
    // The same rope a little thicker, seen from inside.
    case "outline": return patch(new MeshBasicMaterial({ color, side: BackSide }), look, perPx, 0.36, "water");
    // A stream: water's own colour, with its drops.
    case "core": return patch(new MeshBasicMaterial({ color, side: FrontSide, transparent: true }), look, perPx, 0.42, "water");
    // Round it: soft at its edges and in front of nothing.
    case "spray": return patch(new MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: DoubleSide }), look, perPx, 0.42, "spray");
    case "drops": return patch(new MeshBasicMaterial({ color, transparent: true, depthWrite: false }), look, perPx, 0.42, "drops");
  }
}

/** What a rope shades: its true thickness, or a hand's width. */
export function ropeShadow() {
  const material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 lift;\nattribute vec2 run;")
      .replace("#include <begin_vertex>", "float girth = max(run.y, 0.06);\nvec3 transformed = position + lift * girth + normal * girth;");
  };
  return material;
}

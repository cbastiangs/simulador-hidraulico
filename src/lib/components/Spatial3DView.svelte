<script lang="ts">
  import { u } from "$lib/display-units.svelte.ts";
  import {
    pointOnWall,
    type Point2D,
    type Point3D,
    type RouteEvaluation,
    type SpatialPlanPreset,
    type SpatialRoom,
    type SpatialWall,
  } from "../../model/spatial.ts";
  import {
    boxQuads,
    createCameraBasis,
    projectPoint,
    wallQuad,
    type Quad3D,
  } from "$lib/geometry/camera3d.ts";

  // Synced zero-dependency 3D architectural cutaway view (Act III.2).
  // Reads the exact same (x, y, z) spatial building, hose route, stream raycast,
  // and two-zone smoke layer as Planta 2D — zero WebGL dependencies, instant offline.
  let {
    preset,
    walls,
    fireRoom,
    route,
    nozzlePt,
    streamEnd,
    streamDistanceM,
    deliveredFlowGpm,
    mainDiameterIn,
    nozzleAimDeg,
    nozzlePattern = 0,
    nozzleDesign = "fog",
    smokeInterfaceM,
    smokeTempC,
    actualHrrKw,
  }: {
    preset: SpatialPlanPreset;
    walls: readonly SpatialWall[];
    fireRoom: SpatialRoom;
    route: RouteEvaluation;
    nozzlePt: Point3D;
    streamEnd: Point2D;
    streamDistanceM: number;
    deliveredFlowGpm: number;
    mainDiameterIn: number;
    nozzleAimDeg: number;
    nozzlePattern?: number;
    nozzleDesign?: "fog" | "smooth-bore" | "open-end";
    smokeInterfaceM: number;
    smokeTempC: number;
    actualHrrKw: number;
  } = $props();

  let yawDeg = $state(-34);
  let pitchDeg = $state(31);
  let distanceM = $state(25);
  let cutaway = $state(true);
  let showSmoke = $state(true);

  let canvasEl: HTMLCanvasElement | undefined = $state();
  let wrapW = $state(640);
  let wrapH = $state(420);

  let drag: { x: number; y: number; yaw: number; pitch: number } | null = null;

  function setView(presetView: "iso" | "front" | "fire" | "top") {
    if (presetView === "iso") {
      yawDeg = -34;
      pitchDeg = 31;
      distanceM = 25;
    } else if (presetView === "front") {
      yawDeg = 0;
      pitchDeg = 18;
      distanceM = 24;
    } else if (presetView === "fire") {
      yawDeg = 38;
      pitchDeg = 27;
      distanceM = 21;
    } else {
      yawDeg = 0;
      pitchDeg = 76;
      distanceM = 27;
    }
  }

  function onDown(e: PointerEvent) {
    drag = { x: e.clientX, y: e.clientY, yaw: yawDeg, pitch: pitchDeg };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }
  function onMove(e: PointerEvent) {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    yawDeg = ((drag.yaw - dx * 0.45 + 540) % 360) - 180;
    pitchDeg = Math.max(12, Math.min(82, drag.pitch + dy * 0.35));
  }
  function onUp() {
    drag = null;
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    distanceM = Math.max(13, Math.min(44, distanceM + Math.sign(e.deltaY) * 1.8));
  }

  function smokeRgba(tempC: number, alpha: number): string {
    if (tempC < 120) return `rgba(148, 163, 184, ${alpha})`;
    if (tempC < 280) return `rgba(217, 130, 48, ${alpha})`;
    if (tempC < 520) return `rgba(234, 88, 12, ${alpha})`;
    return `rgba(220, 38, 38, ${alpha})`;
  }

  $effect(() => {
    if (!canvasEl || wrapW <= 0 || wrapH <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(wrapW);
    const h = Math.round(wrapH);
    canvasEl.width = Math.round(w * dpr);
    canvasEl.height = Math.round(h * dpr);
    const ctx = canvasEl.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Sky-to-horizon architectural backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#0b1220");
    bg.addColorStop(1, "#131e30");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const baseFloorZ = fireRoom.floorZ;
    const basis = createCameraBasis({
      target: {
        x: preset.worldWidthM * 0.5,
        y: preset.worldDepthM * 0.52,
        z: baseFloorZ * 0.55 + 1.1,
      },
      yawDeg,
      pitchDeg,
      distanceM,
      viewW: w,
      viewH: h,
    });

    const proj = (p: Point3D) => projectPoint(basis, p);

    // 1. Ground lot, street, and 2 m grid at z = 0
    const drawQuadNow = (q: Quad3D) => {
      const ps = q.points.map(proj);
      if (ps.some((p) => !p.visible)) return;
      ctx.beginPath();
      ctx.moveTo(ps[0].x, ps[0].y);
      ctx.lineTo(ps[1].x, ps[1].y);
      ctx.lineTo(ps[2].x, ps[2].y);
      ctx.lineTo(ps[3].x, ps[3].y);
      ctx.closePath();
      ctx.fillStyle = q.fill;
      ctx.fill();
      if (q.stroke) {
        ctx.strokeStyle = q.stroke;
        ctx.lineWidth = q.lineWidth ?? 1;
        ctx.stroke();
      }
    };

    // Lot ground plane
    drawQuadNow({
      points: [
        { x: 0, y: 0, z: 0 },
        { x: preset.worldWidthM, y: 0, z: 0 },
        { x: preset.worldWidthM, y: preset.worldDepthM, z: 0 },
        { x: 0, y: preset.worldDepthM, z: 0 },
      ],
      fill: "#111b2a",
      stroke: "#1f2e43",
      lineWidth: 1,
    });

    // Street strip
    drawQuadNow({
      points: [
        { x: 0, y: preset.streetY, z: 0.01 },
        { x: preset.worldWidthM, y: preset.streetY, z: 0.01 },
        { x: preset.worldWidthM, y: preset.worldDepthM, z: 0.01 },
        { x: 0, y: preset.worldDepthM, z: 0.01 },
      ],
      fill: "#1e293b",
      stroke: "#475569",
      lineWidth: 1,
    });

    // Subtle 2 m ground grid
    ctx.strokeStyle = "rgba(148, 163, 184, 0.13)";
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= preset.worldWidthM; gx += 2) {
      const a = proj({ x: gx, y: 0, z: 0.01 });
      const b = proj({ x: gx, y: preset.worldDepthM, z: 0.01 });
      if (a.visible && b.visible) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    for (let gy = 0; gy <= preset.worldDepthM; gy += 2) {
      const a = proj({ x: 0, y: gy, z: 0.01 });
      const b = proj({ x: preset.worldWidthM, y: gy, z: 0.01 });
      if (a.visible && b.visible) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // 2. Collect all 3D faces for Painter's-algorithm depth sorting
    const faces: Quad3D[] = [];

    // Ground support columns when rooms sit on an elevated floor (e.g., Edificio 2.o piso +3 m)
    if (baseFloorZ > 0.2) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const r of preset.rooms) {
        minX = Math.min(minX, r.x);
        maxX = Math.max(maxX, r.x + r.widthM);
        minY = Math.min(minY, r.y);
        maxY = Math.max(maxY, r.y + r.depthM);
      }
      // Subtle 1st-floor footprint pad
      faces.push({
        points: [
          { x: minX, y: minY, z: 0.02 },
          { x: maxX, y: minY, z: 0.02 },
          { x: maxX, y: maxY, z: 0.02 },
          { x: minX, y: maxY, z: 0.02 },
        ],
        fill: "rgba(30, 41, 59, 0.72)",
        stroke: "rgba(148, 163, 184, 0.35)",
        bias: 4,
      });
      // Corner support pillars up to 2nd floor
      for (const [cx, cy] of [
        [minX, minY],
        [maxX - 0.35, minY],
        [minX, maxY - 0.35],
        [maxX - 0.35, maxY - 0.35],
      ]) {
        faces.push(
          ...boxQuads({
            x: cx,
            y: cy,
            z: 0,
            dx: 0.35,
            dy: 0.35,
            dz: baseFloorZ,
            topFill: "#475569",
            sideFill: "#334155",
            frontFill: "#3b4c63",
            stroke: "#64748b",
            lineWidth: 0.7,
          }),
        );
      }
    }

    // Room floor slabs
    for (const rm of preset.rooms) {
      const zSlab = rm.floorZ + 0.03;
      faces.push({
        points: [
          { x: rm.x, y: rm.y, z: zSlab },
          { x: rm.x + rm.widthM, y: rm.y, z: zSlab },
          { x: rm.x + rm.widthM, y: rm.y + rm.depthM, z: zSlab },
          { x: rm.x, y: rm.y + rm.depthM, z: zSlab },
        ],
        fill: rm.isFireRoom ? "rgba(69, 26, 26, 0.9)" : "rgba(25, 39, 58, 0.88)",
        stroke: rm.isFireRoom ? "rgba(249, 115, 22, 0.6)" : "rgba(148, 163, 184, 0.3)",
        lineWidth: 1,
        bias: 2,
      });
    }

    // 3D Stairwell treads climbing from fromZ -> toZ
    for (const st of preset.stairwells) {
      const steps = 10;
      const dz = (st.toZ - st.fromZ) / steps;
      const dy = st.depthM / steps;
      for (let i = 0; i < steps; i++) {
        // Steps climb from south (entry) toward north (upper corridor)
        const sy = st.y + st.depthM - (i + 1) * dy;
        const sz = st.fromZ + i * dz;
        faces.push(
          ...boxQuads({
            x: st.x,
            y: sy,
            z: sz,
            dx: st.widthM,
            dy,
            dz: Math.max(0.18, dz),
            topFill: "#3b82f6",
            sideFill: "#1e3a5f",
            frontFill: "#2563eb",
            stroke: "rgba(191, 219, 254, 0.45)",
            lineWidth: 0.7,
          }),
        );
      }
    }

    // 3D Fire Truck (Bomba) on the street
    faces.push(
      ...boxQuads({
        x: preset.truck.x - 2.1,
        y: preset.truck.y - 1.0,
        z: 0.15,
        dx: 3.2,
        dy: 2.0,
        dz: 2.1,
        topFill: "#dc2626",
        sideFill: "#991b1b",
        frontFill: "#b91c1c",
        stroke: "#fca5a5",
        lineWidth: 0.9,
      }),
      // Truck cab
      ...boxQuads({
        x: preset.truck.x + 1.1,
        y: preset.truck.y - 0.96,
        z: 0.15,
        dx: 1.05,
        dy: 1.92,
        dz: 2.25,
        topFill: "#ef4444",
        sideFill: "#7f1d1d",
        frontFill: "#b91c1c",
        stroke: "#fecaca",
        lineWidth: 0.9,
      }),
      // Windshield band
      ...boxQuads({
        x: preset.truck.x + 1.95,
        y: preset.truck.y - 0.8,
        z: 1.35,
        dx: 0.24,
        dy: 1.6,
        dz: 0.65,
        topFill: "#7dd3fc",
        sideFill: "#38bdf8",
        frontFill: "#38bdf8",
        stroke: "#bae6fd",
        lineWidth: 0.6,
      }),
    );

    // 3D Street Hydrant
    faces.push(
      ...boxQuads({
        x: preset.hydrant.x - 0.25,
        y: preset.hydrant.y - 0.25,
        z: 0,
        dx: 0.5,
        dy: 0.5,
        dz: 0.95,
        topFill: "#ef4444",
        sideFill: "#b91c1c",
        frontFill: "#dc2626",
        stroke: "#fecaca",
        lineWidth: 0.8,
      }),
    );

    // Architectural Walls with real Door/Window Cutouts
    const wallAlpha = cutaway ? 0.36 : 0.82;
    const wallFill = `rgba(148, 163, 184, ${wallAlpha})`;
    const wallStroke = cutaway ? "rgba(226, 232, 240, 0.5)" : "rgba(226, 232, 240, 0.85)";
    const wallZ0 = baseFloorZ;

    for (const wl of walls) {
      const sorted = [...wl.openings].sort((a, b) => a.tStart - b.tStart);
      let cursor = 0;
      const zTop = wallZ0 + wl.heightM;
      for (const op of sorted) {
        const s = Math.max(cursor, Math.min(1, op.tStart));
        const e = Math.max(s, Math.min(1, op.tEnd));
        if (s - cursor > 1e-4) {
          faces.push(wallQuad(pointOnWall(wl, cursor), pointOnWall(wl, s), wallZ0, zTop, wallFill, wallStroke, 1));
        }
        const pA = pointOnWall(wl, s);
        const pB = pointOnWall(wl, e);
        // Header lintel above opening
        if (wl.heightM - op.soffitM > 0.05) {
          faces.push(wallQuad(pA, pB, wallZ0 + op.soffitM, zTop, wallFill, wallStroke, 0.8));
        }
        // Sill wall below window
        if (op.sillM > 0.05) {
          faces.push(wallQuad(pA, pB, wallZ0, wallZ0 + op.sillM, wallFill, wallStroke, 0.8));
        }
        // Closed door leaf or closed window glass
        if (!op.open) {
          faces.push(
            wallQuad(
              pA,
              pB,
              wallZ0 + op.sillM,
              wallZ0 + op.soffitM,
              op.kind === "door" ? "rgba(217, 119, 6, 0.62)" : "rgba(56, 189, 248, 0.25)",
              op.kind === "door" ? "#fbbf24" : "#7dd3fc",
              1.2,
            ),
          );
        } else {
          // Crisp frame highlight for open door/window
          faces.push(
            wallQuad(
              pA,
              pB,
              wallZ0 + op.sillM,
              wallZ0 + op.soffitM,
              op.kind === "door" ? "rgba(34, 197, 94, 0.08)" : "rgba(56, 189, 248, 0.09)",
              op.kind === "door" ? "rgba(74, 222, 128, 0.65)" : "rgba(56, 189, 248, 0.65)",
              1,
            ),
          );
        }
        cursor = e;
      }
      if (1 - cursor > 1e-4) {
        faces.push(wallQuad(pointOnWall(wl, cursor), pointOnWall(wl, 1), wallZ0, zTop, wallFill, wallStroke, 1));
      }
    }

    // Volumetric Two-Zone Smoke Layer Prism inside the fire room (z = floorZ + smokeInterfaceM .. heightM)
    if (showSmoke) {
      const zBot = fireRoom.floorZ + Math.max(0.15, Math.min(fireRoom.heightM - 0.12, smokeInterfaceM));
      const dz = Math.max(0.12, fireRoom.floorZ + fireRoom.heightM - zBot);
      faces.push(
        ...boxQuads({
          x: fireRoom.x + 0.08,
          y: fireRoom.y + 0.08,
          z: zBot,
          dx: Math.max(0.2, fireRoom.widthM - 0.16),
          dy: Math.max(0.2, fireRoom.depthM - 0.16),
          dz,
          topFill: smokeRgba(smokeTempC, 0.42),
          sideFill: smokeRgba(smokeTempC, 0.34),
          frontFill: smokeRgba(smokeTempC, 0.3),
          bottomFill: smokeRgba(smokeTempC, 0.48),
          stroke: smokeRgba(smokeTempC, 0.78),
          lineWidth: 1,
          includeBottom: true,
          bias: -0.4,
        }),
      );
    }

    // Sort all quads back-to-front by average camera depth
    const sortedFaces = faces
      .map((f) => {
        const ps = f.points.map(proj);
        const depth = (ps[0].depth + ps[1].depth + ps[2].depth + ps[3].depth) * 0.25 + (f.bias ?? 0);
        return { f, ps, depth, ok: ps.every((p) => p.visible) };
      })
      .filter((item) => item.ok)
      .sort((a, b) => b.depth - a.depth);

    for (const { f, ps } of sortedFaces) {
      ctx.beginPath();
      ctx.moveTo(ps[0].x, ps[0].y);
      ctx.lineTo(ps[1].x, ps[1].y);
      ctx.lineTo(ps[2].x, ps[2].y);
      ctx.lineTo(ps[3].x, ps[3].y);
      ctx.closePath();
      ctx.fillStyle = f.fill;
      ctx.fill();
      if (f.stroke) {
        ctx.strokeStyle = f.stroke;
        ctx.lineWidth = f.lineWidth ?? 1;
        ctx.stroke();
      }
    }

    // 3. Fire Plume Cone inside Fire Room
    if (actualHrrKw > 20) {
      const fx = fireRoom.x + fireRoom.widthM * 0.68;
      const fy = fireRoom.y + fireRoom.depthM * 0.35;
      const fz = fireRoom.floorZ;
      const fh = Math.min(fireRoom.heightM * 0.85, 0.65 + Math.sqrt(actualHrrKw) * 0.03);
      const basePts = [
        proj({ x: fx - 0.48, y: fy - 0.32, z: fz + 0.05 }),
        proj({ x: fx + 0.48, y: fy - 0.32, z: fz + 0.05 }),
        proj({ x: fx + 0.48, y: fy + 0.32, z: fz + 0.05 }),
        proj({ x: fx - 0.48, y: fy + 0.32, z: fz + 0.05 }),
      ];
      const tip = proj({ x: fx, y: fy, z: fz + fh });
      if (tip.visible && basePts.every((p) => p.visible)) {
        ctx.beginPath();
        ctx.moveTo(basePts[0].x, basePts[0].y);
        ctx.lineTo(tip.x, tip.y);
        ctx.lineTo(basePts[2].x, basePts[2].y);
        ctx.closePath();
        ctx.fillStyle = "rgba(249, 115, 22, 0.9)";
        ctx.fill();

        const innerTip = proj({ x: fx, y: fy, z: fz + fh * 0.65 });
        ctx.beginPath();
        ctx.moveTo(basePts[1].x, basePts[1].y);
        ctx.lineTo(innerTip.x, innerTip.y);
        ctx.lineTo(basePts[3].x, basePts[3].y);
        ctx.closePath();
        ctx.fillStyle = "rgba(254, 240, 138, 0.92)";
        ctx.fill();
      }
    }

    // 4. 3D Hose Polyline (solid installed + dashed red shortage)
    const drawPoly3D = (pts: readonly Point3D[], stroke: string, width: number, dash: number[] = []) => {
      if (pts.length < 2) return;
      const screen = pts.map((p) => proj({ x: p.x, y: p.y, z: p.z + 0.14 }));
      if (screen.some((p) => !p.visible)) return;
      ctx.save();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(screen[0].x, screen[0].y);
      for (let i = 1; i < screen.length; i++) ctx.lineTo(screen[i].x, screen[i].y);
      ctx.stroke();
      ctx.restore();
    };

    const hoseColor =
      route.crossings.length > 0 ? "#ef4444" : deliveredFlowGpm > 0 && route.valid ? "#38bdf8" : "#94a3b8";
    const hoseW = mainDiameterIn >= 2.5 ? 6 : 4.2;
    drawPoly3D(route.installedPolyline, "#0f172a", hoseW + 2.2);
    drawPoly3D(route.installedPolyline, hoseColor, hoseW);
    if (route.shortagePolyline.length >= 2) {
      drawPoly3D(route.shortagePolyline, "#ef4444", 3.5, [7, 5]);
    }

    // Nozzle vertical riser stem (firefighter holding nozzle ~1.0 m above floor)
    const nozFloor = proj({ x: nozzlePt.x, y: nozzlePt.y, z: nozzlePt.z + 0.14 });
    const nozHand = proj({ x: nozzlePt.x, y: nozzlePt.y, z: nozzlePt.z + 1.0 });
    if (nozFloor.visible && nozHand.visible) {
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(nozFloor.x, nozFloor.y);
      ctx.lineTo(nozHand.x, nozHand.y);
      ctx.stroke();
      ctx.fillStyle = "#38bdf8";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(nozHand.x, nozHand.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 5. 3D Parabolic Water Stream Arc
    if (route.valid && deliveredFlowGpm > 0 && streamDistanceM > 0.2) {
      const steps = 16;
      const dx = streamEnd.x - nozzlePt.x;
      const dy = streamEnd.y - nozzlePt.y;
      const pitchRiseM = Math.min(fireRoom.heightM - 1.15, Math.max(0.45, Math.sin((Math.max(10, Math.min(45, Math.abs(nozzleAimDeg) || 25)) * Math.PI) / 180) * streamDistanceM * 0.25));
      const arcPts: Point3D[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const z = nozzlePt.z + 1.0 + 4 * pitchRiseM * t * (1 - t) - 0.15 * t;
        arcPts.push({
          x: nozzlePt.x + dx * t,
          y: nozzlePt.y + dy * t,
          z: Math.max(nozzlePt.z + 0.2, z),
        });
      }
      const sprayWidth = nozzleDesign === "fog" ? 5 + nozzlePattern * 14 : 4;
      drawPoly3D(arcPts, "rgba(125, 211, 252, 0.35)", sprayWidth + 4);
      drawPoly3D(arcPts, "#38bdf8", Math.min(5, 2.2 + deliveredFlowGpm / 110));
      const splash = proj(arcPts[arcPts.length - 1]);
      if (splash.visible) {
        ctx.fillStyle = "rgba(186, 230, 253, 0.45)";
        ctx.beginPath();
        ctx.arc(splash.x, splash.y, sprayWidth * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Crisp 3D Callout Labels
    const drawTag = (p: Point3D, text: string, color = "#e2e8f0") => {
      const sp = proj(p);
      if (!sp.visible) return;
      ctx.font = "700 11px ui-monospace, SFMono-Regular, Menlo, monospace";
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = "rgba(15, 23, 34, 0.82)";
      ctx.fillRect(sp.x - tw / 2 - 5, sp.y - 9, tw + 10, 17);
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, sp.x, sp.y);
    };

    drawTag({ x: preset.truck.x, y: preset.truck.y, z: 2.8 }, "BOMBA", "#fca5a5");
    drawTag(
      { x: nozzlePt.x, y: nozzlePt.y, z: nozzlePt.z + 1.65 },
      `Pitón · ${u.q(deliveredFlowGpm, 0)} ${u.flow}`,
      "#7dd3fc",
    );
    if (showSmoke) {
      drawTag(
        {
          x: fireRoom.x + fireRoom.widthM * 0.5,
          y: fireRoom.y + fireRoom.depthM * 0.5,
          z: fireRoom.floorZ + fireRoom.heightM + 0.45,
        },
        `Humo zᵢ=${smokeInterfaceM.toFixed(1)} m · ${Math.round(smokeTempC)} °C`,
        smokeTempC >= 520 ? "#fca5a5" : "#fde68a",
      );
    }
  });
</script>

<div class="view3d">
  <div class="cam-bar">
    <div class="cam-group" role="group" aria-label="Ángulos de cámara 3D">
      <button type="button" class="cbtn" onclick={() => setView("iso")}>Isométrica</button>
      <button type="button" class="cbtn" onclick={() => setView("front")}>Frente</button>
      <button type="button" class="cbtn" onclick={() => setView("fire")}>Cuarto en fuego</button>
      <button type="button" class="cbtn" onclick={() => setView("top")}>Cenital</button>
    </div>
    <div class="cam-group">
      <button type="button" class="cbtn" class:on={cutaway} onclick={() => (cutaway = !cutaway)}>
        {cutaway ? "Muros: corte" : "Muros: sólidos"}
      </button>
      <button type="button" class="cbtn" class:on={showSmoke} onclick={() => (showSmoke = !showSmoke)}>
        Capa humo
      </button>
      <button type="button" class="cbtn sq" aria-label="Acercar cámara 3D" onclick={() => (distanceM = Math.max(13, distanceM - 3))}>+</button>
      <button type="button" class="cbtn sq" aria-label="Alejar cámara 3D" onclick={() => (distanceM = Math.min(44, distanceM + 3))}>−</button>
    </div>
  </div>

  <div class="stage-wrap" bind:clientWidth={wrapW} bind:clientHeight={wrapH}>
    <canvas
      bind:this={canvasEl}
      class="canvas3d"
      tabindex="0"
      aria-label="Vista 3D en corte del edificio, manguera, chorro y capa de humo. Arrastra o usa las flechas para rotar la cámara."
      onpointerdown={onDown}
      onpointermove={onMove}
      onpointerup={onUp}
      onpointercancel={onUp}
      onwheel={onWheel}
      onkeydown={(e) => {
        if (e.key === "ArrowLeft") { e.preventDefault(); yawDeg = ((yawDeg - 10 + 540) % 360) - 180; }
        else if (e.key === "ArrowRight") { e.preventDefault(); yawDeg = ((yawDeg + 10 + 540) % 360) - 180; }
        else if (e.key === "ArrowUp") { e.preventDefault(); pitchDeg = Math.min(82, pitchDeg + 6); }
        else if (e.key === "ArrowDown") { e.preventDefault(); pitchDeg = Math.max(12, pitchDeg - 6); }
      }}
    ></canvas>
  </div>

  <p class="hint3d">
    Arrastra para orbitar 360° · rueda o <b>+ / −</b> para acercar · misma geometría (x, y, z) y puertas que en <b>Planta 2D</b>.
  </p>
</div>

<style>
  .view3d {
    display: grid;
    gap: 8px;
  }
  .cam-bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 6px;
  }
  .cam-group {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .cbtn {
    min-height: 44px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: 12px;
    font-weight: 650;
    cursor: pointer;
    white-space: nowrap;
  }
  .cbtn.sq {
    min-width: 44px;
    padding: 0;
    font-size: 16px;
  }
  .cbtn.on {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
  }
  .stage-wrap {
    width: 100%;
    height: clamp(300px, 52vh, 490px);
    border-radius: var(--radius-sm);
    overflow: hidden;
    border: 1px solid var(--line-strong);
    background: #0b1220;
  }
  .canvas3d {
    width: 100%;
    height: 100%;
    display: block;
    cursor: grab;
    touch-action: none;
  }
  .canvas3d:active {
    cursor: grabbing;
  }
  .hint3d {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
  .hint3d b {
    color: var(--ink);
  }
</style>

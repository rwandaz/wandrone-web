import {
  Crosshair,
  Move,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { resolveDroneSpec } from "../engine/drones";
import { getEffectiveOrbitParams } from "../engine/orbit";
import type { GridParams, OrbitTargetStructure } from "../types";

interface Vec3 {
  x: number;
  y: number; // height (up)
  z: number;
}

function project3D(
  p: Vec3,
  yawRad: number,
  pitchRad: number,
  cx: number,
  cy: number,
  scale: number,
): { sx: number; sy: number; depth: number } {
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const rx = p.x * cosY - p.z * sinY;
  const rz = p.x * sinY + p.z * cosY;

  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  const ry = p.y * cosP - rz * sinP;
  const depth = p.y * sinP + rz * cosP;

  const perspective = 420 / Math.max(80, 420 + depth * 0.45);
  return {
    sx: cx + rx * scale * perspective,
    sy: cy - ry * scale * perspective,
    depth,
  };
}

function drawLine3D(
  ctx: CanvasRenderingContext2D,
  a: Vec3,
  b: Vec3,
  yawRad: number,
  pitchRad: number,
  cx: number,
  cy: number,
  scale: number,
) {
  const pa = project3D(a, yawRad, pitchRad, cx, cy, scale);
  const pb = project3D(b, yawRad, pitchRad, cx, cy, scale);
  ctx.beginPath();
  ctx.moveTo(pa.sx, pa.sy);
  ctx.lineTo(pb.sx, pb.sy);
  ctx.stroke();
}

function drawCircle3D(
  ctx: CanvasRenderingContext2D,
  radius: number,
  height: number,
  steps: number,
  yawRad: number,
  pitchRad: number,
  cx: number,
  cy: number,
  scale: number,
) {
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const p = project3D(
      { x: Math.cos(a) * radius, y: height, z: Math.sin(a) * radius },
      yawRad,
      pitchRad,
      cx,
      cy,
      scale,
    );
    if (i === 0) ctx.moveTo(p.sx, p.sy);
    else ctx.lineTo(p.sx, p.sy);
  }
  ctx.stroke();
}

function drawStructureWireframe(
  ctx: CanvasRenderingContext2D,
  structure: OrbitTargetStructure,
  diaBottom: number,
  diaTop: number,
  height: number,
  yawRad: number,
  pitchRad: number,
  cx: number,
  cy: number,
  scale: number,
) {
  const rBot = diaBottom * 0.5;
  const rTop = diaTop * 0.5;

  if (structure === "bts") {
    const tiers = 5;
    const angles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    const legAt = (t: number, ang: number): Vec3 => {
      const r = rBot + t * (rTop - rBot);
      return { x: Math.cos(ang) * r, y: t * height, z: Math.sin(ang) * r };
    };

    ctx.strokeStyle = "#94A3B8";
    ctx.lineWidth = 1.6;
    for (const ang of angles) {
      drawLine3D(ctx, legAt(0, ang), legAt(1, ang), yawRad, pitchRad, cx, cy, scale);
    }

    ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
    ctx.lineWidth = 1.0;
    for (let k = 0; k < tiers; k++) {
      const t0 = k / tiers;
      const t1 = (k + 1) / tiers;
      for (let s = 0; s < 4; s++) {
        const a0 = angles[s];
        const a1 = angles[(s + 1) % 4];
        drawLine3D(ctx, legAt(t1, a0), legAt(t1, a1), yawRad, pitchRad, cx, cy, scale);
        drawLine3D(ctx, legAt(t0, a0), legAt(t1, a1), yawRad, pitchRad, cx, cy, scale);
        drawLine3D(ctx, legAt(t0, a1), legAt(t1, a0), yawRad, pitchRad, cx, cy, scale);
      }
    }

    // Antenna mast on top
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 1.8;
    drawLine3D(
      ctx,
      { x: 0, y: height, z: 0 },
      { x: 0, y: height + Math.max(4, height * 0.12), z: 0 },
      yawRad,
      pitchRad,
      cx,
      cy,
      scale,
    );
  } else if (structure === "silo") {
    ctx.strokeStyle = "#94A3B8";
    ctx.lineWidth = 1.4;
    for (let hFrac of [0, 0.33, 0.66, 1]) {
      const r = rBot + hFrac * (rTop - rBot);
      drawCircle3D(ctx, r, hFrac * height, 28, yawRad, pitchRad, cx, cy, scale);
    }
    for (let s = 0; s < 8; s++) {
      const ang = (s / 8) * Math.PI * 2;
      drawLine3D(
        ctx,
        { x: Math.cos(ang) * rBot, y: 0, z: Math.sin(ang) * rBot },
        { x: Math.cos(ang) * rTop, y: height, z: Math.sin(ang) * rTop },
        yawRad,
        pitchRad,
        cx,
        cy,
        scale,
      );
      drawLine3D(
        ctx,
        { x: Math.cos(ang) * rTop, y: height, z: Math.sin(ang) * rTop },
        { x: 0, y: height + rTop * 0.55, z: 0 },
        yawRad,
        pitchRad,
        cx,
        cy,
        scale,
      );
    }
  } else {
    // Monument / Obelisk
    const angles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 1.5;
    const apex = { x: 0, y: height, z: 0 };
    for (let i = 0; i < 4; i++) {
      const a0 = angles[i];
      const a1 = angles[(i + 1) % 4];
      const b0 = { x: Math.cos(a0) * rBot, y: 0, z: Math.sin(a0) * rBot };
      const b1 = { x: Math.cos(a1) * rBot, y: 0, z: Math.sin(a1) * rBot };
      const m0 = { x: Math.cos(a0) * rTop * 0.55, y: height * 0.85, z: Math.sin(a0) * rTop * 0.55 };
      const m1 = { x: Math.cos(a1) * rTop * 0.55, y: height * 0.85, z: Math.sin(a1) * rTop * 0.55 };
      drawLine3D(ctx, b0, b1, yawRad, pitchRad, cx, cy, scale);
      drawLine3D(ctx, b0, m0, yawRad, pitchRad, cx, cy, scale);
      drawLine3D(ctx, m0, m1, yawRad, pitchRad, cx, cy, scale);
      drawLine3D(ctx, m0, apex, yawRad, pitchRad, cx, cy, scale);
    }
  }
}

export function renderOrbitSceneToCanvas(
  canvas: HTMLCanvasElement,
  params: GridParams,
  opts: {
    yawDeg: number;
    pitchDeg: number;
    zoom: number;
    panX: number;
    panY: number;
    leftOffsetPx?: number;
    interactive?: boolean;
  },
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 320;
  const h = canvas.clientHeight || 200;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = "#080E14";
  ctx.fillRect(0, 0, w, h);

  const eff = getEffectiveOrbitParams(params);
  const structHeight = params.orbit_structure_height ?? Math.max(20, eff.altTop - 5);
  const pattern = params.orbit_pattern ?? "helix";
  const isHelix = pattern === "helix";
  const isDescending = (params.helix_direction ?? "ascending") === "descending";
  const turnSign = (params.orbit_turn_direction ?? "clockwise") === "counterClockwise" ? 1 : -1;
  const structure = params.orbit_target_structure ?? "bts";
  const drone = resolveDroneSpec(params.drone, params.camera_mode);

  const yawRad = (opts.yawDeg * Math.PI) / 180;
  const pitchRad = (opts.pitchDeg * Math.PI) / 180;
  const leftPad = opts.leftOffsetPx && w > leftPadThreshold(w) ? opts.leftOffsetPx : 0;
  const availW = Math.max(240, w - leftPad);
  const maxDim = Math.max(eff.maxRadius * 2.3, eff.altTop + 15, structHeight + 10);
  const baseScale = (Math.min(availW, h) * 0.72) / maxDim;
  const scale = baseScale * opts.zoom;

  const midY = eff.altTop * 0.42;
  const cx = leftPad + availW * 0.5 + opts.panX;
  const cy = h * 0.56 + midY * scale * 0.35 + opts.panY;

  // Ground grid
  const gridExtent = Math.ceil(eff.maxRadius * 1.45 / 10) * 10;
  ctx.strokeStyle = "rgba(51, 65, 85, 0.35)";
  ctx.lineWidth = 1;
  for (let g = -gridExtent; g <= gridExtent; g += 10) {
    drawLine3D(ctx, { x: g, y: 0, z: -gridExtent }, { x: g, y: 0, z: gridExtent }, yawRad, pitchRad, cx, cy, scale);
    drawLine3D(ctx, { x: -gridExtent, y: 0, z: g }, { x: gridExtent, y: 0, z: g }, yawRad, pitchRad, cx, cy, scale);
  }

  // Structure base circle & Flight ground shadow circle
  ctx.strokeStyle = "rgba(245, 158, 11, 0.6)";
  ctx.setLineDash([4, 4]);
  drawCircle3D(ctx, eff.diaBottom * 0.5, 0, 32, yawRad, pitchRad, cx, cy, scale);
  ctx.strokeStyle = "rgba(0, 180, 216, 0.35)";
  drawCircle3D(ctx, eff.maxRadius, 0, 48, yawRad, pitchRad, cx, cy, scale);
  ctx.setLineDash([]);

  // Structure wireframe
  drawStructureWireframe(
    ctx,
    structure,
    eff.diaBottom,
    eff.diaTop,
    structHeight,
    yawRad,
    pitchRad,
    cx,
    cy,
    scale,
  );

  // Orbit Trajectory + Waypoint dots
  const steps = 120;
  const revs = Math.max(1, params.orbit_helix_revolutions ?? 3);
  const tiers = Math.max(2, params.orbit_tiers ?? 3);
  const ptsPerRing = Math.max(8, params.orbit_points_per_ring ?? 18);

  if (isHelix) {
    ctx.strokeStyle = "#10B981";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const altProg = isDescending ? 1 - f : f;
      const y = isDescending
        ? eff.altTop - f * (eff.altTop - eff.altBottom)
        : eff.altBottom + f * (eff.altTop - eff.altBottom);
      const r = eff.radiusBottom + altProg * (eff.radiusTop - eff.radiusBottom);
      const ang = turnSign * f * revs * Math.PI * 2;
      const pr = project3D(
        { x: Math.cos(ang) * r, y, z: Math.sin(ang) * r },
        yawRad,
        pitchRad,
        cx,
        cy,
        scale,
      );
      if (i === 0) ctx.moveTo(pr.sx, pr.sy);
      else ctx.lineTo(pr.sx, pr.sy);
    }
    ctx.stroke();

    // Sample WP markers
    const totalWps = revs * ptsPerRing;
    for (let i = 0; i <= totalWps; i += Math.max(1, Math.floor(totalWps / 36))) {
      const f = i / totalWps;
      const altProg = isDescending ? 1 - f : f;
      const y = isDescending
        ? eff.altTop - f * (eff.altTop - eff.altBottom)
        : eff.altBottom + f * (eff.altTop - eff.altBottom);
      const r = eff.radiusBottom + altProg * (eff.radiusTop - eff.radiusBottom);
      const ang = turnSign * f * revs * Math.PI * 2;
      const pr = project3D(
        { x: Math.cos(ang) * r, y, z: Math.sin(ang) * r },
        yawRad,
        pitchRad,
        cx,
        cy,
        scale,
      );
      ctx.fillStyle = i === 0 ? "#10B981" : "#00B4D8";
      ctx.beginPath();
      ctx.arc(pr.sx, pr.sy, i === 0 ? 4.5 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    for (let t = 0; t < tiers; t++) {
      const frac = tiers > 1 ? (isDescending ? 1 - t / (tiers - 1) : t / (tiers - 1)) : 0;
      const y = isDescending
        ? eff.altTop - (t / (tiers - 1)) * (eff.altTop - eff.altBottom)
        : eff.altBottom + (t / (tiers - 1)) * (eff.altTop - eff.altBottom);
      const r = eff.radiusBottom + frac * (eff.radiusTop - eff.radiusBottom);
      ctx.strokeStyle = "#10B981";
      ctx.lineWidth = 1.8;
      drawCircle3D(ctx, r, y, 48, yawRad, pitchRad, cx, cy, scale);

      for (let k = 0; k < ptsPerRing; k += Math.max(1, Math.floor(ptsPerRing / 12))) {
        const ang = turnSign * (k / ptsPerRing) * Math.PI * 2;
        const pr = project3D(
          { x: Math.cos(ang) * r, y, z: Math.sin(ang) * r },
          yawRad,
          pitchRad,
          cx,
          cy,
          scale,
        );
        ctx.fillStyle = t === 0 && k === 0 ? "#10B981" : "#38BDF8";
        ctx.beginPath();
        ctx.arc(pr.sx, pr.sy, t === 0 && k === 0 ? 4.5 : 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // FOV Camera Frustum on representative drone position (top-most sample facing tower center)
  const camAng = Math.PI * 0.2;
  const camPos: Vec3 = {
    x: Math.cos(camAng) * eff.radiusTop,
    y: eff.altTop,
    z: Math.sin(camAng) * eff.radiusTop,
  };
  const targetY = Math.max(0, eff.altTop + eff.avgStandoff * Math.tan(((params.orbit_gimbal_pitch ?? -35) * Math.PI) / 180));
  const frustumHalfW = eff.avgStandoff * 0.4 * (drone.sensorWidthMm / Math.max(1, drone.focalLengthMm));
  const frustumHalfH = eff.avgStandoff * 0.4 * (drone.sensorHeightMm / Math.max(1, drone.focalLengthMm));
  const dirX = -Math.cos(camAng);
  const dirZ = -Math.sin(camAng);
  const orthoX = -dirZ;
  const orthoZ = dirX;
  const aimCenter: Vec3 = {
    x: camPos.x + dirX * Math.min(eff.radiusTop, eff.avgStandoff),
    y: targetY,
    z: camPos.z + dirZ * Math.min(eff.radiusTop, eff.avgStandoff),
  };

  const corners: Vec3[] = [
    { x: aimCenter.x + orthoX * frustumHalfW, y: aimCenter.y + frustumHalfH, z: aimCenter.z + orthoZ * frustumHalfW },
    { x: aimCenter.x - orthoX * frustumHalfW, y: aimCenter.y + frustumHalfH, z: aimCenter.z - orthoZ * frustumHalfW },
    { x: aimCenter.x - orthoX * frustumHalfW, y: aimCenter.y - frustumHalfH, z: aimCenter.z - orthoZ * frustumHalfW },
    { x: aimCenter.x + orthoX * frustumHalfW, y: aimCenter.y - frustumHalfH, z: aimCenter.z + orthoZ * frustumHalfW },
  ];

  ctx.strokeStyle = "rgba(0, 180, 216, 0.72)";
  ctx.lineWidth = 1.2;
  for (const c of corners) {
    drawLine3D(ctx, camPos, c, yawRad, pitchRad, cx, cy, scale);
  }
  for (let i = 0; i < 4; i++) {
    drawLine3D(ctx, corners[i], corners[(i + 1) % 4], yawRad, pitchRad, cx, cy, scale);
  }
  const camScreen = project3D(camPos, yawRad, pitchRad, cx, cy, scale);
  ctx.fillStyle = "#F59E0B";
  ctx.beginPath();
  ctx.arc(camScreen.sx, camScreen.sy, 5, 0, Math.PI * 2);
  ctx.fill();
}

export function Orbit3DMiniPreview({
  params,
  className = "w-full h-[180px] rounded-lg border border-[var(--border-strong)]",
}: {
  params: GridParams;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [yaw, setYaw] = useState(38);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderOrbitSceneToCanvas(canvas, params, {
      yawDeg: yaw,
      pitchDeg: 24,
      zoom: 1,
      panX: 0,
      panY: 0,
    });
  }, [params, yaw]);

  return (
    <div className="relative">
      <canvas ref={canvasRef} className={className} />
      <button
        type="button"
        onClick={() => setYaw((y) => (y + 45) % 360)}
        className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-[var(--panel-solid)] border border-[var(--border-strong)] text-[10px] font-semibold text-[var(--text-muted)] hover:text-[var(--text)] flex items-center gap-1"
      >
        <RotateCw size={10} /> Putar 45°
      </button>
    </div>
  );
}

function leftPadThreshold(_w: number): number {
  return 768;
}

export function Orbit3DInspectionView({
  params,
  interactionMode,
  onInteractionModeChange,
  resetToken,
  hideBottomBar = false,
  onSwitchTo2D,
}: {
  params: GridParams;
  sidebarOpen?: boolean;
  interactionMode?: "rotate" | "pan";
  onInteractionModeChange?: (mode: "rotate" | "pan") => void;
  resetToken?: number;
  hideBottomBar?: boolean;
  onSwitchTo2D?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [yawDeg, setYawDeg] = useState(38);
  const [pitchDeg, setPitchDeg] = useState(25);
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [localDragMode, setLocalDragMode] = useState<"rotate" | "pan">("rotate");
  const dragMode = interactionMode ?? localDragMode;
  const setDragMode = onInteractionModeChange ?? setLocalDragMode;
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });

  const eff = getEffectiveOrbitParams(params);
  const safeClearance = eff.minStandoff >= 3;

  useEffect(() => {
    if (!resetToken) return;
    setYawDeg(38);
    setPitchDeg(25);
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
  }, [resetToken]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderOrbitSceneToCanvas(canvas, params, {
      yawDeg,
      pitchDeg,
      zoom,
      panX: pan.x,
      panY: pan.y,
      leftOffsetPx: 0,
      interactive: true,
    });
  }, [params, yawDeg, pitchDeg, zoom, pan]);

  return (
    <div className="relative w-full h-full bg-[#080E14] select-none overflow-hidden">
      <canvas
        ref={canvasRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          dragRef.current = { active: true, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.x;
          const dy = e.clientY - dragRef.current.y;
          dragRef.current = { active: true, x: e.clientX, y: e.clientY };
          if (dragMode === "rotate") {
            setYawDeg((y) => y + dx * 0.45);
            setPitchDeg((p) => Math.max(-10, Math.min(82, p + dy * 0.35)));
          } else {
            setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
          }
        }}
        onPointerUp={() => {
          dragRef.current.active = false;
        }}
        onWheel={(e) => {
          e.preventDefault();
          setZoom((z) => Math.max(0.45, Math.min(2.8, z * (e.deltaY < 0 ? 1.1 : 0.91))));
        }}
      />

      {/* Clearance Advisory Badge (Top-Left below MetricsBar / cleanly top-right) */}
      <div
        className={`pointer-events-none absolute top-9 right-14 px-2.5 py-1 rounded-[6px] text-[10px] font-bold flex items-center gap-1.5 ${
          safeClearance
            ? "bg-[#06281E]/90 text-[#10B981]"
            : "bg-[#2E0F14]/90 text-[#EF4444]"
        }`}
      >
        {safeClearance ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
        <span className="font-mono-num">
          {safeClearance
            ? `JARAK AMAN: ${eff.minStandoff.toFixed(1)}m`
            : `PERINGATAN: Clearance ${eff.minStandoff.toFixed(1)}m (< 3m)`}
        </span>
      </div>

      {!hideBottomBar ? (
        <div className="absolute bottom-4 left-3 flex flex-wrap items-center gap-1.5 p-1.5 rounded-[6px] bg-[#1E293B] z-[630]">
          <button
            type="button"
            onClick={() => setDragMode("rotate")}
            className={`tw-btn py-1 px-2 text-[11px] ${dragMode === "rotate" ? "tw-btn-primary" : ""}`}
          >
            <RotateCw size={12} /> Putar
          </button>
          <button
            type="button"
            onClick={() => setDragMode("pan")}
            className={`tw-btn py-1 px-2 text-[11px] ${dragMode === "pan" ? "tw-btn-primary" : ""}`}
          >
            <Move size={12} /> Geser
          </button>
          <button
            type="button"
            onClick={() => {
              setYawDeg(38);
              setPitchDeg(25);
              setZoom(1.0);
              setPan({ x: 0, y: 0 });
            }}
            className="tw-btn py-1 px-2 text-[11px]"
            title="Pusatkan tampilan 3D"
          >
            <Crosshair size={12} /> Pusatkan
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.8, z * 1.15))}
            className="tw-btn py-1 px-1.5"
            aria-label="Perbesar 3D"
          >
            <ZoomIn size={12} />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, z / 1.15))}
            className="tw-btn py-1 px-1.5"
            aria-label="Perkecil 3D"
          >
            <ZoomOut size={12} />
          </button>
          {onSwitchTo2D ? (
            <button
              type="button"
              onClick={onSwitchTo2D}
              className="tw-btn tw-btn-emerald py-1 px-2.5 text-[11px]"
            >
              Kembali ke Peta 2D
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

import { Mountain, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { haversineDistanceM } from "../../engine/geo";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

interface ProfilePoint {
  index: number;
  distM: number;
  groundAsl: number;
  flightAsl: number;
  agl: number;
}

export function ElevationProfileModal() {
  const { state, closeModal } = useApp();
  const open = state.modal === "elevationProfile";
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const profile = useMemo(() => {
    if (state.waypoints.length < 2) return null;
    const h0 = state.takeoffElevation ?? 0;
    const pts: ProfilePoint[] = [];
    let cumDist = 0;
    for (let i = 0; i < state.waypoints.length; i++) {
      const wp = state.waypoints[i];
      if (i > 0) {
        cumDist += haversineDistanceM(state.waypoints[i - 1], wp);
      }
      const relAlt = wp.alt ?? state.params.alt;
      const ground = wp.elevation ?? h0;
      const flightAsl = h0 + relAlt;
      pts.push({
        index: i,
        distM: cumDist,
        groundAsl: ground,
        flightAsl,
        agl: flightAsl - ground,
      });
    }

    const minGround = Math.min(...pts.map((p) => p.groundAsl));
    const maxGround = Math.max(...pts.map((p) => p.groundAsl));
    const minY = Math.floor(Math.min(minGround, ...pts.map((p) => p.flightAsl)) - 15);
    const maxY = Math.ceil(Math.max(maxGround, ...pts.map((p) => p.flightAsl)) + 25);
    return {
      pts,
      totalDistM: Math.max(1, cumDist),
      minGround,
      maxGround,
      minAgl: Math.min(...pts.map((p) => p.agl)),
      maxAgl: Math.max(...pts.map((p) => p.agl)),
      minY,
      maxY: Math.max(minY + 10, maxY),
      h0,
    };
  }, [state.waypoints, state.takeoffElevation, state.params.alt]);

  const W = 720;
  const H = 260;
  const padL = 52;
  const padR = 18;
  const padT = 18;
  const padB = 34;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const activePt =
    profile && hoverIdx !== null && profile.pts[hoverIdx]
      ? profile.pts[hoverIdx]
      : profile?.pts[0] ?? null;

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Profil Elevasi 2D (Follow Terrain)"
      subtitle="Perbandingan kontur permukaan tanah (mdpl) terhadap ketinggian jalur terbang"
      size="wide"
      footer={
        <button type="button" onClick={closeModal} className="tw-btn">
          Tutup
        </button>
      }
    >
      {!profile ? (
        <div className="p-8 text-center text-xs text-[var(--text-muted)]">
          Belum ada minimal 2 waypoint untuk menghitung profil elevasi.
        </div>
      ) : (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-2.5 rounded-xl bg-[var(--panel-2)] border border-[var(--border)]">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Elevasi Takeoff H₀</div>
              <div className="font-mono-num font-bold text-sm text-[var(--accent)]">
                {profile.h0.toFixed(1)} m mdpl
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--panel-2)] border border-[var(--border)]">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Rentang Kontur Tanah</div>
              <div className="font-mono-num font-bold text-sm">
                {profile.minGround.toFixed(0)}–{profile.maxGround.toFixed(0)} m
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--panel-2)] border border-[var(--border)]">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Clearance AGL Aktual</div>
              <div className="font-mono-num font-bold text-sm text-[var(--success)]">
                {profile.minAgl.toFixed(1)}–{profile.maxAgl.toFixed(1)} m
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--panel-2)] border border-[var(--border)]">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Titik Inspeksi</div>
              <div className="font-mono-num font-bold text-sm">
                {activePt ? `WP #${activePt.index + 1} (${Math.round(activePt.distM)} m)` : "—"}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#070B12] border border-[var(--border)] overflow-x-auto">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-auto min-w-[520px] select-none"
              onMouseLeave={() => setHoverIdx(null)}
            >
              {/* Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = padT + t * innerH;
                const val = profile.maxY - t * (profile.maxY - profile.minY);
                return (
                  <g key={t}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      stroke="rgba(148,163,184,0.14)"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={padL - 8}
                      y={y + 3}
                      textAnchor="end"
                      fill="#94A3B8"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {Math.round(val)}m
                    </text>
                  </g>
                );
              })}

              {/* Ground Terrain Polygon */}
              {(() => {
                const toX = (d: number) => padL + (d / profile.totalDistM) * innerW;
                const toY = (v: number) =>
                  padT + ((profile.maxY - v) / (profile.maxY - profile.minY)) * innerH;

                const terrainPts = profile.pts.map((p) => `${toX(p.distM).toFixed(1)},${toY(p.groundAsl).toFixed(1)}`);
                const areaPath = `M ${padL},${padT + innerH} L ${terrainPts.join(" L ")} L ${(padL + innerW).toFixed(1)},${padT + innerH} Z`;
                const flightLine = profile.pts
                  .map((p) => `${toX(p.distM).toFixed(1)},${toY(p.flightAsl).toFixed(1)}`)
                  .join(" ");

                const step = Math.max(1, Math.floor(profile.pts.length / 80));
                return (
                  <>
                    <path d={areaPath} fill="rgba(245, 158, 11, 0.22)" stroke="#F59E0B" strokeWidth="1.8" />
                    <polyline
                      points={flightLine}
                      fill="none"
                      stroke="#2DD4BF"
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                    />
                    {profile.pts.map((p, idx) => {
                      if (idx % step !== 0 && idx !== profile.pts.length - 1) return null;
                      const cx = toX(p.distM);
                      const cy = toY(p.flightAsl);
                      return (
                        <circle
                          key={idx}
                          cx={cx}
                          cy={cy}
                          r={hoverIdx === idx ? 5 : 3}
                          fill={hoverIdx === idx ? "#FFFFFF" : "#2DD4BF"}
                          stroke="#061318"
                          strokeWidth="1.2"
                          className="cursor-pointer"
                          onMouseEnter={() => setHoverIdx(idx)}
                        />
                      );
                    })}
                  </>
                );
              })()}

              {/* X Axis Labels */}
              <text x={padL} y={H - 8} fill="#94A3B8" fontSize="10" fontFamily="JetBrains Mono, monospace">
                0 m
              </text>
              <text
                x={W - padR}
                y={H - 8}
                textAnchor="end"
                fill="#94A3B8"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {Math.round(profile.totalDistM)} m
              </text>
            </svg>
          </div>

          {activePt ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] font-mono-num text-[11px]">
              <span className="flex items-center gap-1.5 text-[var(--accent)] font-semibold">
                <TrendingUp size={13} /> Waypoint #{activePt.index + 1}
              </span>
              <span>Jarak: {Math.round(activePt.distM)} m</span>
              <span>Tanah: {activePt.groundAsl.toFixed(1)} m mdpl</span>
              <span>Terbang: {activePt.flightAsl.toFixed(1)} m mdpl</span>
              <span className="flex items-center gap-1 text-[var(--success)] font-semibold">
                <Mountain size={12} /> AGL: {activePt.agl.toFixed(1)} m
              </span>
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

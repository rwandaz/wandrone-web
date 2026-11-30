import { Camera, Download, FileText, MapPin, Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { calculatePhotogrammetryStats } from "../../engine/drones";
import { haversineDistanceM } from "../../engine/geo";
import { chunkWaypoints, getEffectiveSplitCuts } from "../../engine/metrics";
import { splitOrbitWaypoints } from "../../engine/orbit";
import { latLonToUtm } from "../../lib/coords";
import { formatArea, formatDistance, formatDuration } from "../../lib/format";
import {
  downloadMissionReportHtml,
  printMissionReport,
  renderMissionMapSnapshotDataUrl,
} from "../../lib/missionReportPdf";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

export function MissionReportModal() {
  const { state, closeModal, toast } = useApp();
  const open = state.modal === "missionReport";
  const [filter, setFilter] = useState<number | "all">("all");
  const [tab, setTab] = useState<"summary" | "waypoints" | "coords">("summary");
  const [snapshotUrl, setSnapshotUrl] = useState("");
  const [busy, setBusy] = useState(false);

  const effectiveCuts = getEffectiveSplitCuts({
    drawMode: state.drawMode,
    splitCount: state.splitCount,
    splitCutIndices: state.splitCutIndices,
    waypoints: state.waypoints,
    corners: state.corners,
    takeoff: state.takeoff,
    splitByTakeoff: state.splitByTakeoff,
  });
  const chunks =
    state.waypoints.length > 0
      ? state.drawMode === "orbit"
        ? splitOrbitWaypoints(state.waypoints, state.params, state.splitCutIndices)
        : chunkWaypoints(state.waypoints, state.splitCount, effectiveCuts)
      : [];

  useEffect(() => {
    if (!open || state.waypoints.length === 0) return;
    let alive = true;
    void renderMissionMapSnapshotDataUrl(state, filter).then((url) => {
      if (alive) setSnapshotUrl(url);
    });
    return () => {
      alive = false;
    };
  }, [open, state, filter]);

  const handlePrint = async () => {
    setBusy(true);
    try {
      await printMissionReport(state, filter);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadHtml = async () => {
    setBusy(true);
    try {
      await downloadMissionReportHtml(state, filter);
      toast("Laporan misi HTML berhasil diunduh.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const m = state.metrics;
  const stats = calculatePhotogrammetryStats({
    drone: state.params.drone,
    alt: state.params.alt,
    side: state.params.side,
    front: state.params.front,
    speed: state.exportParams.speed,
    cameraMode: state.params.camera_mode,
  });

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Laporan Perencanaan Misi & Ekspor PDF"
      subtitle={`Ringkasan teknis penerbangan — ${state.missionName}`}
      size="wide"
      footer={
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDownloadHtml()}
            className="tw-btn"
          >
            <Download size={14} />
            <span>Unduh Laporan HTML</span>
          </button>
          <button
            type="button"
            disabled={busy || state.waypoints.length === 0}
            onClick={() => void handlePrint()}
            className="tw-btn tw-btn-primary"
          >
            <Printer size={14} />
            <span>Cetak / Simpan PDF</span>
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Sub-Mission Filter + Tab Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--panel-2)] border border-[var(--border-strong)]">
            <button
              type="button"
              onClick={() => setTab("summary")}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                tab === "summary" ? "bg-[var(--accent-strong)] text-white" : "text-[var(--text-muted)]"
              }`}
            >
              Ringkasan &amp; Peta
            </button>
            <button
              type="button"
              onClick={() => setTab("waypoints")}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                tab === "waypoints" ? "bg-[var(--accent-strong)] text-white" : "text-[var(--text-muted)]"
              }`}
            >
              Sekuens Rute ({state.waypoints.length} WP)
            </button>
            <button
              type="button"
              onClick={() => setTab("coords")}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                tab === "coords" ? "bg-[var(--accent-strong)] text-white" : "text-[var(--text-muted)]"
              }`}
            >
              Koordinat Batas ({state.polygon.length || state.centerline.length})
            </button>
          </div>

          {chunks.length > 1 ? (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setFilter("all")}
                className={`tw-btn py-1 px-2 text-[10.5px] ${filter === "all" ? "tw-btn-primary" : ""}`}
              >
                Semua ({chunks.length})
              </button>
              {chunks.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setFilter(idx)}
                  className={`tw-btn py-1 px-2 text-[10.5px] ${filter === idx ? "tw-btn-primary" : ""}`}
                >
                  #{idx + 1}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div className="tw-card p-2.5">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">Jarak Total</div>
            <div className="font-mono-num font-bold text-sm">{m ? formatDistance(m.dist) : "—"}</div>
          </div>
          <div className="tw-card p-2.5">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">Durasi Est.</div>
            <div className="font-mono-num font-bold text-sm">{m ? formatDuration(m.time) : "—"}</div>
          </div>
          <div className="tw-card p-2.5">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">Baterai</div>
            <div className="font-mono-num font-bold text-sm">{m ? `${m.battery}x` : "—"}</div>
          </div>
          <div className="tw-card p-2.5">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">Jumlah Foto</div>
            <div className="font-mono-num font-bold text-sm">{m ? m.photos : "—"}</div>
          </div>
          <div className="tw-card p-2.5">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">Luas / GSD</div>
            <div className="font-mono-num font-bold text-sm">
              {m ? `${formatArea(m.area)} · ${(m.gsd_cm ?? stats.gsdCmPerPx).toFixed(1)}cm` : "—"}
            </div>
          </div>
        </div>

        {tab === "summary" ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="lg:col-span-2 rounded-lg overflow-hidden border border-[var(--border-strong)] bg-[#080E14]">
              {snapshotUrl ? (
                <img
                  src={snapshotUrl}
                  alt="Pratinjau Peta Laporan Misi"
                  className="w-full h-auto block"
                />
              ) : (
                <div className="p-8 text-center text-[var(--text-muted)] flex flex-col items-center gap-2">
                  <FileText size={20} />
                  <span>Merender cuplikan peta jalur terbang...</span>
                </div>
              )}
            </div>

            {/* Photogrammetry Camera FOV & Swath Diagram */}
            <div className="tw-card p-3 space-y-2.5 flex flex-col justify-between">
              <div>
                <div className="font-bold text-[var(--text)] flex items-center gap-1.5 mb-2">
                  <Camera size={13} className="text-[var(--accent)]" />
                  Diagram Geometri FOV Sensor
                </div>
                <svg viewBox="0 0 220 140" className="w-full rounded bg-[#080E14] border border-[var(--border)]">
                  <line x1="15" y1="122" x2="205" y2="122" stroke="#334155" strokeWidth="1.5" />
                  <polygon points="110,20 35,122 185,122" fill="rgba(0,180,216,0.16)" stroke="#00B4D8" strokeWidth="1.4" />
                  <rect x="98" y="12" width="24" height="8" rx="2" fill="#10B981" />
                  <line x1="110" y1="20" x2="110" y2="122" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />
                  <text x="114" y="72" fill="#94A3B8" fontSize="9" fontFamily="JetBrains Mono">
                    H={state.params.alt}m
                  </text>
                  <text x="110" y="134" textAnchor="middle" fill="#00B4D8" fontSize="9" fontFamily="JetBrains Mono">
                    Swath {stats.footprintWidthM.toFixed(1)}m × {stats.footprintHeightM.toFixed(1)}m
                  </text>
                </svg>
              </div>
              <div className="space-y-1 font-mono-num text-[11px] text-[var(--text-muted)]">
                <div className="flex justify-between">
                  <span>Jarak Antar Jalur:</span>
                  <strong className="text-[var(--text)]">{stats.sideSpacingM.toFixed(1)} m</strong>
                </div>
                <div className="flex justify-between">
                  <span>Jarak Antar Foto:</span>
                  <strong className="text-[var(--text)]">{stats.frontSpacingM.toFixed(1)} m</strong>
                </div>
                <div className="flex justify-between">
                  <span>Kecepatan Efektif:</span>
                  <strong className="text-[var(--success)]">{state.exportParams.speed} m/s</strong>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {tab === "waypoints" ? (
          <div className="max-h-[300px] overflow-y-auto scroller border border-[var(--border-strong)] rounded-lg">
            <table className="w-full text-left border-collapse text-[11px] font-mono-num">
              <thead className="bg-[var(--panel-2)] text-[var(--text-muted)] sticky top-0">
                <tr>
                  <th className="p-2 border-b border-[var(--border-strong)]">#</th>
                  <th className="p-2 border-b border-[var(--border-strong)]">Koordinat (Lat, Lng)</th>
                  <th className="p-2 border-b border-[var(--border-strong)]">Alt (m)</th>
                  <th className="p-2 border-b border-[var(--border-strong)]">Segmen</th>
                  <th className="p-2 border-b border-[var(--border-strong)]">Tipe</th>
                </tr>
              </thead>
              <tbody>
                {state.waypoints.slice(0, 200).map((wp, idx) => {
                  const seg =
                    idx > 0 ? haversineDistanceM(state.waypoints[idx - 1], wp) : 0;
                  return (
                    <tr key={idx} className="border-b border-[var(--border)]">
                      <td className="p-2 text-[var(--accent)] font-bold">{idx + 1}</td>
                      <td className="p-2">
                        {wp.lat.toFixed(6)}, {wp.lng.toFixed(6)}
                      </td>
                      <td className="p-2">{(wp.alt ?? state.params.alt).toFixed(1)}</td>
                      <td className="p-2">{idx > 0 ? formatDistance(seg) : "—"}</td>
                      <td className="p-2">{wp.isPhoto ? "Foto" : "Nav"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {tab === "coords" ? (
          <div className="max-h-[300px] overflow-y-auto scroller border border-[var(--border-strong)] rounded-lg">
            <table className="w-full text-left border-collapse text-[11px] font-mono-num">
              <thead className="bg-[var(--panel-2)] text-[var(--text-muted)] sticky top-0">
                <tr>
                  <th className="p-2 border-b border-[var(--border-strong)]">Titik</th>
                  <th className="p-2 border-b border-[var(--border-strong)]">Latitude</th>
                  <th className="p-2 border-b border-[var(--border-strong)]">Longitude</th>
                  <th className="p-2 border-b border-[var(--border-strong)]">UTM</th>
                </tr>
              </thead>
              <tbody>
                {(state.drawMode === "corridor" ? state.centerline : state.polygon).map((p, i) => {
                  const utm = latLonToUtm(p.lat, p.lng);
                  return (
                    <tr key={i} className="border-b border-[var(--border)]">
                      <td className="p-2 flex items-center gap-1">
                        <MapPin size={11} className="text-[var(--accent)]" /> T{i + 1}
                      </td>
                      <td className="p-2">{p.lat.toFixed(6)}</td>
                      <td className="p-2">{p.lng.toFixed(6)}</td>
                      <td className="p-2 text-[var(--accent)]">{utm.formatted}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

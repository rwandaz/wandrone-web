import { AlertTriangle, CheckCircle2, Download, FolderUp, Map, RefreshCw, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { engineClient } from "../../engine/engineClient";
import { formatDistance, formatDuration } from "../../lib/format";
import {
  auditExtractedPhotos,
  parseSdCardPhotoFiles,
  rebuildAuditPatch,
} from "../../lib/sdCardAudit";
import { safeFileStem, saveBinaryFileBrowser } from "../../platform/files";
import { useApp } from "../../store/AppContext";
import type { AuditShotPoint, Pt, SdCardAuditReport } from "../../types";
import { Modal } from "../ui";

function AuditCoverageCanvas({ report }: { report: SdCardAuditReport }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 560;
    const h = canvas.clientHeight || 280;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#080E14";
    ctx.fillRect(0, 0, w, h);

    const pts: Pt[] = [];
    for (const s of report.shotPoints) {
      pts.push(s.actualOrPlannedLatLng);
      for (const c of s.footprintCorners) pts.push(c);
    }
    for (const rp of report.repairPolygon) pts.push(rp);
    for (const wp of report.patchWaypoints) pts.push({ lat: wp.lat, lng: wp.lng });

    if (pts.length === 0) return;

    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const p of pts) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }

    const latSpan = Math.max(1e-5, maxLat - minLat);
    const lngSpan = Math.max(1e-5, maxLng - minLng);
    const pad = 28;
    const cosLat = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
    const scale = Math.min((w - pad * 2) / (lngSpan * cosLat), (h - pad * 2) / latSpan);
    const midLng = (minLng + maxLng) * 0.5;
    const midLat = (minLat + maxLat) * 0.5;

    const toPx = (p: Pt): [number, number] => [
      w * 0.5 + (p.lng - midLng) * cosLat * scale,
      h * 0.5 - (p.lat - midLat) * scale,
    ];

    // Draw individual footprint polygons
    for (const s of report.shotPoints) {
      if (s.footprintCorners.length < 3) continue;
      ctx.beginPath();
      s.footprintCorners.forEach((c, idx) => {
        const [x, y] = toPx(c);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();

      if (s.status === "healthy") {
        ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
        ctx.strokeStyle = "rgba(16, 185, 129, 0.48)";
      } else if (s.status === "blurOrThin") {
        ctx.fillStyle = "rgba(245, 158, 11, 0.22)";
        ctx.strokeStyle = "rgba(245, 158, 11, 0.85)";
      } else {
        ctx.fillStyle = "rgba(239, 68, 68, 0.25)";
        ctx.strokeStyle = "#EF4444";
      }
      ctx.lineWidth = 1.2;
      ctx.fill();
      ctx.stroke();
    }

    // Repair polygon highlight
    if (report.repairPolygon.length >= 3) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      report.repairPolygon.forEach((p, idx) => {
        const [x, y] = toPx(p);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.strokeStyle = "#EF4444";
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    }

    // Auto-patch zigzag grid route
    if (report.patchWaypoints.length >= 2) {
      ctx.beginPath();
      report.patchWaypoints.forEach((wp, idx) => {
        const [x, y] = toPx(wp);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "#00B4D8";
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }
  }, [report]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-[260px] rounded-lg border border-[var(--border-strong)] block"
    />
  );
}

export function SdCardAuditModal() {
  const { state, patch, closeModal, toast } = useApp();
  const open = state.modal === "sdCardAudit";
  const [report, setReport] = useState<SdCardAuditReport | null>(state.sdCardAuditReport);
  const [busy, setBusy] = useState(false);
  const [includeBlur, setIncludeBlur] = useState(false);

  const handleScanFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    const t0 = performance.now();
    try {
      const files = Array.from(fileList);
      const { photos, totalScanned } = await parseSdCardPhotoFiles(files, {
        ...state.params,
        speed: state.exportParams.speed,
      });
      if (photos.length === 0) {
        toast("Tidak ditemukan metadata GPS valid pada foto SD card yang dipilih.", "warning");
        setBusy(false);
        return;
      }
      const res = auditExtractedPhotos({
        rawPhotos: photos,
        totalFilesScanned: totalScanned,
        sourceLabel: `${files.length} foto (${files[0].name} ...)`,
        scanDurationMs: Math.round(performance.now() - t0),
        params: state.params,
      });
      setReport(res);
      patch({ sdCardAuditReport: res });
      toast(`Audit selesai: ${res.coverageScorePct.toFixed(1)}% coverage score.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleIncludeBlur = (next: boolean) => {
    setIncludeBlur(next);
    if (!report) return;
    const rebuilt = rebuildAuditPatch(
      report.shotPoints as AuditShotPoint[],
      {
        sourceLabel: report.sourceLabel,
        totalFilesScanned: report.totalFilesScanned,
        matchedMissionPhotos: report.matchedMissionPhotos,
        ignoredOutsidePhotos: report.ignoredOutsidePhotos,
        scanDurationMs: report.scanDurationMs,
        params: state.params,
      },
      next,
    );
    setReport(rebuilt);
    patch({ sdCardAuditReport: rebuilt });
  };

  const handleDownloadAutoPatchKmz = async () => {
    if (!report || report.patchWaypoints.length < 2) return;
    setBusy(true);
    try {
      const patchName = `${safeFileStem(state.missionName)}_AUTOPATCH`;
      const bytes = await engineClient.buildKmz(report.patchWaypoints, {
        ...state.exportParams,
        default_alt: state.params.alt,
        drone_key: state.params.drone,
        mission_name: patchName,
        trigger_mode: "frontlap",
      });
      await saveBinaryFileBrowser(
        `${patchName}.kmz`,
        bytes,
        "application/vnd.google-earth.kmz",
        ".kmz",
      );
      toast(`KMZ tambalan "${patchName}.kmz" (${report.patchWaypoints.length} WP) berhasil diunduh.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const isPass = (report?.coverageScorePct ?? 100) >= 95 && (report?.missedGapCount ?? 0) === 0;

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Audit Cakupan Foto SD Card & Auto-Patch KMZ"
      subtitle="Scan EXIF/XMP hasil pemotretan pasca-terbang secara lokal & hasilkan rute tambalan untuk celah bolong"
      size="wide"
      footer={
        <>
          <label className="tw-btn tw-btn-primary cursor-pointer">
            <FolderUp size={14} />
            <span>{busy ? "Menganalisis..." : "Pilih Foto dari SD Card"}</span>
            <input
              type="file"
              multiple
              accept=".jpg,.jpeg,.JPG,.JPEG,.dng,.DNG"
              className="hidden"
              onChange={(e) => void handleScanFiles(e.target.files)}
            />
          </label>
          {report && report.patchWaypoints.length >= 2 ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDownloadAutoPatchKmz()}
              className="tw-btn tw-btn-emerald font-bold"
            >
              <Download size={14} /> Unduh Auto-Patch KMZ ({report.patchWaypoints.length} WP)
            </button>
          ) : null}
          <button type="button" onClick={closeModal} className="tw-btn">
            Tutup
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        {!report ? (
          <div className="p-8 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--panel-2)] text-center space-y-2.5">
            <Map size={28} className="mx-auto text-[var(--accent)]" />
            <div className="font-display font-bold text-base text-[var(--text)]">
              Belum Ada Data Scan SD Card
            </div>
            <p className="m-0 text-[var(--text-muted)] max-w-lg mx-auto leading-relaxed">
              Pilih seluruh foto JPEG dari folder <code>DCIM/DJI_xxx</code> di SD Card drone Anda.
              Auditor menghitung tapak foto nyata di tanah, mendeteksi motion blur / celah overlap,
              dan menyusun rute terbang tambalan (Auto-Patch KMZ) hanya di area bermasalah.
            </p>
          </div>
        ) : (
          <>
            {/* Status Pass/Fail Banner */}
            <div
              className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                isPass
                  ? "bg-[var(--success-soft)] border-[var(--success-border)] text-[var(--success)]"
                  : "bg-[#2C1B05] border-[var(--warning-border)] text-[#FDE68A]"
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                {isPass ? <ShieldCheck size={16} /> : <AlertTriangle size={16} />}
                <span>
                  {isPass
                    ? "CAKUPAN SURVEI OPTIMAL — Siap diproses Orthophoto"
                    : "PERLU TAMBALAN — Ditemukan celah overlap / motion blur"}
                </span>
              </div>
              <div className="font-mono-num font-bold text-sm">
                Skor Coverage: {report.coverageScorePct.toFixed(1)}% · {report.scanDurationMs}ms
              </div>
            </div>

            {/* 4 Key Audit Counters */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="tw-card p-2.5">
                <div className="text-[10px] text-[var(--text-muted)] uppercase">Foto Terverifikasi</div>
                <div className="font-mono-num text-base font-bold text-[var(--success)]">
                  {report.healthyCount} / {report.shotPoints.length}
                </div>
              </div>
              <div className="tw-card p-2.5">
                <div className="text-[10px] text-[var(--text-muted)] uppercase">Blur / Overlap Tipis</div>
                <div className="font-mono-num text-base font-bold text-[var(--warning)]">
                  {report.blurOrThinCount}
                </div>
              </div>
              <div className="tw-card p-2.5">
                <div className="text-[10px] text-[var(--text-muted)] uppercase">Celah (Missed Gap)</div>
                <div className="font-mono-num text-base font-bold text-[var(--danger)]">
                  {report.missedGapCount}
                </div>
              </div>
              <div className="tw-card p-2.5">
                <div className="text-[10px] text-[var(--text-muted)] uppercase">Estimasi Tambal</div>
                <div className="font-mono-num text-base font-bold text-[var(--accent)]">
                  {report.patchWaypoints.length > 0
                    ? `${formatDistance(report.patchDistanceM)} · ${formatDuration(report.patchDurationSec)}`
                    : "Tidak Perlu"}
                </div>
              </div>
            </div>

            {/* Footprint Visualizer + Legend */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[var(--success)] inline-block" /> Aman
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[var(--warning)] inline-block" /> Blur/Tipis
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[var(--danger)] inline-block" /> Gap Area
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-3 h-0.5 bg-[var(--accent)] inline-block" /> Auto-Patch Grid
                  </span>
                </div>

                {report.blurOrThinCount > 0 ? (
                  <label className="flex items-center gap-1.5 cursor-pointer text-[var(--text)]">
                    <input
                      type="checkbox"
                      checked={includeBlur}
                      onChange={(e) => handleToggleIncludeBlur(e.target.checked)}
                    />
                    <RefreshCw size={11} /> Sertakan Area Blur ke Rute Tambal
                  </label>
                ) : null}
              </div>

              <AuditCoverageCanvas report={report} />

              {report.patchWaypoints.length >= 2 ? (
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--panel-solid)] border border-[var(--accent-border)] text-[11px]">
                  <span className="text-[var(--text-muted)]">
                    Rute tambalan memuat <strong className="text-[var(--text)]">{report.patchWaypoints.length} WP</strong> ({report.patchPhotoCount} foto tambahan).
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono-num text-[var(--success)]">
                    <CheckCircle2 size={12} /> Siap Export KMZ
                  </span>
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

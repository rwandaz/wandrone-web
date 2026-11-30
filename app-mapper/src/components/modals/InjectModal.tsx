import { AlertTriangle, Cable, CheckCircle2, Download, FolderSync, RefreshCw, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { COVER_HEIGHT, COVER_WIDTH, drawCoverThumbnail } from "../../lib/coverThumbnail";
import { buildMissionKmzFiles, exportKmzToBrowser, type BuiltKmzFile } from "../../lib/kmzExport";
import { projectPatch } from "../../lib/project";
import { companionClient } from "../../platform/companion";
import { engineClient } from "../../engine/engineClient";
import { useApp } from "../../store/AppContext";
import type { MtpListResult, PreflightCheckResult, ProjectSnapshot, RecoveryInfo } from "../../types";
import { Modal } from "../ui";

export function InjectModal() {
  const { state, patch, openModal, closeModal, refreshCompanionStatus, toast } = useApp();
  const open = state.modal === "inject";

  const coverCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [missionTitle, setMissionTitle] = useState(state.missionName);
  const [builtFiles, setBuiltFiles] = useState<BuiltKmzFile[]>([]);
  const [selectedFileIdx, setSelectedFileIdx] = useState(0);

  const [mtpDevice, setMtpDevice] = useState<MtpListResult | null>(null);
  const [folders, setFolders] = useState<MtpListResult | null>(null);
  const [targetFolder, setTargetFolder] = useState("");
  const [preflight, setPreflight] = useState<PreflightCheckResult | null>(null);
  const [recovery, setRecovery] = useState<RecoveryInfo | null>(null);
  const [busy, setBusy] = useState(false);

  const companionReady = state.companion.state === "connected";

  useEffect(() => {
    if (!open) return;
    setMissionTitle(state.missionName);
    setSelectedFileIdx(0);
    if (state.waypoints.length > 0) {
      void buildMissionKmzFiles(state)
        .then(setBuiltFiles)
        .catch(() => setBuiltFiles([]));
    } else {
      setBuiltFiles([]);
    }
  }, [open, state]);

  useEffect(() => {
    if (open && coverCanvasRef.current) {
      drawCoverThumbnail(coverCanvasRef.current, missionTitle || "Misi_Pemetaan");
    }
  }, [open, missionTitle]);

  const refreshMtp = useCallback(async () => {
    if (!companionReady) return;
    setBusy(true);
    try {
      const [dev, rec, list] = await Promise.all([
        companionClient.detectMtpDevice(),
        companionClient.checkMtpRecovery().catch(() => null),
        companionClient.listMtpFolders("Android/data/dji.go.v5/files/waypoint").catch(() => null),
      ]);
      setMtpDevice(dev);
      setRecovery(rec);
      setFolders(list);
      if (list?.folders && list.folders.length > 0 && !targetFolder) {
        setTargetFolder(list.folders[0]);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "warning");
    } finally {
      setBusy(false);
    }
  }, [companionReady, targetFolder, toast]);

  useEffect(() => {
    if (open && companionReady) {
      void refreshMtp();
    }
  }, [open, companionReady, refreshMtp]);

  const handlePreflight = async () => {
    setBusy(true);
    try {
      const res = await companionClient.preflightMtp(
        "Android/data/dji.go.v5/files/waypoint",
      );
      setPreflight(res);
      toast(
        res.isStable ? "Preflight USB MTP lolos dan stabil." : "Preflight mendeteksi masalah jalur RC.",
        res.isStable ? "success" : "warning",
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleInject = async () => {
    const file = builtFiles[selectedFileIdx];
    if (!file || !targetFolder) {
      toast("Pilih misi KMZ dan folder tujuan di DJI RC terlebih dahulu.", "warning");
      return;
    }
    setBusy(true);
    try {
      const res = await companionClient.injectMtpKmz({
        targetParentPath: "Android/data/dji.go.v5/files/waypoint",
        targetFolderName: targetFolder,
        kmzBytes: Array.from(file.bytes),
      });
      if (res.success) {
        toast(`Berhasil inject "${file.filename}" ke DJI RC (${res.localWaypointCount ?? 0} WP terverifikasi).`, "success");
      } else {
        toast(res.error || "Proses inject gagal.", "error");
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handlePullFromRc = async () => {
    if (!targetFolder) return;
    setBusy(true);
    try {
      const pulled = await companionClient.pullMtpKmz(
        "Android/data/dji.go.v5/files/waypoint",
        targetFolder,
      );
      if (!pulled.success || !pulled.buffer) {
        throw new Error(pulled.error || "Gagal menarik KMZ dari DJI RC.");
      }
      const preview = await engineClient.parseKmzPreview(new Uint8Array(pulled.buffer));
      if (preview.project_json) {
        const snap = JSON.parse(preview.project_json) as ProjectSnapshot;
        patch({
          ...projectPatch({
            id: `rc_${Date.now()}`,
            name: snap.missionName || targetFolder,
            created_at: Date.now(),
            updated_at: Date.now(),
            data: snap,
          }),
          fitRequest: (state.fitRequest ?? 0) + 1,
        });
        toast("Misi & metadata dari DJI RC berhasil ditarik ke kanvas.", "success");
        closeModal();
      } else {
        toast(`KMZ dari RC berisi ${preview.points.length} waypoint.`, "info");
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleFallbackDownload = async () => {
    if (state.waypoints.length === 0) return;
    const res = await exportKmzToBrowser({ ...state, missionName: missionTitle || state.missionName });
    if (res.count > 0) {
      toast(`Berhasil mengunduh ${res.count} berkas KMZ untuk salin manual ke DJI Fly.`, "success");
    }
  };

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Inject USB MTP ke DJI Remote Controller"
      subtitle="Transfer aman bertransaksi WAL ke folder waypoint DJI Fly (memerlukan Local Companion)"
      size="wide"
      footer={
        <>
          <button
            type="button"
            disabled={state.waypoints.length === 0}
            onClick={() => void handleFallbackDownload()}
            className="tw-btn"
          >
            <Download size={14} />
            <span>Unduh KMZ (Salin Manual)</span>
          </button>
          {companionReady ? (
            <button
              type="button"
              disabled={busy || builtFiles.length === 0 || !targetFolder}
              onClick={() => void handleInject()}
              className="tw-btn tw-btn-primary"
            >
              <Cable size={14} />
              <span>{busy ? "Memproses..." : "Inject ke DJI RC"}</span>
            </button>
          ) : null}
          <button type="button" onClick={closeModal} className="tw-btn">
            Tutup
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        {/* Left column: Cover Preview + Built KMZ File */}
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-2.5">
            <div className="font-semibold text-[var(--text-muted)]">Pratinjau Cover Misi DJI Fly</div>
            <div className="rounded-lg overflow-hidden border border-[var(--border)] bg-white">
              <canvas
                ref={coverCanvasRef}
                width={COVER_WIDTH}
                height={COVER_HEIGHT}
                className="w-full h-auto block"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                Label Cover / Nama Misi
              </label>
              <input
                type="text"
                value={missionTitle}
                onChange={(e) => setMissionTitle(e.target.value)}
                className="tw-input py-1.5"
              />
            </div>
          </div>

          {builtFiles.length > 0 ? (
            <div className="p-3 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-1.5">
              <div className="font-semibold text-[var(--text-muted)]">
                Berkas KMZ Siap Kirim ({builtFiles.length})
              </div>
              {builtFiles.map((f, idx) => (
                <label
                  key={f.filename}
                  className={`flex items-center justify-between gap-2 p-2 rounded-lg border cursor-pointer ${
                    selectedFileIdx === idx
                      ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                      : "bg-[var(--panel-solid)] border-[var(--border)]"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="radio"
                      name="inject-kmz"
                      checked={selectedFileIdx === idx}
                      onChange={() => setSelectedFileIdx(idx)}
                    />
                    <span className="truncate font-medium">{f.filename}</span>
                  </div>
                  <span className="font-mono-num text-[10px] text-[var(--text-muted)] shrink-0">
                    {(f.bytes.byteLength / 1024).toFixed(1)} KB
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-[var(--warning-soft)] border border-[var(--warning-border)] text-[var(--warning)]">
              Belum ada waypoint aktif di kanvas. Gambar area terlebih dahulu atau unduh template.
            </div>
          )}
        </div>

        {/* Right column: Local Companion MTP Bridge */}
        <div className="space-y-3">
          {!companionReady ? (
            <div className="p-4 rounded-xl bg-[var(--panel-2)] border border-[var(--border-strong)] space-y-3">
              <div className="flex items-start gap-2.5">
                <Cable size={18} className="text-[var(--warning)] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-display font-bold text-sm">
                    Local Companion Bridge Tidak Aktif
                  </div>
                  <p className="m-0 text-[var(--text-muted)] leading-relaxed">
                    Browser web tidak dapat mengakses antarmuka USB MTP Android/DJI RC secara
                    langsung karena sandbox keamanan browser. Nyalakan service{" "}
                    <strong>TW Local Companion</strong> di komputer Anda (port 47821), atau klik
                    &ldquo;Unduh KMZ (Salin Manual)&rdquo;.
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void refreshCompanionStatus(true)}
                  className="tw-btn tw-btn-primary"
                >
                  <RefreshCw size={13} /> Hubungkan Companion
                </button>
                <button
                  type="button"
                  onClick={() => openModal("companionSetup")}
                  className="tw-btn"
                >
                  Panduan Companion
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5 text-[var(--success)]">
                    <CheckCircle2 size={14} /> Perangkat USB MTP
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void refreshMtp()}
                    className="tw-btn py-1 px-2 text-[11px]"
                  >
                    <RefreshCw size={12} className={busy ? "animate-spin" : ""} /> Refresh
                  </button>
                </div>
                <div className="font-mono-num text-[11px]">
                  {mtpDevice?.deviceConnected
                    ? `${mtpDevice.manufacturer ?? ""} ${mtpDevice.model ?? mtpDevice.deviceName ?? "DJI Remote"}`
                    : mtpDevice?.error || "Menunggu remote DJI RC terhubung via USB..."}
                </div>
              </div>

              {recovery?.hasIncomplete ? (
                <div className="p-3 rounded-xl bg-[var(--warning-soft)] border border-[var(--warning-border)] space-y-2">
                  <div className="font-semibold text-[var(--warning)] flex items-center gap-1.5">
                    <AlertTriangle size={14} /> Ditemukan Transaksi WAL Tertunda ({recovery.incompleteCount})
                  </div>
                  {recovery.pendingTransactions.map((tx) => (
                    <div key={tx.transactionId} className="flex items-center justify-between gap-2">
                      <span className="truncate">{tx.missionFolderName} ({tx.state})</span>
                      <button
                        type="button"
                        onClick={() => {
                          void companionClient.executeMtpRecovery(tx.transactionId).then(() => {
                            toast("Pemulihan WAL selesai.", "success");
                            void refreshMtp();
                          });
                        }}
                        className="tw-btn py-1 px-2 text-[11px]"
                      >
                        Pulihkan
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="p-3 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-muted)]">
                    Folder Misi Tujuan di DJI Fly
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePreflight()}
                    className="tw-btn py-1 px-2 text-[11px]"
                  >
                    <ShieldCheck size={12} className="text-[var(--accent)]" /> Preflight Check
                  </button>
                </div>
                <select
                  className="tw-input font-mono-num"
                  value={targetFolder}
                  onChange={(e) => setTargetFolder(e.target.value)}
                >
                  <option value="">-- Pilih slot folder misi DJI RC --</option>
                  {(folders?.folders ?? []).map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                {targetFolder ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePullFromRc()}
                    className="tw-btn py-1 px-2 text-[11px]"
                  >
                    <FolderSync size={12} /> Tarik KMZ dari Slot Ini ke Kanvas
                  </button>
                ) : null}
                {preflight ? (
                  <div className="text-[11px] font-mono-num text-[var(--text-muted)]">
                    Status Preflight: {preflight.overallStatus} ({preflight.storageDescription})
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

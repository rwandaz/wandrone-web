import { Download, FileCode2, FileJson, HardDrive, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { exportKmzToBrowser } from "../../lib/kmzExport";
import { snapshotProject } from "../../lib/project";
import { buildKml, safeFileStem, saveTextFileBrowser } from "../../platform/files";
import { projectLibrarySave } from "../../platform/storage";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

export function SaveModal() {
  const { state, patch, closeModal, toast } = useApp();
  const open = state.modal === "save";
  const [name, setName] = useState(state.missionName);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setName(state.missionName);
  }, [open, state.missionName]);

  const hasGeometry =
    state.drawMode === "corridor"
      ? state.centerline.length >= 2
      : state.drawMode === "orbit"
        ? state.orbitCenter !== null
        : state.polygon.length >= 3;

  const handleSaveToBrowser = async (asCopy = false) => {
    if (!hasGeometry) {
      toast("Gambar polygon atau jalur koridor terlebih dahulu.", "warning");
      return;
    }
    setBusy(true);
    try {
      const cleanName = name.trim() || "Misi_Pemetaan";
      const snap = snapshotProject({ ...state, missionName: cleanName });
      const rec = await projectLibrarySave(
        asCopy ? null : state.currentProjectId,
        cleanName,
        snap,
      );
      patch({
        missionName: rec.name,
        currentProjectId: rec.id,
        currentProjectUpdatedAt: rec.updated_at,
        projectDirty: false,
      });
      toast(`Project "${rec.name}" disimpan ke pustaka browser.`, "success");
      closeModal();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadJson = async () => {
    if (!hasGeometry) {
      toast("Belum ada area misi untuk diekspor.", "warning");
      return;
    }
    const cleanName = name.trim() || "Misi_Pemetaan";
    const snap = snapshotProject({ ...state, missionName: cleanName });
    const ok = await saveTextFileBrowser(
      `${safeFileStem(cleanName)}.twproj.json`,
      JSON.stringify(snap, null, 2),
      "application/json",
      ".json",
    );
    if (ok) toast("Project JSON berhasil diunduh.", "success");
  };

  const handleDownloadKml = async () => {
    if (!hasGeometry && state.waypoints.length < 2) {
      toast("Belum ada area atau rute untuk dibuat KML.", "warning");
      return;
    }
    try {
      const cleanName = name.trim() || "Misi_Pemetaan";
      const kml = buildKml(
        cleanName,
        state.drawMode === "corridor" && state.corridorPolygon.length >= 3
          ? state.corridorPolygon
          : state.polygon,
        state.waypoints,
      );
      const ok = await saveTextFileBrowser(
        `${safeFileStem(cleanName)}.kml`,
        kml,
        "application/vnd.google-earth.kml+xml",
        ".kml",
      );
      if (ok) toast("File KML area & rute berhasil diunduh.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    }
  };

  const handleDownloadKmz = async () => {
    if (state.waypoints.length === 0) {
      toast("Hasilkan waypoint rute terlebih dahulu.", "warning");
      return;
    }
    setBusy(true);
    try {
      const res = await exportKmzToBrowser({ ...state, missionName: name.trim() || state.missionName });
      if (res.count > 0) toast(`Berhasil mengunduh ${res.count} file KMZ DJI Fly.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Simpan & Ekspor Project"
      subtitle="Simpan ke penyimpanan lokal browser atau unduh sebagai berkas portabel"
      size="sm"
      footer={
        <button type="button" onClick={closeModal} className="tw-btn">
          Tutup
        </button>
      }
    >
      <div className="space-y-4 text-xs">
        <div>
          <label className="block text-[var(--text-muted)] mb-1">Nama Project</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="tw-input font-semibold"
          />
        </div>

        <div className="p-3 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-2">
          <div className="font-semibold flex items-center gap-1.5 text-[var(--accent)]">
            <HardDrive size={14} /> Penyimpanan Browser (IndexedDB)
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || !hasGeometry}
              onClick={() => void handleSaveToBrowser(false)}
              className="flex-1 tw-btn tw-btn-primary"
            >
              <Save size={13} />
              <span>{state.currentProjectId ? "Timpa Project" : "Simpan ke Pustaka"}</span>
            </button>
            {state.currentProjectId ? (
              <button
                type="button"
                disabled={busy || !hasGeometry}
                onClick={() => void handleSaveToBrowser(true)}
                className="tw-btn"
              >
                Simpan Baru
              </button>
            ) : null}
          </div>
        </div>

        <div className="p-3 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-2">
          <div className="font-semibold text-[var(--text-muted)]">Unduh File ke Komputer / HP</div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={busy || state.waypoints.length === 0}
              onClick={() => void handleDownloadKmz()}
              className="tw-btn flex-col py-2.5"
            >
              <Download size={15} className="text-[var(--accent)]" />
              <span>KMZ DJI Fly</span>
            </button>
            <button
              type="button"
              disabled={busy || !hasGeometry}
              onClick={() => void handleDownloadJson()}
              className="tw-btn flex-col py-2.5"
            >
              <FileJson size={15} className="text-[var(--accent)]" />
              <span>Project JSON</span>
            </button>
            <button
              type="button"
              disabled={busy || !hasGeometry}
              onClick={() => void handleDownloadKml()}
              className="tw-btn flex-col py-2.5"
            >
              <FileCode2 size={15} className="text-[var(--accent)]" />
              <span>Boundary KML</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

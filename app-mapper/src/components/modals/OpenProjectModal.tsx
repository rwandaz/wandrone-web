import { FileUp, FolderOpen, Map, Orbit, Route, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { engineClient } from "../../engine/engineClient";
import { formatDateTimeDMY } from "../../lib/format";
import { projectPatch } from "../../lib/project";
import { parseKml, pickFilesFromBrowser } from "../../platform/files";
import { projectLibraryDelete, projectLibraryList } from "../../platform/storage";
import { useApp } from "../../store/AppContext";
import type { ProjectSnapshot, StoredProject } from "../../types";
import { Orbit3DMiniPreview } from "../Orbit3DInspectionView";
import { Modal } from "../ui";

function MiniGeometryPreview({ proj }: { proj: StoredProject }) {
  const data = proj.data;
  const pts = data.corridorPolygon?.length
    ? data.corridorPolygon
    : data.polygon?.length
      ? data.polygon
      : data.waypoints.map((w) => ({ lat: w.lat, lng: w.lng }));

  if (data.drawMode === "orbit" || data.isOrbit) {
    return (
      <Orbit3DMiniPreview
        params={data.params}
        className="w-full h-[190px] rounded-lg border border-[var(--border-strong)]"
      />
    );
  }

  if (pts.length < 2) {
    return (
      <div className="h-[190px] rounded-lg border border-dashed border-[var(--border-strong)] flex items-center justify-center text-[var(--text-faint)]">
        Tidak ada geometri pratinjau
      </div>
    );
  }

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
  const w = 260;
  const h = 190;
  const pad = 16;
  const latSpan = Math.max(1e-5, maxLat - minLat);
  const lngSpan = Math.max(1e-5, maxLng - minLng);
  const cosLat = Math.cos((((minLat + maxLat) * 0.5) * Math.PI) / 180);
  const scale = Math.min((w - pad * 2) / (lngSpan * cosLat), (h - pad * 2) / latSpan);
  const midLng = (minLng + maxLng) * 0.5;
  const midLat = (minLat + maxLat) * 0.5;
  const toSvg = (p: { lat: number; lng: number }) =>
    `${(w * 0.5 + (p.lng - midLng) * cosLat * scale).toFixed(1)},${(h * 0.5 - (p.lat - midLat) * scale).toFixed(1)}`;

  const polyStr = (data.corridorPolygon?.length ? data.corridorPolygon : data.polygon)
    .map(toSvg)
    .join(" ");
  const wpStr = data.waypoints.map(toSvg).join(" ");

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-full h-[190px] rounded-lg border border-[var(--border-strong)] bg-[#080E14]"
    >
      {polyStr ? (
        <polygon
          points={polyStr}
          fill="rgba(0, 180, 216, 0.14)"
          stroke="#00B4D8"
          strokeWidth="1.6"
        />
      ) : null}
      {wpStr ? (
        <polyline points={wpStr} fill="none" stroke="#10B981" strokeWidth="1.4" />
      ) : null}
    </svg>
  );
}

export function OpenProjectModal() {
  const { state, patch, setPolygon, closeModal, toast } = useApp();
  const open = state.modal === "openProject" || state.modal === "projects" || state.modal === "load";
  const [projects, setProjects] = useState<StoredProject[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [loading, setLoading] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await projectLibraryList();
      setProjects(rows);
      setSelectedIdx(0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void loadList();
  }, [open, loadList]);

  const handleOpenStored = (proj: StoredProject) => {
    patch({
      ...projectPatch(proj),
      fitRequest: (state.fitRequest ?? 0) + 1,
    });
    closeModal();
    toast(`Project "${proj.name}" dimuat.`, "success");
  };

  const handleImportFile = async () => {
    const picked = await pickFilesFromBrowser(".json,.twproj,.kml,.kmz", false);
    if (picked.length === 0) return;
    const file = picked[0];
    const lower = file.name.toLowerCase();

    try {
      if (lower.endsWith(".kml")) {
        const pts = parseKml(file.text());
        const baseName = file.name.replace(/\.kml$/i, "");
        patch({
          missionName: baseName,
          drawMode: "poly",
          centerline: [],
          corridorPolygon: [],
          orbitCenter: null,
          drawing: false,
          projectDirty: true,
          fitRequest: (state.fitRequest ?? 0) + 1,
        });
        setPolygon(pts);
        closeModal();
        toast(`Polygon KML "${file.name}" (${pts.length} titik) diimpor.`, "success");
        return;
      }

      if (lower.endsWith(".kmz")) {
        const preview = await engineClient.parseKmzPreview(new Uint8Array(file.buffer));
        if (preview.project_json) {
          const parsed = JSON.parse(preview.project_json) as ProjectSnapshot;
          patch({
            ...projectPatch({
              id: `import_${Date.now()}`,
              name: parsed.missionName || file.name.replace(/\.kmz$/i, ""),
              created_at: Date.now(),
              updated_at: Date.now(),
              data: parsed,
            }),
            currentProjectId: null,
            fitRequest: (state.fitRequest ?? 0) + 1,
          });
          closeModal();
          toast(`KMZ berisi metadata project "${parsed.missionName}" dipulihkan.`, "success");
          return;
        }
        const pts = preview.polygon ?? [];
        const wps = preview.points.map((p) => ({
          lat: p.lat,
          lng: p.lng,
          alt: p.alt,
          headingDeg: p.headingDeg,
          isPhoto: true,
        }));
        patch({
          missionName: file.name.replace(/\.kmz$/i, ""),
          polygon: pts.length >= 3 ? pts : [],
          waypoints: wps,
          params: { ...state.params, alt: Math.round(preview.altitude || state.params.alt) },
          exportParams: {
            ...state.exportParams,
            speed: preview.speed || state.exportParams.speed,
            finish_action: preview.finish_action || state.exportParams.finish_action,
          },
          drawMode: "poly",
          drawing: false,
          projectDirty: true,
          fitRequest: (state.fitRequest ?? 0) + 1,
        });
        closeModal();
        toast(`Pratinjau KMZ (${wps.length} waypoint) berhasil dimuat.`, "success");
        return;
      }

      const raw = JSON.parse(file.text()) as ProjectSnapshot | { data?: ProjectSnapshot };
      const snap = "app" in raw ? raw : raw.data;
      if (!snap || snap.app !== "wandrone-mapper") {
        throw new Error("File JSON bukan project TW Mapper yang valid.");
      }
      patch({
        ...projectPatch({
          id: `json_${Date.now()}`,
          name: snap.missionName || file.name.replace(/\.json$/i, ""),
          created_at: Date.now(),
          updated_at: Date.now(),
          data: snap,
        }),
        currentProjectId: null,
        fitRequest: (state.fitRequest ?? 0) + 1,
      });
      closeModal();
      toast(`Project "${snap.missionName}" dimuat dari file JSON.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    }
  };

  const selectedProj = projects[selectedIdx] ?? null;

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Pustaka & Split Explorer Project"
      subtitle="Pilih misi tersimpan di IndexedDB atau impor berkas .JSON / .KML / .KMZ"
      size="wide"
      footer={
        <>
          <button type="button" onClick={handleImportFile} className="tw-btn">
            <FileUp size={14} />
            <span>Impor File (.JSON / .KML / .KMZ)</span>
          </button>
          {selectedProj ? (
            <button
              type="button"
              onClick={() => handleOpenStored(selectedProj)}
              className="tw-btn tw-btn-primary"
            >
              Buka "{selectedProj.name}"
            </button>
          ) : null}
          <button type="button" onClick={closeModal} className="tw-btn">
            Tutup
          </button>
        </>
      }
    >
      <div className="text-xs">
        {loading ? (
          <div className="p-6 text-center text-[var(--text-muted)]">Memuat pustaka browser...</div>
        ) : projects.length === 0 ? (
          <div className="p-8 rounded-xl border border-dashed border-[var(--border-strong)] text-center space-y-2">
            <FolderOpen size={24} className="mx-auto text-[var(--text-faint)]" />
            <div className="font-semibold text-[var(--text)]">Belum ada project tersimpan</div>
            <p className="text-[var(--text-muted)] m-0">
              Simpan misi aktif lewat tombol Simpan, atau impor file KML/KMZ/JSON dari komputer Anda.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Left List */}
            <div className="space-y-2 max-h-[340px] overflow-y-auto scroller pr-1">
              {projects.map((p, idx) => {
                const active = selectedIdx === idx;
                const mode = p.data.drawMode ?? (p.data.isOrbit ? "orbit" : "poly");
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border transition-colors ${
                      active
                        ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                        : "bg-[var(--panel-2)] border-[var(--border-strong)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedIdx(idx)}
                      onDoubleClick={() => handleOpenStored(p)}
                      className="flex-1 text-left bg-transparent border-0 cursor-pointer p-0 text-[var(--text)] min-w-0"
                    >
                      <div className="flex items-center gap-2">
                        {mode === "orbit" ? (
                          <Orbit size={13} className="text-[var(--success)] shrink-0" />
                        ) : mode === "corridor" ? (
                          <Route size={13} className="text-[var(--blue-accent)] shrink-0" />
                        ) : (
                          <Map size={13} className="text-[var(--accent)] shrink-0" />
                        )}
                        <span className="font-semibold text-xs truncate">{p.name}</span>
                      </div>
                      <div className="font-mono-num text-[10.5px] text-[var(--text-muted)] mt-0.5">
                        {p.data.waypoints.length} WP · {p.data.params.alt}m ·{" "}
                        {formatDateTimeDMY(p.updated_at)}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void projectLibraryDelete(p.id).then(() => {
                          toast(`Project "${p.name}" dihapus.`, "info");
                          void loadList();
                        });
                      }}
                      className="p-1.5 rounded text-[var(--danger)] hover:bg-[var(--danger-soft)] bg-transparent border-0 cursor-pointer"
                      title="Hapus project"
                      aria-label={`Hapus ${p.name}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Right Live Preview Pane */}
            {selectedProj ? (
              <div className="tw-card p-3 space-y-2.5">
                <MiniGeometryPreview proj={selectedProj} />
                <div className="grid grid-cols-2 gap-2 font-mono-num text-[11px]">
                  <div className="p-2 rounded bg-[var(--panel-solid)] border border-[var(--border)]">
                    <span className="text-[var(--text-muted)] block text-[10px]">Model Drone</span>
                    <strong>{selectedProj.data.params.drone.toUpperCase()}</strong>
                  </div>
                  <div className="p-2 rounded bg-[var(--panel-solid)] border border-[var(--border)]">
                    <span className="text-[var(--text-muted)] block text-[10px]">Blok / Split</span>
                    <strong>
                      {selectedProj.data.areas?.length || 1} Blok · {selectedProj.data.splitCount} Split
                    </strong>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </Modal>
  );
}

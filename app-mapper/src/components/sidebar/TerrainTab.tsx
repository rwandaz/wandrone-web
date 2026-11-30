import { FileUp, Mountain, Trash2, TrendingUp } from "lucide-react";
import { DEM_SOURCES } from "../../engine/drones";
import { readGeoTiffMetadata } from "../../engine/dem";
import { pickFilesFromBrowser } from "../../platform/files";
import { useT } from "../../lib/useI18n";
import { useApp } from "../../store/AppContext";

export function TerrainTab() {
  const { state, patch, setTifSlot, setActiveTab, openModal, toast } = useApp();
  const t = useT();

  if (state.drawMode === "orbit") {
    return (
      <div className="tw-card p-3 space-y-2.5 text-xs">
        <div className="font-bold text-[#F59E0B]">Follow Terrain Nonaktif di Mode Orbit 3D</div>
        <p className="text-[11px] text-[var(--text-muted)] m-0 leading-relaxed">
          Pada misi Orbit 3D struktur vertikal, elevasi cincin &amp; spiral dihitung relatif terhadap dasar objek target untuk menjaga presisi jarak aman (Clearance).
        </p>
        <button
          type="button"
          onClick={() => setActiveTab("orbit")}
          className="w-full tw-btn tw-btn-primary text-xs"
        >
          Buka Tab Orbit 3D
        </button>
      </div>
    );
  }

  const handleUploadTif = async (slotIndex: number) => {
    const picked = await pickFilesFromBrowser(".tif,.tiff", false);
    if (picked.length === 0) return;
    try {
      const meta = await readGeoTiffMetadata(picked[0].name, picked[0].buffer, slotIndex);
      setTifSlot(slotIndex, meta);
      toast(`DEM "${meta.name}" dimuat (${meta.width}×${meta.height} px).`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    }
  };

  const statusTone =
    state.terrainStatus.type === "success"
      ? "border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)]"
      : state.terrainStatus.type === "warning"
        ? "border-[var(--warning-border)] bg-[var(--warning-soft)] text-[var(--warning)]"
        : state.terrainStatus.type === "error"
          ? "border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)]"
          : "border-[var(--border-strong)] bg-[var(--panel-solid)] text-[var(--text-muted)]";

  return (
    <div className="space-y-3">
      <section className="tw-card p-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mountain size={15} className="text-[var(--accent)]" />
            <span className="font-bold text-xs">{t("followTerrain")}</span>
          </div>
          <input
            type="checkbox"
            checked={state.followTerrain}
            onChange={(e) => {
              const next = e.target.checked;
              if (next && !state.takeoff) {
                toast(t("takeoffRequired"), "warning");
              }
              patch({ followTerrain: next });
            }}
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--text-muted)] mb-1">
            {t("planElevationSource")}
          </label>
          <select
            className="tw-input"
            value={state.demSource}
            onChange={(e) => patch({ demSource: e.target.value })}
          >
            {DEM_SOURCES.map((s) => (
              <option key={s.value} value={s.value}>
                {t(s.labelKey)}
              </option>
            ))}
          </select>
        </div>

        {state.demSource === "local" ? (
          <div className="space-y-2 pt-1">
            <div className="text-[11px] text-[var(--text-muted)]">
              Slot GeoTIFF Lokal (EPSG:4326 / WGS84):
            </div>
            {state.localTifSlots.map((slot, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[var(--panel-solid)] border border-[var(--border)] text-xs"
              >
                {slot ? (
                  <>
                    <div className="min-w-0">
                      <div className="font-medium truncate">{slot.name}</div>
                      <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                        {slot.width}×{slot.height} px
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTifSlot(idx, null)}
                      className="text-[var(--danger)] bg-transparent border-0 cursor-pointer p-1"
                      title={t("ttClearTif")}
                    >
                      <Trash2 size={13} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleUploadTif(idx)}
                    className="w-full flex items-center justify-center gap-1.5 text-[var(--accent)] bg-transparent border-0 cursor-pointer text-xs font-medium py-0.5"
                  >
                    <FileUp size={13} />
                    Muat GeoTIFF Slot #{idx + 1} (.tif)
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-[var(--text-muted)] m-0 leading-relaxed">
            Sumber online menggunakan OpenTopoData / Open-Elevation API (maks. radius 600 m disarankan).
            Jika dibatasi jaringan, gunakan file GeoTIFF (.tif) lokal.
          </p>
        )}
      </section>

      <section className="tw-card p-3 space-y-3">
        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[var(--text-muted)]">Batas Bawah Aman (Floor)</span>
            <span className="font-mono-num font-bold">{state.followTerrainMinAlt} m</span>
          </div>
          <input
            type="range"
            min={30}
            max={100}
            step={5}
            value={state.followTerrainMinAlt}
            onChange={(e) => patch({ followTerrainMinAlt: Number(e.target.value) })}
            className="tw-slider"
          />
        </div>
        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[var(--text-muted)]">Batas Atas Regulasi (Ceiling)</span>
            <span className="font-mono-num font-bold">{state.followTerrainMaxAlt} m</span>
          </div>
          <input
            type="range"
            min={100}
            max={500}
            step={10}
            value={state.followTerrainMaxAlt}
            onChange={(e) => patch({ followTerrainMaxAlt: Number(e.target.value) })}
            className="tw-slider"
          />
        </div>
      </section>

      <section className="space-y-2">
        <div className={`px-3 py-2 rounded-lg border text-xs font-medium ${statusTone}`}>
          <div>{state.terrainStatus.message}</div>
          {state.takeoffElevation !== null ? (
            <div className="font-mono-num text-[11px] opacity-85 mt-0.5">
              Elevasi Takeoff (H₀): {state.takeoffElevation.toFixed(1)} m mdpl
            </div>
          ) : null}
        </div>

        <label className="tw-card flex items-center justify-between p-3 text-xs cursor-pointer">
          <span className="font-medium">Tampilkan Garis Kontur Topografi</span>
          <input
            type="checkbox"
            checked={state.showContourLines}
            onChange={(e) => patch({ showContourLines: e.target.checked })}
          />
        </label>

        <button
          type="button"
          disabled={state.waypoints.length < 2}
          onClick={() => openModal("elevationProfile")}
          className="w-full tw-btn"
        >
          <TrendingUp size={14} className="text-[var(--accent)]" />
          <span>Buka Grafik Profil Elevasi 2D</span>
        </button>
      </section>
    </div>
  );
}

import { Download, HardDrive, Loader2, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { bbox } from "../../engine/geo";
import { formatDateTimeDMY } from "../../lib/format";
import {
  clearTileCache,
  deleteOfflineRegion,
  downloadTilesForRegion,
  enumerateTilesForBounds,
  getOfflineRegions,
  getTileCacheStats,
  type OfflineRegionBounds,
  type OfflineRegionRecord,
  type TileCacheStats,
} from "../../lib/tileCache";
import { useApp } from "../../store/AppContext";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface OfflineTileDrawerProps {
  open: boolean;
  onClose: () => void;
  getViewportBounds: () => OfflineRegionBounds | null;
}

export function OfflineTileDrawer({
  open,
  onClose,
  getViewportBounds,
}: OfflineTileDrawerProps) {
  const { state, toast } = useApp();
  const [regions, setRegions] = useState<OfflineRegionRecord[]>([]);
  const [stats, setStats] = useState<TileCacheStats | null>(null);
  const [regionName, setRegionName] = useState("");
  const [minZoom, setMinZoom] = useState(14);
  const [maxZoom, setMaxZoom] = useState(17);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const reloadStats = useCallback(async () => {
    const [list, st] = await Promise.all([getOfflineRegions(), getTileCacheStats()]);
    setRegions(list);
    setStats(st);
  }, []);

  useEffect(() => {
    if (open) {
      void reloadStats();
      setRegionName((prev) => prev || state.missionName || "Area Survei");
    }
  }, [open, reloadStats, state.missionName]);

  if (!open) return null;

  const targetBounds: OfflineRegionBounds | null = (() => {
    const pts = state.polygon.length >= 3 ? state.polygon : state.centerline;
    if (pts.length >= 2) {
      const [minLng, minLat, maxLng, maxLat] = bbox(pts);
      return {
        minLat: minLat - 0.002,
        minLng: minLng - 0.002,
        maxLat: maxLat + 0.002,
        maxLng: maxLng + 0.002,
      };
    }
    return getViewportBounds();
  })();

  const estimatedTiles = targetBounds
    ? enumerateTilesForBounds(targetBounds, minZoom, maxZoom).length
    : 0;

  const handleDownload = async () => {
    if (!targetBounds) {
      toast("Peta belum siap untuk menentukan batas unduhan.", "warning");
      return;
    }
    if (estimatedTiles > 1800) {
      toast(
        `Terlalu banyak ubin (${estimatedTiles}). Turunkan Max Zoom atau perkecil area (maks 1800 ubin).`,
        "warning",
      );
      return;
    }
    const ac = new AbortController();
    abortRef.current = ac;
    setProgress({ done: 0, total: estimatedTiles });
    try {
      const cacheBase: "sat" | "osm" = state.mapBase === "osm" ? "osm" : "sat";
      const rec = await downloadTilesForRegion({
        name: regionName || state.missionName || "Area Offline",
        base: cacheBase,
        bounds: targetBounds,
        polygon: state.polygon.length >= 3 ? state.polygon : undefined,
        minZoom,
        maxZoom,
        signal: ac.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      toast(`Tersimpan ${rec.tileCount} ubin offline (${formatBytes(rec.bytes)}).`, "success");
      await reloadStats();
    } catch (err) {
      if ((err as DOMException)?.name !== "AbortError") {
        toast(err instanceof Error ? err.message : "Gagal mengunduh ubin peta.", "error");
      }
    } finally {
      abortRef.current = null;
      setProgress(null);
    }
  };

  return (
    <div className="pointer-events-auto absolute top-16 right-14 z-[550] w-[320px] max-w-[92vw] rounded-2xl border border-[var(--border-strong)] bg-[var(--panel)] backdrop-blur-md shadow-2xl p-3.5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <HardDrive size={15} className="text-[var(--accent)]" />
          <span className="font-display font-bold text-sm">Peta Offline Browser</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text)] bg-transparent border-0 cursor-pointer"
          aria-label="Tutup panel peta offline"
        >
          <X size={15} />
        </button>
      </div>

      {stats ? (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="p-2 rounded-lg bg-[var(--panel-2)] border border-[var(--border)]">
            <div className="text-[10px] text-[var(--text-muted)]">Total Cache Ubin</div>
            <div className="font-mono-num font-bold">{stats.count} ubin</div>
          </div>
          <div className="p-2 rounded-lg bg-[var(--panel-2)] border border-[var(--border)]">
            <div className="text-[10px] text-[var(--text-muted)]">Ukuran IndexedDB</div>
            <div className="font-mono-num font-bold">{formatBytes(stats.bytes)}</div>
          </div>
        </div>
      ) : null}

      <div className="p-2.5 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-2 text-xs">
        <input
          type="text"
          value={regionName}
          onChange={(e) => setRegionName(e.target.value)}
          placeholder="Nama region offline..."
          className="tw-input py-1.5 text-xs"
        />
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-[11px] text-[var(--text-muted)]">Min Zoom</span>
            <input
              type="number"
              min={10}
              max={17}
              value={minZoom}
              onChange={(e) => setMinZoom(Math.max(10, Math.min(maxZoom, Number(e.target.value))))}
              className="tw-input py-1 text-xs font-mono-num"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-[var(--text-muted)]">Max Zoom</span>
            <input
              type="number"
              min={12}
              max={18}
              value={maxZoom}
              onChange={(e) => setMaxZoom(Math.max(minZoom, Math.min(18, Number(e.target.value))))}
              className="tw-input py-1 text-xs font-mono-num"
            />
          </label>
        </div>

        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>
            Basemap:{" "}
            {state.mapBase === "googleHybrid"
              ? "Google Hybrid (Cache: Esri)"
              : state.mapBase === "googleSatellite"
                ? "Google Satelit (Cache: Esri)"
                : state.mapBase === "sat"
                  ? "Satelit Esri"
                  : "OpenStreetMap"}
          </span>
          <span className="font-mono-num">~{estimatedTiles} ubin</span>
        </div>

        {progress ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 text-[var(--accent)]">
                <Loader2 size={12} className="animate-spin" /> Mengunduh...
              </span>
              <span className="font-mono-num">
                {progress.done}/{progress.total}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-black/30 overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-all"
                style={{
                  width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`,
                }}
              />
            </div>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="w-full tw-btn py-1 text-[11px]"
            >
              Batalkan Unduhan
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleDownload}
            className="w-full tw-btn tw-btn-primary py-1.5 text-xs"
          >
            <Download size={13} />
            <span>Simpan Area ke Cache</span>
          </button>
        )}
      </div>

      <div className="space-y-1.5 max-h-40 overflow-y-auto scroller">
        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>Area Tersimpan ({regions.length})</span>
          {stats && stats.count > 0 ? (
            <button
              type="button"
              onClick={() => {
                void clearTileCache().then(() => {
                  toast("Semua cache ubin offline dibersihkan.", "info");
                  void reloadStats();
                });
              }}
              className="text-[11px] text-[var(--danger)] hover:underline bg-transparent border-0 cursor-pointer"
            >
              Bersihkan Semua
            </button>
          ) : null}
        </div>
        {regions.map((r) => (
          <div
            key={r.id}
            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--panel-2)] border border-[var(--border)] text-[11px]"
          >
            <div className="min-w-0">
              <div className="font-semibold truncate">{r.name}</div>
              <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                Z{r.minZoom}-{r.maxZoom} · {r.tileCount} ubin · {formatBytes(r.bytes)} ·{" "}
                {formatDateTimeDMY(r.createdAt)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void deleteOfflineRegion(r.id).then(reloadStats);
              }}
              className="text-[var(--danger)] bg-transparent border-0 cursor-pointer p-1"
              title="Hapus region offline"
            >
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

import { Battery, Cable, Compass, Navigation, Radio, RefreshCw, Satellite, Video, Wifi, X } from "lucide-react";
import { useState } from "react";
import { companionClient } from "../platform/companion";
import { useApp } from "../store/AppContext";
import type { DiscoveredUnit } from "../types";

export function StreamerPanel() {
  const { state, patch, connectStreamer, disconnectStreamer, refreshCompanionStatus, toast } =
    useApp();
  const [host, setHost] = useState("192.168.1.50");
  const [port, setPort] = useState(8080);
  const [units, setUnits] = useState<DiscoveredUnit[]>([]);
  const [scanning, setScanning] = useState(false);

  if (!state.streamerPanelOpen) return null;

  const companionReady = state.companion.state === "connected";
  const t = state.telemetry;

  const handleScanUnits = async () => {
    if (!companionReady) {
      await refreshCompanionStatus(true);
    }
    setScanning(true);
    try {
      const found = await companionClient.streamerDiscover();
      setUnits(found);
      if (found.length === 0) {
        toast("Tidak ada unit GCS Streamer ditemukan lewat mDNS.", "info");
      }
    } catch (err) {
      toast(
        err instanceof Error
          ? err.message
          : "Pastikan Local Companion Bridge aktif untuk penemuan mDNS.",
        "warning",
      );
    } finally {
      setScanning(false);
    }
  };

  const handleManualConnect = async () => {
    if (!host.trim()) {
      toast("Masukkan alamat IP unit GCS terlebih dahulu.", "warning");
      return;
    }
    await connectStreamer({
      id: `${host}:${port}`,
      name: `GCS (${host})`,
      host: host.trim(),
      port,
    });
    toast(`Terhubung ke stream telemetri ${host}:${port}`, "success");
  };

  return (
    <aside
      aria-label="Live Telemetry & GCS Streamer"
      className="pointer-events-auto absolute top-16 left-3 z-[530] w-[min(350px,calc(100%-24px))] max-h-[calc(100%-96px)] overflow-y-auto scroller rounded-2xl border border-[var(--border-strong)] bg-[var(--panel)] backdrop-blur-md shadow-2xl p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio
            size={15}
            className={state.streamerConnected ? "text-[var(--success)]" : "text-[var(--accent)]"}
          />
          <span className="font-display font-bold text-sm tracking-wide">
            GCS Live Streamer
          </span>
        </div>
        <button
          type="button"
          onClick={() => patch({ streamerPanelOpen: false })}
          className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text)] bg-transparent border-0 cursor-pointer"
          aria-label="Tutup panel GCS"
        >
          <X size={15} />
        </button>
      </div>

      {!companionReady ? (
        <div className="p-2.5 rounded-xl bg-[var(--warning-soft)] border border-[var(--warning-border)] text-[11px] space-y-1.5">
          <div className="font-semibold text-[var(--warning)] flex items-center gap-1.5">
            <Cable size={13} /> Bridge Video & mDNS Memerlukan Companion
          </div>
          <p className="m-0 text-[var(--text-muted)] leading-relaxed">
            Browser dapat menerima WebSocket telemetri langsung jika endpoint mendukung, atau
            hubungkan <strong>Local Companion</strong> untuk relay video H.264/H.265 & scan mDNS.
          </p>
        </div>
      ) : null}

      {state.streamerConnected ? (
        <div className="space-y-3">
          {state.videoUrl ? (
            <div className="rounded-xl overflow-hidden bg-black border border-[var(--border)] aspect-video relative">
              <video
                src={state.videoUrl}
                autoPlay
                muted
                playsInline
                controls
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <Video size={15} className="text-[var(--text-faint)] shrink-0" />
              <span>Feed video fMP4 aktif otomatis saat Companion Bridge terhubung.</span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="p-2 rounded-lg bg-[var(--panel-2)] border border-[var(--border)]">
              <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
                <Navigation size={10} /> Alt AGL
              </div>
              <div className="font-mono-num font-bold">
                {typeof t?.altitude === "number" ? `${t.altitude.toFixed(1)} m` : "—"}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-[var(--panel-2)] border border-[var(--border)]">
              <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
                <Compass size={10} /> Speed H
              </div>
              <div className="font-mono-num font-bold">
                {typeof t?.hspeed === "number" ? `${t.hspeed.toFixed(1)} m/s` : "—"}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-[var(--panel-2)] border border-[var(--border)]">
              <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
                <Battery size={10} /> Baterai
              </div>
              <div className="font-mono-num font-bold">
                {typeof t?.drone_battery === "number" ? `${t.drone_battery}%` : "—"}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-[var(--panel-2)] border border-[var(--border)]">
              <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
                <Satellite size={10} /> GPS Sats
              </div>
              <div className="font-mono-num font-bold">{t?.gps_sats ?? "—"}</div>
            </div>
            <div className="p-2 rounded-lg bg-[var(--panel-2)] border border-[var(--border)]">
              <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
                <Wifi size={10} /> RC / VTX
              </div>
              <div className="font-mono-num font-bold">
                {t?.signal_rc ?? "—"}/{t?.signal_vtx ?? "—"}%
              </div>
            </div>
            <div className="p-2 rounded-lg bg-[var(--panel-2)] border border-[var(--border)]">
              <div className="text-[10px] text-[var(--text-muted)]">Jarak H</div>
              <div className="font-mono-num font-bold">
                {typeof t?.distance_home === "number" ? `${Math.round(t.distance_home)}m` : "—"}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={disconnectStreamer}
            className="w-full tw-btn tw-btn-danger text-xs"
          >
            Putuskan Stream ({state.streamerUnit?.host})
          </button>
        </div>
      ) : (
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)] font-medium">Penemuan mDNS LAN</span>
            <button
              type="button"
              onClick={handleScanUnits}
              disabled={scanning}
              className="tw-btn py-1 px-2 text-[11px]"
            >
              <RefreshCw size={12} className={scanning ? "animate-spin" : ""} />
              <span>Scan Unit</span>
            </button>
          </div>

          {units.length > 0 ? (
            <div className="space-y-1.5">
              {units.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => void connectStreamer(u)}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg bg-[var(--panel-2)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer text-left text-[var(--text)]"
                >
                  <div>
                    <div className="font-semibold">{u.name}</div>
                    <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                      {u.host}:{u.port}
                    </div>
                  </div>
                  <span className="text-[var(--accent)] font-semibold text-[11px]">Hubungkan</span>
                </button>
              ))}
            </div>
          ) : null}

          <div className="p-2.5 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-2">
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Koneksi Manual TCP/WS</div>
            <div className="grid grid-cols-[1fr_84px] gap-2">
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="192.168.1.x"
                className="tw-input py-1.5 text-xs font-mono-num"
              />
              <input
                type="number"
                min={1}
                max={65535}
                value={port}
                onChange={(e) => setPort(Number(e.target.value))}
                className="tw-input py-1.5 text-xs font-mono-num"
              />
            </div>
            <button
              type="button"
              onClick={handleManualConnect}
              className="w-full tw-btn tw-btn-primary py-1.5 text-xs"
            >
              Sambungkan ke Streamer
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}

import { Cable, CheckCircle2, Radio, RefreshCw, ShieldAlert, Usb, Wifi } from "lucide-react";
import { useState } from "react";
import { companionClient, DEFAULT_COMPANION_URL } from "../../platform/companion";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

export function CompanionSetupModal() {
  const { state, refreshCompanionStatus, closeModal, toast } = useApp();
  const open = state.modal === "companionSetup";
  const [url, setUrl] = useState(state.companion.baseUrl || DEFAULT_COMPANION_URL);
  const [checking, setChecking] = useState(false);

  const c = state.companion;
  const connected = c.state === "connected";

  const handleTestConnect = async () => {
    companionClient.setBaseUrl(url);
    setChecking(true);
    try {
      const next = await refreshCompanionStatus(true);
      if (next.state === "connected") {
        toast(`Terhubung ke TW Local Companion v${next.capabilities?.version ?? "1.0"}`, "success");
      } else if (next.state === "permission_denied") {
        toast("Izin Local Network Access ditolak oleh browser.", "error");
      } else {
        toast(next.lastError || "Companion belum merespons pada port 47821.", "warning");
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Local Companion Bridge (Opsi B)"
      subtitle="Penghubung perangkat keras lokal untuk USB MTP DJI RC, FleetSync LAN, & GCS Streamer"
      size="md"
      footer={
        <>
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleTestConnect()}
            className="tw-btn tw-btn-primary"
          >
            <RefreshCw size={14} className={checking ? "animate-spin" : ""} />
            <span>{checking ? "Menghubungkan..." : "Uji & Hubungkan Companion"}</span>
          </button>
          <button type="button" onClick={closeModal} className="tw-btn">
            Tutup
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div
          className={`p-3 rounded-xl border flex items-start gap-2.5 ${
            connected
              ? "bg-[var(--success-soft)] border-[var(--success-border)] text-[var(--success)]"
              : c.state === "permission_denied"
                ? "bg-[var(--danger-soft)] border-[var(--danger-border)] text-[var(--danger)]"
                : "bg-[var(--panel-2)] border-[var(--border)] text-[var(--text)]"
          }`}
        >
          {connected ? (
            <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
          ) : c.state === "permission_denied" ? (
            <ShieldAlert size={16} className="shrink-0 mt-0.5" />
          ) : (
            <Cable size={16} className="shrink-0 mt-0.5 text-[var(--accent)]" />
          )}
          <div className="space-y-1">
            <div className="font-semibold">
              {connected
                ? `Terhubung ke Companion (${c.capabilities?.platform ?? "desktop"})`
                : c.state === "permission_denied"
                  ? "Izin Loopback / Local Network Access Ditolak"
                  : "Local Companion Tidak Terdeteksi (Opsional)"}
            </div>
            <div className="text-[11px] opacity-85">
              Status LNA Browser: <span className="font-mono-num font-bold">{c.lnaPermission ?? "unknown"}</span>
              {c.lastError ? ` · ${c.lastError}` : ""}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-[var(--text-muted)] mb-1">
            Alamat Loopback Bridge (HTTP/CORS + targetAddressSpace: loopback)
          </label>
          <div className="flex gap-2">
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="tw-input font-mono-num"
            />
            <button
              type="button"
              onClick={() => setUrl(DEFAULT_COMPANION_URL)}
              className="tw-btn"
            >
              Reset Default
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="p-2.5 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <Usb size={13} className="text-[var(--accent)]" /> USB MTP WAL
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Status: {c.capabilities?.mtp ? "Aktif" : "Menunggu Companion"}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <Wifi size={13} className="text-[var(--accent)]" /> FleetSync LAN
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Status: {c.capabilities?.fleetsync ? "Aktif (45454/45455)" : "Menunggu Companion"}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <Radio size={13} className="text-[var(--accent)]" /> GCS Streamer
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Status: {c.capabilities?.streamer ? "Aktif (H.264/265)" : "Menunggu Companion"}
            </div>
          </div>
        </div>

        <p className="text-[11px] text-[var(--text-muted)] m-0 leading-relaxed">
          Seluruh perencanaan fotogrametri (grid, koridor, kontur, DEM GeoTIFF lokal, dan kompilasi
          WPML KMZ) berjalan 100% di browser tanpa perlu Companion. Gunakan Companion khusus saat
          ingin menyuntikkan KMZ via kabel USB MTP ke remote DJI atau melakukan relay video GCS.
        </p>
      </div>
    </Modal>
  );
}

import { Cable, FileUp, Laptop, Radio, RefreshCw, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { buildMissionKmzFiles } from "../../lib/kmzExport";
import { companionClient } from "../../platform/companion";
import { pickFilesFromBrowser } from "../../platform/files";
import { useApp } from "../../store/AppContext";
import type { FleetPeer } from "../../types";
import { Modal } from "../ui";

interface QueuedKmz {
  filename: string;
  bytes: Uint8Array;
}

export function FleetSyncModal() {
  const { state, openModal, closeModal, refreshCompanionStatus, toast } = useApp();
  const open = state.modal === "fleetSync";
  const companionReady = state.companion.state === "connected";

  const [deviceName, setDeviceName] = useState("TW-Mapper-Web");
  const [peers, setPeers] = useState<FleetPeer[]>([]);
  const [manualIp, setManualIp] = useState("");
  const [manualPort, setManualPort] = useState(45455);
  const [queue, setQueue] = useState<QueuedKmz[]>([]);
  const [scanning, setScanning] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (state.waypoints.length > 0) {
      void buildMissionKmzFiles(state)
        .then((files) => setQueue(files.map((f) => ({ filename: f.filename, bytes: f.bytes }))))
        .catch(() => setQueue([]));
    } else {
      setQueue([]);
    }
    if (companionReady) {
      void companionClient.fleetsyncGetDeviceName().then((r) => setDeviceName(r.name)).catch(() => {});
      void companionClient.fleetsyncGetPeers().then(setPeers).catch(() => {});
    }
  }, [open, companionReady, state]);

  const handleScan = async () => {
    setScanning(true);
    try {
      const list = await companionClient.fleetsyncStartScan();
      setPeers(list);
      toast(
        list.length > 0
          ? `Ditemukan ${list.length} perangkat FleetSync aktif.`
          : "Belum ada peer FleetSync lain di LAN.",
        "info",
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "warning");
    } finally {
      setScanning(false);
    }
  };

  const handleAddLocalKmz = async () => {
    const picked = await pickFilesFromBrowser(".kmz", true);
    if (picked.length === 0) return;
    setQueue((prev) => [
      ...prev,
      ...picked.map((p) => ({ filename: p.name, bytes: new Uint8Array(p.buffer) })),
    ]);
  };

  const sendToTarget = async (ip: string, port: number, targetLabel: string) => {
    if (queue.length === 0) {
      toast("Tidak ada berkas KMZ dalam antrean kirim.", "warning");
      return;
    }
    setSending(true);
    try {
      for (const item of queue) {
        await companionClient.fleetsyncSendMission({
          peerIp: ip,
          peerPort: port,
          filename: item.filename,
          bytes: Array.from(item.bytes),
        });
      }
      toast(`${queue.length} file KMZ berhasil dikirim ke ${targetLabel}.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="FleetSync LAN (Transfer Nirkabel Antar Pilot)"
      subtitle="Kirim misi KMZ melalui UDP Broadcast & TCP Port 45455 via Local Companion"
      size="md"
      footer={
        <button type="button" onClick={closeModal} className="tw-btn">
          Tutup
        </button>
      }
    >
      <div className="space-y-4 text-xs">
        {!companionReady ? (
          <div className="p-4 rounded-xl bg-[var(--panel-2)] border border-[var(--border-strong)] space-y-3">
            <div className="flex items-start gap-2.5">
              <Cable size={18} className="text-[var(--warning)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-display font-bold text-sm">
                  Local Companion Diperlukan untuk UDP/TCP LAN
                </div>
                <p className="m-0 text-[var(--text-muted)] leading-relaxed">
                  Browser web dibatasi dari raw UDP socket (45454) & TCP listener (45455). Jalankan
                  TW Local Companion untuk bertukar file KMZ secara nirkabel dengan Android DJI Fly
                  atau TW Mapper Desktop lain di jaringan Wi-Fi yang sama.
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
                Detail Pengaturan
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                className="tw-input"
                placeholder="Nama identitas perangkat ini"
              />
              <button
                type="button"
                onClick={() => {
                  void companionClient
                    .fleetsyncSetDeviceName(deviceName)
                    .then(() => toast("Nama perangkat FleetSync disimpan.", "success"));
                }}
                className="tw-btn"
              >
                Simpan Nama
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5">
                  <Radio size={14} className="text-[var(--accent)]" /> Perangkat Ditemukan di LAN ({peers.length})
                </span>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => void handleScan()}
                  className="tw-btn py-1 px-2 text-[11px]"
                >
                  <RefreshCw size={12} className={scanning ? "animate-spin" : ""} /> Pindai Jaringan
                </button>
              </div>
              {peers.map((peer) => (
                <div
                  key={peer.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--panel-solid)] border border-[var(--border)]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Laptop size={14} className="text-[var(--accent)] shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{peer.name}</div>
                      <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                        {peer.ip}:{peer.port}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={sending || queue.length === 0}
                    onClick={() => void sendToTarget(peer.ip, peer.port, peer.name)}
                    className="tw-btn tw-btn-primary py-1 px-2.5 text-[11px]"
                  >
                    <Send size={12} /> Kirim ({queue.length})
                  </button>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-2">
              <div className="font-semibold text-[var(--text-muted)]">Target IP Manual</div>
              <div className="grid grid-cols-[1fr_92px_auto] gap-2">
                <input
                  type="text"
                  value={manualIp}
                  onChange={(e) => setManualIp(e.target.value)}
                  placeholder="192.168.1.42"
                  className="tw-input font-mono-num"
                />
                <input
                  type="number"
                  value={manualPort}
                  onChange={(e) => setManualPort(Number(e.target.value))}
                  className="tw-input font-mono-num"
                />
                <button
                  type="button"
                  disabled={sending || !manualIp.trim() || queue.length === 0}
                  onClick={() => void sendToTarget(manualIp.trim(), manualPort, manualIp.trim())}
                  className="tw-btn tw-btn-primary"
                >
                  <Send size={13} /> Kirim
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="p-3 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--text-muted)]">Antrean Berkas KMZ ({queue.length})</span>
            <button
              type="button"
              onClick={() => void handleAddLocalKmz()}
              className="tw-btn py-1 px-2 text-[11px]"
            >
              <FileUp size={12} /> Tambah .KMZ
            </button>
          </div>
          {queue.map((f, i) => (
            <div key={i} className="flex justify-between font-mono-num text-[11px]">
              <span className="truncate">{f.filename}</span>
              <span className="text-[var(--text-muted)]">{(f.bytes.byteLength / 1024).toFixed(1)} KB</span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

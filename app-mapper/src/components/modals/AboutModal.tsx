import { Cpu, Globe, ShieldCheck } from "lucide-react";
import logoImg from "../../assets/logo.png";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

export function AboutModal() {
  const { state, closeModal } = useApp();
  const open = state.modal === "about";

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Tentang TW Mapper Web"
      subtitle="Aerial Photogrammetry & DJI WPML Mission Planner — Versi Web Client-Side"
      size="sm"
      footer={
        <>
          <a href="../index.html" className="tw-btn no-underline">
            <Globe size={13} /> Portal WanDrone
          </a>
          <button type="button" onClick={closeModal} className="tw-btn tw-btn-primary">
            Tutup
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs leading-relaxed">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-[var(--panel-2)] border border-[var(--border)]">
          <img src={logoImg} alt="TW Mapper Web" className="w-11 h-11 rounded-lg object-contain" />
          <div>
            <div className="font-display font-bold text-base">TW MAPPER WEB v1.0</div>
            <div className="text-[var(--text-muted)]">
              Ekosistem WanDrone · Kompatibel DJI Fly Waypoint KMZ (WPML)
            </div>
          </div>
        </div>

        <div className="space-y-2 text-[var(--text-muted)]">
          <div className="flex items-start gap-2">
            <Cpu size={14} className="text-[var(--accent)] shrink-0 mt-0.5" />
            <span>
              <strong>100% Client-Side Engine (Web Worker):</strong> Generasi grid fotogrametri,
              rute koridor berbelok mulus, clipping NFZ, kontur topografi Marching Squares, dan
              pengemasan arsip KMZ dijalankan langsung di browser Anda.
            </span>
          </div>
          <div className="flex items-start gap-2">
            <ShieldCheck size={14} className="text-[var(--accent)] shrink-0 mt-0.5" />
            <span>
              <strong>Offline-Ready Storage:</strong> Project misi dan cache peta satelit/OSM
              tersimpan aman di IndexedDB perangkat Anda, dengan opsional{" "}
              <em>Local Companion Bridge</em> untuk USB MTP & FleetSync LAN.
            </span>
          </div>
        </div>
      </div>
    </Modal>
  );
}

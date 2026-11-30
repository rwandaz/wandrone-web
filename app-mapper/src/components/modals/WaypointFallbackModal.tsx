import { AlertTriangle, Check, Layers, Timer } from "lucide-react";
import { snapToTimeShootPreset } from "../../engine/drones";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

export function WaypointFallbackModal() {
  const { state, setParams, patch, closeModal, toast } = useApp();
  const open = state.modal === "wpFallback";
  const count = state.waypoints.length;
  const recommendedSplits = Math.max(2, Math.min(8, Math.ceil(count / 45)));
  const presetSec = snapToTimeShootPreset(state.params.time_interval ?? 2.0);

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title={`Peringatan Jumlah Waypoint (${count} WP)`}
      subtitle="Batas ideal pengendali DJI adalah <= 50 WP agar remote tidak lag atau panas berlebih"
      size="sm"
      footer={
        <button
          type="button"
          onClick={() => {
            patch({ wpWarningDismissed: true });
            closeModal();
          }}
          className="tw-btn"
        >
          Tetap Lanjutkan ({count} WP)
        </button>
      }
    >
      <div className="space-y-3 text-xs">
        <div className="p-3 rounded-lg bg-[#2C1B05] border border-[var(--warning-border)] text-[#FDE68A] flex items-start gap-2.5">
          <AlertTriangle size={16} className="text-[var(--warning)] shrink-0 mt-0.5" />
          <span>
            Misi saat ini menghasilkan <strong>{count} waypoint</strong>. Gunakan salah satu solusi
            berikut untuk memangkas beban memori DJI Fly RC:
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            setParams({ trigger_mode: "time_shoot", time_interval: presetSec });
            closeModal();
            toast(`Dialihkan ke Mode Time Shoot (${presetSec}s).`, "success");
          }}
          className="w-full p-3 rounded-lg bg-[var(--panel-2)] border border-[var(--accent-border)] hover:border-[var(--accent)] text-left flex items-start gap-3 cursor-pointer"
        >
          <Timer size={18} className="text-[var(--accent)] shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-[var(--text)]">
              1. Beralih ke Mode Time Shoot ({presetSec}s)
            </div>
            <div className="text-[var(--text-muted)] mt-0.5">
              Waypoint hanya dibuat pada titik belokan jalur, pemotretan berjalan otomatis tiap{" "}
              {presetSec}s.
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            patch({ splitCount: recommendedSplits, autoSplitByBattery: false });
            closeModal();
            toast(`Misi dibagi menjadi ${recommendedSplits} sub-misi.`, "info");
          }}
          className="w-full p-3 rounded-lg bg-[var(--panel-2)] border border-[var(--border-strong)] hover:border-[var(--success)] text-left flex items-start gap-3 cursor-pointer"
        >
          <Layers size={18} className="text-[var(--success)] shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-[var(--text)]">
              2. Bagi Menjadi {recommendedSplits} Sub-Misi Terpisah
            </div>
            <div className="text-[var(--text-muted)] mt-0.5">
              Memecah misi menjadi beberapa baterai agar masing-masing file KMZ tetap ringan.
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            patch({ wpWarningDismissed: true });
            closeModal();
          }}
          className="w-full p-2.5 rounded-lg bg-[var(--panel-solid)] border border-[var(--border-strong)] text-left flex items-center gap-2 text-[var(--text-muted)] cursor-pointer"
        >
          <Check size={14} /> 3. Abaikan &amp; gunakan rute saat ini
        </button>
      </div>
    </Modal>
  );
}

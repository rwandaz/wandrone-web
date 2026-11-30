import { AlertOctagon, Layers, Trash2 } from "lucide-react";
import { AREA_TOO_LARGE_HA, AREA_TOO_LARGE_WP } from "../../engine/drones";
import { formatArea } from "../../lib/format";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

export function AreaTooLargeModal() {
  const { state, patch, clearArea, closeModal } = useApp();
  const open = state.modal === "areaTooLarge";
  const ha = state.metrics?.area ?? 0;
  const wpCount = state.waypoints.length;

  return (
    <Modal
      open={open}
      onClose={() => {
        patch({ areaTooLargeDismissed: true });
        closeModal();
      }}
      title="Peringatan Area Terlalu Luas"
      subtitle={`Batas disarankan: <= ${AREA_TOO_LARGE_HA} Ha atau <= ${AREA_TOO_LARGE_WP} Waypoint`}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              clearArea();
              closeModal();
            }}
            className="tw-btn tw-btn-danger"
          >
            <Trash2 size={13} /> Bersihkan Area
          </button>
          <button
            type="button"
            onClick={() => {
              patch({ areaTooLargeDismissed: true, multiAreaPanelOpen: true });
              closeModal();
            }}
            className="tw-btn tw-btn-primary"
          >
            <Layers size={13} /> Pecah Multi-Blok / Lanjutkan
          </button>
        </>
      }
    >
      <div className="space-y-3 text-xs">
        <div className="p-3 rounded-lg bg-[#2E0F14] border border-[var(--danger-border)] text-[#FEE2E2] flex items-start gap-2.5">
          <AlertOctagon size={18} className="text-[var(--danger)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold">
              Beban Misi Ekstrem ({formatArea(ha)} · {wpCount} WP)
            </div>
            <p className="m-0 leading-relaxed opacity-90">
              Menjalankan area tunggal melebihi {AREA_TOO_LARGE_HA} Ha atau {AREA_TOO_LARGE_WP}{" "}
              waypoint berisiko membebani memori DJI RC, kalkulasi DEM, serta waktu ekspor KMZ.
            </p>
          </div>
        </div>
        <ul className="m-0 pl-4 space-y-1 text-[var(--text-muted)]">
          <li>Bagi area menjadi beberapa blok poligon kecil via panel <strong>BLOK</strong>.</li>
          <li>Naikkan ketinggian terbang (AGL) atau gunakan mode <strong>Time Shoot</strong>.</li>
        </ul>
      </div>
    </Modal>
  );
}

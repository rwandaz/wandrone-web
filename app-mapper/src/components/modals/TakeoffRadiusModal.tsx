import { Navigation } from "lucide-react";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

export function TakeoffRadiusModal() {
  const { state, patch, closeModal } = useApp();
  const open = state.modal === "takeoffRadius";

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Radius Lahan Aman Takeoff (H)"
      subtitle="Lingkaran keamanan pendaratan drone ditampilkan di sekitar pin Takeoff"
      size="sm"
      footer={
        <button type="button" onClick={closeModal} className="tw-btn tw-btn-primary">
          Selesai
        </button>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="tw-card p-3 flex items-center justify-between">
          <span className="flex items-center gap-2 font-semibold text-[var(--text)]">
            <Navigation size={15} className="text-[var(--success)]" />
            Diameter / Radius Ring (m)
          </span>
          <span className="font-mono-num text-base font-bold text-[var(--success)]">
            {state.takeoffRadiusM} m
          </span>
        </div>

        <input
          type="range"
          min={5}
          max={50}
          step={1}
          value={state.takeoffRadiusM}
          onChange={(e) => patch({ takeoffRadiusM: Number(e.target.value) })}
          className="tw-slider"
        />

        <div className="grid grid-cols-4 gap-2">
          {[10, 15, 25, 35].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => patch({ takeoffRadiusM: r })}
              className={`tw-btn font-mono-num ${
                state.takeoffRadiusM === r ? "tw-btn-emerald" : ""
              }`}
            >
              {r} m
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

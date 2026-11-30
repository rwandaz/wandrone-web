import { AlertTriangle, Gauge, Timer } from "lucide-react";
import { calculatePhotogrammetryStats } from "../../engine/drones";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

export function WhySpeedClampedModal() {
  const { state, setParams, setExportParams, closeModal, toast } = useApp();
  const open = state.modal === "whySpeedClamped";

  const stats = calculatePhotogrammetryStats({
    drone: state.params.drone,
    alt: state.params.alt,
    side: state.params.side,
    front: state.params.front,
    speed: state.exportParams.speed,
    cameraMode: state.params.camera_mode,
    customSensor: {
      sensorWidthMm: state.params.custom_sensor_width_mm,
      sensorHeightMm: state.params.custom_sensor_height_mm,
      focalLengthMm: state.params.custom_focal_length_mm,
      imageWidthPx: state.params.custom_image_width_px,
    },
  });

  const safeSpeed = Math.max(2, Math.min(20, stats.vSafeMaxMps));

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Mengapa Kecepatan Dibatasi?"
      subtitle="Menjaga keutuhan frontlap dan mencegah gagal jepret kamera"
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              setExportParams({ speed: Math.floor(safeSpeed * 10) / 10 });
              closeModal();
              toast(`Kecepatan disesuaikan ke ${safeSpeed.toFixed(1)} m/s.`, "info");
            }}
            className="tw-btn"
          >
            <Gauge size={14} />
            <span>Ikuti Batas Aman ({safeSpeed.toFixed(1)} m/s)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setParams({ trigger_mode: "time_shoot", time_interval: 2 });
              closeModal();
              toast("Mode shutter diubah ke Time Shoot (interval 2 dtk).", "success");
            }}
            className="tw-btn tw-btn-primary"
          >
            <Timer size={14} />
            <span>Beralih ke Time Shoot</span>
          </button>
        </>
      }
    >
      <div className="space-y-3 text-xs leading-relaxed">
        <div className="p-3 rounded-xl bg-[var(--warning-soft)] border border-[var(--warning-border)] flex items-start gap-2.5 text-[var(--warning)]">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <p className="m-0">
            Pada mode <strong>Trigger Waypoint (Frontlap)</strong>, jarak antar-titik foto Anda adalah{" "}
            <strong className="font-mono-num">{stats.frontSpacingM.toFixed(1)} m</strong>. Karena sensor
            membutuhkan jeda minimal{" "}
            <strong className="font-mono-num">{stats.minShutterSec.toFixed(1)} detik</strong> per jepretan,
            kecepatan efektif dibatasi maksimal{" "}
            <strong className="font-mono-num">{safeSpeed.toFixed(1)} m/s</strong>.
          </p>
        </div>

        <p className="text-[var(--text-muted)] m-0">
          Jika drone dipaksa melaju lebih cepat dari batas tersebut, kamera berisiko melewatkan frame
          sehingga menimbulkan lubang (*gap*) pada orthomosaic. Gunakan{" "}
          <strong>Time Shoot</strong> jika ingin terbang lebih cepat atau kurangi Frontlap/naikkan ketinggian.
        </p>
      </div>
    </Modal>
  );
}

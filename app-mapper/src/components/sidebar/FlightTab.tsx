import { HelpCircle, Lock, RotateCw } from "lucide-react";
import { calculatePhotogrammetryStats } from "../../engine/drones";
import { useT } from "../../lib/useI18n";
import { useApp } from "../../store/AppContext";

export function FlightTab() {
  const { state, setParams, setExportParams, setActiveTab, openModal } = useApp();
  const t = useT();
  const isCorridor = state.drawMode === "corridor";
  const isOrbit = state.drawMode === "orbit";
  const isTimeShoot = state.params.trigger_mode === "time_shoot";

  const stats = calculatePhotogrammetryStats({
    drone: state.params.drone,
    alt: state.params.alt,
    side: state.params.side,
    front: state.params.front,
    speed: state.exportParams.speed,
    cameraMode: state.params.camera_mode,
    triggerMode: state.params.trigger_mode,
    timeIntervalSec: state.params.time_interval,
    gimbalPitchDeg: state.params.gimbal_pitch ?? state.exportParams.gimbal_pitch,
    customSensor: {
      sensorWidthMm: state.params.custom_sensor_width_mm,
      sensorHeightMm: state.params.custom_sensor_height_mm,
      focalLengthMm: state.params.custom_focal_length_mm,
      imageWidthPx: state.params.custom_image_width_px,
      minShutterSec: state.params.custom_min_shutter_sec,
    },
  });

  const vSafeMax = Math.max(1.0, stats.vSafeMaxMps);
  const hwCap = Math.max(2, stats.maxHardwareSpeedMps);
  const isClamped = !isTimeShoot && state.exportParams.speed > vSafeMax;
  const effectiveSpeed = isClamped ? vSafeMax : state.exportParams.speed;

  if (isOrbit) {
    return (
      <div className="tw-card p-3 space-y-2.5 text-xs">
        <div className="flex items-center gap-2 font-bold text-[#F59E0B]">
          <Lock size={14} />
          <span>Mode Orbit 3D Aktif</span>
        </div>
        <p className="text-[11px] text-[var(--text-muted)] m-0 leading-relaxed">
          Parameter terbang misi Orbit 3D (ketinggian bawah/atas struktur, radius standar, jumlah putaran, dan kecepatan keliling) diatur langsung di Tab Orbit 3D.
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

  return (
    <div className="space-y-3">
      {/* Altitude & Speed */}
      <section className="tw-card p-3 space-y-3">
        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="font-medium text-[var(--text-muted)]">{t("alt")} (AGL)</span>
            <span className="font-mono-num font-bold text-[var(--accent)]">
              {state.params.alt} m
            </span>
          </div>
          <input
            type="range"
            min={30}
            max={500}
            step={5}
            value={state.params.alt}
            onChange={(e) => setParams({ alt: Number(e.target.value) })}
            className="tw-slider"
          />
        </div>

        <div>
          <div className="flex justify-between items-center text-xs mb-1">
            <span className="font-medium text-[var(--text-muted)]">{t("speed")}</span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-num font-bold text-[var(--text)]">
                {effectiveSpeed.toFixed(1)} m/s
              </span>
              {isClamped ? (
                <button
                  type="button"
                  onClick={() => openModal("whySpeedClamped")}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--warning-soft)] text-[var(--warning)] text-[10px] font-semibold cursor-pointer"
                  title="Kecepatan dibatasi demi jeda shutter kamera"
                >
                  <HelpCircle size={11} />
                  Vsafe ≤ {vSafeMax.toFixed(1)}
                </button>
              ) : null}
            </div>
          </div>
          <input
            type="range"
            min={1}
            max={hwCap}
            step={0.5}
            value={Math.min(hwCap, state.exportParams.speed)}
            onChange={(e) => {
              const raw = Number(e.target.value);
              setExportParams({ speed: !isTimeShoot && raw > vSafeMax ? vSafeMax : raw });
            }}
            className="tw-slider"
          />
        </div>
      </section>

      {/* Polygon Path Settings or Corridor Lock Notice */}
      {isCorridor ? (
        <section className="tw-card p-3 space-y-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#38BDF8]">
            <Lock size={14} />
            <span>Pola Lintasan Koridor Aktif</span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] m-0 leading-relaxed">
            Pada Mode Koridor, jalur terbang mengikuti garis tengah dari Start ke End. Pengaturan lebar koridor, sidelap, dan overshoot tersedia di Tab Koridor.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab("corridor")}
            className="w-full tw-btn tw-btn-primary text-xs"
          >
            Buka Tab Koridor
          </button>
        </section>
      ) : (
        <section className="tw-card p-3 space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setParams({ path_mode: "efficient" })}
              className={`tw-btn text-xs ${
                state.params.path_mode === "efficient" ? "tw-btn-primary" : ""
              }`}
            >
              {t("pathEfficient")}
            </button>
            <button
              type="button"
              onClick={() => setParams({ path_mode: "manual" })}
              className={`tw-btn text-xs ${
                state.params.path_mode !== "efficient" ? "tw-btn-primary" : ""
              }`}
            >
              Rotasi Manual
            </button>
          </div>

          {state.params.path_mode === "efficient" ? (
            <div className="grid grid-cols-4 gap-1">
              {[1, 2, 3, 4].map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setParams({ path_side: side })}
                  className={`py-1.5 rounded-[5px] text-xs font-medium cursor-pointer ${
                    state.params.path_side === side
                      ? "bg-[#0284C7] text-white font-bold"
                      : "bg-[var(--panel-card-dim)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  Sisi {side}
                </button>
              ))}
            </div>
          ) : (
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--text-muted)] flex items-center gap-1">
                  <RotateCw size={12} /> {t("rotation")}
                </span>
                <span className="font-mono-num font-bold">{state.params.rotation}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={355}
                step={5}
                value={state.params.rotation}
                onChange={(e) => setParams({ rotation: Number(e.target.value) })}
                className="tw-slider"
              />
            </div>
          )}

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-[var(--text-muted)]">{t("overshoot")}</span>
              <span className="font-mono-num font-bold">{state.params.overshoot} m</span>
            </div>
            <input
              type="range"
              min={0}
              max={30}
              step={2}
              value={state.params.overshoot}
              onChange={(e) => setParams({ overshoot: Number(e.target.value) })}
              className="tw-slider"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() =>
                setParams({ start_point: state.params.start_point === "A" ? "B" : "A" })
              }
              className="tw-btn text-xs bg-[var(--panel-card-dim)]"
            >
              Start: {state.params.start_point}
            </button>
            <button
              type="button"
              onClick={() => setParams({ zigzag_mirror: !state.params.zigzag_mirror })}
              className={`tw-btn text-xs ${
                state.params.zigzag_mirror ? "tw-btn-primary" : "bg-[var(--panel-card-dim)]"
              }`}
            >
              Mirror: {state.params.zigzag_mirror ? "ON" : "OFF"}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setParams({ mode_3d: !state.params.mode_3d })}
            className={`w-full tw-btn text-xs ${state.params.mode_3d ? "tw-btn-primary" : ""}`}
          >
            {state.params.mode_3d ? t("mode3D") : t("mode2D")}
          </button>
        </section>
      )}
    </div>
  );
}

import { AlertCircle, Camera, HelpCircle, Plus, Settings2, Timer, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  calculateEquivalentFrontlap,
  calculateEquivalentTimeInterval,
  calculatePhotogrammetryStats,
  DRONE_SENSOR_SPECS,
  DRONES,
  getGsdScaleLabel,
  isStandardTimeShootPreset,
  snapToTimeShootPreset,
  TIME_SHOOT_PRESETS,
} from "../../engine/drones";
import {
  deleteCustomCameraProfile,
  loadCustomCameraProfiles,
  registerCustomProfilesToDomain,
  saveCustomCameraProfile,
  type CustomCameraProfile,
} from "../../lib/customCamera";
import { useT } from "../../lib/useI18n";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

export function CameraTab() {
  const { state, setParams, setExportParams, setActiveTab, openModal, toast } = useApp();
  const t = useT();
  const isCorridor = state.drawMode === "corridor";
  const isOrbit = state.drawMode === "orbit";
  const isTimeShoot = state.params.trigger_mode === "time_shoot";

  const [customProfiles, setCustomProfiles] = useState<CustomCameraProfile[]>(() => {
    registerCustomProfilesToDomain();
    return loadCustomCameraProfiles();
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomCameraProfile>({
    key: "",
    name: "Kamera Kustom",
    sensorWidthMm: 23.5,
    sensorHeightMm: 15.6,
    focalLengthMm: 16.0,
    imageWidthPx: 6000,
    imageHeightPx: 4000,
    minShutterSec: 2.0,
    avgPhotoSizeMb: 12.0,
  });

  const activeSpec = DRONE_SENSOR_SPECS[state.params.drone] ?? DRONE_SENSOR_SPECS.mavic3pro;
  const effGimbal = isOrbit
    ? (state.params.orbit_gimbal_pitch ?? -35)
    : (state.params.gimbal_pitch ?? state.exportParams.gimbal_pitch);

  const stats = calculatePhotogrammetryStats({
    drone: state.params.drone,
    alt: state.params.alt,
    side: state.params.side,
    front: state.params.front,
    speed: state.exportParams.speed,
    cameraMode: state.params.camera_mode,
    triggerMode: state.params.trigger_mode,
    timeIntervalSec: state.params.time_interval,
    gimbalPitchDeg: effGimbal,
    customSensor: {
      sensorWidthMm: state.params.custom_sensor_width_mm,
      sensorHeightMm: state.params.custom_sensor_height_mm,
      focalLengthMm: state.params.custom_focal_length_mm,
      imageWidthPx: state.params.custom_image_width_px,
      minShutterSec: state.params.custom_min_shutter_sec,
    },
  });
  const scaleInfo = getGsdScaleLabel(stats.gsdCmPerPx);
  const totalPhotos = state.metrics?.photos ?? 0;
  const estStorageMb = totalPhotos * stats.avgPhotoSizeMb;

  const vSafeMax = Math.max(1.0, stats.vSafeMaxMps);
  const effectiveSpeed =
    !isTimeShoot && state.exportParams.speed > vSafeMax ? vSafeMax : state.exportParams.speed;
  const intervalSec = state.params.time_interval ?? 2;
  const equivFrontlap = calculateEquivalentFrontlap(
    intervalSec,
    state.exportParams.speed,
    stats.footprintHeightM,
  );
  const equivInterval = calculateEquivalentTimeInterval(
    state.params.front,
    effectiveSpeed,
    stats.footprintHeightM,
  );

  const handleSelectDrone = (droneKey: string) => {
    const custom = customProfiles.find((c) => c.key === droneKey);
    if (custom) {
      const footprintMult = custom.sensorWidthMm / Math.max(1, custom.focalLengthMm);
      setParams({
        drone: droneKey,
        camera_mode: "mode1",
        custom_footprint_mult: footprintMult,
        custom_sensor_width_mm: custom.sensorWidthMm,
        custom_sensor_height_mm: custom.sensorHeightMm,
        custom_focal_length_mm: custom.focalLengthMm,
        custom_image_width_px: custom.imageWidthPx,
        custom_image_height_px: custom.imageHeightPx,
        custom_min_shutter_sec: custom.minShutterSec,
        custom_max_speed_ms: custom.maxFlightSpeedMs,
      });
    } else {
      setParams({
        drone: droneKey,
        camera_mode: "mode1",
        custom_footprint_mult: undefined,
        custom_sensor_width_mm: undefined,
        custom_sensor_height_mm: undefined,
        custom_focal_length_mm: undefined,
        custom_image_width_px: undefined,
        custom_image_height_px: undefined,
        custom_min_shutter_sec: undefined,
        custom_max_speed_ms: undefined,
      });
    }
    setExportParams({ drone_key: droneKey });
  };

  const openNewCustom = () => {
    setEditing({
      key: `custom_${Date.now()}`,
      name: "Sony A6000 / Mapping Cam",
      sensorWidthMm: 23.5,
      sensorHeightMm: 15.6,
      focalLengthMm: 16.0,
      imageWidthPx: 6000,
      imageHeightPx: 4000,
      minShutterSec: 2.0,
      avgPhotoSizeMb: 14.0,
    });
    setModalOpen(true);
  };

  const handleSaveCustom = () => {
    if (!editing.name.trim()) {
      toast("Nama profil kamera tidak boleh kosong.", "warning");
      return;
    }
    saveCustomCameraProfile(editing);
    setCustomProfiles(loadCustomCameraProfiles());
    handleSelectDrone(editing.key);
    setModalOpen(false);
    toast(`Profil kamera "${editing.name}" disimpan.`, "success");
  };

  const handleDeleteCustom = (key: string) => {
    deleteCustomCameraProfile(key);
    setCustomProfiles(loadCustomCameraProfiles());
    if (state.params.drone === key) {
      handleSelectDrone("mavic3pro");
    }
    toast("Profil kamera kustom dihapus.", "info");
  };

  return (
    <div className="space-y-3">
      {/* 1. Pilihan Wahana Drone & Kamera Kustom */}
      <section className="tw-card p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="drone-select"
            className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider"
          >
            {t("droneType")}
          </label>
          <button
            type="button"
            onClick={openNewCustom}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline bg-transparent border-0 cursor-pointer"
          >
            <Plus size={12} />
            Kamera Kustom
          </button>
        </div>

        <select
          id="drone-select"
          value={state.params.drone}
          onChange={(e) => handleSelectDrone(e.target.value)}
          className="tw-input"
        >
          <optgroup label="Preset Resmi DJI">
            {DRONES.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </optgroup>
          {customProfiles.length > 0 ? (
            <optgroup label="Profil Kamera Kustom">
              {customProfiles.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>

        {customProfiles.some((c) => c.key === state.params.drone) ? (
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-[6px] bg-[var(--panel-card-dim)] text-xs">
            <span className="text-[var(--text-muted)] truncate">Profil kustom aktif</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const found = customProfiles.find((c) => c.key === state.params.drone);
                  if (found) {
                    setEditing(found);
                    setModalOpen(true);
                  }
                }}
                className="text-[var(--accent)] hover:underline bg-transparent border-0 cursor-pointer flex items-center gap-1"
              >
                <Settings2 size={12} /> Edit
              </button>
              <button
                type="button"
                onClick={() => handleDeleteCustom(state.params.drone)}
                className="text-[var(--danger)] hover:underline bg-transparent border-0 cursor-pointer flex items-center gap-1"
              >
                <Trash2 size={12} /> Hapus
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* 2. Mode Resolusi Sensor */}
      {activeSpec.resolutionModes && activeSpec.resolutionModes.length > 0 ? (
        <section className="tw-card p-3 space-y-2">
          <div className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">
            Mode Resolusi Sensor
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {activeSpec.resolutionModes.map((mode) => {
              const selected = (state.params.camera_mode ?? "mode1") === mode.key;
              return (
                <button
                  key={mode.key}
                  type="button"
                  onClick={() => setParams({ camera_mode: mode.key })}
                  className={`p-2 rounded-[6px] text-left transition-colors cursor-pointer ${
                    selected
                      ? "bg-[#0284C7] text-white"
                      : "bg-[var(--panel-card-dim)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  <div className="font-semibold text-[11.5px] leading-tight">{mode.label}</div>
                  <div className="font-mono-num text-[10px] opacity-85 mt-1">
                    Shutter ≥ {mode.minShutterSec.toFixed(1)}s · {mode.avgPhotoSizeMb}MB
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 3. Trigger Mode & Overlaps (1:1 Mobile Sidebar Camera Tab) */}
      <section className="tw-card p-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">
            {t("triggerMode")}
          </span>
          {!isTimeShoot && state.exportParams.speed > vSafeMax ? (
            <button
              type="button"
              onClick={() => openModal("whySpeedClamped")}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--warning-soft)] text-[var(--warning)] text-[10px] font-semibold cursor-pointer"
            >
              <HelpCircle size={11} />
              Vsafe ≤ {vSafeMax.toFixed(1)} m/s
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setParams({ trigger_mode: "frontlap" })}
            className={`tw-btn text-xs ${!isTimeShoot ? "tw-btn-primary" : ""}`}
          >
            {t("triggerFrontlap")}
          </button>
          <button
            type="button"
            onClick={() => setParams({ trigger_mode: "time_shoot" })}
            className={`tw-btn text-xs ${isTimeShoot ? "tw-btn-primary" : ""}`}
          >
            <Timer size={13} />
            Interval Waktu
          </button>
        </div>

        {isOrbit ? (
          <div className="p-2.5 rounded-[6px] bg-[var(--panel-card-dim)] text-[11px] text-[var(--text-muted)] flex items-center justify-between gap-2">
            <span>Overlap &amp; titik foto Orbit 3D diatur pada tab Orbit 3D.</span>
            <button
              type="button"
              onClick={() => setActiveTab("orbit")}
              className="px-2 py-1 rounded bg-[#0284C7] text-white text-[10px] font-bold shrink-0 cursor-pointer"
            >
              Orbit 3D
            </button>
          </div>
        ) : (
          <>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--text-muted)]">{t("sideOverlap")}</span>
                <span className="font-mono-num font-bold text-[var(--accent)]">
                  {state.params.side}%
                </span>
              </div>
              <input
                type="range"
                min={30}
                max={90}
                step={5}
                value={state.params.side}
                onChange={(e) => setParams({ side: Number(e.target.value) })}
                className="tw-slider"
              />
            </div>

            {!isTimeShoot ? (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--text-muted)]">{t("frontOverlap")}</span>
                  <span className="font-mono-num font-bold text-[var(--accent)]">
                    {state.params.front}%
                  </span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={90}
                  step={5}
                  value={state.params.front}
                  onChange={(e) => setParams({ front: Number(e.target.value) })}
                  className="tw-slider"
                />
                <div className="text-[10.5px] text-[var(--text-muted)] font-mono-num mt-0.5">
                  {t("equivalentInterval", {
                    sec: equivInterval,
                    speed: effectiveSpeed.toFixed(1),
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>Preset Interval Kamera DJI:</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    step={0.5}
                    value={intervalSec}
                    onChange={(e) =>
                      setParams({ time_interval: Math.max(1, Number(e.target.value)) })
                    }
                    className="tw-input w-16 py-0.5 px-1.5 text-center font-mono-num text-[11px]"
                    aria-label="Interval Time Shoot (detik)"
                  />
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {TIME_SHOOT_PRESETS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setParams({ time_interval: sec })}
                      className={`py-1.5 rounded-[5px] text-xs font-mono-num font-semibold cursor-pointer ${
                        Math.abs(intervalSec - sec) < 0.05
                          ? "bg-[#00B4D8] text-[#04121C] font-extrabold"
                          : "bg-[var(--panel-card-dim)] text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
                {!isStandardTimeShootPreset(intervalSec) ? (
                  <div className="p-2 rounded-[6px] bg-[#2C1B05] text-[10.5px] text-[#FDE68A] space-y-1">
                    <div className="flex items-start gap-1.5">
                      <AlertCircle size={13} className="shrink-0 mt-0.5 text-[var(--warning)]" />
                      <span>{t("remotePresetWarningOutside", { sec: intervalSec })}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const snap = snapToTimeShootPreset(intervalSec);
                        setParams({ time_interval: snap });
                        toast(t("timeShootFallbackApplied", { preset: snap }), "info");
                      }}
                      className="text-[10.5px] font-bold text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Terapkan Preset Fallback ({snapToTimeShootPreset(intervalSec)}s)
                    </button>
                  </div>
                ) : null}
                <div className="flex items-center justify-between text-[11px] font-mono-num">
                  <span className="text-[var(--accent)]">
                    {t("equivalentFrontlap", {
                      pct: equivFrontlap,
                      speed: state.exportParams.speed,
                    })}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      equivFrontlap >= 70 && equivFrontlap <= 85
                        ? "bg-[var(--success-soft)] text-[var(--success)]"
                        : "bg-[var(--warning-soft)] text-[var(--warning)]"
                    }`}
                  >
                    {equivFrontlap < 70
                      ? "Renggang"
                      : equivFrontlap > 85
                        ? "Rapat"
                        : "Optimal"}
                  </span>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* 4. Kontrol Gimbal Pitch (1:1 Mobile Camera Tab) */}
      {!isOrbit ? (
        <section className="tw-card p-3 space-y-2.5">
          <div className="flex justify-between text-xs">
            <span className="font-bold text-[var(--text-muted)] uppercase tracking-wider">
              {t("gimbalPitch")}
            </span>
            <span className="font-mono-num font-bold text-[var(--accent)]">{effGimbal}°</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { label: "Nadir -90°", val: -90 },
              { label: "Oblique -60°", val: -60 },
              { label: "Fasad -45°", val: -45 },
            ].map((p) => (
              <button
                key={p.val}
                type="button"
                disabled={isCorridor && p.val !== -90}
                onClick={() => {
                  setParams({ gimbal_pitch: p.val });
                  setExportParams({ gimbal_pitch: p.val });
                }}
                className={`py-1.5 rounded-[5px] text-[11px] font-semibold cursor-pointer ${
                  effGimbal === p.val
                    ? "bg-[#0284C7] text-white font-bold"
                    : "bg-[var(--panel-card-dim)] text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {!isCorridor ? (
            <input
              type="range"
              min={-90}
              max={0}
              step={5}
              value={effGimbal}
              onChange={(e) => {
                const val = Number(e.target.value);
                setParams({ gimbal_pitch: val });
                setExportParams({ gimbal_pitch: val });
              }}
              className="tw-slider"
            />
          ) : null}
        </section>
      ) : null}

      {/* 5. Real-Time Photogrammetry GSD & Footprint Card */}
      <section className="tw-card p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera size={14} className="text-[var(--accent)]" />
            <span className="font-display font-bold text-xs tracking-wider uppercase">
              KALKULASI FOTOGRAMETRI
            </span>
          </div>
          <span
            className="px-2 py-0.5 rounded-[5px] font-mono-num text-[10.5px] font-bold bg-[var(--panel-card-dim)]"
            style={{ color: scaleInfo.color }}
          >
            Skala {scaleInfo.scale}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="p-2.5 rounded-[6px] bg-[var(--panel-card-dim)]">
            <div className="text-[10px] uppercase text-[var(--text-muted)]">
              GSD @ {state.params.alt}m
            </div>
            <div className="font-mono-num text-base font-bold text-[var(--accent)] mt-0.5">
              {stats.gsdCmPerPx.toFixed(2)} cm/px
            </div>
            <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
              {scaleInfo.standard}
            </div>
          </div>

          <div className="p-2.5 rounded-[6px] bg-[var(--panel-card-dim)]">
            <div className="text-[10px] uppercase text-[var(--text-muted)]">Tapak Tanah</div>
            <div className="font-mono-num text-[12.5px] font-bold text-[var(--text)] mt-0.5 whitespace-nowrap">
              {stats.footprintWidthM.toFixed(1)} × {stats.footprintHeightM.toFixed(1)} m
            </div>
            <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
              Jarak Jalur: {stats.sideSpacingM.toFixed(1)} m
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10.5px] font-mono-num text-[var(--text-muted)]">
          <div>
            Sensor: {activeSpec.sensorWidthMm}×{activeSpec.sensorHeightMm}mm
          </div>
          <div>Fokal: {activeSpec.focalLengthMm}mm</div>
          <div>
            Memori:{" "}
            {estStorageMb > 0
              ? `~${(estStorageMb / 1024).toFixed(2)} GB`
              : `${stats.avgPhotoSizeMb}MB/ft`}
          </div>
        </div>
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Profil Kamera Kustom"
        subtitle="Tersimpan persisten di browser (kompatibel TW Mapper)"
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="tw-btn">
              Batal
            </button>
            <button type="button" onClick={handleSaveCustom} className="tw-btn tw-btn-primary">
              Simpan Kamera
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="block mb-1 font-medium text-[var(--text-muted)]">
              Nama Kamera / Drone
            </label>
            <input
              type="text"
              className="tw-input"
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1 text-[var(--text-muted)]">Lebar Sensor (mm)</label>
              <input
                type="number"
                step="0.1"
                className="tw-input font-mono-num"
                value={editing.sensorWidthMm}
                onChange={(e) => setEditing({ ...editing, sensorWidthMm: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="block mb-1 text-[var(--text-muted)]">Tinggi Sensor (mm)</label>
              <input
                type="number"
                step="0.1"
                className="tw-input font-mono-num"
                value={editing.sensorHeightMm}
                onChange={(e) => setEditing({ ...editing, sensorHeightMm: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="block mb-1 text-[var(--text-muted)]">Focal Length (mm)</label>
              <input
                type="number"
                step="0.1"
                className="tw-input font-mono-num"
                value={editing.focalLengthMm}
                onChange={(e) => setEditing({ ...editing, focalLengthMm: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="block mb-1 text-[var(--text-muted)]">Jeda Shutter Min (dtk)</label>
              <input
                type="number"
                step="0.5"
                className="tw-input font-mono-num"
                value={editing.minShutterSec}
                onChange={(e) => setEditing({ ...editing, minShutterSec: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="block mb-1 text-[var(--text-muted)]">Resolusi Lebar (px)</label>
              <input
                type="number"
                className="tw-input font-mono-num"
                value={editing.imageWidthPx}
                onChange={(e) => setEditing({ ...editing, imageWidthPx: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="block mb-1 text-[var(--text-muted)]">Resolusi Tinggi (px)</label>
              <input
                type="number"
                className="tw-input font-mono-num"
                value={editing.imageHeightPx}
                onChange={(e) => setEditing({ ...editing, imageHeightPx: Number(e.target.value) })}
              />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

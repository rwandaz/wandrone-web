import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Orbit,
  Pentagon,
  Plane,
  Route,
  Square,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  calculatePhotogrammetryStats,
  DRONE_SENSOR_SPECS,
  DRONES,
} from "../../engine/drones";
import { emptyProjectPatch } from "../../lib/project";
import { useApp } from "../../store/AppContext";
import type { DrawMode } from "../../types";
import { Orbit3DMiniPreview } from "../Orbit3DInspectionView";
import { Modal } from "../ui";

export function CreateMissionModal() {
  const {
    state,
    patch,
    setParams,
    setExportParams,
    setDrawMode,
    openModal,
    closeModal,
    toast,
  } = useApp();
  const open = state.modal === "createMission";

  const [step, setStep] = useState(1);
  const [name, setName] = useState("Misi_Pemetaan");
  const [drone, setDrone] = useState(state.params.drone);
  const [cameraMode, setCameraMode] = useState(state.params.camera_mode ?? "mode1");
  const [drawMode, setLocalDrawMode] = useState<DrawMode>("poly");
  const [alt, setAlt] = useState(state.params.alt);
  const [orbitRadius, setOrbitRadius] = useState(state.params.orbit_radius ?? 20);
  const [orbitAltBottom, setOrbitAltBottom] = useState(state.params.orbit_alt_bottom ?? 15);
  const [orbitAltTop, setOrbitAltTop] = useState(state.params.orbit_alt_top ?? 55);
  const [orbitPattern, setOrbitPattern] = useState(state.params.orbit_pattern ?? "helix");

  useEffect(() => {
    if (open) {
      setStep(1);
      setName("Misi_Pemetaan");
      setDrone(state.params.drone);
      setCameraMode(state.params.camera_mode ?? "mode1");
      setLocalDrawMode("poly");
      setAlt(state.params.alt);
      setOrbitRadius(state.params.orbit_radius ?? 20);
      setOrbitAltBottom(state.params.orbit_alt_bottom ?? 15);
      setOrbitAltTop(state.params.orbit_alt_top ?? 55);
      setOrbitPattern(state.params.orbit_pattern ?? "helix");
    }
  }, [
    open,
    state.params.drone,
    state.params.camera_mode,
    state.params.alt,
    state.params.orbit_radius,
    state.params.orbit_alt_bottom,
    state.params.orbit_alt_top,
    state.params.orbit_pattern,
  ]);

  const activeSpec = DRONE_SENSOR_SPECS[drone] ?? DRONE_SENSOR_SPECS.mavic3pro;
  const stats = calculatePhotogrammetryStats({
    drone,
    alt,
    side: state.params.side,
    front: state.params.front,
    speed: state.exportParams.speed,
    cameraMode,
  });

  const handleStart = () => {
    const cleanName = name.trim() || "Misi_Pemetaan";
    patch(emptyProjectPatch());
    setDrawMode(drawMode);
    if (drawMode === "orbit") {
      setParams({
        drone,
        camera_mode: cameraMode,
        orbit_radius: orbitRadius,
        orbit_alt_bottom: orbitAltBottom,
        orbit_alt_top: orbitAltTop,
        orbit_pattern: orbitPattern,
      });
    } else {
      setParams({ drone, camera_mode: cameraMode, alt });
    }
    setExportParams({ drone_key: drone, default_alt: alt });
    patch({
      missionName: cleanName,
      drawing: true,
      selectingTakeoff: false,
      projectDirty: false,
    });
    closeModal();
    toast(
      drawMode === "orbit"
        ? `Misi Orbit 3D "${cleanName}" siap. Klik posisi menara/objek pada peta.`
        : `Misi "${cleanName}" dimulai (${drawMode === "corridor" ? "Koridor" : drawMode === "rect" ? "Kotak" : "Poligon"}). Klik peta untuk menggambar.`,
      "info",
    );
  };

  const totalSteps = drawMode === "orbit" ? 4 : 3;

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Buat Misi Baru"
      subtitle={`Langkah ${step} dari ${totalSteps} — Wizard Perencanaan TW Mapper`}
      footer={
        <div className="w-full flex items-center justify-between gap-2">
          <button type="button" onClick={closeModal} className="tw-btn">
            Batal
          </button>
          <div className="flex items-center gap-2">
            {step > 1 ? (
              <button type="button" onClick={() => setStep((s) => s - 1)} className="tw-btn">
                <ChevronLeft size={14} /> Kembali
              </button>
            ) : null}
            {step < totalSteps ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="tw-btn tw-btn-primary"
              >
                Lanjut <ChevronRight size={14} />
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleStart}
              className="tw-btn tw-btn-emerald font-bold"
            >
              Mulai Gambar di Peta
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Step Progress Strip */}
        <div className="flex items-center gap-1.5">
          {Array.from({ length: totalSteps }, (_, i) => i + 1).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStep(s)}
              className={`flex-1 py-1 rounded text-[11px] font-bold border ${
                step === s
                  ? "bg-[var(--accent-strong)] border-[var(--accent)] text-white"
                  : step > s
                    ? "bg-[var(--success-soft)] border-[var(--success-border)] text-[var(--success)]"
                    : "bg-[var(--panel-2)] border-[var(--border-strong)] text-[var(--text-muted)]"
              }`}
            >
              {s}.{" "}
              {s === 1
                ? "Mode Area"
                : s === 2
                  ? "Drone"
                  : s === 3
                    ? drawMode === "orbit"
                      ? "Dimensi Orbit"
                      : "Tinggi & GSD"
                    : "Pratinjau 3D"}
            </button>
          ))}
        </div>

        {/* Step 1: Mission Name & Mode */}
        {step === 1 ? (
          <div className="space-y-3">
            <div>
              <label className="block text-[var(--text-muted)] mb-1">Nama Misi</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Misi_Pemetaan_Blok_A"
                className="tw-input font-semibold"
              />
            </div>

            <div>
              <div className="text-[var(--text-muted)] mb-1.5">Pilih Jenis Misi Terbang</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: "poly", label: "Poligon", desc: "Area bebas", icon: <Pentagon size={15} /> },
                    { id: "rect", label: "Persegi", desc: "Blok cepat", icon: <Square size={15} /> },
                    { id: "corridor", label: "Koridor", desc: "Jalan / pipa", icon: <Route size={15} /> },
                    { id: "orbit", label: "Orbit 3D", desc: "Tower / silo", icon: <Orbit size={15} /> },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLocalDrawMode(opt.id)}
                    className={`p-2.5 rounded-lg border flex flex-col items-center gap-1 cursor-pointer text-xs font-semibold transition-colors ${
                      drawMode === opt.id
                        ? "bg-[var(--accent-strong)] border-[var(--accent)] text-white"
                        : "bg-[var(--panel-2)] border-[var(--border-strong)] text-[var(--text-muted)] hover:border-[var(--accent)]"
                    }`}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                    <span className="text-[10px] opacity-75 font-normal">{opt.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => openModal("photoPoi")}
              className="w-full p-2.5 rounded-lg bg-[var(--panel-2)] border border-[var(--warning-border)] text-[var(--warning)] hover:bg-[#2C1B05] flex items-center justify-center gap-2 font-semibold"
            >
              <Camera size={14} /> Atur Titik Orbit Otomatis dari GPS Foto Drone (.JPG EXIF/XMP)
            </button>
          </div>
        ) : null}

        {/* Step 2: Drone & Sensor Resolution */}
        {step === 2 ? (
          <div className="space-y-3">
            <div>
              <label className="block text-[var(--text-muted)] mb-1.5 flex items-center gap-1.5">
                <Plane size={13} className="text-[var(--accent)]" /> Pilih Model Pesawat DJI
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {DRONES.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => {
                      setDrone(d.value);
                      setCameraMode("mode1");
                    }}
                    className={`p-2.5 rounded-lg border text-left text-xs font-semibold ${
                      drone === d.value
                        ? "bg-[var(--accent-strong)] border-[var(--accent)] text-white"
                        : "bg-[var(--panel-2)] border-[var(--border-strong)] text-[var(--text-muted)]"
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {activeSpec.resolutionModes && activeSpec.resolutionModes.length > 0 ? (
              <div>
                <div className="text-[var(--text-muted)] mb-1.5">Mode Resolusi Sensor</div>
                <div className="grid grid-cols-2 gap-2">
                  {activeSpec.resolutionModes.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setCameraMode(m.key)}
                      className={`p-2 rounded-lg border text-left ${
                        cameraMode === m.key
                          ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                          : "bg-[var(--panel-2)] border-[var(--border-strong)] text-[var(--text-muted)]"
                      }`}
                    >
                      <div className="font-bold">{m.label}</div>
                      <div className="font-mono-num text-[10.5px]">
                        Shutter ≥ {m.minShutterSec}s
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Step 3: Altitude & GSD (or Orbit Initial Dimensions) */}
        {step === 3 ? (
          drawMode === "orbit" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setOrbitPattern("helix")}
                  className={`tw-btn text-xs ${orbitPattern === "helix" ? "tw-btn-primary" : ""}`}
                >
                  Helix Spiral
                </button>
                <button
                  type="button"
                  onClick={() => setOrbitPattern("cylinderRings")}
                  className={`tw-btn text-xs ${orbitPattern === "cylinderRings" ? "tw-btn-primary" : ""}`}
                >
                  Cylinder Rings
                </button>
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[var(--text-muted)]">Radius Orbit</span>
                  <span className="font-mono-num font-bold text-[var(--accent)]">{orbitRadius} m</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={orbitRadius}
                  onChange={(e) => setOrbitRadius(Number(e.target.value))}
                  className="tw-slider"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-[var(--text-muted)]">Elev. Bawah</span>
                    <span className="font-mono-num font-bold">{orbitAltBottom} m</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={90}
                    value={orbitAltBottom}
                    onChange={(e) => setOrbitAltBottom(Number(e.target.value))}
                    className="tw-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-[var(--text-muted)]">Elev. Atas</span>
                    <span className="font-mono-num font-bold">{orbitAltTop} m</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={120}
                    value={orbitAltTop}
                    onChange={(e) => setOrbitAltTop(Number(e.target.value))}
                    className="tw-slider"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[var(--text-muted)]">Ketinggian Terbang Awal (AGL)</span>
                  <span className="font-mono-num font-bold text-[var(--accent)]">{alt} m</span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={400}
                  step={5}
                  value={alt}
                  onChange={(e) => setAlt(Number(e.target.value))}
                  className="tw-slider"
                />
              </div>
              <div className="tw-card p-3 grid grid-cols-3 gap-2 text-center font-mono-num">
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">GSD</div>
                  <div className="text-sm font-bold text-[var(--accent)]">
                    {stats.gsdCmPerPx.toFixed(2)} cm/px
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">Tapak Foto</div>
                  <div className="text-sm font-bold">
                    {stats.footprintWidthM.toFixed(0)}×{stats.footprintHeightM.toFixed(0)}m
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">Spasi Jalur</div>
                  <div className="text-sm font-bold">{stats.sideSpacingM.toFixed(1)} m</div>
                </div>
              </div>
            </div>
          )
        ) : null}

        {/* Step 4: Live Orbit 3D Tower Wireframe Preview */}
        {step === 4 && drawMode === "orbit" ? (
          <div className="space-y-2">
            <Orbit3DMiniPreview
              params={{
                ...state.params,
                drone,
                camera_mode: cameraMode,
                orbit_radius: orbitRadius,
                orbit_radius_top: orbitRadius,
                orbit_alt_bottom: orbitAltBottom,
                orbit_alt_top: orbitAltTop,
                orbit_pattern: orbitPattern,
              }}
            />
            <p className="text-[11px] text-[var(--text-muted)] m-0">
              Pratinjau lintasan 3D — setelah klik Mulailah ketuk pusat objek/menara di peta.
            </p>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

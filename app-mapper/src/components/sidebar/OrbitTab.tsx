import {
  Box,
  Compass,
  Minus,
  Plus,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { resolveDroneSpec } from "../../engine/drones";
import {
  calculateRecommendedTimeShootSpeed,
  calculateSafeMaxHelixSpeed,
  calculateSafeMaxOrbitSpeed,
  findClosestAchievableOverlap,
  getAchievableCylinderVerticalOverlaps,
  getAchievableHelixVerticalOverlaps,
  getEffectiveOrbitParams,
} from "../../engine/orbit";
import { useApp } from "../../store/AppContext";

export function OrbitTab() {
  const { state, patch, setParams, openModal } = useApp();
  const eff = getEffectiveOrbitParams(state.params);
  const pattern = state.params.orbit_pattern ?? "helix";
  const isHelix = pattern === "helix";
  const isTimeShoot = (state.params.trigger_mode ?? "frontlap") === "time_shoot";
  const drone = resolveDroneSpec(state.params.drone, state.params.camera_mode);

  const safeClearance = eff.minStandoff >= 3.0;
  const maxSafeSpeed = isHelix
    ? calculateSafeMaxHelixSpeed({
        radiusM: eff.minRadius,
        pointsPerRev: state.params.orbit_points_per_ring ?? 18,
        minShutterSec: drone.minShutterSec,
        timeIntervalSec: isTimeShoot ? (state.params.time_interval ?? 2.0) : null,
      })
    : calculateSafeMaxOrbitSpeed({
        radiusM: eff.minRadius,
        pointsPerRing: state.params.orbit_points_per_ring ?? 18,
        minShutterSec: drone.minShutterSec,
        timeIntervalSec: isTimeShoot ? (state.params.time_interval ?? 2.0) : null,
      });

  const recTsSpeed = isTimeShoot
    ? calculateRecommendedTimeShootSpeed({
        targetHorizontalOverlap: state.params.orbit_horizontal_overlap ?? 80,
        radiusM: eff.avgRadius,
        timeIntervalSec: state.params.time_interval ?? 2.0,
        drone,
        structureDiameterM: eff.avgDiameter,
        maxSafeSpeed,
      })
    : null;

  const achievableVert = isHelix
    ? getAchievableHelixVerticalOverlaps({
        radiusM: eff.avgRadius,
        structureDiameterM: eff.avgDiameter,
        altBottomM: eff.altBottom,
        altTopM: eff.altTop,
        drone,
      })
    : getAchievableCylinderVerticalOverlaps({
        radiusM: eff.avgRadius,
        altBottomM: eff.altBottom,
        altTopM: eff.altTop,
        drone,
        structureDiameterM: eff.avgDiameter,
        minShutterSec: drone.minShutterSec,
      });

  const snappedVert = findClosestAchievableOverlap(
    state.params.orbit_vertical_overlap ?? 70,
    achievableVert,
  );

  return (
    <div className="space-y-3">
      {/* Interactive 3D Button & Clearance Pill */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => patch({ orbit3dViewMode: !state.orbit3dViewMode })}
          className={`tw-btn text-xs ${state.orbit3dViewMode ? "tw-btn-emerald" : "tw-btn-primary"}`}
        >
          <Box size={13} />
          <span>{state.orbit3dViewMode ? "Lihat Peta 2D" : "Lihat 3D Tower"}</span>
        </button>
        <button
          type="button"
          onClick={() => openModal("photoPoi")}
          className="tw-btn text-xs"
          title="Muat Foto Nadir DJI untuk mendeteksi pusat & tinggi objek"
        >
          <Compass size={13} className="text-[var(--warning)]" />
          <span>GPS Foto POI</span>
        </button>
      </div>

      {/* Clearance Banner */}
      <div
        className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs ${
          safeClearance
            ? "bg-[var(--success-soft)] border-[var(--success-border)] text-[var(--success)]"
            : "bg-[var(--danger-soft)] border-[var(--danger-border)] text-[var(--danger)]"
        }`}
      >
        <span className="flex items-center gap-1.5 font-semibold">
          {safeClearance ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
          Clearance Minimum
        </span>
        <span className="font-mono-num font-bold">
          {eff.minStandoff.toFixed(1)} m {safeClearance ? "(Aman)" : "(< 3m!)"}
        </span>
      </div>

      {/* Structure Type & Trajectory Pattern */}
      <section className="tw-card p-3 space-y-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
          Struktur &amp; Pola Lintasan 3D
        </div>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { k: "bts", l: "BTS Tower" },
              { k: "silo", l: "Silo / Tangki" },
              { k: "monument", l: "Monumen" },
            ] as const
          ).map((s) => (
            <button
              key={s.k}
              type="button"
              onClick={() => setParams({ orbit_target_structure: s.k })}
              className={`py-1.5 rounded-lg border text-[11px] font-semibold ${
                (state.params.orbit_target_structure ?? "bts") === s.k
                  ? "bg-[var(--accent-strong)] text-white border-[var(--accent)]"
                  : "bg-[var(--panel-solid)] border-[var(--border-strong)] text-[var(--text-muted)]"
              }`}
            >
              {s.l}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setParams({ orbit_pattern: "helix" })}
            className={`tw-btn text-xs ${isHelix ? "tw-btn-primary" : ""}`}
          >
            Helix Spiral
          </button>
          <button
            type="button"
            onClick={() => setParams({ orbit_pattern: "cylinderRings" })}
            className={`tw-btn text-xs ${!isHelix ? "tw-btn-primary" : ""}`}
          >
            Cylinder Rings
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() =>
              setParams({
                helix_direction:
                  (state.params.helix_direction ?? "ascending") === "ascending"
                    ? "descending"
                    : "ascending",
              })
            }
            className="tw-btn text-[11px]"
          >
            Arah Z: {(state.params.helix_direction ?? "ascending") === "ascending" ? "Naik ↗" : "Turun ↘"}
          </button>
          <button
            type="button"
            onClick={() =>
              setParams({
                orbit_turn_direction:
                  (state.params.orbit_turn_direction ?? "clockwise") === "clockwise"
                    ? "counterClockwise"
                    : "clockwise",
              })
            }
            className="tw-btn text-[11px]"
          >
            <RotateCw size={11} />
            {(state.params.orbit_turn_direction ?? "clockwise") === "clockwise"
              ? "Putar CW ↻"
              : "Putar CCW ↺"}
          </button>
        </div>
      </section>

      {/* Radius & Structure Dimensions */}
      <section className="tw-card p-3 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-[var(--text)]">Radius &amp; Geometri Objek</span>
          <label className="flex items-center gap-1 text-[11px] text-[var(--text-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={state.params.is_orbit_uniform_radius !== false}
              onChange={(e) => setParams({ is_orbit_uniform_radius: e.target.checked })}
            />
            <span>Radius Seragam</span>
          </label>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-0.5">
            <span className="text-[var(--text-muted)]">
              {state.params.is_orbit_uniform_radius !== false ? "Radius Orbit" : "Radius Bawah"}
            </span>
            <span className="font-mono-num font-bold text-[var(--accent)]">
              {eff.radiusBottom.toFixed(0)} m
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={100}
            step={1}
            value={eff.radiusBottom}
            onChange={(e) => setParams({ orbit_radius: Number(e.target.value) })}
            className="tw-slider"
          />
        </div>

        {state.params.is_orbit_uniform_radius === false ? (
          <div>
            <div className="flex justify-between text-xs mb-0.5">
              <span className="text-[var(--text-muted)]">Radius Atas</span>
              <span className="font-mono-num font-bold">{eff.radiusTop.toFixed(0)} m</span>
            </div>
            <input
              type="range"
              min={5}
              max={100}
              step={1}
              value={eff.radiusTop}
              onChange={(e) => setParams({ orbit_radius_top: Number(e.target.value) })}
              className="tw-slider"
            />
          </div>
        ) : null}

        <div>
          <div className="flex justify-between text-xs mb-0.5">
            <span className="text-[var(--text-muted)]">Diameter Struktur</span>
            <span className="font-mono-num font-bold">{eff.diaBottom.toFixed(0)} m</span>
          </div>
          <input
            type="range"
            min={1}
            max={50}
            step={1}
            value={eff.diaBottom}
            onChange={(e) => setParams({ orbit_structure_diameter: Number(e.target.value) })}
            className="tw-slider"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-0.5">
            <span className="text-[var(--text-muted)]">Estimasi Tinggi Objek</span>
            <span className="font-mono-num font-bold">
              {state.params.orbit_structure_height ?? 45} m
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={120}
            step={1}
            value={state.params.orbit_structure_height ?? 45}
            onChange={(e) => setParams({ orbit_structure_height: Number(e.target.value) })}
            className="tw-slider"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[var(--border)]">
          <div>
            <div className="flex justify-between text-[11px] mb-0.5">
              <span className="text-[var(--text-muted)]">Elev. Bawah</span>
              <span className="font-mono-num font-bold">{eff.altBottom.toFixed(0)}m</span>
            </div>
            <input
              type="range"
              min={5}
              max={100}
              step={1}
              value={eff.altBottom}
              onChange={(e) => setParams({ orbit_alt_bottom: Number(e.target.value) })}
              className="tw-slider"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] mb-0.5">
              <span className="text-[var(--text-muted)]">Elev. Atas</span>
              <span className="font-mono-num font-bold">{eff.altTop.toFixed(0)}m</span>
            </div>
            <input
              type="range"
              min={10}
              max={120}
              step={1}
              value={eff.altTop}
              onChange={(e) => setParams({ orbit_alt_top: Number(e.target.value) })}
              className="tw-slider"
            />
          </div>
        </div>
      </section>

      {/* Overlap & Turns / Tiers Derivation */}
      <section className="tw-card p-3 space-y-2.5">
        <div className="flex justify-between text-xs">
          <span className="font-bold text-[var(--text)]">Kepadatan Foto &amp; Putaran</span>
          <span className="font-mono-num text-[11px] text-[var(--accent)]">
            Max {maxSafeSpeed.toFixed(1)} m/s
          </span>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-0.5">
            <span className="text-[var(--text-muted)]">Overlap Vertikal (Snap)</span>
            <span className="font-mono-num font-bold">{snappedVert}%</span>
          </div>
          <input
            type="range"
            min={30}
            max={90}
            step={5}
            value={state.params.orbit_vertical_overlap ?? 70}
            onChange={(e) => setParams({ orbit_vertical_overlap: Number(e.target.value) })}
            className="tw-slider"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-0.5">
            <span className="text-[var(--text-muted)]">Overlap Horizontal</span>
            <span className="font-mono-num font-bold">
              {state.params.orbit_horizontal_overlap ?? 85}%
            </span>
          </div>
          <input
            type="range"
            min={50}
            max={92}
            step={5}
            value={state.params.orbit_horizontal_overlap ?? 85}
            onChange={(e) => setParams({ orbit_horizontal_overlap: Number(e.target.value) })}
            className="tw-slider"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[var(--border)]">
          <div className="p-2 rounded bg-[var(--panel-solid)] border border-[var(--border)] flex items-center justify-between">
            <span className="text-[10.5px] text-[var(--text-muted)]">
              {isHelix ? "Putaran" : "Tier Ring"}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  isHelix
                    ? setParams({
                        orbit_helix_revolutions: Math.max(
                          1,
                          (state.params.orbit_helix_revolutions ?? 3) - 1,
                        ),
                      })
                    : setParams({
                        orbit_tiers: Math.max(2, (state.params.orbit_tiers ?? 3) - 1),
                      })
                }
                className="p-0.5 rounded bg-[var(--panel-2)] border border-[var(--border-strong)]"
              >
                <Minus size={11} />
              </button>
              <span className="font-mono-num text-xs font-bold px-1">
                {isHelix
                  ? state.params.orbit_helix_revolutions ?? 3
                  : state.params.orbit_tiers ?? 3}
              </span>
              <button
                type="button"
                onClick={() =>
                  isHelix
                    ? setParams({
                        orbit_helix_revolutions: Math.min(
                          30,
                          (state.params.orbit_helix_revolutions ?? 3) + 1,
                        ),
                      })
                    : setParams({
                        orbit_tiers: Math.min(60, (state.params.orbit_tiers ?? 3) + 1),
                      })
                }
                className="p-0.5 rounded bg-[var(--panel-2)] border border-[var(--border-strong)]"
              >
                <Plus size={11} />
              </button>
            </div>
          </div>

          <div className="p-2 rounded bg-[var(--panel-solid)] border border-[var(--border)] flex items-center justify-between">
            <span className="text-[10.5px] text-[var(--text-muted)]">Titik/Putar</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setParams({
                    orbit_points_per_ring: Math.max(
                      8,
                      (state.params.orbit_points_per_ring ?? 18) - 2,
                    ),
                  })
                }
                className="p-0.5 rounded bg-[var(--panel-2)] border border-[var(--border-strong)]"
              >
                <Minus size={11} />
              </button>
              <span className="font-mono-num text-xs font-bold px-1">
                {state.params.orbit_points_per_ring ?? 18}
              </span>
              <button
                type="button"
                onClick={() =>
                  setParams({
                    orbit_points_per_ring: Math.min(
                      36,
                      (state.params.orbit_points_per_ring ?? 18) + 2,
                    ),
                  })
                }
                className="p-0.5 rounded bg-[var(--panel-2)] border border-[var(--border-strong)]"
              >
                <Plus size={11} />
              </button>
            </div>
          </div>
        </div>

        {/* Orbit Speed + Gimbal Pitch + Ingress */}
        <div>
          <div className="flex justify-between text-xs mb-0.5">
            <span className="text-[var(--text-muted)]">Kecepatan Orbit</span>
            <span className="font-mono-num font-bold">
              {(state.params.speed ?? 3.0).toFixed(1)} m/s
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={Math.max(1, maxSafeSpeed)}
            step={0.1}
            value={Math.min(maxSafeSpeed, state.params.speed ?? 3.0)}
            onChange={(e) => setParams({ speed: Number(e.target.value) })}
            className="tw-slider"
          />
          {recTsSpeed !== null ? (
            <button
              type="button"
              onClick={() => setParams({ speed: recTsSpeed })}
              className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-[var(--accent)] hover:underline"
            >
              <Sparkles size={11} /> Pakai kecepatan rekomendasi Time Shoot: {recTsSpeed.toFixed(1)} m/s
            </button>
          ) : null}
        </div>

        <div>
          <div className="flex justify-between text-xs mb-0.5">
            <span className="text-[var(--text-muted)]">Gimbal Pitch POI</span>
            <span className="font-mono-num font-bold">
              {state.params.orbit_gimbal_pitch ?? -35}°
            </span>
          </div>
          <input
            type="range"
            min={-90}
            max={15}
            step={5}
            value={state.params.orbit_gimbal_pitch ?? -35}
            onChange={(e) => setParams({ orbit_gimbal_pitch: Number(e.target.value) })}
            className="tw-slider"
          />
        </div>

        <div className="space-y-1.5 pt-1 border-t border-[var(--border)]">
          <label className="flex items-center justify-between text-xs cursor-pointer">
            <span className="text-[var(--text-muted)]">Sudut Masuk (Ingress) Otomatis (Takeoff)</span>
            <input
              type="checkbox"
              checked={state.params.is_orbit_ingress_auto !== false}
              onChange={(e) => setParams({ is_orbit_ingress_auto: e.target.checked })}
            />
          </label>
          {state.params.is_orbit_ingress_auto === false ? (
            <div>
              <div className="flex justify-between text-[11px]">
                <span className="text-[var(--text-muted)]">Azimut Titik Masuk</span>
                <span className="font-mono-num font-bold">
                  {state.params.orbit_ingress_angle_deg ?? 0}°
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={355}
                step={5}
                value={state.params.orbit_ingress_angle_deg ?? 0}
                onChange={(e) => setParams({ orbit_ingress_angle_deg: Number(e.target.value) })}
                className="tw-slider"
              />
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}

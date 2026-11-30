import {
  Compass,
  Layers,
  MapPin,
  Minus,
  Plus,
  Settings2,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  FINISH_ACTIONS,
  HEADING_MODES,
  MISSION_PALETTE,
  RC_LOST_ACTIONS,
} from "../../engine/drones";
import { engineClient } from "../../engine/engineClient";
import { haversineDistanceM } from "../../engine/geo";
import { chunkWaypoints, getEffectiveSplitCuts } from "../../engine/metrics";
import { splitOrbitWaypoints } from "../../engine/orbit";
import { formatDistance } from "../../lib/format";
import { useT } from "../../lib/useI18n";
import { useApp } from "../../store/AppContext";

export function SafetyTab() {
  const { state, patch, setParams, setExportParams, setTakeoff, openModal, toast } = useApp();
  const t = useT();
  const isCorridor = state.drawMode === "corridor";
  const isOrbit = state.drawMode === "orbit";
  const nfzs = state.params.no_fly_zones ?? [];

  const cuts = getEffectiveSplitCuts({
    drawMode: state.drawMode,
    splitCount: state.splitCount,
    splitCutIndices: state.splitCutIndices,
    waypoints: state.waypoints,
    corners: state.corners,
    takeoff: state.takeoff,
    splitByTakeoff: state.splitByTakeoff,
  });
  const chunks =
    state.splitCount > 1 && state.waypoints.length > 1
      ? isOrbit
        ? splitOrbitWaypoints(state.waypoints, state.params, state.splitCutIndices)
        : chunkWaypoints(state.waypoints, state.splitCount, cuts)
      : [];

  const handleAnalyzeSlope = async () => {
    if (!state.takeoff) {
      toast("Tetapkan Titik Takeoff di peta terlebih dahulu.", "warning");
      return;
    }
    try {
      let surrounding;
      if (state.demSource === "local") {
        const files = state.localTifSlots
          .filter((s): s is NonNullable<typeof s> => s !== null && s.bytes instanceof ArrayBuffer)
          .map((s) => ({ name: s.name, buffer: s.bytes! }));
        if (files.length === 0) {
          toast("Muat GeoTIFF lokal atau ubah sumber DEM ke online.", "warning");
          return;
        }
        surrounding = await engineClient.sampleTakeoffSurroundingLocal(files, state.takeoff, 10);
      } else {
        surrounding = await engineClient.sampleTakeoffSurroundingOnline(
          state.takeoff,
          state.demSource,
          10,
        );
      }
      patch({
        takeoffSurrounding: surrounding,
        takeoffElevation: surrounding.center_elev,
      });
      toast(
        `Kemiringan landas: ${surrounding.classification} (Δh ${surrounding.delta_elev.toFixed(1)}m)`,
        "info",
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    }
  };

  return (
    <div className="space-y-3">
      {/* 1. Takeoff Point & Safety Radius */}
      <section className="tw-card p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">
            Titik Takeoff (Home)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openModal("takeoffRadius")}
              className="text-[11px] font-mono-num text-[var(--accent)] hover:underline flex items-center gap-1 bg-transparent border-0 cursor-pointer"
            >
              <Settings2 size={11} /> Radius {state.takeoffRadiusM}m
            </button>
            {state.takeoff ? (
              <button
                type="button"
                onClick={() => setTakeoff(null)}
                className="text-[11px] text-[var(--danger)] hover:underline bg-transparent border-0 cursor-pointer"
              >
                Hapus
              </button>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            patch({
              selectingTakeoff: !state.selectingTakeoff,
              drawing: false,
            })
          }
          className={`w-full tw-btn ${
            state.selectingTakeoff ? "tw-btn-primary" : "bg-[var(--panel-card-dim)]"
          }`}
        >
          <MapPin size={14} />
          <span>
            {state.selectingTakeoff
              ? t("btnTakeoffActive")
              : state.takeoff
                ? "Ubah Titik Takeoff di Peta"
                : "Tetapkan Titik Takeoff di Peta"}
          </span>
        </button>

        {state.takeoff ? (
          <div className="p-2.5 rounded-[6px] bg-[var(--panel-card-dim)] space-y-1.5 text-xs">
            <div className="font-mono-num text-[11px] text-[var(--text)]">
              {state.takeoff.lat.toFixed(6)}, {state.takeoff.lng.toFixed(6)}
            </div>
            {state.takeoffSurrounding ? (
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--text-muted)]">Kondisi Landas (r=10m):</span>
                <span
                  className={`font-semibold ${
                    state.takeoffSurrounding.classification === "Datar"
                      ? "text-[var(--success)]"
                      : state.takeoffSurrounding.classification === "Miring"
                        ? "text-[var(--warning)]"
                        : "text-[var(--danger)]"
                  }`}
                >
                  {state.takeoffSurrounding.classification} (Δh{" "}
                  {state.takeoffSurrounding.delta_elev.toFixed(1)}m)
                </span>
              </div>
            ) : null}
            <button
              type="button"
              onClick={handleAnalyzeSlope}
              className="w-full tw-btn py-1 text-[11px]"
            >
              Cek Kemiringan Permukaan (5-Titik DEM)
            </button>
          </div>
        ) : null}
      </section>

      {/* 2. Bagi Misi & Baterai (1:1 Mobile Keamanan Tab) */}
      <section className="tw-card p-3 space-y-3">
        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[var(--text-muted)]">{t("battery")} Nyata</span>
            <span className="font-mono-num font-bold text-[var(--accent)]">
              {state.batteryLimit} mnt
            </span>
          </div>
          <input
            type="range"
            min={10}
            max={40}
            step={1}
            value={state.batteryLimit}
            onChange={(e) =>
              patch({
                batteryLimit: Number(e.target.value),
                batteryDurationMinutes: Number(e.target.value),
              })
            }
            className="tw-slider"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium">
            <Layers size={14} className="text-[var(--accent)]" />
            <span>{t("splitMission")}</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                patch({
                  splitCount: Math.max(1, state.splitCount - 1),
                  autoSplitByBattery: false,
                })
              }
              className="tw-btn px-2 py-1 bg-[var(--panel-card-dim)]"
              aria-label="Kurangi jumlah misi"
            >
              <Minus size={12} />
            </button>
            <span className="font-mono-num font-bold px-2.5 text-xs">{state.splitCount}</span>
            <button
              type="button"
              onClick={() =>
                patch({
                  splitCount: Math.min(8, state.splitCount + 1),
                  autoSplitByBattery: false,
                })
              }
              className="tw-btn px-2 py-1 bg-[var(--panel-card-dim)]"
              aria-label="Tambah jumlah misi"
            >
              <Plus size={12} />
            </button>
          </div>
        </div>

        <label className="flex items-center justify-between text-xs cursor-pointer">
          <span className="text-[var(--text-muted)]">Otomatis Sesuai Baterai</span>
          <input
            type="checkbox"
            checked={state.autoSplitByBattery}
            onChange={(e) => patch({ autoSplitByBattery: e.target.checked })}
          />
        </label>

        {!isCorridor && !isOrbit && state.splitCount > 1 ? (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => patch({ splitByTakeoff: true })}
              className={`tw-btn text-[11px] ${
                state.splitByTakeoff ? "tw-btn-primary" : "bg-[var(--panel-card-dim)]"
              }`}
            >
              Beban Takeoff
            </button>
            <button
              type="button"
              onClick={() => patch({ splitByTakeoff: false })}
              className={`tw-btn text-[11px] ${
                !state.splitByTakeoff ? "tw-btn-primary" : "bg-[var(--panel-card-dim)]"
              }`}
            >
              Jarak Sama Rata
            </button>
          </div>
        ) : null}

        {chunks.length > 1 ? (
          <div className="space-y-1.5 pt-1">
            {chunks.map((chunk, idx) => {
              const color = MISSION_PALETTE[idx % MISSION_PALETTE.length];
              const isIso = state.activeSubMissionIndex === idx;
              const outM =
                state.takeoff && chunk[0]
                  ? Math.round(haversineDistanceM(state.takeoff, chunk[0]))
                  : 0;
              const retM =
                state.takeoff && chunk[chunk.length - 1]
                  ? Math.round(haversineDistanceM(chunk[chunk.length - 1], state.takeoff))
                  : 0;
              let surveyM = 0;
              for (let i = 0; i < chunk.length - 1; i++) {
                surveyM += haversineDistanceM(chunk[i], chunk[i + 1]);
              }
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => patch({ activeSubMissionIndex: isIso ? null : idx })}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-[6px] text-left text-xs cursor-pointer transition-colors ${
                    isIso
                      ? "bg-[#0284C7] text-white"
                      : "bg-[var(--panel-card-dim)] text-[var(--text)] hover:bg-[var(--slate-2)]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span className="font-semibold">Sub-Misi {idx + 1}</span>
                    <span className="font-mono-num text-[11px] opacity-80">
                      {chunk.length} WP
                    </span>
                  </div>
                  <div className="font-mono-num text-[11px] opacity-85">
                    {formatDistance(surveyM)}
                    {state.takeoff ? ` · ↗${outM}m ↘${retM}m` : ""}
                  </div>
                </button>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* 3. Aircraft Heading, Finish Action & RC Lost Failsafe */}
      <section className="tw-card p-3 space-y-3">
        {!isOrbit ? (
          <div className="space-y-2">
            <label className="block text-xs text-[var(--text-muted)]">{t("planHeading")}</label>
            <select
              className="tw-input"
              disabled={isCorridor}
              value={state.params.aircraft_heading_mode ?? state.exportParams.heading_mode}
              onChange={(e) => {
                const v = e.target.value;
                setParams({
                  aircraft_heading_mode:
                    v === "fixedHeading" ? "fixedHeading" : "followWayline",
                });
                setExportParams({ heading_mode: v });
              }}
            >
              {HEADING_MODES.map((o) => (
                <option key={o.value} value={o.value}>
                  {t(o.labelKey)}
                </option>
              ))}
              <option value="fixedHeading">Arah Konstan (Kunci Sudut Kompas)</option>
            </select>

            {(state.params.aircraft_heading_mode ?? state.exportParams.heading_mode) ===
            "fixedHeading" ? (
              <div>
                <div className="flex justify-between text-xs mb-0.5">
                  <span className="text-[var(--text-muted)] flex items-center gap-1">
                    <Compass size={12} /> Sudut Hidung Konstan
                  </span>
                  <span className="font-mono-num font-bold">
                    {state.params.fixed_heading_angle ?? 0}°
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={355}
                  step={5}
                  value={state.params.fixed_heading_angle ?? 0}
                  onChange={(e) => {
                    const deg = Number(e.target.value);
                    setParams({ fixed_heading_angle: deg });
                    setExportParams({ fixed_heading_angle: deg });
                  }}
                  className="tw-slider"
                />
              </div>
            ) : null}
          </div>
        ) : null}

        <div>
          <label className="block text-xs text-[var(--text-muted)] mb-1">{t("lblFinish")}</label>
          <select
            className="tw-input"
            value={state.exportParams.finish_action}
            onChange={(e) => setExportParams({ finish_action: e.target.value })}
          >
            {FINISH_ACTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.labelKey)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-muted)] mb-1">{t("lblRCLost")}</label>
          <select
            className="tw-input"
            value={state.exportParams.rc_lost_action}
            onChange={(e) => setExportParams({ rc_lost_action: e.target.value })}
          >
            {RC_LOST_ACTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.labelKey)}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* 4. No-Fly Zones */}
      <section className="tw-card p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider flex items-center gap-1.5">
            <ShieldAlert size={13} className="text-[var(--danger)]" />
            Zona Terlarang / NFZ ({nfzs.length})
          </span>
          {nfzs.length > 0 ? (
            <button
              type="button"
              onClick={() => setParams({ no_fly_zones: [] })}
              className="text-[11px] text-[var(--danger)] hover:underline bg-transparent border-0 cursor-pointer"
            >
              Hapus Semua
            </button>
          ) : null}
        </div>
        <p className="text-[11px] text-[var(--text-muted)] m-0">
          Gunakan tombol perisai merah di kanan peta untuk menandai area halangan / NFZ.
        </p>
        {nfzs.map((zone, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between px-2.5 py-1.5 rounded-[6px] bg-[var(--panel-card-dim)] text-xs"
          >
            <span>
              NFZ #{idx + 1} ({zone.length} titik)
            </span>
            <button
              type="button"
              onClick={() => setParams({ no_fly_zones: nfzs.filter((_, i) => i !== idx) })}
              aria-label={`Hapus NFZ ${idx + 1}`}
              className="text-[var(--danger)] bg-transparent border-0 cursor-pointer p-0.5"
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}

import {
  AlertTriangle,
  ArrowUpDown,
  BatteryCharging,
  Camera,
  CircleDot,
  Grid3x3,
  Info,
  MapPin,
  Maximize2,
  PlaneTakeoff,
  Route,
  Ruler,
  Timer,
  X,
} from "lucide-react";
import { haversineDistanceM } from "../engine/geo";
import { getEffectiveOrbitParams } from "../engine/orbit";
import { formatArea, formatDistance, formatDuration } from "../lib/format";
import { useT } from "../lib/useI18n";
import { useApp } from "../store/AppContext";

export function MetricsBar() {
  const { state, patch, clearMeasure } = useApp();
  const t = useT();
  const isId = state.lang === "id";
  const m = state.metrics;
  const isOrbit = state.drawMode === "orbit";
  const isCorridor = state.drawMode === "corridor";
  const effOrbit = isOrbit ? getEffectiveOrbitParams(state.params) : null;

  const hasGeo =
    state.waypoints.length > 0 ||
    state.polygon.length > 0 ||
    state.centerline.length > 0 ||
    state.corners.length > 0 ||
    state.orbitCenter !== null;

  const showMetricsStrip =
    state.waypoints.length > 0 || state.polygon.length > 0 || state.centerline.length > 0;

  let measureTotalM = 0;
  for (let i = 0; i < state.measurePoints.length - 1; i++) {
    measureTotalM += haversineDistanceM(state.measurePoints[i], state.measurePoints[i + 1]);
  }

  const outboundDist = m?.outbound_dist ?? 0;
  const returnDist = m?.return_dist ?? 0;
  const showTransitChip = Boolean(state.takeoff && (outboundDist > 0 || returnDist > 0));
  const isDemLoaded =
    state.terrainStatus.type === "success" ||
    state.waypoints.some((w) => typeof w.elevation === "number");
  const showDemWarning =
    !isOrbit &&
    showMetricsStrip &&
    state.followTerrain &&
    !isDemLoaded;

  const takeoffHigherThanValley = Boolean(
    !isOrbit &&
      state.followTerrain &&
      state.takeoff &&
      state.takeoffElevation !== null &&
      m?.min_elev !== undefined &&
      state.takeoffElevation > m.min_elev + 1,
  );
  const valleyDropM =
    takeoffHigherThanValley && state.takeoffElevation !== null && m?.min_elev !== undefined
      ? state.takeoffElevation - m.min_elev
      : 0;

  const maxFlightAltExceeded =
    m?.max_flight_alt !== undefined && m.max_flight_alt >= 500;

  if (
    !hasGeo &&
    !state.selectingTakeoff &&
    !state.measureMode
  ) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute top-0 left-4 right-16 z-[500] flex flex-col items-center gap-[5px]">
      {/* Flush Top-Center Minimalist Metrics Bar (1:1 TW-Mapper-Mobile metrics_bar.dart) */}
      {showMetricsStrip ? (
        <div
          className="pointer-events-auto min-h-[24px] max-h-[26px] px-2.5 py-[2px] rounded-b-[6px] bg-[#0C131A]/[0.62] text-[#F8FAFC] flex items-center gap-2 overflow-x-auto scrollbar-none max-w-full whitespace-nowrap"
          aria-label={t("mapMissionMetrics")}
        >
          {isOrbit && effOrbit ? (
            <>
              <span className="inline-flex items-center gap-1 shrink-0">
                <CircleDot size={11} className="text-[#00B4D8]" />
                <span className="text-[9.5px] text-[#94A3B8] hidden sm:inline">R</span>
                <span className="font-mono-num text-[10.5px] font-bold text-[#F8FAFC]">
                  {effOrbit.radiusBottom === effOrbit.radiusTop
                    ? `${effOrbit.radiusBottom.toFixed(0)}m`
                    : `${effOrbit.radiusBottom.toFixed(0)}-${effOrbit.radiusTop.toFixed(0)}m`}
                </span>
              </span>

              <span className="inline-flex items-center gap-1 shrink-0">
                <ArrowUpDown size={11} className="text-[#10B981]" />
                <span className="text-[9.5px] text-[#94A3B8] hidden sm:inline">Elev</span>
                <span className="font-mono-num text-[10.5px] font-bold text-[#F8FAFC]">
                  {effOrbit.altBottom.toFixed(0)}–{effOrbit.altTop.toFixed(0)}m
                </span>
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 shrink-0">
              <Maximize2 size={11} className="text-[#10B981]" />
              <span className="text-[9.5px] text-[#94A3B8] hidden md:inline">
                {isId ? "Luas" : "Area"}
              </span>
              <span className="font-mono-num text-[10.5px] font-bold text-[#F8FAFC]">
                {m ? formatArea(m.area) : isCorridor ? "0.00 ha" : "—"}
              </span>
            </span>
          )}

          <span className="inline-flex items-center gap-1 shrink-0">
            <Route size={11} className="text-[#00B4D8]" />
            <span className="text-[9.5px] text-[#94A3B8] hidden lg:inline">
              {isId ? "Jarak" : "Dist"}
            </span>
            <span className="font-mono-num text-[10.5px] font-bold text-[#F8FAFC]">
              {m ? formatDistance(m.dist) : "—"}
            </span>
          </span>

          <span className="inline-flex items-center gap-1 shrink-0">
            <Timer size={11} className="text-[#F59E0B]" />
            <span className="text-[9.5px] text-[#94A3B8] hidden lg:inline">
              {isId ? "Waktu" : "Time"}
            </span>
            <span className="font-mono-num text-[10.5px] font-bold text-[#F8FAFC]">
              {m ? `~${formatDuration(m.time)}` : "—"}
            </span>
          </span>

          <span className="inline-flex items-center gap-1 shrink-0">
            <Camera size={11} className="text-[#8B5CF6]" />
            <span className="text-[9.5px] text-[#94A3B8] hidden lg:inline">
              {isId ? "Foto" : "Photos"}
            </span>
            <span className="font-mono-num text-[10.5px] font-bold text-[#F8FAFC]">
              {m ? m.photos : "—"}
            </span>
          </span>

          <span className="inline-flex items-center gap-1 shrink-0">
            <BatteryCharging size={11} className="text-[#F97316]" />
            <span className="text-[9.5px] text-[#94A3B8] hidden lg:inline">
              {isId ? "Bat" : "Bat"}
            </span>
            <span className="font-mono-num text-[10.5px] font-bold text-[#F8FAFC]">
              {m ? `${m.battery}x` : "—"}
            </span>
          </span>

          {showTransitChip ? (
            <span className="inline-flex items-center gap-1 shrink-0">
              <PlaneTakeoff size={11} className="text-[#FFAB40]" />
              <span className="text-[9.5px] text-[#94A3B8] hidden xl:inline">Transit</span>
              <span className="font-mono-num text-[10.5px] font-bold text-[#FFAB40]">
                {Math.round(outboundDist)}m/{Math.round(returnDist)}m
              </span>
            </span>
          ) : null}

          <span className="inline-flex items-center gap-1 shrink-0">
            <MapPin size={11} className="text-[#00B4D8]" />
            <span className="font-mono-num text-[10.5px] font-bold text-[#F8FAFC]">
              {state.waypoints.length} WP
            </span>
          </span>

          {!isOrbit && m?.gsd_cm && m.gsd_cm > 0 ? (
            <span className="inline-flex items-center gap-1 shrink-0">
              <Grid3x3 size={11} className="text-[#38BDF8]" />
              <span className="text-[9.5px] text-[#94A3B8] hidden xl:inline">GSD</span>
              <span className="font-mono-num text-[10.5px] font-bold text-[#F8FAFC]">
                {m.gsd_cm.toFixed(1)}cm
              </span>
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Stacked Contextual Badges & Alerts below MetricsBar */}
      {state.selectingTakeoff ? (
        <div className="pointer-events-auto flex items-center gap-2 px-3 py-1 rounded-[8px] bg-[#00B4D8]/[0.92] text-[#04121C] text-[10.5px] font-bold">
          <span>
            {isId
              ? "Ketuk lokasi di peta untuk menentukan Titik Takeoff"
              : "Tap a location on the map to set the Takeoff Point"}
          </span>
          <button
            type="button"
            onClick={() => patch({ selectingTakeoff: false })}
            className="p-0.5 rounded bg-black/15 hover:bg-black/25 text-[#04121C] cursor-pointer"
            aria-label={isId ? "Batal pilih Takeoff" : "Cancel takeoff selection"}
          >
            <X size={12} />
          </button>
        </div>
      ) : null}

      {showDemWarning ? (
        <div className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-[2px] rounded-[6px] bg-black/55 border border-orange-400/70 text-[9.5px] font-bold text-orange-300">
          <AlertTriangle size={12} className="shrink-0" />
          <span>
            {state.demSource === "local"
              ? isId
                ? "Data DEM TIF Belum Dimuat"
                : "DEM TIF Data Not Loaded"
              : isId
                ? "Data DEM API Belum Dimuat"
                : "DEM API Data Not Loaded"}
          </span>
        </div>
      ) : null}

      {takeoffHigherThanValley ? (
        <div className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-[2px] rounded-[6px] bg-black/60 border border-amber-400/80 text-[9.5px] font-bold text-amber-300">
          <Info size={12} className="shrink-0" />
          <span>
            {isId
              ? `Takeoff > Lembah (Turun ${valleyDropM.toFixed(1)}m, Alt Min Relatif ${state.followTerrainMinAlt.toFixed(0)}m)`
              : `Takeoff > Valley (Drop ${valleyDropM.toFixed(1)}m, Min Rel Alt ${state.followTerrainMinAlt.toFixed(0)}m)`}
          </span>
        </div>
      ) : null}

      {maxFlightAltExceeded && m?.max_flight_alt !== undefined ? (
        <div className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-[2px] rounded-[6px] bg-black/65 border border-red-400/80 text-[9.5px] font-bold text-red-400">
          <AlertTriangle size={12} className="shrink-0" />
          <span>
            {isId
              ? `Ketinggian Maksimal ≥ 500m (${m.max_flight_alt.toFixed(1)}m)`
              : `Max Flight Altitude ≥ 500m (${m.max_flight_alt.toFixed(1)}m)`}
          </span>
        </div>
      ) : null}

      {state.measureMode ? (
        <div className="pointer-events-auto flex items-center gap-2 px-2.5 py-[3px] rounded-[6px] bg-[#0C131A]/85 text-[#F8FAFC] text-[10px] font-semibold">
          <Ruler size={12} className="text-[#38BDF8]" />
          <span>
            {isId
              ? `Ukur: ${state.measurePoints.length} titik`
              : `Measure: ${state.measurePoints.length} pts`}
          </span>
          <span className="font-mono-num font-bold text-[#00B4D8]">
            {formatDistance(measureTotalM)}
          </span>
          <button
            type="button"
            onClick={clearMeasure}
            className="px-1.5 py-0.5 rounded bg-[#EF4444]/20 text-[#EF4444] text-[9.5px] font-bold cursor-pointer"
          >
            {isId ? "Hapus" : "Clear"}
          </button>
        </div>
      ) : null}

      {state.takeoffWarningDistance !== null && state.takeoffWarningDistance > 500 ? (
        <div className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-[2px] rounded-[6px] bg-black/60 border border-amber-400/75 text-[9.5px] font-bold text-amber-300">
          <AlertTriangle size={12} className="shrink-0" />
          <span>
            {isId
              ? `Jarak Takeoff ke tepi area ${Math.round(state.takeoffWarningDistance)}m (> 500m)`
              : `Takeoff distance to area edge ${Math.round(state.takeoffWarningDistance)}m (> 500m)`}
          </span>
        </div>
      ) : null}
    </div>
  );
}

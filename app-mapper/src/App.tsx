import { FileCheck2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AboutModal } from "./components/modals/AboutModal";
import { AccountLicenseModal } from "./components/modals/AccountLicenseModal";
import { AreaTooLargeModal } from "./components/modals/AreaTooLargeModal";
import { CompanionSetupModal } from "./components/modals/CompanionSetupModal";
import { CreateMissionModal } from "./components/modals/CreateMissionModal";
import { ElevationProfileModal } from "./components/modals/ElevationProfileModal";
import { FeaturesMenuModal } from "./components/modals/FeaturesMenuModal";
import { FleetSyncModal } from "./components/modals/FleetSyncModal";
import { InjectModal } from "./components/modals/InjectModal";
import { MissionReportModal } from "./components/modals/MissionReportModal";
import { OpenProjectModal } from "./components/modals/OpenProjectModal";
import { PhotoPoiModal } from "./components/modals/PhotoPoiModal";
import { SaveModal } from "./components/modals/SaveModal";
import { SdCardAuditModal } from "./components/modals/SdCardAuditModal";
import { StartupChoiceModal } from "./components/modals/StartupChoiceModal";
import { TakeoffRadiusModal } from "./components/modals/TakeoffRadiusModal";
import { WaypointFallbackModal } from "./components/modals/WaypointFallbackModal";
import { WhySpeedClampedModal } from "./components/modals/WhySpeedClampedModal";
import { MapView } from "./components/MapView";
import { MetricsBar } from "./components/MetricsBar";
import { MultiAreaSidebarPanel } from "./components/MultiAreaSidebarPanel";
import { Sidebar } from "./components/Sidebar";
import { StreamerPanel } from "./components/StreamerPanel";
import { TitleBar } from "./components/TitleBar";
import { ToastHost } from "./components/ui";
import { AREA_TOO_LARGE_HA, AREA_TOO_LARGE_WP } from "./engine/drones";
import { engineClient } from "./engine/engineClient";
import { polygonAreaSqM } from "./engine/geo";
import { getEffectiveOrbitParams } from "./engine/orbit";
import { loadCustomCameraProfiles } from "./lib/customCamera";
import { loadDraft } from "./platform/storage";
import { useApp } from "./store/AppContext";

export function App() {
  const {
    state,
    patch,
    openModal,
    applyGrid,
    applyCorridor,
    setMetrics,
    setTerrainStatus,
    restoreDraft,
    clearDraft,
    undo,
    redo,
    toast,
  } = useApp();

  const [pendingDraft, setPendingDraft] = useState<ReturnType<typeof loadDraft>>(null);
  const routeGenSeqRef = useRef(0);
  const routeKeyRef = useRef("");
  const terrainAppliedKeyRef = useRef("");
  const contourAppliedKeyRef = useRef("");

  // Sync Dark Aero / Light theme attribute to <html>
  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
  }, [state.theme]);

  // Check autosave draft once on mount
  useEffect(() => {
    const draft = loadDraft();
    if (
      draft?.data &&
      ((draft.data.polygon && draft.data.polygon.length >= 3) ||
        (draft.data.centerline && draft.data.centerline.length >= 2))
    ) {
      setPendingDraft(draft);
    }
  }, []);

  // Global keyboard shortcuts (Ctrl+Z, Ctrl+Y, Esc for drawing/takeoff)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");
      if (isInput) return;

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (mod && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if (e.key === "Escape") {
        if (state.drawing || state.selectingTakeoff) {
          patch({ drawing: false, selectingTakeoff: false });
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo, state.drawing, state.selectingTakeoff, patch]);

  // Signature of geometry + route generation params (never triggered by elevation edits)
  const routeInputKey = useMemo(() => {
    return JSON.stringify({
      drawMode: state.drawMode,
      polygon: state.polygon,
      centerline: state.centerline,
      orbitCenter: state.orbitCenter,
      takeoff: state.drawMode === "orbit" || state.params.split_by_takeoff ? state.takeoff : null,
      params: state.params,
      speed: state.exportParams.speed,
      splitCount: state.splitCount,
    });
  }, [
    state.drawMode,
    state.polygon,
    state.centerline,
    state.orbitCenter,
    state.takeoff,
    state.params,
    state.exportParams.speed,
    state.splitCount,
  ]);

  // Debounced Grid / Corridor / Orbit 3D Generation inside Web Worker
  useEffect(() => {
    const hasArea =
      state.drawMode === "corridor"
        ? state.centerline.length >= 2
        : state.drawMode === "orbit"
          ? state.orbitCenter !== null
          : state.polygon.length >= 3;

    if (!hasArea) {
      routeKeyRef.current = "";
      return;
    }

    const seq = ++routeGenSeqRef.current;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          if (state.drawMode === "orbit" && state.orbitCenter) {
            const custom = loadCustomCameraProfiles().find((c) => c.key === state.params.drone);
            const res = await engineClient.generateOrbitMission(state.orbitCenter, {
              ...state.params,
              speed: state.params.speed ?? state.exportParams.speed,
              split_count: state.splitCount,
              takeoff_point: state.takeoff,
              custom_sensor_width_mm: custom?.sensorWidthMm ?? state.params.custom_sensor_width_mm,
              custom_sensor_height_mm: custom?.sensorHeightMm ?? state.params.custom_sensor_height_mm,
              custom_focal_length_mm: custom?.focalLengthMm ?? state.params.custom_focal_length_mm,
              custom_image_width_px: custom?.imageWidthPx ?? state.params.custom_image_width_px,
              custom_min_shutter_sec: custom?.minShutterSec ?? state.params.custom_min_shutter_sec,
            });
            if (seq !== routeGenSeqRef.current) return;
            routeKeyRef.current = routeInputKey;
            terrainAppliedKeyRef.current = "";
            applyGrid(res);
          } else if (state.drawMode === "corridor") {
            const res = await engineClient.generateCorridorGrid(state.centerline, {
              drone: state.params.drone,
              alt: state.params.alt,
              side: state.params.side,
              front: state.params.front,
              width: state.params.corridor_width ?? 60,
              is_asymmetric: state.params.is_asymmetric_corridor ?? false,
              left_width: state.params.corridor_left_width ?? 30,
              right_width: state.params.corridor_right_width ?? 30,
              zigzag_mirror: state.params.zigzag_mirror,
              flight_lines: state.params.corridor_flight_lines ?? "auto",
              curved: state.params.corridor_curved ?? false,
              turn_radius: state.params.corridor_turn_radius ?? 15,
              start_point: state.params.start_point,
              split_count: state.splitCount,
              split_by_takeoff: state.splitByTakeoff,
              takeoff_point: state.takeoff,
              split_overlap: state.params.corridor_split_overlap ?? 25,
              overshoot_m: state.params.corridor_overshoot ?? 15,
              gimbal_pitch: state.params.gimbal_pitch ?? state.exportParams.gimbal_pitch,
              custom_sensor_width_mm: state.params.custom_sensor_width_mm,
              custom_sensor_height_mm: state.params.custom_sensor_height_mm,
              custom_focal_length_mm: state.params.custom_focal_length_mm,
              custom_image_width_px: state.params.custom_image_width_px,
              custom_min_shutter_sec: state.params.custom_min_shutter_sec,
              trigger_mode: state.params.trigger_mode,
              time_interval: state.params.time_interval,
              speed: state.exportParams.speed,
              camera_mode: state.params.camera_mode,
            });
            if (seq !== routeGenSeqRef.current) return;
            routeKeyRef.current = routeInputKey;
            terrainAppliedKeyRef.current = "";
            applyCorridor(res);
          } else {
            const res = await engineClient.generateGrid(state.polygon, {
              ...state.params,
              gimbal_pitch: state.params.gimbal_pitch ?? state.exportParams.gimbal_pitch,
              split_count: state.splitCount,
              split_by_takeoff: state.splitByTakeoff,
              takeoff_point: state.takeoff,
              speed: state.exportParams.speed,
            });
            if (seq !== routeGenSeqRef.current) return;
            routeKeyRef.current = routeInputKey;
            terrainAppliedKeyRef.current = "";
            applyGrid(res);
          }
        } catch (err) {
          if (seq === routeGenSeqRef.current) {
            toast(err instanceof Error ? err.message : String(err), "error");
          }
        }
      })();
    }, 65);

    return () => window.clearTimeout(timer);
  }, [
    routeInputKey,
    state.drawMode,
    state.centerline,
    state.polygon,
    state.orbitCenter,
    state.takeoff,
    state.splitByTakeoff,
    state.params,
    state.exportParams.speed,
    state.exportParams.gimbal_pitch,
    state.splitCount,
    applyCorridor,
    applyGrid,
    toast,
  ]);

  // Follow Terrain Calculation Effect
  const localTifSignature = useMemo(
    () => state.localTifSlots.map((s) => (s ? `${s.name}:${s.width}x${s.height}` : "")).join("|"),
    [state.localTifSlots],
  );

  useEffect(() => {
    if (!state.followTerrain || state.drawMode === "orbit") {
      terrainAppliedKeyRef.current = "";
      setTerrainStatus({ type: "standby", message: "Follow Terrain nonaktif (AGL konstan)" });
      return;
    }
    if (!state.takeoff) {
      setTerrainStatus({
        type: "warning",
        message: "Tetapkan Titik Takeoff (H) di peta untuk mengaktifkan Follow Terrain.",
      });
      return;
    }
    if (state.waypoints.length < 2) return;

    const targetKey = JSON.stringify({
      routeInputKey,
      wpCount: state.waypoints.length,
      takeoff: state.takeoff,
      demSource: state.demSource,
      localTifSignature,
      minAlt: state.followTerrainMinAlt,
      maxAlt: state.followTerrainMaxAlt,
      alt: state.params.alt,
      trigger: state.params.trigger_mode,
    });
    if (terrainAppliedKeyRef.current === targetKey) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        setTerrainStatus({ type: "loading", message: "Mengambil data elevasi DEM..." });
        try {
          const isTimeShoot = state.params.trigger_mode === "time_shoot";
          let res;
          if (state.demSource === "local") {
            const files = state.localTifSlots
              .filter((s): s is NonNullable<typeof s> => s !== null && s.bytes instanceof ArrayBuffer)
              .map((s) => ({ name: s.name, buffer: s.bytes! }));
            if (files.length === 0) {
              setTerrainStatus({
                type: "warning",
                message: "Muat GeoTIFF (.tif) lokal di tab Terrain atau pilih sumber DEM online.",
              });
              return;
            }
            res = await engineClient.followTerrainLocal(
              files,
              state.takeoff!,
              state.waypoints,
              state.params.alt,
              isTimeShoot,
              3.0,
              state.followTerrainMinAlt,
              state.followTerrainMaxAlt,
            );
          } else {
            res = await engineClient.followTerrainOnline(
              state.takeoff!,
              state.waypoints,
              state.params.alt,
              state.demSource,
              isTimeShoot,
              3.0,
              state.followTerrainMinAlt,
              state.followTerrainMaxAlt,
            );
          }

          if (cancelled) return;
          terrainAppliedKeyRef.current = targetKey;
          patch({
            waypoints: res.waypoints,
            takeoffElevation: res.takeoffElevation,
          });
          setTerrainStatus({
            type: res.hasMissing ? "warning" : "success",
            message: res.hasMissing
              ? "Sebagian titik memakai elevasi interpolasi (di luar cakupan DEM)."
              : `Follow Terrain siap (${res.waypoints.length} WP dikompensasi).`,
            takeoffElevation: res.takeoffElevation,
          });
        } catch (err) {
          if (cancelled) return;
          setTerrainStatus({
            type: "error",
            message: err instanceof Error ? err.message : "Gagal menghitung elevasi terrain.",
          });
        }
      })();
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    state.followTerrain,
    state.takeoff,
    state.waypoints,
    state.demSource,
    state.localTifSlots,
    localTifSignature,
    state.followTerrainMinAlt,
    state.followTerrainMaxAlt,
    state.params.alt,
    state.params.trigger_mode,
    routeInputKey,
    patch,
    setTerrainStatus,
  ]);

  // Contour Isoline Overlay Effect
  useEffect(() => {
    if (!state.showContourLines) {
      contourAppliedKeyRef.current = "";
      if (state.contourLines.length > 0) patch({ contourLines: [] });
      return;
    }
    const boundary =
      state.drawMode === "corridor" ? state.corridorPolygon : state.polygon;
    if (boundary.length < 3) return;

    const cKey = JSON.stringify({
      boundaryLen: boundary.length,
      first: boundary[0],
      demSource: state.demSource,
      localTifSignature,
    });
    if (contourAppliedKeyRef.current === cKey) return;

    let cancelled = false;
    void (async () => {
      try {
        let lines;
        if (state.demSource === "local") {
          const files = state.localTifSlots
            .filter((s): s is NonNullable<typeof s> => s !== null && s.bytes instanceof ArrayBuffer)
            .map((s) => ({ name: s.name, buffer: s.bytes! }));
          if (files.length === 0) return;
          lines = await engineClient.generateContourLinesLocal(files, boundary, 28);
        } else {
          lines = await engineClient.generateContourLinesOnline(boundary, state.demSource, 20);
        }
        if (cancelled) return;
        contourAppliedKeyRef.current = cKey;
        patch({ contourLines: lines });
      } catch {
        // contour generation is optional visual aid
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    state.showContourLines,
    state.drawMode,
    state.corridorPolygon,
    state.polygon,
    state.demSource,
    state.localTifSlots,
    localTifSignature,
    state.contourLines.length,
    patch,
  ]);

  // Metrics Calculation Effect
  useEffect(() => {
    if (state.waypoints.length < 2) {
      if (state.metrics !== null) setMetrics(null);
      return;
    }
    let cancelled = false;
    const isOrbit = state.drawMode === "orbit";
    const isCorridor = state.drawMode === "corridor";
    const areaSqM = isCorridor
      ? polygonAreaSqM(state.corridorPolygon)
      : polygonAreaSqM(state.polygon);
    const overridePhotoCount =
      state.params.trigger_mode === "time_shoot" && state.predictedShots.length > 0
        ? state.predictedShots.length
        : undefined;
    const effOrbit = isOrbit ? getEffectiveOrbitParams(state.params) : null;
    const custom = loadCustomCameraProfiles().find((c) => c.key === state.params.drone);
    const activeSpeed = isOrbit ? (state.params.speed ?? state.exportParams.speed) : state.exportParams.speed;

    void engineClient
      .calculateMetrics(
        state.waypoints,
        activeSpeed,
        state.batteryDurationMinutes,
        areaSqM,
        overridePhotoCount,
        state.takeoff ?? undefined,
        state.splitCount,
        {
          polygon: state.polygon,
          centerline: state.centerline,
          corridorWidth: state.params.corridor_width,
          isAsymmetricCorridor: state.params.is_asymmetric_corridor,
          leftWidth: state.params.corridor_left_width,
          rightWidth: state.params.corridor_right_width,
          isCorridor,
          isOrbit,
          predictedShots: state.predictedShots,
          triggerMode: state.params.trigger_mode,
          timeIntervalSec: state.params.time_interval,
          droneKey: state.params.drone,
          cameraMode: state.params.camera_mode,
          gimbalPitchDeg: isOrbit
            ? (state.params.orbit_gimbal_pitch ?? -35)
            : (state.params.gimbal_pitch ?? state.exportParams.gimbal_pitch),
          altitude: state.params.alt,
          orbitAltBottom: effOrbit?.altBottom,
          orbitAltTop: effOrbit?.altTop,
          orbitMaxRadius: effOrbit?.maxRadius,
          orbitAvgStandoff: effOrbit?.avgStandoff,
          orbitPattern: state.params.orbit_pattern,
          orbitHelixRevolutions: state.params.orbit_helix_revolutions,
          orbitTiers: state.params.orbit_tiers,
          orbitPointsPerRing: state.params.orbit_points_per_ring,
          customSensor: custom
            ? {
                sensorWidthMm: custom.sensorWidthMm,
                sensorHeightMm: custom.sensorHeightMm,
                focalLengthMm: custom.focalLengthMm,
                imageWidthPx: custom.imageWidthPx,
                imageHeightPx: custom.imageHeightPx,
                minShutterSec: custom.minShutterSec,
                avgPhotoSizeMb: custom.avgPhotoSizeMb,
              }
            : undefined,
        },
      )
      .then((m) => {
        if (cancelled) return;
        setMetrics(m);
        if (state.autoSplitByBattery && m.battery >= 1 && m.battery !== state.splitCount) {
          patch({ splitCount: Math.min(8, m.battery) });
        }
        if (
          !state.areaTooLargeDismissed &&
          (m.area > AREA_TOO_LARGE_HA || state.waypoints.length > AREA_TOO_LARGE_WP)
        ) {
          openModal("areaTooLarge");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    state.waypoints,
    state.exportParams.speed,
    state.exportParams.gimbal_pitch,
    state.batteryDurationMinutes,
    state.drawMode,
    state.corridorPolygon,
    state.centerline,
    state.polygon,
    state.params,
    state.predictedShots,
    state.takeoff,
    state.splitCount,
    state.autoSplitByBattery,
    state.metrics,
    setMetrics,
    patch,
  ]);

  return (
    <div className="tw-shell">
      {!state.drawing ? <TitleBar /> : null}

      {pendingDraft && !state.drawing ? (
        <div className="flex items-center justify-between gap-3 px-4 py-1.5 bg-[var(--accent-soft)] border-b border-[var(--accent-border)] text-xs z-[650]">
          <div className="flex items-center gap-2 min-w-0">
            <FileCheck2 size={14} className="text-[var(--accent)] shrink-0" />
            <span className="truncate">
              Draf pekerjaan sebelumnya ditemukan:{" "}
              <strong>{pendingDraft.data.missionName || "Misi_Pemetaan"}</strong> (
              {pendingDraft.data.waypoints.length} WP). Pulihkan ke kanvas?
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                restoreDraft();
                setPendingDraft(null);
              }}
              className="tw-btn tw-btn-primary py-1 px-2.5 text-[11px]"
            >
              Pulihkan Draf
            </button>
            <button
              type="button"
              onClick={() => {
                clearDraft();
                setPendingDraft(null);
              }}
              className="tw-btn py-1 px-2 text-[11px]"
              aria-label="Abaikan draf"
            >
              <X size={13} /> Abaikan
            </button>
          </div>
        </div>
      ) : null}

      <div className="tw-workspace">
        {/* Flex-Row Mobile Fidelity: Sidebar & Multi-Blok Panels Push Map Stage on Open */}
        {!state.drawing ? (
          state.multiAreaPanelOpen ? (
            <MultiAreaSidebarPanel />
          ) : (
            <Sidebar />
          )
        ) : null}

        <main className="tw-map-stage">
          <MapView />
          <StreamerPanel />
          <MetricsBar />
        </main>
      </div>

      {/* Application Modals (Native Top-Layer <dialog>) */}
      <StartupChoiceModal />
      <FeaturesMenuModal />
      <CreateMissionModal />
      <OpenProjectModal />
      <SaveModal />
      <ElevationProfileModal />
      <MissionReportModal />
      <InjectModal />
      <FleetSyncModal />
      <PhotoPoiModal />
      <SdCardAuditModal />
      <AreaTooLargeModal />
      <WaypointFallbackModal />
      <TakeoffRadiusModal />
      <AccountLicenseModal />
      <CompanionSetupModal />
      <WhySpeedClampedModal />
      <AboutModal />

      <ToastHost />
    </div>
  );
}
export default App;

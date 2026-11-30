import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getAreaColorByIndex, resolveDroneSpec } from "../engine/drones";
import { autoOptimizeFlightEntry, clampTakeoffTo2km, ringCentroid } from "../engine/geo";
import {
  calculateHelixSidelap,
  calculateOrbitHorizontalOverlap,
  calculateOrbitVerticalOverlap,
  getEffectiveOrbitParams,
  syncOrbitDerivations,
} from "../engine/orbit";
import {
  getCachedLicenseState,
  getPilotSession,
} from "../platform/auth";
import { companionClient } from "../platform/companion";
import { loadDraft, clearDraft as clearStorageDraft, readPref, saveDraft, writePref } from "../platform/storage";
import type {
  CompanionStatus,
  ContourLine,
  CorridorResult,
  DemSlot,
  DiscoveredUnit,
  DrawMode,
  DrawTool,
  GridParams,
  GridResult,
  KmzParams,
  Lang,
  Metrics,
  MissionArea,
  PhotoPoiResult,
  PilotUserSession,
  PredictedShootPoint,
  Pt,
  SdCardAuditReport,
  StreamerTelemetry,
  TakeoffSurrounding,
  TerrainStatus,
  Theme,
  Waypoint,
  WebLicenseState,
} from "../types";

export type SidebarTab =
  | "camera"
  | "flight"
  | "corridor"
  | "orbit"
  | "safety"
  | "terrain"
  | "waypoints";

export interface Toast {
  id: number;
  type: "info" | "success" | "warning" | "error";
  message: string;
}

export interface HistorySnapshot {
  polygon: Pt[];
  centerline?: Pt[];
  waypoints: Waypoint[];
}

export type OpenModal =
  | "none"
  | "startup"
  | "features"
  | "projects"
  | "save"
  | "load"
  | "about"
  | "inject"
  | "account"
  | "createMission"
  | "openProject"
  | "elevationProfile"
  | "fleetSync"
  | "whySpeedClamped"
  | "missionReport"
  | "companionSetup"
  | "photoPoi"
  | "sdCardAudit"
  | "areaTooLarge"
  | "wpFallback"
  | "customCamera"
  | "takeoffRadius"
  | "searchLocation"
  | "offlineMap";

export interface AppState {
  lang: Lang;
  theme: Theme;
  ready: boolean;
  pilotSession: PilotUserSession | null;
  license: WebLicenseState;
  companion: CompanionStatus;

  sidebarOpen: boolean;
  multiAreaPanelOpen: boolean;
  activeTab: SidebarTab;

  polygon: Pt[];
  centerline: Pt[];
  corridorPolygon: Pt[];
  orbitCenter: Pt | null;
  orbitSmoothTrajectory: Waypoint[];
  orbit3dViewMode: boolean;
  areas: MissionArea[];
  activeAreaIndex: number;
  stationCuts: number[];
  splitCutIndices: number[];
  waypoints: Waypoint[];
  predictedShots: PredictedShootPoint[];
  corners: Pt[];
  longSwathBearing: number;
  metrics: Metrics | null;

  takeoff: Pt | null;
  takeoffElevation: number | null;
  followTerrain: boolean;
  demSource: string;
  selectingTakeoff: boolean;
  takeoffSurrounding: TakeoffSurrounding | null;
  showContourLines: boolean;
  contourLines: ContourLine[];
  manualEntryOverride: boolean;
  takeoffWarningDistance: number | null;
  takeoffRadiusM: number;

  params: GridParams;
  exportParams: KmzParams;
  batteryLimit: number;
  batteryDurationMinutes: number;
  missionName: string;
  splitCount: number;
  autoSplitByBattery: boolean;
  splitByTakeoff: boolean;

  followTerrainMinAlt: number;
  followTerrainMaxAlt: number;
  showWaypointAltitudes: boolean;
  activeSubMissionIndex: number | null;

  drawing: boolean;
  drawMode: DrawMode;
  drawTool: DrawTool;
  editMode: boolean;
  measureMode: boolean;
  measurePoints: Pt[];
  currentProjectId: string | null;
  currentProjectUpdatedAt: number | null;
  projectDirty: boolean;

  history: HistorySnapshot[];
  historyIndex: number;
  selectedWaypointIndex: number | null;
  resumeBreakpointIndex: number | null;
  effectiveRotation: number;
  localTifSlots: (DemSlot | null)[];
  terrainStatus: TerrainStatus;
  photoPoiResult: PhotoPoiResult | null;
  sdCardAuditReport: SdCardAuditReport | null;

  streamerPanelOpen: boolean;
  streamerConnected: boolean;
  streamerUnit: DiscoveredUnit | null;
  telemetry: StreamerTelemetry | null;
  trail: Pt[];
  videoUrl: string | null;

  modal: OpenModal;
  mapBase: "googleHybrid" | "googleSatellite" | "sat" | "osm";
  wpWarningDismissed: boolean;
  areaTooLargeDismissed: boolean;
  fitRequest?: number;
}

const DEFAULT_GRID_PARAMS: GridParams = {
  drone: "mavic3pro",
  alt: 100,
  side: 70,
  front: 75,
  rotation: 0,
  overshoot: 15,
  start_point: "A",
  zigzag_mirror: false,
  mode_3d: false,
  path_mode: "efficient",
  path_side: 1,
  gimbal_pitch: -90,
  aircraft_heading_mode: "followWayline",
  fixed_heading_angle: 0,
  split_count: 1,
  split_by_takeoff: true,
  no_fly_zones: [],
  corridor_width: 60,
  is_asymmetric_corridor: false,
  corridor_left_width: 30,
  corridor_right_width: 30,
  corridor_flight_lines: "auto",
  camera_mode: "mode1",
  corridor_curved: false,
  corridor_turn_radius: 15,
  corridor_split_overlap: 25,
  corridor_overshoot: 15,
  trigger_mode: "frontlap",
  time_interval: 2.0,
  speed: 10.0,
  orbit_pattern: "helix",
  helix_direction: "ascending",
  orbit_turn_direction: "clockwise",
  orbit_target_structure: "bts",
  orbit_radius: 20,
  is_orbit_uniform_radius: true,
  orbit_radius_top: 20,
  orbit_structure_diameter: 10,
  is_orbit_uniform_diameter: true,
  orbit_structure_diameter_top: 10,
  orbit_structure_height: 45,
  orbit_alt_bottom: 15,
  orbit_alt_top: 55,
  orbit_helix_revolutions: 3,
  orbit_tiers: 3,
  orbit_points_per_ring: 18,
  orbit_vertical_overlap: 70,
  orbit_horizontal_overlap: 85,
  orbit_gimbal_pitch: -35,
  is_orbit_ingress_auto: true,
  orbit_ingress_angle_deg: 0,
};

const DEFAULT_EXPORT_PARAMS: KmzParams = {
  default_alt: 100,
  speed: 10,
  gimbal_pitch: -90,
  finish_action: "goHome",
  rc_lost_action: "continue",
  drone_key: "mavic3pro",
  heading_mode: "followWayline",
  long_swath_bearing: 0,
  turn_mode: "stop",
};

function getInitialState(): AppState {
  const savedParams = readPref<Partial<GridParams>>("twm.params", {});
  const params: GridParams = { ...DEFAULT_GRID_PARAMS, ...savedParams };
  if (typeof params.overshoot === "number" && params.overshoot > 30) {
    params.overshoot = 30;
  }

  return {
    lang: readPref<Lang>("twm.lang", "id"),
    theme: readPref<Theme>("twm.theme", "dark"),
    ready: true,
    pilotSession: getPilotSession(),
    license: getCachedLicenseState(),
    companion: {
      state: "disconnected",
      baseUrl: companionClient.getBaseUrl(),
      lnaPermission: "unknown",
    },

    sidebarOpen: readPref<boolean>("twm.sidebarOpen", true),
    multiAreaPanelOpen: false,
    activeTab: "camera",

    polygon: [],
    centerline: [],
    corridorPolygon: [],
    orbitCenter: null,
    orbitSmoothTrajectory: [],
    orbit3dViewMode: false,
    areas: [],
    activeAreaIndex: 0,
    stationCuts: [],
    splitCutIndices: [],
    waypoints: [],
    predictedShots: [],
    corners: [],
    longSwathBearing: 0,
    metrics: null,

    takeoff: null,
    takeoffElevation: null,
    followTerrain: false,
    demSource: "open-topo-auto",
    selectingTakeoff: false,
    takeoffSurrounding: null,
    showContourLines: false,
    contourLines: [],
    manualEntryOverride: false,
    takeoffWarningDistance: null,
    takeoffRadiusM: readPref<number>("twm.takeoffRadiusM", 15),

    params,
    exportParams: { ...DEFAULT_EXPORT_PARAMS, ...readPref<Partial<KmzParams>>("twm.exportParams", {}) },
    batteryLimit: readPref<number>("twm.batteryLimit", 25),
    batteryDurationMinutes: readPref<number>("twm.batteryDurationMinutes", 20),
    missionName: "Misi_Pemetaan",
    splitCount: 1,
    autoSplitByBattery: readPref<boolean>("twm.autoSplitByBattery", false),
    splitByTakeoff: readPref<boolean>("twm.splitByTakeoff", true),

    followTerrainMinAlt: readPref<number>("twm.followTerrainMinAlt", 40),
    followTerrainMaxAlt: readPref<number>("twm.followTerrainMaxAlt", 300),
    showWaypointAltitudes: readPref<boolean>("twm.showWaypointAltitudes", false),
    activeSubMissionIndex: null,

    drawing: false,
    drawMode: "poly",
    drawTool: "polygon",
    editMode: true,
    measureMode: false,
    measurePoints: [],
    currentProjectId: null,
    currentProjectUpdatedAt: null,
    projectDirty: false,

    history: [{ polygon: [], waypoints: [] }],
    historyIndex: 0,
    selectedWaypointIndex: null,
    resumeBreakpointIndex: null,
    effectiveRotation: 0,
    localTifSlots: [null, null, null, null],
    terrainStatus: {
      type: "standby",
      message: "Status: Standby",
    },
    photoPoiResult: null,
    sdCardAuditReport: null,

    streamerPanelOpen: false,
    streamerConnected: false,
    streamerUnit: null,
    telemetry: null,
    trail: [],
    videoUrl: null,

    modal: "none",
    mapBase: readPref<"googleHybrid" | "googleSatellite" | "sat" | "osm">(
      "twm.mapBase",
      "googleHybrid",
    ),
    wpWarningDismissed: false,
    areaTooLargeDismissed: false,
    fitRequest: 0,
  };
}

function pushHistory(
  prev: AppState,
  poly: Pt[],
  wps: Waypoint[],
  centerline?: Pt[],
) {
  const nextSnapshot: HistorySnapshot = {
    polygon: poly.slice(),
    centerline: (centerline ?? prev.centerline ?? []).slice(),
    waypoints: wps.slice(),
  };
  const sliced = prev.history.slice(0, prev.historyIndex + 1);
  sliced.push(nextSnapshot);
  if (sliced.length > 30) sliced.shift();
  return {
    history: sliced,
    historyIndex: sliced.length - 1,
  };
}

export function isValidTelemetryPosition(t: StreamerTelemetry): boolean {
  if (t.lat == null || t.lon == null) return false;
  if (t.lat === 0 && t.lon === 0) return false;
  if (t.gps_fix_valid !== undefined && t.gps_fix_valid !== null) {
    if (!t.gps_fix_valid) return false;
  } else if (t.gps_locked !== undefined && t.gps_locked !== null) {
    if (!t.gps_locked) return false;
  }
  if (t.gps_age_ms != null && t.gps_age_ms > 3000) return false;
  return true;
}

interface AppContextValue {
  state: AppState;
  patch: (partial: Partial<AppState>) => void;
  openModal: (m: OpenModal) => void;
  closeModal: () => void;
  setSidebarOpen: (open: boolean) => void;
  setActiveTab: (tab: SidebarTab) => void;
  toggleTheme: () => void;
  toggleLanguage: () => void;
  setMapBase: (base: "googleHybrid" | "googleSatellite" | "sat" | "osm") => void;
  setPolygon: (pts: Pt[], saveToHistory?: boolean) => void;
  setCenterline: (pts: Pt[], saveToHistory?: boolean) => void;
  setOrbitCenter: (pt: Pt | null) => void;
  setTakeoff: (pt: Pt | null) => void;
  addArea: (name?: string, pts?: Pt[]) => void;
  selectArea: (index: number) => void;
  renameArea: (index: number, name: string) => void;
  deleteArea: (index: number) => void;
  toggleAreaLock: (index: number) => void;
  scalePolygonArea: (factor: number) => void;
  applyPhotoPoi: (res: PhotoPoiResult) => void;
  applyResumeMission: (wps: Waypoint[], breakpointIdx?: number | null) => void;
  addMeasurePoint: (pt: Pt) => void;
  clearMeasure: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  updateWaypoint: (index: number, updated: Partial<Waypoint>, saveToHistory?: boolean) => void;
  deleteWaypoint: (index: number) => void;
  setWaypoints: (wps: Waypoint[], saveToHistory?: boolean) => void;
  selectWaypoint: (index: number | null) => void;
  setParams: (partial: Partial<GridParams>) => void;
  setExportParams: (partial: Partial<KmzParams>) => void;
  setTifSlot: (index: number, slot: DemSlot | null) => void;
  setTerrainStatus: (status: TerrainStatus) => void;
  applyGrid: (result: GridResult) => void;
  applyCorridor: (result: CorridorResult) => void;
  setMetrics: (m: Metrics | null) => void;
  clearArea: () => void;
  setDrawMode: (mode: DrawMode) => void;
  restoreDraft: () => boolean;
  clearDraft: () => void;
  refreshCompanionStatus: (fromUserGesture?: boolean) => Promise<CompanionStatus>;
  connectStreamer: (unit: DiscoveredUnit) => Promise<void>;
  disconnectStreamer: () => void;
  toasts: Toast[];
  toast: (message: string, type?: Toast["type"]) => void;
  dismissToast: (id: number) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(getInitialState);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const stopTelemetryRef = useRef<(() => void) | null>(null);

  const toast = useCallback((message: string, type: Toast["type"] = "info") => {
    setToasts((prev) => {
      if (prev.some((t) => t.message === message)) return prev;
      const id = ++toastId.current;
      const trimmed = prev.length >= 2 ? prev.slice(-1) : prev;
      window.setTimeout(() => {
        setToasts((curr) => curr.filter((t) => t.id !== id));
      }, 3600);
      return [...trimmed, { id, type, message }];
    });
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const patch = useCallback((partial: Partial<AppState>) => {
    if (partial.params) writePref("twm.params", partial.params);
    if (partial.exportParams) writePref("twm.exportParams", partial.exportParams);
    if (partial.batteryLimit !== undefined) writePref("twm.batteryLimit", partial.batteryLimit);
    if (partial.batteryDurationMinutes !== undefined) writePref("twm.batteryDurationMinutes", partial.batteryDurationMinutes);
    if (partial.followTerrainMinAlt !== undefined) writePref("twm.followTerrainMinAlt", partial.followTerrainMinAlt);
    if (partial.followTerrainMaxAlt !== undefined) writePref("twm.followTerrainMaxAlt", partial.followTerrainMaxAlt);
    if (partial.showWaypointAltitudes !== undefined) writePref("twm.showWaypointAltitudes", partial.showWaypointAltitudes);
    if (partial.autoSplitByBattery !== undefined) writePref("twm.autoSplitByBattery", partial.autoSplitByBattery);
    if (partial.splitByTakeoff !== undefined) writePref("twm.splitByTakeoff", partial.splitByTakeoff);
    if (partial.sidebarOpen !== undefined) writePref("twm.sidebarOpen", partial.sidebarOpen);
    if (partial.takeoffRadiusM !== undefined) writePref("twm.takeoffRadiusM", partial.takeoffRadiusM);

    setState((prev) => {
      const next = { ...prev, ...partial };
      if (
        partial.autoSplitByBattery === true &&
        prev.metrics &&
        typeof prev.metrics.battery === "number" &&
        prev.metrics.battery > 0
      ) {
        next.splitCount = Math.max(1, Math.min(8, prev.metrics.battery));
      }
      if (
        next.areas.length > 0 &&
        (partial.missionName !== undefined ||
          partial.splitCount !== undefined ||
          partial.takeoff !== undefined)
      ) {
        next.areas = next.areas.map((a, idx) =>
          idx === next.activeAreaIndex
            ? {
                ...a,
                name: next.missionName,
                splitCount: next.splitCount,
                takeoffPoint: next.takeoff,
                takeoffElevation: next.takeoffElevation,
              }
            : a,
        );
      }
      return next;
    });
  }, []);

  const openModal = useCallback((m: OpenModal) => {
    setState((prev) => ({ ...prev, modal: m }));
  }, []);

  const closeModal = useCallback(() => {
    setState((prev) => ({ ...prev, modal: "none" }));
  }, []);

  const setSidebarOpen = useCallback((open: boolean) => {
    writePref("twm.sidebarOpen", open);
    setState((prev) => ({ ...prev, sidebarOpen: open }));
  }, []);

  const setActiveTab = useCallback((tab: SidebarTab) => {
    setState((prev) => ({ ...prev, activeTab: tab, sidebarOpen: true }));
  }, []);

  const toggleTheme = useCallback(() => {
    setState((prev) => {
      const next: Theme = prev.theme === "dark" ? "light" : "dark";
      writePref("twm.theme", next);
      return { ...prev, theme: next };
    });
  }, []);

  const toggleLanguage = useCallback(() => {
    setState((prev) => {
      const next: Lang = prev.lang === "id" ? "en" : "id";
      writePref("twm.lang", next);
      return { ...prev, lang: next };
    });
  }, []);

  const setMapBase = useCallback((base: "googleHybrid" | "googleSatellite" | "sat" | "osm") => {
    writePref("twm.mapBase", base);
    setState((prev) => ({ ...prev, mapBase: base }));
  }, []);

  const setDrawMode = useCallback((mode: DrawMode) => {
    setState((prev) => {
      if (mode === "corridor") {
        return {
          ...prev,
          drawMode: mode,
          activeTab: "corridor",
          orbit3dViewMode: false,
          params: {
            ...prev.params,
            mode_3d: false,
            corridor_width: Math.min(500, Math.max(10, prev.params.corridor_width ?? 60)),
          },
          exportParams: {
            ...prev.exportParams,
            heading_mode: "followWayline",
            turn_mode: "stop",
            gimbal_pitch: -90,
          },
        };
      }
      if (mode === "orbit") {
        const synced = syncOrbitDerivations(prev.params);
        return {
          ...prev,
          drawMode: mode,
          activeTab: "orbit",
          params: synced,
          exportParams: {
            ...prev.exportParams,
            heading_mode: "smoothTransition",
            turn_mode: "curve",
            gimbal_pitch: synced.orbit_gimbal_pitch ?? -35,
          },
        };
      }
      return {
        ...prev,
        drawMode: mode,
        orbit3dViewMode: false,
        activeTab: prev.activeTab === "corridor" || prev.activeTab === "orbit" ? "camera" : prev.activeTab,
      };
    });
  }, []);

  const setPolygon = useCallback((pts: Pt[], saveToHistory = true) => {
    setState((prev) => {
      const hist = saveToHistory
        ? pushHistory(prev, pts, [])
        : { history: prev.history, historyIndex: prev.historyIndex };
      let nextAreas = prev.areas;
      let nextActiveIdx = prev.activeAreaIndex;
      if (pts.length >= 3) {
        if (prev.areas.length === 0) {
          nextAreas = [
            {
              id: `area_${Date.now()}`,
              name: prev.missionName || "Blok 1",
              polygon: pts,
              color: getAreaColorByIndex(0),
              splitCount: prev.splitCount,
              takeoffPoint: prev.takeoff,
              takeoffElevation: prev.takeoffElevation,
            },
          ];
          nextActiveIdx = 0;
        } else {
          nextAreas = prev.areas.map((a, idx) =>
            idx === prev.activeAreaIndex ? { ...a, polygon: pts } : a,
          );
        }
      } else if (prev.areas.length > 0) {
        nextAreas = prev.areas.map((a, idx) =>
          idx === prev.activeAreaIndex ? { ...a, polygon: pts } : a,
        );
      }

      return {
        ...prev,
        polygon: pts,
        areas: nextAreas,
        activeAreaIndex: nextActiveIdx,
        ...hist,
        waypoints: [],
        corners: [],
        metrics: null,
        projectDirty: true,
      };
    });
  }, []);

  const setOrbitCenter = useCallback((pt: Pt | null) => {
    setState((prev) => ({
      ...prev,
      orbitCenter: pt,
      waypoints: [],
      predictedShots: [],
      orbitSmoothTrajectory: [],
      corners: [],
      metrics: null,
      projectDirty: true,
      fitRequest: pt ? Date.now() : prev.fitRequest,
    }));
  }, []);

  const setTakeoff = useCallback(
    (pt: Pt | null) => {
      if (!pt) {
        setState((prev) => ({
          ...prev,
          takeoff: null,
          takeoffElevation: null,
          takeoffWarningDistance: null,
          selectingTakeoff: false,
        }));
        return;
      }
      setState((prev) => {
        const boundary =
          prev.drawMode === "corridor"
            ? prev.centerline
            : prev.drawMode === "orbit"
              ? prev.orbitCenter
                ? [prev.orbitCenter]
                : prev.corners
              : prev.polygon;
        const clamped = clampTakeoffTo2km(
          pt,
          boundary,
          prev.drawMode !== "corridor",
        );
        if (clamped.wasClamped) {
          toast("Titik Takeoff dibatasi maksimal 2 km dari tepi area.", "warning");
        }

        let nextStartPoint = prev.params.start_point;
        let nextWaypoints = prev.waypoints;
        let nextCorners = prev.corners;
        if (!prev.manualEntryOverride && prev.waypoints.length >= 2) {
          const opt = autoOptimizeFlightEntry(
            clamped.clampedPt,
            prev.waypoints,
            prev.params.start_point,
            prev.drawMode === "corridor",
            prev.centerline,
          );
          nextStartPoint = opt.startPoint;
          if (opt.shouldReverse && prev.drawMode !== "orbit") {
            nextWaypoints = prev.waypoints.toReversed();
            nextCorners = prev.corners.toReversed();
          }
        }
        const nextParams = { ...prev.params, start_point: nextStartPoint, takeoff_point: clamped.clampedPt };
        writePref("twm.params", nextParams);

        const nextAreas =
          prev.areas.length > 0
            ? prev.areas.map((a, idx) =>
                idx === prev.activeAreaIndex
                  ? { ...a, takeoffPoint: clamped.clampedPt, takeoffElevation: null }
                  : a,
              )
            : prev.areas;

        return {
          ...prev,
          takeoff: clamped.clampedPt,
          takeoffElevation: null,
          takeoffWarningDistance: clamped.distanceM > 500 ? Math.round(clamped.distanceM) : null,
          selectingTakeoff: false,
          params: nextParams,
          waypoints: nextWaypoints,
          corners: nextCorners,
          areas: nextAreas,
          projectDirty: true,
        };
      });
    },
    [toast],
  );

  const addArea = useCallback((name?: string, pts: Pt[] = []) => {
    setState((prev) => {
      const idx = prev.areas.length;
      const areaName = name?.trim() || `Blok ${idx + 1}`;
      const newArea: MissionArea = {
        id: `area_${Date.now()}_${idx}`,
        name: areaName,
        polygon: pts,
        color: getAreaColorByIndex(idx),
        splitCount: 1,
        takeoffPoint: prev.takeoff,
        takeoffElevation: prev.takeoffElevation,
      };
      const synced = prev.areas.map((a, i) =>
        i === prev.activeAreaIndex
          ? {
              ...a,
              polygon: prev.polygon,
              splitCount: prev.splitCount,
              takeoffPoint: prev.takeoff,
              takeoffElevation: prev.takeoffElevation,
            }
          : a,
      );
      return {
        ...prev,
        areas: [...synced, newArea],
        activeAreaIndex: synced.length,
        multiAreaPanelOpen: true,
        drawMode: "poly",
        polygon: pts,
        waypoints: [],
        corners: [],
        metrics: null,
        splitCount: 1,
        drawing: pts.length < 3,
        projectDirty: true,
      };
    });
  }, []);

  const selectArea = useCallback((index: number) => {
    setState((prev) => {
      if (index < 0 || index >= prev.areas.length) return prev;
      const synced = prev.areas.map((a, i) =>
        i === prev.activeAreaIndex
          ? {
              ...a,
              polygon: prev.polygon,
              splitCount: prev.splitCount,
              takeoffPoint: prev.takeoff,
              takeoffElevation: prev.takeoffElevation,
            }
          : a,
      );
      const target = synced[index];
      return {
        ...prev,
        areas: synced,
        activeAreaIndex: index,
        drawMode: "poly",
        polygon: target.polygon,
        splitCount: target.splitCount || 1,
        takeoff: target.takeoffPoint ?? prev.takeoff,
        takeoffElevation: target.takeoffElevation ?? null,
        waypoints: [],
        corners: [],
        metrics: null,
        fitRequest: Date.now(),
      };
    });
  }, []);

  const renameArea = useCallback((index: number, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      missionName: index === prev.activeAreaIndex ? trimmed : prev.missionName,
      areas: prev.areas.map((a, i) => (i === index ? { ...a, name: trimmed } : a)),
      projectDirty: true,
    }));
  }, []);

  const deleteArea = useCallback((index: number) => {
    setState((prev) => {
      if (prev.areas.length <= 1) {
        return {
          ...prev,
          areas: [],
          activeAreaIndex: 0,
          polygon: [],
          waypoints: [],
          corners: [],
          metrics: null,
          projectDirty: true,
        };
      }
      const remaining = prev.areas.filter((_, i) => i !== index);
      const nextIdx = Math.min(index, remaining.length - 1);
      const active = remaining[nextIdx];
      return {
        ...prev,
        areas: remaining,
        activeAreaIndex: nextIdx,
        polygon: active.polygon,
        splitCount: active.splitCount || 1,
        takeoff: active.takeoffPoint ?? prev.takeoff,
        waypoints: [],
        corners: [],
        metrics: null,
        projectDirty: true,
      };
    });
  }, []);

  const toggleAreaLock = useCallback((index: number) => {
    setState((prev) => ({
      ...prev,
      areas: prev.areas.map((a, i) => (i === index ? { ...a, isLocked: !a.isLocked } : a)),
    }));
  }, []);

  const scalePolygonArea = useCallback((factor: number) => {
    setState((prev) => {
      if (prev.polygon.length < 3) return prev;
      const centroid = ringCentroid(prev.polygon);
      if (!centroid) return prev;
      const scaled = prev.polygon.map((p) => ({
        lat: centroid.lat + (p.lat - centroid.lat) * factor,
        lng: centroid.lng + (p.lng - centroid.lng) * factor,
      }));
      const hist = pushHistory(prev, scaled, []);
      const nextAreas = prev.areas.map((a, idx) =>
        idx === prev.activeAreaIndex ? { ...a, polygon: scaled } : a,
      );
      return {
        ...prev,
        ...hist,
        polygon: scaled,
        areas: nextAreas,
        waypoints: [],
        corners: [],
        metrics: null,
        projectDirty: true,
      };
    });
  }, []);

  const applyPhotoPoi = useCallback((res: PhotoPoiResult) => {
    setState((prev) => {
      const estHeight = Math.max(15, Math.min(115, res.effectiveHeight || 45));
      const synced = syncOrbitDerivations({
        ...prev.params,
        orbit_structure_height: estHeight,
        orbit_alt_bottom: prev.params.orbit_alt_bottom ?? 15,
        orbit_alt_top: Math.max(25, Math.min(120, Math.round(estHeight + 5))),
      });
      return {
        ...prev,
        photoPoiResult: res,
        drawMode: "orbit",
        activeTab: "orbit",
        orbitCenter: { lat: res.lat, lng: res.lng },
        params: synced,
        waypoints: [],
        predictedShots: [],
        corners: [],
        metrics: null,
        projectDirty: true,
        fitRequest: Date.now(),
      };
    });
  }, []);

  const applyResumeMission = useCallback((wps: Waypoint[], breakpointIdx: number | null = null) => {
    setState((prev) => {
      const hist = pushHistory(prev, prev.polygon, wps);
      return {
        ...prev,
        ...hist,
        waypoints: wps,
        resumeBreakpointIndex: breakpointIdx,
        predictedShots: [],
        projectDirty: true,
      };
    });
  }, []);

  const addMeasurePoint = useCallback((pt: Pt) => {
    setState((prev) => ({ ...prev, measurePoints: [...prev.measurePoints, pt] }));
  }, []);

  const clearMeasure = useCallback(() => {
    setState((prev) => ({ ...prev, measurePoints: [], measureMode: false }));
  }, []);

  const setCenterline = useCallback((pts: Pt[], saveToHistory = true) => {
    setState((prev) => {
      const hist = saveToHistory
        ? pushHistory(prev, prev.polygon, [], pts)
        : { history: prev.history, historyIndex: prev.historyIndex };
      return {
        ...prev,
        centerline: pts,
        ...hist,
        waypoints: [],
        predictedShots: [],
        corners: [],
        metrics: null,
        projectDirty: true,
      };
    });
  }, []);

  const undo = useCallback(() => {
    setState((prev) => {
      if (prev.historyIndex <= 0) return prev;
      const newIndex = prev.historyIndex - 1;
      const snap = prev.history[newIndex];
      if (!snap) return prev;
      return {
        ...prev,
        historyIndex: newIndex,
        polygon: snap.polygon,
        centerline: snap.centerline ?? [],
        waypoints: snap.waypoints,
        projectDirty: true,
      };
    });
  }, []);

  const redo = useCallback(() => {
    setState((prev) => {
      if (prev.historyIndex >= prev.history.length - 1) return prev;
      const newIndex = prev.historyIndex + 1;
      const snap = prev.history[newIndex];
      if (!snap) return prev;
      return {
        ...prev,
        historyIndex: newIndex,
        polygon: snap.polygon,
        centerline: snap.centerline ?? [],
        waypoints: snap.waypoints,
        projectDirty: true,
      };
    });
  }, []);

  const updateWaypoint = useCallback(
    (index: number, updated: Partial<Waypoint>, saveToHistory = true) => {
      setState((prev) => {
        if (index < 0 || index >= prev.waypoints.length) return prev;
        const nextWps = prev.waypoints.with(index, { ...prev.waypoints[index], ...updated });
        const hist = saveToHistory
          ? pushHistory(prev, prev.polygon, nextWps)
          : { history: prev.history, historyIndex: prev.historyIndex };
        return { ...prev, ...hist, waypoints: nextWps, projectDirty: true };
      });
    },
    [],
  );

  const deleteWaypoint = useCallback((index: number) => {
    setState((prev) => {
      if (index < 0 || index >= prev.waypoints.length) return prev;
      const nextWps = prev.waypoints.filter((_, i) => i !== index);
      const hist = pushHistory(prev, prev.polygon, nextWps);
      return {
        ...prev,
        ...hist,
        waypoints: nextWps,
        selectedWaypointIndex:
          prev.selectedWaypointIndex === index
            ? null
            : prev.selectedWaypointIndex !== null && prev.selectedWaypointIndex > index
              ? prev.selectedWaypointIndex - 1
              : prev.selectedWaypointIndex,
        projectDirty: true,
      };
    });
  }, []);

  const setWaypoints = useCallback((wps: Waypoint[], saveToHistory = true) => {
    setState((prev) => {
      const hist = saveToHistory
        ? pushHistory(prev, prev.polygon, wps)
        : { history: prev.history, historyIndex: prev.historyIndex };
      return { ...prev, ...hist, waypoints: wps, projectDirty: true };
    });
  }, []);

  const selectWaypoint = useCallback((index: number | null) => {
    setState((prev) => ({ ...prev, selectedWaypointIndex: index }));
  }, []);

  const setParams = useCallback((partial: Partial<GridParams>) => {
    setState((prev) => {
      let next: GridParams = { ...prev.params, ...partial };
      if (next.overshoot !== undefined) {
        next.overshoot = Math.min(30, Math.max(0, next.overshoot));
      }
      if (prev.drawMode === "corridor") {
        next.mode_3d = false;
        if (next.corridor_width !== undefined) {
          next.corridor_width = Math.min(500, Math.max(10, next.corridor_width));
        }
      } else if (prev.drawMode === "orbit") {
        const directStructEdit =
          partial.orbit_tiers !== undefined ||
          partial.orbit_helix_revolutions !== undefined ||
          partial.orbit_points_per_ring !== undefined;
        if (directStructEdit) {
          const eff = getEffectiveOrbitParams(next);
          const drone = resolveDroneSpec(next.drone, next.camera_mode, {
            sensorWidthMm: next.custom_sensor_width_mm,
            sensorHeightMm: next.custom_sensor_height_mm,
            focalLengthMm: next.custom_focal_length_mm,
            imageWidthPx: next.custom_image_width_px,
            imageHeightPx: next.custom_image_height_px,
            minShutterSec: next.custom_min_shutter_sec,
            maxFlightSpeedMs: next.custom_max_speed_ms,
          });
          if (
            partial.orbit_tiers !== undefined ||
            partial.orbit_helix_revolutions !== undefined
          ) {
            next.orbit_vertical_overlap =
              (next.orbit_pattern ?? "helix") === "helix"
                ? Math.round(
                    calculateHelixSidelap({
                      radiusM: eff.avgRadius,
                      structureDiameterM: eff.avgDiameter,
                      altBottomM: eff.altBottom,
                      altTopM: eff.altTop,
                      revolutions: next.orbit_helix_revolutions ?? 3,
                      drone,
                    }),
                  )
                : Math.round(
                    calculateOrbitVerticalOverlap({
                      radiusM: eff.avgRadius,
                      altBottomM: eff.altBottom,
                      altTopM: eff.altTop,
                      tiers: next.orbit_tiers ?? 3,
                      drone,
                      structureDiameterM: eff.avgDiameter,
                    }),
                  );
          }
          if (partial.orbit_points_per_ring !== undefined) {
            next.orbit_horizontal_overlap = Math.round(
              calculateOrbitHorizontalOverlap({
                radiusM: eff.avgRadius,
                drone,
                structureDiameterM: eff.avgDiameter,
                pointsPerRing: next.orbit_points_per_ring ?? 18,
              }),
            );
          }
        } else {
          const orbitFieldChanged =
            partial.orbit_pattern !== undefined ||
            partial.orbit_vertical_overlap !== undefined ||
            partial.orbit_horizontal_overlap !== undefined ||
            partial.orbit_radius !== undefined ||
            partial.orbit_radius_top !== undefined ||
            partial.orbit_structure_diameter !== undefined ||
            partial.orbit_structure_diameter_top !== undefined ||
            partial.orbit_alt_bottom !== undefined ||
            partial.orbit_alt_top !== undefined ||
            partial.trigger_mode !== undefined ||
            partial.drone !== undefined ||
            partial.camera_mode !== undefined;
          if (orbitFieldChanged) {
            next = syncOrbitDerivations(next);
          }
        }
      }
      writePref("twm.params", next);

      let nextWps = prev.waypoints;
      let nextCorners = prev.corners;
      if (
        partial.start_point &&
        partial.start_point !== prev.params.start_point &&
        prev.waypoints.length >= 2 &&
        prev.drawMode !== "orbit"
      ) {
        nextWps = prev.waypoints.toReversed();
        nextCorners = prev.corners.toReversed();
      }

      return {
        ...prev,
        params: next,
        waypoints: nextWps,
        corners: nextCorners,
        manualEntryOverride: partial.start_point ? true : prev.manualEntryOverride,
        projectDirty: true,
      };
    });
  }, []);

  const setExportParams = useCallback((partial: Partial<KmzParams>) => {
    setState((prev) => {
      const next = { ...prev.exportParams, ...partial };
      if (prev.drawMode === "corridor") {
        next.heading_mode = "followWayline";
        next.turn_mode = "stop";
        next.gimbal_pitch = -90;
      }
      writePref("twm.exportParams", next);
      return { ...prev, exportParams: next, projectDirty: true };
    });
  }, []);

  const applyGrid = useCallback((result: GridResult) => {
    setState((prev) => {
      const nextHistory = prev.history[prev.historyIndex]
        ? prev.history.with(prev.historyIndex, {
            ...prev.history[prev.historyIndex],
            waypoints: result.waypoints,
          })
        : prev.history;
      return {
        ...prev,
        history: nextHistory,
        waypoints: result.waypoints,
        predictedShots: result.predicted_shots ?? [],
        corners: result.corners,
        splitCutIndices: result.split_cut_indices ?? prev.splitCutIndices,
        orbitSmoothTrajectory: result.smooth_trajectory ?? [],
        longSwathBearing: result.long_swath_bearing,
        effectiveRotation:
          result.effective_rotation !== undefined
            ? result.effective_rotation
            : prev.effectiveRotation,
      };
    });
  }, []);

  const applyCorridor = useCallback((result: CorridorResult) => {
    setState((prev) => {
      const nextHistory = prev.history[prev.historyIndex]
        ? prev.history.with(prev.historyIndex, {
            ...prev.history[prev.historyIndex],
            waypoints: result.waypoints,
          })
        : prev.history;
      return {
        ...prev,
        history: nextHistory,
        waypoints: result.waypoints,
        predictedShots: result.predicted_shots ?? [],
        corridorPolygon: result.corridor_polygon,
        stationCuts: result.station_cuts_m,
        splitCutIndices: result.split_cut_indices,
      };
    });
  }, []);

  const setMetrics = useCallback((m: Metrics | null) => {
    setState((prev) => {
      let nextSplitCount = prev.splitCount;
      if (prev.autoSplitByBattery && m && m.battery > 0) {
        nextSplitCount = Math.max(1, Math.min(8, m.battery));
      }
      return { ...prev, metrics: m, splitCount: nextSplitCount };
    });
  }, []);

  const setTifSlot = useCallback((index: number, slot: DemSlot | null) => {
    setState((prev) => {
      const nextSlots = prev.localTifSlots.with(index, slot);
      return { ...prev, localTifSlots: nextSlots, projectDirty: true };
    });
  }, []);

  const setTerrainStatus = useCallback((status: TerrainStatus) => {
    setState((prev) => ({ ...prev, terrainStatus: status }));
  }, []);

  // Autosave draft to localStorage
  useEffect(() => {
    if (
      !state.projectDirty ||
      (state.polygon.length === 0 &&
        state.centerline.length === 0 &&
        state.orbitCenter === null)
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      saveDraft({
        app: "wandrone-mapper",
        version: 3,
        missionName: state.missionName,
        polygon: state.polygon,
        centerline: state.centerline,
        corridorPolygon: state.corridorPolygon,
        orbitCenterPoint: state.orbitCenter,
        isOrbit: state.drawMode === "orbit",
        areas: state.areas,
        activeAreaIndex: state.activeAreaIndex,
        drawMode: state.drawMode,
        waypoints: state.waypoints,
        params: state.params,
        exportParams: state.exportParams,
        takeoff: state.takeoff,
        takeoffElevation: state.takeoffElevation,
        batteryLimit: state.batteryLimit,
        batteryDurationMinutes: state.batteryDurationMinutes,
        splitCount: state.splitCount,
        autoSplitByBattery: state.autoSplitByBattery,
        splitByTakeoff: state.splitByTakeoff,
        followTerrain: state.followTerrain,
        followTerrainMinAlt: state.followTerrainMinAlt,
        followTerrainMaxAlt: state.followTerrainMaxAlt,
        demSource: state.demSource,
        stationCuts: state.stationCuts,
        splitCutIndices: state.splitCutIndices,
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [state]);

  const restoreDraft = useCallback(() => {
    const draft = loadDraft();
    if (!draft) return false;
    const d = draft.data;
    if (
      !d.polygon?.length &&
      !d.centerline?.length &&
      !d.waypoints?.length &&
      !d.orbitCenterPoint
    ) {
      return false;
    }
    const resolvedMode =
      d.drawMode || (d.isOrbit ? "orbit" : d.centerline?.length ? "corridor" : "poly");

    setState((prev) => ({
      ...prev,
      missionName: d.missionName || prev.missionName,
      polygon: d.polygon || [],
      centerline: d.centerline || [],
      corridorPolygon: d.corridorPolygon || [],
      orbitCenter: d.orbitCenterPoint ?? null,
      areas: d.areas ?? [],
      activeAreaIndex: d.activeAreaIndex ?? 0,
      drawMode: resolvedMode,
      activeTab:
        resolvedMode === "orbit"
          ? "orbit"
          : resolvedMode === "corridor"
            ? "corridor"
            : "camera",
      stationCuts: d.stationCuts || [],
      splitCutIndices: d.splitCutIndices || [],
      waypoints: d.waypoints || [],
      params: { ...prev.params, ...(d.params || {}) },
      exportParams: { ...prev.exportParams, ...(d.exportParams || {}) },
      takeoff: d.takeoff || null,
      takeoffElevation: d.takeoffElevation ?? null,
      projectDirty: true,
      fitRequest: Date.now(),
      history: [{ polygon: d.polygon || [], centerline: d.centerline || [], waypoints: d.waypoints || [] }],
      historyIndex: 0,
    }));
    toast("Draf misi terakhir dipulihkan.", "success");
    return true;
  }, [toast]);

  const clearDraft = useCallback(() => {
    clearStorageDraft();
  }, []);

  const clearArea = useCallback(() => {
    clearStorageDraft();
    setState((prev) => {
      const hasWork =
        prev.polygon.length > 0 ||
        prev.centerline.length > 0 ||
        prev.waypoints.length > 0 ||
        prev.orbitCenter !== null;
      const hist = hasWork
        ? pushHistory(prev, [], [], [])
        : { history: prev.history, historyIndex: prev.historyIndex };
      return {
        ...prev,
        polygon: [],
        centerline: [],
        corridorPolygon: [],
        orbitCenter: null,
        orbitSmoothTrajectory: [],
        orbit3dViewMode: false,
        areas: [],
        activeAreaIndex: 0,
        stationCuts: [],
        splitCutIndices: [],
        predictedShots: [],
        ...hist,
        selectedWaypointIndex: null,
        resumeBreakpointIndex: null,
        waypoints: [],
        corners: [],
        metrics: null,
        takeoff: null,
        takeoffElevation: null,
        contourLines: [],
        photoPoiResult: null,
        drawing: false,
        selectingTakeoff: false,
        measureMode: false,
        measurePoints: [],
        projectDirty: false,
      };
    });
  }, []);

  // LNA-safe companion probe: only auto-connects when permission is already 'granted' or explicitly requested
  const refreshCompanionStatus = useCallback(async (fromUserGesture = false) => {
    if (fromUserGesture) {
      setState((prev) => ({
        ...prev,
        companion: { ...prev.companion, state: "connecting" },
      }));
    }
    const status = await companionClient.checkStatus(fromUserGesture);
    setState((prev) => ({ ...prev, companion: status }));
    return status;
  }, []);

  useEffect(() => {
    void refreshCompanionStatus(false);
  }, [refreshCompanionStatus]);

  const connectStreamer = useCallback(
    async (unit: DiscoveredUnit) => {
      const viaCompanion = state.companion.state === "connected";
      let codec = "h265";
      if (viaCompanion) {
        try {
          const status = await companionClient.streamerStatus(
            unit.host,
            unit.port,
            unit.user,
            unit.pass,
          );
          if (typeof status.codec === "string") codec = status.codec;
        } catch {
          // continue directly to telemetry WS
        }
      }

      stopTelemetryRef.current?.();
      stopTelemetryRef.current = companionClient.openStreamerTelemetry(
        unit.host,
        unit.port,
        viaCompanion,
        (t) => {
          setState((prev) => {
            const hasPos = isValidTelemetryPosition(t);
            const trail = hasPos
              ? [...prev.trail, { lng: t.lon!, lat: t.lat! }].slice(-400)
              : prev.trail;
            return { ...prev, telemetry: t, trail };
          });
        },
        (msg) => toast(msg, "warning"),
      );

      setState((prev) => ({
        ...prev,
        streamerUnit: unit,
        streamerConnected: true,
        telemetry: null,
        trail: [],
        videoUrl: viaCompanion
          ? companionClient.getBridgeVideoUrl(unit.host, unit.port, codec)
          : null,
      }));
    },
    [state.companion.state, toast],
  );

  const disconnectStreamer = useCallback(() => {
    stopTelemetryRef.current?.();
    stopTelemetryRef.current = null;
    companionClient.closeTelemetry();
    setState((prev) => ({
      ...prev,
      streamerConnected: false,
      streamerUnit: null,
      telemetry: null,
      trail: [],
      videoUrl: null,
    }));
  }, []);

  const canUndo = state.historyIndex > 0;
  const canRedo = state.historyIndex < state.history.length - 1;

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      patch,
      openModal,
      closeModal,
      setSidebarOpen,
      setActiveTab,
      toggleTheme,
      toggleLanguage,
      setMapBase,
      setPolygon,
      setCenterline,
      setOrbitCenter,
      setTakeoff,
      addArea,
      selectArea,
      renameArea,
      deleteArea,
      toggleAreaLock,
      scalePolygonArea,
      applyPhotoPoi,
      applyResumeMission,
      addMeasurePoint,
      clearMeasure,
      undo,
      redo,
      canUndo,
      canRedo,
      updateWaypoint,
      deleteWaypoint,
      setWaypoints,
      selectWaypoint,
      setParams,
      setExportParams,
      setTifSlot,
      setTerrainStatus,
      applyGrid,
      applyCorridor,
      setMetrics,
      clearArea,
      setDrawMode,
      restoreDraft,
      clearDraft,
      refreshCompanionStatus,
      connectStreamer,
      disconnectStreamer,
      toasts,
      toast,
      dismissToast,
    }),
    [
      state,
      patch,
      openModal,
      closeModal,
      setSidebarOpen,
      setActiveTab,
      toggleTheme,
      toggleLanguage,
      setMapBase,
      setPolygon,
      setCenterline,
      setOrbitCenter,
      setTakeoff,
      addArea,
      selectArea,
      renameArea,
      deleteArea,
      toggleAreaLock,
      scalePolygonArea,
      applyPhotoPoi,
      applyResumeMission,
      addMeasurePoint,
      clearMeasure,
      undo,
      redo,
      canUndo,
      canRedo,
      updateWaypoint,
      deleteWaypoint,
      setWaypoints,
      selectWaypoint,
      setParams,
      setExportParams,
      setTifSlot,
      setTerrainStatus,
      applyGrid,
      applyCorridor,
      setMetrics,
      clearArea,
      setDrawMode,
      restoreDraft,
      clearDraft,
      refreshCompanionStatus,
      connectStreamer,
      disconnectStreamer,
      toasts,
      toast,
      dismissToast,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

import type { ProjectSnapshot, StoredProject } from "../types";
import type { AppState } from "../store/AppContext";

export function snapshotProject(state: AppState): ProjectSnapshot {
  const areas = state.areas ?? [];
  const syncedAreas =
    areas.length > 0
      ? areas.map((a, idx) =>
          idx === state.activeAreaIndex
            ? {
                ...a,
                name: state.missionName.trim() || a.name,
                polygon: state.polygon,
                splitCount: state.splitCount,
                takeoffPoint: state.takeoff,
                takeoffElevation: state.takeoffElevation,
              }
            : a,
        )
      : areas;

  return {
    app: "wandrone-mapper",
    version: 3,
    missionName: state.missionName.trim() || "Misi_Pemetaan",
    polygon: state.polygon,
    centerline: state.centerline,
    corridorPolygon: state.corridorPolygon,
    drawMode: state.drawMode,
    missionMode:
      state.drawMode === "orbit"
        ? "orbit"
        : state.drawMode === "corridor"
          ? "corridor"
          : "polygon",
    isOrbit: state.drawMode === "orbit",
    orbitCenterPoint: state.orbitCenter,
    areas: syncedAreas,
    activeAreaIndex: state.activeAreaIndex,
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
    terrainTolerance: 3.0,
    showWaypointAltitudes: state.showWaypointAltitudes,
    activeSubMissionIndex: state.activeSubMissionIndex,
    demSource: state.demSource,
    stationCuts: state.stationCuts,
    splitCutIndices: state.splitCutIndices,
  };
}

export function projectPatch(project: StoredProject): Partial<AppState> {
  const data = project.data;
  const resolvedMode =
    data.drawMode ??
    (data.isOrbit || data.missionMode === "orbit"
      ? "orbit"
      : data.centerline && data.centerline.length >= 2
        ? "corridor"
        : "poly");
  const areas = Array.isArray(data.areas) ? data.areas : [];
  const activeIdx = Math.max(0, Math.min(Math.max(0, areas.length - 1), data.activeAreaIndex ?? 0));
  const activeArea = areas[activeIdx];

  return {
    currentProjectId: project.id,
    currentProjectUpdatedAt: project.updated_at,
    projectDirty: false,
    missionName: activeArea?.name ?? data.missionName,
    polygon: activeArea?.polygon ?? data.polygon ?? [],
    centerline: data.centerline ?? [],
    corridorPolygon: data.corridorPolygon ?? [],
    orbitCenter: data.orbitCenterPoint ?? null,
    orbitSmoothTrajectory: [],
    areas,
    activeAreaIndex: activeIdx,
    drawMode: resolvedMode,
    activeTab:
      resolvedMode === "orbit" ? "orbit" : resolvedMode === "corridor" ? "corridor" : "camera",
    stationCuts: data.stationCuts ?? [],
    splitCutIndices: data.splitCutIndices ?? [],
    waypoints: data.waypoints ?? [],
    params: data.params,
    exportParams: data.exportParams,
    takeoff: activeArea?.takeoffPoint ?? data.takeoff ?? null,
    takeoffElevation: activeArea?.takeoffElevation ?? data.takeoffElevation ?? null,
    batteryLimit: data.batteryLimit,
    batteryDurationMinutes: data.batteryDurationMinutes ?? 20,
    splitCount: activeArea?.splitCount ?? data.splitCount,
    autoSplitByBattery: data.autoSplitByBattery ?? false,
    splitByTakeoff: data.splitByTakeoff ?? true,
    followTerrain: data.followTerrain,
    followTerrainMinAlt: data.followTerrainMinAlt ?? 40,
    followTerrainMaxAlt: data.followTerrainMaxAlt ?? 300,
    demSource: data.demSource,
    drawing: false,
    selectingTakeoff: false,
    metrics: null,
    fitRequest: Date.now(),
  };
}

export function emptyProjectPatch(): Partial<AppState> {
  return {
    currentProjectId: null,
    currentProjectUpdatedAt: null,
    projectDirty: false,
    missionName: "Misi_Pemetaan",
    polygon: [],
    centerline: [],
    corridorPolygon: [],
    orbitCenter: null,
    orbitSmoothTrajectory: [],
    areas: [],
    activeAreaIndex: 0,
    drawMode: "poly",
    activeTab: "camera",
    stationCuts: [],
    splitCutIndices: [],
    waypoints: [],
    predictedShots: [],
    corners: [],
    metrics: null,
    takeoff: null,
    takeoffElevation: null,
    contourLines: [],
    drawing: false,
    selectingTakeoff: false,
    photoPoiResult: null,
    resumeBreakpointIndex: null,
  };
}

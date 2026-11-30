import JSZip from "jszip";
import { stripDroneAndPartSuffix } from "../engine/drones";
import { engineClient } from "../engine/engineClient";
import { chunkWaypoints, getEffectiveSplitCuts } from "../engine/metrics";
import { splitOrbitWaypoints } from "../engine/orbit";
import { safeFileStem, saveBinaryFileBrowser } from "../platform/files";
import type { AppState } from "../store/AppContext";
import type { KmzParams, Waypoint } from "../types";
import { embedCoverIntoKmz, generateCoverBytes } from "./coverThumbnail";
import { snapshotProject } from "./project";

export function createNormalWaypoints(waypoints: Waypoint[], flightAlt: number): Waypoint[] {
  return waypoints.map((w) => ({
    ...w,
    alt: flightAlt,
    elevation: undefined,
  }));
}

export async function resolveTerrainWaypoints(
  waypoints: Waypoint[],
  state: AppState,
): Promise<Waypoint[]> {
  if (!state.takeoff) {
    throw new Error("Titik Takeoff harus ditentukan sebelum mengekspor misi Follow Terrain.");
  }
  const hasAllElev = waypoints.every(
    (w) => w.alt !== undefined && w.elevation !== undefined,
  );
  if (hasAllElev) return waypoints;

  const isTimeShoot = state.params.trigger_mode === "time_shoot";
  if (state.demSource === "local") {
    const files = state.localTifSlots
      .filter((s): s is NonNullable<typeof s> => s !== null && s.bytes instanceof ArrayBuffer)
      .map((s) => ({ name: s.name, buffer: s.bytes! }));
    if (files.length === 0) {
      throw new Error("File DEM GeoTIFF lokal belum dimuat.");
    }
    const res = await engineClient.followTerrainLocal(
      files,
      state.takeoff,
      waypoints,
      state.params.alt,
      isTimeShoot,
      3.0,
      state.followTerrainMinAlt,
      state.followTerrainMaxAlt,
    );
    return res.waypoints;
  }

  const res = await engineClient.followTerrainOnline(
    state.takeoff,
    waypoints,
    state.params.alt,
    state.demSource,
    isTimeShoot,
    3.0,
    state.followTerrainMinAlt,
    state.followTerrainMaxAlt,
  );
  return res.waypoints;
}

export interface BuiltKmzFile {
  filename: string;
  partIndex: number;
  mode: "normal" | "terrain";
  bytes: Uint8Array;
}

export async function buildMissionKmzFiles(state: AppState): Promise<BuiltKmzFile[]> {
  const isOrbit = state.drawMode === "orbit";
  const effectiveCuts = getEffectiveSplitCuts({
    drawMode: state.drawMode,
    splitCount: state.splitCount,
    splitCutIndices: state.splitCutIndices,
    waypoints: state.waypoints,
    corners: state.corners,
    takeoff: state.takeoff,
    splitByTakeoff: state.splitByTakeoff,
  });

  const chunks = isOrbit
    ? splitOrbitWaypoints(state.waypoints, state.params, state.splitCutIndices)
    : chunkWaypoints(state.waypoints, state.splitCount, effectiveCuts);
  const projectJson = JSON.stringify(snapshotProject(state));
  const stem = safeFileStem(stripDroneAndPartSuffix(state.missionName || "Misi_Pemetaan"));
  const isSplit = chunks.length > 1;

  const normalChunks =
    state.followTerrain && !isOrbit
      ? chunks.map((chunk) => createNormalWaypoints(chunk, state.params.alt))
      : chunks;

  let terrainChunks: Waypoint[][] | null = null;
  if (state.followTerrain && !isOrbit) {
    const resolvedAll = await resolveTerrainWaypoints(state.waypoints, state);
    terrainChunks = chunkWaypoints(resolvedAll, state.splitCount, effectiveCuts);
  }

  const cover = await generateCoverBytes(stem);
  const results: BuiltKmzFile[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const partNum = i + 1;
    const partLabel = isSplit ? ` (${partNum})` : "";
    const normalName =
      state.followTerrain && !isOrbit
        ? `${stem}${partLabel} (normal).kmz`
        : `${stem}${partLabel}.kmz`;

    const baseParams: KmzParams = {
      ...state.exportParams,
      default_alt: state.params.alt,
      speed: isOrbit ? (state.params.speed ?? state.exportParams.speed) : state.exportParams.speed,
      drone_key: state.params.drone,
      long_swath_bearing: state.longSwathBearing,
      project_json: projectJson,
      trigger_mode: state.params.trigger_mode,
      time_interval: state.params.time_interval,
      mission_name: `${stem}${partLabel}`,
      is_orbit: isOrbit,
      orbit_center_point: state.orbitCenter,
      orbit_turn_direction: state.params.orbit_turn_direction,
      orbit_gimbal_pitch: state.params.orbit_gimbal_pitch,
      gimbal_pitch: isOrbit
        ? (state.params.orbit_gimbal_pitch ?? -35)
        : (state.params.gimbal_pitch ?? state.exportParams.gimbal_pitch),
      heading_mode: isOrbit ? "smoothTransition" : state.exportParams.heading_mode,
      turn_mode: isOrbit ? "curve" : state.exportParams.turn_mode,
      aircraft_heading_mode: state.params.aircraft_heading_mode,
      fixed_heading_angle: state.params.fixed_heading_angle,
    };

    let normalBytes = await engineClient.buildKmz(normalChunks[i], baseParams);
    if (cover) {
      normalBytes = await embedCoverIntoKmz(
        normalBytes,
        `${stem}${partLabel}`,
        cover.pngBytes,
        cover.jpegBytes,
      );
    }
    results.push({
      filename: normalName,
      partIndex: partNum,
      mode: "normal",
      bytes: normalBytes,
    });

    if (terrainChunks) {
      const terrainName = `${stem}${partLabel} (follow terrain).kmz`;
      let terrainBytes = await engineClient.buildKmz(terrainChunks[i], {
        ...baseParams,
        mission_name: `${stem}${partLabel} Terrain`,
      });
      if (cover) {
        terrainBytes = await embedCoverIntoKmz(
          terrainBytes,
          `${stem}${partLabel} Terrain`,
          cover.pngBytes,
          cover.jpegBytes,
        );
      }
      results.push({
        filename: terrainName,
        partIndex: partNum,
        mode: "terrain",
        bytes: terrainBytes,
      });
    }
  }

  return results;
}

export async function exportKmzToBrowser(state: AppState): Promise<{
  count: number;
  filenames: string[];
}> {
  const files = await buildMissionKmzFiles(state);
  if (files.length === 0) throw new Error("Tidak ada rute untuk diekspor");

  if (files.length === 1) {
    const ok = await saveBinaryFileBrowser(
      files[0].filename,
      files[0].bytes,
      "application/vnd.google-earth.kmz",
      ".kmz",
    );
    if (!ok) return { count: 0, filenames: [] };
    return { count: 1, filenames: [files[0].filename] };
  }

  // Package multi-part / dual KMZ exports into a clean ZIP bundle for 1-click browser download
  const bundle = new JSZip();
  for (const f of files) {
    bundle.file(f.filename, f.bytes);
  }
  const stem = safeFileStem(stripDroneAndPartSuffix(state.missionName || "Misi_Pemetaan"));
  const zipBytes = await bundle.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  const zipName = `${stem} (${files.length} KMZ).zip`;
  const ok = await saveBinaryFileBrowser(zipName, zipBytes, "application/zip", ".zip");
  if (!ok) return { count: 0, filenames: [] };
  return { count: files.length, filenames: files.map((f) => f.filename) };
}

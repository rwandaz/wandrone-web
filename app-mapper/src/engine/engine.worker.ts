import { generateCorridor } from "./corridor";
import { generateContourLinesLocal, generateContourLinesOnline } from "./contour";
import {
  followTerrainLocalBuffers,
  followTerrainOnline,
  sampleTakeoffSurroundingLocal,
  sampleTakeoffSurroundingOnline,
} from "./dem";
import { generateGrid } from "./grid";
import { buildKmz } from "./kmz";
import { calculateMetrics, type MetricsOptions } from "./metrics";
import { generateOrbitMission } from "./orbit";
import { parseKmzPreview } from "./preview";
import { createResumeMission, createResumeMissionByDistance } from "./resume";
import type { CorridorParams, GridParams, KmzParams, Pt, Waypoint } from "../types";

export type EngineRequest =
  | { id: number; op: "generateGrid"; polygon: Pt[]; params: GridParams }
  | { id: number; op: "generateCorridor"; centerline: Pt[]; params: CorridorParams }
  | { id: number; op: "generateOrbit"; center: Pt; params: GridParams }
  | {
      id: number;
      op: "createResumeMission";
      originalWaypoints: Waypoint[];
      breakpointIndex: number;
      stepbackCount?: number;
    }
  | {
      id: number;
      op: "createResumeByDistance";
      originalWaypoints: Waypoint[];
      distanceMeters: number;
      missionAltitude: number;
      isTimeShoot?: boolean;
      frontlapPhotoDistM?: number;
    }
  | {
      id: number;
      op: "calculateMetrics";
      waypoints: Waypoint[];
      speedMps: number;
      batteryLimitMins: number;
      polygonAreaSqM: number;
      overridePhotoCount?: number;
      takeoff?: Pt;
      splitCount?: number;
      options?: MetricsOptions;
    }
  | { id: number; op: "buildKmz"; waypoints: Waypoint[]; params: KmzParams }
  | { id: number; op: "parseKmzPreview"; bytes: Uint8Array }
  | {
      id: number;
      op: "followTerrainLocal";
      files: Array<{ name: string; buffer: ArrayBuffer }>;
      takeoff: Pt;
      waypoints: Waypoint[];
      aglHeight: number;
      isTimeShoot?: boolean;
      toleranceM?: number;
      minAltFloor?: number;
      maxAltCeiling?: number;
    }
  | {
      id: number;
      op: "followTerrainOnline";
      takeoff: Pt;
      waypoints: Waypoint[];
      aglHeight: number;
      source: string;
      isTimeShoot?: boolean;
      toleranceM?: number;
      minAltFloor?: number;
      maxAltCeiling?: number;
    }
  | {
      id: number;
      op: "sampleTakeoffSurroundingLocal";
      files: Array<{ name: string; buffer: ArrayBuffer }>;
      takeoff: Pt;
      radiusM?: number;
    }
  | {
      id: number;
      op: "sampleTakeoffSurroundingOnline";
      takeoff: Pt;
      source: string;
      radiusM?: number;
    }
  | {
      id: number;
      op: "generateContourLinesLocal";
      files: Array<{ name: string; buffer: ArrayBuffer }>;
      boundary: Pt[];
      gridResolution?: number;
    }
  | {
      id: number;
      op: "generateContourLinesOnline";
      boundary: Pt[];
      source: string;
      gridResolution?: number;
    };

async function dispatch(req: EngineRequest): Promise<unknown> {
  switch (req.op) {
    case "generateGrid":
      return generateGrid(req.polygon, req.params);
    case "generateCorridor":
      return generateCorridor(req.centerline, req.params);
    case "generateOrbit":
      return generateOrbitMission(req.center, req.params);
    case "createResumeMission":
      return createResumeMission(req);
    case "createResumeByDistance":
      return createResumeMissionByDistance(req);
    case "calculateMetrics":
      return calculateMetrics(
        req.waypoints,
        req.speedMps,
        req.batteryLimitMins,
        req.polygonAreaSqM,
        req.overridePhotoCount,
        req.takeoff,
        req.splitCount,
        req.options,
      );
    case "buildKmz":
      return buildKmz(req.waypoints, req.params);
    case "parseKmzPreview":
      return parseKmzPreview(req.bytes);
    case "followTerrainLocal":
      return followTerrainLocalBuffers(
        req.files,
        req.takeoff,
        req.waypoints,
        req.aglHeight,
        req.isTimeShoot,
        req.toleranceM,
        req.minAltFloor,
        req.maxAltCeiling,
      );
    case "followTerrainOnline":
      return followTerrainOnline(
        req.takeoff,
        req.waypoints,
        req.aglHeight,
        req.source,
        req.isTimeShoot,
        req.toleranceM,
        req.minAltFloor,
        req.maxAltCeiling,
      );
    case "sampleTakeoffSurroundingLocal":
      return sampleTakeoffSurroundingLocal(req.files, req.takeoff, req.radiusM);
    case "sampleTakeoffSurroundingOnline":
      return sampleTakeoffSurroundingOnline(req.takeoff, req.source, req.radiusM);
    case "generateContourLinesLocal":
      return generateContourLinesLocal(req.files, req.boundary, req.gridResolution);
    case "generateContourLinesOnline":
      return generateContourLinesOnline(req.boundary, req.source, req.gridResolution);
  }
}

self.onmessage = async (event: MessageEvent<EngineRequest>) => {
  const req = event.data;
  try {
    const result = await dispatch(req);
    if (result instanceof Uint8Array) {
      const copy = result.slice();
      self.postMessage({ id: req.id, ok: true, result: copy }, { transfer: [copy.buffer] });
    } else {
      self.postMessage({ id: req.id, ok: true, result });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({ id: req.id, ok: false, error: message });
  }
};

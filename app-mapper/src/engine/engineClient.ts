import type {
  ContourLine,
  CorridorParams,
  CorridorResult,
  FollowTerrainResult,
  GridParams,
  GridResult,
  KmzParams,
  KmzPreview,
  Metrics,
  Pt,
  TakeoffSurrounding,
  Waypoint,
} from "../types";
import { generateCorridor } from "./corridor";
import { generateContourLinesLocal, generateContourLinesOnline } from "./contour";
import {
  calculateTakeoffSurroundingFromSamples,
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

interface WorkerReply {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: string;
}

let nextReqId = 1;
let workerInstance: Worker | null = null;
const pending = new Map<
  number,
  { resolve: (val: unknown) => void; reject: (err: Error) => void }
>();

function getWorker(): Worker | null {
  if (typeof Worker === "undefined") return null;
  if (!workerInstance) {
    workerInstance = new Worker(new URL("./engine.worker.ts", import.meta.url), {
      type: "module",
    });
    workerInstance.onmessage = (event: MessageEvent<WorkerReply>) => {
      const { id, ok, result, error } = event.data;
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      if (ok) entry.resolve(result);
      else entry.reject(new Error(error ?? "Worker compute error"));
    };
    workerInstance.onerror = (ev) => {
      for (const [id, entry] of pending.entries()) {
        pending.delete(id);
        entry.reject(new Error(ev.message || "Engine worker error"));
      }
      workerInstance = null;
    };
  }
  return workerInstance;
}

function callWorker<T>(
  payload: Record<string, unknown>,
  fallback: () => Promise<T> | T,
): Promise<T> {
  const worker = getWorker();
  if (!worker) {
    return Promise.resolve(fallback());
  }
  const id = nextReqId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject,
    });
    worker.postMessage({ id, ...payload });
  });
}

export const engineClient = {
  generateGrid(polygon: Pt[], params: GridParams): Promise<GridResult> {
    return callWorker({ op: "generateGrid", polygon, params }, () =>
      generateGrid(polygon, params),
    );
  },

  generateCorridorGrid(
    centerline: Pt[],
    params: CorridorParams,
  ): Promise<CorridorResult> {
    return callWorker({ op: "generateCorridor", centerline, params }, () =>
      generateCorridor(centerline, params),
    );
  },

  generateOrbitMission(center: Pt, params: GridParams): Promise<GridResult> {
    return callWorker({ op: "generateOrbit", center, params }, () =>
      generateOrbitMission(center, params),
    );
  },

  createResumeMission(params: {
    originalWaypoints: Waypoint[];
    breakpointIndex: number;
    stepbackCount?: number;
  }): Promise<Waypoint[]> {
    return callWorker({ op: "createResumeMission", ...params }, () =>
      createResumeMission(params),
    );
  },

  createResumeByDistance(params: {
    originalWaypoints: Waypoint[];
    distanceMeters: number;
    missionAltitude: number;
    isTimeShoot?: boolean;
    frontlapPhotoDistM?: number;
  }): Promise<Waypoint[]> {
    return callWorker({ op: "createResumeByDistance", ...params }, () =>
      createResumeMissionByDistance(params),
    );
  },

  calculateMetrics(
    waypoints: Waypoint[],
    speedMps: number,
    batteryLimitMins: number,
    polygonAreaSqM: number,
    overridePhotoCount?: number,
    takeoff?: Pt,
    splitCount?: number,
    options?: MetricsOptions,
  ): Promise<Metrics> {
    return callWorker(
      {
        op: "calculateMetrics",
        waypoints,
        speedMps,
        batteryLimitMins,
        polygonAreaSqM,
        overridePhotoCount,
        takeoff,
        splitCount,
        options,
      },
      () =>
        calculateMetrics(
          waypoints,
          speedMps,
          batteryLimitMins,
          polygonAreaSqM,
          overridePhotoCount,
          takeoff,
          splitCount,
          options,
        ),
    );
  },

  buildKmz(waypoints: Waypoint[], params: KmzParams): Promise<Uint8Array> {
    return callWorker({ op: "buildKmz", waypoints, params }, () =>
      buildKmz(waypoints, params),
    );
  },

  parseKmzPreview(bytes: Uint8Array): Promise<KmzPreview> {
    return callWorker({ op: "parseKmzPreview", bytes }, () =>
      parseKmzPreview(bytes),
    );
  },

  followTerrainLocal(
    files: Array<{ name: string; buffer: ArrayBuffer }>,
    takeoff: Pt,
    waypoints: Waypoint[],
    aglHeight: number,
    isTimeShoot?: boolean,
    toleranceM?: number,
    minAltFloor?: number,
    maxAltCeiling?: number,
  ): Promise<FollowTerrainResult> {
    return callWorker(
      {
        op: "followTerrainLocal",
        files,
        takeoff,
        waypoints,
        aglHeight,
        isTimeShoot,
        toleranceM,
        minAltFloor,
        maxAltCeiling,
      },
      () =>
        followTerrainLocalBuffers(
          files,
          takeoff,
          waypoints,
          aglHeight,
          isTimeShoot,
          toleranceM,
          minAltFloor,
          maxAltCeiling,
        ),
    );
  },

  followTerrainOnline(
    takeoff: Pt,
    waypoints: Waypoint[],
    aglHeight: number,
    source: string,
    isTimeShoot?: boolean,
    toleranceM?: number,
    minAltFloor?: number,
    maxAltCeiling?: number,
  ): Promise<FollowTerrainResult> {
    return callWorker(
      {
        op: "followTerrainOnline",
        takeoff,
        waypoints,
        aglHeight,
        source,
        isTimeShoot,
        toleranceM,
        minAltFloor,
        maxAltCeiling,
      },
      () =>
        followTerrainOnline(
          takeoff,
          waypoints,
          aglHeight,
          source,
          isTimeShoot,
          toleranceM,
          minAltFloor,
          maxAltCeiling,
        ),
    );
  },

  sampleTakeoffSurroundingLocal(
    files: Array<{ name: string; buffer: ArrayBuffer }>,
    takeoff: Pt,
    radiusM?: number,
  ): Promise<TakeoffSurrounding> {
    return callWorker(
      { op: "sampleTakeoffSurroundingLocal", files, takeoff, radiusM },
      () => sampleTakeoffSurroundingLocal(files, takeoff, radiusM),
    );
  },

  sampleTakeoffSurroundingOnline(
    takeoff: Pt,
    source: string,
    radiusM?: number,
  ): Promise<TakeoffSurrounding> {
    return callWorker(
      { op: "sampleTakeoffSurroundingOnline", takeoff, source, radiusM },
      () => sampleTakeoffSurroundingOnline(takeoff, source, radiusM),
    );
  },

  calculateTakeoffSurroundingFromSamples(
    centerElev: number,
    samples: number[],
    radiusM?: number,
  ): TakeoffSurrounding {
    return calculateTakeoffSurroundingFromSamples(centerElev, samples, radiusM);
  },

  generateContourLinesLocal(
    files: Array<{ name: string; buffer: ArrayBuffer }>,
    boundary: Pt[],
    gridResolution?: number,
  ): Promise<ContourLine[]> {
    return callWorker(
      { op: "generateContourLinesLocal", files, boundary, gridResolution },
      () => generateContourLinesLocal(files, boundary, gridResolution),
    );
  },

  generateContourLinesOnline(
    boundary: Pt[],
    source: string,
    gridResolution?: number,
  ): Promise<ContourLine[]> {
    return callWorker(
      { op: "generateContourLinesOnline", boundary, source, gridResolution },
      () => generateContourLinesOnline(boundary, source, gridResolution),
    );
  },
};

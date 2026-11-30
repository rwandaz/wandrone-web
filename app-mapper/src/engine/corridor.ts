import type { CorridorParams, CorridorResult, PredictedShootPoint, Pt, Waypoint } from "../types";
import { calculateGsdCm, effectiveSlantAltitude, resolveDroneSpec } from "./drones";
import {
  calculateCorridorPolygon,
  destinationPoint,
  findPointAtDistance,
  haversineDistanceM,
  initialBearingDeg,
} from "./geo";

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

function computeCameraSpecs(params: CorridorParams) {
  const spec = resolveDroneSpec(params.drone, params.camera_mode, {
    sensorWidthMm: params.custom_sensor_width_mm,
    sensorHeightMm: params.custom_sensor_height_mm,
    focalLengthMm: params.custom_focal_length_mm,
    imageWidthPx: params.custom_image_width_px,
    minShutterSec: params.custom_min_shutter_sec,
  });
  const effectiveAlt = effectiveSlantAltitude(
    Math.max(10, params.alt),
    params.gimbal_pitch ?? -90,
  );
  const footprintW = (effectiveAlt * spec.sensorWidthMm) / Math.max(0.1, spec.focalLengthMm);
  const footprintH = (effectiveAlt * spec.sensorHeightMm) / Math.max(0.1, spec.focalLengthMm);
  const sidePct = clamp(params.side, 20, 90) / 100;
  const frontPct = clamp(params.front, 20, 90) / 100;
  const sideSpacing = footprintW * (1 - sidePct);
  const frontSpacing = clamp(footprintH * (1 - frontPct), 1, 500);
  const gsdCm = calculateGsdCm(spec, effectiveAlt);

  return { footprintW, footprintH, sideSpacing, frontSpacing, gsdCm };
}

/** 1:1 TW-Mapper-Mobile `EngineService.calculateCorridorOffsets`. */
export function calculateCorridorOffsets(params: {
  drone: string;
  alt: number;
  side: number;
  width: number;
  isAsymmetric?: boolean;
  leftWidth?: number;
  rightWidth?: number;
  gimbalPitch?: number;
  flightLines?: string;
  cameraMode?: string;
  customSensor?: {
    sensorWidthMm?: number;
    sensorHeightMm?: number;
    focalLengthMm?: number;
    imageWidthPx?: number;
  };
}): number[] {
  const spec = resolveDroneSpec(params.drone, params.cameraMode, params.customSensor);
  const effectiveAlt = effectiveSlantAltitude(
    Math.max(10, params.alt),
    params.gimbalPitch ?? -90,
  );
  const groundWidthM = (effectiveAlt * spec.sensorWidthMm) / Math.max(0.1, spec.focalLengthMm);
  const sideSpacingM = groundWidthM * (1 - params.side / 100);
  const safeSideSpacing = Math.max(5.0, sideSpacingM);

  const offsets: number[] = [];
  if (params.isAsymmetric) {
    const leftW = clamp(params.leftWidth ?? params.width * 0.5, 0, 500);
    const rightW = clamp(params.rightWidth ?? params.width * 0.5, 0, 500);

    const leftCount = clamp(Math.ceil(leftW / safeSideSpacing), 0, 8);
    if (leftCount > 0) {
      const dLeft = leftW / leftCount;
      for (let i = leftCount; i >= 1; i--) {
        offsets.push(-i * dLeft);
      }
    }
    offsets.push(0);
    const rightCount = clamp(Math.ceil(rightW / safeSideSpacing), 0, 8);
    if (rightCount > 0) {
      const dRight = rightW / rightCount;
      for (let i = 1; i <= rightCount; i++) {
        offsets.push(i * dRight);
      }
    }
    return offsets;
  }

  const w = clamp(params.width, 10, 500);
  if (params.flightLines === "1") return [0];
  if (params.flightLines === "2") {
    const d = Math.max(2, Math.min(w * 0.5, safeSideSpacing));
    return [-d * 0.5, d * 0.5];
  }
  if (params.flightLines === "3") {
    const d = Math.max(2, Math.min(w / 3, safeSideSpacing));
    return [-d, 0, d];
  }

  if (w <= safeSideSpacing) {
    offsets.push(0);
  } else {
    const count = clamp(Math.ceil(w / safeSideSpacing), 2, 16);
    const d = Math.max(2, Math.min(w / count, safeSideSpacing));
    const halfSpan = (count - 1) * d * 0.5;
    for (let i = 0; i < count; i++) {
      offsets.push(-halfSpan + i * d);
    }
  }
  return offsets;
}

function sanitizeCenterline(points: Pt[]): Pt[] {
  if (points.length < 2) return points.slice();
  const filtered: Pt[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    if (haversineDistanceM(filtered[filtered.length - 1], points[i]) >= 1.0) {
      filtered.push(points[i]);
    }
  }
  return filtered.length < 2 ? points.slice() : filtered;
}

function slicePolylineGeoByStation(points: Pt[], startS: number, endS: number): Pt[] {
  if (points.length < 2 || startS >= endS) return [];
  const distances: number[] = [0];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += haversineDistanceM(points[i], points[i + 1]);
    distances.push(total);
  }
  const s0 = clamp(startS, 0, total);
  const s1 = clamp(endS, s0, total);
  const out: Pt[] = [findPointAtDistance(points, s0)];
  for (let i = 0; i < points.length; i++) {
    if (distances[i] > s0 + 0.25 && distances[i] < s1 - 0.25) {
      out.push(points[i]);
    }
  }
  const endPt = findPointAtDistance(points, s1);
  if (haversineDistanceM(out[out.length - 1], endPt) >= 0.25) {
    out.push(endPt);
  }
  return out;
}

/**
 * 1:1 TW-Mapper-Mobile `EngineService.generateCorridorPath` (Symmetric & Asymmetric).
 */
export function generateCorridor(centerline: Pt[], params: CorridorParams): CorridorResult {
  const emptyResult = (len = 0, gsd = 0): CorridorResult => ({
    waypoints: [],
    corridor_polygon: [],
    total_length_m: len,
    effective_lines: 1,
    station_cuts_m: [],
    split_cut_indices: [],
    total_flight_distance_m: 0,
    gsd_cm: gsd,
    predicted_shots: [],
  });

  if (centerline.length < 2) return emptyResult();

  const rawOrdered = params.start_point.toUpperCase() === "B" ? centerline.toReversed() : centerline.slice();
  const effectiveCenterline = sanitizeCenterline(rawOrdered);
  if (effectiveCenterline.length < 2) return emptyResult();

  let totalLengthM = 0;
  for (let i = 0; i < effectiveCenterline.length - 1; i++) {
    totalLengthM += haversineDistanceM(effectiveCenterline[i], effectiveCenterline[i + 1]);
  }

  const { frontSpacing, gsdCm } = computeCameraSpecs(params);
  if (totalLengthM < 2.0) return emptyResult(totalLengthM, gsdCm);

  const isTimeShoot = params.trigger_mode === "time_shoot";
  const speedMps = Math.max(1.0, params.speed ?? 10);
  const timeIntervalSec = clamp(params.time_interval ?? 2, 0.5, 30);
  const shootSpacingM = isTimeShoot
    ? clamp(speedMps * timeIntervalSec, 1, 500)
    : frontSpacing;

  const rawOffsets = calculateCorridorOffsets({
    drone: params.drone,
    alt: params.alt,
    side: params.side,
    width: params.width,
    isAsymmetric: params.is_asymmetric,
    leftWidth: params.left_width,
    rightWidth: params.right_width,
    gimbalPitch: params.gimbal_pitch,
    flightLines: params.flight_lines,
    cameraMode: params.camera_mode,
    customSensor: {
      sensorWidthMm: params.custom_sensor_width_mm,
      sensorHeightMm: params.custom_sensor_height_mm,
      focalLengthMm: params.custom_focal_length_mm,
      imageWidthPx: params.custom_image_width_px,
    },
  });
  const offsets = params.zigzag_mirror ? rawOffsets.toReversed() : rawOffsets;

  const corridorPolygon = calculateCorridorPolygon(effectiveCenterline, params.width, {
    isAsymmetric: params.is_asymmetric,
    leftWidth: params.left_width,
    rightWidth: params.right_width,
  });

  const overshootM = clamp(params.overshoot_m ?? 15, 0, 100);
  const splitCount = Math.max(1, params.split_count);
  const splitOverlap = Math.max(0, params.split_overlap);
  const splitCutIndices: number[] = [];
  const stationCutsM: number[] = [];
  const waypoints: Waypoint[] = [];
  const predictedShots: PredictedShootPoint[] = [];

  let photoIndex = 1;
  let accumulatedTimeSec = 0;
  let lastPt: Pt | null = null;

  const addWaypointSafe = (pt: Pt, isPhoto = false) => {
    if (waypoints.length > 0 && haversineDistanceM(waypoints[waypoints.length - 1], pt) < 2.5) {
      return;
    }
    waypoints.push({ lat: pt.lat, lng: pt.lng, isPhoto, alt: params.alt });
  };

  const generateSwathsForCenterline = (
    chunkCenterline: Pt[],
    applyStartOvershoot: boolean,
    applyEndOvershoot: boolean,
  ) => {
    for (let lineIdx = 0; lineIdx < offsets.length; lineIdx++) {
      const offsetM = offsets[lineIdx];
      const linePts: Pt[] = [];
      const nPts = chunkCenterline.length;

      for (let k = 0; k < nPts; k++) {
        if (k === 0) {
          const brng = initialBearingDeg(chunkCenterline[0], chunkCenterline[1]);
          const perpBrng = (brng + 90) % 360;
          const boundPt = destinationPoint(
            chunkCenterline[0],
            Math.abs(offsetM),
            offsetM >= 0 ? perpBrng : (perpBrng + 180) % 360,
          );
          if (applyStartOvershoot && overshootM >= 2.5) {
            linePts.push(destinationPoint(boundPt, overshootM, (brng + 180) % 360));
          }
          linePts.push(boundPt);
        } else if (k === nPts - 1) {
          const brng = initialBearingDeg(chunkCenterline[nPts - 2], chunkCenterline[nPts - 1]);
          const perpBrng = (brng + 90) % 360;
          const boundPt = destinationPoint(
            chunkCenterline[nPts - 1],
            Math.abs(offsetM),
            offsetM >= 0 ? perpBrng : (perpBrng + 180) % 360,
          );
          linePts.push(boundPt);
          if (applyEndOvershoot && overshootM >= 2.5) {
            linePts.push(destinationPoint(boundPt, overshootM, brng));
          }
        } else {
          const brngIn = initialBearingDeg(chunkCenterline[k - 1], chunkCenterline[k]);
          const brngOut = initialBearingDeg(chunkCenterline[k], chunkCenterline[k + 1]);
          const diffAngle = ((brngOut - brngIn + 540) % 360) - 180;
          const bisectorBrng = (brngIn + diffAngle * 0.5 + 360) % 360;
          const miterBrng = (bisectorBrng + 90) % 360;
          const cosHalf = Math.cos((diffAngle * 0.5 * Math.PI) / 180);
          const miterFactor = Math.abs(cosHalf) > 0.1 ? clamp(1 / cosHalf, -3, 3) : 1;
          const miterDist = offsetM * miterFactor;
          linePts.push(
            destinationPoint(
              chunkCenterline[k],
              Math.abs(miterDist),
              miterDist >= 0 ? miterBrng : (miterBrng + 180) % 360,
            ),
          );
        }
      }

      const finalPts = lineIdx % 2 === 1 ? linePts.toReversed() : linePts;

      if (isTimeShoot) {
        const n = finalPts.length;
        for (let i = 0; i < n; i++) {
          const pt = finalPts[i];
          if (i === 0 || i === n - 1) {
            addWaypointSafe(pt, false);
          } else {
            const pPrev = finalPts[i - 1];
            const pNext = finalPts[i + 1];
            const brngIn = initialBearingDeg(pPrev, pt);
            const brngOut = initialBearingDeg(pt, pNext);
            const l1 = haversineDistanceM(pPrev, pt);
            const l2 = haversineDistanceM(pt, pNext);
            const diffAngle = ((brngOut - brngIn + 540) % 360) - 180;
            const isBend = Math.abs(diffAngle) > 3.6;
            const dGuard = Math.min(clamp(overshootM, 10, 50), l1 * 0.35, l2 * 0.35);

            if (isBend && dGuard >= 2.5) {
              addWaypointSafe(destinationPoint(pt, dGuard, (brngIn + 180) % 360), false);
              addWaypointSafe(pt, false);
              addWaypointSafe(destinationPoint(pt, dGuard, brngOut), false);
            } else {
              addWaypointSafe(pt, false);
            }
          }
        }
      }

      for (let segIdx = 0; segIdx < finalPts.length - 1; segIdx++) {
        const startPt = finalPts[segIdx];
        const endPt = finalPts[segIdx + 1];
        if (lastPt) {
          accumulatedTimeSec += haversineDistanceM(lastPt, startPt) / speedMps;
        }
        if (!isTimeShoot) {
          addWaypointSafe(startPt, false);
        }

        const segLen = haversineDistanceM(startPt, endPt);
        const segBrng = initialBearingDeg(startPt, endPt);
        let curDist = shootSpacingM;
        while (curDist < segLen - 1.0) {
          const shotPt = destinationPoint(startPt, curDist, segBrng);
          const timeAtShot = accumulatedTimeSec + curDist / speedMps;
          if (!isTimeShoot) {
            addWaypointSafe(shotPt, true);
          }
          predictedShots.push({
            lat: shotPt.lat,
            lng: shotPt.lng,
            alt: params.alt,
            photo_index: photoIndex++,
            timestamp_sec: timeAtShot,
          });
          curDist += shootSpacingM;
        }

        accumulatedTimeSec += segLen / speedMps;
        lastPt = endPt;
        if (!isTimeShoot && segIdx === finalPts.length - 2) {
          addWaypointSafe(endPt, false);
        }
      }
    }
  };

  if (splitCount <= 1) {
    generateSwathsForCenterline(effectiveCenterline, true, true);
  } else {
    const actualLines = Math.max(1, offsets.length);
    const endsAtChunkStart = actualLines % 2 === 0;

    if (params.split_by_takeoff && params.takeoff_point) {
      const tPt = params.takeoff_point;
      const candS: number[] = [];
      const step = Math.max(10, totalLengthM / 60);
      for (let s = step; s < totalLengthM - 5; s += step) {
        candS.push(s);
      }
      if (candS.length >= splitCount - 1) {
        const corridorWorkload = (s0: number, s1: number) => {
          const pt0 = findPointAtDistance(effectiveCenterline, s0);
          const pt1 = findPointAtDistance(effectiveCenterline, s1);
          const outD = haversineDistanceM(tPt, pt0);
          const survD = (s1 - s0) * actualLines;
          const retPt = endsAtChunkStart ? pt0 : pt1;
          const retD = haversineDistanceM(retPt, tPt);
          return outD + survD + retD;
        };
        let totalNom = 0;
        const eqStep = totalLengthM / splitCount;
        for (let c = 0; c < splitCount; c++) {
          totalNom += corridorWorkload(c * eqStep, (c + 1) * eqStep);
        }
        const idealW = totalNom / splitCount;
        const nCand = candS.length;
        const dp: number[][] = Array.from({ length: splitCount }, () =>
          new Array(nCand).fill(Infinity),
        );
        const parent: number[][] = Array.from({ length: splitCount }, () =>
          new Array(nCand).fill(-1),
        );
        for (let i = 0; i < nCand; i++) {
          dp[1][i] = (corridorWorkload(0, candS[i]) - idealW) ** 2;
        }
        for (let k = 2; k < splitCount; k++) {
          for (let i = k - 1; i < nCand; i++) {
            for (let j = k - 2; j < i; j++) {
              const cost = dp[k - 1][j] + (corridorWorkload(candS[j], candS[i]) - idealW) ** 2;
              if (cost < dp[k][i]) {
                dp[k][i] = cost;
                parent[k][i] = j;
              }
            }
          }
        }
        let bestLast = -1;
        let bestCost = Infinity;
        const lastK = splitCount - 1;
        for (let i = lastK - 1; i < nCand; i++) {
          const cost = dp[lastK][i] + (corridorWorkload(candS[i], totalLengthM) - idealW) ** 2;
          if (cost < bestCost) {
            bestCost = cost;
            bestLast = i;
          }
        }
        if (bestLast !== -1) {
          let curr = bestLast;
          for (let k = lastK; k >= 1; k--) {
            stationCutsM.push(candS[curr]);
            curr = parent[k][curr];
          }
          stationCutsM.sort((a, b) => a - b);
        }
      }
    }

    if (stationCutsM.length !== splitCount - 1) {
      stationCutsM.length = 0;
      const chunkLen = totalLengthM / splitCount;
      for (let i = 1; i < splitCount; i++) {
        stationCutsM.push(chunkLen * i);
      }
    }

    for (let chunkIdx = 0; chunkIdx < splitCount; chunkIdx++) {
      const nominalStart = chunkIdx === 0 ? 0 : stationCutsM[chunkIdx - 1];
      const nominalEnd = chunkIdx === splitCount - 1 ? totalLengthM : stationCutsM[chunkIdx];
      const startS = chunkIdx === 0 ? 0 : Math.max(0, nominalStart - splitOverlap * 0.5);
      const endS =
        chunkIdx === splitCount - 1
          ? totalLengthM
          : Math.min(totalLengthM, nominalEnd + splitOverlap * 0.5);
      const chunkCenterline = slicePolylineGeoByStation(effectiveCenterline, startS, endS);
      if (chunkCenterline.length < 2) continue;

      if (chunkIdx > 0 && waypoints.length > 0) {
        splitCutIndices.push(waypoints.length);
      }
      generateSwathsForCenterline(
        chunkCenterline,
        chunkIdx === 0,
        chunkIdx === splitCount - 1,
      );
    }
  }

  let totalFlightDistanceM = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    totalFlightDistanceM += haversineDistanceM(waypoints[i], waypoints[i + 1]);
  }

  return {
    waypoints,
    corridor_polygon: corridorPolygon,
    total_length_m: totalLengthM,
    effective_lines: Math.max(1, offsets.length),
    station_cuts_m: stationCutsM,
    split_cut_indices: splitCutIndices,
    total_flight_distance_m: totalFlightDistanceM,
    gsd_cm: gsdCm,
    predicted_shots: predictedShots,
  };
}

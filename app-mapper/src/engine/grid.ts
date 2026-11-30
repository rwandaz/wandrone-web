import type { GridParams, GridResult, PredictedShootPoint, Pt, Waypoint } from "../types";
import { effectiveSlantAltitude, resolveDroneSpec } from "./drones";
import {
  calculateEffectiveRotation,
  calculatePolygonBuffer,
  closedRing,
  destinationPoint,
  EARTH_RADIUS_M,
  haversineDistanceM,
  initialBearingSignedDeg,
  lineSegmentIntersections,
  pointInRing,
} from "./geo";
import { calculateGridSwathCuts } from "./metrics";

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function isInNoFlyZones(pt: Pt, nfzRings: Pt[][]): boolean {
  return nfzRings.some((ring) => ring.length >= 3 && pointInRing(pt, ring));
}

export function effectiveRotation(polygon: Pt[], params: GridParams): number {
  if (params.path_mode !== "efficient") return params.rotation;
  const open =
    polygon.length > 2 &&
    polygon[0].lat === polygon[polygon.length - 1].lat &&
    polygon[0].lng === polygon[polygon.length - 1].lng
      ? polygon.slice(0, -1)
      : polygon;
  return calculateEffectiveRotation(open, Math.trunc(params.path_side));
}

function longSwathBearing(corners: Pt[]): number {
  let maxLen = 0;
  let bearing = 0;
  for (let i = 0; i < corners.length - 1; i++) {
    const d = haversineDistanceM(corners[i], corners[i + 1]);
    if (d > maxLen) {
      maxLen = d;
      bearing = initialBearingSignedDeg(corners[i], corners[i + 1]);
    }
  }
  return bearing;
}

function clipSwathAgainstNfzs(
  pStart: Pt,
  pEnd: Pt,
  closedNfzs: Pt[][],
  clearanceM: number,
): Array<[Pt, Pt]> {
  if (closedNfzs.length === 0) return [[pStart, pEnd]];
  const totalDist = haversineDistanceM(pStart, pEnd);
  if (totalDist < 1.0) return [];
  const bearing = initialBearingSignedDeg(pStart, pEnd);

  const cutT: number[] = [0, 1];
  for (const nfz of closedNfzs) {
    for (const inter of lineSegmentIntersections(pStart, pEnd, nfz)) {
      const d = haversineDistanceM(pStart, inter);
      cutT.push(clamp(d / totalDist, 0, 1));
    }
  }

  cutT.sort((a, b) => a - b);
  const uniqueT: number[] = [];
  for (const t of cutT) {
    if (!uniqueT.some((u) => Math.abs(u - t) < 1e-4)) {
      uniqueT.push(t);
    }
  }

  const result: Array<[Pt, Pt]> = [];
  for (let i = 0; i < uniqueT.length - 1; i++) {
    const t0 = uniqueT[i];
    const t1 = uniqueT[i + 1];
    if ((t1 - t0) * totalDist < 1.0) continue;

    const midPt = destinationPoint(pStart, ((t0 + t1) / 2) * totalDist, bearing);
    if (isInNoFlyZones(midPt, closedNfzs)) continue;

    let dStart = t0 * totalDist;
    if (t0 > 0) dStart += clearanceM;
    let dEnd = t1 * totalDist;
    if (t1 < 1) dEnd -= clearanceM;

    if (dEnd - dStart >= 2.0) {
      const subStart = destinationPoint(pStart, dStart, bearing);
      const subEnd = destinationPoint(pStart, dEnd, bearing);
      if (!isInNoFlyZones(subStart, closedNfzs) && !isInNoFlyZones(subEnd, closedNfzs)) {
        result.push([subStart, subEnd]);
      }
    }
  }
  return result;
}

export function isSegmentClearOfNfzs(a: Pt, b: Pt, closedNfzs: Pt[][]): boolean {
  if (closedNfzs.length === 0) return true;
  if (isInNoFlyZones(a, closedNfzs) || isInNoFlyZones(b, closedNfzs)) return false;

  const dist = haversineDistanceM(a, b);
  if (dist < 0.1) return true;
  const bearing = initialBearingSignedDeg(a, b);

  for (const nfz of closedNfzs) {
    for (const inter of lineSegmentIntersections(a, b, nfz)) {
      if (haversineDistanceM(a, inter) > 0.1 && haversineDistanceM(b, inter) > 0.1) {
        return false;
      }
    }
  }

  for (const frac of [0.1, 0.25, 0.5, 0.75, 0.9]) {
    if (isInNoFlyZones(destinationPoint(a, dist * frac, bearing), closedNfzs)) {
      return false;
    }
  }
  return true;
}

function generateNfzNavNodes(closedNfzs: Pt[][], clearanceM: number): Pt[] {
  const nodes: Pt[] = [];
  for (const nfz of closedNfzs) {
    if (nfz.length < 3) continue;
    const buffered = closedRing(calculatePolygonBuffer(nfz, clearanceM));
    for (const pt of buffered) {
      if (!isInNoFlyZones(pt, closedNfzs)) nodes.push(pt);
    }
    for (let i = 0; i < buffered.length - 1; i++) {
      const a = buffered[i];
      const b = buffered[i + 1];
      const dist = haversineDistanceM(a, b);
      if (dist > 25) {
        const bearing = initialBearingSignedDeg(a, b);
        const steps = Math.floor(dist / 20);
        const stepDist = dist / (steps + 1);
        for (let s = 1; s <= steps; s++) {
          const subPt = destinationPoint(a, stepDist * s, bearing);
          if (!isInNoFlyZones(subPt, closedNfzs)) nodes.push(subPt);
        }
      }
    }
  }

  const uniqueNodes: Pt[] = [];
  for (const pt of nodes) {
    if (!uniqueNodes.some((u) => haversineDistanceM(u, pt) < 1.0)) {
      uniqueNodes.push(pt);
    }
  }
  return uniqueNodes;
}

function findNfzDetour(
  start: Pt,
  goal: Pt,
  navNodes: Pt[],
  closedNfzs: Pt[][],
): Pt[] {
  if (isSegmentClearOfNfzs(start, goal, closedNfzs)) return [];

  const graphNodes: Pt[] = [start, goal, ...navNodes];
  const nCount = graphNodes.length;
  const adj: Array<Array<[number, number]>> = Array.from({ length: nCount }, () => []);

  for (let i = 0; i < nCount; i++) {
    for (let j = i + 1; j < nCount; j++) {
      if (isSegmentClearOfNfzs(graphNodes[i], graphNodes[j], closedNfzs)) {
        const d = haversineDistanceM(graphNodes[i], graphNodes[j]);
        adj[i].push([j, d]);
        adj[j].push([i, d]);
      }
    }
  }

  const dist = new Array(nCount).fill(Infinity);
  const prev = new Array<number | null>(nCount).fill(null);
  const visited = new Array(nCount).fill(false);
  dist[0] = 0;

  for (let iter = 0; iter < nCount; iter++) {
    let curr = -1;
    let minD = Infinity;
    for (let i = 0; i < nCount; i++) {
      if (!visited[i] && dist[i] < minD) {
        minD = dist[i];
        curr = i;
      }
    }
    if (curr === -1 || curr === 1) break;
    visited[curr] = true;
    for (const [v, weight] of adj[curr]) {
      if (!visited[v] && dist[curr] + weight < dist[v]) {
        dist[v] = dist[curr] + weight;
        prev[v] = curr;
      }
    }
  }

  if (dist[1] === Infinity) return [];

  const path: number[] = [];
  let c: number | null = 1;
  while (c !== null && prev[c] !== null) {
    const parentIdx: number = prev[c]!;
    path.push(parentIdx);
    c = parentIdx;
  }
  path.reverse();

  const detourIndices = path.filter((idx) => idx !== 0 && idx !== 1);
  if (detourIndices.length > 1) {
    const smoothed: number[] = [];
    let checkIdx = 0;
    let i = 0;
    while (i < detourIndices.length) {
      if (isSegmentClearOfNfzs(graphNodes[checkIdx], goal, closedNfzs)) break;
      let furthest = i;
      for (let j = i + 1; j < detourIndices.length; j++) {
        if (isSegmentClearOfNfzs(graphNodes[checkIdx], graphNodes[detourIndices[j]], closedNfzs)) {
          furthest = j;
        }
      }
      smoothed.push(detourIndices[furthest]);
      checkIdx = detourIndices[furthest];
      i = furthest + 1;
    }
    return smoothed.map((idx) => graphNodes[idx]);
  }
  return detourIndices.map((idx) => graphNodes[idx]);
}

export function rerouteWaypointsAroundNfzs(
  waypoints: Waypoint[],
  closedNfzs: Pt[][],
): { waypoints: Waypoint[]; corners: Pt[] } {
  if (closedNfzs.length === 0 || waypoints.length < 2) {
    return {
      waypoints,
      corners: waypoints.filter((w) => !w.isPhoto).map((w) => ({ lng: w.lng, lat: w.lat })),
    };
  }

  const cleanWaypoints: Waypoint[] = [];
  for (const w of waypoints) {
    const pt: Pt = { lng: w.lng, lat: w.lat };
    if (isInNoFlyZones(pt, closedNfzs)) continue;
    const last = cleanWaypoints[cleanWaypoints.length - 1];
    if (last && haversineDistanceM({ lng: last.lng, lat: last.lat }, pt) < 0.05) continue;
    cleanWaypoints.push(w);
  }

  if (cleanWaypoints.length < 2) {
    return {
      waypoints: cleanWaypoints,
      corners: cleanWaypoints.map((w) => ({ lng: w.lng, lat: w.lat })),
    };
  }

  const navNodes = generateNfzNavNodes(closedNfzs, 6.0);
  const outWaypoints: Waypoint[] = [cleanWaypoints[0]];
  const outCorners: Pt[] = [];
  if (!cleanWaypoints[0].isPhoto) {
    outCorners.push({ lng: cleanWaypoints[0].lng, lat: cleanWaypoints[0].lat });
  }

  for (let i = 0; i < cleanWaypoints.length - 1; i++) {
    const w1 = cleanWaypoints[i];
    const w2 = cleanWaypoints[i + 1];
    const p1: Pt = { lng: w1.lng, lat: w1.lat };
    const p2: Pt = { lng: w2.lng, lat: w2.lat };

    if (!isSegmentClearOfNfzs(p1, p2, closedNfzs)) {
      const detour = findNfzDetour(p1, p2, navNodes, closedNfzs);
      for (const d of detour) {
        outWaypoints.push({ lat: d.lat, lng: d.lng, isPhoto: false });
        outCorners.push(d);
      }
    }
    outWaypoints.push(w2);
    if (!w2.isPhoto) {
      outCorners.push({ lng: w2.lng, lat: w2.lat });
    }
  }

  return { waypoints: outWaypoints, corners: outCorners };
}

interface LocalPt {
  x: number;
  y: number;
}

const deg2rad = (deg: number) => (deg * Math.PI) / 180;
const rad2deg = (rad: number) => (rad * 180) / Math.PI;

/** 1:1 TW-Mapper-Mobile `_buildSingleGridPass` (with optional NFZ swath clipping). */
function buildSingleGridPass(opts: {
  localPoly: LocalPt[];
  centerLat: number;
  centerLng: number;
  params: GridParams;
  flightAngle: number;
  effectiveSwathM: number;
  shootSpacingM: number;
  speedMps: number;
  isTimeShoot: boolean;
  reverseSwaths: boolean;
  isStartB: boolean;
  startPhotoIndex: number;
  accumulatedStartTimeSec: number;
  closedNfzs: Pt[][];
}): {
  waypoints: Waypoint[];
  corners: Pt[];
  predictedShots: PredictedShootPoint[];
  accumulatedFlightTimeSec: number;
  splitCutIndices: number[];
} {
  const {
    localPoly,
    centerLat,
    centerLng,
    params,
    flightAngle,
    effectiveSwathM,
    shootSpacingM,
    speedMps,
    isTimeShoot,
    reverseSwaths,
    isStartB,
    startPhotoIndex,
    accumulatedStartTimeSec,
    closedNfzs,
  } = opts;

  const flightRad = deg2rad(flightAngle);
  const sinA = Math.sin(flightRad);
  const cosA = Math.cos(flightRad);

  const rotatedPoly: LocalPt[] = localPoly.map((pt) => ({
    x: pt.x * sinA + pt.y * cosA,
    y: pt.x * cosA - pt.y * sinA,
  }));

  let minY = rotatedPoly[0].y;
  let maxY = rotatedPoly[0].y;
  for (const pt of rotatedPoly) {
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const overshoot = Math.max(0, params.overshoot);
  const rawRows: LocalPt[][][] = [];
  let currentY = minY + effectiveSwathM / 2.0;

  while (currentY <= maxY) {
    const intersections: number[] = [];
    for (let i = 0; i < rotatedPoly.length; i++) {
      const p1 = rotatedPoly[i];
      const p2 = rotatedPoly[(i + 1) % rotatedPoly.length];
      if ((p1.y <= currentY && p2.y > currentY) || (p2.y <= currentY && p1.y > currentY)) {
        const t = (currentY - p1.y) / (p2.y - p1.y);
        intersections.push(p1.x + t * (p2.x - p1.x));
      }
    }
    intersections.sort((a, b) => a - b);

    const rowSegments: LocalPt[][] = [];
    for (let i = 0; i < intersections.length - 1; i += 2) {
      const ix1 = intersections[i];
      const ix2 = intersections[i + 1];
      const x1 = ix1 - overshoot;
      const x2 = ix2 + overshoot;
      if (x2 > x1) {
        rowSegments.push([
          { x: x1, y: currentY },
          { x: ix1, y: currentY },
          { x: ix2, y: currentY },
          { x: x2, y: currentY },
        ]);
      }
    }
    if (rowSegments.length > 0) {
      rawRows.push(rowSegments);
    }
    currentY += effectiveSwathM;
  }

  if (rawRows.length === 0) {
    return {
      waypoints: [],
      corners: [],
      predictedShots: [],
      accumulatedFlightTimeSec: accumulatedStartTimeSec,
      splitCutIndices: [],
    };
  }

  const rowsToProcess = reverseSwaths ? rawRows.toReversed() : rawRows;
  const swathsToProcess: Array<{ swath: LocalPt[]; isForward: boolean }> = [];
  for (let r = 0; r < rowsToProcess.length; r++) {
    const isForward = r % 2 === 0;
    const orderedRow = isForward ? rowsToProcess[r] : rowsToProcess[r].toReversed();
    for (const seg of orderedRow) {
      swathsToProcess.push({ swath: seg, isForward });
    }
  }

  const cosCenterLat = Math.max(0.05, Math.cos(deg2rad(centerLat)));
  const localToPt = (pt: LocalPt): Pt => {
    const lx = pt.x * sinA + pt.y * cosA;
    const ly = pt.x * cosA - pt.y * sinA;
    return {
      lat: centerLat + rad2deg(ly / EARTH_RADIUS_M),
      lng: centerLng + rad2deg(lx / (EARTH_RADIUS_M * cosCenterLat)),
    };
  };

  const waypoints: Waypoint[] = [];
  const corners: Pt[] = [];
  const predictedShots: PredictedShootPoint[] = [];
  let photoIndex = startPhotoIndex;
  let accumulatedFlightTimeSec = accumulatedStartTimeSec;
  let lastWpPt: Pt | null = null;

  for (const item of swathsToProcess) {
    const { swath, isForward } = item;
    const rawStart = localToPt(isForward ? swath[0] : swath[3]);
    const boundaryEntry = localToPt(isForward ? swath[1] : swath[2]);
    const boundaryExit = localToPt(isForward ? swath[2] : swath[1]);
    const rawEnd = localToPt(isForward ? swath[3] : swath[0]);

    const subSegments =
      closedNfzs.length > 0
        ? clipSwathAgainstNfzs(rawStart, rawEnd, closedNfzs, 3.0)
        : ([[rawStart, rawEnd]] as Array<[Pt, Pt]>);

    for (const [subStart, subEnd] of subSegments) {
      if (lastWpPt) {
        accumulatedFlightTimeSec += haversineDistanceM(lastWpPt, subStart) / speedMps;
      }

      const swathLengthM = haversineDistanceM(subStart, subEnd);
      const bearingForward = initialBearingSignedDeg(subStart, subEnd);

      if (!isTimeShoot) {
        corners.push(subStart);
        waypoints.push({
          lat: subStart.lat,
          lng: subStart.lng,
          isPhoto: false,
          alt: params.alt,
        });

        let currentDist = shootSpacingM;
        while (currentDist < swathLengthM - 1.0) {
          const photoPt = destinationPoint(subStart, currentDist, bearingForward);
          if (!isInNoFlyZones(photoPt, closedNfzs)) {
            waypoints.push({
              lat: photoPt.lat,
              lng: photoPt.lng,
              isPhoto: true,
              alt: params.alt,
            });
            predictedShots.push({
              lat: photoPt.lat,
              lng: photoPt.lng,
              alt: params.alt,
              photo_index: photoIndex++,
              timestamp_sec: accumulatedFlightTimeSec + currentDist / speedMps,
            });
          }
          currentDist += shootSpacingM;
        }

        corners.push(subEnd);
        waypoints.push({
          lat: subEnd.lat,
          lng: subEnd.lng,
          isPhoto: false,
          alt: params.alt,
        });
      } else {
        // TimeShoot Zero Anchor Drop matching TW-Mapper-Mobile
        const hasOvershoot = overshoot > 1.0 && closedNfzs.length === 0;
        if (hasOvershoot) {
          corners.push(subStart);
          waypoints.push({ lat: subStart.lat, lng: subStart.lng, isPhoto: false, alt: params.alt });
          waypoints.push({ lat: boundaryEntry.lat, lng: boundaryEntry.lng, isPhoto: false, alt: params.alt });
          waypoints.push({ lat: boundaryExit.lat, lng: boundaryExit.lng, isPhoto: false, alt: params.alt });
          corners.push(subEnd);
          waypoints.push({ lat: subEnd.lat, lng: subEnd.lng, isPhoto: false, alt: params.alt });
        } else {
          const bIn = closedNfzs.length === 0 ? boundaryEntry : subStart;
          const bOut = closedNfzs.length === 0 ? boundaryExit : subEnd;
          corners.push(bIn);
          waypoints.push({ lat: bIn.lat, lng: bIn.lng, isPhoto: false, alt: params.alt });
          corners.push(bOut);
          waypoints.push({ lat: bOut.lat, lng: bOut.lng, isPhoto: false, alt: params.alt });
        }

        let currentDist = shootSpacingM;
        while (currentDist < swathLengthM - 1.0) {
          const photoPt = destinationPoint(subStart, currentDist, bearingForward);
          if (!isInNoFlyZones(photoPt, closedNfzs)) {
            predictedShots.push({
              lat: photoPt.lat,
              lng: photoPt.lng,
              alt: params.alt,
              photo_index: photoIndex++,
              timestamp_sec: accumulatedFlightTimeSec + currentDist / speedMps,
            });
          }
          currentDist += shootSpacingM;
        }
      }

      accumulatedFlightTimeSec += swathLengthM / speedMps;
      lastWpPt = subEnd;
    }
  }

  let finalWaypoints = waypoints;
  let finalCorners = corners;
  let finalShots = predictedShots;

  if (isStartB) {
    finalWaypoints = waypoints.toReversed();
    finalCorners = corners.toReversed();
    finalShots = predictedShots.toReversed();
    const totalSpanEnd = accumulatedFlightTimeSec;
    finalShots = finalShots.map((orig, k) => ({
      ...orig,
      photo_index: startPhotoIndex + k,
      timestamp_sec: accumulatedStartTimeSec + Math.max(0, totalSpanEnd - orig.timestamp_sec),
    }));
  }

  const splitCount = Math.max(1, params.split_count ?? 1);
  const splitCutIndices =
    splitCount > 1 && finalWaypoints.length >= splitCount * 2
      ? calculateGridSwathCuts(
          finalWaypoints,
          splitCount,
          finalCorners,
          params.takeoff_point,
          params.split_by_takeoff ?? true,
        )
      : [];

  return {
    waypoints: finalWaypoints,
    corners: finalCorners,
    predictedShots: finalShots,
    accumulatedFlightTimeSec,
    splitCutIndices,
  };
}

/**
 * 1:1 TW-Mapper-Mobile `EngineService.generateBoustrophedonGrid`.
 */
export function generateGrid(outer: Pt[], params: GridParams): GridResult {
  if (outer.length < 3) {
    return {
      waypoints: [],
      corners: [],
      long_swath_bearing: 0,
      effective_rotation: 0,
      predicted_shots: [],
      split_cut_indices: [],
    };
  }

  const closedNfzs = (params.no_fly_zones ?? [])
    .filter((z) => z.length >= 3)
    .map((z) => closedRing(z));

  const spec = resolveDroneSpec(params.drone, params.camera_mode, {
    sensorWidthMm: params.custom_sensor_width_mm,
    sensorHeightMm: params.custom_sensor_height_mm,
    focalLengthMm: params.custom_focal_length_mm,
    imageWidthPx: params.custom_image_width_px,
    imageHeightPx: params.custom_image_height_px,
    minShutterSec: params.custom_min_shutter_sec,
    widthMultiplier: params.custom_footprint_mult,
  });

  const effectiveAltM = effectiveSlantAltitude(params.alt, params.gimbal_pitch ?? -90);
  const groundWidthM = (effectiveAltM * spec.sensorWidthMm) / Math.max(0.1, spec.focalLengthMm);
  const groundHeightM = (effectiveAltM * spec.sensorHeightMm) / Math.max(0.1, spec.focalLengthMm);

  const swathSpacingM = groundWidthM * (1.0 - params.side / 100.0);
  const effectiveSwathM = Math.max(2.0, swathSpacingM);

  const isTimeShoot = params.trigger_mode === "time_shoot";
  const speedMps = Math.max(1.0, params.speed ?? 12);
  const timeIntervalSec = params.time_interval ?? 2.0;

  const shootSpacingM = isTimeShoot
    ? clamp(speedMps * timeIntervalSec, 1.0, 500.0)
    : clamp(groundHeightM * (1.0 - params.front / 100.0), 1.0, 500.0);

  const openPoly =
    outer.length > 3 &&
    outer[0].lat === outer[outer.length - 1].lat &&
    outer[0].lng === outer[outer.length - 1].lng
      ? outer.slice(0, -1)
      : outer;

  const flightAngle =
    params.path_mode === "efficient"
      ? calculateEffectiveRotation(openPoly, Math.trunc(params.path_side))
      : params.rotation;

  let sumLat = 0;
  let sumLng = 0;
  for (const p of openPoly) {
    sumLat += p.lat;
    sumLng += p.lng;
  }
  const centerLat = sumLat / openPoly.length;
  const centerLng = sumLng / openPoly.length;
  const cosCenterLat = Math.cos(deg2rad(centerLat));

  const localPoly: LocalPt[] = openPoly.map((p) => ({
    x: deg2rad(p.lng - centerLng) * EARTH_RADIUS_M * cosCenterLat,
    y: deg2rad(p.lat - centerLat) * EARTH_RADIUS_M,
  }));

  const primaryPass = buildSingleGridPass({
    localPoly,
    centerLat,
    centerLng,
    params,
    flightAngle,
    effectiveSwathM,
    shootSpacingM,
    speedMps,
    isTimeShoot,
    reverseSwaths: params.zigzag_mirror,
    isStartB: params.start_point === "B",
    startPhotoIndex: 1,
    accumulatedStartTimeSec: 0,
    closedNfzs,
  });

  if (primaryPass.waypoints.length === 0) {
    return {
      waypoints: [],
      corners: [],
      long_swath_bearing: 0,
      effective_rotation: flightAngle,
      predicted_shots: [],
      split_cut_indices: [],
    };
  }

  let waypoints = [...primaryPass.waypoints];
  let corners = [...primaryPass.corners];
  let predictedShots = [...primaryPass.predictedShots];
  let finalSplitCutIndices = [...primaryPass.splitCutIndices];

  if (params.mode_3d && waypoints.length > 0) {
    const crossPass = buildSingleGridPass({
      localPoly,
      centerLat,
      centerLng,
      params,
      flightAngle: flightAngle + 90.0,
      effectiveSwathM,
      shootSpacingM,
      speedMps,
      isTimeShoot,
      reverseSwaths: params.zigzag_mirror,
      isStartB: false,
      startPhotoIndex: predictedShots.length + 1,
      accumulatedStartTimeSec: primaryPass.accumulatedFlightTimeSec,
      closedNfzs,
    });

    if (crossPass.waypoints.length > 0) {
      const lastMain = waypoints[waypoints.length - 1];
      const firstCross = crossPass.waypoints[0];
      const lastCross = crossPass.waypoints[crossPass.waypoints.length - 1];

      let crossWps = crossPass.waypoints;
      let crossCrns = crossPass.corners;
      let crossShots = crossPass.predictedShots;

      if (haversineDistanceM(lastMain, lastCross) < haversineDistanceM(lastMain, firstCross)) {
        crossWps = crossWps.toReversed();
        crossCrns = crossCrns.toReversed();
        crossShots = crossShots.toReversed();
        const baseIdx = predictedShots.length;
        const crossStartT = primaryPass.accumulatedFlightTimeSec;
        const crossEndT = crossPass.accumulatedFlightTimeSec;
        crossShots = crossShots.map((orig, k) => ({
          ...orig,
          photo_index: baseIdx + k + 1,
          timestamp_sec: crossStartT + Math.max(0, crossEndT - orig.timestamp_sec),
        }));
      }

      waypoints = waypoints.concat(crossWps);
      corners = corners.concat(crossCrns);
      predictedShots = predictedShots.concat(crossShots);
    }
  }

  const splitCount = Math.max(1, params.split_count ?? 1);
  if (params.mode_3d && splitCount > 1 && waypoints.length >= splitCount * 2) {
    finalSplitCutIndices = calculateGridSwathCuts(
      waypoints,
      splitCount,
      corners,
      params.takeoff_point,
      params.split_by_takeoff ?? true,
    );
  }

  if (closedNfzs.length > 0) {
    const rerouted = rerouteWaypointsAroundNfzs(waypoints, closedNfzs);
    waypoints = rerouted.waypoints;
    corners =
      rerouted.corners.length > 0
        ? rerouted.corners
        : corners.filter((c) => !isInNoFlyZones(c, closedNfzs));
    predictedShots = predictedShots.filter((s) => !isInNoFlyZones(s, closedNfzs));
  }

  return {
    waypoints,
    corners,
    long_swath_bearing: longSwathBearing(corners),
    effective_rotation: flightAngle,
    predicted_shots: predictedShots,
    split_cut_indices: finalSplitCutIndices,
  };
}

import type {
  Metrics,
  PredictedShootPoint,
  Pt,
  Waypoint,
} from "../types";
import {
  calculateGsdCm,
  effectiveSlantAltitude,
  resolveDroneSpec,
  type DroneSensorSpec,
} from "./drones";
import {
  calculateCorridorAreaHa,
  calculatePolygonAreaHa,
  haversineDistanceM,
  initialBearingSignedDeg,
  pointInRing,
  polylineLengthM,
} from "./geo";
import { calculateOrbitSplitCuts } from "./orbit";

export interface MetricsOptions {
  polygon?: Pt[];
  centerline?: Pt[];
  corridorWidth?: number;
  isAsymmetricCorridor?: boolean;
  leftWidth?: number;
  rightWidth?: number;
  isCorridor?: boolean;
  isOrbit?: boolean;
  predictedShots?: PredictedShootPoint[];
  triggerMode?: "frontlap" | "time_shoot";
  timeIntervalSec?: number;
  droneKey?: string;
  cameraMode?: string;
  gimbalPitchDeg?: number;
  altitude?: number;
  orbitAltBottom?: number;
  orbitAltTop?: number;
  orbitMaxRadius?: number;
  orbitAvgStandoff?: number;
  orbitPattern?: "cylinderRings" | "helix";
  orbitHelixRevolutions?: number;
  orbitTiers?: number;
  orbitPointsPerRing?: number;
  customSensor?: Partial<DroneSensorSpec>;
}

export function chunkWaypoints<T>(
  items: T[],
  k: number,
  splitCutIndices?: number[],
): T[][] {
  if (k <= 1 || items.length <= k) return [items];
  if (splitCutIndices && splitCutIndices.length === k - 1) {
    const result: T[][] = [];
    let prev = 0;
    for (const cut of splitCutIndices) {
      if (cut > prev && cut <= items.length) {
        result.push(items.slice(prev, cut));
        prev = cut;
      }
    }
    if (prev < items.length) result.push(items.slice(prev));
    if (result.length === k) return result;
  }
  const base = Math.floor(items.length / k);
  const rem = items.length % k;
  const result: T[][] = [];
  let start = 0;
  for (let i = 0; i < k; i++) {
    const len = base + (i < rem ? 1 : 0);
    result.push(items.slice(start, start + len));
    start += len;
  }
  return result;
}

/**
 * 1:1 TW-Mapper-Mobile `EngineService.calculateMetrics`.
 */
export function calculateMetrics(
  waypoints: Waypoint[],
  speedMps: number,
  batteryLimitMins: number,
  polygonAreaSqM: number,
  overridePhotoCount?: number,
  takeoff?: Pt,
  splitCount?: number,
  opts?: MetricsOptions,
): Metrics {
  if (waypoints.length < 2) {
    return {
      dist: 0,
      survey_dist: 0,
      transit_dist: 0,
      outbound_dist: 0,
      outbound_time: 0,
      return_dist: 0,
      return_time: 0,
      time: 0,
      survey_time: 0,
      transit_time: 0,
      photos: 0,
      survey_photos: 0,
      turn_photos: 0,
      battery: 0,
      area: 0,
      gsd_cm: 0,
      max_split: 1,
      waypoint_count: waypoints.length,
    };
  }

  const isOrbit = Boolean(opts?.isOrbit);
  const isCorridor = Boolean(opts?.isCorridor);
  const triggerMode = opts?.triggerMode ?? (overridePhotoCount !== undefined ? "time_shoot" : "frontlap");
  const isTimeShoot = triggerMode === "time_shoot";
  const polygon = opts?.polygon ?? [];
  const predictedShots = opts?.predictedShots ?? [];

  const surveyDistM = polylineLengthM(waypoints);
  const nominalSpeed = isOrbit
    ? Math.max(0.1, speedMps > 0 ? speedMps : 2.0)
    : Math.max(2.0, speedMps > 0 ? speedMps : 2.0);
  const effectiveSurveySpeed = isOrbit ? nominalSpeed : nominalSpeed * 0.85;
  const surveyLinesTimeSec = surveyDistM / effectiveSurveySpeed;

  let cornerTurnCount = 0;
  if (!isOrbit) {
    for (let i = 0; i < waypoints.length - 2; i++) {
      const b1 = initialBearingSignedDeg(waypoints[i], waypoints[i + 1]);
      const b2 = initialBearingSignedDeg(waypoints[i + 1], waypoints[i + 2]);
      const diff = Math.abs(b1 - b2);
      const angle = diff > 180 ? 360 - diff : diff;
      if (angle > 20) cornerTurnCount += 1;
    }
  }
  const turnPenaltySec = isOrbit ? 0 : cornerTurnCount * 2.5;
  const surveyTimeSec = surveyLinesTimeSec + turnPenaltySec;

  const rawTargetAlt = isOrbit
    ? Math.max(5, Math.min(500, Math.max(opts?.orbitAltBottom ?? 15, opts?.orbitAltTop ?? 55)))
    : Math.max(30, Math.min(500, opts?.altitude ?? waypoints[0]?.alt ?? 60));
  const climbTimeSec = rawTargetAlt / 4.5 + 6.0;
  const descentTimeSec = Math.max(0, rawTargetAlt - 10) / 3.0 + 16.0;

  const TRANSIT_OUT_SPEED = 8.5;
  const TRANSIT_RET_SPEED = 9.5;
  const WP0_OVERHEAD_SEC = 4.0;
  const RTH_INIT_OVERHEAD_SEC = 4.0;

  let outboundDistM = 0;
  let outboundTimeSec = 0;
  let returnDistM = 0;
  let returnTimeSec = 0;

  if (takeoff) {
    const wp0 = waypoints[0];
    const wpLast = waypoints[waypoints.length - 1];
    outboundDistM = haversineDistanceM(takeoff, wp0);
    outboundTimeSec = climbTimeSec + outboundDistM / TRANSIT_OUT_SPEED + WP0_OVERHEAD_SEC;
    returnDistM = haversineDistanceM(wpLast, takeoff);
    returnTimeSec = returnDistM / TRANSIT_RET_SPEED + RTH_INIT_OVERHEAD_SEC + descentTimeSec;
  } else {
    outboundTimeSec = climbTimeSec + WP0_OVERHEAD_SEC;
    returnTimeSec = RTH_INIT_OVERHEAD_SEC + descentTimeSec;
  }

  const transitDistM = outboundDistM + returnDistM;
  const transitTimeSec = outboundTimeSec + returnTimeSec;
  const totalDistM = surveyDistM + transitDistM;
  const totalTimeSec = surveyTimeSec + transitTimeSec;

  // Photo breakdown matching Mobile 1:1
  const interval = (opts?.timeIntervalSec ?? 2.0) > 0 ? opts?.timeIntervalSec ?? 2.0 : 2.0;
  const hasTimeShootShots = isTimeShoot && predictedShots.length > 2;
  let timeShootOvershootShots = 0;
  let surveyPhotoCount = 0;

  if (isOrbit) {
    if (predictedShots.length > 0) {
      surveyPhotoCount = predictedShots.length;
    } else {
      const wpPhotos = waypoints.filter((w) => w.isPhoto).length;
      if (wpPhotos > 0) {
        surveyPhotoCount = wpPhotos;
      } else {
        const pts = opts?.orbitPointsPerRing ?? 18;
        surveyPhotoCount =
          opts?.orbitPattern === "helix"
            ? Math.round((opts?.orbitHelixRevolutions ?? 3) * pts)
            : (opts?.orbitTiers ?? 3) * pts;
      }
    }
  } else if (predictedShots.length > 0 && (!isTimeShoot || predictedShots.length > 2)) {
    if (!isCorridor && polygon.length >= 3) {
      const insideCount = predictedShots.filter((s) => pointInRing(s, polygon)).length;
      surveyPhotoCount = insideCount;
      if (hasTimeShootShots) {
        timeShootOvershootShots = Math.max(0, predictedShots.length - insideCount);
      }
    } else {
      surveyPhotoCount = predictedShots.length;
    }
  } else if (isTimeShoot) {
    if (overridePhotoCount !== undefined) {
      surveyPhotoCount = overridePhotoCount;
    } else {
      let pureSurveyDistM = 0;
      if (!isCorridor && polygon.length >= 3) {
        for (let i = 0; i < waypoints.length - 1; i++) {
          const mid: Pt = {
            lat: (waypoints[i].lat + waypoints[i + 1].lat) * 0.5,
            lng: (waypoints[i].lng + waypoints[i + 1].lng) * 0.5,
          };
          if (pointInRing(mid, polygon)) {
            pureSurveyDistM += haversineDistanceM(waypoints[i], waypoints[i + 1]);
          }
        }
      }
      if (pureSurveyDistM < 1) pureSurveyDistM = surveyDistM * 0.85;
      surveyPhotoCount = Math.max(1, Math.round(pureSurveyDistM / (nominalSpeed * interval)));
    }
  } else {
    surveyPhotoCount =
      polygon.length >= 3
        ? waypoints.filter((w) => w.isPhoto && pointInRing(w, polygon)).length
        : waypoints.filter((w) => w.isPhoto).length;
  }

  let turnPhotoCount = 0;
  let photoCount = surveyPhotoCount;
  if (!isOrbit && isTimeShoot) {
    if (hasTimeShootShots) {
      const coveredShotDistM = predictedShots.length * nominalSpeed * interval;
      const pureTurnConnectorDistM = Math.max(0, surveyDistM - coveredShotDistM);
      const pureTurnShots = Math.max(
        0,
        Math.round((pureTurnConnectorDistM / nominalSpeed + turnPenaltySec) / interval),
      );
      turnPhotoCount = timeShootOvershootShots + pureTurnShots;
      photoCount = surveyPhotoCount + turnPhotoCount;
    } else {
      const pureSurveyDistM =
        overridePhotoCount !== undefined ? surveyDistM * 0.85 : surveyDistM * 0.85;
      const connectorDistM = Math.max(0, surveyDistM - pureSurveyDistM);
      const turnTotalTimeSec = connectorDistM / nominalSpeed + turnPenaltySec;
      turnPhotoCount = Math.max(0, Math.round(turnTotalTimeSec / interval));
      photoCount = surveyPhotoCount + turnPhotoCount;
    }
  }

  const battLimit = batteryLimitMins > 0 ? batteryLimitMins : 20;
  const requiredBatteries = Math.max(1, Math.ceil(totalTimeSec / 60 / battLimit));
  const maxSplit = Math.max(1, requiredBatteries * 2);

  let areaHa = polygonAreaSqM / 10_000;
  if (isOrbit) {
    const r = opts?.orbitMaxRadius ?? 20;
    areaHa = (Math.PI * r * r) / 10_000;
  } else if (isCorridor && opts?.centerline && opts.centerline.length >= 2) {
    areaHa = calculateCorridorAreaHa(opts.centerline, opts.corridorWidth ?? 60, {
      isAsymmetric: opts.isAsymmetricCorridor,
      leftWidth: opts.leftWidth,
      rightWidth: opts.rightWidth,
    });
  } else if (polygon.length >= 3) {
    areaHa = calculatePolygonAreaHa(polygon);
  }

  const spec = resolveDroneSpec(
    opts?.droneKey ?? "mavic3pro",
    opts?.cameraMode,
    opts?.customSensor,
  );
  const gsdDist = isOrbit
    ? opts?.orbitAvgStandoff ?? 15
    : effectiveSlantAltitude(rawTargetAlt, opts?.gimbalPitchDeg ?? -90);
  const gsdCm = calculateGsdCm(spec, gsdDist);

  let minElev: number | undefined;
  let maxElev: number | undefined;
  let maxFlightAlt: number | undefined;
  for (const w of waypoints) {
    if (w.elevation !== undefined) {
      minElev = minElev === undefined ? w.elevation : Math.min(minElev, w.elevation);
      maxElev = maxElev === undefined ? w.elevation : Math.max(maxElev, w.elevation);
    }
    if (w.alt !== undefined) {
      maxFlightAlt = maxFlightAlt === undefined ? w.alt : Math.max(maxFlightAlt, w.alt);
    }
  }

  void splitCount;
  return {
    dist: totalDistM,
    survey_dist: surveyDistM,
    transit_dist: transitDistM,
    outbound_dist: outboundDistM,
    outbound_time: outboundTimeSec,
    return_dist: returnDistM,
    return_time: returnTimeSec,
    time: totalTimeSec,
    survey_time: surveyTimeSec,
    transit_time: transitTimeSec,
    photos: photoCount,
    survey_photos: surveyPhotoCount,
    turn_photos: turnPhotoCount,
    battery: requiredBatteries,
    area: areaHa,
    gsd_cm: gsdCm,
    max_split: maxSplit,
    waypoint_count: waypoints.length,
    min_elev: minElev,
    max_elev: maxElev,
    max_flight_alt: maxFlightAlt,
  };
}

function findWaypointIndexForCorner(
  waypoints: Waypoint[],
  corner: Pt,
  startIndex = 0,
): number {
  let foundIdx = -1;
  let minD = 8.0; // 1:1 Mobile 8m proximity tolerance
  for (let i = startIndex; i < waypoints.length; i++) {
    const d = haversineDistanceM(waypoints[i], corner);
    if (d < minD) {
      minD = d;
      foundIdx = i;
    }
  }
  return foundIdx;
}

function calculateTakeoffBalancedCuts(
  waypoints: Waypoint[],
  splitCount: number,
  cumDists: number[],
  swathStarts: number[],
  takeoff: Pt,
): number[] {
  const L = waypoints.length;
  const candidates: number[] = [];
  if (swathStarts.length >= splitCount) {
    for (const s of swathStarts) {
      if (s > 0 && s < L) candidates.push(s);
    }
  }
  if (candidates.length < splitCount - 1) {
    candidates.length = 0;
    const step = Math.max(1, Math.floor(L / 60));
    for (let i = step; i < L; i += step) {
      candidates.push(i);
    }
  }
  if (candidates.length < splitCount - 1) return [];

  const partWorkload = (startIdx: number, endIdx: number): number => {
    if (endIdx <= startIdx) return 0;
    return (
      haversineDistanceM(takeoff, waypoints[startIdx]) +
      (cumDists[endIdx - 1] - cumDists[startIdx]) +
      haversineDistanceM(waypoints[endIdx - 1], takeoff)
    );
  };

  const totalSurvey = cumDists[cumDists.length - 1];
  const avgTransit =
    (haversineDistanceM(takeoff, waypoints[0]) +
      haversineDistanceM(takeoff, waypoints[L - 1])) /
    2.0;
  const idealPartWorkload =
    (totalSurvey + 2 * splitCount * avgTransit) / splitCount;

  const nCand = candidates.length;
  const dp: number[][] = Array.from({ length: splitCount }, () =>
    new Array(nCand).fill(Infinity),
  );
  const parent: number[][] = Array.from({ length: splitCount }, () =>
    new Array(nCand).fill(-1),
  );

  for (let i = 0; i < nCand; i++) {
    const wl = partWorkload(0, candidates[i]);
    dp[1][i] = (wl - idealPartWorkload) ** 2;
  }

  for (let k = 2; k < splitCount; k++) {
    for (let i = k - 1; i < nCand; i++) {
      const cI = candidates[i];
      for (let j = k - 2; j < i; j++) {
        const cJ = candidates[j];
        const wl = partWorkload(cJ, cI);
        const cost = dp[k - 1][j] + (wl - idealPartWorkload) ** 2;
        if (cost < dp[k][i]) {
          dp[k][i] = cost;
          parent[k][i] = j;
        }
      }
    }
  }

  let bestLastCand = -1;
  let bestTotalCost = Infinity;
  const lastK = splitCount - 1;
  for (let i = lastK - 1; i < nCand; i++) {
    const cI = candidates[i];
    const wl = partWorkload(cI, L);
    const cost = dp[lastK][i] + (wl - idealPartWorkload) ** 2;
    if (cost < bestTotalCost) {
      bestTotalCost = cost;
      bestLastCand = i;
    }
  }
  if (bestLastCand === -1) return [];

  const resultCuts: number[] = [];
  let curr = bestLastCand;
  for (let k = lastK; k >= 1; k--) {
    resultCuts.push(candidates[curr]);
    curr = parent[k][curr];
  }
  resultCuts.sort((a, b) => a - b);
  return resultCuts;
}

export function calculateGridSwathCuts(
  waypoints: Waypoint[],
  splitCount: number,
  corners?: Pt[],
  takeoffPoint?: Pt | null,
  splitByTakeoff = true,
): number[] {
  if (splitCount <= 1 || waypoints.length <= splitCount) return [];

  const cumDists: number[] = [0];
  for (let i = 0; i < waypoints.length - 1; i++) {
    cumDists.push(cumDists[cumDists.length - 1] + haversineDistanceM(waypoints[i], waypoints[i + 1]));
  }
  const totalDist = cumDists[cumDists.length - 1];

  const swathStarts: number[] = [];
  if (corners && corners.length >= 4) {
    const numSwaths = Math.floor(corners.length / 2);
    let searchFrom = 0;
    for (let s = 0; s < numSwaths; s++) {
      const idx = findWaypointIndexForCorner(waypoints, corners[2 * s], searchFrom);
      if (idx !== -1) {
        swathStarts.push(idx);
        searchFrom = idx + 1;
      }
    }
  }

  if (splitByTakeoff && takeoffPoint) {
    const takeoffCuts = calculateTakeoffBalancedCuts(
      waypoints,
      splitCount,
      cumDists,
      swathStarts,
      takeoffPoint,
    );
    if (takeoffCuts.length === splitCount - 1) return takeoffCuts;
  }

  // 1:1 TW-Mapper-Mobile equal cumulative distance targets
  if (totalDist > 1.0) {
    const cuts: number[] = [];
    let prevCut = 0;
    for (let k = 1; k < splitCount; k++) {
      const targetDist = totalDist * (k / splitCount);
      if (swathStarts.length >= splitCount) {
        let bestIdx = -1;
        let bestDiff = Infinity;
        for (const sIdx of swathStarts) {
          if (sIdx > prevCut && sIdx < waypoints.length) {
            const diff = Math.abs(cumDists[sIdx] - targetDist);
            if (diff < bestDiff) {
              bestDiff = diff;
              bestIdx = sIdx;
            }
          }
        }
        if (bestIdx !== -1 && !cuts.includes(bestIdx)) {
          cuts.push(bestIdx);
          prevCut = bestIdx;
          continue;
        }
      }
      let bestWp = -1;
      let bestDiff = Infinity;
      for (let i = prevCut + 1; i < waypoints.length; i++) {
        const diff = Math.abs(cumDists[i] - targetDist);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestWp = i;
        }
      }
      if (bestWp !== -1 && !cuts.includes(bestWp)) {
        cuts.push(bestWp);
        prevCut = bestWp;
      }
    }
    if (cuts.length === splitCount - 1) return cuts;
  }

  const cuts: number[] = [];
  const baseSize = Math.floor(waypoints.length / splitCount);
  const remainder = waypoints.length % splitCount;
  let start = 0;
  for (let i = 0; i < splitCount - 1; i++) {
    start += baseSize + (i < remainder ? 1 : 0);
    cuts.push(start);
  }
  return cuts;
}

export function getEffectiveSplitCuts(state: {
  drawMode: string;
  splitCount: number;
  splitCutIndices?: number[];
  waypoints: Waypoint[];
  corners?: Pt[];
  takeoff?: Pt | null;
  splitByTakeoff?: boolean;
  orbitPattern?: "cylinderRings" | "helix";
  orbitHelixRevolutions?: number;
  orbitTiers?: number;
  orbitPointsPerRing?: number;
  triggerMode?: "frontlap" | "time_shoot";
}): number[] | undefined {
  if (state.splitCount <= 1 || state.waypoints.length <= state.splitCount) {
    return undefined;
  }
  if (state.drawMode === "orbit") {
    if (state.splitCutIndices && state.splitCutIndices.length > 0) {
      return state.splitCutIndices;
    }
    const isHelix = (state.orbitPattern ?? "helix") === "helix";
    const fullUnits = isHelix
      ? Math.max(1, Math.min(30, Math.round(state.orbitHelixRevolutions ?? 3)))
      : Math.max(2, Math.min(60, state.orbitTiers ?? 3));
    const isTimeShoot = state.triggerMode === "time_shoot";
    const basePts = isTimeShoot
      ? Math.max(4, Math.min(5, Math.floor((isHelix ? 48 : 50) / Math.max(1, fullUnits))))
      : Math.max(8, Math.min(36, state.orbitPointsPerRing ?? 18));
    const pointsPerUnit = isHelix ? basePts : basePts + 1;
    const cuts = calculateOrbitSplitCuts({
      totalWaypoints: state.waypoints.length,
      fullUnits,
      pointsPerUnit,
      splitCount: state.splitCount,
    });
    return cuts.length > 0 ? cuts : undefined;
  }
  if (state.drawMode === "corridor") {
    if (state.splitCutIndices && state.splitCutIndices.length === state.splitCount - 1) {
      return state.splitCutIndices;
    }
    return undefined;
  }
  if (
    state.splitCutIndices &&
    state.splitCutIndices.length === state.splitCount - 1 &&
    state.splitCutIndices[0] > 0 &&
    state.splitCutIndices[state.splitCutIndices.length - 1] < state.waypoints.length
  ) {
    return state.splitCutIndices;
  }
  const cuts = calculateGridSwathCuts(
    state.waypoints,
    state.splitCount,
    state.corners,
    state.takeoff,
    state.splitByTakeoff ?? true,
  );
  return cuts.length === state.splitCount - 1 ? cuts : undefined;
}

export function getMissionIndex(
  total: number,
  k: number,
  index: number,
  splitCutIndices?: number[],
): number {
  if (k <= 1 || total <= k || total === 0) return 0;
  if (splitCutIndices && splitCutIndices.length === k - 1) {
    for (let m = 0; m < splitCutIndices.length; m++) {
      if (index < splitCutIndices[m]) return m;
    }
    return k - 1;
  }
  const baseSize = Math.floor(total / k);
  const remainder = total % k;
  let accumulated = 0;
  for (let m = 0; m < k; m++) {
    const chunkSize = baseSize + (m < remainder ? 1 : 0);
    if (index < accumulated + chunkSize) return m;
    accumulated += chunkSize;
  }
  return Math.max(0, k - 1);
}

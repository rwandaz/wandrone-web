import type { GridParams, GridResult, PredictedShootPoint, Pt, Waypoint } from "../types";
import { resolveDroneSpec, type DroneSensorSpec } from "./drones";
import { destinationPoint, initialBearingDeg } from "./geo";

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function getEffectiveOrbitParams(params: GridParams) {
  const radiusBottom = clamp(params.orbit_radius ?? 20, 5, 100);
  const radiusTop = clamp(
    params.is_orbit_uniform_radius !== false
      ? radiusBottom
      : (params.orbit_radius_top ?? radiusBottom),
    5,
    100,
  );
  const diaBottom = clamp(params.orbit_structure_diameter ?? 10, 1, 50);
  const diaTop = clamp(
    params.is_orbit_uniform_diameter !== false
      ? diaBottom
      : (params.orbit_structure_diameter_top ?? diaBottom),
    1,
    50,
  );
  const altBottom = clamp(params.orbit_alt_bottom ?? 15, 5, 100);
  const altTop = clamp(params.orbit_alt_top ?? 55, altBottom + 5, 120);

  const avgRadius = (radiusBottom + radiusTop) * 0.5;
  const minRadius = Math.min(radiusBottom, radiusTop);
  const maxRadius = Math.max(radiusBottom, radiusTop);
  const avgDiameter = (diaBottom + diaTop) * 0.5;

  const bottomGap = Math.max(1, radiusBottom - diaBottom * 0.5);
  const topGap = Math.max(1, radiusTop - diaTop * 0.5);
  const minStandoff = Math.min(bottomGap, topGap);
  const avgStandoff = (bottomGap + topGap) * 0.5;

  return {
    radiusBottom,
    radiusTop,
    minRadius,
    maxRadius,
    avgRadius,
    diaBottom,
    diaTop,
    avgDiameter,
    altBottom,
    altTop,
    minStandoff,
    avgStandoff,
  };
}

export function calculateMinOrbitPointsPerRing(radiusM: number): number {
  if (radiusM <= 15) return 8;
  if (radiusM <= 40) return 10;
  return 12;
}

export function calculateMaxOrbitPointsPerRing(
  radiusM: number,
  speedMps = 3.0,
  minShutterSec = 2.0,
): number {
  let geomMax = 36;
  if (radiusM <= 15) geomMax = 18;
  else if (radiusM <= 30) geomMax = 24;
  else if (radiusM <= 60) geomMax = 30;

  const circum = 2 * Math.PI * radiusM;
  const minArcDistM = Math.max(0.5, speedMps * minShutterSec);
  const shutterMax = Math.floor(circum / minArcDistM);
  const minPts = calculateMinOrbitPointsPerRing(radiusM);
  return Math.max(minPts, Math.min(geomMax, shutterMax));
}

export function calculateOrbitTimeShootPointsPerUnit(units: number, wpBudget = 50): number {
  const safeUnits = Math.max(1, units);
  return clamp(Math.min(5, Math.floor(wpBudget / safeUnits)), 4, 5);
}

export function calculateSafeMaxOrbitSpeed(params: {
  radiusM: number;
  pointsPerRing: number;
  minShutterSec: number;
  timeIntervalSec?: number | null;
}): number {
  if (params.timeIntervalSec != null) return 6.0;
  const circum = 2 * Math.PI * params.radiusM;
  const arcDistM = circum / Math.max(1, params.pointsPerRing);
  const vSafeHoriz = arcDistM / Math.max(0.5, params.minShutterSec);
  return Math.max(0.1, Math.min(6.0, Math.floor(vSafeHoriz * 10) / 10));
}

export function calculateSafeMaxHelixSpeed(params: {
  radiusM: number;
  pointsPerRev: number;
  minShutterSec: number;
  timeIntervalSec?: number | null;
}): number {
  if (params.timeIntervalSec != null) return 6.0;
  const circum = 2 * Math.PI * params.radiusM;
  const distPerPoint = circum / Math.max(1, params.pointsPerRev);
  const safeMax = distPerPoint / Math.max(0.5, params.minShutterSec);
  return Math.max(0.1, Math.min(6.0, Math.floor(safeMax * 10) / 10));
}

export function calculateMaxOrbitTiers(
  altBottom: number,
  altTop: number,
  minShutterSec = 2.0,
): number {
  const deltaH = Math.max(0, altTop - altBottom);
  if (deltaH < 5.0) return 2;
  const minSafeVertDist = Math.max(2.5, minShutterSec);
  const calc = Math.floor(deltaH / minSafeVertDist) + 1;
  return clamp(calc, 2, 60);
}

export function calculateOrbitHorizontalOverlap(params: {
  radiusM: number;
  drone: DroneSensorSpec;
  structureDiameterM?: number;
  pointsPerRing?: number | null;
  speedMps?: number | null;
  timeIntervalSec?: number | null;
}): number {
  const { radiusM, drone } = params;
  const dia = params.structureDiameterM ?? 0;
  if (radiusM <= 0 || drone.focalLengthMm <= 0) return 0;
  const standoffM = dia > 0 ? Math.max(2, radiusM - dia * 0.5) : radiusM;
  const fovRatio = drone.sensorWidthMm / drone.focalLengthMm;
  if (fovRatio <= 0.01) return 0;

  let deltaPhi = 0;
  if (params.pointsPerRing && params.pointsPerRing > 0) {
    deltaPhi = (2 * Math.PI) / params.pointsPerRing;
  } else if (params.speedMps != null && params.timeIntervalSec != null) {
    const sDroneM = Math.max(0.1, params.speedMps * params.timeIntervalSec);
    deltaPhi = sDroneM / radiusM;
  } else {
    return 0;
  }

  const advanceRatio = (deltaPhi / fovRatio) * (radiusM / standoffM);
  return clamp((1 - advanceRatio) * 100, 0, 95);
}

export function calculateOrbitVerticalOverlap(params: {
  radiusM: number;
  altBottomM: number;
  altTopM: number;
  tiers: number;
  drone: DroneSensorSpec;
  structureDiameterM?: number;
}): number {
  const { radiusM, altBottomM, altTopM, tiers, drone } = params;
  const dia = params.structureDiameterM ?? 0;
  if (radiusM <= 0 || drone.focalLengthMm <= 0 || tiers <= 1) return 0;
  const standoffM = dia > 0 ? Math.max(2, radiusM - dia * 0.5) : radiusM;
  const hFacadeM = standoffM * (drone.sensorHeightMm / drone.focalLengthMm);
  if (hFacadeM <= 0.1) return 0;
  const deltaH = Math.max(0, altTopM - altBottomM) / Math.max(1, tiers - 1);
  return clamp((1 - deltaH / hFacadeM) * 100, 0, 95);
}

export function calculateHelixSidelap(params: {
  radiusM: number;
  structureDiameterM: number;
  altBottomM: number;
  altTopM: number;
  revolutions: number;
  drone: DroneSensorSpec;
}): number {
  const { radiusM, structureDiameterM, altBottomM, altTopM, revolutions, drone } = params;
  if (radiusM <= 0 || drone.focalLengthMm <= 0 || revolutions <= 0) return 70;
  const standoffM = structureDiameterM > 0 ? Math.max(2, radiusM - structureDiameterM * 0.5) : radiusM;
  const hFacadeM = standoffM * (drone.sensorHeightMm / drone.focalLengthMm);
  if (hFacadeM <= 0.1) return 70;
  const deltaH = Math.max(0, altTopM - altBottomM);
  const pitchPerRev = deltaH / Math.max(0.5, revolutions);
  return clamp((1 - pitchPerRev / hFacadeM) * 100, 0, 95);
}

export function calculateRevolutionsFromVerticalOverlap(params: {
  targetVerticalOverlap: number;
  radiusM: number;
  structureDiameterM: number;
  altBottomM: number;
  altTopM: number;
  drone: DroneSensorSpec;
}): number {
  if (params.radiusM <= 0 || params.drone.focalLengthMm <= 0) return 4;
  const standoffM =
    params.structureDiameterM > 0
      ? Math.max(2, params.radiusM - params.structureDiameterM * 0.5)
      : params.radiusM;
  const hFacadeM = standoffM * (params.drone.sensorHeightMm / params.drone.focalLengthMm);
  if (hFacadeM <= 0.1) return 4;
  const deltaH = Math.max(0, params.altTopM - params.altBottomM);
  const overlapFraction = clamp(params.targetVerticalOverlap, 20, 95) / 100;
  const targetPitchPerRev = hFacadeM * (1 - overlapFraction);
  if (targetPitchPerRev <= 0.05) return 30;
  return clamp(Math.ceil(deltaH / targetPitchPerRev), 1, 30);
}

export function calculateTiersFromVerticalOverlap(params: {
  targetVerticalOverlap: number;
  radiusM: number;
  altBottomM: number;
  altTopM: number;
  drone: DroneSensorSpec;
  structureDiameterM?: number;
  minShutterSec?: number;
}): number {
  const deltaH = Math.max(0, params.altTopM - params.altBottomM);
  const dia = params.structureDiameterM ?? 0;
  if (deltaH < 5.0 || params.radiusM <= 0 || params.drone.focalLengthMm <= 0) return 2;
  const standoffM = dia > 0 ? Math.max(2, params.radiusM - dia * 0.5) : params.radiusM;
  const hFacadeM = standoffM * (params.drone.sensorHeightMm / params.drone.focalLengthMm);
  if (hFacadeM <= 0.1) return 2;
  const overlapFraction = clamp(params.targetVerticalOverlap, 20, 95) / 100;
  const targetDeltaH = hFacadeM * (1 - overlapFraction);
  if (targetDeltaH <= 0.05) return 60;
  const maxTiers = calculateMaxOrbitTiers(
    params.altBottomM,
    params.altTopM,
    params.minShutterSec ?? 2.0,
  );
  const rawTiers = Math.round(deltaH / targetDeltaH) + 1;
  return clamp(rawTiers, 2, maxTiers);
}

export function calculatePointsPerRingFromHorizontalOverlap(params: {
  targetHorizontalOverlap: number;
  radiusM: number;
  drone: DroneSensorSpec;
  structureDiameterM?: number;
  speedMps?: number;
  minShutterSec?: number;
}): number {
  if (params.radiusM <= 0 || params.drone.focalLengthMm <= 0) return 18;
  const dia = params.structureDiameterM ?? 0;
  const standoffM = dia > 0 ? Math.max(2, params.radiusM - dia * 0.5) : params.radiusM;
  const fovRatio = params.drone.sensorWidthMm / params.drone.focalLengthMm;
  if (fovRatio <= 0.01) return 18;
  const overlapFraction = clamp(params.targetHorizontalOverlap, 20, 95) / 100;
  const advanceFraction = Math.max(0.05, 1 - overlapFraction);
  const deltaPhiTarget = (advanceFraction * fovRatio) / (params.radiusM / standoffM);
  const rawPts = Math.round((2 * Math.PI) / deltaPhiTarget);
  const rawMin = calculateMinOrbitPointsPerRing(params.radiusM);
  const rawMax = calculateMaxOrbitPointsPerRing(
    params.radiusM,
    params.speedMps ?? 3.0,
    params.minShutterSec ?? 2.0,
  );
  const minPts = Math.min(rawMin, rawMax);
  const maxPts = Math.max(rawMin, rawMax);
  return clamp(rawPts, minPts, maxPts);
}

export function calculateRecommendedTimeShootSpeed(params: {
  targetHorizontalOverlap: number;
  radiusM: number;
  timeIntervalSec: number;
  drone: DroneSensorSpec;
  structureDiameterM?: number;
  maxSafeSpeed?: number;
}): number {
  const dia = params.structureDiameterM ?? 0;
  const standoffM = dia > 0 ? Math.max(2, params.radiusM - dia * 0.5) : params.radiusM;
  const wFacadeM = standoffM * (params.drone.sensorWidthMm / params.drone.focalLengthMm);
  const overlapFraction = clamp(params.targetHorizontalOverlap, 20, 95) / 100;
  const targetDistM = wFacadeM * (1 - overlapFraction);
  const effInterval = Math.max(0.5, params.timeIntervalSec);
  const rounded = Math.round((targetDistM / effInterval) * 10) / 10;
  return clamp(rounded, 0.1, params.maxSafeSpeed ?? 6.0);
}

export function getAchievableCylinderVerticalOverlaps(params: {
  radiusM: number;
  altBottomM: number;
  altTopM: number;
  drone: DroneSensorSpec;
  structureDiameterM?: number;
  minShutterSec?: number;
}): number[] {
  const maxTiers = calculateMaxOrbitTiers(
    params.altBottomM,
    params.altTopM,
    params.minShutterSec ?? 2.0,
  );
  const vals = new Set<number>();
  for (let t = 2; t <= maxTiers; t++) {
    vals.add(
      Math.round(
        calculateOrbitVerticalOverlap({
          radiusM: params.radiusM,
          altBottomM: params.altBottomM,
          altTopM: params.altTopM,
          tiers: t,
          drone: params.drone,
          structureDiameterM: params.structureDiameterM,
        }),
      ),
    );
  }
  const arr = [...vals].sort((a, b) => a - b);
  return arr.length > 0 ? arr : [70];
}

export function getAchievableHelixVerticalOverlaps(params: {
  radiusM: number;
  structureDiameterM: number;
  altBottomM: number;
  altTopM: number;
  drone: DroneSensorSpec;
}): number[] {
  const vals = new Set<number>();
  for (let r = 1; r <= 30; r++) {
    vals.add(
      Math.round(
        calculateHelixSidelap({
          radiusM: params.radiusM,
          structureDiameterM: params.structureDiameterM,
          altBottomM: params.altBottomM,
          altTopM: params.altTopM,
          revolutions: r,
          drone: params.drone,
        }),
      ),
    );
  }
  const arr = [...vals].sort((a, b) => a - b);
  return arr.length > 0 ? arr : [70];
}

export function findClosestAchievableOverlap(target: number, achievable: number[]): number {
  if (achievable.length === 0) return target;
  return achievable.reduce((best, curr) =>
    Math.abs(curr - target) < Math.abs(best - target) ? curr : best,
  );
}

/** 1:1 TW-Mapper-Mobile `EngineService.syncOrbitDerivations`. */
export function syncOrbitDerivations(params: GridParams): GridParams {
  const drone = resolveDroneSpec(params.drone, params.camera_mode, {
    sensorWidthMm: params.custom_sensor_width_mm,
    sensorHeightMm: params.custom_sensor_height_mm,
    focalLengthMm: params.custom_focal_length_mm,
    imageWidthPx: params.custom_image_width_px,
    imageHeightPx: params.custom_image_height_px,
    minShutterSec: params.custom_min_shutter_sec,
    maxFlightSpeedMs: params.custom_max_speed_ms,
  });
  const eff = getEffectiveOrbitParams(params);
  const minShutter = drone.minShutterSec;
  const isHelix = (params.orbit_pattern ?? "helix") === "helix";
  const isTimeShoot = (params.trigger_mode ?? "frontlap") === "time_shoot";

  let revolutions = params.orbit_helix_revolutions ?? 3;
  let tiers = params.orbit_tiers ?? 3;
  let pointsPerRing = params.orbit_points_per_ring ?? 18;

  if (isHelix) {
    revolutions = calculateRevolutionsFromVerticalOverlap({
      targetVerticalOverlap: params.orbit_vertical_overlap ?? 75,
      radiusM: eff.avgRadius,
      structureDiameterM: eff.avgDiameter,
      altBottomM: eff.altBottom,
      altTopM: eff.altTop,
      drone,
    });
  } else {
    tiers = calculateTiersFromVerticalOverlap({
      targetVerticalOverlap: params.orbit_vertical_overlap ?? 75,
      radiusM: eff.avgRadius,
      altBottomM: eff.altBottom,
      altTopM: eff.altTop,
      drone,
      structureDiameterM: eff.avgDiameter,
      minShutterSec: minShutter,
    });
  }

  if (!isTimeShoot) {
    pointsPerRing = calculatePointsPerRingFromHorizontalOverlap({
      targetHorizontalOverlap: params.orbit_horizontal_overlap ?? 75,
      radiusM: eff.avgRadius,
      drone,
      structureDiameterM: eff.avgDiameter,
      speedMps: 1.0,
      minShutterSec: minShutter,
    });
  }

  const maxSafe = isHelix
    ? calculateSafeMaxHelixSpeed({
        radiusM: eff.minRadius,
        pointsPerRev: pointsPerRing,
        minShutterSec: minShutter,
        timeIntervalSec: isTimeShoot ? (params.time_interval ?? 2.0) : null,
      })
    : calculateSafeMaxOrbitSpeed({
        radiusM: eff.minRadius,
        pointsPerRing,
        minShutterSec: minShutter,
        timeIntervalSec: isTimeShoot ? (params.time_interval ?? 2.0) : null,
      });

  let nextSpeed = params.speed ?? 3.0;
  if (nextSpeed > maxSafe) nextSpeed = maxSafe;
  else if (nextSpeed < 0.1) nextSpeed = 0.1;

  return {
    ...params,
    orbit_radius: eff.radiusBottom,
    orbit_radius_top: eff.radiusTop,
    orbit_structure_diameter: eff.diaBottom,
    orbit_structure_diameter_top: eff.diaTop,
    orbit_alt_bottom: eff.altBottom,
    orbit_alt_top: eff.altTop,
    orbit_helix_revolutions: revolutions,
    orbit_tiers: tiers,
    orbit_points_per_ring: pointsPerRing,
    speed: nextSpeed,
  };
}

/** 1:1 TW-Mapper-Mobile `EngineService.calculateOrbitSplitCuts`. */
export function calculateOrbitSplitCuts(params: {
  totalWaypoints: number;
  fullUnits: number;
  pointsPerUnit: number;
  splitCount: number;
}): number[] {
  const { totalWaypoints, fullUnits, pointsPerUnit, splitCount } = params;
  if (splitCount <= 1 || fullUnits < 2 || totalWaypoints <= 2) return [];
  const effectiveSplits = Math.min(splitCount, fullUnits);
  if (effectiveSplits <= 1) return [];

  const cuts: number[] = [];
  for (let j = 1; j < effectiveSplits; j++) {
    const targetUnit = clamp(Math.round((j * fullUnits) / effectiveSplits), 1, fullUnits - 1);
    const cutIdx = targetUnit * pointsPerUnit;
    if (cutIdx > 0 && cutIdx < totalWaypoints && !cuts.includes(cutIdx)) {
      cuts.push(cutIdx);
    }
  }
  return cuts.sort((a, b) => a - b);
}

/** 1:1 TW-Mapper-Mobile `DjiKmzService._splitOrbitWaypoints`. */
export function splitOrbitWaypoints(
  waypoints: Waypoint[],
  params: GridParams,
  splitCutIndices?: number[],
): Waypoint[][] {
  const splitCount = Math.max(1, params.split_count ?? 1);
  if (splitCount <= 1 || waypoints.length <= 2) return [waypoints];

  const isHelix = (params.orbit_pattern ?? "helix") === "helix";
  const isTimeShoot = (params.trigger_mode ?? "frontlap") === "time_shoot";
  const fullUnits = isHelix
    ? clamp(Math.round(params.orbit_helix_revolutions ?? 3), 1, 30)
    : clamp(params.orbit_tiers ?? 3, 2, 60);

  if (fullUnits < 2) return [waypoints];

  const pointsPerUnit = isHelix
    ? isTimeShoot
      ? calculateOrbitTimeShootPointsPerUnit(fullUnits, 48)
      : clamp(params.orbit_points_per_ring ?? 18, 8, 36)
    : (isTimeShoot
        ? calculateOrbitTimeShootPointsPerUnit(fullUnits, 50)
        : clamp(params.orbit_points_per_ring ?? 18, 8, 36)) + 1;

  const cuts =
    splitCutIndices && splitCutIndices.length > 0
      ? [...splitCutIndices]
      : calculateOrbitSplitCuts({
          totalWaypoints: waypoints.length,
          fullUnits,
          pointsPerUnit,
          splitCount,
        });

  if (cuts.length === 0) return [waypoints];

  const chunks: Waypoint[][] = [];
  let startIdx = 0;
  for (const cut of cuts) {
    const safeCut = clamp(cut, 1, waypoints.length - 1);
    const endIdx = isHelix ? Math.min(safeCut + 1, waypoints.length) : safeCut;
    if (endIdx > startIdx) {
      chunks.push(waypoints.slice(startIdx, endIdx));
      startIdx = safeCut;
    }
  }
  if (startIdx < waypoints.length) {
    chunks.push(waypoints.slice(startIdx));
  }
  return chunks.length > 0 ? chunks : [waypoints];
}

export function generateSmoothOrbitTrajectoryPoints(
  center: Pt,
  params: GridParams,
  stepsPerRev = 72,
): Waypoint[] {
  const eff = getEffectiveOrbitParams(params);
  const isHelix = (params.orbit_pattern ?? "helix") === "helix";
  const isDescending = (params.helix_direction ?? "ascending") === "descending";
  const turnSign = (params.orbit_turn_direction ?? "clockwise") === "counterClockwise" ? -1 : 1;
  const deltaH = eff.altTop - eff.altBottom;

  const ingressAngleDeg =
    params.is_orbit_ingress_auto !== false && params.takeoff_point
      ? initialBearingDeg(center, params.takeoff_point)
      : (((params.orbit_ingress_angle_deg ?? 0) % 360) + 360) % 360;

  const points: Waypoint[] = [];
  if (isHelix) {
    const revolutions = clamp(Math.round(params.orbit_helix_revolutions ?? 3), 1, 30);
    const totalSteps = Math.max(24, Math.round(revolutions * stepsPerRev));
    for (let i = 0; i <= totalSteps; i++) {
      const progress = i / totalSteps;
      const altProgress = isDescending ? 1 - progress : progress;
      const r = eff.radiusBottom + altProgress * (eff.radiusTop - eff.radiusBottom);
      const angle =
        i === 0 || i === totalSteps
          ? ingressAngleDeg
          : (((ingressAngleDeg + turnSign * progress * revolutions * 360) % 360) + 360) % 360;
      const pos = destinationPoint(center, r, angle);
      const alt = isDescending ? eff.altTop - progress * deltaH : eff.altBottom + progress * deltaH;
      points.push({ lat: pos.lat, lng: pos.lng, alt, isPhoto: false });
    }
  } else {
    const tiers = clamp(params.orbit_tiers ?? 3, 2, 60);
    const stepsPerRing = Math.max(36, stepsPerRev);
    const altStep = deltaH / Math.max(1, tiers - 1);
    for (let t = 0; t < tiers; t++) {
      const heightFrac = tiers > 1 ? (isDescending ? 1 - t / (tiers - 1) : t / (tiers - 1)) : 0;
      const tierRadius = eff.radiusBottom + heightFrac * (eff.radiusTop - eff.radiusBottom);
      const ringAlt = isDescending ? eff.altTop - t * altStep : eff.altBottom + t * altStep;
      for (let k = 0; k <= stepsPerRing; k++) {
        const angle =
          (((ingressAngleDeg + (turnSign * k * 360) / stepsPerRing) % 360) + 360) % 360;
        const pos = destinationPoint(center, tierRadius, angle);
        points.push({ lat: pos.lat, lng: pos.lng, alt: ringAlt, isPhoto: false });
      }
    }
  }
  return points;
}

export function generateOrbitCylinderMission(center: Pt, params: GridParams): GridResult {
  const drone = resolveDroneSpec(params.drone, params.camera_mode, {
    minShutterSec: params.custom_min_shutter_sec,
  });
  const eff = getEffectiveOrbitParams(params);
  const tiers = clamp(params.orbit_tiers ?? 3, 2, 60);
  const isTimeShoot = (params.trigger_mode ?? "frontlap") === "time_shoot";
  const pointsPerRing = isTimeShoot
    ? calculateOrbitTimeShootPointsPerUnit(tiers, 50)
    : clamp(params.orbit_points_per_ring ?? 18, 8, 36);
  const isDescending = (params.helix_direction ?? "ascending") === "descending";
  const turnSign = (params.orbit_turn_direction ?? "clockwise") === "counterClockwise" ? -1 : 1;

  const ingressAngleDeg =
    params.is_orbit_ingress_auto !== false && params.takeoff_point
      ? initialBearingDeg(center, params.takeoff_point)
      : (((params.orbit_ingress_angle_deg ?? 0) % 360) + 360) % 360;

  const altStep = tiers > 1 ? (eff.altTop - eff.altBottom) / (tiers - 1) : 0;
  const minArcDistM = (2 * Math.PI * eff.minRadius) / pointsPerRing;
  const nominalSpeed = clamp(params.speed ?? 3.0, 0.1, 6.0);
  const maxSafeSpeed = calculateSafeMaxOrbitSpeed({
    radiusM: eff.minRadius,
    pointsPerRing,
    minShutterSec: drone.minShutterSec,
    timeIntervalSec: isTimeShoot ? (params.time_interval ?? 2.0) : null,
  });
  const speedMps = Math.min(nominalSpeed, maxSafeSpeed);

  const corners: Pt[] = [];
  for (let i = 0; i < 36; i++) {
    corners.push(destinationPoint(center, eff.maxRadius, (i * 360) / 36));
  }

  const shootSpacingM = isTimeShoot
    ? clamp(speedMps * (params.time_interval ?? 2.0), 0.1, 500)
    : minArcDistM;

  const waypoints: Waypoint[] = [];
  const predictedShots: PredictedShootPoint[] = [];
  let photoIndex = 1;
  let timestampSec = 0;

  for (let t = 0; t < tiers; t++) {
    const heightFrac = tiers > 1 ? (isDescending ? 1 - t / (tiers - 1) : t / (tiers - 1)) : 0;
    const currentAlt = isDescending ? eff.altTop - t * altStep : eff.altBottom + t * altStep;
    const tierRadius = eff.radiusBottom + heightFrac * (eff.radiusTop - eff.radiusBottom);
    const tierCircum = 2 * Math.PI * tierRadius;
    const tierArcTransitSec = tierCircum / pointsPerRing / speedMps;
    const tierPhotosPerRing = isTimeShoot
      ? Math.max(5, Math.round(tierCircum / shootSpacingM))
      : pointsPerRing;
    const tierPhotoAngleStep = 360 / tierPhotosPerRing;

    for (let k = 0; k <= pointsPerRing; k++) {
      const isClosingWp = k === pointsPerRing;
      const angle =
        k === 0 || isClosingWp
          ? ingressAngleDeg
          : (((ingressAngleDeg + (turnSign * k * 360) / pointsPerRing) % 360) + 360) % 360;
      const pos = destinationPoint(center, tierRadius, angle);
      const poiHeading = initialBearingDeg(pos, center);
      const isPhoto = !isTimeShoot && !isClosingWp;

      waypoints.push({
        lat: pos.lat,
        lng: pos.lng,
        isPhoto,
        alt: currentAlt,
        headingDeg: poiHeading,
      });

      if (isPhoto) {
        predictedShots.push({
          lat: pos.lat,
          lng: pos.lng,
          alt: currentAlt,
          photo_index: photoIndex++,
          timestamp_sec: timestampSec,
        });
        timestampSec += tierArcTransitSec + 0.5;
      }
    }

    if (isTimeShoot) {
      const ringTransitSec = tierCircum / speedMps;
      const shotIntervalSec = shootSpacingM / speedMps;
      for (let p = 0; p < tierPhotosPerRing; p++) {
        const shotAngle =
          (((ingressAngleDeg + turnSign * p * tierPhotoAngleStep) % 360) + 360) % 360;
        const shotPos = destinationPoint(center, tierRadius, shotAngle);
        predictedShots.push({
          lat: shotPos.lat,
          lng: shotPos.lng,
          alt: currentAlt,
          photo_index: photoIndex++,
          timestamp_sec: timestampSec + p * shotIntervalSec,
        });
      }
      timestampSec += ringTransitSec + 1.5;
    }
  }

  const splitCount = Math.max(1, params.split_count ?? 1);
  const splitCutIndices =
    splitCount > 1 && tiers >= 2
      ? calculateOrbitSplitCuts({
          totalWaypoints: waypoints.length,
          fullUnits: tiers,
          pointsPerUnit: pointsPerRing + 1,
          splitCount,
        })
      : [];

  return {
    waypoints,
    corners,
    long_swath_bearing: ingressAngleDeg,
    effective_rotation: ingressAngleDeg,
    predicted_shots: predictedShots,
    split_cut_indices: splitCutIndices,
    smooth_trajectory: generateSmoothOrbitTrajectoryPoints(center, params),
  };
}

export function generateOrbitHelixMission(center: Pt, params: GridParams): GridResult {
  const drone = resolveDroneSpec(params.drone, params.camera_mode, {
    minShutterSec: params.custom_min_shutter_sec,
  });
  const eff = getEffectiveOrbitParams(params);
  const revolutions = clamp(Math.round(params.orbit_helix_revolutions ?? 3), 1, 30);
  const isDescending = (params.helix_direction ?? "ascending") === "descending";
  const isTimeShoot = (params.trigger_mode ?? "frontlap") === "time_shoot";
  const turnSign = (params.orbit_turn_direction ?? "clockwise") === "counterClockwise" ? -1 : 1;

  const pointsPerRev = isTimeShoot
    ? calculateOrbitTimeShootPointsPerUnit(revolutions, 48)
    : clamp(params.orbit_points_per_ring ?? 18, 8, 36);

  const deltaAlt = eff.altTop - eff.altBottom;
  const ingressAngleDeg =
    params.is_orbit_ingress_auto !== false && params.takeoff_point
      ? initialBearingDeg(center, params.takeoff_point)
      : (((params.orbit_ingress_angle_deg ?? 0) % 360) + 360) % 360;

  const totalWaypoints = Math.max(4, Math.round(revolutions * pointsPerRev));
  const pitchM = deltaAlt / revolutions;
  const radialStepPerRev = (eff.radiusTop - eff.radiusBottom) / revolutions;
  const length1RevM = Math.hypot(
    2 * Math.PI * eff.avgRadius,
    pitchM,
    radialStepPerRev,
  );
  const totalLengthM = revolutions * length1RevM;
  const arcDistPerPointM = totalLengthM / totalWaypoints;

  const nominalSpeed = clamp(params.speed ?? 3.0, 0.1, 6.0);
  const maxSafeSpeed = calculateSafeMaxHelixSpeed({
    radiusM: eff.minRadius,
    pointsPerRev,
    minShutterSec: drone.minShutterSec,
    timeIntervalSec: isTimeShoot ? (params.time_interval ?? 2.0) : null,
  });
  const speedMps = Math.min(nominalSpeed, maxSafeSpeed);
  const wpTransitSec = arcDistPerPointM / speedMps;

  const corners: Pt[] = [];
  for (let i = 0; i < 36; i++) {
    corners.push(destinationPoint(center, eff.maxRadius, (i * 360) / 36));
  }

  const waypoints: Waypoint[] = [];
  const predictedShots: PredictedShootPoint[] = [];
  let photoIndex = 1;
  let timestampSec = 0;

  for (let i = 0; i <= totalWaypoints; i++) {
    const progress = i / totalWaypoints;
    const altProgress = isDescending ? 1 - progress : progress;
    const currentAlt = isDescending ? eff.altTop - progress * deltaAlt : eff.altBottom + progress * deltaAlt;
    const currentRadius = eff.radiusBottom + altProgress * (eff.radiusTop - eff.radiusBottom);
    const angle =
      i === 0
        ? ingressAngleDeg
        : (((ingressAngleDeg + turnSign * progress * revolutions * 360) % 360) + 360) % 360;
    const pos = destinationPoint(center, currentRadius, angle);
    const poiHeading = initialBearingDeg(pos, center);
    const isPhoto = !isTimeShoot && i < totalWaypoints;

    waypoints.push({
      lat: pos.lat,
      lng: pos.lng,
      isPhoto,
      alt: currentAlt,
      headingDeg: poiHeading,
    });

    if (isPhoto) {
      predictedShots.push({
        lat: pos.lat,
        lng: pos.lng,
        alt: currentAlt,
        photo_index: photoIndex++,
        timestamp_sec: timestampSec,
      });
      timestampSec += wpTransitSec + 0.5;
    }
  }

  if (isTimeShoot) {
    const totalTransitTimeSec = totalLengthM / speedMps;
    const shootIntervalSec = clamp(params.time_interval ?? 2.0, 1.0, 30.0);
    const totalShots = Math.max(3, Math.floor(totalTransitTimeSec / shootIntervalSec));
    for (let s = 0; s < totalShots; s++) {
      const shotTime = s * shootIntervalSec;
      const shotProgress = clamp(shotTime / totalTransitTimeSec, 0, 1);
      const shotAltProgress = isDescending ? 1 - shotProgress : shotProgress;
      const shotAlt = isDescending
        ? eff.altTop - shotProgress * deltaAlt
        : eff.altBottom + shotProgress * deltaAlt;
      const shotRadius = eff.radiusBottom + shotAltProgress * (eff.radiusTop - eff.radiusBottom);
      const shotAngle =
        (((ingressAngleDeg + turnSign * shotProgress * revolutions * 360) % 360) + 360) % 360;
      const shotPos = destinationPoint(center, shotRadius, shotAngle);
      predictedShots.push({
        lat: shotPos.lat,
        lng: shotPos.lng,
        alt: shotAlt,
        photo_index: photoIndex++,
        timestamp_sec: shotTime,
      });
    }
  }

  const splitCount = Math.max(1, params.split_count ?? 1);
  const splitCutIndices =
    splitCount > 1 && revolutions >= 2
      ? calculateOrbitSplitCuts({
          totalWaypoints: waypoints.length,
          fullUnits: revolutions,
          pointsPerUnit: pointsPerRev,
          splitCount,
        })
      : [];

  return {
    waypoints,
    corners,
    long_swath_bearing: ingressAngleDeg,
    effective_rotation: ingressAngleDeg,
    predicted_shots: predictedShots,
    split_cut_indices: splitCutIndices,
    smooth_trajectory: generateSmoothOrbitTrajectoryPoints(center, params),
  };
}

export function generateOrbitMission(center: Pt, params: GridParams): GridResult {
  return (params.orbit_pattern ?? "helix") === "helix"
    ? generateOrbitHelixMission(center, params)
    : generateOrbitCylinderMission(center, params);
}

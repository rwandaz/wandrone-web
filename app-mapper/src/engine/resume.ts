import type { Waypoint } from "../types";
import { findPointAtDistance, haversineDistanceM, polylineLengthM } from "./geo";

export function calculateTotalFlightDistanceM(waypoints: Waypoint[]): number {
  return polylineLengthM(waypoints);
}

export function findWaypointIndexAtDistance(waypoints: Waypoint[], distanceM: number): number {
  if (waypoints.length === 0 || distanceM <= 0) return 0;
  let acc = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    acc += haversineDistanceM(waypoints[i], waypoints[i + 1]);
    if (acc >= distanceM) return i + 1;
  }
  return waypoints.length - 1;
}

/**
 * 1:1 TW-Mapper-Mobile `EngineService.createResumeMission`:
 * Slices waypoints from `max(0, breakpointIndex - stepbackCount)` to the end.
 */
export function createResumeMission(params: {
  originalWaypoints: Waypoint[];
  breakpointIndex: number;
  stepbackCount?: number;
}): Waypoint[] {
  const { originalWaypoints, breakpointIndex, stepbackCount = 0 } = params;
  if (
    originalWaypoints.length === 0 ||
    breakpointIndex < 0 ||
    breakpointIndex >= originalWaypoints.length
  ) {
    return originalWaypoints;
  }
  const effectiveIdx = Math.max(0, breakpointIndex - stepbackCount);
  return originalWaypoints.slice(effectiveIdx);
}

/**
 * 1:1 TW-Mapper-Mobile `EngineService.createResumeMissionByDistance`:
 * Synthesizes an exact resumption waypoint along the polyline at `effectiveDistM`
 * and appends downstream waypoints > 1.5m away.
 */
export function createResumeMissionByDistance(params: {
  originalWaypoints: Waypoint[];
  distanceMeters: number;
  missionAltitude: number;
  isTimeShoot?: boolean;
  frontlapPhotoDistM?: number;
}): Waypoint[] {
  const {
    originalWaypoints,
    distanceMeters,
    missionAltitude,
    isTimeShoot = false,
    frontlapPhotoDistM = 20,
  } = params;

  if (originalWaypoints.length === 0) return originalWaypoints;
  const totalDistM = calculateTotalFlightDistanceM(originalWaypoints);
  if (totalDistM <= 0) return originalWaypoints;

  const effectiveDistM = isTimeShoot
    ? Math.max(0, Math.min(totalDistM, distanceMeters))
    : Math.max(
        0,
        Math.min(totalDistM, distanceMeters - 2.0 * Math.max(1.0, frontlapPhotoDistM)),
      );

  const resumePt = findPointAtDistance(originalWaypoints, effectiveDistM);
  let segIdx = 0;
  let acc = 0;
  let interpolatedAlt = missionAltitude;

  for (let i = 0; i < originalWaypoints.length - 1; i++) {
    const p1 = originalWaypoints[i];
    const p2 = originalWaypoints[i + 1];
    const segLen = haversineDistanceM(p1, p2);
    if (acc + segLen >= effectiveDistM) {
      segIdx = i;
      if (segLen > 1e-4) {
        const frac = (effectiveDistM - acc) / segLen;
        const alt1 = p1.alt ?? missionAltitude;
        const alt2 = p2.alt ?? missionAltitude;
        interpolatedAlt = alt1 + (alt2 - alt1) * frac;
      } else {
        interpolatedAlt = p1.alt ?? missionAltitude;
      }
      break;
    }
    acc += segLen;
    if (i === originalWaypoints.length - 2) {
      segIdx = i;
      interpolatedAlt = originalWaypoints[originalWaypoints.length - 1].alt ?? missionAltitude;
    }
  }

  let synthHeading: number | undefined;
  if (segIdx < originalWaypoints.length && originalWaypoints[segIdx].headingDeg !== undefined) {
    synthHeading = originalWaypoints[segIdx].headingDeg;
  } else if (originalWaypoints[0]?.headingDeg !== undefined) {
    synthHeading = originalWaypoints[0].headingDeg;
  }

  const out: Waypoint[] = [
    {
      lat: resumePt.lat,
      lng: resumePt.lng,
      alt: interpolatedAlt,
      isPhoto: true,
      headingDeg: synthHeading,
    },
  ];

  for (let i = segIdx + 1; i < originalWaypoints.length; i++) {
    const wp = originalWaypoints[i];
    if (haversineDistanceM(resumePt, wp) > 1.5) {
      out.push(wp);
    }
  }
  return out;
}

import type { Pt, Waypoint } from "../types";

export const EARTH_RADIUS_M = 6_371_008.8;

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** Haversine great-circle distance in metres (matches turf.js & Rust `engine/mod.rs`). */
export function haversineDistanceM(a: Pt, b: Pt): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(Math.max(0, s)), Math.sqrt(Math.max(0, 1 - s)));
  return EARTH_RADIUS_M * c;
}

/** Alias kept for UI compatibility. */
export const haversineMeters = haversineDistanceM;

/** Signed initial bearing in degrees (-180..180 matching Rust `initial_bearing_deg`). */
export function initialBearingSignedDeg(a: Pt, b: Pt): number {
  const lon1 = toRad(a.lng);
  const lon2 = toRad(b.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const x = Math.sin(lon2 - lon1) * Math.cos(lat2);
  const y =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(lon2 - lon1);
  return toDeg(Math.atan2(x, y));
}

/** Normalized compass bearing in degrees [0, 360). */
export function initialBearingDeg(from: Pt, to: Pt): number {
  return ((initialBearingSignedDeg(from, to) % 360) + 360) % 360;
}

/** Destination point from origin, distance (metres) and bearing (degrees). */
export function destinationPoint(a: Pt, distanceM: number, bearingDeg: number): Pt {
  const lon1 = toRad(a.lng);
  const lat1 = toRad(a.lat);
  const bearingRad = toRad(bearingDeg);
  const angular = distanceM / EARTH_RADIUS_M;

  const sinLat2 =
    Math.sin(lat1) * Math.cos(angular) +
    Math.cos(lat1) * Math.sin(angular) * Math.cos(bearingRad);
  const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat2)));
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearingRad) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
    );

  return {
    lng: (((toDeg(lon2) + 540) % 360) - 180),
    lat: toDeg(lat2),
  };
}

/** Geodesic polyline length in metres. */
export function polylineLengthM(points: Pt[]): number {
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += haversineDistanceM(points[i], points[i + 1]);
  }
  return total;
}

/** Axis-aligned bounding box [minLng, minLat, maxLng, maxLat]. */
export function bbox(points: Pt[]): [number, number, number, number] {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const p of points) {
    if (p.lng < minLng) minLng = p.lng;
    if (p.lat < minLat) minLat = p.lat;
    if (p.lng > maxLng) maxLng = p.lng;
    if (p.lat > maxLat) maxLat = p.lat;
  }
  return [minLng, minLat, maxLng, maxLat];
}

/** Signed spherical-excess area of a closed ring in square metres. */
export function ringAreaSqM(ring: Pt[]): number {
  const n = ring.length;
  if (n <= 2) return 0;
  let area = 0;
  for (let i = 0; i < n; i++) {
    let lower: number;
    let middle: number;
    let upper: number;
    if (i === n - 2) {
      lower = n - 2;
      middle = n - 1;
      upper = 0;
    } else if (i === n - 1) {
      lower = n - 1;
      middle = 0;
      upper = 1;
    } else {
      lower = i;
      middle = i + 1;
      upper = i + 2;
    }
    const p1 = ring[lower];
    const p2 = ring[middle];
    const p3 = ring[upper];
    area += (toRad(p3.lng) - toRad(p1.lng)) * Math.sin(toRad(p2.lat));
  }
  return (area * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2;
}

/** Absolute area of an outer ring in square metres. */
export function polygonAreaSqM(outer: Pt[]): number {
  if (outer.length < 3) return 0;
  const first = outer[0];
  const last = outer[outer.length - 1];
  const ring =
    first.lat === last.lat && first.lng === last.lng ? outer : [...outer, first];
  return Math.abs(ringAreaSqM(ring));
}

export function signedPolygonArea(poly: Pt[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    sum += (p2.lng - p1.lng) * (2 + Math.sin(toRad(p1.lat)) + Math.sin(toRad(p2.lat)));
  }
  return -(sum * 6_378_137.0 * 6_378_137.0) / 2;
}

/** Ray-casting point-in-ring test. */
export function pointInRing(pt: Pt, ring: Pt[]): boolean {
  const n = ring.length;
  if (n < 3) return false;
  let inside = false;
  let j = n - 1;
  for (let i = 0; i < n; i++) {
    const xi = ring[i].lng;
    const yi = ring[i].lat;
    const xj = ring[j].lng;
    const yj = ring[j].lat;
    const intersect =
      yi > pt.lat !== yj > pt.lat &&
      pt.lng < ((xj - xi) * (pt.lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
    j = i;
  }
  return inside;
}

export const isPointInPolygon = pointInRing;

/** Intersection of two closed segments [a, b] and [c, d]. */
export function segmentSegmentIntersection(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const s1x = b.lng - a.lng;
  const s1y = b.lat - a.lat;
  const s2x = d.lng - c.lng;
  const s2y = d.lat - c.lat;

  const denom = -s2x * s1y + s1x * s2y;
  if (Math.abs(denom) < 1e-15) return null;

  const s = (-s1y * (a.lng - c.lng) + s1x * (a.lat - c.lat)) / denom;
  const t = (s2x * (a.lat - c.lat) - s2y * (a.lng - c.lng)) / denom;
  if (s >= 0 && s <= 1 && t >= 0 && t <= 1) {
    return { lng: a.lng + t * s1x, lat: a.lat + t * s1y };
  }
  return null;
}

/** Find all pair-wise intersections of segment a-b against a polyline boundary. */
export function lineSegmentIntersections(a: Pt, b: Pt, boundary: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < boundary.length - 1; i++) {
    const inter = segmentSegmentIntersection(a, b, boundary[i], boundary[i + 1]);
    if (inter) out.push(inter);
  }
  return out;
}

/** Rotate points by `angleDeg` CCW around pivot in (lng, lat) plane. */
export function rotatePoints(points: Pt[], angleDeg: number, pivot: Pt): Pt[] {
  const rad = toRad(angleDeg);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return points.map((p) => {
    const dx = p.lng - pivot.lng;
    const dy = p.lat - pivot.lat;
    return {
      lng: pivot.lng + dx * cos - dy * sin,
      lat: pivot.lat + dx * sin + dy * cos,
    };
  });
}

/** 2D convex hull (Andrew's Monotone Chain), CCW order. */
export function convexHull(points: Pt[]): Pt[] {
  if (points.length <= 3) return [...points];
  const sorted = points.toSorted((a, b) => a.lng - b.lng || a.lat - b.lat);
  const pts: Pt[] = [];
  for (const p of sorted) {
    const last = pts[pts.length - 1];
    if (!last || Math.abs(last.lng - p.lng) >= 1e-9 || Math.abs(last.lat - p.lat) >= 1e-9) {
      pts.push(p);
    }
  }
  if (pts.length <= 3) return pts;

  const cross = (o: Pt, a: Pt, b: Pt) =>
    (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng);

  const lower: Pt[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Pt[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

export function boundingBoxRect(points: Pt[]): Pt[] {
  if (points.length === 0) return [];
  const [minLng, minLat, maxLng, maxLat] = bbox(points);
  return [
    { lng: minLng, lat: minLat },
    { lng: maxLng, lat: minLat },
    { lng: maxLng, lat: maxLat },
    { lng: minLng, lat: maxLat },
  ];
}

export function ringCentroid(ring: Pt[]): Pt | null {
  if (ring.length < 3) return null;
  let signedArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % ring.length];
    const a = p0.lng * p1.lat - p1.lng * p0.lat;
    signedArea += a;
    cx += (p0.lng + p1.lng) * a;
    cy += (p0.lat + p1.lat) * a;
  }
  signedArea *= 0.5;
  if (Math.abs(signedArea) < 1e-14) {
    const avgLng = ring.reduce((s, p) => s + p.lng, 0) / ring.length;
    const avgLat = ring.reduce((s, p) => s + p.lat, 0) / ring.length;
    return { lng: avgLng, lat: avgLat };
  }
  return { lng: cx / (6 * signedArea), lat: cy / (6 * signedArea) };
}

export function closedRing(ring: Pt[]): Pt[] {
  if (ring.length === 0) return [];
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first.lat === last.lat && first.lng === last.lng) return [...ring];
  return [...ring, { ...first }];
}

function findStrictSegmentIntersection(p1: Pt, p2: Pt, p3: Pt, p4: Pt): Pt | null {
  const d1x = p2.lng - p1.lng;
  const d1y = p2.lat - p1.lat;
  const d2x = p4.lng - p3.lng;
  const d2y = p4.lat - p3.lat;
  const cross = d1x * d2y - d1y * d2x;
  if (Math.abs(cross) < 1e-12) return null;

  const dx = p3.lng - p1.lng;
  const dy = p3.lat - p1.lat;
  const t = (dx * d2y - dy * d2x) / cross;
  const u = (dx * d1y - dy * d1x) / cross;

  if (t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6) {
    return { lat: p1.lat + t * d1y, lng: p1.lng + t * d1x };
  }
  return null;
}

export function untanglePolygon(pts: Pt[]): Pt[] {
  if (pts.length < 4) return pts;
  let poly = [...pts];
  for (let iter = 0; iter < 40; iter++) {
    let found = false;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % n];
      const minX1 = Math.min(p1.lng, p2.lng);
      const maxX1 = Math.max(p1.lng, p2.lng);
      const minY1 = Math.min(p1.lat, p2.lat);
      const maxY1 = Math.max(p1.lat, p2.lat);

      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const p3 = poly[j];
        const p4 = poly[(j + 1) % n];
        const minX2 = Math.min(p3.lng, p4.lng);
        const maxX2 = Math.max(p3.lng, p4.lng);
        if (maxX1 < minX2 || minX1 > maxX2) continue;
        const minY2 = Math.min(p3.lat, p4.lat);
        const maxY2 = Math.max(p3.lat, p4.lat);
        if (maxY1 < minY2 || minY1 > maxY2) continue;

        const inter = findStrictSegmentIntersection(p1, p2, p3, p4);
        if (inter) {
          const loop1 = [...poly.slice(0, i + 1), inter, ...poly.slice(j + 1)];
          const loop2 = [inter, ...poly.slice(i + 1, j + 1)];
          const a1 = Math.abs(signedPolygonArea(loop1));
          const a2 = Math.abs(signedPolygonArea(loop2));
          poly = a1 >= a2 ? loop1 : loop2;
          found = true;
          break;
        }
      }
      if (found) break;
    }
    if (!found) break;
  }
  return poly;
}

/** Outward geodesic polygon buffer (safe against self-intersections). */
export function calculatePolygonBuffer(polygon: Pt[], bufferM: number): Pt[] {
  if (polygon.length < 3) return [...polygon];
  if (bufferM <= 0) return [...polygon];

  const openPts =
    polygon.length > 3 &&
    polygon[0].lat === polygon[polygon.length - 1].lat &&
    polygon[0].lng === polygon[polygon.length - 1].lng
      ? polygon.slice(0, -1)
      : [...polygon];

  if (openPts.length < 3) return [...polygon];
  if (signedPolygonArea(openPts) > 0) {
    openPts.reverse();
  }

  const n = openPts.length;
  const bufferPts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const pCurr = openPts[i];
    const pNext = openPts[(i + 1) % n];
    const pAfter = openPts[(i + 2) % n];

    const brng1 = initialBearingDeg(pCurr, pNext);
    const norm1 = (brng1 - 90 + 360) % 360;
    const brng2 = initialBearingDeg(pNext, pAfter);
    const norm2 = (brng2 - 90 + 360) % 360;

    bufferPts.push(destinationPoint(pCurr, bufferM, norm1));
    bufferPts.push(destinationPoint(pNext, bufferM, norm1));

    const diff = (norm2 - norm1 + 360) % 360;
    if (diff > 1 && diff <= 180) {
      const stepCount = Math.max(4, Math.ceil(diff / 6));
      const stepDeg = diff / stepCount;
      for (let s = 1; s < stepCount; s++) {
        bufferPts.push(destinationPoint(pNext, bufferM, (norm1 + s * stepDeg) % 360));
      }
    }
  }

  const result = untanglePolygon(bufferPts);
  return result.length >= 3 ? result : [...polygon];
}

export function calculateCorridorBuffer(
  centerline: Pt[],
  corridorWidthM: number,
  bufferM: number,
): Pt[] {
  if (centerline.length < 2 || corridorWidthM <= 0) return [];
  const totalOffset = corridorWidthM * 0.5 + Math.max(0, bufferM);
  if (totalOffset <= 0) return [];

  const n = centerline.length;
  const bufferPts: Pt[] = [];
  const brng0 = initialBearingDeg(centerline[0], centerline[1]);
  const rightNorm0 = (brng0 + 90) % 360;
  const arcStepDeg = 6;
  const startSteps = Math.round(180 / arcStepDeg);

  for (let s = 0; s <= startSteps; s++) {
    bufferPts.push(destinationPoint(centerline[0], totalOffset, (rightNorm0 + s * (180 / startSteps)) % 360));
  }

  for (let i = 0; i < n - 1; i++) {
    const pCurr = centerline[i];
    const pNext = centerline[i + 1];
    const segBrng = initialBearingDeg(pCurr, pNext);
    const leftNorm = (segBrng - 90 + 360) % 360;
    bufferPts.push(destinationPoint(pCurr, totalOffset, leftNorm));
    bufferPts.push(destinationPoint(pNext, totalOffset, leftNorm));

    if (i < n - 2) {
      const pAfter = centerline[i + 2];
      const nextSegBrng = initialBearingDeg(pNext, pAfter);
      const nextLeftNorm = (nextSegBrng - 90 + 360) % 360;
      const diff = (nextLeftNorm - leftNorm + 360) % 360;
      if (diff > 1 && diff <= 180) {
        const steps = Math.max(3, Math.ceil(diff / arcStepDeg));
        const step = diff / steps;
        for (let s = 1; s < steps; s++) {
          bufferPts.push(destinationPoint(pNext, totalOffset, (leftNorm + s * step) % 360));
        }
      }
    }
  }

  const lastBrng = initialBearingDeg(centerline[n - 2], centerline[n - 1]);
  const lastLeftNorm = (lastBrng - 90 + 360) % 360;
  const endSteps = Math.round(180 / arcStepDeg);
  for (let s = 0; s <= endSteps; s++) {
    bufferPts.push(destinationPoint(centerline[n - 1], totalOffset, (lastLeftNorm + s * (180 / endSteps)) % 360));
  }

  for (let i = n - 2; i >= 0; i--) {
    const pNext = centerline[i + 1];
    const pCurr = centerline[i];
    const segBrng = initialBearingDeg(pCurr, pNext);
    const rightNorm = (segBrng + 90) % 360;
    bufferPts.push(destinationPoint(pNext, totalOffset, rightNorm));
    bufferPts.push(destinationPoint(pCurr, totalOffset, rightNorm));

    if (i > 0) {
      const pBefore = centerline[i - 1];
      const prevSegBrng = initialBearingDeg(pBefore, pCurr);
      const prevRightNorm = (prevSegBrng + 90) % 360;
      const diff = (prevRightNorm - rightNorm + 360) % 360;
      if (diff > 1 && diff <= 180) {
        const steps = Math.max(3, Math.ceil(diff / arcStepDeg));
        const step = diff / steps;
        for (let s = 1; s < steps; s++) {
          bufferPts.push(destinationPoint(pCurr, totalOffset, (rightNorm + s * step) % 360));
        }
      }
    }
  }

  return untanglePolygon(bufferPts);
}

export function calculateBufferApex(buffer: Pt[]): { pt: Pt; angleDeg: number } {
  if (buffer.length === 0) return { pt: { lat: 0, lng: 0 }, angleDeg: 0 };
  let bestIdx = 0;
  for (let i = 1; i < buffer.length; i++) {
    if (buffer[i].lat > buffer[bestIdx].lat) bestIdx = i;
  }
  const pt = buffer[bestIdx];
  const n = buffer.length;
  const step = n >= 16 ? 2 : 1;
  const pPrev = buffer[(bestIdx - step + n) % n];
  const pNext = buffer[(bestIdx + step) % n];
  const dLat = pNext.lat - pPrev.lat;
  const cosLat = Math.cos(toRad(pt.lat));
  const dLng = (pNext.lng - pPrev.lng) * cosLat;
  let angle = Math.atan2(-dLat, dLng);
  while (angle > Math.PI / 2) angle -= Math.PI;
  while (angle < -Math.PI / 2) angle += Math.PI;
  return { pt, angleDeg: toDeg(angle) };
}

export function closestPointOnSegment(p: Pt, a: Pt, b: Pt): Pt {
  const dx = b.lng - a.lng;
  const dy = b.lat - a.lat;
  if (dx === 0 && dy === 0) return a;
  const t = Math.max(
    0,
    Math.min(1, ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / (dx * dx + dy * dy)),
  );
  return { lng: a.lng + t * dx, lat: a.lat + t * dy };
}

export function distanceToBoundaryAndClosestPoint(
  p: Pt,
  pts: Pt[],
  isClosed = true,
): { distanceM: number; closestPt: Pt } {
  if (pts.length === 0) return { distanceM: 0, closestPt: p };
  if (isClosed && pts.length >= 3 && pointInRing(p, pts)) {
    return { distanceM: 0, closestPt: p };
  }
  const n = pts.length;
  const edgeCount = isClosed && n >= 3 ? n : n - 1;
  let minDist = Infinity;
  let closestBoundaryPt = pts[0];

  if (edgeCount <= 0) {
    minDist = haversineDistanceM(p, pts[0]);
  } else {
    for (let i = 0; i < edgeCount; i++) {
      const cand = closestPointOnSegment(p, pts[i], pts[(i + 1) % n]);
      const d = haversineDistanceM(p, cand);
      if (d < minDist) {
        minDist = d;
        closestBoundaryPt = cand;
      }
    }
  }
  return { distanceM: minDist, closestPt: closestBoundaryPt };
}

export function clampTakeoffTo2km(
  pt: Pt,
  boundaryPts: Pt[],
  isClosed = true,
): { clampedPt: Pt; wasClamped: boolean; distanceM: number } {
  if (boundaryPts.length === 0) {
    return { clampedPt: pt, wasClamped: false, distanceM: 0 };
  }
  const { distanceM, closestPt } = distanceToBoundaryAndClosestPoint(pt, boundaryPts, isClosed);
  if (distanceM <= 2000) {
    return { clampedPt: pt, wasClamped: false, distanceM };
  }
  const brng = initialBearingDeg(closestPt, pt);
  const clampedPt = destinationPoint(closestPt, 2000, brng);
  return { clampedPt, wasClamped: true, distanceM: 2000 };
}

export function autoOptimizeFlightEntry(
  takeoff: Pt,
  waypoints: Waypoint[],
  currentStartPoint: string,
  isCorridor: boolean,
  centerline: Pt[],
): { startPoint: string; shouldReverse: boolean } {
  if (waypoints.length < 2) {
    return { startPoint: currentStartPoint, shouldReverse: false };
  }
  if (isCorridor && centerline.length >= 2) {
    const d0 = haversineDistanceM(takeoff, centerline[0]);
    const dEnd = haversineDistanceM(takeoff, centerline[centerline.length - 1]);
    const bestStart = d0 <= dEnd ? "A" : "B";
    return { startPoint: bestStart, shouldReverse: bestStart !== currentStartPoint };
  }
  const isStartB = currentStartPoint === "B";
  const ptA = isStartB ? waypoints[waypoints.length - 1] : waypoints[0];
  const ptB = isStartB ? waypoints[0] : waypoints[waypoints.length - 1];
  const dA = haversineDistanceM(takeoff, ptA);
  const dB = haversineDistanceM(takeoff, ptB);
  const bestStart = dA <= dB ? "A" : "B";
  return { startPoint: bestStart, shouldReverse: bestStart !== currentStartPoint };
}

/**
 * 1:1 TW-Mapper-Mobile `EngineService.calculatePolygonAreaHa`:
 * Projected equirectangular shoelace area in hectares.
 */
export function calculatePolygonAreaHa(points: Pt[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const x1 = toRad(p1.lng) * EARTH_RADIUS_M * Math.cos(toRad(p1.lat));
    const y1 = toRad(p1.lat) * EARTH_RADIUS_M;
    const x2 = toRad(p2.lng) * EARTH_RADIUS_M * Math.cos(toRad(p2.lat));
    const y2 = toRad(p2.lat) * EARTH_RADIUS_M;
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2.0 / 10_000.0;
}

/** 1:1 TW-Mapper-Mobile `EngineService.calculateCorridorAreaHa`. */
export function calculateCorridorAreaHa(
  centerline: Pt[],
  corridorWidth: number,
  options?: { isAsymmetric?: boolean; leftWidth?: number; rightWidth?: number },
): number {
  if (centerline.length < 2) return 0;
  const totalW = options?.isAsymmetric
    ? (options.leftWidth ?? corridorWidth * 0.5) + (options.rightWidth ?? corridorWidth * 0.5)
    : corridorWidth;
  if (totalW <= 0) return 0;
  return (polylineLengthM(centerline) * totalW) / 10_000.0;
}

/** 1:1 TW-Mapper-Mobile `EngineService.calculateCorridorPolygon` (mitered symmetric/asymmetric). */
export function calculateCorridorPolygon(
  centerline: Pt[],
  corridorWidth: number,
  options?: { isAsymmetric?: boolean; leftWidth?: number; rightWidth?: number },
): Pt[] {
  if (centerline.length < 2) return [];
  const halfLeft = options?.isAsymmetric
    ? (options.leftWidth ?? corridorWidth * 0.5)
    : corridorWidth * 0.5;
  const halfRight = options?.isAsymmetric
    ? (options.rightWidth ?? corridorWidth * 0.5)
    : corridorWidth * 0.5;
  if (halfLeft <= 0 && halfRight <= 0) return [];

  const leftPts: Pt[] = [];
  const rightPts: Pt[] = [];
  const n = centerline.length;

  for (let i = 0; i < n; i++) {
    if (i === 0) {
      const brng = initialBearingDeg(centerline[0], centerline[1]);
      const leftBrng = (brng - 90 + 360) % 360;
      const rightBrng = (brng + 90) % 360;
      leftPts.push(destinationPoint(centerline[0], halfLeft, leftBrng));
      rightPts.push(destinationPoint(centerline[0], halfRight, rightBrng));
    } else if (i === n - 1) {
      const brng = initialBearingDeg(centerline[n - 2], centerline[n - 1]);
      const leftBrng = (brng - 90 + 360) % 360;
      const rightBrng = (brng + 90) % 360;
      leftPts.push(destinationPoint(centerline[n - 1], halfLeft, leftBrng));
      rightPts.push(destinationPoint(centerline[n - 1], halfRight, rightBrng));
    } else {
      const brngIn = initialBearingDeg(centerline[i - 1], centerline[i]);
      const brngOut = initialBearingDeg(centerline[i], centerline[i + 1]);
      const diffAngle = ((brngOut - brngIn + 540) % 360) - 180;
      const bisectorBrng = (brngIn + diffAngle * 0.5 + 360) % 360;
      const cosHalf = Math.cos(toRad(diffAngle * 0.5));
      const miterFactor =
        Math.abs(cosHalf) > 0.1 ? Math.max(-3.0, Math.min(3.0, 1.0 / cosHalf)) : 1.0;
      const leftBrng = (bisectorBrng - 90 + 360) % 360;
      const rightBrng = (bisectorBrng + 90) % 360;
      leftPts.push(destinationPoint(centerline[i], halfLeft * miterFactor, leftBrng));
      rightPts.push(destinationPoint(centerline[i], halfRight * miterFactor, rightBrng));
    }
  }

  return [...leftPts, ...rightPts.toReversed()];
}

/** 1:1 TW-Mapper-Mobile `EngineService.findLongestEdgeBearing`. */
export function findLongestEdgeBearing(polygon: Pt[]): number {
  if (polygon.length < 2) return 0;
  let maxDist = 0;
  let bestBearing = 0;
  for (let i = 0; i < polygon.length; i++) {
    const p1 = polygon[i];
    const p2 = polygon[(i + 1) % polygon.length];
    const d = haversineDistanceM(p1, p2);
    if (d > maxDist) {
      maxDist = d;
      bestBearing = initialBearingDeg(p1, p2);
    }
  }
  return bestBearing;
}

/** 1:1 TW-Mapper-Mobile `EngineService.calculateEffectiveRotation`. */
export function calculateEffectiveRotation(polygon: Pt[], pathSide: number): number {
  if (polygon.length < 2) return 0;
  const longest = ((findLongestEdgeBearing(polygon) % 180) + 180) % 180;
  const offsets: Record<number, number> = { 1: 0, 2: 90, 3: 180, 4: 270 };
  return (longest + (offsets[pathSide] ?? 0)) % 360;
}

/** 36-vertex circle buffer ring around Orbit center at radiusM. */
export function calculateOrbitCircleBuffer(center: Pt, radiusM: number, steps = 36): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < steps; i++) {
    pts.push(destinationPoint(center, radiusM, (i * 360) / steps));
  }
  return pts;
}

/** Interpolate exact LatLng at polyline station `distanceM` in metres. */
export function findPointAtDistance(points: Pt[], distanceM: number): Pt {
  if (points.length === 0) return { lat: 0, lng: 0 };
  if (points.length === 1 || distanceM <= 0) return points[0];
  let acc = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const segLen = haversineDistanceM(points[i], points[i + 1]);
    if (acc + segLen >= distanceM) {
      if (segLen < 1e-4) return points[i];
      const frac = (distanceM - acc) / segLen;
      return {
        lat: points[i].lat + (points[i + 1].lat - points[i].lat) * frac,
        lng: points[i].lng + (points[i + 1].lng - points[i].lng) * frac,
      };
    }
    acc += segLen;
  }
  return points[points.length - 1];
}

import { resolveDroneSpec, type DroneSensorSpec } from "../engine/drones";
import { destinationPoint, haversineDistanceM, initialBearingDeg } from "../engine/geo";
import { generateGrid } from "../engine/grid";
import type {
  AuditShotPoint,
  AuditShotStatus,
  GridParams,
  PredictedShootPoint,
  Pt,
  SdCardAuditReport,
  SdCardExifPhoto,
  Waypoint,
} from "../types";
import { parseDronePhotoHeader } from "./photoPoi";

function angleDiffDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function computeFootprintDimensionsM(params: {
  altitudeM: number;
  spec: DroneSensorSpec;
  focalLength35mm?: number;
  imageWidthPx?: number;
  imageHeightPx?: number;
}): [number, number] {
  const h = Math.max(5, params.altitudeM);
  const wPx = params.imageWidthPx ?? params.spec.imageWidthPx;
  const hPx = params.imageHeightPx ?? params.spec.imageHeightPx;
  const aspect = hPx > 0 ? hPx / Math.max(1, wPx) : params.spec.sensorHeightMm / params.spec.sensorWidthMm;

  if (params.focalLength35mm && params.focalLength35mm > 5) {
    const fpW = h * (36 / params.focalLength35mm);
    return [fpW, fpW * aspect];
  }
  const fpW = h * (params.spec.sensorWidthMm / Math.max(0.1, params.spec.focalLengthMm));
  const fpH = h * (params.spec.sensorHeightMm / Math.max(0.1, params.spec.focalLengthMm));
  return [fpW, fpH];
}

export function calculateFootprintCorners(params: {
  center: Pt;
  altitudeM: number;
  headingDeg: number;
  spec: DroneSensorSpec;
  focalLength35mm?: number;
  imageWidthPx?: number;
  imageHeightPx?: number;
}): Pt[] {
  const [fpW, fpH] = computeFootprintDimensionsM(params);
  const halfW = fpW * 0.5;
  const halfH = fpH * 0.5;
  const diag = Math.hypot(halfW, halfH);
  const baseAngle = (Math.atan2(halfW, halfH) * 180) / Math.PI;
  const hdg = params.headingDeg;
  const bearings = [
    (hdg - baseAngle + 360) % 360,
    (hdg + baseAngle + 360) % 360,
    (hdg + 180 - baseAngle + 360) % 360,
    (hdg + 180 + baseAngle + 360) % 360,
  ];
  return bearings.map((b) => destinationPoint(params.center, diag, b));
}

export async function parseSdCardPhotoFiles(
  files: File[],
  fallbackParams: GridParams,
): Promise<{ photos: SdCardExifPhoto[]; totalScanned: number }> {
  const spec = resolveDroneSpec(fallbackParams.drone, fallbackParams.camera_mode);
  const results: SdCardExifPhoto[] = [];
  const imageFiles = files.filter((f) => /\.(jpe?g|dng)$/i.test(f.name));

  for (let i = 0; i < imageFiles.length; i++) {
    const file = imageFiles[i];
    const sliceLen = Math.min(file.size, 256 * 1024);
    const buffer = await file.slice(0, sliceLen).arrayBuffer();
    const h = parseDronePhotoHeader(new Uint8Array(buffer));
    if (h.lat === null || h.lng === null) continue;

    const relAlt = h.relativeAltitude ?? fallbackParams.alt ?? 80;
    const pitch = h.gimbalPitch ?? fallbackParams.gimbal_pitch ?? -90;
    const yaw = h.gimbalYaw ?? 0;
    const exposure = h.exposureTimeSec ?? 1 / 500;
    const speed = fallbackParams.speed ?? 10;
    const gsdM = (relAlt * spec.sensorWidthMm) / Math.max(0.1, spec.focalLengthMm * spec.imageWidthPx);
    const motionBlurRatio = gsdM > 0 ? (speed * exposure) / gsdM : 0;

    const [fpW, fpH] = computeFootprintDimensionsM({
      altitudeM: relAlt,
      spec,
      focalLength35mm: h.focalLength35mm,
      imageWidthPx: h.imageWidthPx,
      imageHeightPx: h.imageHeightPx,
    });

    results.push({
      id: `${file.name}_${file.lastModified}_${i}`,
      fileName: file.name,
      fileSizeBytes: file.size,
      lat: h.lat,
      lng: h.lng,
      rawRelativeAltitudeM: h.relativeAltitude,
      rawAbsoluteAltitudeM: h.absoluteAltitude,
      relativeAltitudeM: relAlt,
      gimbalPitchDeg: pitch,
      rawYawDeg: h.gimbalYaw,
      gimbalYawDeg: yaw,
      exposureTimeSec: exposure,
      focalLength35mm: h.focalLength35mm,
      captureTimeMs: h.captureTime ? Date.parse(h.captureTime.replace(/^(\d{4}):(\d{2}):(\d{2})/, "$1-$2-$3")) : file.lastModified,
      imageWidthPx: h.imageWidthPx ?? spec.imageWidthPx,
      imageHeightPx: h.imageHeightPx ?? spec.imageHeightPx,
      footprintCorners: [],
      footprintWidthM: fpW,
      footprintHeightM: fpH,
      motionBlurRatio,
    });
  }

  return { photos: results, totalScanned: imageFiles.length };
}

/** 1:1 TW-Mapper-Mobile `SdCardAuditService.auditExtractedPhotos`. */
export function auditExtractedPhotos(opts: {
  rawPhotos: SdCardExifPhoto[];
  totalFilesScanned: number;
  sourceLabel: string;
  scanDurationMs: number;
  params: GridParams;
}): SdCardAuditReport {
  const { rawPhotos, totalFilesScanned, sourceLabel, scanDurationMs, params } = opts;
  if (rawPhotos.length === 0) {
    return {
      sourceLabel,
      totalFilesScanned,
      matchedMissionPhotos: 0,
      ignoredOutsidePhotos: totalFilesScanned,
      scanDurationMs,
      shotPoints: [],
      healthyCount: 0,
      blurOrThinCount: 0,
      missedGapCount: 0,
      coverageScorePct: 100,
      repairPolygon: [],
      patchWaypoints: [],
      patchPredictedShots: [],
      patchClusterCount: 0,
      patchDistanceM: 0,
      patchDurationSec: 0,
      patchPhotoCount: 0,
    };
  }

  const spec = resolveDroneSpec(params.drone, params.camera_mode);
  const sorted = [...rawPhotos].sort(
    (a, b) => (a.captureTimeMs ?? 0) - (b.captureTimeMs ?? 0) || a.fileName.localeCompare(b.fileName),
  );

  let minAbsAlt: number | null = null;
  for (const p of sorted) {
    if (p.rawAbsoluteAltitudeM !== undefined) {
      minAbsAlt =
        minAbsAlt === null
          ? p.rawAbsoluteAltitudeM
          : Math.min(minAbsAlt, p.rawAbsoluteAltitudeM);
    }
  }

  const resolvedPhotos: SdCardExifPhoto[] = sorted.map((p, i) => {
    let resolvedAlt = p.relativeAltitudeM;
    if (p.rawRelativeAltitudeM !== undefined && p.rawRelativeAltitudeM > 5) {
      resolvedAlt = p.rawRelativeAltitudeM;
    } else if (p.rawAbsoluteAltitudeM !== undefined && minAbsAlt !== null) {
      const delta = p.rawAbsoluteAltitudeM - minAbsAlt;
      resolvedAlt = delta >= 15 ? delta : params.alt;
    }

    let resolvedYaw = p.gimbalYawDeg;
    if (p.rawYawDeg === undefined) {
      if (i + 1 < sorted.length && haversineDistanceM(p, sorted[i + 1]) > 1.5) {
        resolvedYaw = initialBearingDeg(p, sorted[i + 1]);
      } else if (i > 0 && haversineDistanceM(sorted[i - 1], p) > 1.5) {
        resolvedYaw = initialBearingDeg(sorted[i - 1], p);
      }
    }

    const [fpW, fpH] = computeFootprintDimensionsM({
      altitudeM: resolvedAlt,
      spec,
      focalLength35mm: p.focalLength35mm,
      imageWidthPx: p.imageWidthPx,
      imageHeightPx: p.imageHeightPx,
    });
    const corners = calculateFootprintCorners({
      center: p,
      altitudeM: resolvedAlt,
      headingDeg: resolvedYaw,
      spec,
      focalLength35mm: p.focalLength35mm,
      imageWidthPx: p.imageWidthPx,
      imageHeightPx: p.imageHeightPx,
    });

    return {
      ...p,
      relativeAltitudeM: resolvedAlt,
      gimbalYawDeg: resolvedYaw,
      footprintCorners: corners,
      footprintWidthM: fpW,
      footprintHeightM: fpH,
    };
  });

  const stepDists: number[] = [];
  for (let i = 0; i < resolvedPhotos.length - 1; i++) {
    const d = haversineDistanceM(resolvedPhotos[i], resolvedPhotos[i + 1]);
    if (d > 1 && d < 500) stepDists.push(d);
  }
  stepDists.sort((a, b) => a - b);
  const medianStepM = stepDists.length > 0 ? stepDists[Math.floor(stepDists.length / 2)] : 25;

  const shotPoints: AuditShotPoint[] = [];
  let currentLane = 0;
  let prevSegBearing: number | null = null;

  for (let i = 0; i < resolvedPhotos.length; i++) {
    const photo = resolvedPhotos[i];
    let nearestDist = Infinity;
    for (let j = 0; j < resolvedPhotos.length; j++) {
      if (i === j) continue;
      const d = haversineDistanceM(photo, resolvedPhotos[j]);
      if (d < nearestDist) nearestDist = d;
    }

    const refFootprintM = Math.max(10, Math.min(photo.footprintHeightM, photo.footprintWidthM));
    const realOverlapPct = Number.isFinite(nearestDist)
      ? Math.max(0, Math.min(95, (1 - nearestDist / refFootprintM) * 100))
      : 75;

    if (i > 0) {
      const segDist = haversineDistanceM(resolvedPhotos[i - 1], photo);
      if (segDist > 1.5) {
        const segBrng = initialBearingDeg(resolvedPhotos[i - 1], photo);
        if (prevSegBearing !== null && angleDiffDeg(prevSegBearing, segBrng) > 45) {
          currentLane++;
        }
        prevSegBearing = segBrng;
      }

      if (resolvedPhotos.length >= 3) {
        const prevPhoto = resolvedPhotos[i - 1];
        const segBrng = initialBearingDeg(prevPhoto, photo);
        const sameLane =
          prevSegBearing === null || angleDiffDeg(prevSegBearing, segBrng) <= 35;
        const alongOverlap = (1 - segDist / Math.max(10, photo.footprintHeightM)) * 100;
        if (
          sameLane &&
          segDist > medianStepM * 1.85 &&
          alongOverlap < 30 &&
          segDist < medianStepM * 4.5
        ) {
          const midPt: Pt = {
            lat: (prevPhoto.lat + photo.lat) * 0.5,
            lng: (prevPhoto.lng + photo.lng) * 0.5,
          };
          const gapAlt = (prevPhoto.relativeAltitudeM + photo.relativeAltitudeM) * 0.5;
          const gapCorners = calculateFootprintCorners({
            center: midPt,
            altitudeM: gapAlt,
            headingDeg: segBrng,
            spec,
            focalLength35mm: photo.focalLength35mm,
            imageWidthPx: photo.imageWidthPx,
            imageHeightPx: photo.imageHeightPx,
          });
          shotPoints.push({
            index: shotPoints.length + 1,
            laneIndex: currentLane,
            plannedLatLng: midPt,
            actualOrPlannedLatLng: midPt,
            altitudeM: gapAlt,
            headingDeg: segBrng,
            status: "missedGap",
            footprintCorners: gapCorners,
            distanceDriftM: 0,
            estimatedOverlapPct: Math.max(0, alongOverlap),
            statusReasonId: "Celah Foto Bolong Terdeteksi",
            statusReasonEn: "Detected Missed Photo Gap",
          });
        }
      }
    }

    let status: AuditShotStatus = "healthy";
    let reasonId = "Overlap Aman";
    let reasonEn = "Healthy Overlap";
    if (realOverlapPct < 55 || photo.motionBlurRatio > 1.6) {
      status = "blurOrThin";
      reasonId = realOverlapPct < 55 ? "Overlap Tipis (<55%)" : "Shutter Rawan Blur";
      reasonEn = realOverlapPct < 55 ? "Thin Overlap (<55%)" : "Motion Blur Warning";
    }

    shotPoints.push({
      index: shotPoints.length + 1,
      laneIndex: currentLane,
      plannedLatLng: { lat: photo.lat, lng: photo.lng },
      actualOrPlannedLatLng: { lat: photo.lat, lng: photo.lng },
      altitudeM: photo.relativeAltitudeM,
      headingDeg: photo.gimbalYawDeg,
      status,
      matchedPhoto: photo,
      footprintCorners: photo.footprintCorners,
      distanceDriftM: 0,
      estimatedOverlapPct: realOverlapPct,
      statusReasonId: reasonId,
      statusReasonEn: reasonEn,
    });
  }

  return rebuildAuditPatch(shotPoints, {
    sourceLabel,
    totalFilesScanned,
    matchedMissionPhotos: resolvedPhotos.length,
    ignoredOutsidePhotos: Math.max(0, totalFilesScanned - resolvedPhotos.length),
    scanDurationMs,
    params,
  });
}

export function rebuildAuditPatch(
  shotPoints: AuditShotPoint[],
  meta: {
    sourceLabel: string;
    totalFilesScanned: number;
    matchedMissionPhotos: number;
    ignoredOutsidePhotos: number;
    scanDurationMs: number;
    params: GridParams;
  },
  includeBlur = false,
): SdCardAuditReport {
  const gaps = shotPoints.filter(
    (s) => s.status === "missedGap" || (includeBlur && s.status === "blurOrThin"),
  );
  const healthyCount = shotPoints.filter((s) => s.status === "healthy").length;
  const blurOrThinCount = shotPoints.filter((s) => s.status === "blurOrThin").length;
  const missedGapCount = shotPoints.filter((s) => s.status === "missedGap").length;
  const penalty = missedGapCount + blurOrThinCount * 0.35;
  const coverageScorePct =
    shotPoints.length > 0
      ? Math.max(0, Math.min(100, ((shotPoints.length - penalty) / shotPoints.length) * 100))
      : 100;

  let repairPolygon: Pt[] = [];
  let patchWaypoints: Waypoint[] = [];
  let patchPredictedShots: PredictedShootPoint[] = [];
  let patchDistM = 0;

  if (gaps.length > 0) {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const g of gaps) {
      for (const c of g.footprintCorners.length >= 3 ? g.footprintCorners : [g.actualOrPlannedLatLng]) {
        if (c.lat < minLat) minLat = c.lat;
        if (c.lat > maxLat) maxLat = c.lat;
        if (c.lng < minLng) minLng = c.lng;
        if (c.lng > maxLng) maxLng = c.lng;
      }
    }
    repairPolygon = [
      { lat: minLat, lng: minLng },
      { lat: minLat, lng: maxLng },
      { lat: maxLat, lng: maxLng },
      { lat: maxLat, lng: minLng },
    ];
    const repairParams: GridParams = {
      ...meta.params,
      side: Math.max(meta.params.side, 75),
      front: Math.max(meta.params.front, 80),
      trigger_mode: "frontlap",
    };
    const res = generateGrid(repairPolygon, repairParams);
    patchWaypoints = res.waypoints;
    patchPredictedShots = res.predicted_shots ?? [];
    for (let i = 0; i < patchWaypoints.length - 1; i++) {
      patchDistM += haversineDistanceM(patchWaypoints[i], patchWaypoints[i + 1]);
    }
  }

  const speed = Math.max(2, meta.params.speed ?? 10);
  const patchDurationSec = patchDistM / (speed * 0.85);

  return {
    sourceLabel: meta.sourceLabel,
    totalFilesScanned: meta.totalFilesScanned,
    matchedMissionPhotos: meta.matchedMissionPhotos,
    ignoredOutsidePhotos: meta.ignoredOutsidePhotos,
    scanDurationMs: meta.scanDurationMs,
    shotPoints,
    healthyCount,
    blurOrThinCount,
    missedGapCount,
    coverageScorePct,
    repairPolygon,
    patchWaypoints,
    patchPredictedShots,
    patchClusterCount: gaps.length > 0 ? 1 : 0,
    patchDistanceM: patchDistM,
    patchDurationSec,
    patchPhotoCount: Math.max(
      patchWaypoints.filter((w) => w.isPhoto).length,
      patchPredictedShots.length,
    ),
  };
}

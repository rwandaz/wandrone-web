export interface DroneOption {
  value: string;
  label: string;
}

export interface CameraResolutionMode {
  key: string;
  label: string;
  imageWidthPx: number;
  imageHeightPx: number;
  minShutterSec: number;
  avgPhotoSizeMb: number;
}

export interface DroneSensorSpec {
  sensorWidthMm: number;
  sensorHeightMm: number;
  focalLengthMm: number;
  imageWidthPx: number;
  imageHeightPx: number;
  minShutterSec: number;
  avgPhotoSizeMb: number;
  widthMultiplier: number;
  droneEnumValue: number;
  payloadEnumValue: number;
  maxFlightSpeedMs: number;
  resolutionModes?: CameraResolutionMode[];
}

export const DRONES: DroneOption[] = [
  { value: "mavic4pro", label: "DJI Mavic 4 Pro (Hasselblad Wide)" },
  { value: "mavic3pro", label: "DJI Mavic 3 Pro (Hasselblad Wide)" },
  { value: "mavic3series", label: "DJI Mavic 3 / Classic / Cine" },
  { value: "litox1", label: "DJI Lito X1" },
  { value: "mini4pro", label: "DJI Mini 4 Pro" },
  { value: "mini5pro", label: "DJI Mini 5 Pro" },
  { value: "air3s", label: "DJI Air 3S (Wide)" },
  { value: "air3", label: "DJI Air 3 (Wide)" },
];

export const DRONE_SENSOR_SPECS: Record<string, DroneSensorSpec> = {
  mavic4pro: {
    sensorWidthMm: 17.3,
    sensorHeightMm: 13.0,
    focalLengthMm: 10.3,
    imageWidthPx: 5792,
    imageHeightPx: 4344,
    minShutterSec: 2.0,
    avgPhotoSizeMb: 14.0,
    widthMultiplier: 1.801,
    droneEnumValue: 74,
    payloadEnumValue: 76,
    maxFlightSpeedMs: 15.0,
  },
  mavic3pro: {
    sensorWidthMm: 17.3,
    sensorHeightMm: 13.0,
    focalLengthMm: 12.29,
    imageWidthPx: 5280,
    imageHeightPx: 3956,
    minShutterSec: 2.0,
    avgPhotoSizeMb: 11.5,
    widthMultiplier: 1.801,
    droneEnumValue: 68,
    payloadEnumValue: 53,
    maxFlightSpeedMs: 15.0,
  },
  mavic3series: {
    sensorWidthMm: 17.3,
    sensorHeightMm: 13.0,
    focalLengthMm: 12.29,
    imageWidthPx: 5280,
    imageHeightPx: 3956,
    minShutterSec: 2.0,
    avgPhotoSizeMb: 11.5,
    widthMultiplier: 1.801,
    droneEnumValue: 68,
    payloadEnumValue: 53,
    maxFlightSpeedMs: 15.0,
  },
  litox1: {
    sensorWidthMm: 9.6,
    sensorHeightMm: 7.2,
    focalLengthMm: 6.72,
    imageWidthPx: 4032,
    imageHeightPx: 3024,
    minShutterSec: 2.0,
    avgPhotoSizeMb: 8.5,
    widthMultiplier: 1.742,
    droneEnumValue: 69,
    payloadEnumValue: 61,
    maxFlightSpeedMs: 15.0,
    resolutionModes: [
      {
        key: "mode1",
        label: "12 MP (Standar)",
        imageWidthPx: 4032,
        imageHeightPx: 3024,
        minShutterSec: 2.0,
        avgPhotoSizeMb: 8.5,
      },
      {
        key: "mode2",
        label: "48 MP (High-Res)",
        imageWidthPx: 8064,
        imageHeightPx: 6048,
        minShutterSec: 5.0,
        avgPhotoSizeMb: 20.0,
      },
    ],
  },
  mini4pro: {
    sensorWidthMm: 9.6,
    sensorHeightMm: 7.2,
    focalLengthMm: 6.72,
    imageWidthPx: 4032,
    imageHeightPx: 3024,
    minShutterSec: 2.0,
    avgPhotoSizeMb: 8.5,
    widthMultiplier: 1.742,
    droneEnumValue: 69,
    payloadEnumValue: 61,
    maxFlightSpeedMs: 15.0,
    resolutionModes: [
      {
        key: "mode1",
        label: "12 MP (Standar)",
        imageWidthPx: 4032,
        imageHeightPx: 3024,
        minShutterSec: 2.0,
        avgPhotoSizeMb: 8.5,
      },
      {
        key: "mode2",
        label: "48 MP (High-Res)",
        imageWidthPx: 8064,
        imageHeightPx: 6048,
        minShutterSec: 5.0,
        avgPhotoSizeMb: 20.0,
      },
    ],
  },
  mini5pro: {
    sensorWidthMm: 13.2,
    sensorHeightMm: 8.8,
    focalLengthMm: 8.8,
    imageWidthPx: 4032,
    imageHeightPx: 3024,
    minShutterSec: 2.0,
    avgPhotoSizeMb: 8.5,
    widthMultiplier: 1.801,
    droneEnumValue: 70,
    payloadEnumValue: 61,
    maxFlightSpeedMs: 15.0,
    resolutionModes: [
      {
        key: "mode1",
        label: "12 MP (Standar)",
        imageWidthPx: 4032,
        imageHeightPx: 3024,
        minShutterSec: 2.0,
        avgPhotoSizeMb: 8.5,
      },
      {
        key: "mode2",
        label: "50 MP (High-Res)",
        imageWidthPx: 8192,
        imageHeightPx: 6144,
        minShutterSec: 5.0,
        avgPhotoSizeMb: 24.0,
      },
    ],
  },
  air3s: {
    sensorWidthMm: 13.2,
    sensorHeightMm: 8.8,
    focalLengthMm: 8.8,
    imageWidthPx: 4032,
    imageHeightPx: 3024,
    minShutterSec: 2.0,
    avgPhotoSizeMb: 8.5,
    widthMultiplier: 1.801,
    droneEnumValue: 73,
    payloadEnumValue: 75,
    maxFlightSpeedMs: 12.0,
    resolutionModes: [
      {
        key: "mode1",
        label: "12 MP (Standar)",
        imageWidthPx: 4032,
        imageHeightPx: 3024,
        minShutterSec: 2.0,
        avgPhotoSizeMb: 8.5,
      },
      {
        key: "mode2",
        label: "50 MP (High-Res)",
        imageWidthPx: 8192,
        imageHeightPx: 6144,
        minShutterSec: 5.0,
        avgPhotoSizeMb: 24.0,
      },
    ],
  },
  air3: {
    sensorWidthMm: 9.6,
    sensorHeightMm: 7.2,
    focalLengthMm: 6.72,
    imageWidthPx: 4032,
    imageHeightPx: 3024,
    minShutterSec: 2.0,
    avgPhotoSizeMb: 8.5,
    widthMultiplier: 1.739,
    droneEnumValue: 72,
    payloadEnumValue: 65,
    maxFlightSpeedMs: 12.0,
    resolutionModes: [
      {
        key: "mode1",
        label: "12 MP (Standar)",
        imageWidthPx: 4032,
        imageHeightPx: 3024,
        minShutterSec: 2.0,
        avgPhotoSizeMb: 8.5,
      },
      {
        key: "mode2",
        label: "48 MP (High-Res)",
        imageWidthPx: 8064,
        imageHeightPx: 6048,
        minShutterSec: 5.0,
        avgPhotoSizeMb: 20.0,
      },
    ],
  },
};

export function resolveDroneSpec(
  droneKey: string,
  cameraMode?: string,
  customSensor?: Partial<DroneSensorSpec>,
): DroneSensorSpec {
  const base = DRONE_SENSOR_SPECS[droneKey] ?? DRONE_SENSOR_SPECS.mavic3pro;
  const spec: DroneSensorSpec =
    (droneKey === "custom" || droneKey.startsWith("custom_")) && customSensor
      ? {
          sensorWidthMm: customSensor.sensorWidthMm || base.sensorWidthMm,
          sensorHeightMm: customSensor.sensorHeightMm || base.sensorHeightMm,
          focalLengthMm: customSensor.focalLengthMm || base.focalLengthMm,
          imageWidthPx: customSensor.imageWidthPx || base.imageWidthPx,
          imageHeightPx: customSensor.imageHeightPx || base.imageHeightPx,
          minShutterSec: customSensor.minShutterSec || base.minShutterSec,
          avgPhotoSizeMb: customSensor.avgPhotoSizeMb || base.avgPhotoSizeMb,
          widthMultiplier:
            customSensor.widthMultiplier ||
            (customSensor.sensorWidthMm && customSensor.focalLengthMm
              ? customSensor.sensorWidthMm / customSensor.focalLengthMm
              : base.widthMultiplier),
          droneEnumValue: customSensor.droneEnumValue ?? 70,
          payloadEnumValue: customSensor.payloadEnumValue ?? 61,
          maxFlightSpeedMs: customSensor.maxFlightSpeedMs ?? 15.0,
        }
      : { ...base };

  if (spec.resolutionModes && spec.resolutionModes.length > 0) {
    const mode =
      spec.resolutionModes.find((m) => m.key === cameraMode) ?? spec.resolutionModes[0];
    spec.imageWidthPx = mode.imageWidthPx;
    spec.imageHeightPx = mode.imageHeightPx;
    spec.minShutterSec = mode.minShutterSec;
    spec.avgPhotoSizeMb = mode.avgPhotoSizeMb;
  }
  return spec;
}

export function droneWidthMultiplier(droneKey: string): number {
  return (DRONE_SENSOR_SPECS[droneKey] ?? DRONE_SENSOR_SPECS.mavic3pro).widthMultiplier;
}

export function droneEnumValue(droneKey: string): number {
  return (DRONE_SENSOR_SPECS[droneKey] ?? DRONE_SENSOR_SPECS.mavic3pro).droneEnumValue;
}

export function payloadEnumValue(droneKey: string): number {
  return (DRONE_SENSOR_SPECS[droneKey] ?? DRONE_SENSOR_SPECS.mavic3pro).payloadEnumValue;
}

export function stripDroneAndPartSuffix(rawName: string): string {
  let s = (rawName || "").replace(/\.(kmz|kml|json)$/i, "").trim();
  let prev = "";
  while (prev !== s) {
    prev = s;
    s = s.replace(/\s*\((?:normal|follow\s*terrain)\)$/i, "").trim();
    s = s.replace(/(?:_part\d+|\s*\(\d+\))$/i, "").trim();
    s = s
      .replace(
        /(?:_mavic4pro|_mavic3pro|_mavic3series|_litox1|_mini4pro|_mini5pro|_air3s|_air3|_m3d_3td|_m4e|_custom)/i,
        "",
      )
      .trim();
    const dashIdx = s.lastIndexOf(" - (");
    if (dashIdx !== -1 && s.endsWith(")")) {
      s = s.substring(0, dashIdx).trim();
    }
    s = s.replace(/\s*-\s*\([^)]+\)\s*$/g, "").trim();
  }
  s = s.replace(/[\\/:*?"<>|]/g, "_").trim();
  return s.length === 0 ? "Misi" : s;
}

export function formatMissionFileBaseName(rawName: string, droneKey: string): string {
  const cleanCore = stripDroneAndPartSuffix(rawName);
  const drone = DRONES.find((d) => d.value === droneKey) || DRONES[0];
  return `${cleanCore} - (${drone.label})`;
}

export const TIME_SHOOT_PRESETS = [2, 3, 5, 7, 10] as const;

export function isStandardTimeShootPreset(seconds: number): boolean {
  return TIME_SHOOT_PRESETS.some((preset) => Math.abs(preset - seconds) < 0.05);
}

export function snapToTimeShootPreset(seconds: number): number {
  return TIME_SHOOT_PRESETS.reduce((prev, curr) =>
    Math.abs(curr - seconds) < Math.abs(prev - seconds) ? curr : prev,
  );
}

/**
 * 1:1 TW-Mapper-Mobile `EngineService.effectiveSlantAltitude`:
 * Adjusts optical distance for oblique gimbal angles (-85° < pitch < -15°).
 */
export function effectiveSlantAltitude(altitudeM: number, gimbalPitchDeg = -90): number {
  const safeAlt = Math.max(1.0, altitudeM);
  if (gimbalPitchDeg > -85.0 && gimbalPitchDeg < -15.0) {
    const sinPitch = Math.sin((Math.abs(gimbalPitchDeg) * Math.PI) / 180.0);
    return Math.max(safeAlt, Math.min(800.0, safeAlt / Math.max(0.1, sinPitch)));
  }
  return safeAlt;
}

/** 1:1 TW-Mapper-Mobile `EngineService.calculateGsdCm`. */
export function calculateGsdCm(spec: DroneSensorSpec, altM: number): number {
  const focalMm = Math.max(0.1, spec.focalLengthMm);
  const safeAlt = Math.max(0.1, altM);
  const imgWidthPx = Math.max(100, spec.imageWidthPx);
  return (safeAlt * 100.0 * spec.sensorWidthMm) / (focalMm * imgWidthPx);
}

export function getGsdScaleLabel(gsdCm: number): { scale: string; standard: string; color: string } {
  if (gsdCm <= 2.5) {
    return { scale: "1:1.000", standard: "Kadastral / Sertipikat BPN", color: "#10B981" };
  }
  if (gsdCm <= 5.0) {
    return { scale: "1:2.500", standard: "RDTR / Tata Ruang", color: "#00B4D8" };
  }
  return { scale: "1:5.000", standard: "RTRW / Peta Wilayah", color: "#F59E0B" };
}

export interface PhotogrammetryStats {
  gsdCmPerPx: number;
  effectiveAltM: number;
  footprintWidthM: number;
  footprintHeightM: number;
  sideSpacingM: number;
  frontSpacingM: number;
  photoIntervalSec: number;
  minShutterSec: number;
  isShutterWarning: boolean;
  avgPhotoSizeMb: number;
  vSafeMaxMps: number;
  maxHardwareSpeedMps: number;
  effectiveMaxSpeedMps: number;
}

/** 1:1 TW-Mapper-Mobile `EngineService.calculateSafeMaxSpeed`. */
export function calculateSafeMaxSpeed(params: {
  spec: DroneSensorSpec;
  altitudeM: number;
  frontlapPct: number;
  gimbalPitchDeg?: number;
}): number {
  const safeAlt = effectiveSlantAltitude(params.altitudeM, params.gimbalPitchDeg ?? -90);
  const footprintH = (safeAlt * params.spec.sensorHeightMm) / Math.max(0.1, params.spec.focalLengthMm);
  const clampedFront = Math.max(10.0, Math.min(95.0, params.frontlapPct));
  const frontSpacingM = Math.max(1.0, footprintH * (1.0 - clampedFront / 100.0));
  const minShutter = Math.max(0.5, params.spec.minShutterSec);
  const safeSpeed = frontSpacingM / minShutter;
  return Math.max(1.0, Math.floor(safeSpeed * 10) / 10);
}

/** 1:1 TW-Mapper-Mobile `EngineService.calculateEffectiveMaxSpeed`. */
export function calculateEffectiveMaxSpeed(params: {
  spec: DroneSensorSpec;
  altitudeM: number;
  frontlapPct: number;
  triggerMode?: "frontlap" | "time_shoot";
  gimbalPitchDeg?: number;
}): number {
  const hwCap = params.spec.maxFlightSpeedMs;
  if (params.triggerMode === "time_shoot") return hwCap;
  const vSafe = calculateSafeMaxSpeed(params);
  return Math.min(hwCap, vSafe);
}

export function calculatePhotogrammetryStats(params: {
  drone: string;
  alt: number;
  side: number;
  front: number;
  speed: number;
  cameraMode?: string;
  triggerMode?: "frontlap" | "time_shoot";
  timeIntervalSec?: number;
  gimbalPitchDeg?: number;
  customSensor?: Partial<DroneSensorSpec>;
}): PhotogrammetryStats {
  const spec = resolveDroneSpec(params.drone, params.cameraMode, params.customSensor);
  const effectiveAltM = effectiveSlantAltitude(params.alt || 100, params.gimbalPitchDeg ?? -90);
  const focalMm = Math.max(0.1, spec.focalLengthMm);
  const gsdCmPerPx = calculateGsdCm(spec, effectiveAltM);
  const footprintWidthM = (effectiveAltM * spec.sensorWidthMm) / focalMm;
  const footprintHeightM = (effectiveAltM * spec.sensorHeightMm) / focalMm;
  const sideSpacingM = Math.max(2.0, footprintWidthM * (1 - params.side / 100));
  const frontSpacingM = Math.max(1.0, footprintHeightM * (1 - params.front / 100));
  const speedMps = Math.max(0.5, params.speed || 10);
  const photoIntervalSec =
    params.triggerMode === "time_shoot"
      ? params.timeIntervalSec ?? 2.0
      : frontSpacingM / speedMps;

  const vSafeMaxMps = calculateSafeMaxSpeed({
    spec,
    altitudeM: params.alt || 100,
    frontlapPct: params.front,
    gimbalPitchDeg: params.gimbalPitchDeg,
  });
  const effectiveMaxSpeedMps = calculateEffectiveMaxSpeed({
    spec,
    altitudeM: params.alt || 100,
    frontlapPct: params.front,
    triggerMode: params.triggerMode,
    gimbalPitchDeg: params.gimbalPitchDeg,
  });

  return {
    gsdCmPerPx,
    effectiveAltM,
    footprintWidthM,
    footprintHeightM,
    sideSpacingM,
    frontSpacingM,
    photoIntervalSec,
    minShutterSec: spec.minShutterSec,
    isShutterWarning: photoIntervalSec < spec.minShutterSec,
    avgPhotoSizeMb: spec.avgPhotoSizeMb,
    vSafeMaxMps,
    maxHardwareSpeedMps: spec.maxFlightSpeedMs,
    effectiveMaxSpeedMps,
  };
}

export function getDroneMinShutterSec(
  drone: string,
  customSensor?: Partial<DroneSensorSpec>,
  cameraMode?: string,
): number {
  return resolveDroneSpec(drone, cameraMode, customSensor).minShutterSec;
}

export function calculateEquivalentFrontlap(
  timeIntervalSec: number,
  speedMps: number,
  footprintHeightM: number,
): number {
  if (footprintHeightM <= 0) return 0;
  const distance = Math.max(0, speedMps * timeIntervalSec);
  const rawOverlap = (1 - distance / footprintHeightM) * 100;
  return Math.max(0, Math.min(95, rawOverlap));
}

export function calculateEquivalentTimeInterval(
  frontOverlapPct: number,
  speedMps: number,
  footprintHeightM: number,
): number {
  const safeSpeed = Math.max(0.5, speedMps);
  const frontSpacingM = Math.max(1, footprintHeightM * (1 - frontOverlapPct / 100));
  const rawInterval = frontSpacingM / safeSpeed;
  return Math.round(rawInterval * 10) / 10;
}

export const FINISH_ACTIONS = [
  { value: "goHome", labelKey: "optGoHome" },
  { value: "autoLand", labelKey: "optAutoLand" },
  { value: "hover", labelKey: "optHover" },
  { value: "returnToFirst", labelKey: "optReturnToFirst" },
] as const;

export const RC_LOST_ACTIONS = [
  { value: "goHome", labelKey: "optGoBack" },
  { value: "continueMission", labelKey: "optContinue" },
  { value: "hover", labelKey: "optHover" },
  { value: "autoLand", labelKey: "optLanding" },
] as const;

export const HEADING_MODES = [
  { value: "followWayline", labelKey: "headingFollow" },
  { value: "fixedLongWayline", labelKey: "headingLong" },
  { value: "fixedNorth", labelKey: "headingNorth" },
] as const;

export const DEM_SOURCES = [
  { value: "local", labelKey: "optLocalFile" },
  { value: "open-topo-auto", labelKey: "optApiAuto" },
  { value: "srtm30m", labelKey: "optApiSrtm" },
  { value: "aster30m", labelKey: "optApiAster" },
  { value: "mapzen", labelKey: "optApiMapzen" },
  { value: "open-elevation", labelKey: "optApiOpenElevation" },
] as const;

export const DEFAULT_CENTER: [number, number] = [-2.9909, 104.7565];
export const DEFAULT_ZOOM = 15;

export const ESRI_SATELLITE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
export const OSM_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
export const GOOGLE_HYBRID_URL =
  "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}";
export const GOOGLE_SATELLITE_URL =
  "https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}";

export const MISSION_PALETTE = [
  "#00B4D8", // cyan accent
  "#10B981", // emerald green
  "#F59E0B", // amber
  "#8B5CF6", // purple
  "#EC4899", // pink
];

/** 16-color palette matching TW-Mapper-Mobile `MissionAreaColors`. */
export const MULTI_AREA_PALETTE = [
  "#00B4D8",
  "#10B981",
  "#F59E0B",
  "#F97316",
  "#8B5CF6",
  "#EC4899",
  "#38BDF8",
  "#34D399",
  "#FBBF24",
  "#FB7185",
  "#A78BFA",
  "#2DD4BF",
  "#F472B6",
  "#4ADE80",
  "#60A5FA",
  "#FACC15",
];

export function getAreaColorByIndex(index: number): string {
  if (index < MULTI_AREA_PALETTE.length) return MULTI_AREA_PALETTE[index];
  const hue = (index * 137.507764) % 360;
  return `hsl(${hue.toFixed(1)}, 95%, 52%)`;
}

export const WAYPOINT_LIMIT_THRESHOLD = 50;
export const AREA_TOO_LARGE_HA = 300;
export const AREA_TOO_LARGE_WP = 2000;

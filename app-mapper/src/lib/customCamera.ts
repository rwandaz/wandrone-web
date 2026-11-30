import { DRONE_SENSOR_SPECS } from "../engine/drones";

export interface CustomCameraProfile {
  key: string;
  name: string;
  sensorWidthMm: number;
  sensorHeightMm: number;
  focalLengthMm: number;
  imageWidthPx: number;
  imageHeightPx: number;
  minShutterSec: number;
  avgPhotoSizeMb?: number;
  widthMultiplier?: number;
  droneEnumValue?: number;
  payloadEnumValue?: number;
  maxFlightSpeedMs?: number;
  isCustom?: boolean;
}

export const CUSTOM_CAMERA_STORAGE_KEY = "user_custom_drone_presets";

export function loadCustomCameraProfiles(): CustomCameraProfile[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CAMERA_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => {
      const obj = typeof item === "string" ? JSON.parse(item) : item;
      return {
        key: obj.key || `custom_${Date.now()}`,
        name: obj.name || "Kamera Kustom",
        sensorWidthMm: Number(obj.sensorWidthMm) || 23.5,
        sensorHeightMm: Number(obj.sensorHeightMm) || 15.6,
        focalLengthMm: Number(obj.focalLengthMm) || 16.0,
        imageWidthPx: Number(obj.imageWidthPx) || 6000,
        imageHeightPx: Number(obj.imageHeightPx) || 4000,
        minShutterSec: Number(obj.minShutterSec) || 2.0,
        avgPhotoSizeMb: Number(obj.avgPhotoSizeMb) || 12.0,
        widthMultiplier:
          Number(obj.widthMultiplier) ||
          (Number(obj.sensorWidthMm) && Number(obj.focalLengthMm)
            ? Number(obj.sensorWidthMm) / Number(obj.focalLengthMm)
            : 1.8),
        droneEnumValue: Number(obj.droneEnumValue) || 70,
        payloadEnumValue: Number(obj.payloadEnumValue) || 61,
        maxFlightSpeedMs: Number(obj.maxFlightSpeedMs) || 15.0,
        isCustom: true,
      };
    });
  } catch {
    return [];
  }
}

export function saveCustomCameraProfile(profile: CustomCameraProfile): void {
  const list = loadCustomCameraProfiles();
  const idx = list.findIndex((p) => p.key === profile.key);
  if (idx >= 0) list[idx] = { ...profile, isCustom: true };
  else list.push({ ...profile, isCustom: true });
  localStorage.setItem(CUSTOM_CAMERA_STORAGE_KEY, JSON.stringify(list));
  registerCustomProfilesToDomain();
}

export function deleteCustomCameraProfile(key: string): void {
  const list = loadCustomCameraProfiles().filter((p) => p.key !== key);
  localStorage.setItem(CUSTOM_CAMERA_STORAGE_KEY, JSON.stringify(list));
  delete DRONE_SENSOR_SPECS[key];
}

export function registerCustomProfilesToDomain(): void {
  for (const c of loadCustomCameraProfiles()) {
    const approxMp = Math.round((c.imageWidthPx * c.imageHeightPx) / 1_000_000);
    DRONE_SENSOR_SPECS[c.key] = {
      sensorWidthMm: c.sensorWidthMm,
      sensorHeightMm: c.sensorHeightMm,
      focalLengthMm: c.focalLengthMm,
      imageWidthPx: c.imageWidthPx,
      imageHeightPx: c.imageHeightPx,
      minShutterSec: c.minShutterSec,
      avgPhotoSizeMb: c.avgPhotoSizeMb || 12.0,
      widthMultiplier: c.widthMultiplier || c.sensorWidthMm / Math.max(0.1, c.focalLengthMm),
      droneEnumValue: c.droneEnumValue ?? 70,
      payloadEnumValue: c.payloadEnumValue ?? 61,
      maxFlightSpeedMs: c.maxFlightSpeedMs ?? 15.0,
      resolutionModes: [
        {
          key: "mode1",
          label: `${approxMp} MP`,
          imageWidthPx: c.imageWidthPx,
          imageHeightPx: c.imageHeightPx,
          minShutterSec: c.minShutterSec,
          avgPhotoSizeMb: c.avgPhotoSizeMb || 12.0,
        },
      ],
    };
  }
}

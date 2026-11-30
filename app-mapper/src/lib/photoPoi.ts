import type { PhotoPoiResult } from "../types";

export interface ParsedPhotoHeader {
  lat: number | null;
  lng: number | null;
  relativeAltitude?: number;
  absoluteAltitude?: number;
  gimbalPitch?: number;
  gimbalYaw?: number;
  exposureTimeSec?: number;
  focalLength35mm?: number;
  droneModel?: string;
  captureTime?: string;
  imageWidthPx?: number;
  imageHeightPx?: number;
}

function parseDjiXmpNumber(text: string, tagName: string): number | undefined {
  const attrRe = new RegExp(`(?:drone-dji:)?${tagName}="([+-]?[0-9.]+)"`, "i");
  const m1 = text.match(attrRe);
  if (m1) {
    const n = Number(m1[1]);
    if (Number.isFinite(n)) return n;
  }
  const tagRe = new RegExp(`<(?:drone-dji:)?${tagName}>([+-]?[0-9.]+)</(?:drone-dji:)?${tagName}>`, "i");
  const m2 = text.match(tagRe);
  if (m2) {
    const n = Number(m2[1]);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

/**
 * Pure zero-dependency binary EXIF TIFF IFD parser + DJI XMP reader for browser File/ArrayBuffer.
 */
export function parseDronePhotoHeader(bytes: Uint8Array): ParsedPhotoHeader {
  const scanLen = Math.min(bytes.length, 512 * 1024);
  let headerText = "";
  const decoder = new TextDecoder("latin1");
  headerText = decoder.decode(bytes.subarray(0, scanLen));

  const xmpRelAlt = parseDjiXmpNumber(headerText, "RelativeAltitude");
  const xmpAbsAlt = parseDjiXmpNumber(headerText, "AbsoluteAltitude");
  const xmpPitch = parseDjiXmpNumber(headerText, "GimbalPitchDegree");
  const xmpYaw =
    parseDjiXmpNumber(headerText, "GimbalYawDegree") ??
    parseDjiXmpNumber(headerText, "FlightYawDegree");
  const xmpLat = parseDjiXmpNumber(headerText, "GpsLatitude");
  const xmpLng = parseDjiXmpNumber(headerText, "GpsLongitude");

  let exifLat: number | null = null;
  let exifLng: number | null = null;
  let exifAlt: number | undefined;
  let exposureTimeSec: number | undefined;
  let focalLength35mm: number | undefined;
  let droneModel: string | undefined;
  let captureTime: string | undefined;
  let imageWidthPx: number | undefined;
  let imageHeightPx: number | undefined;

  // Locate EXIF TIFF header inside JPEG APP1 or raw TIFF buffer
  let tiffStart = -1;
  if (bytes.length >= 8 && ((bytes[0] === 0x49 && bytes[1] === 0x49) || (bytes[0] === 0x4d && bytes[1] === 0x4d))) {
    tiffStart = 0;
  } else {
    for (let i = 0; i < Math.min(bytes.length - 12, 131_072); i++) {
      if (
        bytes[i] === 0x45 &&
        bytes[i + 1] === 0x78 &&
        bytes[i + 2] === 0x69 &&
        bytes[i + 3] === 0x66 &&
        bytes[i + 4] === 0x00 &&
        bytes[i + 5] === 0x00
      ) {
        tiffStart = i + 6;
        break;
      }
    }
  }

  if (tiffStart >= 0 && tiffStart + 8 < bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + tiffStart, bytes.byteLength - tiffStart);
    const le = view.getUint16(0, false) === 0x4949;
    const magic = view.getUint16(2, le);
    if (magic === 42) {
      const readAscii = (offset: number, count: number): string => {
        if (offset < 0 || offset + count > view.byteLength) return "";
        const slice = bytes.subarray(tiffStart + offset, tiffStart + offset + count);
        return decoder.decode(slice).replace(/\0+$/, "").trim();
      };
      const readRatio = (offset: number, signed = false): number | null => {
        if (offset < 0 || offset + 8 > view.byteLength) return null;
        const num = signed ? view.getInt32(offset, le) : view.getUint32(offset, le);
        const den = signed ? view.getInt32(offset + 4, le) : view.getUint32(offset + 4, le);
        return den !== 0 ? num / den : null;
      };

      const parseIfd = (ifdOffset: number) => {
        if (ifdOffset <= 0 || ifdOffset + 2 > view.byteLength) return new Map<number, number>();
        const entries = new Map<number, number>();
        const count = view.getUint16(ifdOffset, le);
        for (let idx = 0; idx < count; idx++) {
          const entryPos = ifdOffset + 2 + idx * 12;
          if (entryPos + 12 > view.byteLength) break;
          const tag = view.getUint16(entryPos, le);
          entries.set(tag, entryPos);
        }
        return entries;
      };

      const readTagScalar = (entryPos: number): number | null => {
        const type = view.getUint16(entryPos + 2, le);
        if (type === 3) return view.getUint16(entryPos + 8, le);
        if (type === 4) return view.getUint32(entryPos + 8, le);
        if (type === 5 || type === 10) {
          const off = view.getUint32(entryPos + 8, le);
          return readRatio(off, type === 10);
        }
        return null;
      };

      const readTagString = (entryPos: number): string => {
        const count = view.getUint32(entryPos + 4, le);
        if (count <= 4) {
          const raw: number[] = [];
          for (let k = 0; k < count; k++) raw.push(view.getUint8(entryPos + 8 + k));
          return String.fromCharCode(...raw).replace(/\0+$/, "").trim();
        }
        const off = view.getUint32(entryPos + 8, le);
        return readAscii(off, count);
      };

      const ifd0Offset = view.getUint32(4, le);
      const ifd0 = parseIfd(ifd0Offset);

      if (ifd0.has(0x0110)) droneModel = readTagString(ifd0.get(0x0110)!);
      if (ifd0.has(0x0132)) captureTime = readTagString(ifd0.get(0x0132)!);

      // ExifSubIFD (0x8769)
      if (ifd0.has(0x8769)) {
        const subOff = view.getUint32(ifd0.get(0x8769)! + 8, le);
        const exifIfd = parseIfd(subOff);
        if (exifIfd.has(0x829a)) {
          exposureTimeSec = readTagScalar(exifIfd.get(0x829a)!) ?? undefined;
        }
        if (exifIfd.has(0x9003)) {
          captureTime = readTagString(exifIfd.get(0x9003)!) || captureTime;
        }
        if (exifIfd.has(0xa002)) {
          imageWidthPx = readTagScalar(exifIfd.get(0xa002)!) ?? undefined;
        }
        if (exifIfd.has(0xa003)) {
          imageHeightPx = readTagScalar(exifIfd.get(0xa003)!) ?? undefined;
        }
        if (exifIfd.has(0xa405)) {
          focalLength35mm = readTagScalar(exifIfd.get(0xa405)!) ?? undefined;
        }
      }

      // GPS IFD (0x8825)
      if (ifd0.has(0x8825)) {
        const gpsOff = view.getUint32(ifd0.get(0x8825)! + 8, le);
        const gpsIfd = parseIfd(gpsOff);
        const readDms = (entryPos: number, refStr: string): number | null => {
          const valOff = view.getUint32(entryPos + 8, le);
          const d = readRatio(valOff) ?? 0;
          const m = readRatio(valOff + 8) ?? 0;
          const s = readRatio(valOff + 16) ?? 0;
          if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(s)) return null;
          let dec = d + m / 60 + s / 3600;
          const refU = refStr.toUpperCase();
          if (refU.startsWith("S") || refU.startsWith("W")) dec = -dec;
          return dec;
        };

        if (gpsIfd.has(0x0002) && gpsIfd.has(0x0004)) {
          const latRef = gpsIfd.has(0x0001) ? readTagString(gpsIfd.get(0x0001)!) : "N";
          const lngRef = gpsIfd.has(0x0003) ? readTagString(gpsIfd.get(0x0003)!) : "E";
          const latVal = readDms(gpsIfd.get(0x0002)!, latRef);
          const lngVal = readDms(gpsIfd.get(0x0004)!, lngRef);
          if (
            latVal !== null &&
            lngVal !== null &&
            Math.abs(latVal) <= 90 &&
            Math.abs(lngVal) <= 180 &&
            (latVal !== 0 || lngVal !== 0)
          ) {
            exifLat = latVal;
            exifLng = lngVal;
          }
        }
        if (gpsIfd.has(0x0006)) {
          const rawAlt = readTagScalar(gpsIfd.get(0x0006)!);
          if (rawAlt !== null) {
            const altRefByte = gpsIfd.has(0x0005)
              ? view.getUint8(gpsIfd.get(0x0005)! + 8)
              : 0;
            exifAlt = altRefByte === 1 ? -rawAlt : rawAlt;
          }
        }
      }
    }
  }

  return {
    lat: exifLat ?? xmpLat ?? null,
    lng: exifLng ?? xmpLng ?? null,
    relativeAltitude: xmpRelAlt,
    absoluteAltitude: xmpAbsAlt ?? exifAlt,
    gimbalPitch: xmpPitch,
    gimbalYaw: xmpYaw,
    exposureTimeSec,
    focalLength35mm,
    droneModel,
    captureTime,
    imageWidthPx,
    imageHeightPx,
  };
}

export async function parsePhotoPoiFile(file: File): Promise<PhotoPoiResult | null> {
  const sliceLen = Math.min(file.size, 512 * 1024);
  const buffer = await file.slice(0, sliceLen).arrayBuffer();
  const parsed = parseDronePhotoHeader(new Uint8Array(buffer));
  if (parsed.lat === null || parsed.lng === null) return null;

  const relAlt = parsed.relativeAltitude;
  const absAlt = parsed.absoluteAltitude;
  const effectiveHeight =
    relAlt !== undefined && relAlt > 0
      ? Math.round(relAlt * 10) / 10
      : absAlt !== undefined && absAlt > 0
        ? Math.round(absAlt * 10) / 10
        : 45.0;

  const isNadir =
    parsed.gimbalPitch !== undefined &&
    parsed.gimbalPitch <= -75.0 &&
    parsed.gimbalPitch >= -95.0;

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    lat: parsed.lat,
    lng: parsed.lng,
    relativeAltitude: relAlt,
    absoluteAltitude: absAlt,
    effectiveHeight,
    gimbalPitch: parsed.gimbalPitch,
    isNadir,
    droneModel: parsed.droneModel,
    captureTime: parsed.captureTime,
    imageUrl: typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : undefined,
    widthPx: parsed.imageWidthPx,
    heightPx: parsed.imageHeightPx,
  };
}

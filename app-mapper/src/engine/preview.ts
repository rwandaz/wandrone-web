import JSZip from "jszip";
import type { KmzPreview, PreviewWaypoint, Pt } from "../types";
import { boundingBoxRect, convexHull } from "./geo";

function findFirstTagText(xml: string, localTag: string): string | null {
  const re = new RegExp(`<(?:[\\w-]+:)?${localTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w-]+:)?${localTag}>`, "i");
  const m = xml.match(re);
  if (!m) return null;
  const trimmed = m[1].trim();
  return trimmed.length > 0 ? trimmed : null;
}

function firstOf(primary: string, secondary: string | null, tag: string): string | null {
  return findFirstTagText(primary, tag) ?? (secondary ? findFirstTagText(secondary, tag) : null);
}

function parseCoordinates(text: string | null, defaultAlt: number): [number, number, number] | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(",");
  const lng = Number(parts[0]);
  const lat = Number(parts[1]);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  const rawAlt = parts.length >= 3 ? Number(parts[2]) : NaN;
  const alt = Number.isFinite(rawAlt) ? rawAlt : defaultAlt;
  return [lng, lat, alt];
}

function extractPoints(xml: string, defaultAlt: number): PreviewWaypoint[] {
  const points: PreviewWaypoint[] = [];
  const placemarkRe = /<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/gi;
  let match: RegExpExecArray | null;

  while ((match = placemarkRe.exec(xml)) !== null) {
    const block = match[1];
    const altText = findFirstTagText(block, "executeHeight");
    const pmAlt = altText !== null && Number.isFinite(Number(altText)) ? Number(altText) : defaultAlt;
    const hText = findFirstTagText(block, "waypointHeadingAngle");
    const pmHeading = hText !== null && Number.isFinite(Number(hText)) ? Number(hText) : undefined;
    const coordText = findFirstTagText(block, "coordinates");
    const parsed = parseCoordinates(coordText, pmAlt);
    if (parsed) {
      points.push({
        lng: parsed[0],
        lat: parsed[1],
        alt: parsed[2],
        index: points.length + 1,
        headingDeg: pmHeading,
      });
    }
  }

  if (points.length === 0) {
    const coordRe = /<(?:[\w-]+:)?coordinates\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?coordinates>/gi;
    while ((match = coordRe.exec(xml)) !== null) {
      for (const pair of match[1].trim().split(/\s+/)) {
        const parsed = parseCoordinates(pair, defaultAlt);
        if (parsed) {
          points.push({
            lng: parsed[0],
            lat: parsed[1],
            alt: parsed[2],
            index: points.length + 1,
          });
        }
      }
    }
  }

  return points;
}

function parsePtArray(arr: unknown[]): Pt[] {
  const pts: Pt[] = [];
  for (const item of arr) {
    if (Array.isArray(item) && item.length >= 2) {
      const lng = Number(item[0]);
      const lat = Number(item[1]);
      if (Number.isFinite(lng) && Number.isFinite(lat)) pts.push({ lng, lat });
    } else if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      const lng = Number(obj.lng ?? obj.longitude ?? obj.x);
      const lat = Number(obj.lat ?? obj.latitude ?? obj.y);
      if (Number.isFinite(lng) && Number.isFinite(lat)) pts.push({ lng, lat });
    }
  }
  if (pts.length > 3) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.abs(first.lng - last.lng) < 1e-7 && Math.abs(first.lat - last.lat) < 1e-7) {
      pts.pop();
    }
  }
  return pts;
}

function extractPolygonFromJson(jsonStr: string): Pt[] {
  try {
    const v = JSON.parse(jsonStr) as Record<string, unknown>;
    let polyVal: unknown = v.polygon;
    if (!Array.isArray(polyVal) || polyVal.length === 0) {
      polyVal = v.corridorPolygon ?? v.corridor_polygon;
    }
    const target = polyVal ?? v;
    if (Array.isArray(target)) {
      const pts = parsePtArray(target);
      if (pts.length >= 3) return pts;
    }
    if (target && typeof target === "object") {
      const obj = target as Record<string, unknown>;
      const geomCoords = (obj.geometry as Record<string, unknown> | undefined)?.coordinates;
      if (Array.isArray(geomCoords) && Array.isArray(geomCoords[0])) {
        const pts = parsePtArray(geomCoords[0]);
        if (pts.length >= 3) return pts;
      }
      if (Array.isArray(obj.coordinates) && Array.isArray(obj.coordinates[0])) {
        const pts = parsePtArray(obj.coordinates[0]);
        if (pts.length >= 3) return pts;
      }
      const features = obj.features as Array<Record<string, unknown>> | undefined;
      const fCoords = (features?.[0]?.geometry as Record<string, unknown> | undefined)?.coordinates;
      if (Array.isArray(fCoords) && Array.isArray(fCoords[0])) {
        const pts = parsePtArray(fCoords[0]);
        if (pts.length >= 3) return pts;
      }
    }
  } catch {
    return [];
  }
  return [];
}

function extractPolygonFromXml(xmlText: string): Pt[] {
  const polyRe = /<(?:[\w-]+:)?Polygon\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?Polygon>/gi;
  let match: RegExpExecArray | null;
  while ((match = polyRe.exec(xmlText)) !== null) {
    const coordText = findFirstTagText(match[1], "coordinates");
    if (!coordText) continue;
    const pts: Pt[] = [];
    for (const pair of coordText.split(/\s+/)) {
      const parts = pair.split(",");
      if (parts.length >= 2) {
        const lng = Number(parts[0]);
        const lat = Number(parts[1]);
        if (Number.isFinite(lng) && Number.isFinite(lat)) pts.push({ lng, lat });
      }
    }
    if (pts.length > 3) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (Math.abs(first.lng - last.lng) < 1e-7 && Math.abs(first.lat - last.lat) < 1e-7) {
        pts.pop();
      }
    }
    if (pts.length >= 3) return pts;
  }
  return [];
}

/** Parse a KMZ byte buffer into a `KmzPreview` (works in browser & Web Worker). */
export async function parseKmzPreview(bytes: Uint8Array | ArrayBuffer): Promise<KmzPreview> {
  const zip = await JSZip.loadAsync(bytes);
  const readZipText = async (name: string): Promise<string | null> => {
    const f = zip.file(name);
    return f ? f.async("text") : null;
  };

  let waylines = await readZipText("wpmz/waylines.wpml");
  const template = await readZipText("wpmz/template.kml");

  const fileNames = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  if (!waylines) {
    for (const name of fileNames.filter((n) => n.endsWith(".wpml") || n.endsWith(".kml"))) {
      const text = await readZipText(name);
      if (text) {
        waylines = text;
        break;
      }
    }
  }

  if (!waylines) {
    throw new Error("Format data penerbangan (.wpml/.kml) tidak ditemukan di dalam KMZ.");
  }

  const altStr = firstOf(waylines, template, "executeHeight");
  const speedStr = firstOf(waylines, template, "autoFlightSpeed");
  const altitude = altStr !== null && Number.isFinite(Number(altStr)) ? Number(altStr) : 60.0;
  const speed = speedStr !== null && Number.isFinite(Number(speedStr)) ? Number(speedStr) : 5.0;
  const finishAction = firstOf(waylines, template, "finishAction") ?? "";
  const pitchStr = firstOf(waylines, template, "gimbalPitchRotateAngle");
  const gimbalPitch =
    pitchStr !== null && Number.isFinite(Number(pitchStr)) ? Number(pitchStr) : undefined;

  const points = extractPoints(waylines, altitude);
  if (points.length === 0) {
    throw new Error("File KMZ valid namun tidak memiliki titik koordinat terbang.");
  }

  const projectJson = (await readZipText("wandrone_project.json")) ?? undefined;
  let polygon: Pt[] = [];

  if (projectJson) {
    polygon = extractPolygonFromJson(projectJson);
  }
  if (polygon.length < 3) {
    for (const name of fileNames.filter((n) => n.endsWith(".kml") || n.endsWith(".wpml"))) {
      const xmlText = await readZipText(name);
      if (xmlText) {
        const pts = extractPolygonFromXml(xmlText);
        if (pts.length >= 3) {
          polygon = pts;
          break;
        }
      }
    }
  }
  if (polygon.length < 3 && points.length >= 3) {
    const pts = points.map((p) => ({ lng: p.lng, lat: p.lat }));
    const hull = convexHull(pts);
    polygon = hull.length >= 3 ? hull : boundingBoxRect(pts);
  } else if (polygon.length < 3 && points.length >= 2) {
    polygon = boundingBoxRect(points.map((p) => ({ lng: p.lng, lat: p.lat })));
  }

  return {
    altitude,
    speed,
    finish_action: finishAction,
    points,
    polygon,
    project_json: projectJson,
    gimbal_pitch: gimbalPitch,
  };
}

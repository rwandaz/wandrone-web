import { fromArrayBuffer, type GeoTIFFImage } from "geotiff";
import type {
  DemSlot,
  FollowTerrainResult,
  Pt,
  TakeoffSurrounding,
  Waypoint,
} from "../types";
import { haversineDistanceM, initialBearingSignedDeg } from "./geo";

export interface DemRaster {
  width: number;
  height: number;
  bbox: [number, number, number, number]; // [min_lng, min_lat, max_lng, max_lat]
  data: Float64Array | number[];
  noData?: number | null;
}

export interface LazyGeoTiff {
  name: string;
  width: number;
  height: number;
  bbox: [number, number, number, number];
  noData: number | null;
  sample: (lng: number, lat: number) => Promise<number | null>;
}

const isValidElevation = (v: number, noData?: number | null): boolean =>
  Number.isFinite(v) &&
  (noData == null || Math.abs(v - noData) > 1e-6) &&
  v > -500 &&
  v < 9000;

export function sampleDemRaster(raster: DemRaster, lng: number, lat: number): number | null {
  const [minLng, minLat, maxLng, maxLat] = raster.bbox;
  if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) {
    return null;
  }
  const x0 = Math.max(
    0,
    Math.min(raster.width - 1, Math.floor(((lng - minLng) / (maxLng - minLng)) * raster.width)),
  );
  const y0 = Math.max(
    0,
    Math.min(raster.height - 1, Math.floor(((maxLat - lat) / (maxLat - minLat)) * raster.height)),
  );

  const at = (px: number, py: number) => raster.data[py * raster.width + px];
  const center = at(x0, y0);
  if (isValidElevation(center, raster.noData)) return center;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = Math.max(0, Math.min(raster.width - 1, x0 + dx));
      const ny = Math.max(0, Math.min(raster.height - 1, y0 + dy));
      const nv = at(nx, ny);
      if (isValidElevation(nv, raster.noData)) return nv;
    }
  }
  return null;
}

export async function readGeoTiffMetadata(
  name: string,
  buffer: ArrayBuffer,
  slotId = 0,
): Promise<DemSlot> {
  const tiff = await fromArrayBuffer(buffer);
  const image = await tiff.getImage();
  const bbox = image.getBoundingBox() as [number, number, number, number];
  if (
    bbox.some((v) => !Number.isFinite(v)) ||
    bbox[0] < -180.5 ||
    bbox[2] > 180.5 ||
    bbox[1] < -90.5 ||
    bbox[3] > 90.5
  ) {
    throw new Error(
      "File GeoTIFF harus berproyeksi geografis WGS84 (EPSG:4326, satuan derajat lat/lng).",
    );
  }
  return {
    id: slotId,
    name,
    path: name,
    bbox,
    width: Math.max(1, image.getWidth()),
    height: Math.max(1, image.getHeight()),
    bytes: buffer,
  };
}

export async function openLazyGeoTiff(name: string, buffer: ArrayBuffer): Promise<LazyGeoTiff> {
  const tiff = await fromArrayBuffer(buffer);
  const image: GeoTIFFImage = await tiff.getImage();
  const width = Math.max(1, image.getWidth());
  const height = Math.max(1, image.getHeight());
  const bbox = image.getBoundingBox() as [number, number, number, number];
  const noData = image.getGDALNoData();

  if (
    bbox.some((v) => !Number.isFinite(v)) ||
    bbox[0] < -180.5 ||
    bbox[2] > 180.5 ||
    bbox[1] < -90.5 ||
    bbox[3] > 90.5
  ) {
    throw new Error(
      `GeoTIFF "${name}" bukan WGS84 (EPSG:4326). Reproyeksikan DEM ke EPSG:4326 terlebih dahulu.`,
    );
  }

  return {
    name,
    width,
    height,
    bbox,
    noData,
    sample: async (lng: number, lat: number): Promise<number | null> => {
      const [minLng, minLat, maxLng, maxLat] = bbox;
      if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) {
        return null;
      }
      const x = Math.max(
        0,
        Math.min(width - 1, Math.floor(((lng - minLng) / (maxLng - minLng)) * width)),
      );
      const y = Math.max(
        0,
        Math.min(height - 1, Math.floor(((maxLat - lat) / (maxLat - minLat)) * height)),
      );

      const x0 = Math.max(0, x - 1);
      const y0 = Math.max(0, y - 1);
      const x1 = Math.min(width, x + 2);
      const y1 = Math.min(height, y + 2);
      const rasters = await image.readRasters({
        window: [x0, y0, x1, y1],
        samples: [0],
      });
      const band = Array.isArray(rasters) ? rasters[0] : rasters;
      const winW = x1 - x0;

      const at = (px: number, py: number) => Number(band[(py - y0) * winW + (px - x0)]);
      const center = at(x, y);
      if (isValidElevation(center, noData)) return center;

      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          if (px === x && py === y) continue;
          const nv = at(px, py);
          if (isValidElevation(nv, noData)) return nv;
        }
      }
      return null;
    },
  };
}

export async function localElevationsLazy(
  tiffs: LazyGeoTiff[],
  takeoff: Pt,
  pts: Pt[],
): Promise<{ takeoffElevation: number | null; elevations: Array<number | null>; hasMissing: boolean }> {
  let takeoffElevation: number | null = null;
  for (const t of tiffs) {
    const v = await t.sample(takeoff.lng, takeoff.lat);
    if (v !== null) {
      takeoffElevation = v;
      break;
    }
  }

  let lastValid = takeoffElevation ?? 0;
  let hasMissing = false;
  const elevations: Array<number | null> = [];
  for (const p of pts) {
    let found: number | null = null;
    for (const t of tiffs) {
      const v = await t.sample(p.lng, p.lat);
      if (v !== null) {
        found = v;
        break;
      }
    }
    if (found !== null) {
      lastValid = found;
      elevations.push(found);
    } else {
      hasMissing = true;
      elevations.push(lastValid);
    }
  }

  return { takeoffElevation, elevations, hasMissing };
}

const round1 = (v: number) => Math.round(v * 10) / 10;

export function applyElevations(
  waypoints: Waypoint[],
  takeoffElevation: number,
  elevations: Array<number | null>,
  aglHeight: number,
  minAltFloor = 40,
  maxAltCeiling = 500,
): { waypoints: Waypoint[]; takeoffElevation: number; hasMissing: boolean } {
  const floor = Math.max(30, Math.min(100, minAltFloor));
  const ceiling = Math.max(100, Math.min(500, maxAltCeiling));
  const effectiveAgl = Math.max(floor, Math.min(ceiling, aglHeight));
  const tElev = round1(takeoffElevation);

  let hasMissing = false;
  const updated = waypoints.map((wp, i) => {
    const elev = elevations[i] ?? null;
    if (elev === null) hasMissing = true;
    const raw = elev !== null ? effectiveAgl + (elev - takeoffElevation) : effectiveAgl;
    const clampedAlt = Math.max(floor, Math.min(ceiling, raw));
    return {
      ...wp,
      elevation: elev !== null ? round1(elev) : undefined,
      alt: round1(clampedAlt),
    };
  });

  return { waypoints: updated, takeoffElevation: tElev, hasMissing };
}

/** 1D Ramer-Douglas-Peucker simplification for elevation profile (returns kept indices). */
export function simplifyElevationProfile(
  distancesM: number[],
  elevations: number[],
  toleranceM: number,
): number[] {
  if (distancesM.length <= 2) {
    return distancesM.map((_, i) => i);
  }
  const kept = new Array<boolean>(distancesM.length).fill(false);
  kept[0] = true;
  kept[distancesM.length - 1] = true;

  const rdp = (start: number, end: number) => {
    if (end <= start + 1) return;
    const dStart = distancesM[start];
    const dEnd = distancesM[end];
    const eStart = elevations[start];
    const eEnd = elevations[end];
    const span = dEnd - dStart;

    let maxDev = 0;
    let maxIdx = start;
    for (let i = start + 1; i < end; i++) {
      const expected =
        Math.abs(span) < 1e-6
          ? eStart
          : eStart + ((distancesM[i] - dStart) / span) * (eEnd - eStart);
      const dev = Math.abs(elevations[i] - expected);
      if (dev > maxDev) {
        maxDev = dev;
        maxIdx = i;
      }
    }
    if (maxDev > toleranceM) {
      kept[maxIdx] = true;
      rdp(start, maxIdx);
      rdp(maxIdx, end);
    }
  };

  rdp(0, distancesM.length - 1);
  const indices: number[] = [];
  for (let i = 0; i < kept.length; i++) {
    if (kept[i]) indices.push(i);
  }
  return indices;
}

export function calculateTakeoffSurroundingFromSamples(
  centerElev: number,
  samples: number[],
  radiusM = 10,
): TakeoffSurrounding {
  const valid = samples.filter((v) => Number.isFinite(v));
  if (valid.length === 0) valid.push(centerElev);
  const minElev = Math.min(...valid);
  const maxElev = Math.max(...valid);
  const avgElev = valid.reduce((s, v) => s + v, 0) / valid.length;
  const deltaElev = Math.max(0, maxElev - minElev);
  const classification =
    deltaElev <= 1.0 ? "Datar" : deltaElev <= 3.0 ? "Miring" : "Curam";

  return {
    center_elev: centerElev,
    min_elev: minElev,
    max_elev: maxElev,
    avg_elev: avgElev,
    delta_elev: deltaElev,
    radius_m: radiusM,
    classification,
  };
}

export async function followTerrainLocalBuffers(
  files: Array<{ name: string; buffer: ArrayBuffer }>,
  takeoff: Pt,
  waypoints: Waypoint[],
  aglHeight: number,
  isTimeShoot = false,
  toleranceM = 3.0,
  minAltFloor = 40,
  maxAltCeiling = 500,
): Promise<FollowTerrainResult> {
  const tiffs = await Promise.all(files.map((f) => openLazyGeoTiff(f.name, f.buffer)));
  const floor = Math.max(30, Math.min(100, minAltFloor));
  const ceiling = Math.max(100, Math.min(500, maxAltCeiling));
  const effectiveAgl = Math.max(floor, Math.min(ceiling, aglHeight));
  const safeTolerance = Math.max(3.0, toleranceM);

  const sampleAny = async (lng: number, lat: number): Promise<number | null> => {
    for (const t of tiffs) {
      const v = await t.sample(lng, lat);
      if (v !== null) return v;
    }
    return null;
  };

  if (!isTimeShoot) {
    const pts = waypoints.map((w) => ({ lng: w.lng, lat: w.lat }));
    const resolved = await localElevationsLazy(tiffs, takeoff, pts);
    if (resolved.takeoffElevation === null) {
      throw new Error("Elevasi Takeoff tidak terbaca di DEM (.tif)!");
    }
    const outcome = applyElevations(
      waypoints,
      resolved.takeoffElevation,
      resolved.elevations,
      aglHeight,
      floor,
      ceiling,
    );
    return {
      waypoints: outcome.waypoints,
      takeoffElevation: outcome.takeoffElevation,
      hasMissing: resolved.hasMissing || outcome.hasMissing,
    };
  }

  const tElev = await sampleAny(takeoff.lng, takeoff.lat);
  if (tElev === null) {
    throw new Error("Elevasi Takeoff tidak terbaca di DEM (.tif)!");
  }

  let hasMissing = false;
  const result: Waypoint[] = [];
  for (let i = 0; i < waypoints.length; i++) {
    const cur = waypoints[i];
    const curPt: Pt = { lng: cur.lng, lat: cur.lat };
    const curElev = await sampleAny(curPt.lng, curPt.lat);
    if (curElev === null) hasMissing = true;
    const effElev = curElev ?? tElev;
    result.push({
      ...cur,
      elevation: round1(effElev),
      alt: round1(Math.max(floor, Math.min(ceiling, effectiveAgl + (effElev - tElev)))),
    });

    if (i + 1 < waypoints.length) {
      const next = waypoints[i + 1];
      const nextPt: Pt = { lng: next.lng, lat: next.lat };
      const distM = haversineDistanceM(curPt, nextPt);
      if (distM > 20) {
        const numSteps = Math.max(2, Math.min(60, Math.ceil(distM / 15)));
        const brng = initialBearingSignedDeg(curPt, nextPt);
        const samplePts: Pt[] = [curPt];
        const sampleDists: number[] = [0];
        const sampleElevs: number[] = [effElev];
        let lastE = effElev;

        for (let s = 1; s < numSteps; s++) {
          const frac = s / numSteps;
          const p: Pt = {
            lat: curPt.lat + (nextPt.lat - curPt.lat) * frac,
            lng: curPt.lng + (nextPt.lng - curPt.lng) * frac,
          };
          const val = await sampleAny(p.lng, p.lat);
          if (val !== null) {
            lastE = val;
            sampleElevs.push(val);
          } else {
            hasMissing = true;
            sampleElevs.push(lastE);
          }
          samplePts.push(p);
          sampleDists.push(distM * frac);
        }

        const nextElev = (await sampleAny(nextPt.lng, nextPt.lat)) ?? lastE;
        samplePts.push(nextPt);
        sampleDists.push(distM);
        sampleElevs.push(nextElev);

        const kept = simplifyElevationProfile(sampleDists, sampleElevs, safeTolerance);
        for (const idx of kept) {
          if (idx !== 0 && idx !== samplePts.length - 1) {
            const p = samplePts[idx];
            const e = sampleElevs[idx];
            result.push({
              lat: p.lat,
              lng: p.lng,
              isPhoto: false,
              elevation: round1(e),
              alt: round1(Math.max(floor, Math.min(ceiling, effectiveAgl + (e - tElev)))),
              headingDeg: cur.headingDeg,
            });
          }
        }
        void brng;
      }
    }
  }

  return { waypoints: result, takeoffElevation: round1(tElev), hasMissing };
}

async function fetchElevationResults(url: string): Promise<Array<number | null> | null> {
  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { results?: Array<{ elevation?: unknown }> };
    if (!Array.isArray(data.results)) return null;
    return data.results.map((r) =>
      typeof r.elevation === "number" && Number.isFinite(r.elevation) ? r.elevation : null,
    );
  } catch {
    return null;
  }
}

const onlineElevCache = new Map<string, number>();

function cacheKey(source: string, p: Pt): string {
  return `${source}:${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
}

export async function fetchOnlineElevation(
  locations: Pt[],
  source: string,
): Promise<Array<number | null>> {
  if (locations.length === 0) return [];
  const results = new Array<number | null>(locations.length).fill(null);
  const missingIndices: number[] = [];
  const missingPts: Pt[] = [];

  for (let i = 0; i < locations.length; i++) {
    const cached = onlineElevCache.get(cacheKey(source, locations[i]));
    if (cached !== undefined) {
      results[i] = cached;
    } else {
      missingIndices.push(i);
      missingPts.push(locations[i]);
    }
  }

  if (missingPts.length === 0) return results;
  const locStr = missingPts.map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`).join("|");

  let fetched: Array<number | null> | null = null;
  if (source === "open-elevation") {
    fetched = await fetchElevationResults(
      `https://api.open-elevation.com/api/v1/lookup?locations=${locStr}`,
    );
  }
  if (!fetched) {
    const dataset =
      !source || source === "open-topo-auto" || source === "open-elevation"
        ? "srtm30m,aster30m,mapzen"
        : source;
    fetched = await fetchElevationResults(
      `https://api.opentopodata.org/v1/${dataset}?locations=${locStr}`,
    );
  }
  if (!fetched) {
    fetched = await fetchElevationResults(
      `https://api.open-elevation.com/api/v1/lookup?locations=${locStr}`,
    );
  }
  if (!fetched) {
    throw new Error(
      "Gagal mengambil data elevasi DEM online (koneksi atau CORS API DEM eksternal diblokir; gunakan GeoTIFF lokal .tif sebagai alternatif).",
    );
  }

  for (let i = 0; i < missingIndices.length; i++) {
    const val = fetched[i] ?? null;
    results[missingIndices[i]] = val;
    if (val !== null) {
      if (onlineElevCache.size >= 5000) {
        const firstKey = onlineElevCache.keys().next().value;
        if (firstKey !== undefined) onlineElevCache.delete(firstKey);
      }
      onlineElevCache.set(cacheKey(source, missingPts[i]), val);
    }
  }
  return results;
}

export async function followTerrainOnline(
  takeoff: Pt,
  waypoints: Waypoint[],
  aglHeight: number,
  source: string,
  isTimeShoot = false,
  toleranceM = 3.0,
  minAltFloor = 40,
  maxAltCeiling = 500,
): Promise<FollowTerrainResult> {
  const floor = Math.max(30, Math.min(100, minAltFloor));
  const ceiling = Math.max(100, Math.min(500, maxAltCeiling));
  const effectiveAgl = Math.max(floor, Math.min(ceiling, aglHeight));
  const safeTolerance = Math.max(3.0, toleranceM);

  let takeoffElevation: number | null = null;
  try {
    const first = await fetchOnlineElevation([takeoff], source);
    takeoffElevation = first[0] ?? null;
  } catch {
    takeoffElevation = null;
  }

  const queryBatched = async (pts: Pt[]) => {
    const elevations: Array<number | null> = [];
    let chunkMissing = false;
    for (let i = 0; i < pts.length; i += 80) {
      const chunk = pts.slice(i, i + 80);
      try {
        const res = await fetchOnlineElevation(chunk, source);
        elevations.push(...res);
      } catch {
        elevations.push(...new Array<null>(chunk.length).fill(null));
        chunkMissing = true;
      }
    }
    return { elevations, chunkMissing };
  };

  if (isTimeShoot && waypoints.length >= 2) {
    const allQueries: Pt[] = waypoints.map((w) => ({ lng: w.lng, lat: w.lat }));
    const samplePlan: Array<{ idx: number; segPts: Pt[]; segDists: number[] }> = [];

    for (let i = 0; i < waypoints.length - 1; i++) {
      const p1: Pt = { lng: waypoints[i].lng, lat: waypoints[i].lat };
      const p2: Pt = { lng: waypoints[i + 1].lng, lat: waypoints[i + 1].lat };
      const distM = haversineDistanceM(p1, p2);
      if (distM > 20) {
        const numSteps = Math.max(2, Math.min(60, Math.ceil(distM / 15)));
        const segPts: Pt[] = [p1];
        const segDists: number[] = [0];
        for (let s = 1; s < numSteps; s++) {
          const frac = s / numSteps;
          const p: Pt = {
            lat: p1.lat + (p2.lat - p1.lat) * frac,
            lng: p1.lng + (p2.lng - p1.lng) * frac,
          };
          segPts.push(p);
          segDists.push(distM * frac);
          allQueries.push(p);
        }
        segPts.push(p2);
        segDists.push(distM);
        samplePlan.push({ idx: i, segPts, segDists });
      }
    }

    const { elevations, chunkMissing } = await queryBatched(allQueries);
    if (takeoffElevation === null) {
      takeoffElevation = elevations.find((v): v is number => v !== null) ?? null;
    }
    if (takeoffElevation === null) {
      throw new Error("Elevasi Takeoff tidak terbaca di DEM online!");
    }

    const tElev = takeoffElevation;
    let queryIdx = waypoints.length;
    const resultWps: Waypoint[] = [];

    for (let i = 0; i < waypoints.length; i++) {
      const cur = waypoints[i];
      const curElev = elevations[i] ?? tElev;
      resultWps.push({
        ...cur,
        elevation: round1(curElev),
        alt: round1(Math.max(floor, Math.min(ceiling, effectiveAgl + (curElev - tElev)))),
      });

      const plan = samplePlan.find((p) => p.idx === i);
      if (plan) {
        const segElevs: number[] = [curElev];
        for (let k = 1; k < plan.segPts.length - 1; k++) {
          segElevs.push(elevations[queryIdx++] ?? tElev);
        }
        segElevs.push(elevations[i + 1] ?? tElev);

        const kept = simplifyElevationProfile(plan.segDists, segElevs, safeTolerance);
        for (const k of kept) {
          if (k !== 0 && k !== plan.segPts.length - 1) {
            const p = plan.segPts[k];
            const e = segElevs[k];
            resultWps.push({
              lat: p.lat,
              lng: p.lng,
              isPhoto: false,
              elevation: round1(e),
              alt: round1(Math.max(floor, Math.min(ceiling, effectiveAgl + (e - tElev)))),
              headingDeg: cur.headingDeg,
            });
          }
        }
      }
    }

    return {
      waypoints: resultWps,
      takeoffElevation: round1(tElev),
      hasMissing: chunkMissing,
    };
  }

  const pts = waypoints.map((w) => ({ lng: w.lng, lat: w.lat }));
  const { elevations, chunkMissing } = await queryBatched(pts);
  if (takeoffElevation === null) {
    takeoffElevation = elevations.find((v): v is number => v !== null) ?? null;
  }
  if (takeoffElevation === null) {
    throw new Error("Elevasi Takeoff tidak terbaca di DEM online!");
  }
  const outcome = applyElevations(
    waypoints,
    takeoffElevation,
    elevations,
    aglHeight,
    floor,
    ceiling,
  );
  return {
    waypoints: outcome.waypoints,
    takeoffElevation,
    hasMissing: outcome.hasMissing || chunkMissing,
  };
}

export async function sampleTakeoffSurroundingLocal(
  files: Array<{ name: string; buffer: ArrayBuffer }>,
  takeoff: Pt,
  radiusM = 10,
): Promise<TakeoffSurrounding> {
  const tiffs = await Promise.all(files.map((f) => openLazyGeoTiff(f.name, f.buffer)));
  const dLat = radiusM / 111_320;
  const cosLat = Math.max(0.01, Math.abs(Math.cos((takeoff.lat * Math.PI) / 180)));
  const dLng = radiusM / (111_320 * cosLat);
  const pts: Pt[] = [
    takeoff,
    { lng: takeoff.lng, lat: takeoff.lat + dLat },
    { lng: takeoff.lng, lat: takeoff.lat - dLat },
    { lng: takeoff.lng + dLng, lat: takeoff.lat },
    { lng: takeoff.lng - dLng, lat: takeoff.lat },
  ];

  for (const t of tiffs) {
    const center = await t.sample(takeoff.lng, takeoff.lat);
    if (center !== null) {
      const samples: number[] = [];
      for (const p of pts) {
        const val = await t.sample(p.lng, p.lat);
        if (val !== null) samples.push(val);
      }
      return calculateTakeoffSurroundingFromSamples(center, samples, radiusM);
    }
  }
  throw new Error("Titik takeoff berada di luar jangkauan file GeoTIFF");
}

export async function sampleTakeoffSurroundingOnline(
  takeoff: Pt,
  source: string,
  radiusM = 10,
): Promise<TakeoffSurrounding> {
  const dLat = radiusM / 111_320;
  const cosLat = Math.max(0.01, Math.abs(Math.cos((takeoff.lat * Math.PI) / 180)));
  const dLng = radiusM / (111_320 * cosLat);
  const pts: Pt[] = [
    takeoff,
    { lng: takeoff.lng, lat: takeoff.lat + dLat },
    { lng: takeoff.lng, lat: takeoff.lat - dLat },
    { lng: takeoff.lng + dLng, lat: takeoff.lat },
    { lng: takeoff.lng - dLng, lat: takeoff.lat },
  ];
  const elevs = await fetchOnlineElevation(pts, source);
  const center = elevs[0];
  if (center === null || center === undefined) {
    throw new Error("Gagal membaca elevasi pusat");
  }
  const samples = elevs.filter((v): v is number => v !== null);
  return calculateTakeoffSurroundingFromSamples(center, samples, radiusM);
}

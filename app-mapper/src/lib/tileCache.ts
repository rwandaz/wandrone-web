import {
  ESRI_SATELLITE_URL,
  GOOGLE_HYBRID_URL,
  GOOGLE_SATELLITE_URL,
  OSM_URL,
} from "../engine/drones";

export type BaseMapId = "googleHybrid" | "googleSatellite" | "sat" | "osm";

const DB_NAME = "wandrone_offline_tiles_v1";
const STORE_NAME = "tiles";
const REGIONS_STORE = "regions";
const DB_VERSION = 2;

export const MAX_AUTO_CACHE_BYTES = 800 * 1024 * 1024;

export interface TileRecord {
  key: string;
  blob: Blob;
  size: number;
  timestamp: number;
  source?: "auto" | "manual";
  lastAccessed?: number;
}

export interface OfflineRegionBounds {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
}

export interface OfflineRegionRecord {
  id: string;
  name: string;
  base: "sat" | "osm";
  bounds: OfflineRegionBounds;
  polygon?: { lat: number; lng: number }[];
  minZoom: number;
  maxZoom: number;
  tileKeys: string[];
  tileCount: number;
  bytes: number;
  createdAt: number;
}

export interface TileCacheStats {
  count: number;
  bytes: number;
  autoCount: number;
  autoBytes: number;
  manualCount: number;
  manualBytes: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openTileDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB tidak tersedia"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(REGIONS_STORE)) {
        db.createObjectStore(REGIONS_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

export function buildTileKey(base: BaseMapId, z: number, x: number, y: number): string {
  return `${base}_${z}_${x}_${y}`;
}

export function buildTileUrl(base: BaseMapId, z: number, x: number, y: number): string {
  if (base === "googleHybrid") {
    return GOOGLE_HYBRID_URL
      .replace("{z}", String(z))
      .replace("{y}", String(y))
      .replace("{x}", String(x));
  }
  if (base === "googleSatellite") {
    return GOOGLE_SATELLITE_URL
      .replace("{z}", String(z))
      .replace("{y}", String(y))
      .replace("{x}", String(x));
  }
  if (base === "sat") {
    return ESRI_SATELLITE_URL
      .replace("{z}", String(z))
      .replace("{y}", String(y))
      .replace("{x}", String(x));
  }
  const subdomains = ["a", "b", "c"];
  const s = subdomains[Math.abs(x + y) % subdomains.length];
  return OSM_URL.replace("{s}", s)
    .replace("{z}", String(z))
    .replace("{x}", String(x))
    .replace("{y}", String(y));
}

export async function getTileFromCache(key: string): Promise<Blob | null> {
  try {
    const db = await openTileDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as TileRecord | undefined)?.blob ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function putTileInCache(
  key: string,
  blob: Blob,
  source: "auto" | "manual" = "auto",
): Promise<void> {
  try {
    const db = await openTileDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({
        key,
        blob,
        size: blob.size,
        timestamp: Date.now(),
        source,
        lastAccessed: Date.now(),
      } satisfies TileRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function getOfflineRegions(): Promise<OfflineRegionRecord[]> {
  try {
    const db = await openTileDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(REGIONS_STORE, "readonly");
      const req = tx.objectStore(REGIONS_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as OfflineRegionRecord[]) || [];
        rows.sort((a, b) => b.createdAt - a.createdAt);
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function getTileCacheStats(): Promise<TileCacheStats> {
  try {
    const db = await openTileDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).openCursor();
      let count = 0;
      let bytes = 0;
      let autoCount = 0;
      let autoBytes = 0;
      let manualCount = 0;
      let manualBytes = 0;
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const r = cursor.value as TileRecord;
          count++;
          bytes += r.size || 0;
          if (r.source === "manual") {
            manualCount++;
            manualBytes += r.size || 0;
          } else {
            autoCount++;
            autoBytes += r.size || 0;
          }
          cursor.continue();
        } else {
          resolve({ count, bytes, autoCount, autoBytes, manualCount, manualBytes });
        }
      };
      req.onerror = () =>
        resolve({ count: 0, bytes: 0, autoCount: 0, autoBytes: 0, manualCount: 0, manualBytes: 0 });
    });
  } catch {
    return { count: 0, bytes: 0, autoCount: 0, autoBytes: 0, manualCount: 0, manualBytes: 0 };
  }
}

export function enumerateTilesForBounds(
  bounds: OfflineRegionBounds,
  minZoom: number,
  maxZoom: number,
): Array<{ z: number; x: number; y: number }> {
  const tiles: Array<{ z: number; x: number; y: number }> = [];
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const lng2tile = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
  const lat2tile = (lat: number, z: number) =>
    Math.floor(
      ((1 - Math.log(Math.tan(toRad(lat)) + 1 / Math.cos(toRad(lat))) / Math.PI) / 2) *
        2 ** z,
    );

  for (let z = minZoom; z <= maxZoom; z++) {
    const minX = Math.max(0, lng2tile(bounds.minLng, z));
    const maxX = Math.min(2 ** z - 1, lng2tile(bounds.maxLng, z));
    const minY = Math.max(0, lat2tile(bounds.maxLat, z));
    const maxY = Math.min(2 ** z - 1, lat2tile(bounds.minLat, z));
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        tiles.push({ z, x, y });
      }
    }
  }
  return tiles;
}

export async function downloadTilesForRegion(params: {
  name: string;
  base: "sat" | "osm";
  bounds: OfflineRegionBounds;
  polygon?: { lat: number; lng: number }[];
  minZoom: number;
  maxZoom: number;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}): Promise<OfflineRegionRecord> {
  const coords = enumerateTilesForBounds(params.bounds, params.minZoom, params.maxZoom);
  const tileKeys: string[] = [];
  let totalBytes = 0;

  for (let i = 0; i < coords.length; i++) {
    if (params.signal?.aborted) break;
    const { z, x, y } = coords[i];
    const key = buildTileKey(params.base, z, x, y);
    let blob = await getTileFromCache(key);
    if (!blob) {
      const resp = await fetch(buildTileUrl(params.base, z, x, y), {
        signal: params.signal,
      });
      if (resp.ok) {
        blob = await resp.blob();
        await putTileInCache(key, blob, "manual");
      }
    }
    if (blob) {
      tileKeys.push(key);
      totalBytes += blob.size;
    }
    params.onProgress?.(i + 1, coords.length);
  }

  const record: OfflineRegionRecord = {
    id: `reg_${Date.now()}`,
    name: params.name.trim() || "Area Offline",
    base: params.base,
    bounds: params.bounds,
    polygon: params.polygon,
    minZoom: params.minZoom,
    maxZoom: params.maxZoom,
    tileKeys,
    tileCount: tileKeys.length,
    bytes: totalBytes,
    createdAt: Date.now(),
  };

  const db = await openTileDb();
  await new Promise<void>((resolve) => {
    const tx = db.transaction(REGIONS_STORE, "readwrite");
    tx.objectStore(REGIONS_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });

  return record;
}

export async function deleteOfflineRegion(regionId: string): Promise<void> {
  const db = await openTileDb();
  const region = await new Promise<OfflineRegionRecord | undefined>((resolve) => {
    const tx = db.transaction(REGIONS_STORE, "readonly");
    const req = tx.objectStore(REGIONS_STORE).get(regionId);
    req.onsuccess = () => resolve(req.result as OfflineRegionRecord | undefined);
    req.onerror = () => resolve(undefined);
  });

  await new Promise<void>((resolve) => {
    const tx = db.transaction(
      region ? [REGIONS_STORE, STORE_NAME] : [REGIONS_STORE],
      "readwrite",
    );
    tx.objectStore(REGIONS_STORE).delete(regionId);
    if (region) {
      const tileStore = tx.objectStore(STORE_NAME);
      for (const k of region.tileKeys) tileStore.delete(k);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function clearTileCache(): Promise<void> {
  const db = await openTileDb();
  await new Promise<void>((resolve) => {
    const tx = db.transaction([STORE_NAME, REGIONS_STORE], "readwrite");
    tx.objectStore(STORE_NAME).clear();
    tx.objectStore(REGIONS_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

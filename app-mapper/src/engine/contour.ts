import type { ContourLine, Pt } from "../types";
import { fetchOnlineElevation, openLazyGeoTiff, type LazyGeoTiff } from "./dem";

interface ContourSegment {
  a: Pt;
  b: Pt;
}

function computeBufferedBounds(boundary: Pt[], bufferM: number) {
  let minLat = boundary[0].lat;
  let maxLat = boundary[0].lat;
  let minLng = boundary[0].lng;
  let maxLng = boundary[0].lng;

  for (const p of boundary) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const latBuffer = bufferM / 111_320;
  const cosLat = Math.max(0.01, Math.min(1, Math.abs(Math.cos((minLat * Math.PI) / 180))));
  const lngBuffer = bufferM / (111_320 * cosLat);

  return {
    minLat: minLat - latBuffer,
    maxLat: maxLat + latBuffer,
    minLng: minLng - lngBuffer,
    maxLng: maxLng + lngBuffer,
  };
}

function chainSegments(remaining: ContourSegment[]): Pt[][] {
  const lines: Pt[][] = [];
  const EPSILON = 0.0001;

  while (remaining.length > 0) {
    const firstSeg = remaining.pop()!;
    const polyline: Pt[] = [firstSeg.a, firstSeg.b];
    let expanded = true;

    while (expanded) {
      expanded = false;
      for (let i = 0; i < remaining.length; i++) {
        const seg = remaining[i];
        const pLast = polyline[polyline.length - 1];
        const pFirst = polyline[0];

        if (Math.abs(pLast.lat - seg.a.lat) < EPSILON && Math.abs(pLast.lng - seg.a.lng) < EPSILON) {
          polyline.push(seg.b);
          remaining.splice(i, 1);
          expanded = true;
          break;
        }
        if (Math.abs(pLast.lat - seg.b.lat) < EPSILON && Math.abs(pLast.lng - seg.b.lng) < EPSILON) {
          polyline.push(seg.a);
          remaining.splice(i, 1);
          expanded = true;
          break;
        }
        if (Math.abs(pFirst.lat - seg.b.lat) < EPSILON && Math.abs(pFirst.lng - seg.b.lng) < EPSILON) {
          polyline.unshift(seg.a);
          remaining.splice(i, 1);
          expanded = true;
          break;
        }
        if (Math.abs(pFirst.lat - seg.a.lat) < EPSILON && Math.abs(pFirst.lng - seg.a.lng) < EPSILON) {
          polyline.unshift(seg.b);
          remaining.splice(i, 1);
          expanded = true;
          break;
        }
      }
    }

    if (polyline.length >= 2) {
      lines.push(polyline);
    }
  }

  return lines;
}

function generateContoursFromCoarse(
  coarseGrid: Array<Array<number | null>>,
  minLat: number,
  maxLat: number,
  minLng: number,
  maxLng: number,
  minElev: number | null,
  maxElev: number | null,
  sampleRows: number,
  sampleCols: number,
): ContourLine[] {
  if (minElev === null || maxElev === null || maxElev - minElev < 0.4) {
    return [];
  }

  const TARGET_ROWS = 24;
  const TARGET_COLS = 24;
  const dLat = (maxLat - minLat) / (TARGET_ROWS - 1);
  const dLng = (maxLng - minLng) / (TARGET_COLS - 1);

  const grid: number[][] = Array.from({ length: TARGET_ROWS }, () =>
    new Array<number>(TARGET_COLS).fill(minElev),
  );

  for (let r = 0; r < TARGET_ROWS; r++) {
    const rFrac = (r / (TARGET_ROWS - 1)) * (sampleRows - 1);
    const r0 = Math.min(sampleRows - 1, Math.floor(rFrac));
    const r1 = Math.min(sampleRows - 1, r0 + 1);
    const dr = rFrac - r0;

    for (let c = 0; c < TARGET_COLS; c++) {
      const cFrac = (c / (TARGET_COLS - 1)) * (sampleCols - 1);
      const c0 = Math.min(sampleCols - 1, Math.floor(cFrac));
      const c1 = Math.min(sampleCols - 1, c0 + 1);
      const dc = cFrac - c0;

      const v00 = coarseGrid[r0][c0] ?? minElev;
      const v01 = coarseGrid[r0][c1] ?? minElev;
      const v10 = coarseGrid[r1][c0] ?? minElev;
      const v11 = coarseGrid[r1][c1] ?? minElev;

      const vTop = v00 * (1 - dc) + v01 * dc;
      const vBottom = v10 * (1 - dc) + v11 * dc;
      grid[r][c] = vTop * (1 - dr) + vBottom * dr;
    }
  }

  const span = maxElev - minElev;
  const step =
    span <= 3 ? 0.5 : span <= 15 ? 1 : span <= 40 ? 2 : span <= 100 ? 5 : span <= 250 ? 10 : span <= 500 ? 20 : 50;

  const majorInterval = step * 5;
  const startLevel = Math.ceil(minElev / step) * step;
  const endLevel = Math.floor(maxElev / step) * step;

  const contourLines: ContourLine[] = [];
  for (let level = startLevel; level <= endLevel + 1e-6; level += step) {
    const segments: ContourSegment[] = [];

    for (let r = 0; r < TARGET_ROWS - 1; r++) {
      const latTop = maxLat - r * dLat;
      const latBottom = maxLat - (r + 1) * dLat;

      for (let c = 0; c < TARGET_COLS - 1; c++) {
        const lngLeft = minLng + c * dLng;
        const lngRight = minLng + (c + 1) * dLng;

        const tl = grid[r][c];
        const tr = grid[r][c + 1];
        const br = grid[r + 1][c + 1];
        const bl = grid[r + 1][c];

        let cellCode = 0;
        if (tl >= level) cellCode |= 8;
        if (tr >= level) cellCode |= 4;
        if (br >= level) cellCode |= 2;
        if (bl >= level) cellCode |= 1;

        if (cellCode === 0 || cellCode === 15) continue;

        const topPt = (): Pt => {
          const t = Math.abs(tr - tl) > 1e-9 ? (level - tl) / (tr - tl) : 0.5;
          return { lng: lngLeft + t * (lngRight - lngLeft), lat: latTop };
        };
        const rightPt = (): Pt => {
          const t = Math.abs(br - tr) > 1e-9 ? (level - tr) / (br - tr) : 0.5;
          return { lng: lngRight, lat: latTop + t * (latBottom - latTop) };
        };
        const bottomPt = (): Pt => {
          const t = Math.abs(br - bl) > 1e-9 ? (level - bl) / (br - bl) : 0.5;
          return { lng: lngLeft + t * (lngRight - lngLeft), lat: latBottom };
        };
        const leftPt = (): Pt => {
          const t = Math.abs(bl - tl) > 1e-9 ? (level - tl) / (bl - tl) : 0.5;
          return { lng: lngLeft, lat: latTop + t * (latBottom - latTop) };
        };

        switch (cellCode) {
          case 1:
          case 14:
            segments.push({ a: leftPt(), b: bottomPt() });
            break;
          case 2:
          case 13:
            segments.push({ a: bottomPt(), b: rightPt() });
            break;
          case 3:
          case 12:
            segments.push({ a: leftPt(), b: rightPt() });
            break;
          case 4:
          case 11:
            segments.push({ a: topPt(), b: rightPt() });
            break;
          case 5:
            segments.push({ a: topPt(), b: rightPt() });
            segments.push({ a: leftPt(), b: bottomPt() });
            break;
          case 6:
          case 9:
            segments.push({ a: topPt(), b: bottomPt() });
            break;
          case 7:
          case 8:
            segments.push({ a: topPt(), b: leftPt() });
            break;
          case 10:
            segments.push({ a: topPt(), b: leftPt() });
            segments.push({ a: bottomPt(), b: rightPt() });
            break;
        }
      }
    }

    if (segments.length > 0) {
      const mod = Math.abs(level % majorInterval);
      const isMajor = mod < 1e-4 || Math.abs(majorInterval - mod) < 1e-4;
      const chained = chainSegments(segments);
      for (const points of chained) {
        if (points.length >= 2) {
          contourLines.push({
            elevation: Math.round(level * 10) / 10,
            points,
            is_major: isMajor,
          });
        }
      }
    }
  }

  return contourLines;
}

export function generateContourLinesFromGrid(
  boundary: Pt[],
  coarseGrid: Array<Array<number | null>>,
): ContourLine[] {
  if (boundary.length < 2 || coarseGrid.length === 0 || coarseGrid[0].length === 0) {
    return [];
  }
  const { minLat, maxLat, minLng, maxLng } = computeBufferedBounds(boundary, 80);
  const sampleRows = coarseGrid.length;
  const sampleCols = coarseGrid[0].length;

  let minElev: number | null = null;
  let maxElev: number | null = null;
  for (const row of coarseGrid) {
    for (const val of row) {
      if (val !== null && Number.isFinite(val)) {
        minElev = minElev === null ? val : Math.min(minElev, val);
        maxElev = maxElev === null ? val : Math.max(maxElev, val);
      }
    }
  }

  return generateContoursFromCoarse(
    coarseGrid,
    minLat,
    maxLat,
    minLng,
    maxLng,
    minElev,
    maxElev,
    sampleRows,
    sampleCols,
  );
}

export async function generateContourLinesLocal(
  files: Array<{ name: string; buffer: ArrayBuffer }>,
  boundary: Pt[],
  gridResolution = 24,
): Promise<ContourLine[]> {
  if (boundary.length < 2 || files.length === 0) return [];
  const tiffs: LazyGeoTiff[] = await Promise.all(
    files.map((f) => openLazyGeoTiff(f.name, f.buffer)),
  );
  const { minLat, maxLat, minLng, maxLng } = computeBufferedBounds(boundary, 80);
  const sampleRows = Math.max(12, Math.min(48, gridResolution));
  const sampleCols = sampleRows;
  const dLat = (maxLat - minLat) / (sampleRows - 1);
  const dLng = (maxLng - minLng) / (sampleCols - 1);

  const coarseGrid: Array<Array<number | null>> = Array.from({ length: sampleRows }, () =>
    new Array<number | null>(sampleCols).fill(null),
  );
  let minElev: number | null = null;
  let maxElev: number | null = null;

  for (let r = 0; r < sampleRows; r++) {
    const lat = maxLat - r * dLat;
    for (let c = 0; c < sampleCols; c++) {
      const lng = minLng + c * dLng;
      for (const t of tiffs) {
        const elev = await t.sample(lng, lat);
        if (elev !== null) {
          coarseGrid[r][c] = elev;
          minElev = minElev === null ? elev : Math.min(minElev, elev);
          maxElev = maxElev === null ? elev : Math.max(maxElev, elev);
          break;
        }
      }
    }
  }

  return generateContoursFromCoarse(
    coarseGrid,
    minLat,
    maxLat,
    minLng,
    maxLng,
    minElev,
    maxElev,
    sampleRows,
    sampleCols,
  );
}

export async function generateContourLinesOnline(
  boundary: Pt[],
  source: string,
  gridResolution = 20,
): Promise<ContourLine[]> {
  if (boundary.length < 2) return [];
  const res = Math.max(12, Math.min(28, gridResolution));
  const { minLat, maxLat, minLng, maxLng } = computeBufferedBounds(boundary, 80);
  const dLat = (maxLat - minLat) / (res - 1);
  const dLng = (maxLng - minLng) / (res - 1);

  const allQueries: Pt[] = [];
  for (let r = 0; r < res; r++) {
    const lat = maxLat - r * dLat;
    for (let c = 0; c < res; c++) {
      allQueries.push({ lng: minLng + c * dLng, lat });
    }
  }

  const elevations: Array<number | null> = [];
  for (let i = 0; i < allQueries.length; i += 80) {
    const chunk = allQueries.slice(i, i + 80);
    try {
      const vals = await fetchOnlineElevation(chunk, source);
      elevations.push(...vals);
    } catch {
      elevations.push(...new Array<null>(chunk.length).fill(null));
    }
  }

  const coarseGrid: Array<Array<number | null>> = [];
  for (let r = 0; r < res; r++) {
    const row: Array<number | null> = [];
    for (let c = 0; c < res; c++) {
      row.push(elevations[r * res + c] ?? null);
    }
    coarseGrid.push(row);
  }

  return generateContourLinesFromGrid(boundary, coarseGrid);
}

export interface ParsedCoordinate {
  lat: number;
  lon: number;
  formatted: string;
  display: string;
  utm?: string;
}

export interface UtmCoordinate {
  zoneNumber: number;
  zoneLetter: string;
  hemisphere: "N" | "S";
  easting: number;
  northing: number;
  formatted: string;
}

const WGS84_A = 6378137.0;
const WGS84_ECC_SQ = 0.00669437999014;
const UTM_K0 = 0.9996;

function getUtmLetterDesignator(lat: number): string {
  if (lat <= 84 && lat >= 72) return "X";
  if (lat < 72 && lat >= 64) return "W";
  if (lat < 64 && lat >= 56) return "V";
  if (lat < 56 && lat >= 48) return "U";
  if (lat < 48 && lat >= 40) return "T";
  if (lat < 40 && lat >= 32) return "S";
  if (lat < 32 && lat >= 24) return "R";
  if (lat < 24 && lat >= 16) return "Q";
  if (lat < 16 && lat >= 8) return "P";
  if (lat < 8 && lat >= 0) return "N";
  if (lat < 0 && lat >= -8) return "M";
  if (lat < -8 && lat >= -16) return "L";
  if (lat < -16 && lat >= -24) return "K";
  if (lat < -24 && lat >= -32) return "J";
  if (lat < -32 && lat >= -40) return "H";
  if (lat < -40 && lat >= -48) return "G";
  if (lat < -48 && lat >= -56) return "F";
  if (lat < -56 && lat >= -64) return "E";
  if (lat < -64 && lat >= -72) return "D";
  if (lat < -72 && lat >= -80) return "C";
  return lat >= 0 ? "N" : "S";
}

export function latLonToUtm(lat: number, lon: number): UtmCoordinate {
  const latRad = (lat * Math.PI) / 180;
  const lonTemp = lon - Math.floor((lon + 180) / 360) * 360;
  const zoneNumber = Math.floor((lonTemp + 180) / 6) + 1;
  const lonOrigin = (zoneNumber - 1) * 6 - 180 + 3;
  const lonOriginRad = (lonOrigin * Math.PI) / 180;

  const eccPrimeSquared = WGS84_ECC_SQ / (1 - WGS84_ECC_SQ);
  const N = WGS84_A / Math.sqrt(1 - WGS84_ECC_SQ * Math.sin(latRad) ** 2);
  const T = Math.tan(latRad) ** 2;
  const C = eccPrimeSquared * Math.cos(latRad) ** 2;
  const A = Math.cos(latRad) * ((lonTemp * Math.PI) / 180 - lonOriginRad);

  const M =
    WGS84_A *
    ((1 - WGS84_ECC_SQ / 4 - (3 * WGS84_ECC_SQ ** 2) / 64 - (5 * WGS84_ECC_SQ ** 3) / 256) *
      latRad -
      ((3 * WGS84_ECC_SQ) / 8 + (3 * WGS84_ECC_SQ ** 2) / 32 + (45 * WGS84_ECC_SQ ** 3) / 1024) *
        Math.sin(2 * latRad) +
      ((15 * WGS84_ECC_SQ ** 2) / 256 + (45 * WGS84_ECC_SQ ** 3) / 1024) * Math.sin(4 * latRad) -
      ((35 * WGS84_ECC_SQ ** 3) / 3072) * Math.sin(6 * latRad));

  const easting =
    UTM_K0 *
      N *
      (A +
        ((1 - T + C) * A ** 3) / 6 +
        ((5 - 18 * T + T ** 2 + 72 * C - 58 * eccPrimeSquared) * A ** 5) / 120) +
    500_000.0;

  let northing =
    UTM_K0 *
    (M +
      N *
        Math.tan(latRad) *
        (A ** 2 / 2 +
          ((5 - T + 9 * C + 4 * C ** 2) * A ** 4) / 24 +
          ((61 - 58 * T + T ** 2 + 600 * C - 330 * eccPrimeSquared) * A ** 6) / 720));

  const hemisphere: "N" | "S" = lat < 0 ? "S" : "N";
  if (lat < 0) northing += 10_000_000.0;

  const eastRound = Math.round(easting * 10) / 10;
  const northRound = Math.round(northing * 10) / 10;
  return {
    zoneNumber,
    zoneLetter: getUtmLetterDesignator(lat),
    hemisphere,
    easting: eastRound,
    northing: northRound,
    formatted: `${zoneNumber}${hemisphere} ${eastRound.toFixed(1)}mE ${northRound.toFixed(1)}mN`,
  };
}

export function utmToLatLon(
  zoneNumber: number,
  hemisphere: "N" | "S",
  easting: number,
  northing: number,
): { lat: number; lon: number } | null {
  if (zoneNumber < 1 || zoneNumber > 60 || easting < 100000 || easting > 999999 || northing < 0 || northing > 10_000_000) {
    return null;
  }
  const x = easting - 500_000.0;
  const y = hemisphere === "S" ? northing - 10_000_000.0 : northing;
  const eccPrimeSquared = WGS84_ECC_SQ / (1 - WGS84_ECC_SQ);
  const e1 = (1 - Math.sqrt(1 - WGS84_ECC_SQ)) / (1 + Math.sqrt(1 - WGS84_ECC_SQ));

  const M = y / UTM_K0;
  const mu =
    M /
    (WGS84_A * (1 - WGS84_ECC_SQ / 4 - (3 * WGS84_ECC_SQ ** 2) / 64 - (5 * WGS84_ECC_SQ ** 3) / 256));

  const phi1Rad =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);

  const N1 = WGS84_A / Math.sqrt(1 - WGS84_ECC_SQ * Math.sin(phi1Rad) ** 2);
  const T1 = Math.tan(phi1Rad) ** 2;
  const C1 = eccPrimeSquared * Math.cos(phi1Rad) ** 2;
  const R1 = (WGS84_A * (1 - WGS84_ECC_SQ)) / (1 - WGS84_ECC_SQ * Math.sin(phi1Rad) ** 2) ** 1.5;
  const D = x / (N1 * UTM_K0);

  const latRad =
    phi1Rad -
    ((N1 * Math.tan(phi1Rad)) / R1) *
      (D ** 2 / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * eccPrimeSquared) * D ** 4) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * eccPrimeSquared - 3 * C1 ** 2) * D ** 6) / 720);

  const lonOrigin = (zoneNumber - 1) * 6 - 180 + 3;
  const lonRad =
    (D -
      ((1 + 2 * T1 + C1) * D ** 3) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * eccPrimeSquared + 24 * T1 ** 2) * D ** 5) / 120) /
    Math.cos(phi1Rad);

  const lat = (latRad * 180) / Math.PI;
  const lon = lonOrigin + (lonRad * 180) / Math.PI;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90) return null;
  return { lat, lon };
}

export function formatCoordinate(lat: number, lon: number): string {
  const latStr = lat >= 0 ? `${lat.toFixed(6)}°N` : `${Math.abs(lat).toFixed(6)}°S`;
  const lonStr = lon >= 0 ? `${lon.toFixed(6)}°E` : `${Math.abs(lon).toFixed(6)}°W`;
  return `${latStr}, ${lonStr}`;
}

function sanitize(rawLat: number, rawLon: number): ParsedCoordinate | null {
  let lat = rawLat;
  let lon = rawLon;
  if ((lat < -90 || lat > 90) && lon >= -90 && lon <= 90) {
    [lat, lon] = [lon, lat];
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return null;
  }
  const cleanLat = Number(lat.toFixed(6));
  const cleanLon = Number(lon.toFixed(6));
  const utm = latLonToUtm(cleanLat, cleanLon);
  return {
    lat: cleanLat,
    lon: cleanLon,
    formatted: formatCoordinate(cleanLat, cleanLon),
    display: `${cleanLat}, ${cleanLon}`,
    utm: utm.formatted,
  };
}

function parseUtmString(raw: string): ParsedCoordinate | null {
  const zoneMatch = raw.match(/\b(\d{1,2})\s*([C-HJ-NP-X]|[NS])\b/i);
  if (!zoneMatch) return null;
  const zoneNumber = parseInt(zoneMatch[1], 10);
  if (zoneNumber < 1 || zoneNumber > 60) return null;
  const letter = zoneMatch[2].toUpperCase();
  const hemisphere: "N" | "S" = letter === "S" || (letter >= "C" && letter <= "M") ? "S" : "N";

  const rest = raw.replace(zoneMatch[0], " ");
  const numMatches = [...rest.matchAll(/(\d{5,8}(?:\.\d+)?)/g)].map((m) => parseFloat(m[1]));
  if (numMatches.length < 2) return null;

  let easting = numMatches[0];
  let northing = numMatches[1];
  if (easting > 1_000_000 && northing >= 100_000 && northing < 1_000_000) {
    [easting, northing] = [northing, easting];
  }
  const conv = utmToLatLon(zoneNumber, hemisphere, easting, northing);
  return conv ? sanitize(conv.lat, conv.lon) : null;
}

export function parseCoordinates(input: string): ParsedCoordinate | null {
  if (!input || typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw) return null;

  const utmParsed = parseUtmString(raw);
  if (utmParsed) return utmParsed;

  const hasSymbols = /[°'′"″]/.test(raw) || /[NSEW]/i.test(raw);
  if (hasSymbols) {
    const dmsRegex =
      /([NSEW])?\s*(\d{1,3})[°\s]+(\d{1,2}(?:\.\d+)?)['′\s]*(?:(\d+(?:\.\d+)?)[″"\s]*)?([NSEW])?/gi;
    const matches = [...raw.matchAll(dmsRegex)];
    if (matches.length >= 2) {
      let lat: number | null = null;
      let lon: number | null = null;
      for (const m of matches.slice(0, 2)) {
        const dir = (m[1] || m[5] || "").toUpperCase();
        let val = parseFloat(m[2]) + (parseFloat(m[3]) || 0) / 60 + (parseFloat(m[4]) || 0) / 3600;
        if (dir === "S" || dir === "W") val = -val;
        if (dir === "N" || dir === "S") lat = val;
        else if (dir === "E" || dir === "W") lon = val;
        else if (lat === null) lat = val;
        else if (lon === null) lon = val;
      }
      if (lat !== null && lon !== null) return sanitize(lat, lon);
    }

    const cardRegex = /([NSEW])?\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?/gi;
    const cardMatches = [...raw.matchAll(cardRegex)].filter(
      (m) => m[0].trim().length > 0 && !Number.isNaN(parseFloat(m[2])),
    );
    if (cardMatches.length >= 2) {
      let lat: number | null = null;
      let lon: number | null = null;
      for (const m of cardMatches.slice(0, 2)) {
        const dir = (m[1] || m[3] || "").toUpperCase();
        let val = parseFloat(m[2]);
        if (dir === "S" || dir === "W") val = -Math.abs(val);
        if (dir === "N" || dir === "E") val = Math.abs(val);
        if (dir === "N" || dir === "S") lat = val;
        else if (dir === "E" || dir === "W") lon = val;
        else if (lat === null) lat = val;
        else if (lon === null) lon = val;
      }
      if (lat !== null && lon !== null) return sanitize(lat, lon);
    }
  }

  const clean = raw
    .replace(/(?:latitude|lat|longitude|lon|lng)[:\s=]*/gi, " ")
    .replace(/[,;:/|]+/g, " ")
    .replace(/[^\d.+-]/g, " ")
    .trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 2) {
    const p0 = parseFloat(parts[0]);
    const p1 = parseFloat(parts[1]);
    if (!Number.isNaN(p0) && !Number.isNaN(p1)) return sanitize(p0, p1);
  }
  return null;
}

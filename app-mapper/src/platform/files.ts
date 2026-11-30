import type { Pt, Waypoint } from "../types";

const INVALID_FILE_CHARS = /[\\/:*?"<>|]/g;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function safeFileStem(value: string): string {
  const printable = Array.from(value, (c) => (c.charCodeAt(0) < 32 ? "-" : c)).join("");
  const cleaned = printable
    .replace(INVALID_FILE_CHARS, "-")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .trim()
    .slice(0, 80);
  if (!cleaned || WINDOWS_RESERVED.test(cleaned)) return "Misi_Pemetaan";
  return cleaned;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildKml(name: string, polygon: Pt[], waypoints?: Waypoint[]): string {
  if (polygon.length < 3 && (!waypoints || waypoints.length < 2)) {
    throw new Error("Area KML memerlukan minimal 3 titik atau 2 waypoint");
  }
  let polygonXml = "";
  if (polygon.length >= 3) {
    const ring = [...polygon, polygon[0]];
    const coords = ring.map((p) => `${p.lng},${p.lat},0`).join(" ");
    polygonXml = `    <Placemark>
      <name>Area</name>
      <Polygon>
        <outerBoundaryIs>
          <LinearRing>
            <coordinates>${coords}</coordinates>
          </LinearRing>
        </outerBoundaryIs>
      </Polygon>
    </Placemark>\n`;
  }
  let routeXml = "";
  if (waypoints && waypoints.length > 0) {
    const coords = waypoints.map((w) => `${w.lng},${w.lat},${w.alt ?? 60}`).join(" ");
    routeXml = `    <Placemark>
      <name>Rute Waypoint</name>
      <LineString>
        <altitudeMode>relativeToGround</altitudeMode>
        <coordinates>${coords}</coordinates>
      </LineString>
    </Placemark>\n`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(name)}</name>
${polygonXml}${routeXml}  </Document>
</kml>\n`;
}

export function parseKml(content: string): Pt[] {
  const match = content.match(/<coordinates(?:\s[^>]*)?>([\s\S]*?)<\/coordinates>/i);
  if (!match) throw new Error("KML tidak memiliki elemen coordinates");
  const points = match[1]
    .trim()
    .split(/\s+/)
    .map((token) => token.split(",").map(Number))
    .filter(
      (coords) =>
        coords.length >= 2 &&
        Number.isFinite(coords[0]) &&
        Number.isFinite(coords[1]) &&
        coords[0] >= -180 &&
        coords[0] <= 180 &&
        coords[1] >= -90 &&
        coords[1] <= 90,
    )
    .map(([lng, lat]) => ({ lng, lat }));

  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (first.lng === last.lng && first.lat === last.lat) points.pop();
  }
  if (points.length < 3) {
    throw new Error("KML tidak memiliki polygon minimal 3 titik");
  }
  return points;
}

export function triggerBrowserDownload(filename: string, data: BlobPart, mimeType: string): void {
  const blob = new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function saveBinaryFileBrowser(
  suggestedName: string,
  bytes: Uint8Array,
  mimeType = "application/octet-stream",
  extension = ".kmz",
): Promise<boolean> {
  const w = window as unknown as {
    showSaveFilePicker?: (opts: unknown) => Promise<{
      createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
    }>;
  };

  if (typeof w.showSaveFilePicker === "function") {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName,
        types: [
          {
            description: "File Misi WanDrone",
            accept: { [mimeType]: [extension] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(new Blob([bytes.slice()], { type: mimeType }));
      await writable.close();
      return true;
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return false;
    }
  }
  triggerBrowserDownload(suggestedName, bytes.slice(), mimeType);
  return true;
}

export async function saveTextFileBrowser(
  suggestedName: string,
  text: string,
  mimeType = "text/plain;charset=utf-8",
  extension = ".json",
): Promise<boolean> {
  const bytes = new TextEncoder().encode(text);
  return saveBinaryFileBrowser(suggestedName, bytes, mimeType, extension);
}

export interface PickedFile {
  name: string;
  buffer: ArrayBuffer;
  text: () => string;
}

export function pickFilesFromBrowser(accept: string, multiple = false): Promise<PickedFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = "none";

    const cleanup = () => {
      if (input.parentNode) input.parentNode.removeChild(input);
    };

    input.addEventListener("change", async () => {
      const list = Array.from(input.files ?? []);
      cleanup();
      const loaded = await Promise.all(
        list.map(async (file) => {
          const buffer = await file.arrayBuffer();
          return {
            name: file.name,
            buffer,
            text: () => new TextDecoder().decode(new Uint8Array(buffer)),
          };
        }),
      );
      resolve(loaded);
    });

    input.addEventListener("cancel", () => {
      cleanup();
      resolve([]);
    });

    document.body.appendChild(input);
    input.click();
  });
}

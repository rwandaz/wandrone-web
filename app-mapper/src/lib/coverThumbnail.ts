import JSZip from "jszip";
import logoUrl from "../assets/logo.png";
import { stripDroneAndPartSuffix } from "../engine/drones";

export const COVER_WIDTH = 640;
export const COVER_HEIGHT = 360;

let logoImage: HTMLImageElement | null = null;

function loadLogo(): HTMLImageElement {
  if (!logoImage) {
    logoImage = new Image();
    logoImage.src = logoUrl;
  }
  return logoImage;
}

export function drawCoverThumbnail(canvas: HTMLCanvasElement, missionName: string): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  const render = () => {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);

    const logo = loadLogo();
    if (logo.complete && logo.naturalWidth > 0) {
      const maxH = 175;
      const maxW = 460;
      let logoH = maxH;
      let logoW = (logo.naturalWidth / logo.naturalHeight) * logoH;
      if (logoW > maxW) {
        logoH = (maxW / logoW) * logoH;
        logoW = maxW;
      }
      ctx.drawImage(logo, (w - logoW) / 2, 28 + (maxH - logoH) / 2, logoW, logoH);
    } else {
      ctx.fillStyle = "#0F172A";
      ctx.beginPath();
      ctx.arc(w / 2, 115, 65, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = 'bold 36px "IBM Plex Sans", Arial, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("TW", w / 2, 115);
    }

    let displayName = (stripDroneAndPartSuffix(missionName) || "Waypoint Mission").trim();
    let fontSize = 42;
    ctx.font = `bold ${fontSize}px "IBM Plex Sans", Arial, sans-serif`;
    while (ctx.measureText(displayName).width > 560 && fontSize > 22) {
      fontSize -= 2;
      ctx.font = `bold ${fontSize}px "IBM Plex Sans", Arial, sans-serif`;
    }
    if (ctx.measureText(displayName).width > 580) {
      while (ctx.measureText(`${displayName}...`).width > 580 && displayName.length > 4) {
        displayName = displayName.slice(0, -1);
      }
      displayName += "...";
    }

    ctx.fillStyle = "#0F172A";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(displayName, w / 2, 285);
  };

  const logo = loadLogo();
  if (logo.complete) {
    render();
  } else {
    logo.onload = render;
    render();
  }
}

export function canvasToBytes(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number,
): Promise<Uint8Array | null> {
  if (typeof canvas.toBlob !== "function") return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), 500);
    try {
      canvas.toBlob(
        (blob) => {
          window.clearTimeout(timer);
          if (!blob) return resolve(null);
          blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf))).catch(() => resolve(null));
        },
        mimeType,
        quality,
      );
    } catch {
      window.clearTimeout(timer);
      resolve(null);
    }
  });
}

export async function generateCoverBytes(missionName: string): Promise<{
  pngBytes: Uint8Array;
  jpegBytes: Uint8Array;
} | null> {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = COVER_WIDTH;
  canvas.height = COVER_HEIGHT;
  if (!canvas.getContext("2d")) return null;
  drawCoverThumbnail(canvas, missionName);
  const [pngBytes, jpegBytes] = await Promise.all([
    canvasToBytes(canvas, "image/png"),
    canvasToBytes(canvas, "image/jpeg", 0.92),
  ]);
  if (!pngBytes || !jpegBytes) return null;
  return { pngBytes, jpegBytes };
}

export async function embedCoverIntoKmz(
  sourceBuffer: Uint8Array,
  name: string,
  pngBytes: Uint8Array,
  jpegBytes: Uint8Array,
): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(sourceBuffer);
  const safeName = name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  for (const kmlPath of ["wpmz/template.kml", "template.kml", "doc.kml"]) {
    const file = zip.file(kmlPath);
    if (file) {
      let kmlText = await file.async("text");
      if (/<name>[\s\S]*?<\/name>/.test(kmlText)) {
        kmlText = kmlText.replace(/<name>[\s\S]*?<\/name>/, `<name>${safeName}</name>`);
      } else {
        kmlText = kmlText.replace("<Document>", `<Document>\n  <name>${safeName}</name>`);
      }
      zip.file(kmlPath, kmlText);
      break;
    }
  }

  zip.file("res/template.png", pngBytes);
  zip.file("res/cover.png", pngBytes);
  zip.file("wpmz/template.png", pngBytes);
  zip.file("res/cover.jpg", jpegBytes);

  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

import {
  DEM_SOURCES,
  DRONES,
  FINISH_ACTIONS,
  HEADING_MODES,
  MISSION_PALETTE,
  RC_LOST_ACTIONS,
} from "../engine/drones";
import { haversineDistanceM } from "../engine/geo";
import { chunkWaypoints, getEffectiveSplitCuts } from "../engine/metrics";
import { splitOrbitWaypoints } from "../engine/orbit";
import { triggerBrowserDownload } from "../platform/files";
import type { AppState } from "../store/AppContext";
import type { Pt } from "../types";
import { latLonToUtm } from "./coords";
import { formatArea, formatDateTimeDMY, formatDistance, formatDuration } from "./format";

export async function renderMissionMapSnapshotDataUrl(
  state: AppState,
  activeSubMissionFilter: number | "all" = "all",
): Promise<string> {
  const width = 960;
  const height = 520;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#0A0E16";
  ctx.fillRect(0, 0, width, height);

  // Subtle cartographic grid backdrop
  ctx.strokeStyle = "rgba(45, 212, 191, 0.08)";
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  const boundary =
    state.drawMode === "corridor" && state.corridorPolygon.length >= 3
      ? state.corridorPolygon
      : state.drawMode === "orbit"
        ? state.corners
        : state.polygon;
  const allPts: Pt[] = [
    ...boundary,
    ...state.waypoints.map((w) => ({ lat: w.lat, lng: w.lng })),
    ...(state.takeoff ? [state.takeoff] : []),
  ];
  if (allPts.length < 2) return canvas.toDataURL("image/png");

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of allPts) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const latSpan = Math.max(1e-5, maxLat - minLat);
  const lngSpan = Math.max(1e-5, maxLng - minLng);
  const pad = 44;
  const drawW = width - pad * 2;
  const drawH = height - pad * 2;
  const cosLat = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const scale = Math.min(drawW / (lngSpan * cosLat), drawH / latSpan);

  const midLng = (minLng + maxLng) / 2;
  const midLat = (minLat + maxLat) / 2;
  const toCanvas = (p: Pt): [number, number] => [
    width / 2 + (p.lng - midLng) * cosLat * scale,
    height / 2 - (p.lat - midLat) * scale,
  ];

  // Polygon / corridor envelope
  if (boundary.length >= 3) {
    ctx.beginPath();
    boundary.forEach((p, idx) => {
      const [cx, cy] = toCanvas(p);
      if (idx === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    ctx.closePath();
    ctx.fillStyle = "rgba(45, 212, 191, 0.14)";
    ctx.fill();
    ctx.strokeStyle = "#2DD4BF";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const cuts = getEffectiveSplitCuts({
    drawMode: state.drawMode,
    splitCount: state.splitCount,
    splitCutIndices: state.splitCutIndices,
    waypoints: state.waypoints,
    corners: state.corners,
    takeoff: state.takeoff,
    splitByTakeoff: state.splitByTakeoff,
  });
  const chunks =
    state.drawMode === "orbit"
      ? splitOrbitWaypoints(state.waypoints, state.params, state.splitCutIndices)
      : chunkWaypoints(state.waypoints, state.splitCount, cuts);

  chunks.forEach((chunk, idx) => {
    if (activeSubMissionFilter !== "all" && activeSubMissionFilter !== idx) return;
    if (chunk.length < 2) return;
    const color = MISSION_PALETTE[idx % MISSION_PALETTE.length];

    if (state.takeoff) {
      const [tx, ty] = toCanvas(state.takeoff);
      const [fx, fy] = toCanvas(chunk[0]);
      const [lx, ly] = toCanvas(chunk[chunk.length - 1]);
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = "#F97316";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(fx, fy);
      ctx.moveTo(lx, ly);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.restore();
    }

    ctx.beginPath();
    chunk.forEach((wp, wi) => {
      const [wx, wy] = toCanvas(wp);
      if (wi === 0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  });

  if (state.takeoff) {
    const [tx, ty] = toCanvas(state.takeoff);
    ctx.fillStyle = "#F97316";
    ctx.beginPath();
    ctx.arc(tx, ty, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  return canvas.toDataURL("image/png");
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function buildMissionReportHtml(
  state: AppState,
  activeSubMissionFilter: number | "all" = "all",
): Promise<string> {
  const snapshotUrl = await renderMissionMapSnapshotDataUrl(state, activeSubMissionFilter);
  const droneLabel = DRONES.find((d) => d.value === state.params.drone)?.label ?? state.params.drone;
  const finishLabel = FINISH_ACTIONS.find((f) => f.value === state.exportParams.finish_action)?.value ?? state.exportParams.finish_action;
  const rcLostLabel = RC_LOST_ACTIONS.find((f) => f.value === state.exportParams.rc_lost_action)?.value ?? state.exportParams.rc_lost_action;
  const headingLabel = HEADING_MODES.find((h) => h.value === state.exportParams.heading_mode)?.value ?? state.exportParams.heading_mode;
  const demLabel = DEM_SOURCES.find((d) => d.value === state.demSource)?.value ?? state.demSource;

  const cuts = getEffectiveSplitCuts({
    drawMode: state.drawMode,
    splitCount: state.splitCount,
    splitCutIndices: state.splitCutIndices,
    waypoints: state.waypoints,
    corners: state.corners,
    takeoff: state.takeoff,
    splitByTakeoff: state.splitByTakeoff,
  });
  const chunks =
    state.drawMode === "orbit"
      ? splitOrbitWaypoints(state.waypoints, state.params, state.splitCutIndices)
      : chunkWaypoints(state.waypoints, state.splitCount, cuts);

  const subMissionRows = chunks
    .map((chunk, idx) => {
      let surveyDist = 0;
      for (let i = 0; i < chunk.length - 1; i++) {
        surveyDist += haversineDistanceM(chunk[i], chunk[i + 1]);
      }
      const outDist = state.takeoff && chunk[0] ? haversineDistanceM(state.takeoff, chunk[0]) : 0;
      const retDist =
        state.takeoff && chunk[chunk.length - 1]
          ? haversineDistanceM(chunk[chunk.length - 1], state.takeoff)
          : 0;
      const photoCnt = chunk.filter((w) => w.isPhoto).length;
      return `<tr>
        <td>Sub-Misi ${idx + 1}</td>
        <td>${chunk.length} WP</td>
        <td>${formatDistance(outDist)}</td>
        <td>${formatDistance(surveyDist)}</td>
        <td>${formatDistance(retDist)}</td>
        <td>${photoCnt}</td>
      </tr>`;
    })
    .join("");

  const vertexRows = state.polygon
    .map((p, idx) => {
      const utm = latLonToUtm(p.lat, p.lng);
      return `<tr>
        <td>Titik ${idx + 1}</td>
        <td>${p.lat.toFixed(6)}</td>
        <td>${p.lng.toFixed(6)}</td>
        <td>${utm.formatted}</td>
      </tr>`;
    })
    .join("");

  const m = state.metrics;

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Laporan Misi — ${escapeHtml(state.missionName)}</title>
<style>
  body { font-family: "IBM Plex Sans", system-ui, sans-serif; color: #0f172a; margin: 28px; line-height: 1.5; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .meta { color: #475569; font-size: 12px; margin-bottom: 18px; }
  .grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 18px; }
  .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; }
  .card .lbl { font-size: 11px; text-transform: uppercase; color: #64748b; }
  .card .val { font-size: 16px; font-weight: 700; margin-top: 2px; font-family: "JetBrains Mono", monospace; }
  img.map { width: 100%; border-radius: 10px; border: 1px solid #cbd5e1; margin-bottom: 18px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; font-weight: 600; }
  h2 { font-size: 14px; margin: 16px 0 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
  <h1>Laporan Perencanaan Misi — ${escapeHtml(state.missionName)}</h1>
  <div class="meta">TW Mapper Web · Dibuat: ${formatDateTimeDMY(Date.now())} · Drone: ${escapeHtml(droneLabel)}</div>
  <div class="grid">
    <div class="card"><div class="lbl">Jarak Total</div><div class="val">${m ? formatDistance(m.dist) : "—"}</div></div>
    <div class="card"><div class="lbl">Est. Durasi</div><div class="val">${m ? formatDuration(m.time) : "—"}</div></div>
    <div class="card"><div class="lbl">Est. Baterai</div><div class="val">${m ? `${m.battery}x` : "—"}</div></div>
    <div class="card"><div class="lbl">Jumlah Foto</div><div class="val">${m ? m.photos : "—"}</div></div>
    <div class="card"><div class="lbl">Luas Area</div><div class="val">${m ? formatArea(m.area) : "—"}</div></div>
  </div>
  ${snapshotUrl ? `<img class="map" src="${snapshotUrl}" alt="Peta Jalur Terbang" />` : ""}
  <h2>Parameter Penerbangan & Keselamatan</h2>
  <table>
    <tbody>
      <tr><th>Ketinggian</th><td>${state.params.alt} m</td><th>Kecepatan</th><td>${state.exportParams.speed} m/s</td></tr>
      <tr><th>Overlap (Front / Side)</th><td>${state.params.front}% / ${state.params.side}%</td><th>Mode Trigger</th><td>${state.params.trigger_mode ?? "frontlap"}</td></tr>
      <tr><th>Finish / RC Lost</th><td>${finishLabel} / ${rcLostLabel}</td><th>Heading</th><td>${headingLabel}</td></tr>
      <tr><th>Follow Terrain</th><td>${state.followTerrain ? `Aktif (${demLabel})` : "Nonaktif"}</td><th>Titik Takeoff</th><td>${state.takeoff ? `${state.takeoff.lat.toFixed(6)}, ${state.takeoff.lng.toFixed(6)}` : "Belum ditentukan"}</td></tr>
    </tbody>
  </table>
  <h2>Ringkasan Sub-Misi (${chunks.length})</h2>
  <table>
    <thead><tr><th>Sub-Misi</th><th>Waypoint</th><th>Transit Pergi</th><th>Jalur Survei</th><th>Transit Pulang</th><th>Foto</th></tr></thead>
    <tbody>${subMissionRows}</tbody>
  </table>
  ${vertexRows ? `<h2>Koordinat Batas Area (WGS84 & UTM)</h2><table><thead><tr><th>Titik</th><th>Latitude</th><th>Longitude</th><th>UTM</th></tr></thead><tbody>${vertexRows}</tbody></table>` : ""}
</body>
</html>`;
}

export async function downloadMissionReportHtml(
  state: AppState,
  activeSubMissionFilter: number | "all" = "all",
): Promise<void> {
  const html = await buildMissionReportHtml(state, activeSubMissionFilter);
  const safeName = (state.missionName || "Misi_Pemetaan").replace(/[^\w\- ]+/g, "_");
  triggerBrowserDownload(`Laporan_${safeName}.html`, html, "text/html;charset=utf-8");
}

export async function printMissionReport(
  state: AppState,
  activeSubMissionFilter: number | "all" = "all",
): Promise<void> {
  const html = await buildMissionReportHtml(state, activeSubMissionFilter);
  const win = window.open("", "_blank", "noopener,noreferrer");
  if (!win) {
    await downloadMissionReportHtml(state, activeSubMissionFilter);
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  window.setTimeout(() => win.print(), 350);
}

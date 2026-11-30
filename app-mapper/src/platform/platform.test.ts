import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { latLonToUtm, parseCoordinates, utmToLatLon } from "../lib/coords";
import { formatArea, formatDistance, formatDuration } from "../lib/format";
import { buildMissionKmzFiles } from "../lib/kmzExport";
import { buildKml, parseKml, safeFileStem } from "./files";
import { queryLnaPermissionSafe } from "./companion";
import type { AppState } from "../store/AppContext";

describe("Browser platform, coordinates, KML & KMZ export", () => {
  it("parses decimal, DMS, cardinal, swapped lon/lat, and UTM coordinates", () => {
    const p1 = parseCoordinates("-6.175392, 106.827153");
    expect(p1?.lat).toBeCloseTo(-6.175392, 5);
    expect(p1?.lon).toBeCloseTo(106.827153, 5);

    const swapped = parseCoordinates("106.8272, -6.1754");
    expect(swapped?.lat).toBeCloseTo(-6.1754, 4);
    expect(swapped?.lon).toBeCloseTo(106.8272, 4);

    const dms = parseCoordinates(`6°10'31.4"S 106°49'37.8"E`);
    expect(dms?.lat).toBeCloseTo(-6.175389, 4);
    expect(dms?.lon).toBeCloseTo(106.827167, 4);

    const utm = latLonToUtm(-2.9909, 104.7565);
    const back = utmToLatLon(utm.zoneNumber, utm.hemisphere, utm.easting, utm.northing);
    expect(back?.lat).toBeCloseTo(-2.9909, 4);
    expect(back?.lon).toBeCloseTo(104.7565, 4);
  });

  it("round-trips KML polygon and sanitizes file stems", () => {
    const poly = [
      { lng: 104.75, lat: -2.99 },
      { lng: 104.76, lat: -2.99 },
      { lng: 104.76, lat: -2.98 },
    ];
    const kml = buildKml("Survey <Test>", poly);
    expect(kml).toContain("&lt;Test&gt;");
    const parsed = parseKml(kml);
    expect(parsed).toHaveLength(3);
    expect(parsed[0].lng).toBeCloseTo(104.75, 5);
    expect(safeFileStem("CON")).toBe("Misi_Pemetaan");
    expect(safeFileStem("Area / Jalan: 01")).toBe("Area - Jalan- 01");
  });

  it("formats distances, durations, and areas cleanly", () => {
    expect(formatDistance(450)).toBe("450 m");
    expect(formatDistance(1550)).toBe("1.55 km");
    expect(formatDuration(125)).toBe("2m 5d");
    expect(formatArea(0.5)).toBe("5000 m²");
    expect(formatArea(12.345)).toBe("12.35 ha");
  });

  it("safely checks LNA permission without crashing when unsupported", async () => {
    const state = await queryLnaPermissionSafe("loopback-network");
    expect(["granted", "prompt", "denied", "unknown"]).toContain(state);
  });

  it("builds split KMZ archives with embedded cover metadata", async () => {
    const fakeState = {
      missionName: "Kebun Sawit Blok A",
      drawMode: "poly",
      polygon: [
        { lng: 104.75, lat: -2.99 },
        { lng: 104.76, lat: -2.99 },
        { lng: 104.76, lat: -2.98 },
      ],
      centerline: [],
      corridorPolygon: [],
      stationCuts: [],
      splitCutIndices: [],
      waypoints: [
        { lat: -2.99, lng: 104.75, isPhoto: false },
        { lat: -2.99, lng: 104.755, isPhoto: true },
        { lat: -2.985, lng: 104.755, isPhoto: true },
        { lat: -2.98, lng: 104.76, isPhoto: false },
      ],
      corners: [],
      longSwathBearing: 45,
      takeoff: { lng: 104.749, lat: -2.991 },
      takeoffElevation: 12,
      batteryLimit: 25,
      batteryDurationMinutes: 20,
      splitCount: 2,
      autoSplitByBattery: false,
      splitByTakeoff: true,
      followTerrain: false,
      followTerrainMinAlt: 30,
      followTerrainMaxAlt: 300,
      showWaypointAltitudes: false,
      activeSubMissionIndex: null,
      demSource: "open-topo-auto",
      params: {
        drone: "mavic3pro",
        alt: 100,
        side: 70,
        front: 75,
        rotation: 0,
        overshoot: 10,
        start_point: "A",
        zigzag_mirror: false,
        mode_3d: false,
        path_mode: "efficient",
        path_side: 1,
        trigger_mode: "frontlap",
        time_interval: 2,
      },
      exportParams: {
        default_alt: 100,
        speed: 12,
        gimbal_pitch: -90,
        finish_action: "goHome",
        rc_lost_action: "continue",
        drone_key: "mavic3pro",
        heading_mode: "followWayline",
        long_swath_bearing: 45,
        turn_mode: "stop",
      },
    } as unknown as AppState;

    const files = await buildMissionKmzFiles(fakeState);
    expect(files).toHaveLength(2);
    expect(files[0].filename).toContain("(1).kmz");
    expect(files[1].filename).toContain("(2).kmz");
    const zip = await JSZip.loadAsync(files[0].bytes);
    expect(zip.file("wpmz/template.kml")).not.toBeNull();
    expect(zip.file("wpmz/waylines.wpml")).not.toBeNull();
    expect(zip.file("wandrone_project.json")).not.toBeNull();
  });
});

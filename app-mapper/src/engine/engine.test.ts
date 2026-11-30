import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { generateContourLinesFromGrid } from "./contour";
import { generateCorridor } from "./corridor";
import {
  applyElevations,
  calculateTakeoffSurroundingFromSamples,
  sampleDemRaster,
  simplifyElevationProfile,
} from "./dem";
import {
  calculatePhotogrammetryStats,
  calculateSafeMaxSpeed,
  effectiveSlantAltitude,
  getGsdScaleLabel,
  resolveDroneSpec,
} from "./drones";
import {
  bbox,
  calculateCorridorAreaHa,
  calculatePolygonAreaHa,
  haversineDistanceM,
  initialBearingDeg,
  pointInRing,
  ringAreaSqM,
  rotatePoints,
} from "./geo";
import { effectiveRotation, generateGrid, isInNoFlyZones, isSegmentClearOfNfzs } from "./grid";
import { buildKmz } from "./kmz";
import { calculateMetrics, chunkWaypoints } from "./metrics";
import {
  calculateOrbitSplitCuts,
  generateOrbitMission,
  splitOrbitWaypoints,
} from "./orbit";
import { parseKmzPreview } from "./preview";
import { createResumeMission, createResumeMissionByDistance } from "./resume";
import { parseDronePhotoHeader } from "../lib/photoPoi";
import type { CorridorParams, GridParams, KmzParams, Pt, Waypoint } from "../types";

const square = (): Pt[] => [
  { lng: 106.0, lat: -6.0 },
  { lng: 106.02, lat: -6.0 },
  { lng: 106.02, lat: -5.98 },
  { lng: 106.0, lat: -5.98 },
  { lng: 106.0, lat: -6.0 },
];

const defaultGridParams = (overrides: Partial<GridParams> = {}): GridParams => ({
  drone: "mavic3series",
  alt: 120,
  side: 70,
  front: 75,
  rotation: 0,
  overshoot: 10,
  start_point: "A",
  zigzag_mirror: false,
  mode_3d: false,
  path_mode: "",
  path_side: 1,
  no_fly_zones: [],
  trigger_mode: "frontlap",
  time_interval: 2.0,
  speed: 12.0,
  ...overrides,
});

const defaultCorridorParams = (overrides: Partial<CorridorParams> = {}): CorridorParams => ({
  drone: "mavic3pro",
  alt: 100,
  side: 70,
  front: 75,
  width: 60,
  flight_lines: "auto",
  curved: false,
  turn_radius: 15,
  start_point: "A",
  split_count: 1,
  split_overlap: 25,
  overshoot_m: 15,
  trigger_mode: "frontlap",
  time_interval: 2.0,
  speed: 10.0,
  ...overrides,
});

const defaultKmzParams = (overrides: Partial<KmzParams> = {}): KmzParams => ({
  default_alt: 120,
  speed: 12,
  gimbal_pitch: -90,
  finish_action: "goHome",
  rc_lost_action: "goHome",
  drone_key: "mavic3series",
  heading_mode: "followWayline",
  long_swath_bearing: 0,
  turn_mode: "stop",
  ...overrides,
});

describe("Geodesic & Geometry parity (geom.rs / mod.rs)", () => {
  it("haversine one degree latitude ~111.19 km", () => {
    const d = haversineDistanceM({ lng: 0, lat: 0 }, { lng: 0, lat: 1 });
    expect(Math.abs(d - 111_194.9)).toBeLessThan(100);
  });

  it("bearings north=0 and east=90", () => {
    expect(initialBearingDeg({ lng: 0, lat: 0 }, { lng: 0, lat: 1 })).toBeCloseTo(0, 5);
    expect(initialBearingDeg({ lng: 0, lat: 0 }, { lng: 1, lat: 0 })).toBeCloseTo(90, 5);
  });

  it("bbox, pointInRing, squareAreaSqM, rotatePoints", () => {
    expect(bbox([{ lng: -1, lat: 2 }, { lng: 3, lat: -4 }, { lng: 0, lat: 0 }])).toEqual([
      -1, -4, 3, 2,
    ]);
    const r = [
      { lng: 0, lat: 0 },
      { lng: 2, lat: 0 },
      { lng: 2, lat: 2 },
      { lng: 0, lat: 2 },
      { lng: 0, lat: 0 },
    ];
    expect(pointInRing({ lng: 1, lat: 1 }, r)).toBe(true);
    expect(pointInRing({ lng: 3, lat: 1 }, r)).toBe(false);

    const degSq = [
      { lng: 0, lat: 0 },
      { lng: 1, lat: 0 },
      { lng: 1, lat: 1 },
      { lng: 0, lat: 1 },
      { lng: 0, lat: 0 },
    ];
    expect(Math.abs(Math.abs(ringAreaSqM(degSq)) - 1.239e10)).toBeLessThan(1e8);

    const rot = rotatePoints([{ lng: 1, lat: 0 }], 90, { lng: 0, lat: 0 });
    expect(rot[0].lng).toBeCloseTo(0, 8);
    expect(rot[0].lat).toBeCloseTo(1, 8);
  });
});

describe("Metrics parity (metrics.rs)", () => {
  it("chunks waypoints balancing remainder", () => {
    const chunks = chunkWaypoints([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 3);
    expect(chunks.map((c) => c.length)).toEqual([4, 3, 3]);
    expect(chunks.flat()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("calculates basic metrics and transit", () => {
    const wps: Waypoint[] = [
      { lat: 0, lng: 0, isPhoto: false },
      { lat: 0, lng: 0.001, isPhoto: true },
      { lat: 0.001, lng: 0.001, isPhoto: false },
    ];
    const m = calculateMetrics(wps, 10, 25, 0);
    expect(m.dist).toBeGreaterThan(150);
    expect(m.dist).toBeLessThan(250);
    expect(m.survey_dist).toBe(m.dist);
    expect(m.transit_dist).toBe(0);
    expect(m.photos).toBe(1);
    expect(m.battery).toBe(1);

    const mt = calculateMetrics(wps, 10, 25, 0, undefined, { lng: 0, lat: -0.001 });
    expect(mt.transit_dist).toBeGreaterThan(150);
    expect(mt.dist).toBeCloseTo((mt.survey_dist ?? 0) + (mt.transit_dist ?? 0), 6);
  });
});

describe("Grid generation parity (grid.rs)", () => {
  it("generates non-empty grid within bounds", () => {
    const res = generateGrid(square(), defaultGridParams({ alt: 100 }));
    expect(res.waypoints.length).toBeGreaterThan(0);
    expect(res.corners.length).toBeGreaterThan(0);
    expect(res.waypoints.some((w) => w.isPhoto)).toBe(true);

    const [minLng, minLat, maxLng, maxLat] = bbox(square());
    for (const w of res.waypoints) {
      expect(w.lng).toBeGreaterThan(minLng - 0.005);
      expect(w.lng).toBeLessThan(maxLng + 0.005);
      expect(w.lat).toBeGreaterThan(minLat - 0.005);
      expect(w.lat).toBeLessThan(maxLat + 0.005);
    }
  });

  it("handles 45 deg longest edge alignment for sides 1..4", () => {
    const poly45 = [
      { lng: 106.0, lat: -6.0 },
      { lng: 106.02, lat: -5.98 },
      { lng: 106.021, lat: -5.981 },
      { lng: 106.001, lat: -6.001 },
      { lng: 106.0, lat: -6.0 },
    ];
    expect(Math.abs(effectiveRotation(poly45, defaultGridParams({ path_mode: "efficient", path_side: 1 })) - 45)).toBeLessThan(2);
    expect(Math.abs(effectiveRotation(poly45, defaultGridParams({ path_mode: "efficient", path_side: 2 })) - 135)).toBeLessThan(2);
    expect(Math.abs(effectiveRotation(poly45, defaultGridParams({ path_mode: "efficient", path_side: 3 })) - 225)).toBeLessThan(2);
    expect(Math.abs(effectiveRotation(poly45, defaultGridParams({ path_mode: "efficient", path_side: 4 })) - 315)).toBeLessThan(2);
  });

  it("adds cross grid in 3D mode", () => {
    const base = generateGrid(square(), defaultGridParams({ alt: 100 }));
    const threeD = generateGrid(square(), defaultGridParams({ alt: 100, mode_3d: true }));
    expect(threeD.waypoints.length).toBeGreaterThan(base.waypoints.length);
  });

  it("avoids No-Fly Zones without crossing segments", () => {
    const nfz: Pt[] = [
      { lng: 106.008, lat: -5.992 },
      { lng: 106.012, lat: -5.992 },
      { lng: 106.012, lat: -5.988 },
      { lng: 106.008, lat: -5.988 },
      { lng: 106.008, lat: -5.992 },
    ];
    const res = generateGrid(square(), defaultGridParams({ alt: 100, no_fly_zones: [nfz] }));
    expect(res.waypoints.length).toBeGreaterThan(0);
    for (const w of res.waypoints) {
      expect(isInNoFlyZones({ lng: w.lng, lat: w.lat }, [nfz])).toBe(false);
    }
    for (let i = 0; i < res.waypoints.length - 1; i++) {
      expect(
        isSegmentClearOfNfzs(
          { lng: res.waypoints[i].lng, lat: res.waypoints[i].lat },
          { lng: res.waypoints[i + 1].lng, lat: res.waypoints[i + 1].lat },
          [nfz],
        ),
      ).toBe(true);
    }
  });

  it("reduces waypoints and emits predicted_shots in time_shoot mode", () => {
    const front = generateGrid(square(), defaultGridParams({ alt: 100 }));
    const ts = generateGrid(
      square(),
      defaultGridParams({ alt: 100, overshoot: 15, trigger_mode: "time_shoot", time_interval: 2, speed: 12 }),
    );
    expect(ts.waypoints.length).toBeLessThan(front.waypoints.length);
    expect(ts.waypoints.some((w) => w.isPhoto)).toBe(false);
    expect((ts.predicted_shots ?? []).length).toBeGreaterThan(0);
    expect(ts.predicted_shots?.[0].photo_index).toBe(1);

    const d = haversineDistanceM(ts.waypoints[0], ts.waypoints[1]);
    expect(Math.abs(d - 15)).toBeLessThan(2);
  });
});

describe("Corridor generation parity (corridor.rs)", () => {
  const centerline: Pt[] = [
    { lng: 104.75, lat: -2.99 },
    { lng: 104.755, lat: -2.99 },
    { lng: 104.76, lat: -2.99 },
  ];

  it("scales flight lines with width and sidelap", () => {
    const r30 = generateCorridor(centerline, defaultCorridorParams({ width: 30 }));
    const r70 = generateCorridor(centerline, defaultCorridorParams({ width: 70 }));
    const r130 = generateCorridor(centerline, defaultCorridorParams({ width: 130 }));
    const r200 = generateCorridor(centerline, defaultCorridorParams({ width: 200 }));
    expect(r30.effective_lines).toBe(1);
    expect(r70.effective_lines).toBe(2);
    expect(r130.effective_lines).toBe(4);
    expect(r200.effective_lines).toBe(5);

    const s70 = generateCorridor(centerline, defaultCorridorParams({ alt: 80, side: 70, width: 80 }));
    const s80 = generateCorridor(centerline, defaultCorridorParams({ alt: 80, side: 80, width: 80 }));
    expect(s70.effective_lines).toBe(3);
    expect(s80.effective_lines).toBe(4);
  });

  it("creates bend guard waypoints in time_shoot mode", () => {
    const lShape: Pt[] = [
      { lng: 104.75, lat: -2.99 },
      { lng: 104.755, lat: -2.99 },
      { lng: 104.755, lat: -2.995 },
    ];
    const res = generateCorridor(
      lShape,
      defaultCorridorParams({
        alt: 80,
        width: 30,
        flight_lines: "1",
        trigger_mode: "time_shoot",
        time_interval: 2,
        overshoot_m: 15,
      }),
    );
    expect(res.waypoints.length).toBe(7);
    for (let i = 0; i < res.waypoints.length - 1; i++) {
      expect(haversineDistanceM(res.waypoints[i], res.waypoints[i + 1])).toBeGreaterThanOrEqual(2.5);
    }
  });

  it("supports asymmetric corridor widths and mitered area calculation", () => {
    const line: Pt[] = [
      { lng: 104.75, lat: -2.99 },
      { lng: 104.755, lat: -2.99 },
    ];
    const asym = generateCorridor(
      line,
      defaultCorridorParams({
        is_asymmetric: true,
        left_width: 80,
        right_width: 20,
        flight_lines: "auto",
      }),
    );
    expect(asym.effective_lines).toBeGreaterThanOrEqual(2);
    expect(asym.waypoints.length).toBeGreaterThan(2);
    expect(calculateCorridorAreaHa(line, 100, { isAsymmetric: true, leftWidth: 80, rightWidth: 20 })).toBeCloseTo(
      calculateCorridorAreaHa(line, 100),
      3,
    );
  });
});

describe("KMZ WPML & Preview round-trip parity (kmz.rs / preview.rs)", () => {
  it("round-trips waypoints and enforces DJI Fly WPML contract", async () => {
    const wps: Waypoint[] = [
      { lat: -6.2, lng: 106.8, isPhoto: false },
      { lat: -6.2, lng: 106.9, isPhoto: true },
      { lat: -6.3, lng: 106.9, isPhoto: false },
    ];
    const bytes = await buildKmz(
      wps,
      defaultKmzParams({
        speed: 11.5,
        finish_action: "autoLand",
        rc_lost_action: "goBack",
        turn_mode: "curve",
      }),
    );
    const preview = await parseKmzPreview(bytes);
    expect(preview.points.length).toBe(3);
    expect(preview.points[0].lng).toBeCloseTo(106.8, 5);
    expect(preview.points[0].lat).toBeCloseTo(-6.2, 5);

    const zip = await JSZip.loadAsync(bytes);
    const tmpl = await zip.file("wpmz/template.kml")!.async("text");
    const waylines = await zip.file("wpmz/waylines.wpml")!.async("text");
    expect(tmpl).toContain("<wpml:author>fly</wpml:author>");
    expect(tmpl).not.toContain("<Placemark>");
    expect(waylines).toContain("<wpml:exitOnRCLost>executeLostAction</wpml:exitOnRCLost>");
    expect(waylines).toContain("<wpml:waypointTurnMode>toPointAndStopWithDiscontinuityAngle</wpml:waypointTurnMode>");
    expect(waylines).toContain("<wpml:waypointTurnDampingDist>0</wpml:waypointTurnDampingDist>");
  });

  it("time_shoot omits WP0 takePhoto and emits actionGroup 99 multipleTiming + photo_end at final WP", async () => {
    const wps: Waypoint[] = [
      { lat: -6.2, lng: 106.8, isPhoto: false },
      { lat: -6.201, lng: 106.801, isPhoto: false },
      { lat: -6.202, lng: 106.802, isPhoto: false },
    ];
    const bytes = await buildKmz(
      wps,
      defaultKmzParams({ drone_key: "mini4pro", trigger_mode: "time_shoot", mission_name: "Survey1" }),
    );
    const zip = await JSZip.loadAsync(bytes);
    const waylines = await zip.file("wpmz/waylines.wpml")!.async("text");
    expect(waylines).toContain("<wpml:author>Wandrone</wpml:author>");
    expect(waylines).toContain("http://www.dji.com/wpmz/1.0.6");
    expect(waylines).toContain("<wpml:actionGroupId>99</wpml:actionGroupId>");
    expect(waylines).toContain("<wpml:actionTriggerType>multipleTiming</wpml:actionTriggerType>");
    expect(waylines).not.toContain("photo_0");
    expect(waylines).toContain("photo_end");
  });
});

describe("DEM, RDP, and Contour Marching Squares parity (dem.rs / contour.rs)", () => {
  it("samples DEM raster, applies floor/ceiling, simplifies RDP, classifies takeoff slope", () => {
    const raster = {
      width: 2,
      height: 2,
      bbox: [0, 0, 2, 2] as [number, number, number, number],
      data: [10, 20, 30, 40],
    };
    expect(sampleDemRaster(raster, 0.5, 0.5)).toBe(30);
    expect(sampleDemRaster(raster, 1.5, 1.5)).toBe(20);

    const applied = applyElevations(
      [{ lat: 0, lng: 0, isPhoto: false }],
      100,
      [120],
      80,
      30,
      500,
    );
    expect(applied.waypoints[0].alt).toBe(100);

    const kept = simplifyElevationProfile([0, 15, 30, 45, 60], [100, 101, 118, 102, 100], 3.0);
    expect(kept).toContain(2);

    expect(calculateTakeoffSurroundingFromSamples(50, [50, 50.4, 49.8]).classification).toBe("Datar");
    expect(calculateTakeoffSurroundingFromSamples(50, [50, 52.2, 50]).classification).toBe("Miring");
    expect(calculateTakeoffSurroundingFromSamples(50, [50, 55, 50]).classification).toBe("Curam");
  });

  it("generates contour lines for elevation gradient and empty for flat terrain", () => {
    const boundary = [
      { lng: 106.8, lat: -6.2 },
      { lng: 106.81, lat: -6.2 },
      { lng: 106.81, lat: -6.21 },
      { lng: 106.8, lat: -6.21 },
    ];
    const flat = Array.from({ length: 12 }, () => new Array<number>(12).fill(100));
    expect(generateContourLinesFromGrid(boundary, flat)).toHaveLength(0);

    const slope = Array.from({ length: 12 }, (_, r) =>
      new Array<number>(12).fill(100 + r * 5),
    );
    const lines = generateContourLinesFromGrid(boundary, slope);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.elevation >= 100 && l.elevation <= 160 && l.points.length >= 2)).toBe(true);
  });

  it("computes GSD & shutter safety speed", () => {
    const stats = calculatePhotogrammetryStats({
      drone: "mavic3pro",
      alt: 100,
      side: 70,
      front: 75,
      speed: 10,
    });
    expect(stats.gsdCmPerPx).toBeGreaterThan(2.0);
    expect(stats.gsdCmPerPx).toBeLessThan(3.5);
    expect(getGsdScaleLabel(2.1).scale).toBe("1:1.000");
  });
});

describe("TW-Mapper-Mobile 1:1 parity (Lito X1, Concave Grid, Orbit 3D, Resume, Photo POI)", () => {
  it("matches litox1, mini5pro 24MB preset, effectiveSlantAltitude, and 0.1m/s safe speed floor", () => {
    const lito = resolveDroneSpec("litox1");
    expect(lito.droneEnumValue).toBe(69);
    expect(lito.sensorWidthMm).toBeCloseTo(9.6, 3);
    expect(lito.maxFlightSpeedMs).toBe(15.0);

    const mini5Hi = resolveDroneSpec("mini5pro", "mode2");
    expect(mini5Hi.imageWidthPx).toBe(8192);
    expect(mini5Hi.avgPhotoSizeMb).toBe(24.0);

    expect(effectiveSlantAltitude(100, -90)).toBe(100);
    expect(effectiveSlantAltitude(100, -45)).toBeCloseTo(141.42, 1);

    const safeSlow = calculateSafeMaxSpeed({
      spec: lito,
      altitudeM: 5,
      frontlapPct: 95,
    });
    expect(safeSlow).toBe(1.0);
  });

  it("handles concave U-shape polygon without bridging empty concavity gap", () => {
    const uPoly: Pt[] = [
      { lng: 106.8, lat: -6.2 },
      { lng: 106.81, lat: -6.2 },
      { lng: 106.81, lat: -6.208 },
      { lng: 106.807, lat: -6.208 },
      { lng: 106.807, lat: -6.203 },
      { lng: 106.803, lat: -6.203 },
      { lng: 106.803, lat: -6.208 },
      { lng: 106.8, lat: -6.208 },
    ];
    expect(calculatePolygonAreaHa(uPoly)).toBeGreaterThan(50);
    const grid = generateGrid(
      uPoly,
      defaultGridParams({ alt: 100, rotation: 90, trigger_mode: "frontlap", overshoot: 0 }),
    );
    expect(grid.waypoints.length).toBeGreaterThan(8);
    const insideGap = { lng: 106.805, lat: -6.206 };
    const hitInGap = grid.waypoints.filter(
      (w) => w.isPhoto && Math.abs(w.lng - insideGap.lng) < 0.001 && w.lat < -6.204,
    );
    expect(hitInGap).toHaveLength(0);
  });

  it("generates Orbit 3D Cylinder Rings & Helix with POI headings, split cuts, and zero-turn-penalty metrics", () => {
    const center: Pt = { lng: 104.7565, lat: -2.9909 };
    const cylParams = defaultGridParams({
      drone: "mavic3pro",
      trigger_mode: "frontlap",
      speed: 3.0,
      orbit_pattern: "cylinderRings",
      orbit_radius: 25,
      orbit_alt_bottom: 20,
      orbit_alt_top: 60,
      orbit_tiers: 3,
      orbit_points_per_ring: 12,
      split_count: 2,
    });
    const cyl = generateOrbitMission(center, cylParams);
    // 3 rings * (12 + 1 closing WP) = 39 WPs
    expect(cyl.waypoints).toHaveLength(39);
    expect(cyl.waypoints[0].alt).toBeCloseTo(20, 2);
    expect(cyl.waypoints[38].alt).toBeCloseTo(60, 2);
    expect(cyl.split_cut_indices).toHaveLength(1);
    const wp0BearingToCenter = initialBearingDeg(cyl.waypoints[0], center);
    expect(cyl.waypoints[0].headingDeg).toBeCloseTo(wp0BearingToCenter, 3);

    const helix = generateOrbitMission(
      center,
      defaultGridParams({
        orbit_pattern: "helix",
        helix_direction: "descending",
        orbit_turn_direction: "counterClockwise",
        orbit_radius: 20,
        orbit_alt_bottom: 15,
        orbit_alt_top: 55,
        orbit_helix_revolutions: 4,
        orbit_points_per_ring: 12,
        split_count: 2,
      }),
    );
    expect(helix.waypoints).toHaveLength(49); // 4 * 12 + 1
    expect(helix.waypoints[0].alt).toBeCloseTo(55, 2);
    expect(helix.waypoints[48].alt).toBeCloseTo(15, 2);
    expect((helix.smooth_trajectory ?? []).length).toBeGreaterThan(100);

    const cuts = calculateOrbitSplitCuts({
      totalWaypoints: 39,
      fullUnits: 3,
      pointsPerUnit: 13,
      splitCount: 2,
    });
    const parts = splitOrbitWaypoints(cyl.waypoints, cylParams, cuts);
    expect(parts).toHaveLength(2);
    expect(parts[0][0].alt).toBeCloseTo(20, 2);

    const m = calculateMetrics(
      cyl.waypoints,
      3.0,
      20,
      0,
      undefined,
      undefined,
      1,
      {
        isOrbit: true,
        droneKey: "mavic3pro",
        predictedShots: cyl.predicted_shots,
        orbitAltBottom: 20,
        orbitAltTop: 60,
        orbitMaxRadius: 25,
        orbitPattern: "cylinderRings",
        orbitTiers: 3,
        orbitPointsPerRing: 12,
      },
    );
    expect(m.turn_photos).toBe(0);
    expect(m.area).toBeCloseTo((Math.PI * 25 * 25) / 10_000, 4);
    expect(m.time).toBeGreaterThan(0);
  });

  it("supports Breakpoint Resume by waypoint index and cumulative distance", () => {
    const wps: Waypoint[] = [
      { lat: -6.2, lng: 106.8, isPhoto: true, alt: 80 },
      { lat: -6.2, lng: 106.801, isPhoto: true, alt: 85 },
      { lat: -6.2, lng: 106.802, isPhoto: true, alt: 90 },
      { lat: -6.2, lng: 106.803, isPhoto: true, alt: 95 },
    ];
    const resumedIdx = createResumeMission({
      originalWaypoints: wps,
      breakpointIndex: 2,
      stepbackCount: 1,
    });
    expect(resumedIdx).toHaveLength(3);
    expect(resumedIdx[0].lng).toBeCloseTo(106.801, 5);

    const resumedDist = createResumeMissionByDistance({
      originalWaypoints: wps,
      distanceMeters: 165,
      missionAltitude: 80,
      isTimeShoot: true,
    });
    expect(resumedDist.length).toBeGreaterThanOrEqual(2);
    expect(resumedDist[0].lng).toBeGreaterThan(106.801);
    expect(resumedDist[0].lng).toBeLessThan(106.802);
  });

  it("parses DJI XMP GPS & gimbal metadata from photo bytes", () => {
    const xmp = `<x:xmpmeta xmlns:drone-dji="http://www.dji.com/drone-dji/1.0/">
      <rdf:Description drone-dji:GpsLatitude="-2.99091" drone-dji:GpsLongitude="104.75652"
        drone-dji:RelativeAltitude="+42.5" drone-dji:GimbalPitchDegree="-89.8" />
    </x:xmpmeta>`;
    const parsed = parseDronePhotoHeader(new TextEncoder().encode(xmp));
    expect(parsed.lat).toBeCloseTo(-2.99091, 5);
    expect(parsed.lng).toBeCloseTo(104.75652, 5);
    expect(parsed.relativeAltitude).toBeCloseTo(42.5, 2);
    expect(parsed.gimbalPitch).toBeCloseTo(-89.8, 2);
  });
});

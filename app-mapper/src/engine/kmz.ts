import JSZip from "jszip";
import type { KmzParams, Pt, Waypoint } from "../types";
import { droneEnumValue } from "./drones";
import { initialBearingDeg } from "./geo";

const VALID_FINISH_ACTIONS = new Set([
  "goHome",
  "noAction",
  "autoLand",
  "land",
  "hover",
  "returnToFirst",
]);
const VALID_RC_LOST_ACTIONS = new Set([
  "continue",
  "continueMission",
  "goBack",
  "goHome",
  "hover",
  "landing",
  "land",
  "autoLand",
]);

function normalizeDjiHeading(deg: number): number {
  let n = deg % 360;
  if (n > 180) n -= 360;
  if (n <= -180) n += 360;
  return n;
}

function validateMission(waypoints: Waypoint[], params: KmzParams): void {
  if (waypoints.length === 0) {
    throw new Error("Rute belum memiliki waypoint untuk diekspor");
  }
  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i];
    if (
      !Number.isFinite(wp.lng) ||
      !Number.isFinite(wp.lat) ||
      wp.lng < -180 ||
      wp.lng > 180 ||
      wp.lat < -90 ||
      wp.lat > 90 ||
      (wp.alt !== undefined && !Number.isFinite(wp.alt))
    ) {
      throw new Error(`Koordinat waypoint ${i + 1} tidak valid`);
    }
  }
  if (
    !Number.isFinite(params.default_alt) ||
    !Number.isFinite(params.speed) ||
    params.speed <= 0 ||
    !Number.isFinite(params.gimbal_pitch) ||
    !Number.isFinite(params.long_swath_bearing)
  ) {
    throw new Error("Parameter penerbangan KMZ tidak valid");
  }
  if (
    !VALID_FINISH_ACTIONS.has(params.finish_action) ||
    !VALID_RC_LOST_ACTIONS.has(params.rc_lost_action)
  ) {
    throw new Error("Pilihan tindakan KMZ tidak dikenali");
  }
}

function fmtTrimmed(n: number, decimals = 1): string {
  return Number.isInteger(n) ? `${n}` : n.toFixed(decimals);
}

/**
 * Assemble a DJI Fly WPML KMZ archive (1:1 contract with TW-Mapper-Mobile `DjiKmzService`).
 */
export async function buildKmz(
  waypoints: Waypoint[],
  params: KmzParams,
): Promise<Uint8Array> {
  validateMission(waypoints, params);

  const time = Date.now();
  const droneEnum = params.custom_drone_enum ?? droneEnumValue(params.drone_key);
  const droneEnumStr = Number.isInteger(droneEnum) ? `${droneEnum}` : `${droneEnum}`;

  const rcAction = params.rc_lost_action;
  const exitLostTag =
    rcAction === "continue" || rcAction === "continueMission" ? "goContinue" : "executeLostAction";
  const execLostTag =
    rcAction === "continue" || rcAction === "continueMission" ? "goBack" : rcAction;

  const isMavic3 =
    params.drone_key === "mavic3series" || params.drone_key === "mavic3pro";
  const wpmlNs = isMavic3
    ? "http://www.dji.com/wpmz/1.0.2"
    : "http://www.dji.com/wpmz/1.0.6";
  const authorTag = isMavic3 ? "fly" : "Wandrone";

  const isOrbit = Boolean(params.is_orbit || params.orbit_center_point);
  const speedStr = fmtTrimmed(params.speed, 1);
  const rawPitch = isOrbit
    ? Math.max(-45, Math.min(30, params.orbit_gimbal_pitch ?? params.gimbal_pitch))
    : Math.max(-90, Math.min(0, params.gimbal_pitch));
  const gimbalPitchStr = Math.round(rawPitch).toString();

  let targetPoiCenter: Pt | null = isOrbit ? params.orbit_center_point ?? null : null;
  if (isOrbit && !targetPoiCenter && waypoints.length > 0) {
    let sumLat = 0;
    let sumLng = 0;
    for (const w of waypoints) {
      sumLat += w.lat;
      sumLng += w.lng;
    }
    targetPoiCenter = { lng: sumLng / waypoints.length, lat: sumLat / waypoints.length };
  }
  const hasOrbitPoi = Boolean(isOrbit && targetPoiCenter);
  const orbitHeadingPathMode =
    params.orbit_turn_direction === "counterClockwise" ? "counterClockwise" : "clockwise";
  const isFixedHeadingMode =
    !hasOrbitPoi &&
    (params.aircraft_heading_mode === "fixedHeading" ||
      params.heading_mode === "fixedLongWayline" ||
      params.heading_mode === "fixedNorth");
  const fixedHeadingAngle =
    params.fixed_heading_angle ??
    (params.heading_mode === "fixedLongWayline" ? params.long_swath_bearing : 0);

  // 1. Clean wpmz/template.kml matching authentic DJI Fly & TW-Mapper-Mobile
  const templateKml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:wpml="${wpmlNs}">
  <Document>
    <wpml:author>${authorTag}</wpml:author>
    <wpml:createTime>${time}</wpml:createTime>
    <wpml:updateTime>${time}</wpml:updateTime>
    <wpml:missionConfig>
      <wpml:flyToWaylineMode>safely</wpml:flyToWaylineMode>
      <wpml:finishAction>${params.finish_action}</wpml:finishAction>
      <wpml:exitOnRCLost>${exitLostTag}</wpml:exitOnRCLost>
      <wpml:executeRCLostAction>${execLostTag}</wpml:executeRCLostAction>
      <wpml:globalTransitionalSpeed>${speedStr}</wpml:globalTransitionalSpeed>
      <wpml:droneInfo>
        <wpml:droneEnumValue>${droneEnumStr}</wpml:droneEnumValue>
        <wpml:droneSubEnumValue>0</wpml:droneSubEnumValue>
      </wpml:droneInfo>
    </wpml:missionConfig>
  </Document>
</kml>
`;

  let globalHeadingXml = "";
  if (hasOrbitPoi) {
    globalHeadingXml = `      <wpml:globalWaypointHeadingParam>
        <wpml:waypointHeadingMode>smoothTransition</wpml:waypointHeadingMode>
        <wpml:waypointHeadingAngle>0</wpml:waypointHeadingAngle>
        <wpml:waypointHeadingPathMode>${orbitHeadingPathMode}</wpml:waypointHeadingPathMode>
      </wpml:globalWaypointHeadingParam>\n`;
  } else if (isFixedHeadingMode) {
    const fixedStr = `${Math.round(normalizeDjiHeading(fixedHeadingAngle))}`;
    globalHeadingXml = `      <wpml:globalWaypointHeadingParam>
        <wpml:waypointHeadingMode>smoothTransition</wpml:waypointHeadingMode>
        <wpml:waypointHeadingAngle>${fixedStr}</wpml:waypointHeadingAngle>
        <wpml:waypointHeadingPathMode>followBadArc</wpml:waypointHeadingPathMode>
      </wpml:globalWaypointHeadingParam>\n`;
  }

  const chunks: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:wpml="${wpmlNs}">
  <Document>
    <wpml:author>${authorTag}</wpml:author>
    <wpml:createTime>${time}</wpml:createTime>
    <wpml:updateTime>${time}</wpml:updateTime>
    <wpml:missionConfig>
      <wpml:flyToWaylineMode>safely</wpml:flyToWaylineMode>
      <wpml:finishAction>${params.finish_action}</wpml:finishAction>
      <wpml:exitOnRCLost>${exitLostTag}</wpml:exitOnRCLost>
      <wpml:executeRCLostAction>${execLostTag}</wpml:executeRCLostAction>
      <wpml:globalTransitionalSpeed>${speedStr}</wpml:globalTransitionalSpeed>
      <wpml:droneInfo>
        <wpml:droneEnumValue>${droneEnumStr}</wpml:droneEnumValue>
        <wpml:droneSubEnumValue>0</wpml:droneSubEnumValue>
      </wpml:droneInfo>
    </wpml:missionConfig>
    <Folder>
      <wpml:templateId>0</wpml:templateId>
      <wpml:executeHeightMode>relativeToStartPoint</wpml:executeHeightMode>
      <wpml:waylineId>0</wpml:waylineId>
      <wpml:distance>0</wpml:distance>
      <wpml:duration>0</wpml:duration>
      <wpml:autoFlightSpeed>${speedStr}</wpml:autoFlightSpeed>
${globalHeadingXml}`,
  ];

  const isTimeShoot = params.trigger_mode === "time_shoot";
  const endIdx = waypoints.length - 1;
  const intervalStr = (params.time_interval ?? 2.0).toFixed(1);

  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i];
    const actions: string[] = [];

    if (i === 0) {
      if (!isTimeShoot) {
        let actId = 0;
        const inner: string[] = [
          `          <wpml:action>
            <wpml:actionId>${actId++}</wpml:actionId>
            <wpml:actionActuatorFunc>gimbalEvenlyRotate</wpml:actionActuatorFunc>
            <wpml:actionActuatorFuncParam>
              <wpml:gimbalPitchRotateAngle>${gimbalPitchStr}</wpml:gimbalPitchRotateAngle>
              <wpml:gimbalRollRotateAngle>0</wpml:gimbalRollRotateAngle>
              <wpml:gimbalYawRotateAngle>0</wpml:gimbalYawRotateAngle>
            </wpml:actionActuatorFuncParam>
          </wpml:action>`,
        ];
        if (wp.isPhoto) {
          inner.push(`          <wpml:action>
            <wpml:actionId>${actId++}</wpml:actionId>
            <wpml:actionActuatorFunc>takePhoto</wpml:actionActuatorFunc>
            <wpml:actionActuatorFuncParam>
              <wpml:fileSuffix>photo_0</wpml:fileSuffix>
            </wpml:actionActuatorFuncParam>
          </wpml:action>`);
        }
        actions.push(`        <wpml:actionGroup>
          <wpml:actionGroupId>0</wpml:actionGroupId>
          <wpml:actionGroupStartIndex>0</wpml:actionGroupStartIndex>
          <wpml:actionGroupEndIndex>0</wpml:actionGroupEndIndex>
          <wpml:actionGroupMode>sequence</wpml:actionGroupMode>
          <wpml:actionTrigger>
            <wpml:actionTriggerType>reachPoint</wpml:actionTriggerType>
          </wpml:actionTrigger>
${inner.join("\n")}
        </wpml:actionGroup>`);
      } else {
        actions.push(`        <wpml:actionGroup>
          <wpml:actionGroupId>0</wpml:actionGroupId>
          <wpml:actionGroupStartIndex>0</wpml:actionGroupStartIndex>
          <wpml:actionGroupEndIndex>0</wpml:actionGroupEndIndex>
          <wpml:actionGroupMode>sequence</wpml:actionGroupMode>
          <wpml:actionTrigger>
            <wpml:actionTriggerType>reachPoint</wpml:actionTriggerType>
          </wpml:actionTrigger>
          <wpml:action>
            <wpml:actionId>0</wpml:actionId>
            <wpml:actionActuatorFunc>gimbalEvenlyRotate</wpml:actionActuatorFunc>
            <wpml:actionActuatorFuncParam>
              <wpml:gimbalPitchRotateAngle>${gimbalPitchStr}</wpml:gimbalPitchRotateAngle>
              <wpml:gimbalRollRotateAngle>0</wpml:gimbalRollRotateAngle>
              <wpml:gimbalYawRotateAngle>0</wpml:gimbalYawRotateAngle>
            </wpml:actionActuatorFuncParam>
          </wpml:action>
        </wpml:actionGroup>`);

        if (waypoints.length >= 2) {
          let startIdx = 0;
          if (
            waypoints.length >= 3 &&
            !waypoints[0].isPhoto &&
            !waypoints[1].isPhoto &&
            waypoints[0].alt !== undefined &&
            waypoints[0].alt > params.default_alt + 5.0
          ) {
            startIdx = 2;
          }
          actions.push(`        <wpml:actionGroup>
          <wpml:actionGroupId>99</wpml:actionGroupId>
          <wpml:actionGroupStartIndex>${startIdx}</wpml:actionGroupStartIndex>
          <wpml:actionGroupEndIndex>${endIdx}</wpml:actionGroupEndIndex>
          <wpml:actionGroupMode>parallel</wpml:actionGroupMode>
          <wpml:actionTrigger>
            <wpml:actionTriggerType>multipleTiming</wpml:actionTriggerType>
            <wpml:actionTriggerParam>${intervalStr}</wpml:actionTriggerParam>
          </wpml:actionTrigger>
          <wpml:action>
            <wpml:actionId>99</wpml:actionId>
            <wpml:actionActuatorFunc>takePhoto</wpml:actionActuatorFunc>
            <wpml:actionActuatorFuncParam>
              <wpml:fileSuffix>photo</wpml:fileSuffix>
            </wpml:actionActuatorFuncParam>
          </wpml:action>
        </wpml:actionGroup>`);
        }
      }
    } else if (isTimeShoot && i === endIdx) {
      actions.push(`        <wpml:actionGroup>
          <wpml:actionGroupId>${i}</wpml:actionGroupId>
          <wpml:actionGroupStartIndex>${i}</wpml:actionGroupStartIndex>
          <wpml:actionGroupEndIndex>${i}</wpml:actionGroupEndIndex>
          <wpml:actionGroupMode>sequence</wpml:actionGroupMode>
          <wpml:actionTrigger>
            <wpml:actionTriggerType>reachPoint</wpml:actionTriggerType>
          </wpml:actionTrigger>
          <wpml:action>
            <wpml:actionId>${i}</wpml:actionId>
            <wpml:actionActuatorFunc>takePhoto</wpml:actionActuatorFunc>
            <wpml:actionActuatorFuncParam>
              <wpml:fileSuffix>photo_end</wpml:fileSuffix>
            </wpml:actionActuatorFuncParam>
          </wpml:action>
        </wpml:actionGroup>`);
    } else if (!isTimeShoot && wp.isPhoto) {
      actions.push(`        <wpml:actionGroup>
          <wpml:actionGroupId>${i}</wpml:actionGroupId>
          <wpml:actionGroupStartIndex>${i}</wpml:actionGroupStartIndex>
          <wpml:actionGroupEndIndex>${i}</wpml:actionGroupEndIndex>
          <wpml:actionGroupMode>sequence</wpml:actionGroupMode>
          <wpml:actionTrigger>
            <wpml:actionTriggerType>reachPoint</wpml:actionTriggerType>
          </wpml:actionTrigger>
          <wpml:action>
            <wpml:actionId>${i}</wpml:actionId>
            <wpml:actionActuatorFunc>takePhoto</wpml:actionActuatorFunc>
            <wpml:actionActuatorFuncParam>
              <wpml:fileSuffix>photo_${i}</wpml:fileSuffix>
            </wpml:actionActuatorFuncParam>
          </wpml:action>
        </wpml:actionGroup>`);
    }

    const hasCustomHeading = wp.headingDeg !== undefined;
    let normHeading = 0;
    if (hasCustomHeading) {
      normHeading = normalizeDjiHeading(wp.headingDeg!);
    } else if (hasOrbitPoi && targetPoiCenter) {
      normHeading = normalizeDjiHeading(initialBearingDeg(wp, targetPoiCenter));
    } else if (isFixedHeadingMode) {
      normHeading = normalizeDjiHeading(fixedHeadingAngle);
    }
    const headingStr = `${Math.round(normHeading)}`;

    let headingParamXml: string;
    if (hasOrbitPoi) {
      headingParamXml = `        <wpml:waypointHeadingParam>
          <wpml:waypointHeadingMode>smoothTransition</wpml:waypointHeadingMode>
          <wpml:waypointHeadingAngle>${headingStr}</wpml:waypointHeadingAngle>
          <wpml:waypointHeadingAngleEnable>1</wpml:waypointHeadingAngleEnable>
          <wpml:waypointHeadingPathMode>${orbitHeadingPathMode}</wpml:waypointHeadingPathMode>
        </wpml:waypointHeadingParam>`;
    } else if (hasCustomHeading || isFixedHeadingMode) {
      headingParamXml = `        <wpml:waypointHeadingParam>
          <wpml:waypointHeadingMode>smoothTransition</wpml:waypointHeadingMode>
          <wpml:waypointHeadingAngle>${headingStr}</wpml:waypointHeadingAngle>
          <wpml:waypointHeadingAngleEnable>1</wpml:waypointHeadingAngleEnable>
          <wpml:waypointHeadingPathMode>followBadArc</wpml:waypointHeadingPathMode>
        </wpml:waypointHeadingParam>`;
    } else {
      headingParamXml = `        <wpml:waypointHeadingParam>
          <wpml:waypointHeadingMode>followWayline</wpml:waypointHeadingMode>
          <wpml:waypointHeadingAngle>0</wpml:waypointHeadingAngle>
          <wpml:waypointPoiPoint>0.000000,0.000000,0.000000</wpml:waypointPoiPoint>
          <wpml:waypointHeadingPathMode>followBadArc</wpml:waypointHeadingPathMode>
        </wpml:waypointHeadingParam>`;
    }

    const turnModeXml =
      isOrbit && isTimeShoot
        ? `        <wpml:waypointTurnParam>
          <wpml:waypointTurnMode>toPointAndPassWithContinuityCurvature</wpml:waypointTurnMode>
          <wpml:waypointTurnDampingDist>0.5</wpml:waypointTurnDampingDist>
        </wpml:waypointTurnParam>`
        : `        <wpml:waypointTurnParam>
          <wpml:waypointTurnMode>toPointAndStopWithDiscontinuityAngle</wpml:waypointTurnMode>
          <wpml:waypointTurnDampingDist>0</wpml:waypointTurnDampingDist>
        </wpml:waypointTurnParam>`;

    const targetAlt = wp.alt !== undefined ? wp.alt.toFixed(1) : params.default_alt.toFixed(1);
    const actStr = actions.length > 0 ? `\n${actions.join("\n")}` : "";

    chunks.push(`      <Placemark>
        <Point>
          <coordinates>${wp.lng.toFixed(7)},${wp.lat.toFixed(7)}</coordinates>
        </Point>
        <wpml:index>${i}</wpml:index>
        <wpml:executeHeight>${targetAlt}</wpml:executeHeight>
        <wpml:waypointSpeed>${speedStr}</wpml:waypointSpeed>
${headingParamXml}
${turnModeXml}${actStr}
      </Placemark>
`);
  }

  chunks.push("    </Folder>\n  </Document>\n</kml>\n");
  const waylinesWpml = chunks.join("");

  const zip = new JSZip();
  zip.file("wpmz/template.kml", templateKml);
  zip.file("wpmz/waylines.wpml", waylinesWpml);
  if (params.project_json) {
    zip.file("wandrone_project.json", params.project_json);
  }

  return zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

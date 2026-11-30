export type Lang = "id" | "en";
export type Theme = "dark" | "light";
export type DrawMode = "poly" | "rect" | "corridor" | "orbit";
export type MissionMode = "polygon" | "corridor" | "orbit";
export type ShutterTriggerMode = "frontlap" | "time_shoot";
export type OrbitPattern = "cylinderRings" | "helix";
export type HelixDirection = "ascending" | "descending";
export type OrbitTurnDirection = "clockwise" | "counterClockwise";
export type OrbitTargetStructure = "bts" | "silo" | "monument";
export type AircraftHeadingMode = "followWayline" | "fixedHeading";
export type DrawTool = "pan" | "polygon" | "reticle" | "gps" | "takeoff";

/** A geographic point on the ground as (longitude, latitude). */
export interface Pt {
  lng: number;
  lat: number;
}

/** A generated flight waypoint matching TW-Mapper-Mobile. */
export interface Waypoint {
  lat: number;
  lng: number;
  isPhoto: boolean;
  alt?: number;
  elevation?: number;
  headingDeg?: number;
}

/** Predicted camera shoot point along the flight path. */
export interface PredictedShootPoint {
  lat: number;
  lng: number;
  alt?: number;
  photo_index: number;
  timestamp_sec: number;
}

/** Independent mission block/area for Multi-Area Polygon missions. */
export interface MissionArea {
  id: string;
  name: string;
  polygon: Pt[];
  color: string;
  isLocked?: boolean;
  splitCount: number;
  takeoffPoint: Pt | null;
  takeoffElevation: number | null;
}

export interface GridParams {
  drone: string;
  alt: number;
  side: number;
  front: number;
  rotation: number;
  overshoot: number;
  start_point: "A" | "B" | string;
  zigzag_mirror: boolean;
  mode_3d: boolean;
  path_mode: "efficient" | "manual" | string;
  path_side: number;
  gimbal_pitch?: number;
  aircraft_heading_mode?: AircraftHeadingMode;
  fixed_heading_angle?: number;
  split_count?: number;
  split_by_takeoff?: boolean;
  takeoff_point?: Pt | null;
  no_fly_zones?: Pt[][];

  // Custom sensor overrides
  custom_footprint_mult?: number;
  custom_sensor_width_mm?: number;
  custom_sensor_height_mm?: number;
  custom_focal_length_mm?: number;
  custom_image_width_px?: number;
  custom_image_height_px?: number;
  custom_min_shutter_sec?: number;
  custom_max_speed_ms?: number;
  custom_drone_enum?: number;
  custom_payload_enum?: number;

  // Corridor parameters (Symmetric & Asymmetric)
  corridor_width?: number;
  is_asymmetric_corridor?: boolean;
  corridor_left_width?: number;
  corridor_right_width?: number;
  corridor_flight_lines?: string;
  corridor_curved?: boolean;
  corridor_turn_radius?: number;
  corridor_split_overlap?: number;
  corridor_overshoot?: number;

  // Shutter parameters
  trigger_mode?: ShutterTriggerMode;
  time_interval?: number;
  speed?: number;
  camera_mode?: string;

  // Orbit 3D Inspection parameters
  orbit_pattern?: OrbitPattern;
  helix_direction?: HelixDirection;
  orbit_turn_direction?: OrbitTurnDirection;
  orbit_target_structure?: OrbitTargetStructure;
  orbit_radius?: number;
  is_orbit_uniform_radius?: boolean;
  orbit_radius_top?: number;
  orbit_structure_diameter?: number;
  is_orbit_uniform_diameter?: boolean;
  orbit_structure_diameter_top?: number;
  orbit_structure_height?: number;
  orbit_alt_bottom?: number;
  orbit_alt_top?: number;
  orbit_helix_revolutions?: number;
  orbit_tiers?: number;
  orbit_points_per_ring?: number;
  orbit_vertical_overlap?: number;
  orbit_horizontal_overlap?: number;
  orbit_gimbal_pitch?: number;
  is_orbit_ingress_auto?: boolean;
  orbit_ingress_angle_deg?: number;
}

export interface CorridorParams {
  drone: string;
  alt: number;
  side: number;
  front: number;
  width: number;
  is_asymmetric?: boolean;
  left_width?: number;
  right_width?: number;
  zigzag_mirror?: boolean;
  flight_lines: string;
  curved: boolean;
  turn_radius: number;
  start_point: "A" | "B" | string;
  split_count: number;
  split_by_takeoff?: boolean;
  takeoff_point?: Pt | null;
  split_overlap: number;
  overshoot_m?: number;
  gimbal_pitch?: number;
  custom_sensor_width_mm?: number;
  custom_sensor_height_mm?: number;
  custom_focal_length_mm?: number;
  custom_image_width_px?: number;
  custom_min_shutter_sec?: number;
  trigger_mode?: ShutterTriggerMode;
  time_interval?: number;
  speed?: number;
  camera_mode?: string;
}

export interface GridResult {
  waypoints: Waypoint[];
  corners: Pt[];
  long_swath_bearing: number;
  effective_rotation?: number;
  predicted_shots?: PredictedShootPoint[];
  split_cut_indices?: number[];
  smooth_trajectory?: Waypoint[];
}

export interface CorridorResult {
  waypoints: Waypoint[];
  corridor_polygon: Pt[];
  total_length_m: number;
  effective_lines: number;
  station_cuts_m: number[];
  split_cut_indices: number[];
  total_flight_distance_m?: number;
  gsd_cm?: number;
  predicted_shots?: PredictedShootPoint[];
}

export interface Metrics {
  dist: number;
  time: number;
  photos: number;
  survey_photos?: number;
  turn_photos?: number;
  battery: number;
  area: number;
  gsd_cm?: number;
  max_split?: number;
  survey_dist?: number;
  transit_dist?: number;
  outbound_dist?: number;
  outbound_time?: number;
  return_dist?: number;
  return_time?: number;
  survey_time?: number;
  transit_time?: number;
  waypoint_count?: number;
  min_elev?: number;
  max_elev?: number;
  max_flight_alt?: number;
}

export interface TakeoffSurrounding {
  center_elev: number;
  min_elev: number;
  max_elev: number;
  avg_elev: number;
  delta_elev: number;
  radius_m: number;
  classification: "Datar" | "Miring" | "Curam" | string;
}

export interface ContourLine {
  elevation: number;
  points: Pt[];
  is_major: boolean;
}

export interface KmzParams {
  default_alt: number;
  speed: number;
  gimbal_pitch: number;
  finish_action: string;
  rc_lost_action: string;
  drone_key: string;
  heading_mode: string;
  long_swath_bearing: number;
  turn_mode: string;
  project_json?: string;
  trigger_mode?: string;
  time_interval?: number;
  mission_name?: string;
  is_orbit?: boolean;
  orbit_center_point?: Pt | null;
  orbit_turn_direction?: OrbitTurnDirection;
  orbit_gimbal_pitch?: number;
  aircraft_heading_mode?: AircraftHeadingMode;
  fixed_heading_angle?: number;
  custom_drone_enum?: number;
  custom_payload_enum?: number;
}

export interface PreviewWaypoint {
  lng: number;
  lat: number;
  alt: number;
  index: number;
  headingDeg?: number;
}

export interface KmzPreview {
  altitude: number;
  speed: number;
  finish_action: string;
  points: PreviewWaypoint[];
  polygon?: Pt[];
  project_json?: string;
  gimbal_pitch?: number;
}

export interface FollowTerrainResult {
  waypoints: Waypoint[];
  takeoffElevation: number;
  hasMissing: boolean;
}

export interface DemSlot {
  id: number;
  name: string;
  path: string;
  bbox: [number, number, number, number];
  width?: number;
  height?: number;
  bytes?: ArrayBuffer;
}

export type TerrainStatusType = "standby" | "loading" | "success" | "warning" | "error";

export interface TerrainStatus {
  type: TerrainStatusType;
  message: string;
  takeoffElevation?: number;
}

export interface PhotoPoiResult {
  fileName: string;
  fileSizeBytes: number;
  lat: number;
  lng: number;
  relativeAltitude?: number;
  absoluteAltitude?: number;
  effectiveHeight: number;
  gimbalPitch?: number;
  isNadir: boolean;
  droneModel?: string;
  captureTime?: string;
  imageUrl?: string;
  widthPx?: number;
  heightPx?: number;
}

export type AuditShotStatus = "healthy" | "blurOrThin" | "missedGap";

export interface SdCardExifPhoto {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  lat: number;
  lng: number;
  rawRelativeAltitudeM?: number;
  rawAbsoluteAltitudeM?: number;
  relativeAltitudeM: number;
  gimbalPitchDeg: number;
  rawYawDeg?: number;
  gimbalYawDeg: number;
  exposureTimeSec: number;
  focalLength35mm?: number;
  captureTimeMs?: number;
  imageWidthPx: number;
  imageHeightPx: number;
  footprintCorners: Pt[];
  footprintWidthM: number;
  footprintHeightM: number;
  motionBlurRatio: number;
  previewUrl?: string;
}

export interface AuditShotPoint {
  index: number;
  laneIndex: number;
  plannedLatLng: Pt;
  actualOrPlannedLatLng: Pt;
  altitudeM: number;
  headingDeg: number;
  status: AuditShotStatus;
  matchedPhoto?: SdCardExifPhoto;
  footprintCorners: Pt[];
  distanceDriftM: number;
  estimatedOverlapPct: number;
  statusReasonId: string;
  statusReasonEn: string;
}

export interface SdCardAuditReport {
  sourceLabel: string;
  totalFilesScanned: number;
  matchedMissionPhotos: number;
  ignoredOutsidePhotos: number;
  scanDurationMs: number;
  shotPoints: AuditShotPoint[];
  healthyCount: number;
  blurOrThinCount: number;
  missedGapCount: number;
  coverageScorePct: number;
  repairPolygon: Pt[];
  patchWaypoints: Waypoint[];
  patchPredictedShots: PredictedShootPoint[];
  patchClusterCount: number;
  patchDistanceM: number;
  patchDurationSec: number;
  patchPhotoCount: number;
}

export interface ProjectSnapshot {
  app: "wandrone-mapper";
  version: 3;
  missionName: string;
  polygon: Pt[];
  waypoints: Waypoint[];
  params: GridParams;
  exportParams: KmzParams;
  takeoff: Pt | null;
  takeoffElevation: number | null;
  batteryLimit: number;
  batteryDurationMinutes?: number;
  splitCount: number;
  autoSplitByBattery?: boolean;
  splitByTakeoff?: boolean;
  followTerrain: boolean;
  followTerrainMinAlt?: number;
  followTerrainMaxAlt?: number;
  terrainTolerance?: number;
  showWaypointAltitudes?: boolean;
  activeSubMissionIndex?: number | null;
  demSource: string;
  drawMode?: DrawMode;
  missionMode?: MissionMode;
  isOrbit?: boolean;
  orbitCenterPoint?: Pt | null;
  centerline?: Pt[];
  corridorPolygon?: Pt[];
  stationCuts?: number[];
  splitCutIndices?: number[];
  areas?: MissionArea[];
  activeAreaIndex?: number;
}

export interface StoredProject {
  id: string;
  name: string;
  created_at: number;
  updated_at: number;
  data: ProjectSnapshot;
}

// --- Auth & License (Supabase WanDrone Ecosystem) ---
export interface PilotUserSession {
  username: string;
  full_name?: string;
  contact?: string;
  role?: string;
  password_plain?: string;
}

export interface WebLicenseState {
  status: "guest" | "active" | "trial" | "expired" | "locked";
  tier: "guest" | "trial" | "hobby" | "pro" | "enterprise" | string;
  licenseKey?: string | null;
  customerName?: string | null;
  expiresAt?: string | null;
  features: string[];
  message: string;
  isDemoMode: boolean;
}

// --- Local Companion Helper (Option B) ---
export type CompanionConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "permission_prompt"
  | "permission_denied"
  | "error";

export interface CompanionCapabilities {
  version: string;
  mtp: boolean;
  fleetsync: boolean;
  streamer: boolean;
  platform: string;
}

export interface CompanionStatus {
  state: CompanionConnectionState;
  baseUrl: string;
  capabilities?: CompanionCapabilities;
  lastError?: string;
  lnaPermission?: "granted" | "prompt" | "denied" | "unknown";
}

export interface MtpFolderDetail {
  name: string;
  lastModified?: string;
  kmzFile?: string;
  size?: number;
}

export interface MtpListResult {
  success: boolean;
  deviceConnected?: boolean;
  deviceName?: string;
  manufacturer?: string;
  model?: string;
  folders?: string[];
  folderDetails?: MtpFolderDetail[];
  error?: string;
}

export interface PreflightLevelInfo {
  stageName: string;
  segmentName: string;
  status: "PASSED" | "MISSING" | "FAILED" | string;
  details: string;
  consistent: boolean;
}

export interface PreflightCheckResult {
  overallStatus: string;
  deviceName: string;
  storageDescription: string;
  resolvedPath: string;
  levels: PreflightLevelInfo[];
  isStable: boolean;
  errorSummary?: string;
}

export interface InjectResult {
  success: boolean;
  transactionId?: string;
  replacedName?: string;
  verifiedTransfer?: boolean;
  djiMissionReady?: boolean;
  localWaypointCount?: number;
  remoteWaypointCount?: number;
  sha256?: string;
  size?: number;
  message?: string;
  error?: string;
  preflightFailed?: boolean;
  preflight?: PreflightCheckResult;
}

export interface RecoveryPendingItem {
  transactionId: string;
  missionFolderName: string;
  state: string;
  status: string;
  oldFileName?: string;
  newFileSize: number;
  createdAt: string;
}

export interface RecoveryInfo {
  hasIncomplete: boolean;
  incompleteCount: number;
  pendingTransactions: RecoveryPendingItem[];
}

export interface FleetPeer {
  id: string;
  name: string;
  ip: string;
  port: number;
  last_seen_ms: number;
}

export interface DiscoveredUnit {
  id: string;
  name: string;
  host: string;
  port: number;
  user?: string;
  pass?: string;
}

export interface StreamerTelemetry {
  codec?: string | null;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  bitrate_kbps?: number | null;
  lat?: number | null;
  lon?: number | null;
  gps_sats?: number | null;
  gps_level?: number | null;
  gps_locked?: boolean | null;
  gps_fix_valid?: boolean | null;
  gps_age_ms?: number | null;
  home_lat?: number | null;
  home_lon?: number | null;
  home_altitude?: number | null;
  home_point_set?: boolean | null;
  distance_home?: number | null;
  bearing_home?: number | null;
  altitude?: number | null;
  vspeed?: number | null;
  hspeed?: number | null;
  drone_battery?: number | null;
  goggles_battery?: number | null;
  signal_rc?: number | null;
  signal_vtx?: number | null;
  recording?: boolean | null;
  rec_elapsed_sec?: number | null;
  yaw?: number | null;
}

export interface IpLocationData {
  lat: number;
  lon: number;
  city?: string;
  region?: string;
  country?: string;
}

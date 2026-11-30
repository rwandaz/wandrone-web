import L from "leaflet";
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Focus,
  Hand,
  HardDrive,
  Layers,
  LocateFixed,
  Lock,
  Map as MapIcon,
  MapPin,
  MapPinPlus,
  Maximize2,
  Minus,
  Move,
  Pencil,
  PlaneTakeoff,
  Plus,
  Redo2,
  RotateCw,
  Ruler,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Undo2,
  Unlock,
  Waves,
  X,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polygon,
  Polyline,
  Popup,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  ESRI_SATELLITE_URL,
  GOOGLE_HYBRID_URL,
  GOOGLE_SATELLITE_URL,
  MISSION_PALETTE,
  OSM_URL,
} from "../engine/drones";
import {
  calculateBufferApex,
  calculateCorridorBuffer,
  calculateOrbitCircleBuffer,
  calculatePolygonBuffer,
  haversineDistanceM,
  initialBearingDeg,
} from "../engine/geo";
import { chunkWaypoints, getEffectiveSplitCuts } from "../engine/metrics";
import { getEffectiveOrbitParams, splitOrbitWaypoints } from "../engine/orbit";
import { latLonToUtm } from "../lib/coords";
import { formatDistance } from "../lib/format";
import type { OfflineRegionBounds } from "../lib/tileCache";
import { useT } from "../lib/useI18n";
import { useApp } from "../store/AppContext";
import type { Pt } from "../types";
import { CachedTileLayer } from "./CachedTileLayer";
import { Orbit3DInspectionView } from "./Orbit3DInspectionView";
import { MapSearchBar } from "./map/MapSearchBar";
import { OfflineTileDrawer } from "./map/OfflineTileDrawer";

function createVertexIcon(color = "#00B4D8", selected = false) {
  const size = selected ? 16 : 12;
  const ring = selected ? "2.5px solid #F59E0B" : "2px solid #0C131A";
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:999px;background:${selected ? "#F59E0B" : color};border:${ring};"></div>`,
  });
}

function createTakeoffIcon() {
  return L.divIcon({
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:999px;background:#10B981;color:#041610;border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;font-family:'Barlow Semi Condensed',sans-serif;font-weight:800;font-size:14px;">H</div>`,
  });
}

function createOrbitCenterIcon() {
  return L.divIcon({
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:999px;background:#F59E0B;color:#0C131A;border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;font-family:'Barlow Semi Condensed',sans-serif;font-weight:800;font-size:11px;">POI</div>`,
  });
}

function createTerminalIcon(label: "A" | "B", bg: string) {
  return L.divIcon({
    className: "",
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `<div class="tw-terminal-badge" style="background:${bg};">${label}</div>`,
  });
}

function createWpIcon(index: number, color: string, selected: boolean, altLabel?: string) {
  const size = selected ? 22 : 16;
  const ring = selected ? "2px solid #F59E0B" : "1.5px solid #FFFFFF";
  const tag = altLabel ? `<span class="tw-wp-alt-tag" style="margin-left:3px;">${altLabel}</span>` : "";
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="display:flex;align-items:center;"><div class="tw-wp-marker" style="width:${size}px;height:${size}px;background:${color};border:${ring};">${index}</div>${tag}</div>`,
  });
}

function createArrowIcon(bearingDeg: number, color: string) {
  return L.divIcon({
    className: "",
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: `<div style="width:14px;height:14px;display:flex;align-items:center;justify-content:center;transform:rotate(${bearingDeg}deg);pointer-events:none;">
      <svg width="12" height="12" viewBox="0 0 12 12"><path d="M6 1L10.5 10L6 7.8L1.5 10Z" fill="${color}" stroke="#0C131A" stroke-width="1"/></svg>
    </div>`,
  });
}

function createBufferBadgeIcon(text: string, borderColor: string, angleDeg: number) {
  return L.divIcon({
    className: "",
    iconSize: [96, 20],
    iconAnchor: [48, 10],
    html: `<div style="display:flex;justify-content:center;transform:rotate(${angleDeg.toFixed(1)}deg);pointer-events:none;"><span class="tw-buffer-badge" style="border-color:${borderColor};">${text}</span></div>`,
  });
}

function createDroneIcon(yawDeg: number) {
  return L.divIcon({
    className: "",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<div style="width:30px;height:30px;display:flex;align-items:center;justify-content:center;transform:rotate(${yawDeg}deg);">
      <svg width="26" height="26" viewBox="0 0 24 24"><path d="M12 2L19 20L12 16L5 20Z" fill="#00B4D8" stroke="#0C131A" stroke-width="1.5"/></svg>
    </div>`,
  });
}

/** Exact 1:1 port of TW-Mapper-Mobile _InteractiveGimbalPainter (left-facing mount + L-arm + FOV cone, frameless) */
function GimbalQuickIndicator({
  pitchDeg,
  isOrbit,
}: {
  pitchDeg: number;
  isOrbit: boolean;
}) {
  const clamped = Math.max(-90, Math.min(30, pitchDeg));
  const degRot = clamped >= 0 ? 180 + clamped : 180 + clamped; // 0° -> 180° (pointing left), -90° -> 90° (pointing down)
  const thetaRad = (degRot * Math.PI) / 180;
  const cx = 30;
  const cy = 24;
  const arcR = 18;
  const tipCos = Math.cos(thetaRad);
  const tipSin = Math.sin(thetaRad);
  const accent = isOrbit || pitchDeg > -80 ? "#F97316" : "#00B4D8";
  const topArcY = isOrbit ? cy - arcR * Math.sin((30 * Math.PI) / 180) : cy;
  const topArcX = isOrbit ? cx - arcR * Math.cos((30 * Math.PI) / 180) : cx - arcR;

  return (
    <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
      {/* 1. Top drone mount */}
      <line x1="18" y1="6" x2="42" y2="6" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
      <line
        x1="30"
        y1="6"
        x2="30"
        y2="9"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {/* 2. L-shaped gimbal arm */}
      <polyline
        points="30,9 38,15 38,24 30,24"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* 3. Degree sweep arc (-90° up to 0° / +30°) */}
      <path
        d={`M ${cx} ${cy + arcR} A ${arcR} ${arcR} 0 0 1 ${topArcX.toFixed(2)} ${topArcY.toFixed(2)}`}
        fill="none"
        stroke="rgba(255,255,255,0.25)"
        strokeWidth="1.1"
      />
      {/* Horizontal 0° marker */}
      <line
        x1={cx - arcR - 2.5}
        y1={cy}
        x2={cx - arcR + 2.5}
        y2={cy}
        stroke="rgba(255,255,255,0.40)"
        strokeWidth="1"
        strokeLinecap="round"
      />
      {/* Active pitch tick on arc */}
      <line
        x1={cx + (arcR - 3) * tipCos}
        y1={cy + (arcR - 3) * tipSin}
        x2={cx + (arcR + 3) * tipCos}
        y2={cy + (arcR + 3) * tipSin}
        stroke={accent}
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* 4. Rotating camera housing + lens + translucent FOV beam */}
      <g transform={`translate(${cx}, ${cy}) rotate(${degRot})`}>
        <polygon points="11,-2 21,-5.5 21,5.5 11,2" fill={accent} fillOpacity="0.16" />
        <rect
          x="-6"
          y="-5.5"
          width="12"
          height="11"
          rx="2"
          fill="rgba(20, 28, 36, 0.88)"
          stroke="#FFFFFF"
          strokeWidth="1.5"
        />
        <rect
          x="6"
          y="-4"
          width="5"
          height="8"
          rx="1"
          fill="rgba(12, 18, 24, 0.88)"
          stroke="#FFFFFF"
          strokeWidth="1.5"
        />
        <line
          x1="11"
          y1="-2.5"
          x2="11"
          y2="2.5"
          stroke={accent}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </g>
      {/* 5. Motor hub */}
      <circle cx={cx} cy={cy} r="3.2" fill="#0B141A" stroke="#FFFFFF" strokeWidth="1.5" />
      <circle cx={cx} cy={cy} r="1.2" fill={accent} />
    </svg>
  );
}

/** Exact 1:1 port of TW-Mapper-Mobile _CompassTicksPainter + _CompassNeedlePainter (44x44) */
function CompassRoseSvg() {
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
      {/* Cardinal perimeter ticks */}
      <line x1="22" y1="1.5" x2="22" y2="5" stroke="#FF4D4D" strokeWidth="1.5" strokeLinecap="round" />
      <line
        x1="42.5"
        y1="22"
        x2="39"
        y2="22"
        stroke="rgba(255,255,255,0.35)"
        strokeWidth="1"
        strokeLinecap="round"
      />
      <line
        x1="22"
        y1="42.5"
        x2="22"
        y2="39"
        stroke="rgba(255,255,255,0.35)"
        strokeWidth="1"
        strokeLinecap="round"
      />
      <line
        x1="1.5"
        y1="22"
        x2="5"
        y2="22"
        stroke="rgba(255,255,255,0.35)"
        strokeWidth="1"
        strokeLinecap="round"
      />
      {/* Letter N inside rim */}
      <text
        x="22"
        y="11"
        textAnchor="middle"
        fill="#FF3B30"
        fontSize="7"
        fontWeight="900"
        fontFamily="IBM Plex Sans, sans-serif"
      >
        N
      </text>
      {/* North red & South silver tapered needle */}
      <polygon points="22,11.5 25.6,22 22,20 18.4,22" fill="#FF3B30" />
      <polygon points="22,32.5 25.6,22 22,24 18.4,22" fill="#E0E0E0" />
      {/* Pivot center */}
      <circle
        cx="22"
        cy="22"
        r="2.5"
        fill="#1E272E"
        stroke="rgba(255,255,255,0.7)"
        strokeWidth="1"
      />
    </svg>
  );
}

/** Exact 1:1 port of TW-Mapper-Mobile _buildCenterReticle (64x64) */
function CenterReticleSvg() {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="23" fill="none" stroke="rgba(16, 185, 129, 0.75)" strokeWidth="1.5" />
      <line x1="32" y1="3" x2="32" y2="61" stroke="rgba(16, 185, 129, 0.8)" strokeWidth="1.5" />
      <line x1="3" y1="32" x2="61" y2="32" stroke="rgba(16, 185, 129, 0.8)" strokeWidth="1.5" />
      <circle
        cx="32"
        cy="32"
        r="8"
        fill="rgba(0, 0, 0, 0.12)"
        stroke="rgba(255, 255, 255, 0.9)"
        strokeWidth="1.4"
      />
      <circle cx="32" cy="32" r="2" fill="#00B4D8" />
    </svg>
  );
}

interface MapBridgeProps {
  mapRef: React.MutableRefObject<L.Map | null>;
  drawingNfz: boolean;
  setNfzDraft: React.Dispatch<React.SetStateAction<Pt[]>>;
  onFinishNfz: () => void;
  rectAnchor: Pt | null;
  setRectAnchor: React.Dispatch<React.SetStateAction<Pt | null>>;
  setRectHover: React.Dispatch<React.SetStateAction<Pt | null>>;
  onCursorMove: (pt: Pt) => void;
  onCenterMove: (pt: Pt) => void;
}

function MapEventBridge({
  mapRef,
  drawingNfz,
  setNfzDraft,
  onFinishNfz,
  rectAnchor,
  setRectAnchor,
  setRectHover,
  onCursorMove,
  onCenterMove,
}: MapBridgeProps) {
  const map = useMap();
  const {
    state,
    patch,
    setPolygon,
    setCenterline,
    setOrbitCenter,
    setTakeoff,
    addMeasurePoint,
    toast,
  } = useApp();

  useEffect(() => {
    mapRef.current = map;
    const c = map.getCenter();
    onCenterMove({ lat: c.lat, lng: c.lng });

    const container = map.getContainer();
    let rafId = 0;
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(() => {
              map.invalidateSize({ animate: false });
            });
          })
        : null;
    ro?.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      if (mapRef.current === map) mapRef.current = null;
    };
  }, [map, mapRef, onCenterMove]);

  useEffect(() => {
    if (!state.fitRequest) return;
    const pts: Pt[] = [
      ...state.polygon,
      ...state.centerline,
      ...(state.orbitCenter ? [state.orbitCenter] : []),
      ...state.waypoints.map((w) => ({ lat: w.lat, lng: w.lng })),
      ...(state.takeoff ? [state.takeoff] : []),
    ];
    if (pts.length === 0) return;
    const b = L.latLngBounds(pts.map((p) => [p.lat, p.lng] as [number, number]));
    map.fitBounds(b, { padding: [64, 64], maxZoom: 18 });
  }, [
    state.fitRequest,
    map,
    state.polygon,
    state.centerline,
    state.orbitCenter,
    state.waypoints,
    state.takeoff,
  ]);

  useMapEvents({
    click(e) {
      const clickPt: Pt = { lat: e.latlng.lat, lng: e.latlng.lng };

      if (state.selectingTakeoff) {
        setTakeoff(clickPt);
        toast("Titik takeoff ditetapkan.", "success");
        return;
      }

      if (state.measureMode) {
        addMeasurePoint(clickPt);
        return;
      }

      if (drawingNfz) {
        setNfzDraft((prev) => [...prev, clickPt]);
        return;
      }

      if (!state.drawing) return;

      if (state.drawMode === "orbit") {
        setOrbitCenter(clickPt);
        patch({ drawing: false });
        toast("Titik pusat struktur Orbit 3D ditetapkan.", "success");
        return;
      }

      if (state.drawTool !== "polygon" && state.drawMode !== "rect") {
        // When reticle/GPS input mode is active, use + Tambah Titik button
        return;
      }

      if (state.drawMode === "rect") {
        if (!rectAnchor) {
          setRectAnchor(clickPt);
          setRectHover(clickPt);
        } else {
          const minLat = Math.min(rectAnchor.lat, clickPt.lat);
          const maxLat = Math.max(rectAnchor.lat, clickPt.lat);
          const minLng = Math.min(rectAnchor.lng, clickPt.lng);
          const maxLng = Math.max(rectAnchor.lng, clickPt.lng);
          if (Math.abs(maxLat - minLat) < 1e-6 || Math.abs(maxLng - minLng) < 1e-6) {
            toast("Area kotak terlalu kecil. Tarik lebih lebar.", "warning");
            return;
          }
          const rect: Pt[] = [
            { lat: minLat, lng: minLng },
            { lat: minLat, lng: maxLng },
            { lat: maxLat, lng: maxLng },
            { lat: maxLat, lng: minLng },
          ];
          setRectAnchor(null);
          setRectHover(null);
          setPolygon(rect);
          patch({ drawing: false });
        }
        return;
      }

      if (state.drawMode === "corridor") {
        setCenterline([...state.centerline, clickPt]);
        return;
      }

      setPolygon([...state.polygon, clickPt]);
    },
    mousemove(e) {
      const pt: Pt = { lat: e.latlng.lat, lng: e.latlng.lng };
      onCursorMove(pt);
      if (state.drawing && state.drawMode === "rect" && rectAnchor) {
        setRectHover(pt);
      }
    },
    move() {
      const c = map.getCenter();
      onCenterMove({ lat: c.lat, lng: c.lng });
    },
    moveend() {
      const c = map.getCenter();
      onCenterMove({ lat: c.lat, lng: c.lng });
    },
    dblclick() {
      if (drawingNfz) {
        onFinishNfz();
        return;
      }
      if (state.drawing && state.drawMode === "corridor" && state.centerline.length >= 2) {
        patch({ drawing: false });
      } else if (state.drawing && state.drawMode === "poly" && state.polygon.length >= 3) {
        patch({ drawing: false });
      }
    },
  });

  return null;
}

export function MapView() {
  const {
    state,
    patch,
    openModal,
    setSidebarOpen,
    setActiveTab,
    setDrawMode,
    setMapBase,
    setPolygon,
    setCenterline,
    setOrbitCenter,
    setTakeoff,
    addArea,
    scalePolygonArea,
    setParams,
    updateWaypoint,
    selectWaypoint,
    clearMeasure,
    clearArea,
    undo,
    redo,
    canUndo,
    canRedo,
    toast,
  } = useApp();
  const t = useT();
  const isId = state.lang === "id";
  const mapRef = useRef<L.Map | null>(null);
  const [cursorPt, setCursorPt] = useState<Pt | null>(null);
  const [mapCenter, setMapCenter] = useState<Pt>({
    lat: DEFAULT_CENTER[0],
    lng: DEFAULT_CENTER[1],
  });
  const [showBuffers, setShowBuffers] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [basemapMenuOpen, setBasemapMenuOpen] = useState(false);
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [drawingNfz, setDrawingNfz] = useState(false);
  const [nfzDraft, setNfzDraft] = useState<Pt[]>([]);
  const [rectAnchor, setRectAnchor] = useState<Pt | null>(null);
  const [rectHover, setRectHover] = useState<Pt | null>(null);
  const [jumpPin, setJumpPin] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [selectedVertexIdx, setSelectedVertexIdx] = useState<number | null>(null);
  const [showAreaScaleBar, setShowAreaScaleBar] = useState(false);
  const [orbitDragMode, setOrbitDragMode] = useState<"rotate" | "pan">("rotate");
  const [orbitResetToken, setOrbitResetToken] = useState(0);
  const [transitSubIdx, setTransitSubIdx] = useState(0);

  useEffect(() => {
    if (!state.drawing) {
      setRectAnchor(null);
      setRectHover(null);
      setSelectedVertexIdx(null);
      setShowAreaScaleBar(false);
    }
  }, [state.drawing]);

  useEffect(() => {
    setSelectedVertexIdx(null);
  }, [state.drawMode]);

  const finishNfz = useCallback(() => {
    if (nfzDraft.length < 3) {
      toast("Zona NFZ memerlukan minimal 3 titik sudut.", "warning");
      return;
    }
    const existing = state.params.no_fly_zones ?? [];
    setParams({ no_fly_zones: [...existing, nfzDraft] });
    setNfzDraft([]);
    setDrawingNfz(false);
    toast("Zona Terlarang (NFZ) ditambahkan.", "success");
  }, [nfzDraft, setParams, state.params.no_fly_zones, toast]);

  const handleFlyTo = useCallback((lat: number, lng: number, zoom = 16, label?: string) => {
    const map = mapRef.current;
    if (map) {
      map.flyTo([lat, lng], zoom, { duration: 0.7 });
    }
    if (label) {
      setJumpPin({ lat, lng, label });
    }
  }, []);

  const handleFitMission = () => {
    patch({ fitRequest: (state.fitRequest ?? 0) + 1 });
  };

  const handleLocateDeviceGps = () => {
    if (!navigator.geolocation) {
      toast("Geolocation GPS browser tidak tersedia.", "warning");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt: Pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        mapRef.current?.flyTo([pt.lat, pt.lng], 17, { duration: 0.7 });
        setJumpPin({ lat: pt.lat, lng: pt.lng, label: "Posisi GPS Perangkat" });
        toast("Peta dipusatkan ke lokasi GPS perangkat.", "success");
      },
      () => toast("Gagal membaca GPS perangkat.", "warning"),
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const handleSetTakeoffFromGps = () => {
    if (!navigator.geolocation) {
      toast("Geolocation GPS browser tidak tersedia.", "warning");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt: Pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setTakeoff(pt);
        mapRef.current?.flyTo([pt.lat, pt.lng], 17, { duration: 0.7 });
        toast("Titik Takeoff (H) disetel ke GPS perangkat.", "success");
      },
      () => toast("GPS belum akurat. Ketuk peta untuk menentukan Takeoff manual.", "warning"),
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const handleMoveVertexToCenter = () => {
    if (selectedVertexIdx === null) return;
    const center = mapRef.current?.getCenter()
      ? { lat: mapRef.current.getCenter().lat, lng: mapRef.current.getCenter().lng }
      : mapCenter;
    if (state.drawMode === "corridor") {
      setCenterline(state.centerline.map((p, i) => (i === selectedVertexIdx ? center : p)));
    } else if (state.drawMode === "orbit") {
      setOrbitCenter(center);
    } else {
      setPolygon(state.polygon.map((p, i) => (i === selectedVertexIdx ? center : p)));
    }
  };

  const handleMoveVertexToGps = () => {
    if (selectedVertexIdx === null) return;
    if (!navigator.geolocation) {
      toast("Geolocation GPS browser tidak tersedia.", "warning");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt: Pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (state.drawMode === "corridor") {
          setCenterline(state.centerline.map((p, i) => (i === selectedVertexIdx ? pt : p)));
        } else if (state.drawMode === "orbit") {
          setOrbitCenter(pt);
        } else {
          setPolygon(state.polygon.map((p, i) => (i === selectedVertexIdx ? pt : p)));
        }
        toast("Titik dipindahkan ke posisi GPS.", "success");
      },
      () => toast("Gagal membaca GPS perangkat.", "warning"),
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const handleDeleteSelectedVertex = () => {
    if (selectedVertexIdx === null) return;
    if (state.drawMode === "corridor") {
      setCenterline(state.centerline.filter((_, i) => i !== selectedVertexIdx));
    } else if (state.drawMode === "orbit") {
      setOrbitCenter(null);
    } else {
      setPolygon(state.polygon.filter((_, i) => i !== selectedVertexIdx));
    }
    setSelectedVertexIdx(null);
  };

  const handleScaleActiveArea = (factor: number) => {
    if (state.drawMode === "corridor") {
      if (state.centerline.length < 2) return;
      const clat =
        state.centerline.reduce((acc, p) => acc + p.lat, 0) / state.centerline.length;
      const clng =
        state.centerline.reduce((acc, p) => acc + p.lng, 0) / state.centerline.length;
      setCenterline(
        state.centerline.map((p) => ({
          lat: clat + (p.lat - clat) * factor,
          lng: clng + (p.lng - clng) * factor,
        })),
      );
      return;
    }
    scalePolygonArea(factor);
  };

  const handleAddCenterReticlePoint = () => {
    const map = mapRef.current;
    if (!map) return;
    const c = map.getCenter();
    const pt: Pt = { lat: c.lat, lng: c.lng };
    if (state.drawMode === "orbit") {
      setOrbitCenter(pt);
      patch({ drawing: false });
      toast("Pusat Orbit 3D ditetapkan di bidik tengah.", "success");
    } else if (state.drawMode === "corridor") {
      setCenterline([...state.centerline, pt]);
    } else {
      setPolygon([...state.polygon, pt]);
    }
  };

  const handleAddGpsPoint = () => {
    if (!navigator.geolocation) {
      toast("Geolocation GPS browser tidak tersedia.", "warning");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt: Pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        mapRef.current?.flyTo([pt.lat, pt.lng], 17);
        if (state.drawMode === "orbit") {
          setOrbitCenter(pt);
          patch({ drawing: false });
        } else if (state.drawMode === "corridor") {
          setCenterline([...state.centerline, pt]);
        } else {
          setPolygon([...state.polygon, pt]);
        }
        toast("Titik GPS perangkat ditambahkan.", "success");
      },
      () => toast("Gagal membaca GPS perangkat.", "warning"),
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const getViewportBounds = useCallback((): OfflineRegionBounds | null => {
    const map = mapRef.current;
    if (!map) return null;
    const b = map.getBounds();
    return {
      minLat: b.getSouth(),
      minLng: b.getWest(),
      maxLat: b.getNorth(),
      maxLng: b.getEast(),
    };
  }, []);

  const effectiveCuts = useMemo(
    () =>
      getEffectiveSplitCuts({
        drawMode: state.drawMode,
        splitCount: state.splitCount,
        splitCutIndices: state.splitCutIndices,
        waypoints: state.waypoints,
        corners: state.corners,
        takeoff: state.takeoff,
        splitByTakeoff: state.splitByTakeoff,
      }),
    [
      state.drawMode,
      state.splitCount,
      state.splitCutIndices,
      state.waypoints,
      state.corners,
      state.takeoff,
      state.splitByTakeoff,
    ],
  );

  const subMissionChunks = useMemo(() => {
    if (state.waypoints.length === 0) return [];
    if (state.drawMode === "orbit") {
      return splitOrbitWaypoints(state.waypoints, state.params, state.splitCutIndices);
    }
    return chunkWaypoints(state.waypoints, state.splitCount, effectiveCuts);
  }, [state.waypoints, state.drawMode, state.params, state.splitCutIndices, state.splitCount, effectiveCuts]);

  const safetyBuffers = useMemo(() => {
    if (!showBuffers) return [];
    const rings: Array<{ distM: number; label: string; color: string; pts: Pt[] }> = [];
    if (state.drawMode === "corridor" && state.centerline.length >= 2) {
      const w = state.params.corridor_width ?? 60;
      rings.push({
        distM: 600,
        label: "600m DEM",
        color: "#F59E0B",
        pts: calculateCorridorBuffer(state.centerline, w, 600),
      });
      rings.push({
        distM: 1000,
        label: "Buffer 1 km",
        color: "#38BDF8",
        pts: calculateCorridorBuffer(state.centerline, w, 1000),
      });
      rings.push({
        distM: 2000,
        label: "Batas 2 km",
        color: "#94A3B8",
        pts: calculateCorridorBuffer(state.centerline, w, 2000),
      });
    } else if (state.polygon.length >= 3 && state.drawMode !== "orbit") {
      rings.push({
        distM: 600,
        label: "600m DEM",
        color: "#F59E0B",
        pts: calculatePolygonBuffer(state.polygon, 600),
      });
      rings.push({
        distM: 1000,
        label: "Buffer 1 km",
        color: "#38BDF8",
        pts: calculatePolygonBuffer(state.polygon, 1000),
      });
      rings.push({
        distM: 2000,
        label: "Batas 2 km",
        color: "#94A3B8",
        pts: calculatePolygonBuffer(state.polygon, 2000),
      });
    }
    return rings.filter((r) => r.pts.length >= 3);
  }, [showBuffers, state.drawMode, state.centerline, state.params.corridor_width, state.polygon]);

  const rectPreviewRing = useMemo(() => {
    if (!rectAnchor || !rectHover) return null;
    const minLat = Math.min(rectAnchor.lat, rectHover.lat);
    const maxLat = Math.max(rectAnchor.lat, rectHover.lat);
    const minLng = Math.min(rectAnchor.lng, rectHover.lng);
    const maxLng = Math.max(rectAnchor.lng, rectHover.lng);
    return [
      { lat: minLat, lng: minLng },
      { lat: minLat, lng: maxLng },
      { lat: maxLat, lng: maxLng },
      { lat: maxLat, lng: minLng },
    ];
  }, [rectAnchor, rectHover]);

  const orbitRings = useMemo(() => {
    if (state.drawMode !== "orbit" || !state.orbitCenter) return null;
    const eff = getEffectiveOrbitParams(state.params);
    return {
      flightOuter: calculateOrbitCircleBuffer(state.orbitCenter, eff.maxRadius, 48),
      structureInner: calculateOrbitCircleBuffer(state.orbitCenter, eff.diaBottom * 0.5, 36),
    };
  }, [state.drawMode, state.orbitCenter, state.params]);

  const chunkOffsets = useMemo(() => {
    const offsets: number[] = [];
    let acc = 0;
    for (const chunk of subMissionChunks) {
      offsets.push(acc);
      acc += chunk.length;
    }
    return offsets;
  }, [subMissionChunks]);

  const effGimbalPitch =
    state.drawMode === "orbit"
      ? (state.params.orbit_gimbal_pitch ?? -35)
      : (state.params.gimbal_pitch ?? state.exportParams.gimbal_pitch);

  const hasMissionShape =
    state.drawMode === "corridor"
      ? state.centerline.length >= 2
      : state.drawMode === "orbit"
        ? state.orbitCenter !== null
        : state.polygon.length >= 3;

  const denseWaypoints = state.waypoints.length > 350;
  const cursorUtm = cursorPt ? latLonToUtm(cursorPt.lat, cursorPt.lng) : null;
  const activeBlockColor = state.areas[state.activeAreaIndex]?.color ?? "#00B4D8";
  const activeBlockLocked = Boolean(state.areas[state.activeAreaIndex]?.isLocked);

  const isCorridor = state.drawMode === "corridor";
  const isOrbit = state.drawMode === "orbit";
  const is3dOrbitActive = isOrbit && state.orbit3dViewMode && !state.drawing;
  const activePtsCount = isCorridor
    ? state.centerline.length
    : isOrbit
      ? state.orbitCenter
        ? 1
        : 0
      : state.polygon.length;
  const pointCount = activePtsCount;

  const canDeleteTakeoff = Boolean(state.takeoff && !state.followTerrain);
  const takeoffStatusColor = state.takeoff ? "#38BDF8" : "#F59E0B";

  const selectedVertexCount = isCorridor
    ? state.centerline.length
    : isOrbit
      ? state.orbitCenter
        ? 1
        : 0
      : state.polygon.length;
  const validSelectedVertex =
    state.drawing &&
    selectedVertexIdx !== null &&
    selectedVertexIdx >= 0 &&
    selectedVertexIdx < selectedVertexCount
      ? selectedVertexIdx
      : null;

  const tileUrl =
    state.mapBase === "googleHybrid"
      ? GOOGLE_HYBRID_URL
      : state.mapBase === "googleSatellite"
        ? GOOGLE_SATELLITE_URL
        : state.mapBase === "sat"
          ? ESRI_SATELLITE_URL
          : OSM_URL;

  const toggleTakeoffSelection = () => {
    const next = !state.selectingTakeoff;
    patch({ selectingTakeoff: next });
    if (next) {
      toast(
        isId
          ? "Ketuk lokasi di peta untuk menentukan titik takeoff."
          : "Tap a location on the map to set takeoff point.",
        "info",
      );
    }
  };

  const renderLeftEdgeHandles = () => {
    if (state.drawing || drawingNfz) return null;
    const sidebarOpenActive = state.sidebarOpen && !state.multiAreaPanelOpen;
    const blokOpenActive = state.multiAreaPanelOpen;

    return (
      <div className="tw-edge-handle-group">
        <button
          type="button"
          onClick={() => {
            if (state.multiAreaPanelOpen) {
              patch({ multiAreaPanelOpen: false });
              setSidebarOpen(true);
            } else {
              setSidebarOpen(!state.sidebarOpen);
            }
          }}
          className="tw-edge-handle"
          title={isId ? "Buka / Tutup Panel Parameter" : "Open / Close Parameter Panel"}
          aria-label="Toggle Panel Parameter"
        >
          {sidebarOpenActive ? (
            <ChevronLeft size={16} className="text-[#38BDF8]" />
          ) : (
            <ChevronRight size={16} className="text-[#38BDF8]" />
          )}
          <span className="tw-edge-handle-label">
            {sidebarOpenActive ? (isId ? "TUTUP" : "CLOSE") : "PARAMETER"}
          </span>
        </button>

        {!isCorridor && !isOrbit && !is3dOrbitActive ? (
          <button
            type="button"
            onClick={() => patch({ multiAreaPanelOpen: !state.multiAreaPanelOpen })}
            className="tw-edge-handle"
            title={isId ? "Buka / Tutup Panel Blok" : "Open / Close Multi-Block Panel"}
            aria-label="Toggle Panel Multi-Blok"
          >
            {blokOpenActive ? (
              <ChevronLeft size={16} className="text-[#10B981]" />
            ) : (
              <ChevronRight size={16} className="text-[#10B981]" />
            )}
            <span className="tw-edge-handle-label">
              {blokOpenActive
                ? isId
                  ? "TUTUP"
                  : "CLOSE"
                : state.areas.length > 0
                  ? `${isId ? "BLOK" : "BLOCK"} ${state.activeAreaIndex + 1}/${state.areas.length}`
                  : isId
                    ? "BLOK"
                    : "BLOCK"}
            </span>
          </button>
        ) : null}
      </div>
    );
  };

  const renderTransitFloatingText = () => {
    if (!state.takeoff || state.waypoints.length === 0 || is3dOrbitActive || !state.metrics) {
      return null;
    }
    const isSplit = state.splitCount > 1 && subMissionChunks.length > 1;
    const safeSubIdx =
      isSplit && transitSubIdx < subMissionChunks.length ? transitSubIdx : 0;
    const subChunk = isSplit ? subMissionChunks[safeSubIdx] : null;
    const subCount = subMissionChunks.length;

    let outDist = state.metrics.outbound_dist ?? 0;
    let outSec = state.metrics.outbound_time ?? 0;
    let inDist = state.metrics.return_dist ?? 0;
    let inSec = state.metrics.return_time ?? 0;
    let totalDist = state.metrics.dist;
    let totalSec = state.metrics.time;

    if (isSplit && subChunk && subChunk.length >= 1) {
      const firstWp = subChunk[0];
      const lastWp = subChunk[subChunk.length - 1];
      const spd = Math.max(1, state.exportParams.speed || 5);
      outDist = haversineDistanceM(state.takeoff, firstWp);
      inDist = haversineDistanceM(lastWp, state.takeoff);
      outSec = outDist / spd;
      inSec = inDist / spd;
      let surveyDist = 0;
      for (let i = 1; i < subChunk.length; i++) {
        surveyDist += haversineDistanceM(subChunk[i - 1], subChunk[i]);
      }
      totalDist = outDist + surveyDist + inDist;
      totalSec = totalDist / spd;
    }

    const totalRoundedSecs = Math.max(0, Math.round(totalSec));
    const totalMin = Math.floor(totalRoundedSecs / 60);
    const totalRemSec = totalRoundedSecs % 60;
    const secUnit = isId ? "d" : "s";

    return (
      <div
        onClick={() => {
          if (isSplit) {
            setTransitSubIdx((safeSubIdx + 1) % subCount);
          }
        }}
        title={isSplit ? "Klik untuk ganti Sub-Misi" : undefined}
        className={`mb-[6px] mr-[2px] px-2 py-[5px] rounded-[6px] bg-[#0C131A]/[0.56] text-right select-none ${
          isSplit ? "cursor-pointer hover:bg-[#0C131A]/75" : ""
        }`}
      >
        {isSplit ? (
          <div className="flex items-center justify-end gap-1 mb-0.5 text-[9.5px] font-extrabold text-[#00B4D8]">
            <span>‹ Sub {safeSubIdx + 1} / {subCount} ›</span>
          </div>
        ) : null}
        <div className="text-[10px] font-bold text-[#FFAB40] leading-[1.25] font-mono-num">
          {isSplit
            ? `Pergi (S${safeSubIdx + 1}): ${Math.round(outDist)}m (${Math.round(outSec)}${secUnit})`
            : isId
              ? `Pergi: ${Math.round(outDist)}m (${Math.round(outSec)}${secUnit})`
              : `Outbound: ${Math.round(outDist)}m (${Math.round(outSec)}${secUnit})`}
        </div>
        <div className="text-[10px] font-bold text-[#CE93D8] leading-[1.25] font-mono-num">
          {isSplit
            ? `Pulang (S${safeSubIdx + 1}): ${Math.round(inDist)}m (${Math.round(inSec)}${secUnit})`
            : isId
              ? `Pulang: ${Math.round(inDist)}m (${Math.round(inSec)}${secUnit})`
              : `Return: ${Math.round(inDist)}m (${Math.round(inSec)}${secUnit})`}
        </div>
        <div className="text-[10px] font-extrabold text-white/95 leading-[1.25] font-mono-num">
          Total: {(totalDist / 1000).toFixed(2)} km ({totalMin}m {totalRemSec}
          {secUnit})
        </div>
      </div>
    );
  };

  const renderTakeoffQuickButton = () => {
    return (
      <div className="w-[148px] h-[36px] rounded-[6px] bg-[#16202C]/80 overflow-hidden flex items-center">
        <button
          type="button"
          onClick={toggleTakeoffSelection}
          className="flex-1 min-w-0 h-full pl-[10px] pr-1 flex items-center gap-[4px] text-left hover:bg-white/5 cursor-pointer"
          title={
            isId
              ? "Tetapkan atau geser posisi Titik Takeoff (H) di peta"
              : "Set or move Takeoff Point (H) on map"
          }
        >
          {state.takeoff ? (
            <PlaneTakeoff size={14} style={{ color: takeoffStatusColor }} className="shrink-0" />
          ) : state.selectingTakeoff ? (
            <MapPin size={14} style={{ color: takeoffStatusColor }} className="shrink-0" />
          ) : (
            <PlaneTakeoff size={14} style={{ color: takeoffStatusColor }} className="shrink-0" />
          )}
          <span className="text-[10.5px] font-extrabold text-[#F8FAFC] truncate">
            {state.takeoff
              ? "Takeoff (H)"
              : state.selectingTakeoff
                ? isId
                  ? "Klik Peta"
                  : "Tap Map"
                : isId
                  ? "+ Peta"
                  : "+ Map"}
          </span>
        </button>

        <div className="w-[1px] h-[18px] bg-[#334155] shrink-0" />

        <button
          type="button"
          onClick={handleSetTakeoffFromGps}
          className="w-[32px] h-full flex items-center justify-center hover:bg-white/5 cursor-pointer shrink-0"
          title={isId ? "Set Takeoff ke Lokasi GPS Saya" : "Set Takeoff to My GPS"}
          aria-label={isId ? "Set Takeoff ke GPS" : "Set Takeoff from GPS"}
        >
          <LocateFixed size={15} style={{ color: takeoffStatusColor }} />
        </button>

        {canDeleteTakeoff ? (
          <>
            <div className="w-[1px] h-[18px] bg-[#334155] shrink-0" />
            <button
              type="button"
              onClick={() => {
                patch({ takeoff: null, takeoffElevation: null, takeoffSurrounding: null });
                toast(
                  isId ? "Titik Takeoff dihapus." : "Takeoff point cleared.",
                  "info",
                );
              }}
              className="w-[28px] h-full flex items-center justify-center hover:bg-white/5 cursor-pointer shrink-0"
              title={isId ? "Hapus Titik Takeoff" : "Delete Takeoff Point"}
              aria-label={isId ? "Hapus Titik Takeoff" : "Delete Takeoff"}
            >
              <X size={14} className="text-[#EF4444]" />
            </button>
          </>
        ) : null}
      </div>
    );
  };

  const renderBottomRightDock = () => {
    if (drawingNfz) return null;

    if (state.drawing) {
      return (
        <div className="pointer-events-auto absolute bottom-5 right-3 z-[520] flex flex-col items-end">
          {renderTransitFloatingText()}
          {state.drawMode === "poly" || state.drawMode === "rect" ? (
            <button
              type="button"
              onClick={() => {
                addArea();
                patch({ drawing: true, multiAreaPanelOpen: false });
              }}
              className="w-[148px] h-[36px] rounded-[6px] bg-[#00B4D8] hover:bg-[#38BDF8] text-[#04121C] flex items-center justify-center gap-[5px] text-[11.5px] font-extrabold mb-[5px] cursor-pointer transition-colors"
            >
              <Layers size={15} className="text-[#04121C]" />
              <span>{isId ? "Tambah Blok Misi" : "Add Block Mission"}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              if (state.drawTool === "gps") {
                handleAddGpsPoint();
              } else {
                handleAddCenterReticlePoint();
              }
            }}
            className="w-[148px] h-[36px] rounded-[6px] bg-[#10B981] hover:bg-[#34D399] text-[#04130E] flex items-center justify-center gap-[5px] text-[11.5px] font-extrabold cursor-pointer transition-colors"
          >
            {state.drawTool === "gps" ? (
              <LocateFixed size={15} className="text-[#04130E]" />
            ) : (
              <MapPin size={15} className="text-[#04130E]" />
            )}
            <span>{isId ? "Tambah Titik" : "Add Point"}</span>
          </button>
        </div>
      );
    }

    return (
      <div className="pointer-events-auto absolute bottom-5 right-3 z-[520] flex flex-col items-end">
        {renderTransitFloatingText()}

        {isOrbit ? (
          <>
            {is3dOrbitActive ? (
              <div className="w-[148px] h-[36px] rounded-[6px] bg-[#1E293B] overflow-hidden flex mb-[6px]">
                <button
                  type="button"
                  onClick={() => setOrbitDragMode("rotate")}
                  className={`flex-1 flex items-center justify-center gap-[2px] text-[9.5px] cursor-pointer ${
                    orbitDragMode === "rotate"
                      ? "bg-[#00B4D8] text-[#04121C] font-extrabold"
                      : "text-[#94A3B8] font-semibold hover:text-white"
                  }`}
                >
                  <RotateCw size={11} />
                  <span>{isId ? "Putar" : "Rotate"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOrbitDragMode("pan")}
                  className={`flex-1 flex items-center justify-center gap-[2px] text-[9.5px] cursor-pointer ${
                    orbitDragMode === "pan"
                      ? "bg-[#00B4D8] text-[#04121C] font-extrabold"
                      : "text-[#94A3B8] font-semibold hover:text-white"
                  }`}
                >
                  <Move size={11} />
                  <span>{isId ? "Geser" : "Pan"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOrbitResetToken((n) => n + 1)}
                  className="flex-1 flex items-center justify-center gap-[2px] text-[9.5px] text-[#94A3B8] font-semibold hover:text-white cursor-pointer"
                >
                  <Focus size={11} />
                  <span>{isId ? "Pusat" : "Center"}</span>
                </button>
              </div>
            ) : null}

            <div className="w-[148px] h-[36px] rounded-[6px] bg-[#1E293B] overflow-hidden flex mb-[8px]">
              <button
                type="button"
                onClick={() => patch({ orbit3dViewMode: false })}
                className={`flex-1 flex items-center justify-center gap-1 text-[11px] cursor-pointer ${
                  !is3dOrbitActive
                    ? "bg-[#00B4D8] text-[#04121C] font-extrabold"
                    : "text-[#94A3B8] font-semibold hover:text-white"
                }`}
              >
                <MapIcon size={13} />
                <span>2D</span>
              </button>
              <button
                type="button"
                onClick={() => patch({ orbit3dViewMode: true })}
                className={`flex-1 flex items-center justify-center gap-1 text-[11px] cursor-pointer ${
                  is3dOrbitActive
                    ? "bg-[#00B4D8] text-[#04121C] font-extrabold"
                    : "text-[#94A3B8] font-semibold hover:text-white"
                }`}
              >
                <Eye size={13} />
                <span>3D</span>
              </button>
            </div>
          </>
        ) : null}

        <div className="flex items-end gap-[8px]">
          {/* Frameless Left-Pointing Interactive Gimbal SVG (52x52) */}
          <button
            type="button"
            onClick={() => {
              patch({ multiAreaPanelOpen: false });
              setActiveTab(isOrbit ? "orbit" : "camera");
            }}
            className="relative w-[52px] h-[52px] bg-transparent border-0 p-0 cursor-pointer shrink-0 hover:opacity-90"
            title={
              isId
                ? `Sudut Gimbal: ${effGimbalPitch}° • Ketuk untuk atur di sidebar`
                : `Gimbal Pitch: ${effGimbalPitch}° • Tap to adjust in sidebar`
            }
          >
            <GimbalQuickIndicator pitchDeg={effGimbalPitch} isOrbit={isOrbit} />
            <span
              className="absolute right-0 bottom-0 text-[9px] font-extrabold text-white leading-none font-mono-num"
              style={{ textShadow: "0 1px 4px #000, 0 0 6px #000" }}
            >
              {effGimbalPitch}°
            </span>
          </button>

          {/* Stacked Takeoff (148x36) + Draw/Edit Misi (148x36) */}
          <div className="flex flex-col items-end gap-[8px]">
            {renderTakeoffQuickButton()}

            <button
              type="button"
              onClick={() => {
                setMeasureIfNeeded();
                patch({
                  orbit3dViewMode: false,
                  drawing: true,
                  selectingTakeoff: false,
                });
              }}
              className={`w-[148px] h-[36px] rounded-[6px] text-[#04130E] flex items-center justify-center gap-[5px] text-[11px] font-extrabold cursor-pointer transition-colors ${
                hasMissionShape
                  ? "bg-[#00B4D8] hover:bg-[#38BDF8]"
                  : "bg-[#10B981] hover:bg-[#34D399]"
              }`}
            >
              {hasMissionShape ? (
                <Pencil size={15} className="text-[#04130E]" />
              ) : (
                <MapPinPlus size={15} className="text-[#04130E]" />
              )}
              <span>
                {hasMissionShape
                  ? isId
                    ? "Edit Misi"
                    : "Edit Mission"
                  : isId
                    ? "Gambar Misi"
                    : "Draw Mission"}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Full 3D Orbit View Stage
  if (is3dOrbitActive) {
    return (
      <div className="tw-map-stage">
        <Orbit3DInspectionView
          params={state.params}
          interactionMode={orbitDragMode}
          onInteractionModeChange={setOrbitDragMode}
          resetToken={orbitResetToken}
          hideBottomBar
          onSwitchTo2D={() => patch({ orbit3dViewMode: false })}
        />

        {renderLeftEdgeHandles()}

        {/* Bottom-Left 44x44 Compass Rose (Always present in 3D just like Mobile) */}
        <div className="pointer-events-auto absolute bottom-3 left-3 z-[510]">
          <button
            type="button"
            onClick={() => setOrbitResetToken((n) => n + 1)}
            className="w-[44px] h-[44px] rounded-full bg-[#16202C]/80 flex items-center justify-center cursor-pointer"
            title={isId ? "Pusatkan Orientasi Utara 3D" : "Reset 3D North Orientation"}
          >
            <CompassRoseSvg />
          </button>
        </div>

        {renderBottomRightDock()}
      </div>
    );
  }

  return (
    <div
      className={`tw-map-stage ${
        state.selectingTakeoff || state.drawing || drawingNfz || state.measureMode
          ? "cursor-crosshair"
          : ""
      }`}
    >
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        zoomControl={false}
        doubleClickZoom={!state.drawing && !drawingNfz && !state.measureMode}
        className="w-full h-full"
      >
        <CachedTileLayer
          url={tileUrl}
          baseType={state.mapBase}
          maxZoom={19}
          crossOrigin="anonymous"
        />

        <MapEventBridge
          mapRef={mapRef}
          drawingNfz={drawingNfz}
          setNfzDraft={setNfzDraft}
          onFinishNfz={finishNfz}
          rectAnchor={rectAnchor}
          setRectAnchor={setRectAnchor}
          setRectHover={setRectHover}
          onCursorMove={setCursorPt}
          onCenterMove={setMapCenter}
        />

        {/* Safety Buffers (600m, 1km, 2km) */}
        {safetyBuffers.map((ring) => {
          const apex = calculateBufferApex(ring.pts);
          return (
            <Fragment key={ring.distM}>
              <Polygon
                positions={ring.pts.map((p) => [p.lat, p.lng])}
                pathOptions={{
                  color: ring.color,
                  weight: 1.3,
                  dashArray: "6 5",
                  fill: false,
                  opacity: 0.72,
                  interactive: false,
                }}
              />
              <Marker
                position={[apex.pt.lat, apex.pt.lng]}
                icon={createBufferBadgeIcon(ring.label, ring.color, apex.angleDeg)}
                interactive={false}
              />
            </Fragment>
          );
        })}

        {/* Non-active Multi-Area Background Polygons */}
        {state.drawMode !== "corridor" &&
          state.drawMode !== "orbit" &&
          state.areas.map((area, idx) => {
            if (idx === state.activeAreaIndex || area.polygon.length < 3) return null;
            return (
              <Polygon
                key={area.id}
                positions={area.polygon.map((p) => [p.lat, p.lng])}
                pathOptions={{
                  color: area.color,
                  weight: 1.8,
                  dashArray: "5 4",
                  fillColor: area.color,
                  fillOpacity: 0.08,
                  interactive: false,
                }}
              >
                <Tooltip sticky>{area.name}</Tooltip>
              </Polygon>
            );
          })}

        {/* Active Survey Polygon Boundary */}
        {state.polygon.length >= 3 && state.drawMode !== "corridor" && state.drawMode !== "orbit" ? (
          <Polygon
            positions={state.polygon.map((p) => [p.lat, p.lng])}
            pathOptions={{
              color: activeBlockColor,
              weight: 2.2,
              fillColor: activeBlockColor,
              fillOpacity: 0.14,
              interactive: false,
            }}
          />
        ) : null}

        {/* Draft Polygon while drawing */}
        {state.polygon.length === 2 && state.drawMode !== "corridor" && state.drawMode !== "orbit" ? (
          <Polyline
            positions={state.polygon.map((p) => [p.lat, p.lng])}
            pathOptions={{ color: activeBlockColor, weight: 2, dashArray: "5 5" }}
          />
        ) : null}

        {/* Draggable Polygon Vertex Handles */}
        {state.drawMode !== "corridor" &&
          state.drawMode !== "orbit" &&
          state.polygon.map((pt, idx) => (
            <Marker
              key={`poly_v_${idx}`}
              position={[pt.lat, pt.lng]}
              icon={createVertexIcon(activeBlockColor, state.drawing && validSelectedVertex === idx)}
              draggable={!activeBlockLocked && state.editMode && !state.selectingTakeoff && !drawingNfz}
              eventHandlers={{
                click() {
                  if (state.drawing) setSelectedVertexIdx(idx);
                },
                dragend(ev) {
                  const ll = ev.target.getLatLng();
                  const next = state.polygon.map((p, i) =>
                    i === idx ? { lat: ll.lat, lng: ll.lng } : p,
                  );
                  setPolygon(next);
                },
                contextmenu() {
                  if (state.editMode && !activeBlockLocked && state.polygon.length > 3) {
                    setPolygon(state.polygon.filter((_, i) => i !== idx));
                  }
                },
              }}
            />
          ))}

        {/* Rectangle Rubberband Preview */}
        {rectPreviewRing ? (
          <Polygon
            positions={rectPreviewRing.map((p) => [p.lat, p.lng])}
            pathOptions={{
              color: "#00B4D8",
              weight: 2,
              dashArray: "6 4",
              fillColor: "#00B4D8",
              fillOpacity: 0.15,
              interactive: false,
            }}
          />
        ) : null}

        {/* Orbit 3D Rings & POI Marker */}
        {orbitRings ? (
          <>
            <Polygon
              positions={orbitRings.flightOuter.map((p) => [p.lat, p.lng])}
              pathOptions={{
                color: "#10B981",
                weight: 2,
                dashArray: "5 4",
                fillColor: "#10B981",
                fillOpacity: 0.08,
                interactive: false,
              }}
            />
            <Polygon
              positions={orbitRings.structureInner.map((p) => [p.lat, p.lng])}
              pathOptions={{
                color: "#F59E0B",
                weight: 1.8,
                fillColor: "#F59E0B",
                fillOpacity: 0.25,
                interactive: false,
              }}
            />
          </>
        ) : null}
        {state.drawMode === "orbit" && state.orbitCenter ? (
          <Marker
            position={[state.orbitCenter.lat, state.orbitCenter.lng]}
            icon={createOrbitCenterIcon()}
            draggable={!state.drawing && !state.selectingTakeoff}
            eventHandlers={{
              dragend(ev) {
                const ll = ev.target.getLatLng();
                setOrbitCenter({ lat: ll.lat, lng: ll.lng });
              },
            }}
          >
            <Popup>
              <div className="text-xs space-y-1">
                <div className="font-bold">Titik Pusat Orbit (POI)</div>
                <div className="font-mono-num">
                  {state.orbitCenter.lat.toFixed(6)}, {state.orbitCenter.lng.toFixed(6)}
                </div>
              </div>
            </Popup>
          </Marker>
        ) : null}

        {/* Corridor Envelope & Centerline */}
        {state.drawMode === "corridor" && state.corridorPolygon.length >= 3 ? (
          <Polygon
            positions={state.corridorPolygon.map((p) => [p.lat, p.lng])}
            pathOptions={{
              color: "#38BDF8",
              weight: 1.8,
              fillColor: "#38BDF8",
              fillOpacity: 0.12,
              interactive: false,
            }}
          />
        ) : null}
        {state.drawMode === "corridor" && state.centerline.length >= 2 ? (
          <Polyline
            positions={state.centerline.map((p) => [p.lat, p.lng])}
            pathOptions={{ color: "#38BDF8", weight: 2.5, dashArray: "6 4" }}
          />
        ) : null}
        {state.drawMode === "corridor" &&
          state.centerline.map((pt, idx) => (
            <Marker
              key={`cl_v_${idx}`}
              position={[pt.lat, pt.lng]}
              icon={createVertexIcon("#38BDF8", state.drawing && validSelectedVertex === idx)}
              draggable={state.editMode && !state.selectingTakeoff && !drawingNfz}
              eventHandlers={{
                click() {
                  if (state.drawing) setSelectedVertexIdx(idx);
                },
                dragend(ev) {
                  const ll = ev.target.getLatLng();
                  const next = state.centerline.map((p, i) =>
                    i === idx ? { lat: ll.lat, lng: ll.lng } : p,
                  );
                  setCenterline(next);
                },
                contextmenu() {
                  if (state.editMode && state.centerline.length > 2) {
                    setCenterline(state.centerline.filter((_, i) => i !== idx));
                  }
                },
              }}
            />
          ))}

        {/* Measure Tool Polyline */}
        {state.measurePoints.length >= 2 ? (
          <Polyline
            positions={state.measurePoints.map((p) => [p.lat, p.lng])}
            pathOptions={{ color: "#F59E0B", weight: 2.5, dashArray: "6 4" }}
          />
        ) : null}
        {state.measurePoints.map((pt, idx) => {
          const segDist = idx > 0 ? haversineDistanceM(state.measurePoints[idx - 1], pt) : 0;
          return (
            <CircleMarker
              key={`msr_${idx}`}
              center={[pt.lat, pt.lng]}
              radius={5}
              pathOptions={{ color: "#F59E0B", fillColor: "#0C131A", fillOpacity: 1, weight: 2 }}
            >
              {idx > 0 ? (
                <Tooltip permanent direction="top" offset={[0, -6]}>
                  <span className="font-mono-num text-[10px]">{formatDistance(segDist)}</span>
                </Tooltip>
              ) : null}
            </CircleMarker>
          );
        })}

        {/* No-Fly Zones (NFZ) */}
        {(state.params.no_fly_zones ?? []).map((zone, idx) => (
          <Polygon
            key={`nfz_${idx}`}
            positions={zone.map((p) => [p.lat, p.lng])}
            pathOptions={{
              color: "#EF4444",
              weight: 2,
              dashArray: "5 4",
              fillColor: "#EF4444",
              fillOpacity: 0.28,
            }}
          >
            <Tooltip sticky>Zona Terlarang (NFZ #{idx + 1})</Tooltip>
          </Polygon>
        ))}

        {/* NFZ Draft Polygon */}
        {drawingNfz && nfzDraft.length >= 2 ? (
          <Polygon
            positions={nfzDraft.map((p) => [p.lat, p.lng])}
            pathOptions={{
              color: "#EF4444",
              weight: 2,
              dashArray: "4 4",
              fillColor: "#EF4444",
              fillOpacity: 0.22,
            }}
          />
        ) : null}
        {drawingNfz &&
          nfzDraft.map((pt, idx) => (
            <Marker
              key={`nfz_draft_${idx}`}
              position={[pt.lat, pt.lng]}
              icon={createVertexIcon("#EF4444")}
            />
          ))}

        {/* Contour Lines */}
        {state.showContourLines &&
          state.contourLines.map((line, idx) => (
            <Polyline
              key={`cnt_${idx}`}
              positions={line.points.map((p) => [p.lat, p.lng])}
              pathOptions={{
                color: line.is_major ? "#F59E0B" : "#FDE68A",
                weight: line.is_major ? 2.0 : 1.0,
                opacity: line.is_major ? 0.85 : 0.45,
              }}
            >
              <Tooltip sticky>{line.elevation.toFixed(1)} m mdpl</Tooltip>
            </Polyline>
          ))}

        {/* Sub-Mission Flight Paths, Transit Lines & Waypoints */}
        {subMissionChunks.map((chunk, chunkIdx) => {
          if (chunk.length === 0) return null;
          const color = MISSION_PALETTE[chunkIdx % MISSION_PALETTE.length];
          const isFocused =
            state.activeSubMissionIndex === null || state.activeSubMissionIndex === chunkIdx;
          const opacity = isFocused ? 0.95 : 0.22;
          const offset = chunkOffsets[chunkIdx] ?? 0;
          const arrowStride = Math.max(1, Math.floor(chunk.length / 8));

          return (
            <Fragment key={`chunk_${chunkIdx}`}>
              {state.takeoff && isFocused ? (
                <>
                  <Polyline
                    positions={[
                      [state.takeoff.lat, state.takeoff.lng],
                      [chunk[0].lat, chunk[0].lng],
                    ]}
                    pathOptions={{
                      color,
                      weight: 2,
                      dashArray: "6 6",
                      opacity: 0.75,
                      interactive: false,
                    }}
                  />
                  <Polyline
                    positions={[
                      [chunk[chunk.length - 1].lat, chunk[chunk.length - 1].lng],
                      [state.takeoff.lat, state.takeoff.lng],
                    ]}
                    pathOptions={{
                      color,
                      weight: 2,
                      dashArray: "3 6",
                      opacity: 0.6,
                      interactive: false,
                    }}
                  />
                </>
              ) : null}

              <Polyline
                positions={chunk.map((w) => [w.lat, w.lng])}
                pathOptions={{
                  color,
                  weight: isFocused ? 3.0 : 1.8,
                  opacity,
                }}
              />

              {isFocused &&
                chunk.map((wp, i) => {
                  if (i >= chunk.length - 1 || i % arrowStride !== 0) return null;
                  const next = chunk[i + 1];
                  if (haversineDistanceM(wp, next) < 8) return null;
                  const midLat = (wp.lat + next.lat) / 2;
                  const midLng = (wp.lng + next.lng) / 2;
                  const brng = initialBearingDeg(wp, next);
                  return (
                    <Marker
                      key={`arr_${chunkIdx}_${i}`}
                      position={[midLat, midLng]}
                      icon={createArrowIcon(brng, color)}
                      interactive={false}
                    />
                  );
                })}

              {isFocused ? (
                <>
                  <Marker
                    position={[chunk[0].lat, chunk[0].lng]}
                    icon={createTerminalIcon("A", color)}
                    interactive={false}
                  />
                  <Marker
                    position={[chunk[chunk.length - 1].lat, chunk[chunk.length - 1].lng]}
                    icon={createTerminalIcon("B", "#F59E0B")}
                    interactive={false}
                  />
                </>
              ) : null}

              {isFocused &&
                chunk.map((wp, localIdx) => {
                  const globalIdx = offset + localIdx;
                  const isSelected = state.selectedWaypointIndex === globalIdx;
                  const isBreakpoint = state.resumeBreakpointIndex === globalIdx;
                  const isEndpoint = localIdx === 0 || localIdx === chunk.length - 1;
                  const showAllDetailed = state.waypoints.length <= 60;
                  let isTurnCorner = isEndpoint || isBreakpoint;
                  if (!isTurnCorner && localIdx > 0 && localIdx < chunk.length - 1) {
                    const bPrev = initialBearingDeg(chunk[localIdx - 1], wp);
                    const bNext = initialBearingDeg(wp, chunk[localIdx + 1]);
                    const diff = Math.abs(bPrev - bNext);
                    const ang = diff > 180 ? 360 - diff : diff;
                    if (ang > 15) isTurnCorner = true;
                  }
                  const cornerKeepStride = chunk.length > 180 ? Math.max(1, Math.floor(chunk.length / 48)) : 1;
                  if (
                    !showAllDetailed &&
                    !isSelected &&
                    !isBreakpoint &&
                    !isEndpoint &&
                    !(isTurnCorner && localIdx % cornerKeepStride === 0)
                  ) {
                    return null;
                  }
                  const altStr =
                    state.showWaypointAltitudes && wp.alt !== undefined
                      ? `${Math.round(wp.alt)}m`
                      : undefined;
                  return (
                    <Marker
                      key={`wp_${globalIdx}`}
                      position={[wp.lat, wp.lng]}
                      icon={createWpIcon(globalIdx + 1, isBreakpoint ? "#EF4444" : color, isSelected || isBreakpoint, altStr)}
                      draggable={!denseWaypoints && !state.drawing && !state.selectingTakeoff}
                      eventHandlers={{
                        click() {
                          selectWaypoint(globalIdx);
                        },
                        dragend(ev) {
                          const ll = ev.target.getLatLng();
                          updateWaypoint(globalIdx, { lat: ll.lat, lng: ll.lng });
                        },
                      }}
                    >
                      <Popup>
                        <div className="text-xs space-y-1">
                          <div className="font-bold">
                            Waypoint #{globalIdx + 1} (Sub-Misi {chunkIdx + 1})
                          </div>
                          <div className="font-mono-num">
                            {wp.lat.toFixed(6)}, {wp.lng.toFixed(6)}
                          </div>
                          <div>
                            Alt Relatif:{" "}
                            <strong>{wp.alt !== undefined ? `${wp.alt.toFixed(1)} m` : `${state.params.alt} m`}</strong>
                          </div>
                          {wp.elevation !== undefined ? (
                            <div>Elevasi Tanah: {wp.elevation.toFixed(1)} m mdpl</div>
                          ) : null}
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}
            </Fragment>
          );
        })}

        {/* Predicted Camera Shots Dots in Time Shoot Mode */}
        {state.params.trigger_mode === "time_shoot" &&
          state.predictedShots.slice(0, 600).map((s, idx) => (
            <CircleMarker
              key={`shot_${idx}`}
              center={[s.lat, s.lng]}
              radius={2.5}
              pathOptions={{
                color: "#F59E0B",
                fillColor: "#F59E0B",
                fillOpacity: 0.9,
                weight: 1,
                interactive: false,
              }}
            />
          ))}

        {/* Takeoff Safety Circle Radius & Marker (H) */}
        {state.takeoff ? (
          <>
            <Circle
              center={[state.takeoff.lat, state.takeoff.lng]}
              radius={state.takeoffRadiusM}
              pathOptions={{
                color: "#10B981",
                weight: 1.3,
                dashArray: "4 4",
                fillColor: "#10B981",
                fillOpacity: 0.08,
                interactive: false,
              }}
            />
            <Marker
              position={[state.takeoff.lat, state.takeoff.lng]}
              icon={createTakeoffIcon()}
              draggable={!state.drawing && !drawingNfz}
              eventHandlers={{
                dragend(ev) {
                  const ll = ev.target.getLatLng();
                  setTakeoff({ lat: ll.lat, lng: ll.lng });
                },
              }}
            >
              <Popup>
                <div className="text-xs space-y-1">
                  <div className="font-bold">Titik Takeoff / Home (H)</div>
                  <div className="font-mono-num">
                    {state.takeoff.lat.toFixed(6)}, {state.takeoff.lng.toFixed(6)}
                  </div>
                  <div>Radius Aman Lahan: {state.takeoffRadiusM} m</div>
                  {state.takeoffElevation !== null ? (
                    <div>Elevasi: {state.takeoffElevation.toFixed(1)} m mdpl</div>
                  ) : null}
                </div>
              </Popup>
            </Marker>
          </>
        ) : null}

        {jumpPin ? (
          <CircleMarker
            center={[jumpPin.lat, jumpPin.lng]}
            radius={7}
            pathOptions={{
              color: "#00B4D8",
              fillColor: "#0C131A",
              fillOpacity: 0.9,
              weight: 2.5,
            }}
          >
            <Popup>{jumpPin.label}</Popup>
          </CircleMarker>
        ) : null}

        {state.trail.length >= 2 ? (
          <Polyline
            positions={state.trail.map((p) => [p.lat, p.lng])}
            pathOptions={{ color: "#10B981", weight: 2.5, opacity: 0.9 }}
          />
        ) : null}
        {state.streamerConnected &&
        typeof state.telemetry?.lat === "number" &&
        typeof state.telemetry?.lon === "number" ? (
          <Marker
            position={[state.telemetry.lat, state.telemetry.lon]}
            icon={createDroneIcon(state.telemetry.yaw ?? 0)}
          >
            <Tooltip permanent direction="top" offset={[0, -14]}>
              <span className="font-mono-num text-[10px]">
                ALT {(state.telemetry.altitude ?? 0).toFixed(0)}m ·{" "}
                {(state.telemetry.hspeed ?? 0).toFixed(1)}m/s
              </span>
            </Tooltip>
          </Marker>
        ) : null}
      </MapContainer>

      {/* Expandable Top-Right Location Search Flyout */}
      <MapSearchBar
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onFlyTo={handleFlyTo}
      />

      {/* Offline Tile Drawer */}
      <OfflineTileDrawer
        open={offlineOpen || state.modal === "offlineMap"}
        onClose={() => {
          setOfflineOpen(false);
          if (state.modal === "offlineMap") patch({ modal: "none" });
        }}
        getViewportBounds={getViewportBounds}
      />

      {/* VERTICALLY-CENTERED LEFT-EDGE HANDLE TABS (1:1 TW-Mapper-Mobile) */}
      {renderLeftEdgeHandles()}

      {/* TOP-LEFT PURE COORDINATE TEXT IN DRAWING MODE (1:1 TW-Mapper-Mobile) */}
      {state.drawing ? (
        <div
          className={`pointer-events-none fixed sm:absolute ${
            pointCount > 0 ? "top-[32px]" : "top-[10px]"
          } left-3 z-[510] text-[11px] font-mono-num font-bold text-white select-none`}
          style={{ textShadow: "0 1px 4px #000, 0 0 2px #000" }}
        >
          {mapCenter.lat.toFixed(6)}, {mapCenter.lng.toFixed(6)}
        </div>
      ) : null}

      {/* CENTER MAP CROSSHAIR RETICLE (1:1 TW-Mapper-Mobile 64x64 SVG, no button under reticle) */}
      {state.drawing && state.drawTool === "reticle" ? (
        <div className="pointer-events-none absolute inset-0 z-[510] flex items-center justify-center">
          <CenterReticleSvg />
        </div>
      ) : null}

      {/* TOP-RIGHT MAP CONTROLS (1:1 TW-Mapper-Mobile Idle 1-Col Stack vs Drawing 2-Col 84px Grid) */}
      {drawingNfz ? (
        <div className="pointer-events-auto absolute top-2.5 right-3 z-[530] flex items-center gap-1.5 p-1.5 rounded-[6px] bg-[#111923]">
          <button
            type="button"
            onClick={() => setNfzDraft([])}
            className="h-[30px] px-2.5 rounded-[6px] bg-[#EF4444]/15 text-[#EF4444] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Trash2 size={13} /> Bersihkan
          </button>
          <button
            type="button"
            onClick={finishNfz}
            className="h-[30px] px-3 rounded-[6px] bg-[#10B981] text-[#04130E] text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
          >
            <Check size={13} /> Selesai NFZ
          </button>
          <button
            type="button"
            onClick={() => {
              setDrawingNfz(false);
              setNfzDraft([]);
            }}
            className="w-[30px] h-[30px] rounded-[6px] bg-[#1E293B] text-[#94A3B8] flex items-center justify-center cursor-pointer"
            aria-label="Batal NFZ"
          >
            <X size={13} />
          </button>
        </div>
      ) : state.drawing ? (
        <div className="pointer-events-auto absolute top-2.5 right-3 z-[530] flex flex-col items-end gap-1.5">
          <div className="flex items-start gap-[8px]">
            {/* Left Column: Undo, Redo, Trash2 (38x38) */}
            <div className="flex flex-col gap-[6px]">
              <button
                type="button"
                onClick={() => {
                  if (canUndo) {
                    undo();
                    setSelectedVertexIdx(null);
                  }
                }}
                disabled={!canUndo}
                className="w-[38px] h-[38px] rounded-[6px] bg-[#1E293B]/[0.84] hover:bg-[#263449] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                title={t("undo")}
              >
                <Undo2 size={19} className="text-[#F8FAFC]" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (canRedo) {
                    redo();
                    setSelectedVertexIdx(null);
                  }
                }}
                disabled={!canRedo}
                className="w-[38px] h-[38px] rounded-[6px] bg-[#1E293B]/[0.84] hover:bg-[#263449] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                title={t("redo")}
              >
                <Redo2 size={19} className="text-[#F8FAFC]" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (hasMissionShape || state.areas.length > 0) {
                    clearArea();
                    setSelectedVertexIdx(null);
                  }
                }}
                disabled={!hasMissionShape && pointCount === 0}
                className="w-[38px] h-[38px] rounded-[6px] bg-[#1E293B]/[0.84] hover:bg-[#263449] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                title={isId ? "Hapus Area / Titik" : "Clear Area / Points"}
              >
                <Trash2 size={19} className="text-[#EF4444]" />
              </button>
            </div>

            {/* Right Column: Search, GPS, Pusatkan (38x38) */}
            <div className="flex flex-col gap-[6px]">
              <button
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                className={`w-[38px] h-[38px] rounded-[6px] flex items-center justify-center cursor-pointer ${
                  searchOpen
                    ? "bg-[#0284C7] text-white"
                    : "bg-[#1E293B]/[0.84] hover:bg-[#263449] text-[#00B4D8]"
                }`}
                title={isId ? "Cari Lokasi / Koordinat" : "Search Location"}
              >
                <Search size={19} />
              </button>
              <button
                type="button"
                onClick={handleLocateDeviceGps}
                className="w-[38px] h-[38px] rounded-[6px] bg-[#1E293B]/[0.84] hover:bg-[#263449] text-[#F8FAFC] flex items-center justify-center cursor-pointer"
                title={isId ? "Titik GPS Sekarang" : "Current GPS Position"}
              >
                <LocateFixed size={19} />
              </button>
              <button
                type="button"
                onClick={handleFitMission}
                className="w-[38px] h-[38px] rounded-[6px] bg-[#1E293B]/[0.84] hover:bg-[#263449] text-[#F8FAFC] flex items-center justify-center cursor-pointer"
                title={isId ? "Pusatkan Area Misi" : "Center Mission"}
              >
                <Focus size={19} />
              </button>
            </div>
          </div>

          {/* 84px Ukur & Skala Controls directly under Drawing columns */}
          {!isOrbit ? (
            <>
              <button
                type="button"
                onClick={() => patch({ measureMode: !state.measureMode })}
                className={`w-[84px] h-[36px] rounded-[6px] flex items-center justify-center gap-1 text-[9.5px] font-extrabold cursor-pointer transition-colors ${
                  state.measureMode
                    ? "bg-[#0284C7] text-white"
                    : "bg-[#1E293B]/[0.84] hover:bg-[#263449] text-[#F8FAFC]"
                }`}
                title={isId ? "Penggaris Ukur Jarak" : "Measure Ruler"}
              >
                <Ruler
                  size={13.5}
                  className={state.measureMode ? "text-white" : "text-[#38BDF8]"}
                />
                <span>
                  {isId
                    ? state.measureMode
                      ? "Ukur: ON"
                      : "Ukur: OFF"
                    : state.measureMode
                      ? "Measure: ON"
                      : "Measure: OFF"}
                </span>
              </button>

              {(isCorridor ? state.centerline.length >= 2 : state.polygon.length >= 3) ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowAreaScaleBar((v) => !v)}
                    className={`w-[84px] h-[36px] rounded-[6px] flex items-center justify-center gap-1 text-[10px] font-extrabold cursor-pointer transition-colors ${
                      showAreaScaleBar
                        ? "bg-[#0284C7] text-white"
                        : "bg-[#1E293B]/[0.84] hover:bg-[#263449] text-[#F8FAFC]"
                    }`}
                    title={isId ? "Skala Ukuran Area" : "Scale Area Size"}
                  >
                    <Maximize2
                      size={13.5}
                      className={showAreaScaleBar ? "text-white" : "text-[#38BDF8]"}
                    />
                    <span>{isId ? "Skala" : "Scale"}</span>
                  </button>

                  {showAreaScaleBar ? (
                    <div className="w-[84px] flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => handleScaleActiveArea(0.9)}
                        className="w-[38px] h-[36px] rounded-[6px] bg-[#1E293B]/[0.84] hover:bg-[#263449] text-[#38BDF8] flex items-center justify-center cursor-pointer"
                        title={isId ? "Perkecil Skala -10%" : "Scale Down -10%"}
                      >
                        <Minus size={17} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScaleActiveArea(1.1)}
                        className="w-[38px] h-[36px] rounded-[6px] bg-[#1E293B]/[0.84] hover:bg-[#263449] text-[#10B981] flex items-center justify-center cursor-pointer"
                        title={isId ? "Perbesar Skala +10%" : "Scale Up +10%"}
                      >
                        <Plus size={17} />
                      </button>
                    </div>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}
        </div>
      ) : (
        <div className="pointer-events-auto absolute top-2.5 right-3 z-[520] flex flex-col items-end gap-[6px]">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            className={`w-[38px] h-[38px] rounded-[6px] flex items-center justify-center cursor-pointer ${
              searchOpen
                ? "bg-[#0284C7] text-white"
                : "bg-[#1E293B]/[0.84] hover:bg-[#263449] text-[#00B4D8]"
            }`}
            title={isId ? "Cari Lokasi / Koordinat" : "Search Location"}
            aria-label="Cari Lokasi"
          >
            <Search size={19} />
          </button>

          <button
            type="button"
            onClick={handleLocateDeviceGps}
            className="w-[38px] h-[38px] rounded-[6px] bg-[#1E293B]/[0.84] hover:bg-[#263449] text-[#F8FAFC] flex items-center justify-center cursor-pointer"
            title={isId ? "Titik GPS Sekarang" : "Current GPS Position"}
            aria-label="GPS Perangkat"
          >
            <LocateFixed size={19} />
          </button>

          <button
            type="button"
            onClick={handleFitMission}
            disabled={!hasMissionShape && state.waypoints.length === 0}
            className="w-[38px] h-[38px] rounded-[6px] bg-[#1E293B]/[0.84] hover:bg-[#263449] disabled:opacity-35 text-[#F8FAFC] flex items-center justify-center cursor-pointer"
            title={isId ? "Pusatkan Waypoint & Misi" : "Center Mission"}
            aria-label="Pusatkan Misi"
          >
            <Focus size={19} />
          </button>

          {/* Lapisan Peta & Cache Offline Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setBasemapMenuOpen((v) => !v)}
              className={`w-[38px] h-[38px] rounded-[6px] flex items-center justify-center cursor-pointer ${
                basemapMenuOpen
                  ? "bg-[#0284C7] text-white"
                  : "bg-[#1E293B]/[0.84] hover:bg-[#263449] text-[#F8FAFC]"
              }`}
              title={isId ? "Lapisan Peta & Cache Offline" : "Map Layers & Offline Cache"}
              aria-label="Lapisan Peta"
            >
              <Layers size={19} />
            </button>

            {basemapMenuOpen ? (
              <div
                className="absolute top-0 right-[44px] w-[250px] rounded-[6px] bg-[#1E293B] p-1 z-[540] shadow-xl space-y-0.5"
                role="group"
                aria-label="Pilihan Lapisan Peta"
              >
                {(
                  [
                    {
                      id: "googleHybrid",
                      label: isId
                        ? "Google Hybrid (Satelit + Label)"
                        : "Google Hybrid (Satellite + Labels)",
                    },
                    {
                      id: "googleSatellite",
                      label: isId ? "Google Satelit Murni" : "Google Pure Satellite",
                    },
                    {
                      id: "sat",
                      label: isId ? "Esri Satelit Dunia" : "Esri World Imagery",
                    },
                    {
                      id: "osm",
                      label: "OpenStreetMap",
                    },
                  ] as const
                ).map((item) => {
                  const selected = state.mapBase === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setMapBase(item.id);
                        setBasemapMenuOpen(false);
                      }}
                      className={`w-full h-[36px] px-2.5 rounded-[5px] flex items-center gap-2 text-left text-[11px] cursor-pointer ${
                        selected
                          ? "bg-[#0C131A]/75 text-[#00B4D8] font-bold"
                          : "text-[#F8FAFC] hover:bg-white/5"
                      }`}
                    >
                      <Layers
                        size={14}
                        className={selected ? "text-[#00B4D8]" : "text-[#94A3B8]"}
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                      {selected ? <Check size={13} className="text-[#00B4D8]" /> : null}
                    </button>
                  );
                })}

                <div className="h-[1px] bg-[#334155] my-1" />

                <button
                  type="button"
                  onClick={() => {
                    setBasemapMenuOpen(false);
                    setOfflineOpen((v) => !v);
                  }}
                  className="w-full h-[36px] px-2.5 rounded-[5px] flex items-center gap-2 text-left text-[11px] text-[#F8FAFC] hover:bg-white/5 cursor-pointer"
                >
                  <HardDrive size={14} className="text-[#38BDF8]" />
                  <span className="flex-1 truncate">
                    {isId ? "Manajemen Cache & Peta Offline" : "Offline Maps & Cache"}
                  </span>
                </button>
              </div>
            ) : null}
          </div>

          {state.followTerrain ? (
            <button
              type="button"
              onClick={() => patch({ showContourLines: !state.showContourLines })}
              className={`w-[38px] h-[38px] rounded-[6px] flex items-center justify-center cursor-pointer ${
                state.showContourLines
                  ? "bg-[#F39C12] text-white"
                  : "bg-[#1E293B]/[0.84] hover:bg-[#263449] text-[#94A3B8]"
              }`}
              title={isId ? "Tampilkan / Sembunyikan Kontur" : "Toggle Contours"}
              aria-label="Kontur Topografi"
            >
              <Waves size={19} />
            </button>
          ) : null}

          {/* Subtle Desktop Ergonomic Group (Zoom +/- & NFZ/Buffers) */}
          <div className="w-[24px] h-[1px] bg-[#334155]/70 my-0.5" />
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn()}
              className="w-[38px] h-[30px] rounded-[6px] bg-[#1E293B]/75 hover:bg-[#263449] text-[#F8FAFC] flex items-center justify-center cursor-pointer"
              title="Perbesar (+)"
              aria-label="Perbesar peta"
            >
              <Plus size={15} />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut()}
              className="w-[38px] h-[30px] rounded-[6px] bg-[#1E293B]/75 hover:bg-[#263449] text-[#F8FAFC] flex items-center justify-center cursor-pointer"
              title="Perkecil (-)"
              aria-label="Perkecil peta"
            >
              <Minus size={15} />
            </button>
            <button
              type="button"
              onClick={() => {
                patch({ drawing: false, selectingTakeoff: false });
                setNfzDraft([]);
                setDrawingNfz(true);
              }}
              className="w-[38px] h-[30px] rounded-[6px] bg-[#1E293B]/75 hover:bg-[#263449] text-[#EF4444] flex items-center justify-center cursor-pointer"
              title="Gambar Zona Terlarang / NFZ"
              aria-label="Gambar NFZ"
            >
              <ShieldAlert size={15} />
            </button>
            <button
              type="button"
              onClick={() => setShowBuffers((v) => !v)}
              className={`w-[38px] h-[30px] rounded-[6px] flex items-center justify-center cursor-pointer ${
                showBuffers
                  ? "bg-[#1E293B]/[0.84] text-[#00B4D8]"
                  : "bg-[#1E293B]/60 text-[#64748B]"
              }`}
              title="Buffer Keamanan 600m / 1km / 2km"
              aria-label="Toggle Buffer Keamanan"
            >
              <ShieldCheck size={15} />
            </button>
          </div>
        </div>
      )}

      {/* BOTTOM-LEFT DOCK: 1:1 TW-Mapper-Mobile Compass + Rotated MODE + Vertex Edit + INPUT + Selesai / Fallback Overlay */}
      {state.drawing ? (
        <div className="pointer-events-none absolute bottom-3 left-3 right-[162px] z-[530] flex flex-col items-start gap-[10px]">
          {/* Vertical Rotated MODE Switcher above Compass (-90deg bottom-to-top) */}
          <div className="pointer-events-auto ml-[5px] relative w-[34px] h-[236px]">
            <div
              className="h-[34px] px-[5px] py-[3px] rounded-[6px] bg-[#16202C]/[0.82] flex items-center gap-[3px] whitespace-nowrap"
              style={{
                position: "absolute",
                bottom: 0,
                left: 34,
                transformOrigin: "bottom left",
                transform: "rotate(-90deg)",
              }}
            >
              <span className="px-[4px] text-[8.5px] font-black tracking-[0.5px] text-[#38BDF8]">
                MODE
              </span>
              {(
                [
                  { k: "poly", l: "Grid" },
                  { k: "corridor", l: isId ? "Koridor" : "Corridor" },
                  { k: "orbit", l: "Orbit 3D" },
                ] as const
              ).map((m) => {
                const active =
                  m.k === "poly"
                    ? state.drawMode === "poly" || state.drawMode === "rect"
                    : state.drawMode === m.k;
                return (
                  <button
                    key={m.k}
                    type="button"
                    onClick={() => setDrawMode(m.k)}
                    className={`h-[26px] px-2 rounded-[5px] text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                      active
                        ? "bg-[#00B4D8] text-[#04121C] font-extrabold"
                        : "bg-[#1E293B] text-[#CBD5E1] hover:text-white"
                    }`}
                  >
                    <span>{m.l}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Row: 44x44 Compass Rose + (Compact Vertex Toolbar + INPUT + Selesai) */}
          <div className="pointer-events-auto flex items-end gap-[8px] max-w-full">
            <button
              type="button"
              onClick={handleFitMission}
              className="w-[44px] h-[44px] rounded-full bg-[#16202C]/80 flex items-center justify-center shrink-0 cursor-pointer"
              title={isId ? "Orientasi Utara Sejati" : "True North Orientation"}
            >
              <CompassRoseSvg />
            </button>

            <div className="flex flex-col items-start gap-[5px] min-w-0 max-w-full">
              {/* Compact Selected Vertex Edit Toolbar */}
              {validSelectedVertex !== null ? (
                <div className="h-[36px] px-[5px] py-[3px] rounded-[6px] bg-[#16202C] flex items-center gap-[5px] overflow-x-auto scrollbar-none max-w-full">
                  <span className="h-[30px] px-2 rounded-[5px] bg-[#0284C7] text-white text-[11px] font-extrabold flex items-center shrink-0">
                    {isId
                      ? `Titik #${validSelectedVertex + 1}`
                      : `Point #${validSelectedVertex + 1}`}
                  </span>
                  <button
                    type="button"
                    onClick={handleMoveVertexToCenter}
                    className="h-[30px] px-2 rounded-[5px] bg-[#1E293B] hover:bg-[#263449] text-[#38BDF8] text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Focus size={13} />
                    <span>{isId ? "Pindah Bidik" : "Move Reticle"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleMoveVertexToGps}
                    className="h-[30px] px-2 rounded-[5px] bg-[#1E293B] hover:bg-[#263449] text-[#10B981] text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <LocateFixed size={13} />
                    <span>{isId ? "Pindah GPS RC" : "Move GPS"}</span>
                  </button>
                  {isOrbit ? (
                    <button
                      type="button"
                      onClick={() => openModal("photoPoi")}
                      className="h-[30px] px-2 rounded-[5px] bg-[#1E293B] hover:bg-[#263449] text-[#38BDF8] text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Camera size={13} />
                      <span>{isId ? "GPS Foto" : "Photo GPS"}</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleDeleteSelectedVertex}
                    className="h-[30px] px-2 rounded-[5px] bg-[#EF4444] text-white text-[10.5px] font-extrabold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Trash2 size={14} />
                    <span>{isId ? "Hapus" : "Delete"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedVertexIdx(null)}
                    className="h-[30px] px-2 rounded-[5px] bg-[#223042] text-[#CBD5E1] flex items-center justify-center shrink-0 cursor-pointer"
                    aria-label="Tutup toolbar titik"
                  >
                    <X size={15} />
                  </button>
                </div>
              ) : null}

              {/* INPUT Bar + Solid Green Selesai Button */}
              <div className="flex items-end gap-[6px] max-w-full overflow-x-auto scrollbar-none">
                <div className="h-[36px] px-[5px] py-[3px] rounded-[6px] bg-[#16202C]/[0.82] flex items-center gap-1 shrink-0">
                  <span className="px-1 text-[8.5px] font-black tracking-[0.5px] text-[#10B981]">
                    INPUT
                  </span>

                  <div className="p-[2px] rounded-[6px] bg-[#1E293B] flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => patch({ drawTool: "reticle" })}
                      className={`h-[26px] px-2 rounded-[4px] text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                        state.drawTool === "reticle"
                          ? "bg-[#00B4D8] text-[#04121C] font-extrabold"
                          : "text-[#CBD5E1] hover:text-white"
                      }`}
                    >
                      <Focus size={12.5} />
                      <span>{isId ? "Bidik" : "Aim"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => patch({ drawTool: "polygon" })}
                      className={`h-[26px] px-2 rounded-[4px] text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                        state.drawTool === "polygon" || state.drawTool === "pan"
                          ? "bg-[#00B4D8] text-[#04121C] font-extrabold"
                          : "text-[#CBD5E1] hover:text-white"
                      }`}
                    >
                      <Hand size={12.5} />
                      <span>{isId ? "Sentuh" : "Touch"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => patch({ drawTool: "gps" })}
                      className={`h-[26px] px-2 rounded-[4px] text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                        state.drawTool === "gps"
                          ? "bg-[#00B4D8] text-[#04121C] font-extrabold"
                          : "text-[#CBD5E1] hover:text-white"
                      }`}
                    >
                      <LocateFixed size={12.5} />
                      <span>GPS RC</span>
                    </button>

                    {isOrbit ? (
                      <button
                        type="button"
                        onClick={() => openModal("photoPoi")}
                        className="h-[26px] px-2 rounded-[4px] text-[10px] font-bold text-[#38BDF8] hover:bg-white/5 flex items-center gap-1 cursor-pointer"
                      >
                        <Camera size={12.5} />
                        <span>{isId ? "GPS Foto" : "Photo GPS"}</span>
                      </button>
                    ) : null}
                  </div>

                  {/* Subtle Desktop Drag Lock button inside INPUT dock */}
                  <button
                    type="button"
                    onClick={() => patch({ editMode: !state.editMode })}
                    className={`h-[26px] px-1.5 rounded-[5px] text-[9.5px] font-bold flex items-center gap-1 cursor-pointer ${
                      state.editMode
                        ? "bg-[#223042] text-[#CBD5E1]"
                        : "bg-[#F59E0B]/20 text-[#F59E0B]"
                    }`}
                    title="Aktifkan/Kunci drag vertex pada peta"
                  >
                    {state.editMode ? <Unlock size={11} /> : <Lock size={11} />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedVertexIdx(null);
                    patch({ drawing: false });
                  }}
                  className="h-[36px] px-[11px] rounded-[6px] bg-[#10B981] hover:bg-[#34D399] text-[#04130E] text-[10.5px] font-extrabold flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                >
                  <Check size={13.5} strokeWidth={2.6} />
                  <span>{isId ? "Selesai" : "Finish"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[510] flex items-end gap-[8px]">
          <button
            type="button"
            onClick={handleFitMission}
            className="pointer-events-auto w-[44px] h-[44px] rounded-full bg-[#16202C]/80 flex items-center justify-center shrink-0 cursor-pointer"
            title={isId ? "Orientasi Utara Sejati" : "True North Orientation"}
          >
            <CompassRoseSvg />
          </button>

          {/* Exact >50 WP Fallback Overlay Card next to Compass OR Subtle Cursor Coordinates */}
          {state.waypoints.length > 50 && !state.wpWarningDismissed ? (
            <div className="pointer-events-auto max-w-[260px] px-2 py-1.5 rounded-[6px] bg-[#0C131A]/[0.78] flex items-center gap-2">
              <AlertTriangle size={14} className="text-[#F59E0B] shrink-0" />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-[10.5px] font-extrabold text-[#F8FAFC] truncate">
                  {state.waypoints.length} WP (&gt; 50 WP)
                </div>
                <div className="text-[9px] text-[#CBD5E1] truncate">
                  {isId ? "Melebihi batas nyaman DJI" : "Exceeds DJI anti-lag limit"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => openModal("wpFallback")}
                className="px-2 py-1 rounded-[5px] bg-[#00B4D8] text-[#04121C] text-[10px] font-extrabold shrink-0 cursor-pointer"
              >
                {isId ? "Pilih Solusi" : "Resolve"}
              </button>
            </div>
          ) : cursorPt ? (
            <div className="pointer-events-none hidden xl:flex items-center gap-2 px-2 py-1 rounded-[6px] bg-[#0C131A]/[0.56] font-mono-num text-[10px] text-[#CBD5E1]">
              <span>
                {cursorPt.lat.toFixed(6)}, {cursorPt.lng.toFixed(6)}
              </span>
              {cursorUtm ? (
                <span className="text-[#00B4D8] border-l border-[#334155] pl-2">
                  {cursorUtm.formatted}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      {/* BOTTOM-RIGHT FLOATING ACTION DOCK (1:1 TW-Mapper-Mobile) */}
      {renderBottomRightDock()}
    </div>
  );

  function setMeasureIfNeeded() {
    if (state.measureMode) clearMeasure();
  }
}

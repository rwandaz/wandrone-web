import {
  Camera,
  Lock,
  MapPin,
  Mountain,
  Plane,
  RotateCw,
  Route,
  Shield,
  X,
} from "lucide-react";
import { useEffect } from "react";
import { useApp, type SidebarTab } from "../store/AppContext";
import { CameraTab } from "./sidebar/CameraTab";
import { CorridorTab } from "./sidebar/CorridorTab";
import { FlightTab } from "./sidebar/FlightTab";
import { OrbitTab } from "./sidebar/OrbitTab";
import { SafetyTab } from "./sidebar/SafetyTab";
import { TerrainTab } from "./sidebar/TerrainTab";
import { WaypointsTab } from "./sidebar/WaypointsTab";

export function Sidebar() {
  const { state, setSidebarOpen, setActiveTab } = useApp();
  const isId = state.lang === "id";
  const isCorridor = state.drawMode === "corridor";
  const isOrbit = state.drawMode === "orbit";

  const tabs: Array<{
    id: SidebarTab;
    label: string;
    icon: JSX.Element;
    locked?: boolean;
  }> = [
    { id: "camera", label: isId ? "Kamera" : "Camera", icon: <Camera size={15} /> },
    {
      id: "flight",
      label: isId ? "Terbang" : "Flight",
      icon: <Plane size={15} />,
      locked: isOrbit || isCorridor,
    },
    ...(isCorridor
      ? [
          {
            id: "corridor" as const,
            label: isId ? "Koridor" : "Corridor",
            icon: <Route size={15} />,
          },
        ]
      : []),
    ...(isOrbit
      ? [
          {
            id: "orbit" as const,
            label: isId ? "Orbit 3D" : "3D Orbit",
            icon: <RotateCw size={15} />,
          },
        ]
      : []),
    { id: "safety", label: isId ? "Keamanan" : "Safety", icon: <Shield size={15} /> },
    {
      id: "terrain",
      label: isId ? "Kontur" : "Terrain",
      icon: <Mountain size={15} />,
      locked: isOrbit,
    },
    { id: "waypoints", label: isId ? "Titik" : "Points", icon: <MapPin size={15} /> },
  ];

  useEffect(() => {
    if (!tabs.some((tabItem) => tabItem.id === state.activeTab)) {
      setActiveTab("camera");
    }
  }, [state.drawMode]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <aside
      className="tw-sidebar-dock"
      data-open={state.sidebarOpen ? "true" : "false"}
      aria-label={isId ? "Panel Parameter Misi" : "Mission Parameters Panel"}
    >
      {/* 1:1 TW-Mapper-Mobile Symmetrical Tab Strip (No Redundant Top Header) */}
      <nav
        role="tablist"
        aria-label="Navigasi parameter misi"
        className="flex items-center gap-[3px] px-1 py-1.5 bg-[#1E293B] shrink-0 overflow-x-auto scrollbar-none"
      >
        {tabs.map((item) => {
          const active = state.activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(item.id)}
              className={`tw-tab-btn relative flex-1 min-w-[44px] flex flex-col items-center justify-center gap-[2px] py-[6px] px-1 rounded-[5px] cursor-pointer transition-colors whitespace-nowrap ${
                active
                  ? "bg-[#0284C7] text-white"
                  : item.locked
                    ? "bg-[#1E293B] text-[#64748B]"
                    : "bg-[#1E293B] text-[#CBD5E1] hover:bg-[#263449]"
              }`}
            >
              <span className={active ? "text-white" : item.locked ? "text-[#64748B]" : "text-[#94A3B8]"}>
                {item.icon}
              </span>
              <span className={`text-[9.5px] leading-none truncate ${active ? "font-extrabold" : "font-semibold"}`}>
                {item.label}
              </span>
              {item.locked ? (
                <Lock size={9} className="absolute top-[2px] right-[2px] text-[#FBBF24]" />
              ) : null}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="p-1 ml-0.5 rounded-[4px] text-[#94A3B8] hover:text-white hover:bg-[#263449] shrink-0 cursor-pointer"
          title={isId ? "Tutup Panel Parameter" : "Close Parameter Panel"}
          aria-label={isId ? "Tutup Panel Parameter" : "Close Parameter Panel"}
        >
          <X size={16} />
        </button>
      </nav>

      {/* Active Tab Panel Content */}
      <div role="tabpanel" className="flex-1 overflow-y-auto scroller p-3 bg-[var(--panel-solid)]">
        {state.activeTab === "camera" ? <CameraTab /> : null}
        {state.activeTab === "flight" ? <FlightTab /> : null}
        {state.activeTab === "corridor" ? <CorridorTab /> : null}
        {state.activeTab === "orbit" ? <OrbitTab /> : null}
        {state.activeTab === "safety" ? <SafetyTab /> : null}
        {state.activeTab === "terrain" ? <TerrainTab /> : null}
        {state.activeTab === "waypoints" ? <WaypointsTab /> : null}
      </div>
    </aside>
  );
}

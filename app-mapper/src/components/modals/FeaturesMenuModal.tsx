import {
  ArrowLeft,
  BarChart3,
  Cable,
  Camera,
  Compass,
  FileWarning,
  Globe,
  Layers,
  LayoutGrid,
  Moon,
  Navigation,
  Radio,
  Redo2,
  Rocket,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Undo2,
  UserCheck,
  UserCircle2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

type FeatureSubView = "root" | "tools" | "settings";

export function FeaturesMenuModal() {
  const {
    state,
    openModal,
    closeModal,
    patch,
    setActiveTab,
    toggleLanguage,
    toggleTheme,
    undo,
    redo,
    canUndo,
    canRedo,
    refreshCompanionStatus,
  } = useApp();

  const open = state.modal === "features";
  const isId = state.lang === "id";
  const [subView, setSubView] = useState<FeatureSubView>("root");

  useEffect(() => {
    if (open) {
      setSubView("root");
    }
  }, [open]);

  const rootTiles = [
    {
      id: "tools",
      title: isId ? "Alat" : "Tools",
      icon: <SlidersHorizontal size={16} className="text-[#04130E]" />,
      color: "#00B4D8",
      onClick: () => setSubView("tools"),
    },
    {
      id: "sync",
      title: isId ? "Bagi Misi & Armada" : "Fleet Sync",
      icon: <Radio size={16} className="text-[#04130E]" />,
      color: "#D946EF",
      onClick: () => openModal("fleetSync"),
    },
    {
      id: "report",
      title: isId ? "Laporan" : "Report",
      icon: <BarChart3 size={16} className="text-[#04130E]" />,
      color: "#00E676",
      onClick: () => openModal("missionReport"),
    },
    {
      id: "sdcard_audit",
      title: isId ? "Audit Foto" : "Photo Audit",
      icon: <FileWarning size={16} className="text-[#04130E]" />,
      color: "#FF4081",
      onClick: () => openModal("sdCardAudit"),
    },
    {
      id: "settings",
      title: isId ? "Pengaturan" : "Settings",
      icon: <Settings size={16} className="text-[#04130E]" />,
      color: "#94A3B8",
      onClick: () => setSubView("settings"),
    },
    {
      id: "about",
      title: isId ? "Tentang & Lisensi" : "About & License",
      icon: <ShieldCheck size={16} className="text-[#04130E]" />,
      color: "#FFD600",
      onClick: () => openModal("about"),
    },
    {
      id: "multi_area",
      title: isId ? "Multi-Blok Area" : "Multi-Block",
      icon: <Layers size={16} className="text-[#04130E]" />,
      color: "#38BDF8",
      onClick: () => {
        patch({ multiAreaPanelOpen: true });
        closeModal();
      },
    },
    {
      id: "bridge_account",
      title: isId ? "Bridge & Akun" : "Bridge & Account",
      icon: <Rocket size={16} className="text-[#04130E]" />,
      color: "#6366F1",
      onClick: () => {
        void refreshCompanionStatus(true).then(() => openModal("companionSetup"));
      },
    },
  ];

  // Vertical-first 2-column distribution matching CustomTitleBar._showFeaturesCenterTileMenu
  const leftCount = Math.ceil(rootTiles.length / 2);
  const leftTiles = rootTiles.slice(0, leftCount);
  const rightTiles = rootTiles.slice(leftCount);

  return (
    <Modal
      open={open}
      onClose={closeModal}
      size="sm"
      hideHeader
      title={isId ? "Menu Fitur & Perkakas" : "Features & Utilities"}
    >
      <div className="bg-[#111923] text-[#F8FAFC] p-[10px] rounded-[10px] space-y-2.5">
        {/* Compact Mobile Header Row (#6D28D9 badge + Title + Desktop Quick Theme/Lang + Close 28x28) */}
        <div className="flex items-center gap-2">
          {subView !== "root" ? (
            <button
              type="button"
              onClick={() => setSubView("root")}
              className="w-[26px] h-[26px] rounded-[6px] bg-[#1E293B] hover:bg-[#263449] flex items-center justify-center shrink-0 cursor-pointer"
              aria-label={isId ? "Kembali" : "Back"}
            >
              <ArrowLeft size={14} className="text-[#38BDF8]" />
            </button>
          ) : (
            <div className="w-[26px] h-[26px] rounded-[6px] bg-[#6D28D9] flex items-center justify-center shrink-0">
              <LayoutGrid size={14} className="text-white" />
            </div>
          )}

          <div className="flex-1 min-w-0">
            <div className="text-[12px] font-extrabold text-[#F8FAFC] leading-[1.1] truncate">
              {subView === "tools"
                ? isId
                  ? "Alat Lapangan & Kamera"
                  : "Field Tools & Camera"
                : subView === "settings"
                  ? isId
                    ? "Pengaturan Sistem & UI"
                    : "System & UI Settings"
                  : isId
                    ? "Menu Fitur & Perkakas"
                    : "Features & Utilities"}
            </div>
            <div className="text-[9.5px] font-medium text-[#94A3B8] leading-[1.2] truncate">
              {subView === "root"
                ? isId
                  ? "Semua utilitas lapangan, sinkronisasi & laporan"
                  : "All field utilities, fleet sync & reports"
                : isId
                  ? "TW Mapper Web Desktop Utilities"
                  : "TW Mapper Web Desktop Utilities"}
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="w-[28px] h-[28px] rounded-[6px] bg-[#0F172A] hover:bg-[#1E293B] flex items-center justify-center shrink-0 cursor-pointer"
            title={state.theme === "dark" ? "Tema Terang" : "Tema Gelap"}
            aria-label="Ganti tema gelap/terang"
          >
            {state.theme === "dark" ? (
              <Sun size={13} className="text-[#F8FAFC]" />
            ) : (
              <Moon size={13} className="text-[#F8FAFC]" />
            )}
          </button>

          <button
            type="button"
            onClick={toggleLanguage}
            className="h-[28px] px-2 rounded-[6px] bg-[#0F172A] hover:bg-[#1E293B] text-[10px] font-mono-num font-bold text-[#38BDF8] flex items-center gap-1 shrink-0 cursor-pointer"
            title="Bahasa / Language"
            aria-label="Ganti bahasa"
          >
            <Globe size={11} />
            <span className="uppercase">{state.lang}</span>
          </button>

          <button
            type="button"
            onClick={closeModal}
            className="w-[28px] h-[28px] rounded-[6px] bg-[#0F172A] hover:bg-[#1E293B] flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Tutup dialog"
          >
            <X size={15} className="text-[#94A3B8]" />
          </button>
        </div>

        {subView === "root" ? (
          /* Vertical-first 2-Column Flat Tile Grid */
          <div className="grid grid-cols-2 gap-[8px]">
            <div className="flex flex-col gap-[8px]">
              {leftTiles.map((tile) => (
                <button
                  key={tile.id}
                  type="button"
                  onClick={tile.onClick}
                  className="h-[42px] px-[10px] py-[5px] rounded-[7px] bg-[#1E293B] hover:bg-[#263449] flex items-center gap-[9px] text-left transition-colors cursor-pointer"
                >
                  <span
                    className="w-[26px] h-[26px] rounded-[6px] flex items-center justify-center shrink-0"
                    style={{ backgroundColor: tile.color }}
                  >
                    {tile.icon}
                  </span>
                  <span className="text-[11.5px] font-extrabold text-[#F8FAFC] truncate">
                    {tile.title}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-[8px]">
              {rightTiles.map((tile) => (
                <button
                  key={tile.id}
                  type="button"
                  onClick={tile.onClick}
                  className="h-[42px] px-[10px] py-[5px] rounded-[7px] bg-[#1E293B] hover:bg-[#263449] flex items-center gap-[9px] text-left transition-colors cursor-pointer"
                >
                  <span
                    className="w-[26px] h-[26px] rounded-[6px] flex items-center justify-center shrink-0"
                    style={{ backgroundColor: tile.color }}
                  >
                    {tile.icon}
                  </span>
                  <span className="text-[11.5px] font-extrabold text-[#F8FAFC] truncate">
                    {tile.title}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {subView === "tools" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => openModal("photoPoi")}
              className="p-2.5 rounded-[7px] bg-[#1E293B] hover:bg-[#263449] flex items-center gap-2.5 text-left cursor-pointer"
            >
              <span className="w-[28px] h-[28px] rounded-[6px] bg-[#F59E0B] flex items-center justify-center shrink-0">
                <Compass size={15} className="text-[#04130E]" />
              </span>
              <div className="min-w-0">
                <div className="text-[11.5px] font-bold text-[#F8FAFC] truncate">
                  GPS Foto POI -&gt; Orbit 3D
                </div>
                <div className="text-[9.5px] text-[#94A3B8] truncate">
                  Ekstrak EXIF/XMP foto Nadir DJI
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("camera");
                closeModal();
              }}
              className="p-2.5 rounded-[7px] bg-[#1E293B] hover:bg-[#263449] flex items-center gap-2.5 text-left cursor-pointer"
            >
              <span className="w-[28px] h-[28px] rounded-[6px] bg-[#00B4D8] flex items-center justify-center shrink-0">
                <Camera size={15} className="text-[#04130E]" />
              </span>
              <div className="min-w-0">
                <div className="text-[11.5px] font-bold text-[#F8FAFC] truncate">
                  Profil Kamera Custom
                </div>
                <div className="text-[9.5px] text-[#94A3B8] truncate">
                  Buka sensor, focal &amp; GSD kustom
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => openModal("takeoffRadius")}
              className="p-2.5 rounded-[7px] bg-[#1E293B] hover:bg-[#263449] flex items-center gap-2.5 text-left cursor-pointer"
            >
              <span className="w-[28px] h-[28px] rounded-[6px] bg-[#10B981] flex items-center justify-center shrink-0">
                <Navigation size={15} className="text-[#04130E]" />
              </span>
              <div className="min-w-0">
                <div className="text-[11.5px] font-bold text-[#F8FAFC] truncate">
                  Radius Zona Takeoff (H)
                </div>
                <div className="text-[9.5px] text-[#94A3B8] truncate">
                  Lingkaran aman {state.takeoffRadiusM}m
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                patch({ streamerPanelOpen: !state.streamerPanelOpen });
                closeModal();
              }}
              className="p-2.5 rounded-[7px] bg-[#1E293B] hover:bg-[#263449] flex items-center gap-2.5 text-left cursor-pointer"
            >
              <span className="w-[28px] h-[28px] rounded-[6px] bg-[#D946EF] flex items-center justify-center shrink-0">
                <Radio size={15} className="text-[#04130E]" />
              </span>
              <div className="min-w-0">
                <div className="text-[11.5px] font-bold text-[#F8FAFC] truncate">
                  Panel Telemetri Langsung
                </div>
                <div className="text-[9.5px] text-[#94A3B8] truncate">
                  {state.streamerPanelOpen ? "Sembunyikan HUD Live" : "Tampilkan HUD Live"}
                </div>
              </div>
            </button>
          </div>
        ) : null}

        {subView === "settings" ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                className="p-2.5 rounded-[7px] bg-[#1E293B] hover:bg-[#263449] flex items-center gap-2.5 text-left cursor-pointer"
              >
                <span className="w-[26px] h-[26px] rounded-[6px] bg-[#38BDF8] flex items-center justify-center shrink-0">
                  {state.theme === "dark" ? (
                    <Sun size={14} className="text-[#04130E]" />
                  ) : (
                    <Moon size={14} className="text-[#04130E]" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#F8FAFC]">Tema Tampilan</div>
                  <div className="text-[9.5px] text-[#94A3B8]">
                    {state.theme === "dark" ? "Gelap (Flat Dark)" : "Terang (Light)"}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={toggleLanguage}
                className="p-2.5 rounded-[7px] bg-[#1E293B] hover:bg-[#263449] flex items-center gap-2.5 text-left cursor-pointer"
              >
                <span className="w-[26px] h-[26px] rounded-[6px] bg-[#10B981] flex items-center justify-center shrink-0">
                  <Globe size={14} className="text-[#04130E]" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#F8FAFC]">Bahasa Aplikasi</div>
                  <div className="text-[9.5px] text-[#94A3B8]">
                    {state.lang === "id" ? "Indonesia (ID)" : "English (EN)"}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => openModal("account")}
                className="p-2.5 rounded-[7px] bg-[#1E293B] hover:bg-[#263449] flex items-center gap-2.5 text-left cursor-pointer"
              >
                <span className="w-[26px] h-[26px] rounded-[6px] bg-[#FFD600] flex items-center justify-center shrink-0">
                  {state.pilotSession ? (
                    <UserCheck size={14} className="text-[#04130E]" />
                  ) : (
                    <UserCircle2 size={14} className="text-[#04130E]" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#F8FAFC]">Akun &amp; Lisensi</div>
                  <div className="text-[9.5px] text-[#94A3B8] truncate">
                    {state.pilotSession ? state.pilotSession.username : "Masuk / Aktivasi"}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  void refreshCompanionStatus(true).then(() => openModal("companionSetup"));
                }}
                className="p-2.5 rounded-[7px] bg-[#1E293B] hover:bg-[#263449] flex items-center gap-2.5 text-left cursor-pointer"
              >
                <span className="w-[26px] h-[26px] rounded-[6px] bg-[#6366F1] flex items-center justify-center shrink-0">
                  <Cable size={14} className="text-[#04130E]" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#F8FAFC]">Companion Bridge</div>
                  <div className="text-[9.5px] text-[#94A3B8] truncate">
                    {state.companion.state === "connected" ? "Terhubung" : "Periksa Koneksi"}
                  </div>
                </div>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => undo()}
                  disabled={!canUndo}
                  className="px-2.5 py-1.5 rounded-[6px] bg-[#1E293B] disabled:opacity-40 text-[10.5px] font-bold text-[#F8FAFC] flex items-center gap-1 cursor-pointer"
                >
                  <Undo2 size={12} /> Undo
                </button>
                <button
                  type="button"
                  onClick={() => redo()}
                  disabled={!canRedo}
                  className="px-2.5 py-1.5 rounded-[6px] bg-[#1E293B] disabled:opacity-40 text-[10.5px] font-bold text-[#F8FAFC] flex items-center gap-1 cursor-pointer"
                >
                  <Redo2 size={12} /> Redo
                </button>
              </div>

              <button
                type="button"
                onClick={() => openModal("offlineMap")}
                className="px-2.5 py-1.5 rounded-[6px] bg-[#1E293B] hover:bg-[#263449] text-[10.5px] font-bold text-[#38BDF8] cursor-pointer"
              >
                Cache Peta Offline
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

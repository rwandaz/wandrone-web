import {
  Check,
  FolderOpen,
  LayoutGrid,
  Pencil,
  PlusCircle,
  Save,
  X,
  Zap,
} from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import logoImg from "../assets/logo.png";
import { DRONES } from "../engine/drones";
import { useApp } from "../store/AppContext";

export function TitleBar() {
  const { state, openModal, patch } = useApp();
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(state.missionName);

  const isId = state.lang === "id";
  const droneShort =
    DRONES.find((d) => d.value === state.params.drone)?.label.replace(/^DJI\s+/i, "") ??
    state.params.drone.toUpperCase();

  const startEditName = () => {
    setNameDraft(state.missionName);
    setEditingName(true);
  };

  const commitName = () => {
    const cleaned = nameDraft.trim();
    if (cleaned && cleaned !== state.missionName) {
      patch({ missionName: cleaned, projectDirty: true });
    }
    setEditingName(false);
  };

  const handleNameKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      commitName();
    } else if (e.key === "Escape") {
      setEditingName(false);
    }
  };

  const bridgeActive = state.companion.state === "connected" || state.streamerConnected;

  return (
    <header className="h-[44px] px-2 flex items-center justify-between gap-2 bg-[#111923] text-[#F8FAFC] shrink-0 z-[700] select-none">
      {/* Left: Logo (30x30) + Version Pill + Expanded Mission & Drone Name Chip (1:1 TW-Mapper-Mobile) */}
      <div className="flex items-center gap-[5px] flex-1 min-w-0">
        <button
          type="button"
          onClick={() => openModal("about")}
          title={isId ? "Tentang TW Mapper & Lisensi" : "About TW Mapper & License"}
          className="w-[30px] h-[30px] rounded-[6px] bg-[#1E293B] hover:bg-[#263449] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <img
            src={logoImg}
            alt="TW Mapper Logo"
            width={20}
            height={20}
            className="w-[20px] h-[20px] rounded-[4px] object-contain"
          />
        </button>

        <button
          type="button"
          onClick={() => openModal("about")}
          title={isId ? "TW Mapper Web v3.0" : "TW Mapper Web v3.0"}
          className="h-[30px] px-[7px] rounded-[6px] bg-[#1E293B] hover:bg-[#263449] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-extrabold text-[#38BDF8] leading-none">v3.0</span>
        </button>

        {editingName ? (
          <div className="flex items-center gap-1 flex-1 min-w-0 max-w-[360px]">
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={handleNameKey}
              onBlur={commitName}
              autoFocus
              aria-label={isId ? "Edit nama misi" : "Edit mission name"}
              className="flex-1 min-w-0 h-[30px] px-2 rounded-[6px] bg-[#0C131A] border border-[#00B4D8] text-[11px] font-bold text-[#F8FAFC] outline-none"
            />
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                commitName();
              }}
              className="w-[30px] h-[30px] rounded-[6px] bg-[#10B981] text-[#04130E] flex items-center justify-center shrink-0 cursor-pointer"
              aria-label={isId ? "Simpan nama misi" : "Save mission name"}
            >
              <Check size={14} strokeWidth={2.5} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                setEditingName(false);
              }}
              className="w-[30px] h-[30px] rounded-[6px] bg-[#1E293B] text-[#94A3B8] flex items-center justify-center shrink-0 cursor-pointer"
              aria-label={isId ? "Batal edit nama" : "Cancel rename"}
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={startEditName}
            title={isId ? "Ketuk untuk mengganti nama misi" : "Tap to rename mission"}
            className="flex-1 min-w-0 max-w-[420px] h-[30px] px-2 rounded-[6px] bg-[#1E293B] hover:bg-[#263449] flex items-center gap-[5px] text-left transition-colors cursor-pointer"
          >
            <span className="truncate text-[11px] font-bold text-[#F8FAFC]">
              {state.missionName} - ({droneShort})
            </span>
            {state.projectDirty ? (
              <span
                className="w-[6px] h-[6px] rounded-full bg-[#F97316] shrink-0"
                title={isId ? "Perubahan belum disimpan" : "Unsaved changes"}
              />
            ) : null}
            <Pencil size={11.5} className="text-[#94A3B8] shrink-0" />
          </button>
        )}
      </div>

      {/* Right: 5 Flat Action Buttons Matching TW-Mapper-Mobile CustomTitleBar 1:1 */}
      <div className="flex items-center gap-[4px] shrink-0">
        <button
          type="button"
          onClick={() => openModal("createMission")}
          title={isId ? "Buat Misi Baru" : "Create New Mission"}
          className="h-[30px] px-[9px] rounded-[6px] bg-[#1E293B] hover:bg-[#263449] text-[#F8FAFC] flex items-center gap-[4px] text-[10.5px] font-bold transition-colors cursor-pointer"
        >
          <PlusCircle size={13} className="text-[#38BDF8] shrink-0" />
          <span className="hidden sm:inline">{isId ? "Baru" : "New"}</span>
        </button>

        <button
          type="button"
          onClick={() => openModal("openProject")}
          title={isId ? "Buka Project / KML / KMZ" : "Open Project / KML / KMZ"}
          className="h-[30px] px-[9px] rounded-[6px] bg-[#1E293B] hover:bg-[#263449] text-[#F8FAFC] flex items-center gap-[4px] text-[10.5px] font-bold transition-colors cursor-pointer"
        >
          <FolderOpen size={13} className="text-[#94A3B8] shrink-0" />
          <span className="hidden sm:inline">{isId ? "Buka" : "Open"}</span>
        </button>

        <button
          type="button"
          onClick={() => openModal("save")}
          title={isId ? "Simpan Project / Ekspor KMZ" : "Save Project / Export KMZ"}
          className="h-[30px] px-[9px] rounded-[6px] bg-[#1E293B] hover:bg-[#263449] text-[#F8FAFC] flex items-center gap-[4px] text-[10.5px] font-bold transition-colors cursor-pointer"
        >
          <Save size={13} className="text-[#10B981] shrink-0" />
          <span className="hidden sm:inline">{isId ? "Simpan" : "Save"}</span>
          {state.projectDirty ? (
            <span className="w-[5px] h-[5px] rounded-full bg-[#F97316] shrink-0" />
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => openModal("features")}
          title={isId ? "Menu Fitur & Perkakas" : "Features & Utilities"}
          className="relative h-[30px] px-[9px] rounded-[6px] bg-[#6D28D9] hover:bg-[#7C3AED] text-white flex items-center gap-[4px] text-[10.5px] font-bold transition-colors cursor-pointer"
        >
          <LayoutGrid size={13} className="text-white shrink-0" />
          <span>{isId ? "Fitur" : "Features"}</span>
          {bridgeActive ? (
            <span
              className="w-[6px] h-[6px] rounded-full bg-[#10B981] shrink-0"
              title="Companion / Telemetry Terhubung"
            />
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => openModal("inject")}
          title={
            isId
              ? "Injeksi KMZ ke DJI RC / Ponsel via Bridge atau Unduh KMZ"
              : "Inject KMZ to DJI RC / Phone or Download KMZ"
          }
          className="h-[30px] px-[10px] rounded-[6px] bg-[#10B981] hover:bg-[#34D399] text-[#04130E] flex items-center gap-[4px] text-[10.5px] font-extrabold transition-colors cursor-pointer"
        >
          <Zap size={13} className="text-[#04130E] fill-[#04130E] shrink-0" />
          <span>{isId ? "Injeksi KMZ" : "Inject KMZ"}</span>
        </button>
      </div>
    </header>
  );
}

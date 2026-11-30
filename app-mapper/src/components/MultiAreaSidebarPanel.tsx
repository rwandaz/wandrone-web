import {
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Maximize2,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { calculatePolygonAreaHa } from "../engine/geo";
import { useApp } from "../store/AppContext";

export function MultiAreaSidebarPanel() {
  const {
    state,
    patch,
    selectArea,
    renameArea,
    deleteArea,
  } = useApp();
  const isId = state.lang === "id";
  const [search, setSearch] = useState("");
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [nameDraft, setNameDraft] = useState("");

  const areas = state.areas;
  const activeIdx = state.activeAreaIndex;
  const totalHa = areas.reduce(
    (sum, a, idx) =>
      sum + calculatePolygonAreaHa(idx === activeIdx ? state.polygon : a.polygon),
    0,
  );

  const activeArea = areas[activeIdx];
  const activeColor = activeArea?.color ?? "#00B4D8";
  const activeName =
    activeArea?.name ??
    (areas.length > 0
      ? `${isId ? "Blok" : "Block"} ${activeIdx + 1}`
      : state.polygon.length > 0
        ? isId
          ? "Blok 1"
          : "Block 1"
        : isId
          ? "Belum ada blok"
          : "No block");
  const activeHa =
    activeArea !== undefined
      ? calculatePolygonAreaHa(state.polygon.length >= 3 ? state.polygon : activeArea.polygon)
      : state.polygon.length >= 3
        ? calculatePolygonAreaHa(state.polygon)
        : 0;

  const filtered = areas
    .map((area, index) => ({ area, index }))
    .filter(({ area, index }) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        area.name.toLowerCase().includes(q) ||
        `blok ${index + 1}`.includes(q) ||
        `block ${index + 1}`.includes(q)
      );
    });

  const commitRename = () => {
    if (editingIdx !== null && nameDraft.trim()) {
      renameArea(editingIdx, nameDraft.trim());
    }
    setEditingIdx(null);
  };

  return (
    <aside
      className="tw-multiarea-dock"
      data-open={state.multiAreaPanelOpen ? "true" : "false"}
      aria-label="Panel Multi-Blok Area"
    >
      {/* 1A. Compact Header 36px (1:1 TW-Mapper-Mobile multi_area_sidebar_panel.dart) */}
      <div className="h-[36px] px-2 bg-[#1E293B] flex items-center gap-[6px] shrink-0">
        <Layers size={15} className="text-[#00B4D8] shrink-0" />
        <span className="flex-1 text-[10px] font-mono-num font-bold text-[#00B4D8] truncate">
          {areas.length > 0
            ? isId
              ? `${areas.length} Blok • ${totalHa.toFixed(1)} Ha`
              : `${areas.length} Blocks • ${totalHa.toFixed(1)} Ha`
            : isId
              ? "1 Blok Aktif di Kanvas"
              : "1 Active Block on Canvas"}
        </span>
        <button
          type="button"
          onClick={() => patch({ multiAreaPanelOpen: false })}
          className="w-[32px] h-[32px] rounded-[6px] hover:bg-white/5 flex items-center justify-center text-[#94A3B8] hover:text-white cursor-pointer shrink-0"
          aria-label="Tutup panel blok"
        >
          <X size={16} />
        </button>
      </div>

      {/* 1B. Active Block Strip */}
      <div
        className="px-2 py-[5px] flex items-center gap-[6px] shrink-0"
        style={{ backgroundColor: `${activeColor}1F` }}
      >
        <span
          className="w-[8px] h-[8px] rounded-full shrink-0"
          style={{ backgroundColor: activeColor }}
        />
        <div className="flex-1 min-w-0 text-[10px] truncate">
          <span className="text-[#94A3B8] font-medium">
            {isId ? "Aktif di Peta: " : "Active on Map: "}
          </span>
          <span className="font-bold" style={{ color: activeColor }}>
            {activeName}
          </span>
        </div>
        {activeHa > 0 ? (
          <span
            className="text-[9px] font-mono-num font-bold shrink-0"
            style={{ color: activeColor }}
          >
            {activeHa.toFixed(1)} Ha
          </span>
        ) : null}
      </div>

      {/* 2. Fast Prev/Next Switcher (< 1 / N >) */}
      {areas.length > 1 ? (
        <div className="px-[6px] pt-[6px] pb-[3px] shrink-0">
          <div className="h-[36px] px-[2px] rounded-[6px] bg-[#0C131A]/60 flex items-center">
            <button
              type="button"
              disabled={activeIdx <= 0}
              onClick={() => selectArea(activeIdx - 1)}
              className="w-[40px] h-[36px] rounded-[5px] flex items-center justify-center text-[#00B4D8] disabled:opacity-35 hover:bg-white/5 cursor-pointer"
              aria-label="Blok sebelumnya"
            >
              <ChevronLeft size={18} />
            </button>
            <span className="flex-1 text-center text-[11px] font-bold font-mono-num text-[#F8FAFC]">
              {activeIdx + 1} / {areas.length}
            </span>
            <button
              type="button"
              disabled={activeIdx >= areas.length - 1}
              onClick={() => selectArea(activeIdx + 1)}
              className="w-[40px] h-[36px] rounded-[5px] flex items-center justify-center text-[#00B4D8] disabled:opacity-35 hover:bg-white/5 cursor-pointer"
              aria-label="Blok berikutnya"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      ) : null}

      {/* 3. Quick Search (>= 4 blocks, matching Mobile areas.length > 3) */}
      {areas.length > 3 ? (
        <div className="px-[6px] pt-[2px] pb-[4px] shrink-0">
          <div className="relative h-[34px]">
            <Search
              size={14}
              className="absolute left-2 top-1/2 -translate-y-1/2 text-[#94A3B8]"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isId ? "Cari blok..." : "Search block..."}
              className="w-full h-full pl-7 pr-7 rounded-[6px] bg-[#0C131A]/50 border border-[#334155]/60 text-[11px] text-[#F8FAFC] outline-none"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-1 top-1/2 -translate-y-1/2 p-1 text-[#94A3B8]"
                aria-label="Bersihkan pencarian"
              >
                <X size={13} />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* 4. Flat Borderless Block Card List */}
      <div className="flex-1 overflow-y-auto scroller p-[5px] space-y-[4px]">
        {filtered.length === 0 ? (
          <div className="p-3 text-center text-[10.5px] text-[#94A3B8] space-y-2">
            <Maximize2 size={22} className="mx-auto text-[#00B4D8]" />
            <div>
              {state.polygon.length >= 3
                ? isId
                  ? `Blok 1 aktif (${calculatePolygonAreaHa(state.polygon).toFixed(1)} Ha).`
                  : `Block 1 active (${calculatePolygonAreaHa(state.polygon).toFixed(1)} Ha).`
                : isId
                  ? "Belum ada blok. Gunakan Tambah Blok Misi saat menggambar."
                  : "No blocks yet."}
            </div>
          </div>
        ) : (
          filtered.map(({ area, index }) => {
            const isSelected = index === activeIdx;
            const polyPts = isSelected ? state.polygon : area.polygon;
            const hasTakeoff = Boolean(isSelected ? state.takeoff : area.takeoffPoint);
            const ha = polyPts.length >= 3 ? calculatePolygonAreaHa(polyPts) : 0;

            return (
              <div
                key={area.id}
                onClick={() => {
                  if (editingIdx === null) selectArea(index);
                }}
                className={`min-h-[40px] px-[6px] py-[4px] rounded-[6px] flex items-center gap-[6px] cursor-pointer transition-colors ${
                  isSelected ? "bg-[#1E293B]" : "bg-[#16202C] hover:bg-[#1E293B]/75"
                }`}
              >
                {/* 8x8 Block Color Dot */}
                <span
                  className="w-[8px] h-[8px] rounded-full shrink-0"
                  style={{ backgroundColor: area.color }}
                />

                {/* Block Name, Area Ha & H ✓ Badge */}
                <div className="flex-1 min-w-0">
                  {editingIdx === index ? (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={nameDraft}
                        onChange={(e) => setNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename();
                          if (e.key === "Escape") setEditingIdx(null);
                        }}
                        autoFocus
                        className="w-full h-[22px] px-1.5 rounded bg-[#0C131A] text-[10.5px] text-white outline-none border border-[#00B4D8]"
                      />
                      <button
                        type="button"
                        onClick={commitRename}
                        className="p-0.5 text-[#10B981]"
                        aria-label="Simpan nama blok"
                      >
                        <Check size={12} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div
                        className="text-[10.5px] truncate leading-tight"
                        style={{
                          fontWeight: isSelected ? 700 : 500,
                          color: isSelected ? area.color : "#F8FAFC",
                        }}
                      >
                        {area.name}
                      </div>
                      <div className="flex items-center gap-[6px] mt-0.5">
                        <span
                          className="text-[8.5px] font-mono-num font-bold"
                          style={{ color: area.color }}
                        >
                          {ha.toFixed(1)} Ha
                        </span>
                        <span
                          className={`px-1 py-[1px] rounded-[3px] text-[7.5px] font-extrabold leading-none ${
                            hasTakeoff
                              ? "bg-[#10B981]/[0.22] text-[#34D399]"
                              : "bg-white/5 text-[#94A3B8]"
                          }`}
                        >
                          {hasTakeoff ? "H ✓" : "H -"}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                {/* Action Buttons: Edit & Delete */}
                <div
                  className="flex items-center gap-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setEditingIdx(index);
                      setNameDraft(area.name);
                    }}
                    className="w-[32px] h-[32px] rounded-[6px] hover:bg-white/5 flex items-center justify-center text-[#94A3B8] hover:text-white cursor-pointer"
                    title={isId ? "Ganti Nama Blok" : "Rename Block"}
                    aria-label="Ganti Nama Blok"
                  >
                    <Pencil size={15} />
                  </button>
                  {areas.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => deleteArea(index)}
                      className="w-[32px] h-[32px] rounded-[6px] hover:bg-[#EF4444]/15 flex items-center justify-center text-[#EF4444] cursor-pointer"
                      title={isId ? "Hapus Blok" : "Delete Block"}
                      aria-label="Hapus Blok"
                    >
                      <Trash2 size={15} />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}

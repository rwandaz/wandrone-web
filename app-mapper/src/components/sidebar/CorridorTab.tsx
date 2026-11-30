import { ArrowLeftRight, CornerDownRight, Route, Scissors } from "lucide-react";
import { calculateCorridorAreaHa } from "../../engine/geo";
import { formatArea } from "../../lib/format";
import { useApp } from "../../store/AppContext";

export function CorridorTab() {
  const { state, setParams } = useApp();
  const isAsym = Boolean(state.params.is_asymmetric_corridor);
  const symW = state.params.corridor_width ?? 60;
  const leftW = state.params.corridor_left_width ?? 30;
  const rightW = state.params.corridor_right_width ?? 30;
  const totalW = isAsym ? leftW + rightW : symW;
  const maxManualLines = isAsym ? 17 : 16;

  const corridorAreaHa =
    state.centerline.length >= 2
      ? calculateCorridorAreaHa(state.centerline, symW, {
          isAsymmetric: isAsym,
          leftWidth: leftW,
          rightWidth: rightW,
        })
      : 0;

  return (
    <div className="space-y-3">
      {/* Geometry Header */}
      <section className="tw-card p-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text)]">
            <Route size={14} className="text-[var(--blue-accent)]" />
            <span>Geometri Koridor</span>
          </div>
          <span className="font-mono-num text-[11px] text-[var(--blue-accent)] font-bold">
            Total {totalW} m {corridorAreaHa > 0 ? `· ${formatArea(corridorAreaHa)}` : ""}
          </span>
        </div>

        {/* Symmetric vs Asymmetric Toggle */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setParams({ is_asymmetric_corridor: false })}
            className={`tw-btn text-xs ${!isAsym ? "tw-btn-primary" : ""}`}
          >
            Simetris
          </button>
          <button
            type="button"
            onClick={() => setParams({ is_asymmetric_corridor: true })}
            className={`tw-btn text-xs ${isAsym ? "tw-btn-primary" : ""}`}
          >
            <ArrowLeftRight size={12} /> Asimetris (Ki/Ka)
          </button>
        </div>

        {!isAsym ? (
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-[var(--text-muted)]">Lebar Koridor Total</span>
              <span className="font-mono-num font-bold">{symW} m</span>
            </div>
            <input
              type="range"
              min={10}
              max={500}
              step={5}
              value={symW}
              onChange={(e) => setParams({ corridor_width: Number(e.target.value) })}
              className="tw-slider"
            />
          </div>
        ) : (
          <div className="space-y-2.5 pt-1 border-t border-[var(--border)]">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--text-muted)]">Sayap Kiri Sumbu</span>
                <span className="font-mono-num font-bold text-[var(--accent)]">{leftW} m</span>
              </div>
              <input
                type="range"
                min={0}
                max={500}
                step={5}
                value={leftW}
                onChange={(e) => setParams({ corridor_left_width: Number(e.target.value) })}
                className="tw-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--text-muted)]">Sayap Kanan Sumbu</span>
                <span className="font-mono-num font-bold text-[var(--success)]">{rightW} m</span>
              </div>
              <input
                type="range"
                min={0}
                max={500}
                step={5}
                value={rightW}
                onChange={(e) => setParams({ corridor_right_width: Number(e.target.value) })}
                className="tw-slider"
              />
            </div>
          </div>
        )}

        {/* Flight Lines Override */}
        <div>
          <label className="block text-xs text-[var(--text-muted)] mb-1">
            Jumlah Jalur Terbang
          </label>
          <select
            className="tw-input"
            value={state.params.corridor_flight_lines ?? "auto"}
            onChange={(e) => setParams({ corridor_flight_lines: e.target.value })}
          >
            <option value="auto">Otomatis (Sesuai Sidelap Kamera)</option>
            {Array.from({ length: maxManualLines }, (_, i) => i + 1).map((n) => (
              <option key={n} value={String(n)}>
                {n} Jalur ({n % 2 === 0 ? "Pulang di sisi asal" : "Lurus ke ujung"})
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Corner & Terminal Behavior */}
      <section className="tw-card p-3 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text)]">
          <CornerDownRight size={14} className="text-[var(--accent)]" />
          <span>Belokan &amp; Ekstensi Terminal</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setParams({ corridor_curved: false })}
            className={`tw-btn text-xs ${!state.params.corridor_curved ? "tw-btn-primary" : ""}`}
          >
            Sudut Tajam
          </button>
          <button
            type="button"
            onClick={() => setParams({ corridor_curved: true })}
            className={`tw-btn text-xs ${state.params.corridor_curved ? "tw-btn-primary" : ""}`}
          >
            Tikungan Halus
          </button>
        </div>

        {state.params.corridor_curved ? (
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-[var(--text-muted)]">Radius Lengkung Tikungan</span>
              <span className="font-mono-num font-bold">
                {state.params.corridor_turn_radius ?? 15} m
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={60}
              step={5}
              value={state.params.corridor_turn_radius ?? 15}
              onChange={(e) => setParams({ corridor_turn_radius: Number(e.target.value) })}
              className="tw-slider"
            />
          </div>
        ) : null}

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[var(--text-muted)]">Overshoot Ujung Koridor</span>
            <span className="font-mono-num font-bold">
              {state.params.corridor_overshoot ?? 15} m
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={50}
            step={5}
            value={state.params.corridor_overshoot ?? 15}
            onChange={(e) => setParams({ corridor_overshoot: Number(e.target.value) })}
            className="tw-slider"
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() =>
              setParams({ start_point: state.params.start_point === "A" ? "B" : "A" })
            }
            className="tw-btn text-xs"
          >
            Start Ujung: {state.params.start_point}
          </button>
          <button
            type="button"
            onClick={() => setParams({ zigzag_mirror: !state.params.zigzag_mirror })}
            className={`tw-btn text-xs ${state.params.zigzag_mirror ? "border-[var(--accent)] text-[var(--accent)]" : ""}`}
          >
            Mirror: {state.params.zigzag_mirror ? "ON" : "OFF"}
          </button>
        </div>
      </section>

      {/* Station Segmentation (STA) */}
      <section className="tw-card p-3 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold flex items-center gap-1.5">
            <Scissors size={13} className="text-[var(--success)]" />
            Segmentasi STA Overlap
          </span>
          <span className="font-mono-num font-bold">
            {state.params.corridor_split_overlap ?? 25} m
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          disabled={state.splitCount <= 1}
          value={state.params.corridor_split_overlap ?? 25}
          onChange={(e) => setParams({ corridor_split_overlap: Number(e.target.value) })}
          className="tw-slider"
        />
        {state.stationCuts.length > 0 ? (
          <div className="p-2 rounded bg-[var(--panel-solid)] border border-[var(--border)] text-[11px] font-mono-num text-[var(--text-muted)]">
            Titik Potong STA: {state.stationCuts.map((s) => `${Math.round(s)}m`).join(" · ")}
          </div>
        ) : (
          <div className="text-[11px] text-[var(--text-faint)]">
            Aktif saat Jumlah Misi &gt; 1 untuk overlap penyambungan antar baterai.
          </div>
        )}
      </section>
    </div>
  );
}

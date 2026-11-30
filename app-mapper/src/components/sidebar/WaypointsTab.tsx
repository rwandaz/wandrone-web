import { Cable, Camera, Download, FileText, MapPin, Play, RotateCcw, Trash2, Wifi } from "lucide-react";
import { useEffect, useState } from "react";
import { engineClient } from "../../engine/engineClient";
import { calculateTotalFlightDistanceM, findWaypointIndexAtDistance } from "../../engine/resume";
import { formatDistance } from "../../lib/format";
import { exportKmzToBrowser } from "../../lib/kmzExport";
import { useT } from "../../lib/useI18n";
import { useApp } from "../../store/AppContext";
import type { Waypoint } from "../../types";

export function WaypointsTab() {
  const {
    state,
    selectWaypoint,
    deleteWaypoint,
    applyResumeMission,
    openModal,
    toast,
  } = useApp();
  const t = useT();
  const [innerTab, setInnerTab] = useState<"wp" | "shots">("wp");
  const [busy, setBusy] = useState(false);

  // Breakpoint Resume state (1:1 TW-Mapper-Mobile)
  const [resumeOpen, setResumeOpen] = useState(false);
  const [resumeMode, setResumeMode] = useState<"index" | "distance">("index");
  const [bpIndex, setBpIndex] = useState(1);
  const [stepback, setStepback] = useState(1);
  const [bpDistM, setBpDistM] = useState(250);
  const [originalBackup, setOriginalBackup] = useState<Waypoint[] | null>(null);

  const totalDistM = calculateTotalFlightDistanceM(state.waypoints);

  useEffect(() => {
    if (state.waypoints.length > 1 && bpIndex >= state.waypoints.length) {
      setBpIndex(Math.max(1, Math.floor(state.waypoints.length / 2)));
    }
  }, [state.waypoints.length, bpIndex]);

  const handleExport = async () => {
    if (state.waypoints.length === 0) return;
    if (state.followTerrain && !state.takeoff) {
      toast(t("takeoffRequiredForTerrainSave"), "warning");
      return;
    }
    setBusy(true);
    try {
      const res = await exportKmzToBrowser(state);
      if (res.count > 0) {
        toast(`Berhasil mengekspor ${res.count} file KMZ.`, "success");
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleApplyResume = async () => {
    if (state.waypoints.length < 2) return;
    const baseWps = originalBackup ?? state.waypoints;
    if (!originalBackup) setOriginalBackup(state.waypoints);

    try {
      let resumed: Waypoint[];
      let markedIdx = 0;
      if (resumeMode === "index") {
        const zeroIdx = Math.max(0, Math.min(baseWps.length - 1, bpIndex - 1));
        resumed = await engineClient.createResumeMission({
          originalWaypoints: baseWps,
          breakpointIndex: zeroIdx,
          stepbackCount: stepback,
        });
        markedIdx = stepback;
      } else {
        const clampedD = Math.max(0, Math.min(totalDistM, bpDistM));
        resumed = await engineClient.createResumeByDistance({
          originalWaypoints: baseWps,
          distanceMeters: clampedD,
          missionAltitude: state.params.alt,
          isTimeShoot: state.params.trigger_mode === "time_shoot",
        });
        markedIdx = findWaypointIndexAtDistance(resumed, 0);
      }
      applyResumeMission(resumed, markedIdx);
      toast(
        `Rute lanjutan (Breakpoint Resume) diterapkan: ${resumed.length} WP tersisa.`,
        "success",
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    }
  };

  const handleResetFullRoute = () => {
    if (!originalBackup) return;
    applyResumeMission(originalBackup, null);
    setOriginalBackup(null);
    toast("Rute penuh awal dipulihkan.", "info");
  };

  return (
    <div className="space-y-3">
      {/* Quick Export & Actions */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={handleExport}
          disabled={busy || state.waypoints.length === 0}
          className="tw-btn tw-btn-primary text-xs"
        >
          <Download size={13} />
          <span>Unduh KMZ</span>
        </button>
        <button
          type="button"
          onClick={() => openModal("missionReport")}
          disabled={state.waypoints.length === 0}
          className="tw-btn text-xs"
        >
          <FileText size={13} />
          <span>Laporan PDF</span>
        </button>
        <button type="button" onClick={() => openModal("inject")} className="tw-btn text-xs">
          <Cable size={13} />
          <span>Inject USB RC</span>
        </button>
        <button type="button" onClick={() => openModal("fleetSync")} className="tw-btn text-xs">
          <Wifi size={13} />
          <span>FleetSync LAN</span>
        </button>
      </div>

      {/* Inner Switcher: Navigasi WP vs Titik Foto */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--panel-solid)] border border-[var(--border-strong)]">
        <button
          type="button"
          onClick={() => setInnerTab("wp")}
          className={`py-1 rounded text-[11px] font-semibold flex items-center justify-center gap-1 ${
            innerTab === "wp"
              ? "bg-[var(--accent-strong)] text-white"
              : "text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          <MapPin size={12} /> Navigasi WP ({state.waypoints.length})
        </button>
        <button
          type="button"
          onClick={() => setInnerTab("shots")}
          className={`py-1 rounded text-[11px] font-semibold flex items-center justify-center gap-1 ${
            innerTab === "shots"
              ? "bg-[var(--accent-strong)] text-white"
              : "text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          <Camera size={12} /> Titik Foto ({state.predictedShots.length})
        </button>
      </div>

      {innerTab === "wp" ? (
        <>
          {/* Breakpoint Resume Collapsible Card */}
          {state.waypoints.length >= 2 ? (
            <section className="tw-card p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setResumeOpen((v) => !v)}
                  className="text-xs font-bold text-[var(--accent)] flex items-center gap-1.5"
                >
                  <Play size={12} /> Breakpoint Resume (Lanjut Terbang)
                </button>
                {originalBackup ? (
                  <button
                    type="button"
                    onClick={handleResetFullRoute}
                    className="text-[10.5px] text-[var(--warning)] hover:underline flex items-center gap-1"
                  >
                    <RotateCcw size={10} /> Reset Rute Penuh
                  </button>
                ) : null}
              </div>

              {resumeOpen ? (
                <div className="space-y-2 pt-1.5 border-t border-[var(--border)] text-xs">
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => setResumeMode("index")}
                      className={`tw-btn py-1 text-[11px] ${
                        resumeMode === "index" ? "tw-btn-primary" : ""
                      }`}
                    >
                      Berdasarkan Nomor WP
                    </button>
                    <button
                      type="button"
                      onClick={() => setResumeMode("distance")}
                      className={`tw-btn py-1 text-[11px] ${
                        resumeMode === "distance" ? "tw-btn-primary" : ""
                      }`}
                    >
                      Berdasarkan Jarak (m)
                    </button>
                  </div>

                  {resumeMode === "index" ? (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] text-[var(--text-muted)] mb-0.5">
                          Henti di WP (#1..{state.waypoints.length})
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={state.waypoints.length}
                          value={bpIndex}
                          onChange={(e) => setBpIndex(Math.max(1, Number(e.target.value)))}
                          className="tw-input py-1 text-xs font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-[var(--text-muted)] mb-0.5">
                          Stepback Overlap (WP)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={5}
                          value={stepback}
                          onChange={(e) => setStepback(Math.max(0, Number(e.target.value)))}
                          className="tw-input py-1 text-xs font-mono-num"
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex justify-between text-[11px] mb-0.5">
                        <span className="text-[var(--text-muted)]">Jarak Tempuh Berhenti</span>
                        <span className="font-mono-num font-bold">
                          {formatDistance(bpDistM)} / {formatDistance(totalDistM)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={Math.max(20, Math.round(totalDistM))}
                        step={10}
                        value={Math.min(bpDistM, Math.round(totalDistM))}
                        onChange={(e) => setBpDistM(Number(e.target.value))}
                        className="tw-slider"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleApplyResume}
                    className="w-full tw-btn tw-btn-emerald py-1.5 text-xs font-bold"
                  >
                    <Play size={12} /> Potong &amp; Terapkan Rute Resume
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Waypoints Scrollable List */}
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{t("waypointList")}</span>
            <span className="font-mono-num">{state.waypoints.length} WP</span>
          </div>

          {state.waypoints.length === 0 ? (
            <div className="p-4 rounded-lg border border-dashed border-[var(--border-strong)] text-center text-xs text-[var(--text-muted)]">
              {t("noWp")}
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[340px] overflow-y-auto scroller pr-1">
              {state.waypoints.slice(0, 250).map((wp, idx) => {
                const selected = state.selectedWaypointIndex === idx;
                return (
                  <div
                    key={idx}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                      selected
                        ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                        : "bg-[var(--panel-2)] border-[var(--border-strong)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectWaypoint(idx)}
                      className="flex-1 text-left bg-transparent border-0 cursor-pointer p-0 text-[var(--text)] min-w-0"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold text-[var(--accent)]">
                          #{idx + 1}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            wp.isPhoto
                              ? "bg-[var(--success-soft)] text-[var(--success)]"
                              : "bg-[var(--panel-solid)] text-[var(--text-muted)]"
                          }`}
                        >
                          {wp.isPhoto ? t("wpPhoto") : t("wpTurn")}
                        </span>
                        <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                          {(wp.alt ?? state.params.alt).toFixed(1)}m
                        </span>
                      </div>
                      <div className="font-mono-num text-[10.5px] text-[var(--text-muted)] truncate mt-0.5">
                        {wp.lat.toFixed(6)}, {wp.lng.toFixed(6)}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteWaypoint(idx)}
                      aria-label={`Hapus waypoint ${idx + 1}`}
                      className="text-[var(--text-muted)] hover:text-[var(--danger)] bg-transparent border-0 cursor-pointer p-1"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
              {state.waypoints.length > 250 ? (
                <div className="text-center text-[11px] text-[var(--text-muted)] py-2">
                  Menampilkan 250 dari {state.waypoints.length} waypoint.
                </div>
              ) : null}
            </div>
          )}
        </>
      ) : (
        /* Predicted Shots List (Titik Foto) */
        <div className="space-y-1.5 max-h-[400px] overflow-y-auto scroller pr-1">
          {state.predictedShots.length === 0 ? (
            <div className="p-4 rounded-lg border border-dashed border-[var(--border-strong)] text-center text-xs text-[var(--text-muted)]">
              Belum ada titik foto terprediksi. Buat area atau aktifkan Time Shoot / Frontlap.
            </div>
          ) : (
            state.predictedShots.slice(0, 300).map((shot) => (
              <div
                key={shot.photo_index}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--panel-2)] border border-[var(--border-strong)] text-xs"
              >
                <div>
                  <div className="font-mono-num font-bold text-[var(--warning)]">
                    Foto #{shot.photo_index}
                  </div>
                  <div className="font-mono-num text-[10.5px] text-[var(--text-muted)]">
                    {shot.lat.toFixed(6)}, {shot.lng.toFixed(6)}
                  </div>
                </div>
                <div className="text-right font-mono-num text-[10.5px] text-[var(--text-muted)]">
                  <div>t = {shot.timestamp_sec.toFixed(1)}s</div>
                  {shot.alt !== undefined ? <div>{shot.alt.toFixed(1)} m</div> : null}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

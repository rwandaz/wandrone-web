import { AlertTriangle, Layers, Timer, X } from "lucide-react";
import { WAYPOINT_LIMIT_THRESHOLD } from "../engine/drones";
import { useT } from "../lib/useI18n";
import { useApp } from "../store/AppContext";

export function WaypointLimitBanner() {
  const { state, patch, setParams } = useApp();
  const t = useT();

  const count = state.waypoints.length;
  const maxPerPart = Math.ceil(count / Math.max(1, state.splitCount));
  if (state.wpWarningDismissed || maxPerPart <= WAYPOINT_LIMIT_THRESHOLD) {
    return null;
  }

  const suggestedParts = Math.min(8, Math.ceil(count / WAYPOINT_LIMIT_THRESHOLD));

  return (
    <div className="pointer-events-auto absolute top-14 left-1/2 -translate-x-1/2 z-[520] w-[min(94%,640px)] rounded-xl border border-[var(--warning-border)] bg-[#1E1407]/95 backdrop-blur-md p-3 shadow-2xl text-[#FEF3C7]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle size={17} className="text-[var(--warning)] shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <div className="font-display font-bold text-sm tracking-wide">
              {t("wpLimitBannerTitle", { count })}
            </div>
            <p className="text-[11.5px] text-[#FDE68A]/90 m-0 leading-relaxed">
              {t("wpLimitBannerDesc")}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {state.params.trigger_mode !== "time_shoot" ? (
                <button
                  type="button"
                  onClick={() => setParams({ trigger_mode: "time_shoot", time_interval: 2 })}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--warning)] text-[#111827] text-xs font-bold cursor-pointer border-0"
                >
                  <Timer size={13} />
                  {t("wpLimitSwitchToTimeShoot")}
                </button>
              ) : null}
              {suggestedParts > state.splitCount ? (
                <button
                  type="button"
                  onClick={() =>
                    patch({ splitCount: suggestedParts, autoSplitByBattery: false })
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer border border-white/20"
                >
                  <Layers size={13} />
                  {t("wpLimitSplitMission", { parts: suggestedParts })}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => patch({ wpWarningDismissed: true })}
                className="px-2 py-1 rounded-lg text-[11px] text-[#FDE68A]/80 hover:text-white cursor-pointer bg-transparent border-0"
              >
                {t("btnDismiss")}
              </button>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => patch({ wpWarningDismissed: true })}
          aria-label={t("btnDismiss")}
          className="text-[#FDE68A]/70 hover:text-white bg-transparent border-0 cursor-pointer p-1"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}

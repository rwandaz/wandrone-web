import { FolderOpen, History, PlusCircle } from "lucide-react";
import { loadDraft } from "../../platform/storage";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

export function StartupChoiceModal() {
  const { state, openModal, closeModal, restoreDraft } = useApp();
  const open = state.modal === "startup";
  const draft = loadDraft();
  const hasDraft = Boolean(
    draft?.data &&
      ((draft.data.polygon && draft.data.polygon.length >= 3) ||
        (draft.data.centerline && draft.data.centerline.length >= 2) ||
        draft.data.orbitCenterPoint),
  );

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Mulai Perencanaan Misi"
      subtitle="Pilih alur kerja misi pemetaan atau buka berkas project sebelumnya"
      size="sm"
      footer={
        <button type="button" onClick={closeModal} className="tw-btn">
          Langsung ke Peta
        </button>
      }
    >
      <div className="space-y-2.5 text-xs">
        <button
          type="button"
          onClick={() => openModal("createMission")}
          className="w-full p-3.5 rounded-lg bg-[var(--panel-2)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-left flex items-center gap-3 cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <PlusCircle size={18} />
          </div>
          <div>
            <div className="font-bold text-sm text-[var(--text)]">Buat Misi Baru</div>
            <div className="text-[var(--text-muted)]">
              Poligon 2D/3D, Koridor Jalan, atau Inspeksi Orbit 3D Tower
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => openModal("openProject")}
          className="w-full p-3.5 rounded-lg bg-[var(--panel-2)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-left flex items-center gap-3 cursor-pointer"
        >
          <div className="w-9 h-9 rounded-lg bg-[var(--success-soft)] text-[var(--success)] flex items-center justify-center shrink-0">
            <FolderOpen size={18} />
          </div>
          <div>
            <div className="font-bold text-sm text-[var(--text)]">
              Buka Project / Impor File
            </div>
            <div className="text-[var(--text-muted)]">
              Pustaka browser IndexedDB atau impor .JSON / .KML / .KMZ
            </div>
          </div>
        </button>

        {hasDraft && draft ? (
          <button
            type="button"
            onClick={() => {
              restoreDraft();
              closeModal();
            }}
            className="w-full p-3.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] hover:border-[var(--accent)] text-left flex items-center gap-3 cursor-pointer"
          >
            <div className="w-9 h-9 rounded-lg bg-[var(--accent)] text-[#061318] flex items-center justify-center shrink-0">
              <History size={18} />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm text-[var(--text)] truncate">
                Pulihkan Draf: {draft.data.missionName}
              </div>
              <div className="font-mono-num text-[11px] text-[var(--accent)]">
                {draft.data.waypoints.length} WP tersimpan otomatis
              </div>
            </div>
          </button>
        ) : null}
      </div>
    </Modal>
  );
}

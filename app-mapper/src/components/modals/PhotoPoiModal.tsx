import { AlertTriangle, CheckCircle2, Compass, ImageUp, Orbit } from "lucide-react";
import { useEffect, useState } from "react";
import { parsePhotoPoiFile } from "../../lib/photoPoi";
import { useApp } from "../../store/AppContext";
import type { PhotoPoiResult } from "../../types";
import { Modal } from "../ui";

export function PhotoPoiModal() {
  const { state, applyPhotoPoi, closeModal, toast } = useApp();
  const open = state.modal === "photoPoi";
  const [result, setResult] = useState<PhotoPoiResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open && result?.imageUrl) {
      URL.revokeObjectURL(result.imageUrl);
      setResult(null);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const parsed = await parsePhotoPoiFile(file);
      if (!parsed) {
        toast("Foto tidak memiliki metadata koordinat GPS EXIF / XMP yang valid.", "warning");
        return;
      }
      if (result?.imageUrl) URL.revokeObjectURL(result.imageUrl);
      setResult(parsed);
      toast(`Koordinat GPS terdeteksi: ${parsed.lat.toFixed(6)}, ${parsed.lng.toFixed(6)}`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Deteksi GPS Foto POI -> Orbit 3D"
      subtitle="Ekstrak posisi puncak menara / struktur & estimasi tinggi objek dari EXIF/XMP foto drone"
      footer={
        <>
          <button type="button" onClick={closeModal} className="tw-btn">
            Tutup
          </button>
          {result ? (
            <button
              type="button"
              onClick={() => {
                applyPhotoPoi(result);
                closeModal();
                toast("Titik pusat & tinggi Orbit 3D disinkronkan dari foto POI.", "success");
              }}
              className="tw-btn tw-btn-emerald font-bold"
            >
              <Orbit size={14} /> Buat Misi Orbit 3D
            </button>
          ) : null}
        </>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Step 1: Nadir Tower SVG Guide + File Picker */}
        <div className="tw-card p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          <div className="flex items-center justify-center p-2 rounded-lg bg-[#080E14] border border-[var(--border)]">
            <svg width="110" height="90" viewBox="0 0 110 90" aria-hidden="true">
              {/* Ground & BTS Wireframe */}
              <line x1="15" y1="82" x2="95" y2="82" stroke="#334155" strokeWidth="1.5" />
              <line x1="42" y1="82" x2="51" y2="34" stroke="#94A3B8" strokeWidth="1.6" />
              <line x1="68" y1="82" x2="59" y2="34" stroke="#94A3B8" strokeWidth="1.6" />
              <line x1="45" y1="62" x2="65" y2="62" stroke="#64748B" strokeWidth="1" />
              <line x1="48" y1="48" x2="62" y2="48" stroke="#64748B" strokeWidth="1" />
              <circle cx="55" cy="34" r="3" fill="#F59E0B" />
              {/* Drone Nadir Overhead */}
              <rect x="44" y="8" width="22" height="6" rx="2" fill="#00B4D8" />
              <polygon points="55,14 45,34 65,34" fill="rgba(0,180,216,0.22)" stroke="#00B4D8" strokeWidth="1" strokeDasharray="3 2" />
              <text x="55" y="29" textAnchor="middle" fill="#F8FAFC" fontSize="8" fontFamily="JetBrains Mono">
                -90° Nadir
              </text>
            </svg>
          </div>

          <div className="sm:col-span-2 space-y-2">
            <div className="font-bold text-[var(--text)] flex items-center gap-1.5">
              <Compass size={14} className="text-[var(--warning)]" />
              Panduan Pengambilan Foto Referensi POI
            </div>
            <p className="m-0 text-[var(--text-muted)] leading-relaxed">
              Terbangkan drone tepat di atas puncak menara/silinder, arahkan kamera lurus ke bawah
              (<strong>Gimbal -90° Nadir</strong>), lalu potret 1 foto. Sistem membaca koordinat GPS
              dan tinggi relatif XMP langsung di browser tanpa upload server.
            </p>
            <label className="inline-flex items-center gap-2 tw-btn tw-btn-primary cursor-pointer">
              <ImageUp size={14} />
              <span>{busy ? "Membaca EXIF/XMP..." : "Pilih Foto Drone (.JPG / .DNG)"}</span>
              <input
                type="file"
                accept=".jpg,.jpeg,.JPG,.JPEG,.dng,.DNG"
                className="hidden"
                onChange={(e) => void handleFileChange(e.target.files?.[0])}
              />
            </label>
          </div>
        </div>

        {/* Step 2: Extracted EXIF & XMP Preview */}
        {result ? (
          <div className="tw-card p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            {result.imageUrl ? (
              <div className="rounded-lg overflow-hidden border border-[var(--border-strong)] bg-black">
                <img
                  src={result.imageUrl}
                  alt={result.fileName}
                  className="w-full h-[180px] object-cover block"
                />
              </div>
            ) : null}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold truncate text-[var(--text)]">{result.fileName}</span>
                {result.isNadir ? (
                  <span className="px-2 py-0.5 rounded bg-[var(--success-soft)] border border-[var(--success-border)] text-[var(--success)] font-mono-num text-[10px] font-bold flex items-center gap-1 shrink-0">
                    <CheckCircle2 size={11} /> Nadir ({result.gimbalPitch?.toFixed(0)}°)
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded bg-[#2C1B05] border border-[var(--warning-border)] text-[var(--warning)] font-mono-num text-[10px] font-bold flex items-center gap-1 shrink-0">
                    <AlertTriangle size={11} /> Mirip/Oblique
                  </span>
                )}
              </div>

              <div className="p-2.5 rounded bg-[var(--panel-solid)] border border-[var(--border)] space-y-1.5 font-mono-num text-[11px]">
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Latitude:</span>
                  <span className="font-bold text-[var(--accent)]">{result.lat.toFixed(6)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Longitude:</span>
                  <span className="font-bold text-[var(--accent)]">{result.lng.toFixed(6)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Est. Tinggi Struktur:</span>
                  <span className="font-bold text-[var(--success)]">
                    {result.effectiveHeight.toFixed(1)} m AGL
                  </span>
                </div>
                {result.droneModel ? (
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Model Kamera:</span>
                    <span>{result.droneModel}</span>
                  </div>
                ) : null}
                {result.captureTime ? (
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Waktu Potret:</span>
                    <span>{result.captureTime}</span>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

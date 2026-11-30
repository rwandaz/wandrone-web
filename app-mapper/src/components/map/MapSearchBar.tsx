import { Crosshair, Loader2, MapPin, Search, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { parseCoordinates } from "../../lib/coords";
import { useT } from "../../lib/useI18n";
import { useApp } from "../../store/AppContext";

interface NominatimHit {
  display_name: string;
  lat: string;
  lon: string;
}

export interface MapSearchBarProps {
  onFlyTo: (lat: number, lng: number, zoom?: number, label?: string) => void;
  open?: boolean;
  onClose?: () => void;
}

export function MapSearchBar({ onFlyTo, open = true, onClose }: MapSearchBarProps) {
  const { toast } = useApp();
  const t = useT();
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [hits, setHits] = useState<NominatimHit[]>([]);

  const parsedCoord = parseCoordinates(query);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = query.trim();
    if (!raw) return;

    if (parsedCoord) {
      setHits([]);
      onFlyTo(parsedCoord.lat, parsedCoord.lon, 17, parsedCoord.display);
      toast(`Melompat ke koordinat ${parsedCoord.formatted}`, "info");
      return;
    }

    setSearching(true);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(raw)}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const list = (await resp.json()) as NominatimHit[];
      setHits(list);
      if (list.length === 0) {
        toast(t("locNotFound"), "warning");
      } else if (list.length === 1) {
        onFlyTo(Number(list[0].lat), Number(list[0].lon), 16, list[0].display_name);
        setHits([]);
      }
    } catch {
      toast(t("searchFail"), "warning");
    } finally {
      setSearching(false);
    }
  };

  const handleLocateMe = async () => {
    setLocating(true);
    try {
      if (typeof navigator !== "undefined" && navigator.geolocation) {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 7000,
          });
        });
        onFlyTo(pos.coords.latitude, pos.coords.longitude, 16, "Lokasi Perangkat (GPS)");
        toast("Posisi perangkat ditemukan.", "success");
        return;
      }
    } catch {
      // fallback to IP geolocation below
    }

    try {
      const resp = await fetch("https://ipwho.is/", { signal: AbortSignal.timeout(5000) });
      const json = (await resp.json()) as {
        success?: boolean;
        latitude?: number;
        longitude?: number;
        city?: string;
        region?: string;
      };
      if (json.success && typeof json.latitude === "number" && typeof json.longitude === "number") {
        onFlyTo(
          json.latitude,
          json.longitude,
          14,
          [json.city, json.region].filter(Boolean).join(", ") || "Lokasi Perkiraan IP",
        );
        toast(`Lokasi perkiraan ditemukan: ${json.city ?? "Indonesia"}`, "info");
        return;
      }
    } catch {
      // handled below
    } finally {
      setLocating(false);
    }
    toast("Tidak dapat mendeteksi lokasi perangkat.", "warning");
  };

  if (!open) return null;

  return (
    <div className="pointer-events-auto absolute top-14 right-14 z-[540] w-[min(360px,calc(100%-80px))]">
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--panel-solid)] border border-[var(--border-strong)]"
      >
        <Search size={14} className="text-[var(--text-muted)] shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!e.target.value.trim()) setHits([]);
          }}
          placeholder="Cari lokasi, Lat/Lon, DMS, atau UTM..."
          aria-label="Cari lokasi atau koordinat"
          className="flex-1 bg-transparent border-0 text-xs text-[var(--text)] outline-none min-w-0 placeholder:text-[var(--text-faint)]"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setHits([]);
            }}
            className="text-[var(--text-muted)] hover:text-[var(--text)] bg-transparent border-0 cursor-pointer p-0.5"
            aria-label="Bersihkan pencarian"
          >
            <X size={13} />
          </button>
        ) : null}
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="px-2 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] text-[11px] font-semibold cursor-pointer disabled:opacity-45"
        >
          {searching ? <Loader2 size={12} className="animate-spin" /> : parsedCoord ? "Lompat" : "Cari"}
        </button>
        <button
          type="button"
          onClick={handleLocateMe}
          disabled={locating}
          title="Lokasi Saya (GPS / IP)"
          aria-label="Lokasi Saya"
          className="p-1.5 rounded-lg bg-[var(--panel-2)] border border-[var(--border-strong)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer disabled:opacity-50"
        >
          {locating ? <Loader2 size={13} className="animate-spin" /> : <Crosshair size={13} />}
        </button>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pencarian lokasi"
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <X size={13} />
          </button>
        ) : null}
      </form>

      {parsedCoord ? (
        <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-[var(--panel)] backdrop-blur-md border border-[var(--accent-border)] text-[11px] flex items-center justify-between gap-2 shadow-lg">
          <div className="min-w-0">
            <div className="font-mono-num font-semibold text-[var(--accent)] truncate">
              {parsedCoord.formatted}
            </div>
            {parsedCoord.utm ? (
              <div className="font-mono-num text-[10px] text-[var(--text-muted)] truncate">
                UTM: {parsedCoord.utm}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => {
              onFlyTo(parsedCoord.lat, parsedCoord.lon, 17, parsedCoord.display);
              setHits([]);
            }}
            className="px-2 py-0.5 rounded bg-[var(--accent)] text-[#061318] font-bold text-[10px] border-0 cursor-pointer shrink-0"
          >
            Ke Lokasi
          </button>
        </div>
      ) : null}

      {hits.length > 0 ? (
        <div className="mt-1 rounded-xl bg-[var(--panel)] backdrop-blur-md border border-[var(--border-strong)] shadow-2xl overflow-hidden divide-y divide-[var(--border)] max-h-56 overflow-y-auto scroller">
          {hits.map((h, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                onFlyTo(Number(h.lat), Number(h.lon), 16, h.display_name);
                setHits([]);
              }}
              className="w-full text-left px-3 py-2 flex items-start gap-2 bg-transparent hover:bg-[var(--panel-2)] border-0 cursor-pointer text-[var(--text)] text-xs"
            >
              <MapPin size={13} className="text-[var(--accent)] shrink-0 mt-0.5" />
              <span className="line-clamp-2">{h.display_name}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

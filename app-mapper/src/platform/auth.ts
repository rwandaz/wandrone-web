import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PilotUserSession, WebLicenseState } from "../types";

export const SUPABASE_URL = "https://vzrlpyzbqiunkmpmjmqn.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_AxPOTAiZZYuMyiq3_8vieA_FgKUcH1P";

const PILOT_SESSION_KEY = "wan_pilot_user_session";
const WEB_LICENSE_CACHE_KEY = "twm.web_license_cache_v1";

let supabaseClient: SupabaseClient | null = null;

function getSupabase(): SupabaseClient {
  if (!supabaseClient) {
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return supabaseClient;
}

function normalizeUserPayload(raw: unknown): PilotUserSession | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const target =
    obj.user_login && typeof obj.user_login === "object"
      ? (obj.user_login as Record<string, unknown>)
      : obj;
  if (typeof target.username !== "string" || !target.username.trim()) return null;
  return {
    username: target.username,
    full_name: typeof target.full_name === "string" ? target.full_name : target.username,
    contact: typeof target.contact === "string" ? target.contact : undefined,
    role: typeof target.role === "string" ? target.role : "user",
  };
}

export function getPilotSession(): PilotUserSession | null {
  try {
    const raw = localStorage.getItem(PILOT_SESSION_KEY);
    if (!raw) return null;
    return normalizeUserPayload(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function clearPilotSession(): void {
  try {
    localStorage.removeItem(PILOT_SESSION_KEY);
    localStorage.removeItem(WEB_LICENSE_CACHE_KEY);
  } catch {
    // ignore
  }
}

export function getCachedLicenseState(): WebLicenseState {
  const session = getPilotSession();
  try {
    const raw = localStorage.getItem(WEB_LICENSE_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WebLicenseState;
      if (parsed && parsed.status) return parsed;
    }
  } catch {
    // ignore
  }

  if (session) {
    const isAdmin =
      session.username.toLowerCase() === "rwandaz" ||
      ["owner", "superadmin", "admin"].includes((session.role ?? "").toLowerCase());
    if (isAdmin) {
      return {
        status: "active",
        tier: "enterprise",
        customerName: session.full_name ?? session.username,
        features: ["map", "corridor", "dem", "split", "companion", "export"],
        message: "Akses Enterprise / Owner WanDrone Aktif",
        isDemoMode: false,
      };
    }
    return {
      status: "trial",
      tier: "trial",
      customerName: session.full_name ?? session.username,
      features: ["map", "corridor", "dem", "split", "companion", "export"],
      message: "Akun WanDrone Terhubung (Mode Web Studio)",
      isDemoMode: false,
    };
  }

  return {
    status: "guest",
    tier: "guest",
    features: ["map", "corridor", "dem", "split", "companion", "export"],
    message: "Mode Web Studio (Login akun WanDrone untuk sinkronisasi lisensi)",
    isDemoMode: true,
  };
}

export async function loginPilotAccount(
  username: string,
  password: string,
): Promise<PilotUserSession> {
  const client = getSupabase();
  const { data, error } = await client.rpc("user_login", {
    p_username: username.trim(),
    p_password: password,
  });
  if (error || !data) {
    throw new Error(error?.message || "Username atau kata sandi salah.");
  }
  const normalized = normalizeUserPayload(data);
  if (!normalized) {
    throw new Error("Format respons akun tidak valid.");
  }
  try {
    localStorage.setItem(PILOT_SESSION_KEY, JSON.stringify(normalized));
  } catch {
    // ignore
  }
  return normalized;
}

export async function registerPilotAccount(params: {
  fullName: string;
  contact: string;
  username: string;
  password: string;
}): Promise<PilotUserSession> {
  const client = getSupabase();
  const { data, error } = await client.rpc("user_register", {
    p_username: params.username.trim(),
    p_password: params.password,
    p_name: params.fullName.trim(),
    p_contact: params.contact.trim(),
    p_remotes: [],
    p_drones: [],
  });
  if (error || !data) {
    throw new Error(error?.message || "Pendaftaran Akun WanDrone gagal.");
  }
  const normalized = normalizeUserPayload(data);
  if (!normalized) {
    throw new Error("Format respons pendaftaran tidak valid.");
  }
  try {
    localStorage.setItem(PILOT_SESSION_KEY, JSON.stringify(normalized));
  } catch {
    // ignore
  }
  return normalized;
}

export async function verifyLicenseKey(
  licenseKey: string,
): Promise<WebLicenseState> {
  const cleanKey = licenseKey.trim().toUpperCase();
  if (!cleanKey) throw new Error("Masukkan kunci lisensi terlebih dahulu.");

  const client = getSupabase();
  const { data, error } = await client.rpc("public_check_or_activate_license", {
    p_query: cleanKey,
    p_device_id: null,
    p_device_name: "TW Mapper Web Browser",
    p_action: "check",
  });

  if (error) {
    throw new Error(error.message || "Gagal memeriksa lisensi ke server.");
  }

  const res = data as Record<string, unknown>;
  if (!res?.found) {
    throw new Error(
      typeof res?.message === "string" ? res.message : "Kunci lisensi tidak ditemukan.",
    );
  }

  const isLocked = Boolean(res.is_locked);
  const isExpired = Boolean(res.is_expired);
  const tier = typeof res.tier_slug === "string" ? res.tier_slug : "pro";
  const state: WebLicenseState = {
    status: isExpired ? "expired" : isLocked ? "locked" : "active",
    tier,
    licenseKey: typeof res.license_key === "string" ? res.license_key : cleanKey,
    customerName: typeof res.customer_name === "string" ? res.customer_name : null,
    expiresAt: typeof res.expires_at === "string" ? res.expires_at : null,
    features: Array.isArray(res.effective_features)
      ? (res.effective_features as string[])
      : ["map", "corridor", "dem", "split", "companion", "export"],
    message:
      typeof res.lock_reason === "string" && res.lock_reason
        ? res.lock_reason
        : typeof res.message === "string"
          ? res.message
          : "Lisensi Terverifikasi",
    isDemoMode: false,
  };

  try {
    localStorage.setItem(WEB_LICENSE_CACHE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
  return state;
}

// Supabase Edge Function: WanDrone License Auth + Electronic Certificate Signer
// Menerima login Akun WanDrone + auto Device ID, memanggil RPC user_login_and_bind_app_license,
// lalu menandatangani sertifikat elektronik Ed25519 (WANDRONE1) di server di belakang layar.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PKCS8_ED25519_PREFIX_HEX = "302e020100300506032b657004220420";
// Catatan: Set secret `WANDRONE_ED25519_SEED_HEX` di Supabase Edge Function Secrets untuk kunci produksi privat.
const DEFAULT_SEED_HEX = "26da56b2154dd05a3ae7cac2f2b2ddd52d0155be7ea087de4ad11cd850f4c262";

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signElectronicCertificate(params: {
  deviceId: string;
  licenseKey: string;
  customerName: string;
  accountUsername: string;
  tierSlug: string;
  maxDevices: number;
  issuedUnix: number;
  expiresAt: string | null;
  graceUntilUnix: number;
  seedHex: string;
}): Promise<string> {
  const expiresSec = params.expiresAt
    ? Math.floor(Date.parse(params.expiresAt) / 1000)
    : "never";
  const payloadLines = [
    "WANDRONE1",
    params.deviceId.trim().toUpperCase(),
    params.licenseKey.trim().toUpperCase(),
    (params.customerName || "Pengguna").replace(/\n/g, " ").trim(),
    (params.accountUsername || "-").replace(/\n/g, " ").trim(),
    params.tierSlug.trim().toLowerCase(),
    String(Math.max(1, params.maxDevices || 1)),
    String(params.issuedUnix),
    String(expiresSec),
    String(params.graceUntilUnix),
  ];
  const payloadBytes = new TextEncoder().encode(payloadLines.join("\n"));
  const pkcs8Bytes = hexToBytes(PKCS8_ED25519_PREFIX_HEX + params.seedHex);
  const privKey = await crypto.subtle.importKey(
    "pkcs8",
    pkcs8Bytes.buffer,
    { name: "Ed25519" },
    false,
    ["sign"],
  );
  const sigBuf = await crypto.subtle.sign({ name: "Ed25519" }, privKey, payloadBytes);
  return `${bytesToBase64Url(payloadBytes)}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const seedHex = Deno.env.get("WANDRONE_ED25519_SEED_HEX") || DEFAULT_SEED_HEX;

    const client = createClient(supabaseUrl, anonKey);
    const { data, error } = await client.rpc("user_login_and_bind_app_license", {
      p_username: body.username ?? "",
      p_password: body.password ?? "",
      p_app_slug: body.app_slug ?? "wdortho",
      p_device_id: body.device_id ?? "",
      p_device_name: body.device_name ?? "Windows PC",
      p_claim_trial: Boolean(body.claim_trial),
    });

    if (error) {
      return new Response(JSON.stringify({ message: error.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const resObj = Object.assign({}, data || {});
    if (resObj.found === true && resObj.is_locked === false && resObj.license_key) {
      const nowUnix = Number(resObj.last_verified_unix) || Math.floor(Date.now() / 1000);
      const graceHours = Number(resObj.offline_grace_hours) || (resObj.tier_slug === "trial" ? 24 : 168);
      const graceUntilUnix = Number(resObj.grace_until_unix) || nowUnix + graceHours * 3600;
      const cert = await signElectronicCertificate({
        deviceId: String(body.device_id || ""),
        licenseKey: String(resObj.license_key),
        customerName: String(resObj.customer_name || resObj.full_name || "Pengguna"),
        accountUsername: String(resObj.account_username || body.username || ""),
        tierSlug: String(resObj.tier_slug || "pro"),
        maxDevices: Number(resObj.max_devices || 1),
        issuedUnix: nowUnix,
        expiresAt: resObj.expires_at ? String(resObj.expires_at) : null,
        graceUntilUnix,
        seedHex,
      });
      resObj.electronic_certificate = cert;
    }

    return new Response(JSON.stringify(resObj), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ message: err instanceof Error ? err.message : String(err) }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});

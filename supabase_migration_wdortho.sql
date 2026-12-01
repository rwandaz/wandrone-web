-- ============================================================================
-- MIGRASI SUPABASE: UBAH WD TWEAK + TAMBAH WANDRONE ORTHO COLOR BALANCE (TRIAL 3 HARI & PRO)
-- ============================================================================
-- Jalankan script ini di Supabase SQL Editor (100% Idempotent / aman dijalankan ulang).
-- Mencakup:
--   1. Mengubah nama aplikasi wdtweak ('WanDrone Lisensi' / 'WanDrone Tweak') -> 'WD Tweak'
--   2. Menambahkan pilihan aplikasi baru 'WanDrone Ortho Color Balance' (wdortho, prefix WDO, Windows)
--   3. Menambahkan kelas lisensi wdortho: Trial (3 Hari) dan Pro
--   4. Memperbarui RPC admin_upsert_license, public_check_or_activate_license, & public_claim_wdortho_trial
-- ============================================================================

INSERT INTO public.license_applications (app_slug, app_name, key_prefix, platforms, crypto_mode, available_features, description, is_active)
VALUES
(
    'wdtweak',
    'WD Tweak',
    'WDT',
    ARRAY['android_rc', 'android_phone'],
    'ed25519_wandrone1',
    '[
        {"key": "waypoint_bridge", "label": "Waypoint Bridge (Port 8989 & Flash Inject)", "desc": "Injeksi misi KMZ instan tanpa dummy & SQLite Auto-Heal"},
        {"key": "badge_utilities", "label": "Floating Badge Utilities", "desc": "Pintasan Menu Aplikasi, MicroSD Manager & HDMI Display"},
        {"key": "tuning_fcc", "label": "Radio Tuning: FCC Boost", "desc": "Peningkatan daya pancar sinyal 5.8 GHz FCC Keepalive"},
        {"key": "unlock_alt_500m", "label": "Unlock Altitude 500m & LED", "desc": "Buka batas ketinggian terbang hingga 500 meter & kontrol LED"},
        {"key": "atti_mode", "label": "Flight Mode: ATTI Mode", "desc": "Opsi aktivasi mode terbang manual ATTI"},
        {"key": "telemetry_ws", "label": "Live Telemetry WebSocket 10Hz", "desc": "Streaming data OSD telemetri real-time ke GCS"},
        {"key": "mission_control", "label": "Mission & Gimbal Action Control", "desc": "Kendali kamera, gimbal, dan eksekusi misi jarak jauh"}
    ]'::jsonb,
    'Aplikasi WD Tweak untuk DJI RC 2, RC Pro, dan Android.',
    TRUE
),
(
    'wdortho',
    'WanDrone Ortho Color Balance',
    'WDO',
    ARRAY['windows'],
    'ed25519_wandrone1',
    '[
        {"key": "ortho_adjust", "label": "Perataan Belang & Warna RGB", "desc": "Meratakan bayangan belang dan mengatur kanal warna RGB ortomosaik"},
        {"key": "auto_balance", "label": "Atur Otomatis Warna & Awan", "desc": "Optimalisasi pencahayaan, rona RGB, dan peredam awan otomatis"},
        {"key": "highres_zoom", "label": "Pratinjau Zoom HD 1:1", "desc": "Inspeksi detail ortomosaik resolusi penuh secara tajam"},
        {"key": "full_export", "label": "Simpan & Ekspor GeoTIFF Utuh", "desc": "Ekspor ke GeoTIFF/BigTIFF/PNG/JPEG dengan koordinat peta tetap utuh"}
    ]'::jsonb,
    'Aplikasi Windows penyama warna, pencahayaan, dan bayangan foto peta ortomosaik drone.',
    TRUE
)
ON CONFLICT (app_slug) DO UPDATE SET
    app_name = EXCLUDED.app_name,
    key_prefix = EXCLUDED.key_prefix,
    platforms = EXCLUDED.platforms,
    available_features = EXCLUDED.available_features,
    description = EXCLUDED.description,
    updated_at = NOW();

INSERT INTO public.license_tiers (app_slug, tier_slug, tier_name, audience_scope, default_duration_plan, default_duration_days, default_max_devices, features, auto_lock_on_expire, description, sort_order)
VALUES
(
    'wdortho',
    'trial',
    'Trial (3 Hari)',
    'trial',
    'trial',
    3,
    1,
    '["ortho_adjust", "auto_balance", "highres_zoom", "full_export"]'::jsonb,
    TRUE,
    'Semua fitur penuh aktif selama 3 hari untuk 1 PC Windows. Terkunci otomatis saat habis.',
    1
),
(
    'wdortho',
    'pro',
    'Pro',
    'consumer',
    'yearly',
    365,
    1,
    '["ortho_adjust", "auto_balance", "highres_zoom", "full_export"]'::jsonb,
    TRUE,
    'Akses penuh seluruh fitur WanDrone Ortho Color Balance (mengunci 1 PC aktif hingga dilepas di portal akun).',
    2
)
ON CONFLICT (app_slug, tier_slug) DO UPDATE SET
    tier_name = EXCLUDED.tier_name,
    audience_scope = EXCLUDED.audience_scope,
    default_duration_plan = EXCLUDED.default_duration_plan,
    default_duration_days = EXCLUDED.default_duration_days,
    default_max_devices = EXCLUDED.default_max_devices,
    features = EXCLUDED.features,
    auto_lock_on_expire = EXCLUDED.auto_lock_on_expire,
    description = EXCLUDED.description,
    sort_order = EXCLUDED.sort_order,
    updated_at = NOW();

ALTER TABLE public.licenses
    ADD COLUMN IF NOT EXISTS account_username TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_licenses_account ON public.licenses (LOWER(account_username), app_slug);

UPDATE public.licenses
SET account_username = LOWER(SUBSTRING(trim(organization) FROM 2))
WHERE COALESCE(account_username, '') = ''
  AND organization LIKE '@%'
  AND LENGTH(trim(organization)) > 1;

CREATE OR REPLACE FUNCTION public._wan_verify_user_login_json(
    p_username TEXT,
    p_password TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_res JSONB;
    v_uname TEXT;
BEGIN
    IF trim(COALESCE(p_username, '')) = '' OR COALESCE(p_password, '') = '' THEN
        RAISE EXCEPTION 'Masukkan username dan kata sandi Akun WanDrone.';
    END IF;

    BEGIN
        SELECT to_jsonb(public.user_login(trim(p_username), p_password)) INTO v_res;
    EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Username atau kata sandi Akun WanDrone salah.';
    END;

    IF v_res IS NULL THEN
        RAISE EXCEPTION 'Username atau kata sandi Akun WanDrone salah.';
    END IF;

    IF v_res ? 'user_login' AND jsonb_typeof(v_res->'user_login') = 'object' THEN
        v_res := v_res->'user_login';
    END IF;

    v_uname := LOWER(trim(COALESCE(v_res->>'username', '')));
    IF v_uname = '' THEN
        RAISE EXCEPTION 'Username atau kata sandi Akun WanDrone salah.';
    END IF;

    RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public._wan_verify_user_login_json(TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- Perbarui admin_upsert_license agar durasi trial & account_username mengikuti tier (3 hari untuk wdortho, 7 hari untuk wdtweak)
CREATE OR REPLACE FUNCTION public.admin_upsert_license(
    admin_user TEXT,
    admin_pass TEXT,
    p_payload JSONB
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_role TEXT;
    v_id UUID;
    v_is_new BOOLEAN := FALSE;
    v_app_slug TEXT;
    v_tier_slug TEXT;
    v_prefix TEXT;
    v_key TEXT;
    v_customer_name TEXT;
    v_customer_contact TEXT;
    v_organization TEXT;
    v_account_username TEXT;
    v_duration_plan TEXT;
    v_duration_days INTEGER;
    v_activation_trigger TEXT;
    v_expires_at TIMESTAMPTZ;
    v_max_devices INTEGER;
    v_features JSONB;
    v_status TEXT;
    v_notes TEXT;
    v_device_id TEXT;
    v_device_name TEXT;
    v_offline_token TEXT;
    v_lic RECORD;
BEGIN
    v_role := public._wan_verify_admin_role(admin_user, admin_pass);
    IF v_role NOT IN ('owner', 'superadmin', 'admin') THEN
        RAISE EXCEPTION 'Akses ditolak: Hanya Administrator yang dapat mengelola lisensi.';
    END IF;

    v_app_slug := LOWER(trim(COALESCE(p_payload->>'app_slug', 'wdtweak')));
    v_tier_slug := LOWER(trim(COALESCE(p_payload->>'tier_slug', 'hobby')));

    IF v_tier_slug = 'enterprise' AND v_role NOT IN ('owner', 'superadmin') THEN
        RAISE EXCEPTION 'Kelas Enterprise khusus untuk orang pilihan Owner / Super Admin.';
    END IF;

    SELECT key_prefix INTO v_prefix FROM public.license_applications WHERE app_slug = v_app_slug;
    IF v_prefix IS NULL THEN
        v_prefix := CASE WHEN v_app_slug = 'wdortho' THEN 'WDO' ELSE 'WDT' END;
    END IF;

    v_customer_name := trim(COALESCE(p_payload->>'customer_name', ''));
    IF v_customer_name = '' THEN
        RAISE EXCEPTION 'Nama pemilik/penerima lisensi wajib diisi.';
    END IF;

    v_customer_contact := trim(COALESCE(p_payload->>'customer_contact', '-'));
    v_organization := trim(COALESCE(p_payload->>'organization', '-'));
    v_account_username := LOWER(REGEXP_REPLACE(trim(COALESCE(p_payload->>'account_username', '')), '^@', ''));
    IF v_account_username = '' AND v_organization LIKE '@%' AND LENGTH(v_organization) > 1 THEN
        v_account_username := LOWER(SUBSTRING(v_organization FROM 2));
    END IF;
    v_duration_plan := LOWER(trim(COALESCE(p_payload->>'duration_plan', 'yearly')));
    v_activation_trigger := LOWER(trim(COALESCE(p_payload->>'activation_trigger', 'on_issue')));
    v_max_devices := GREATEST(COALESCE((p_payload->>'max_devices')::int, 1), 1);
    v_status := LOWER(trim(COALESCE(p_payload->>'status', 'active')));
    v_notes := trim(COALESCE(p_payload->>'notes', ''));

    IF v_tier_slug = 'trial' OR v_duration_plan = 'trial' THEN
        v_duration_plan := 'trial';
        SELECT default_duration_days INTO v_duration_days
        FROM public.license_tiers
        WHERE app_slug = v_app_slug AND tier_slug = 'trial';
        v_duration_days := COALESCE((p_payload->>'duration_days')::int, v_duration_days, CASE WHEN v_app_slug = 'wdortho' THEN 3 ELSE 7 END);
    ELSIF v_duration_plan = 'lifetime' THEN
        v_duration_days := NULL;
    ELSIF v_duration_plan = 'monthly' THEN
        v_duration_days := COALESCE((p_payload->>'duration_days')::int, 30);
    ELSIF v_duration_plan = 'quarterly' THEN
        v_duration_days := COALESCE((p_payload->>'duration_days')::int, 90);
    ELSIF v_duration_plan = 'yearly' THEN
        v_duration_days := COALESCE((p_payload->>'duration_days')::int, 365);
    ELSE
        v_duration_days := COALESCE((p_payload->>'duration_days')::int, 365);
    END IF;

    IF v_duration_plan = 'lifetime' THEN
        v_expires_at := NULL;
    ELSIF p_payload ? 'custom_expires_at' AND COALESCE(p_payload->>'custom_expires_at', '') <> '' THEN
        v_expires_at := (p_payload->>'custom_expires_at')::timestamptz;
    ELSIF v_activation_trigger = 'on_first_device' THEN
        v_expires_at := NULL;
    ELSE
        v_expires_at := NOW() + make_interval(days => COALESCE(v_duration_days, 7));
    END IF;

    IF p_payload ? 'features' AND jsonb_typeof(p_payload->'features') = 'array' THEN
        v_features := p_payload->'features';
    ELSE
        SELECT features INTO v_features
        FROM public.license_tiers
        WHERE app_slug = v_app_slug AND tier_slug = v_tier_slug;
        IF v_features IS NULL THEN
            IF v_app_slug = 'wdortho' THEN
                v_features := '["ortho_adjust", "auto_balance", "highres_zoom", "full_export"]'::jsonb;
            ELSIF v_tier_slug = 'hobby' THEN
                v_features := '["waypoint_bridge"]'::jsonb;
            ELSE
                v_features := '["waypoint_bridge", "badge_utilities", "tuning_fcc", "unlock_alt_500m", "atti_mode", "telemetry_ws", "mission_control"]'::jsonb;
            END IF;
        END IF;
    END IF;

    IF COALESCE(p_payload->>'id', '') <> '' THEN
        v_id := (p_payload->>'id')::uuid;
    END IF;

    IF v_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.licenses WHERE id = v_id) THEN
        UPDATE public.licenses
        SET app_slug = v_app_slug,
            tier_slug = v_tier_slug,
            account_username = CASE WHEN v_account_username <> '' THEN v_account_username ELSE account_username END,
            customer_name = v_customer_name,
            customer_contact = v_customer_contact,
            organization = CASE WHEN v_account_username <> '' THEN '@' || v_account_username ELSE v_organization END,
            duration_plan = v_duration_plan,
            duration_days = v_duration_days,
            activation_trigger = v_activation_trigger,
            expires_at = v_expires_at,
            max_devices = v_max_devices,
            features = v_features,
            status = v_status,
            notes = v_notes,
            updated_at = NOW()
        WHERE id = v_id
        RETURNING * INTO v_lic;
    ELSE
        v_is_new := TRUE;
        v_key := UPPER(trim(COALESCE(p_payload->>'license_key', '')));
        IF v_key = '' THEN
            v_key := v_prefix || '-' || UPPER(LEFT(v_tier_slug, 3)) || '-' ||
                     TO_CHAR(NOW(), 'YY') || '-' ||
                     UPPER(SUBSTRING(encode(gen_random_bytes(4), 'hex') FROM 1 FOR 4)) || '-' ||
                     UPPER(SUBSTRING(encode(gen_random_bytes(4), 'hex') FROM 1 FOR 4));
        END IF;

        INSERT INTO public.licenses (
            license_key, app_slug, tier_slug, account_username, customer_name, customer_contact,
            organization, duration_plan, duration_days, activation_trigger,
            issued_at, activated_at, expires_at, max_devices, features, status, notes, created_by
        ) VALUES (
            v_key, v_app_slug, v_tier_slug, v_account_username, v_customer_name, v_customer_contact,
            CASE WHEN v_account_username <> '' THEN '@' || v_account_username ELSE v_organization END, v_duration_plan, v_duration_days, v_activation_trigger,
            NOW(),
            CASE WHEN v_activation_trigger = 'on_issue' THEN NOW() ELSE NULL END,
            v_expires_at, v_max_devices, v_features, v_status, v_notes, trim(admin_user)
        )
        RETURNING * INTO v_lic;
    END IF;

    v_device_id := UPPER(REGEXP_REPLACE(COALESCE(p_payload->>'initial_device_id', ''), '[^0-9A-Za-z\-]', '', 'g'));
    v_device_name := trim(COALESCE(p_payload->>'initial_device_name', ''));
    v_offline_token := trim(COALESCE(p_payload->>'initial_offline_token', ''));

    IF LENGTH(v_device_id) >= 6 THEN
        INSERT INTO public.license_devices (license_id, device_id, device_name, platform, offline_token, status)
        VALUES (
            v_lic.id,
            v_device_id,
            CASE WHEN v_device_name = '' THEN CASE WHEN v_app_slug = 'wdortho' THEN 'Windows PC' ELSE 'DJI RC / Perangkat Utama' END ELSE v_device_name END,
            COALESCE((SELECT platforms[1] FROM public.license_applications WHERE app_slug = v_app_slug), CASE WHEN v_app_slug = 'wdortho' THEN 'windows' ELSE 'android_rc' END),
            v_offline_token,
            'active'
        )
        ON CONFLICT (license_id, device_id) DO UPDATE SET
            device_name = EXCLUDED.device_name,
            platform = EXCLUDED.platform,
            offline_token = CASE WHEN EXCLUDED.offline_token <> '' THEN EXCLUDED.offline_token ELSE public.license_devices.offline_token END,
            status = 'active',
            last_seen_at = NOW();

        IF v_lic.activated_at IS NULL THEN
            UPDATE public.licenses
            SET activated_at = NOW(),
                expires_at = CASE
                    WHEN duration_plan = 'lifetime' THEN NULL
                    WHEN expires_at IS NULL AND duration_days IS NOT NULL THEN NOW() + make_interval(days => duration_days)
                    ELSE expires_at
                END
            WHERE id = v_lic.id
            RETURNING * INTO v_lic;
        END IF;
    END IF;

    INSERT INTO public.license_audit_logs (actor_username, actor_role, action_type, license_key, app_slug, summary, meta)
    VALUES (
        trim(admin_user),
        v_role,
        CASE WHEN v_is_new THEN 'ISSUE_LICENSE' ELSE 'UPDATE_LICENSE' END,
        v_lic.license_key,
        v_lic.app_slug,
        CASE WHEN v_is_new
            THEN format('Menerbitkan lisensi %s (%s) untuk %s [%s device]', v_lic.app_slug, UPPER(v_lic.tier_slug), v_lic.customer_name, v_lic.max_devices)
            ELSE format('Memperbarui lisensi %s (%s) milik %s', v_lic.license_key, UPPER(v_lic.tier_slug), v_lic.customer_name)
        END,
        jsonb_build_object('tier', v_lic.tier_slug, 'duration_plan', v_lic.duration_plan, 'max_devices', v_lic.max_devices, 'status', v_lic.status)
    );

    RETURN jsonb_build_object('success', true, 'license', to_jsonb(v_lic));
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_upsert_license(TEXT, TEXT, JSONB) TO anon, authenticated;

-- Perbarui public_check_or_activate_license agar mencatat platform Windows untuk wdortho
CREATE OR REPLACE FUNCTION public.public_check_or_activate_license(
    p_query TEXT,
    p_device_id TEXT DEFAULT NULL,
    p_device_name TEXT DEFAULT NULL,
    p_action TEXT DEFAULT 'check'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_clean_q TEXT := UPPER(trim(COALESCE(p_query, '')));
    v_clean_dev TEXT := UPPER(REGEXP_REPLACE(COALESCE(p_device_id, ''), '[^0-9A-Za-z\-]', '', 'g'));
    v_lic RECORD;
    v_app RECORD;
    v_active_count INTEGER;
    v_is_expired BOOLEAN;
    v_is_locked BOOLEAN;
    v_devices JSONB;
    v_msg TEXT := 'Lisensi ditemukan.';
BEGIN
    IF v_clean_q = '' THEN
        RAISE EXCEPTION 'Masukkan Kunci Lisensi atau Device ID terlebih dahulu.';
    END IF;

    PERFORM public._wan_sync_expired_licenses();

    SELECT l.* INTO v_lic
    FROM public.licenses l
    WHERE l.status <> 'deleted'
      AND (
          UPPER(l.license_key) = v_clean_q
          OR EXISTS (
              SELECT 1 FROM public.license_devices d
              WHERE d.license_id = l.id
                AND UPPER(d.device_id) = v_clean_q
                AND d.status = 'active'
          )
      )
    ORDER BY l.created_at DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'found', false,
            'message', 'Kunci Lisensi atau Device ID tidak ditemukan. Pastikan penulisan sudah benar atau hubungi narahubung resmi.'
        );
    END IF;

    SELECT * INTO v_app FROM public.license_applications WHERE app_slug = v_lic.app_slug;

    IF LOWER(COALESCE(p_action, 'check')) = 'activate' AND LENGTH(v_clean_dev) >= 6 THEN
        IF v_lic.status IN ('suspended', 'revoked') THEN
            RAISE EXCEPTION 'Lisensi ini sedang dibekukan atau telah dicabut. Hubungi administrator.';
        END IF;

        IF v_lic.expires_at IS NOT NULL AND v_lic.expires_at <= NOW() THEN
            RAISE EXCEPTION 'Masa berlaku lisensi ini telah habis (Kedaluwarsa). Silakan lakukan perpanjangan.';
        END IF;

        SELECT COUNT(*)::int INTO v_active_count
        FROM public.license_devices
        WHERE license_id = v_lic.id
          AND status = 'active'
          AND UPPER(device_id) <> v_clean_dev;

        IF v_active_count >= v_lic.max_devices THEN
            RAISE EXCEPTION 'Slot perangkat sudah penuh (%/% perangkat aktif). Hubungi admin untuk mereset slot perangkat lama.', v_active_count, v_lic.max_devices;
        END IF;

        INSERT INTO public.license_devices (license_id, device_id, device_name, platform, status)
        VALUES (
            v_lic.id,
            v_clean_dev,
            COALESCE(NULLIF(trim(p_device_name), ''), CASE WHEN v_lic.app_slug = 'wdortho' THEN 'Windows PC' ELSE 'DJI RC / Perangkat Pengguna' END),
            COALESCE(v_app.platforms[1], CASE WHEN v_lic.app_slug = 'wdortho' THEN 'windows' ELSE 'android_rc' END),
            'active'
        )
        ON CONFLICT (license_id, device_id) DO UPDATE SET
            device_name = COALESCE(NULLIF(trim(p_device_name), ''), public.license_devices.device_name),
            platform = COALESCE(v_app.platforms[1], public.license_devices.platform),
            status = 'active',
            last_seen_at = NOW();

        IF v_lic.activated_at IS NULL THEN
            UPDATE public.licenses
            SET activated_at = NOW(),
                status = 'active',
                expires_at = CASE
                    WHEN duration_plan = 'lifetime' THEN NULL
                    WHEN expires_at IS NULL AND duration_days IS NOT NULL THEN NOW() + make_interval(days => duration_days)
                    ELSE expires_at
                END,
                updated_at = NOW()
            WHERE id = v_lic.id
            RETURNING * INTO v_lic;
        END IF;

        v_msg := format('Perangkat %s berhasil diaktifkan pada slot lisensi %s.', v_clean_dev, v_lic.license_key);
    END IF;

    v_is_expired := (v_lic.status = 'expired') OR (v_lic.expires_at IS NOT NULL AND v_lic.expires_at <= NOW());
    v_is_locked := v_is_expired OR (v_lic.status <> 'active');

    SELECT COUNT(*)::int INTO v_active_count
    FROM public.license_devices
    WHERE license_id = v_lic.id AND status = 'active';

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'device_id', d.device_id,
        'device_name', d.device_name,
        'platform', d.platform,
        'first_activated_at', d.first_activated_at,
        'last_seen_at', d.last_seen_at,
        'offline_token', d.offline_token
    ) ORDER BY d.first_activated_at ASC), '[]'::jsonb)
    INTO v_devices
    FROM public.license_devices d
    WHERE d.license_id = v_lic.id AND d.status = 'active';

    RETURN jsonb_build_object(
        'found', true,
        'message', v_msg,
        'license_key', v_lic.license_key,
        'app_slug', v_lic.app_slug,
        'app_name', COALESCE(v_app.app_name, v_lic.app_slug),
        'tier_slug', v_lic.tier_slug,
        'account_username', v_lic.account_username,
        'customer_name', v_lic.customer_name,
        'duration_plan', v_lic.duration_plan,
        'duration_days', v_lic.duration_days,
        'issued_at', v_lic.issued_at,
        'activated_at', v_lic.activated_at,
        'expires_at', v_lic.expires_at,
        'status', CASE WHEN v_is_expired THEN 'expired' ELSE v_lic.status END,
        'is_expired', v_is_expired,
        'is_locked', v_is_locked,
        'lock_reason', CASE
            WHEN v_is_expired AND v_lic.tier_slug = 'trial' THEN format('Masa uji coba Trial %s Hari telah berakhir. Seluruh fitur kini terkunci.', COALESCE(v_lic.duration_days, CASE WHEN v_lic.app_slug = 'wdortho' THEN 3 ELSE 7 END))
            WHEN v_is_expired THEN 'Masa berlaku lisensi telah kedaluwarsa. Seluruh fitur dikunci hingga diperpanjang.'
            WHEN v_lic.status = 'suspended' THEN 'Lisensi dibekukan sementara oleh administrator.'
            WHEN v_lic.status = 'revoked' THEN 'Lisensi telah dicabut.'
            ELSE NULL
        END,
        'max_devices', v_lic.max_devices,
        'active_device_count', v_active_count,
        'effective_features', CASE WHEN v_is_locked THEN '[]'::jsonb ELSE v_lic.features END,
        'configured_features', v_lic.features,
        'devices', v_devices
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.public_check_or_activate_license(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- Klaim Trial anonim dinonaktifkan: semua Trial wajib melalui login Akun WanDrone.
CREATE OR REPLACE FUNCTION public.public_claim_wdortho_trial(
    p_device_id TEXT,
    p_device_name TEXT DEFAULT 'Windows PC'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
    RAISE EXCEPTION 'Aktifkan Trial 3 Hari langsung dengan masuk menggunakan Akun WanDrone di aplikasi.';
END;
$$;

GRANT EXECUTE ON FUNCTION public.public_claim_wdortho_trial(TEXT, TEXT) TO anon, authenticated;

-- Login Akun WanDrone + deteksi & kunci 1 PC (Trial: 0x pindah & 24j offline; Pro: maks 3x pindah/30h & 7h offline)
CREATE OR REPLACE FUNCTION public.user_login_and_bind_app_license(
    p_username TEXT,
    p_password TEXT,
    p_app_slug TEXT DEFAULT 'wdortho',
    p_device_id TEXT DEFAULT NULL,
    p_device_name TEXT DEFAULT 'Windows PC',
    p_claim_trial BOOLEAN DEFAULT FALSE
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_user JSONB;
    v_username TEXT;
    v_full_name TEXT;
    v_contact TEXT;
    v_role TEXT;
    v_app_slug TEXT := LOWER(trim(COALESCE(p_app_slug, 'wdortho')));
    v_clean_dev TEXT := UPPER(REGEXP_REPLACE(COALESCE(p_device_id, ''), '[^0-9A-Za-z\-]', '', 'g'));
    v_dev_name TEXT := COALESCE(NULLIF(trim(p_device_name), ''), 'Windows PC');
    v_lic RECORD;
    v_app RECORD;
    v_has_lic BOOLEAN := FALSE;
    v_trial_used_account BOOLEAN := FALSE;
    v_trial_used_device BOOLEAN := FALSE;
    v_trial_eligible BOOLEAN := FALSE;
    v_features JSONB;
    v_new_key TEXT;
    v_is_expired BOOLEAN := FALSE;
    v_is_locked BOOLEAN := TRUE;
    v_other_count INTEGER := 0;
    v_other_dev RECORD;
    v_device_conflict BOOLEAN := FALSE;
    v_conflict_msg TEXT := NULL;
    v_active_count INTEGER := 0;
    v_devices JSONB := '[]'::jsonb;
    v_msg TEXT := '';
    v_grace_hours INTEGER := 168;
    v_unbind_used INTEGER := 0;
    v_max_unbinds INTEGER := 3;
    v_unbind_rem INTEGER := 3;
    v_can_unbind BOOLEAN := FALSE;
    v_now_unix BIGINT := EXTRACT(EPOCH FROM NOW())::bigint;
BEGIN
    v_user := public._wan_verify_user_login_json(p_username, p_password);
    v_username := LOWER(trim(COALESCE(v_user->>'username', p_username)));
    v_full_name := COALESCE(NULLIF(trim(v_user->>'full_name'), ''), v_username);
    v_contact := COALESCE(trim(v_user->>'contact_info'), '');
    v_role := LOWER(COALESCE(v_user->>'role', 'user'));

    PERFORM public._wan_sync_expired_licenses();

    SELECT * INTO v_app FROM public.license_applications WHERE app_slug = v_app_slug;

    SELECT EXISTS (
        SELECT 1 FROM public.licenses l
        WHERE LOWER(l.app_slug) = v_app_slug
          AND LOWER(l.tier_slug) = 'trial'
          AND (
              LOWER(l.account_username) = v_username
              OR LOWER(l.organization) = '@' || v_username
              OR (v_contact <> '' AND LOWER(l.customer_contact) = LOWER(v_contact))
          )
    ) INTO v_trial_used_account;

    IF LENGTH(v_clean_dev) >= 6 THEN
        SELECT (
            EXISTS (
                SELECT 1
                FROM public.license_devices d
                JOIN public.licenses l ON l.id = d.license_id
                WHERE UPPER(d.device_id) = v_clean_dev
                  AND LOWER(l.app_slug) = v_app_slug
                  AND LOWER(l.tier_slug) = 'trial'
            )
            OR EXISTS (
                SELECT 1
                FROM public.license_audit_logs lg
                WHERE LOWER(COALESCE(lg.app_slug, '')) = v_app_slug
                  AND lg.action_type IN ('CLAIM_TRIAL', 'LOGIN_CLAIM_TRIAL')
                  AND UPPER(COALESCE(lg.meta->>'device_id', '')) = v_clean_dev
            )
        ) INTO v_trial_used_device;
    END IF;

    v_trial_eligible := (v_app_slug = 'wdortho') AND (NOT v_trial_used_account) AND (NOT v_trial_used_device);

    SELECT l.* INTO v_lic
    FROM public.licenses l
    WHERE l.status <> 'deleted'
      AND LOWER(l.app_slug) = v_app_slug
      AND (
          LOWER(COALESCE(l.account_username, '')) = v_username
          OR LOWER(COALESCE(l.organization, '')) = '@' || v_username
          OR LOWER(COALESCE(l.organization, '')) = v_username
          OR LOWER(COALESCE(l.customer_contact, '')) = v_username
          OR LOWER(COALESCE(l.customer_contact, '')) = '@' || v_username
          OR (v_contact <> '' AND LOWER(COALESCE(l.customer_contact, '')) = LOWER(v_contact))
          OR LOWER(COALESCE(l.customer_name, '')) = v_username
      )
    ORDER BY
        CASE WHEN l.status = 'active' AND (l.expires_at IS NULL OR l.expires_at > NOW()) THEN 0 ELSE 1 END,
        CASE LOWER(l.tier_slug)
            WHEN 'enterprise' THEN 0
            WHEN 'pro' THEN 1
            WHEN 'hobby' THEN 2
            ELSE 3
        END,
        l.created_at DESC
    LIMIT 1;

    IF FOUND THEN
        v_has_lic := TRUE;
        IF COALESCE(v_lic.account_username, '') = '' THEN
            UPDATE public.licenses
            SET account_username = v_username,
                organization = CASE WHEN organization = '-' OR organization = '' THEN '@' || v_username ELSE organization END
            WHERE id = v_lic.id
            RETURNING * INTO v_lic;
        END IF;
    ELSIF p_claim_trial AND v_app_slug = 'wdortho' THEN
        IF NOT v_trial_eligible THEN
            RETURN jsonb_build_object(
                'authenticated', true,
                'found', false,
                'app_slug', v_app_slug,
                'account_username', v_username,
                'full_name', v_full_name,
                'contact_info', v_contact,
                'trial_already_used', true,
                'trial_eligible', false,
                'is_locked', true,
                'message', CASE
                    WHEN v_trial_used_device THEN 'Perangkat PC ini sudah pernah memakai Trial 3 Hari. Silakan aktifkan paket Pro pada akun WanDrone Anda.'
                    ELSE 'Akun WanDrone ini sudah pernah memakai Trial 3 Hari. Silakan aktifkan paket Pro.'
                END
            );
        END IF;

        IF LENGTH(v_clean_dev) < 6 THEN
            RAISE EXCEPTION 'Device ID perangkat tidak valid.';
        END IF;

        SELECT features INTO v_features
        FROM public.license_tiers
        WHERE app_slug = 'wdortho' AND tier_slug = 'trial';
        IF v_features IS NULL THEN
            v_features := '["ortho_adjust", "auto_balance", "highres_zoom", "full_export"]'::jsonb;
        END IF;

        v_new_key := 'WDO-TRI-' || TO_CHAR(NOW(), 'YY') || '-' ||
                     UPPER(SUBSTRING(encode(gen_random_bytes(4), 'hex') FROM 1 FOR 4)) || '-' ||
                     UPPER(SUBSTRING(encode(gen_random_bytes(4), 'hex') FROM 1 FOR 4));

        INSERT INTO public.licenses (
            license_key, app_slug, tier_slug, account_username, customer_name, customer_contact,
            organization, duration_plan, duration_days, activation_trigger,
            issued_at, activated_at, expires_at, max_devices, features, status, notes, created_by
        ) VALUES (
            v_new_key,
            'wdortho',
            'trial',
            v_username,
            v_full_name,
            COALESCE(NULLIF(v_contact, ''), '@' || v_username),
            '@' || v_username,
            'trial',
            3,
            'on_first_device',
            NOW(),
            NOW(),
            NOW() + INTERVAL '3 days',
            1,
            v_features,
            'active',
            'Trial 3 Hari otomatis via login Akun WanDrone @' || v_username,
            v_username
        )
        RETURNING * INTO v_lic;

        v_has_lic := TRUE;
        v_trial_used_account := TRUE;
        v_trial_used_device := TRUE;
        v_trial_eligible := FALSE;

        INSERT INTO public.license_audit_logs (actor_username, actor_role, action_type, license_key, app_slug, summary, meta)
        VALUES (v_username, v_role, 'LOGIN_CLAIM_TRIAL', v_new_key, 'wdortho', format('Akun @%s mengklaim Trial 3 Hari pada perangkat %s', v_username, v_clean_dev), jsonb_build_object('device_id', v_clean_dev, 'device_name', v_dev_name));
    END IF;

    IF NOT v_has_lic THEN
        RETURN jsonb_build_object(
            'authenticated', true,
            'found', false,
            'app_slug', v_app_slug,
            'account_username', v_username,
            'full_name', v_full_name,
            'contact_info', v_contact,
            'trial_already_used', (v_trial_used_account OR v_trial_used_device),
            'trial_eligible', v_trial_eligible,
            'is_locked', true,
            'message', 'Akun @' || v_username || ' belum memiliki lisensi ' || COALESCE(v_app.app_name, v_app_slug) || '.'
        );
    END IF;

    v_is_expired := (v_lic.status = 'expired') OR (v_lic.expires_at IS NOT NULL AND v_lic.expires_at <= NOW());
    v_is_locked := v_is_expired OR (v_lic.status <> 'active');

    IF NOT v_is_locked AND LENGTH(v_clean_dev) >= 6 THEN
        IF EXISTS (
            SELECT 1 FROM public.license_devices
            WHERE license_id = v_lic.id
              AND UPPER(device_id) = v_clean_dev
              AND status = 'active'
        ) THEN
            UPDATE public.license_devices
            SET device_name = v_dev_name,
                platform = COALESCE(v_app.platforms[1], CASE WHEN v_app_slug = 'wdortho' THEN 'windows' ELSE 'android_rc' END),
                last_seen_at = NOW()
            WHERE license_id = v_lic.id AND UPPER(device_id) = v_clean_dev;
            v_msg := format('Akun @%s terverifikasi pada perangkat %s.', v_username, v_clean_dev);
        ELSE
            SELECT COUNT(*)::int INTO v_other_count
            FROM public.license_devices
            WHERE license_id = v_lic.id
              AND status = 'active'
              AND UPPER(device_id) <> v_clean_dev;

            IF v_other_count >= v_lic.max_devices THEN
                v_device_conflict := TRUE;
                v_is_locked := TRUE;
                SELECT device_id, device_name INTO v_other_dev
                FROM public.license_devices
                WHERE license_id = v_lic.id AND status = 'active'
                ORDER BY first_activated_at ASC
                LIMIT 1;
                v_conflict_msg := format(
                    'Lisensi akun @%s sedang terkunci di perangkat "%s" (%s). Lepas perangkat terlebih dahulu di Portal Web WanDrone sebelum masuk dari PC ini.',
                    v_username,
                    COALESCE(v_other_dev.device_name, 'Perangkat Lain'),
                    COALESCE(v_other_dev.device_id, '-')
                );
                v_msg := v_conflict_msg;
            ELSE
                INSERT INTO public.license_devices (license_id, device_id, device_name, platform, status)
                VALUES (
                    v_lic.id,
                    v_clean_dev,
                    v_dev_name,
                    COALESCE(v_app.platforms[1], CASE WHEN v_app_slug = 'wdortho' THEN 'windows' ELSE 'android_rc' END),
                    'active'
                )
                ON CONFLICT (license_id, device_id) DO UPDATE SET
                    device_name = EXCLUDED.device_name,
                    platform = EXCLUDED.platform,
                    status = 'active',
                    last_seen_at = NOW();

                IF v_lic.activated_at IS NULL THEN
                    UPDATE public.licenses
                    SET activated_at = NOW(),
                        status = 'active',
                        expires_at = CASE
                            WHEN duration_plan = 'lifetime' THEN NULL
                            WHEN expires_at IS NULL AND duration_days IS NOT NULL THEN NOW() + make_interval(days => duration_days)
                            ELSE expires_at
                        END,
                        updated_at = NOW()
                    WHERE id = v_lic.id
                    RETURNING * INTO v_lic;
                END IF;

                INSERT INTO public.license_audit_logs (actor_username, actor_role, action_type, license_key, app_slug, summary, meta)
                VALUES (v_username, v_role, 'LOGIN_BIND_DEVICE', v_lic.license_key, v_lic.app_slug, format('Akun @%s mengunci perangkat %s (%s)', v_username, v_dev_name, v_clean_dev), jsonb_build_object('device_id', v_clean_dev, 'device_name', v_dev_name));

                v_msg := format('Perangkat %s berhasil dikunci ke akun @%s.', v_clean_dev, v_username);
            END IF;
        END IF;
    END IF;

    SELECT COUNT(*)::int INTO v_active_count
    FROM public.license_devices
    WHERE license_id = v_lic.id AND status = 'active';

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'device_id', d.device_id,
        'device_name', d.device_name,
        'platform', d.platform,
        'first_activated_at', d.first_activated_at,
        'last_seen_at', d.last_seen_at,
        'offline_token', d.offline_token
    ) ORDER BY d.first_activated_at ASC), '[]'::jsonb)
    INTO v_devices
    FROM public.license_devices d
    WHERE d.license_id = v_lic.id AND d.status = 'active';

    v_grace_hours := CASE WHEN LOWER(COALESCE(v_lic.tier_slug, '')) = 'trial' THEN 24 ELSE 168 END;
    IF LOWER(COALESCE(v_lic.tier_slug, '')) = 'trial' THEN
        v_unbind_used := 0;
        v_max_unbinds := 0;
        v_unbind_rem := 0;
        v_can_unbind := FALSE;
    ELSE
        SELECT COUNT(*)::int INTO v_unbind_used
        FROM public.license_audit_logs lg
        WHERE lg.action_type = 'USER_UNBIND_DEVICE'
          AND (LOWER(lg.actor_username) = v_username OR lg.license_key = v_lic.license_key)
          AND lg.created_at >= NOW() - INTERVAL '30 days';
        v_max_unbinds := 3;
        v_unbind_rem := GREATEST(0, 3 - v_unbind_used);
        v_can_unbind := (v_unbind_used < 3);
    END IF;

    RETURN jsonb_build_object(
        'authenticated', true,
        'found', true,
        'license_id', v_lic.id,
        'message', COALESCE(NULLIF(v_msg, ''), 'Lisensi ditemukan.'),
        'device_conflict', v_device_conflict,
        'locked_on_other_device', v_device_conflict,
        'account_username', v_username,
        'full_name', v_full_name,
        'contact_info', v_contact,
        'license_key', v_lic.license_key,
        'app_slug', v_lic.app_slug,
        'app_name', COALESCE(v_app.app_name, v_lic.app_slug),
        'tier_slug', v_lic.tier_slug,
        'customer_name', v_lic.customer_name,
        'duration_plan', v_lic.duration_plan,
        'duration_days', v_lic.duration_days,
        'issued_at', v_lic.issued_at,
        'activated_at', v_lic.activated_at,
        'expires_at', v_lic.expires_at,
        'status', CASE WHEN v_is_expired THEN 'expired' ELSE v_lic.status END,
        'is_expired', v_is_expired,
        'is_locked', v_is_locked,
        'trial_already_used', (v_trial_used_account OR v_trial_used_device),
        'trial_eligible', v_trial_eligible,
        'offline_grace_hours', v_grace_hours,
        'last_verified_unix', v_now_unix,
        'grace_until_unix', v_now_unix + (v_grace_hours * 3600),
        'can_unbind', v_can_unbind,
        'max_unbinds_30d', v_max_unbinds,
        'unbinds_used_30d', v_unbind_used,
        'unbinds_remaining_30d', v_unbind_rem,
        'lock_reason', CASE
            WHEN v_device_conflict THEN v_conflict_msg
            WHEN v_is_expired AND v_lic.tier_slug = 'trial' THEN format('Masa uji coba Trial %s Hari telah berakhir.', COALESCE(v_lic.duration_days, 3))
            WHEN v_is_expired THEN 'Masa berlaku lisensi telah habis. Perpanjang Pro untuk lanjut.'
            WHEN v_lic.status = 'suspended' THEN 'Lisensi dibekukan sementara oleh administrator.'
            WHEN v_lic.status = 'revoked' THEN 'Lisensi telah dicabut.'
            ELSE NULL
        END,
        'max_devices', v_lic.max_devices,
        'active_device_count', v_active_count,
        'effective_features', CASE WHEN v_is_locked THEN '[]'::jsonb ELSE v_lic.features END,
        'configured_features', v_lic.features,
        'devices', v_devices
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.user_login_and_bind_app_license(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.user_claim_wdortho_trial(
    p_username TEXT,
    p_password TEXT,
    p_device_id TEXT,
    p_device_name TEXT DEFAULT 'Windows PC'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
    RETURN public.user_login_and_bind_app_license(p_username, p_password, 'wdortho', p_device_id, p_device_name, TRUE);
END;
$$;

GRANT EXECUTE ON FUNCTION public.user_claim_wdortho_trial(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.user_list_my_licenses(
    p_username TEXT,
    p_password TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_user JSONB;
    v_username TEXT;
    v_full_name TEXT;
    v_contact TEXT;
    v_apps JSONB;
    v_tiers JSONB;
    v_licenses JSONB;
BEGIN
    v_user := public._wan_verify_user_login_json(p_username, p_password);
    v_username := LOWER(trim(COALESCE(v_user->>'username', p_username)));
    v_full_name := COALESCE(NULLIF(trim(v_user->>'full_name'), ''), v_username);
    v_contact := COALESCE(trim(v_user->>'contact_info'), '');

    PERFORM public._wan_sync_expired_licenses();

    SELECT COALESCE(jsonb_agg(to_jsonb(a) ORDER BY a.created_at ASC), '[]'::jsonb)
    INTO v_apps
    FROM public.license_applications a;

    SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.app_slug ASC, t.sort_order ASC), '[]'::jsonb)
    INTO v_tiers
    FROM public.license_tiers t;

    SELECT COALESCE(jsonb_agg(
        to_jsonb(l) || jsonb_build_object(
            'app_name', COALESCE(a.app_name, l.app_slug),
            'is_expired', ((l.status = 'expired') OR (l.expires_at IS NOT NULL AND l.expires_at <= NOW())),
            'is_locked', (l.status <> 'active' OR (l.expires_at IS NOT NULL AND l.expires_at <= NOW())),
            'offline_grace_hours', CASE WHEN LOWER(l.tier_slug) = 'trial' THEN 24 ELSE 168 END,
            'max_unbinds_30d', CASE WHEN LOWER(l.tier_slug) = 'trial' THEN 0 ELSE 3 END,
            'unbinds_used_30d', CASE
                WHEN LOWER(l.tier_slug) = 'trial' THEN 0
                ELSE (
                    SELECT COUNT(*)::int
                    FROM public.license_audit_logs lg
                    WHERE lg.action_type = 'USER_UNBIND_DEVICE'
                      AND (LOWER(lg.actor_username) = v_username OR lg.license_key = l.license_key)
                      AND lg.created_at >= NOW() - INTERVAL '30 days'
                )
            END,
            'unbinds_remaining_30d', CASE
                WHEN LOWER(l.tier_slug) = 'trial' THEN 0
                ELSE GREATEST(0, 3 - (
                    SELECT COUNT(*)::int
                    FROM public.license_audit_logs lg
                    WHERE lg.action_type = 'USER_UNBIND_DEVICE'
                      AND (LOWER(lg.actor_username) = v_username OR lg.license_key = l.license_key)
                      AND lg.created_at >= NOW() - INTERVAL '30 days'
                ))
            END,
            'can_unbind', (
                LOWER(l.tier_slug) <> 'trial'
                AND (
                    SELECT COUNT(*)::int
                    FROM public.license_audit_logs lg
                    WHERE lg.action_type = 'USER_UNBIND_DEVICE'
                      AND (LOWER(lg.actor_username) = v_username OR lg.license_key = l.license_key)
                      AND lg.created_at >= NOW() - INTERVAL '30 days'
                ) < 3
            ),
            'effective_features', CASE
                WHEN l.status <> 'active' OR (l.expires_at IS NOT NULL AND l.expires_at <= NOW()) THEN '[]'::jsonb
                ELSE l.features
            END,
            'devices', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                    'id', d.id,
                    'license_id', d.license_id,
                    'device_id', d.device_id,
                    'device_name', d.device_name,
                    'platform', d.platform,
                    'first_activated_at', d.first_activated_at,
                    'last_seen_at', d.last_seen_at,
                    'status', d.status
                ) ORDER BY d.first_activated_at ASC)
                FROM public.license_devices d
                WHERE d.license_id = l.id AND d.status = 'active'
            ), '[]'::jsonb)
        )
        ORDER BY l.created_at DESC
    ), '[]'::jsonb)
    INTO v_licenses
    FROM public.licenses l
    LEFT JOIN public.license_applications a ON a.app_slug = l.app_slug
    WHERE l.status <> 'deleted'
      AND (
          LOWER(COALESCE(l.account_username, '')) = v_username
          OR LOWER(COALESCE(l.organization, '')) = '@' || v_username
          OR LOWER(COALESCE(l.organization, '')) = v_username
          OR LOWER(COALESCE(l.customer_contact, '')) = v_username
          OR LOWER(COALESCE(l.customer_contact, '')) = '@' || v_username
          OR (v_contact <> '' AND LOWER(COALESCE(l.customer_contact, '')) = LOWER(v_contact))
          OR LOWER(COALESCE(l.customer_name, '')) = v_username
      );

    RETURN jsonb_build_object(
        'success', true,
        'username', v_username,
        'full_name', v_full_name,
        'contact_info', v_contact,
        'applications', v_apps,
        'tiers', v_tiers,
        'licenses', v_licenses
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.user_list_my_licenses(TEXT, TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.user_unbind_my_device(
    p_username TEXT,
    p_password TEXT,
    p_license_id UUID,
    p_device_id TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_user JSONB;
    v_username TEXT;
    v_contact TEXT;
    v_role TEXT;
    v_clean_dev TEXT := UPPER(REGEXP_REPLACE(COALESCE(p_device_id, ''), '[^0-9A-Za-z\-]', '', 'g'));
    v_lic RECORD;
    v_is_owner_match BOOLEAN := FALSE;
    v_unbind_count INTEGER := 0;
    v_is_admin BOOLEAN := FALSE;
BEGIN
    v_user := public._wan_verify_user_login_json(p_username, p_password);
    v_username := LOWER(trim(COALESCE(v_user->>'username', p_username)));
    v_contact := COALESCE(trim(v_user->>'contact_info'), '');
    v_role := LOWER(COALESCE(v_user->>'role', 'user'));
    v_is_admin := (v_username = 'rwandaz' OR v_role IN ('owner', 'superadmin', 'admin'));

    SELECT * INTO v_lic FROM public.licenses WHERE id = p_license_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Data lisensi tidak ditemukan.';
    END IF;

    v_is_owner_match := (
        LOWER(COALESCE(v_lic.account_username, '')) = v_username
        OR LOWER(COALESCE(v_lic.organization, '')) = '@' || v_username
        OR LOWER(COALESCE(v_lic.organization, '')) = v_username
        OR LOWER(COALESCE(v_lic.customer_contact, '')) = v_username
        OR (v_contact <> '' AND LOWER(COALESCE(v_lic.customer_contact, '')) = LOWER(v_contact))
        OR v_is_admin
    );

    IF NOT v_is_owner_match THEN
        RAISE EXCEPTION 'Lisensi ini bukan milik akun Anda.';
    END IF;

    IF LOWER(COALESCE(v_lic.tier_slug, '')) = 'trial' AND NOT v_is_admin THEN
        RAISE EXCEPTION 'Paket Trial terkunci permanen pada perangkat pertama dan tidak dapat dilepas.';
    END IF;

    IF NOT v_is_admin THEN
        SELECT COUNT(*)::int INTO v_unbind_count
        FROM public.license_audit_logs lg
        WHERE lg.action_type = 'USER_UNBIND_DEVICE'
          AND (LOWER(lg.actor_username) = v_username OR lg.license_key = v_lic.license_key)
          AND lg.created_at >= NOW() - INTERVAL '30 days';

        IF v_unbind_count >= 3 THEN
            RAISE EXCEPTION 'Batas pindah perangkat tercapai (maks. 3x dalam 30 hari).';
        END IF;
    END IF;

    UPDATE public.license_devices
    SET status = 'released',
        last_seen_at = NOW()
    WHERE license_id = p_license_id
      AND UPPER(device_id) = v_clean_dev
      AND status = 'active';

    INSERT INTO public.license_audit_logs (actor_username, actor_role, action_type, license_key, app_slug, summary, meta)
    VALUES (
        v_username,
        v_role,
        'USER_UNBIND_DEVICE',
        v_lic.license_key,
        v_lic.app_slug,
        format('Akun @%s melepas perangkat %s dari lisensi %s', v_username, v_clean_dev, v_lic.license_key),
        jsonb_build_object('device_id', v_clean_dev)
    );

    RETURN public.user_list_my_licenses(p_username, p_password);
END;
$$;

GRANT EXECUTE ON FUNCTION public.user_unbind_my_device(TEXT, TEXT, UUID, TEXT) TO anon, authenticated;

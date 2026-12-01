-- ============================================================================
-- WANDRONE PORTAL TERPADU: SINKRONISASI IDENTITAS AKUN <-> LISENSI
-- Jalankan skrip ini di Supabase SQL Editor untuk menjaga keterkaitan otomatis
-- antara tabel public.forum_users dan public.licenses saat pengguna mengubah
-- username, nama lengkap, atau kontak WhatsApp.
-- ============================================================================

CREATE OR REPLACE FUNCTION public._wan_sync_licenses_on_user_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_old JSONB := to_jsonb(OLD);
    v_new JSONB := to_jsonb(NEW);
    v_old_user TEXT := LOWER(TRIM(COALESCE(v_old->>'username', '')));
    v_new_user TEXT := TRIM(COALESCE(v_new->>'username', ''));
    v_old_name TEXT := LOWER(TRIM(COALESCE(v_old->>'full_name', v_old->>'name', '')));
    v_new_name TEXT := TRIM(COALESCE(v_new->>'full_name', v_new->>'name', ''));
    v_old_contact TEXT := LOWER(TRIM(COALESCE(v_old->>'contact', '')));
    v_new_contact TEXT := TRIM(COALESCE(v_new->>'contact', ''));
BEGIN
    IF to_regclass('public.licenses') IS NULL THEN
        RETURN NEW;
    END IF;

    -- 1. Sinkronkan perubahan username ke account_username & organization
    IF v_old_user <> '' AND LOWER(v_new_user) <> '' AND v_old_user IS DISTINCT FROM LOWER(v_new_user) THEN
        UPDATE public.licenses
        SET
            account_username = v_new_user,
            organization = CASE
                WHEN LOWER(TRIM(COALESCE(organization, ''))) = v_old_user THEN v_new_user
                ELSE organization
            END,
            updated_at = NOW()
        WHERE LOWER(TRIM(COALESCE(account_username, ''))) = v_old_user
           OR LOWER(TRIM(COALESCE(organization, ''))) = v_old_user;
    END IF;

    -- 2. Sinkronkan perubahan kontak atau nama lengkap pada lisensi yang terhubung
    IF (v_old_contact <> '' AND v_new_contact <> '' AND v_old_contact IS DISTINCT FROM LOWER(v_new_contact))
       OR (v_old_name <> '' AND v_new_name <> '' AND v_old_name IS DISTINCT FROM LOWER(v_new_name)) THEN
        UPDATE public.licenses
        SET
            customer_contact = CASE
                WHEN v_old_contact <> '' AND v_new_contact <> '' AND LOWER(TRIM(COALESCE(customer_contact, ''))) = v_old_contact
                THEN v_new_contact
                ELSE customer_contact
            END,
            customer_name = CASE
                WHEN v_old_name <> '' AND v_new_name <> '' AND LOWER(TRIM(COALESCE(customer_name, ''))) = v_old_name
                THEN v_new_name
                ELSE customer_name
            END,
            updated_at = NOW()
        WHERE (v_new_user <> '' AND LOWER(TRIM(COALESCE(account_username, ''))) = LOWER(v_new_user))
           OR (v_old_user <> '' AND LOWER(TRIM(COALESCE(account_username, ''))) = v_old_user)
           OR (v_old_user <> '' AND LOWER(TRIM(COALESCE(organization, ''))) = v_old_user);
    END IF;

    RETURN NEW;
END;
$$;

DO $$
BEGIN
    IF to_regclass('public.forum_users') IS NOT NULL THEN
        DROP TRIGGER IF EXISTS trg_wan_sync_licenses_on_user_update ON public.forum_users;
        CREATE TRIGGER trg_wan_sync_licenses_on_user_update
            AFTER UPDATE ON public.forum_users
            FOR EACH ROW
            EXECUTE FUNCTION public._wan_sync_licenses_on_user_update();
    END IF;
END;
$$;

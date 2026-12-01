-- ============================================================================
-- WANDRONE ACCOUNT <-> LICENSE IDENTITY AUTO-SYNC
-- ============================================================================
-- Menjaga keterikatan lisensi pada tabel public.licenses tetap sinkron
-- apabila pengguna mengubah username, nama lengkap, atau kontak di Profil
-- (baik dari halaman Forum maupun dari halaman Lisensi WanDrone).
-- Aman dijalankan berulang kali (Idempotent).
-- ============================================================================

CREATE OR REPLACE FUNCTION public._wan_sync_licenses_on_user_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_old_u TEXT := LOWER(trim(COALESCE(OLD.username, '')));
    v_new_u TEXT := LOWER(trim(COALESCE(NEW.username, '')));
    v_old_c TEXT := LOWER(trim(COALESCE(OLD.contact_info, '')));
    v_new_c TEXT := trim(COALESCE(NEW.contact_info, ''));
    v_new_n TEXT := trim(COALESCE(NEW.full_name, ''));
BEGIN
    IF to_regclass('public.licenses') IS NULL THEN
        RETURN NEW;
    END IF;

    IF v_old_u = '' OR v_new_u = '' THEN
        RETURN NEW;
    END IF;

    IF v_old_u IS DISTINCT FROM v_new_u
       OR v_old_c IS DISTINCT FROM LOWER(v_new_c)
       OR COALESCE(OLD.full_name, '') IS DISTINCT FROM v_new_n THEN

        UPDATE public.licenses
        SET
            account_username = v_new_u,
            organization = CASE
                WHEN LOWER(COALESCE(organization, '')) IN ('@' || v_old_u, v_old_u) OR LOWER(COALESCE(account_username, '')) = v_old_u
                    THEN '@' || v_new_u
                ELSE organization
            END,
            customer_name = CASE
                WHEN v_new_n <> '' AND (LOWER(COALESCE(account_username, '')) = v_old_u OR LOWER(COALESCE(organization, '')) = '@' || v_old_u)
                    THEN v_new_n
                ELSE customer_name
            END,
            customer_contact = CASE
                WHEN v_new_c <> '' AND (LOWER(COALESCE(account_username, '')) = v_old_u OR (v_old_c <> '' AND LOWER(COALESCE(customer_contact, '')) = v_old_c))
                    THEN v_new_c
                ELSE customer_contact
            END,
            updated_at = NOW()
        WHERE LOWER(COALESCE(account_username, '')) = v_old_u
           OR LOWER(COALESCE(organization, '')) = '@' || v_old_u
           OR LOWER(COALESCE(organization, '')) = v_old_u
           OR LOWER(COALESCE(customer_contact, '')) = '@' || v_old_u
           OR (v_old_c <> '' AND LOWER(COALESCE(customer_contact, '')) = v_old_c);
    END IF;

    RETURN NEW;
END;
$$;

DO $$
BEGIN
    IF to_regclass('public.forum_users') IS NOT NULL THEN
        DROP TRIGGER IF EXISTS trg_wan_sync_licenses_on_user_update ON public.forum_users;
        CREATE TRIGGER trg_wan_sync_licenses_on_user_update
            AFTER UPDATE OF username, full_name, contact_info
            ON public.forum_users
            FOR EACH ROW
            EXECUTE FUNCTION public._wan_sync_licenses_on_user_update();
    END IF;
END;
$$;

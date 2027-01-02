-- Migration 011: Vendor profile and service editing. Depends on 002, 009 and 010.
-- Review live policies before applying: 009 also permits vendors.review.
BEGIN;

-- TRUNCATE bypasses RLS and would let application roles empty entire tables.
REVOKE TRUNCATE ON TABLE
    public.users,
    public.vendors,
    public.vendor_services
FROM anon, authenticated;

-- Stop on unexpected effective writes, including inherited column grants.
-- Leave other existing permissions intact for the owning module to review.
DO $$
DECLARE
    target REGCLASS;
BEGIN
    FOREACH target IN ARRAY ARRAY[
        'public.users'::REGCLASS,
        'public.vendors'::REGCLASS,
        'public.vendor_services'::REGCLASS
    ] LOOP
        IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = target) THEN
            RAISE EXCEPTION 'RLS is disabled on %', target;
        END IF;

        -- Direct revocation can leave access through PUBLIC or inherited roles.
        IF has_table_privilege('anon', target, 'TRUNCATE')
           OR has_table_privilege('authenticated', target, 'TRUNCATE') THEN
            RAISE EXCEPTION 'Application role retains TRUNCATE on %. Review PUBLIC and inherited grants.', target;
        END IF;

        IF has_any_column_privilege('authenticated', target, 'INSERT, UPDATE')
           OR has_table_privilege('authenticated', target, 'DELETE') THEN
            RAISE EXCEPTION 'Review existing authenticated write privileges on %', target;
        END IF;
    END LOOP;
END;
$$;

GRANT UPDATE (full_name)
    ON TABLE public.users TO authenticated;

-- Existing services retain NULL. A supplied duration needs a non-space character.
ALTER TABLE public.vendor_services
    ADD COLUMN duration VARCHAR(80),
    ADD CONSTRAINT chk_vendor_services_duration_nonblank
        CHECK (duration IS NULL OR duration ~ '[^[:space:]]');

-- The ALTER lock keeps the duplicate check and index build consistent.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.vendor_services
        WHERE is_active = TRUE
        GROUP BY vendor_id, LOWER(TRIM(service_name))
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Duplicate active service names found. Review before retrying.';
    END IF;
END;
$$;

CREATE UNIQUE INDEX uq_vendor_services_active_name
    ON public.vendor_services (vendor_id, LOWER(TRIM(service_name)))
    WHERE is_active = TRUE;

-- RLS controls rows. Keep verification and shared identity fields protected.
GRANT UPDATE (business_name, category_id, district, description)
    ON TABLE public.vendors TO authenticated;

-- Ownership is checked on creation and cannot be reassigned by UPDATE.
-- Deactivate services through is_active to preserve historical references.
GRANT INSERT (vendor_id, service_name, duration, base_price),
      UPDATE (service_name, duration, base_price, is_active)
    ON TABLE public.vendor_services TO authenticated;

COMMIT;

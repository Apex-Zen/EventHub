-- Migration 015: Vendor Diary slots. Requires migrations 002 and 009.
-- Keep one record per Vendor/date and preserve date-level dashboard reads.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.vendor_availability IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
    app_role text;
    target regclass := 'public.vendor_availability'::regclass;
BEGIN
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = target)
       OR (SELECT count(*) FROM pg_policies
           WHERE schemaname = 'public' AND tablename = 'vendor_availability'
             AND policyname IN ('vendor_availability_manage_own', 'vendor_availability_select')) <> 2
    THEN
        RAISE EXCEPTION 'Expected Diary RLS protection is missing. Review migration 009.';
    END IF;

    FOREACH app_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF has_any_column_privilege(app_role, target, 'SELECT, INSERT, UPDATE')
           OR has_table_privilege(app_role, target, 'DELETE') THEN
            RAISE EXCEPTION 'Unexpected effective Diary read or write access for %. Review table, column and inherited grants.', app_role;
        END IF;
        IF NOT has_table_privilege(app_role, target, 'TRUNCATE') THEN
            RAISE EXCEPTION 'Diary TRUNCATE baseline changed for %. Review grants before applying 015.', app_role;
        END IF;
    END LOOP;
END;
$$;

REVOKE TRUNCATE ON TABLE public.vendor_availability FROM anon, authenticated;

ALTER TABLE public.vendor_availability
    ADD COLUMN day_blocked boolean NOT NULL DEFAULT false,
    ADD COLUMN night_blocked boolean NOT NULL DEFAULT false,
    ADD COLUMN block_reason text,
    -- An unavailable date without flags belongs to another workflow.
    ADD CONSTRAINT chk_diary_manual_status CHECK (
        NOT (day_blocked OR night_blocked) OR availability_status = 'unavailable'
    ),
    ADD CONSTRAINT chk_diary_block_reason CHECK (
        block_reason IS NULL OR (
            (day_blocked OR night_blocked)
            AND char_length(block_reason) <= 500
            AND block_reason ~ '[^[:space:]]'
        )
    );

-- Monthly reads filter by vendor_id and an available_date range under existing RLS.
GRANT SELECT (availability_id, vendor_id, available_date, availability_status,
              day_blocked, night_blocked, block_reason)
ON TABLE public.vendor_availability TO authenticated;

CREATE FUNCTION public.vendor_block_slots(
    p_date date, p_day boolean, p_night boolean, p_reason text DEFAULT NULL
) RETURNS public.vendor_availability
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_vendor_id();
    reason text;
    result public.vendor_availability;
BEGIN
    IF owner_id IS NULL OR auth.uid() IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.auth_user_id = auth.uid() AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;
    IF p_date IS NULL OR NOT isfinite(p_date) OR p_day IS NULL OR p_night IS NULL
       OR NOT (p_day OR p_night) THEN
        RAISE EXCEPTION 'Select a valid date and at least one slot' USING ERRCODE = '22023';
    END IF;
    reason := nullif(regexp_replace(p_reason, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
    IF char_length(reason) > 500 THEN
        RAISE EXCEPTION 'Reason exceeds 500 characters' USING ERRCODE = '22023';
    END IF;

    -- The unique key serializes competing inserts. Recheck the locked row
    -- before merging slots, rejecting the entire request on any overlap.
    INSERT INTO public.vendor_availability AS a
        (vendor_id, available_date, availability_status, day_blocked, night_blocked, block_reason)
    VALUES (owner_id, p_date, 'unavailable', p_day, p_night, reason)
    ON CONFLICT ON CONSTRAINT uq_vendor_availability_date DO UPDATE
    SET day_blocked = a.day_blocked OR p_day,
        night_blocked = a.night_blocked OR p_night,
        availability_status = 'unavailable',
        block_reason = coalesce(reason, a.block_reason)
    WHERE (a.availability_status = 'available'
           OR (a.availability_status = 'unavailable' AND (a.day_blocked OR a.night_blocked)))
      AND NOT (a.day_blocked AND p_day)
      AND NOT (a.night_blocked AND p_night)
    RETURNING * INTO result;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Date protected or requested slot already blocked' USING ERRCODE = 'PT409';
    END IF;
    RETURN result;
END;
$$;

CREATE FUNCTION public.vendor_unblock_slot(p_date date, p_slot text)
RETURNS public.vendor_availability
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_vendor_id();
    result public.vendor_availability;
BEGIN
    IF owner_id IS NULL OR auth.uid() IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.auth_user_id = auth.uid() AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;
    IF p_date IS NULL OR NOT isfinite(p_date) OR p_slot IS NULL OR p_slot NOT IN ('Day', 'Night') THEN
        RAISE EXCEPTION 'Select a valid date and one Day or Night slot' USING ERRCODE = '22023';
    END IF;

    -- SET expressions read the old row. Only a two-slot block leaves a slot behind.
    UPDATE public.vendor_availability AS a
    SET day_blocked = a.day_blocked AND p_slot <> 'Day',
        night_blocked = a.night_blocked AND p_slot <> 'Night',
        availability_status = CASE WHEN a.day_blocked AND a.night_blocked
                                   THEN 'unavailable' ELSE 'available' END,
        block_reason = CASE WHEN a.day_blocked AND a.night_blocked THEN a.block_reason END
    WHERE a.vendor_id = owner_id AND a.available_date = p_date
      AND a.availability_status = 'unavailable'
      AND ((p_slot = 'Day' AND a.day_blocked) OR (p_slot = 'Night' AND a.night_blocked))
    RETURNING * INTO result;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No matching manual block' USING ERRCODE = 'PT409';
    END IF;
    RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_block_slots(date, boolean, boolean, text),
    public.vendor_unblock_slot(date, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_block_slots(date, boolean, boolean, text),
    public.vendor_unblock_slot(date, text) TO authenticated;

DO $$
DECLARE
    app_role text;
    target regclass := 'public.vendor_availability'::regclass;
    rpc regprocedure;
BEGIN
    FOREACH app_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF has_table_privilege(app_role, target, 'TRUNCATE, DELETE')
           OR has_any_column_privilege(app_role, target, 'INSERT, UPDATE') THEN
            RAISE EXCEPTION 'Unexpected effective Diary writes for %. Review inherited and PUBLIC privileges.', app_role;
        END IF;
    END LOOP;
    IF has_any_column_privilege('anon', target, 'SELECT')
       OR has_table_privilege('authenticated', target, 'SELECT')
       OR EXISTS (
           SELECT 1 FROM pg_attribute
           WHERE attrelid = target AND attnum > 0 AND NOT attisdropped
             AND NOT has_column_privilege('authenticated', target, attnum, 'SELECT')
       ) THEN
        RAISE EXCEPTION 'Unexpected Diary SELECT privileges';
    END IF;
    FOREACH rpc IN ARRAY ARRAY[
        'public.vendor_block_slots(date,boolean,boolean,text)'::regprocedure,
        'public.vendor_unblock_slot(date,text)'::regprocedure
    ] LOOP
        IF has_function_privilege('anon', rpc, 'EXECUTE')
           OR has_function_privilege('service_role', rpc, 'EXECUTE')
           OR NOT has_function_privilege('authenticated', rpc, 'EXECUTE')
           OR EXISTS (
               SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) acl
               WHERE p.oid = rpc AND acl.grantee NOT IN (p.proowner, 'authenticated'::regrole)
           ) THEN
            RAISE EXCEPTION 'Unexpected Diary function privileges on %', rpc;
        END IF;
    END LOOP;
END;
$$;

COMMIT;

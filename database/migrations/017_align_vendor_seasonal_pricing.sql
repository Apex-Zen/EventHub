-- 017: Seasonal percentages on the existing pricing_rules table (002, 009).
-- SQLSTATE 42501: account denied; 22023: invalid input; PT404: missing/foreign
-- rule; PT409: duplicate adjustment or unavailable service.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.pricing_rules
    ALTER COLUMN service_id DROP NOT NULL,
    ALTER COLUMN price DROP NOT NULL,
    ADD COLUMN rule_name varchar(200),
    ADD COLUMN start_date date,
    ADD COLUMN end_date date,
    -- Check precision before rounding. A numeric(p,s) column would round on input.
    ADD COLUMN adjustment_percent numeric,
    ADD COLUMN enabled boolean,
    ADD CONSTRAINT chk_pricing_rule_shape CHECK (
        CASE WHEN pricing_type IN ('seasonal_increase', 'seasonal_decrease') THEN
            price IS NULL
            AND rule_name IS NOT NULL AND rule_name ~ '[^[:space:]]'
            AND start_date IS NOT NULL AND end_date IS NOT NULL
            AND isfinite(start_date) AND isfinite(end_date) AND start_date <= end_date
            AND adjustment_percent IS NOT NULL
            AND adjustment_percent > 0 AND adjustment_percent <= 999999.99
            AND adjustment_percent = trunc(adjustment_percent, 2)
            AND (pricing_type <> 'seasonal_decrease' OR adjustment_percent <= 100)
            AND enabled IS NOT NULL
        ELSE
            -- Existing nonnegative monetary price check and both FKs remain in force.
            service_id IS NOT NULL AND price IS NOT NULL
            AND rule_name IS NULL AND start_date IS NULL AND end_date IS NULL
            AND adjustment_percent IS NULL AND enabled IS NULL
        END
    );

COMMENT ON COLUMN public.pricing_rules.adjustment_percent IS
    'Positive percentage points for inclusive seasonal dates. NULL service_id means all services of this vendor.';

-- Match the form's duplicate key, independent of display name and paused state.
-- Separate partial indexes also protect concurrent inserts with NULL service_id.
CREATE UNIQUE INDEX uq_seasonal_service_rule ON public.pricing_rules
    (vendor_id, service_id, start_date, end_date, pricing_type, adjustment_percent)
    WHERE service_id IS NOT NULL AND pricing_type IN ('seasonal_increase', 'seasonal_decrease');

CREATE UNIQUE INDEX uq_seasonal_all_services_rule ON public.pricing_rules
    (vendor_id, start_date, end_date, pricing_type, adjustment_percent)
    WHERE service_id IS NULL AND pricing_type IN ('seasonal_increase', 'seasonal_decrease');

REVOKE TRUNCATE ON TABLE public.pricing_rules FROM anon, authenticated;

CREATE FUNCTION public.vendor_pricing_rules()
RETURNS TABLE (
    pricing_rule_id uuid, rule_name text, service_id uuid, service_name text,
    service_active boolean, start_date date, end_date date, direction text,
    adjustment_percent numeric, enabled boolean
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_vendor_id();
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.auth_user_id = auth.uid() AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;

    -- Keep paused and inactive-service rules visible. All Services has no service metadata.
    RETURN QUERY
    SELECT r.pricing_rule_id, r.rule_name::text, r.service_id, s.service_name::text,
           s.is_active, r.start_date, r.end_date,
           CASE r.pricing_type WHEN 'seasonal_increase' THEN 'increase' ELSE 'decrease' END,
           r.adjustment_percent, r.enabled
    FROM public.pricing_rules r
    LEFT JOIN public.vendor_services s ON s.service_id = r.service_id AND s.vendor_id = r.vendor_id
    WHERE r.vendor_id = owner_id
      AND r.pricing_type IN ('seasonal_increase', 'seasonal_decrease')
      AND (r.service_id IS NULL OR s.service_id IS NOT NULL)
    ORDER BY r.start_date, r.end_date, r.pricing_rule_id;
END;
$$;

CREATE FUNCTION public.vendor_create_pricing_rule(
    p_rule_name text, p_service_id uuid, p_start_date date, p_end_date date,
    p_direction text, p_adjustment_percent numeric
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_vendor_id();
    clean_name text := regexp_replace(p_rule_name, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    new_id uuid;
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.auth_user_id = auth.uid() AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;

    IF clean_name IS NULL OR char_length(clean_name) NOT BETWEEN 1 AND 200
       OR p_start_date IS NULL OR p_end_date IS NULL
       OR NOT isfinite(p_start_date) OR NOT isfinite(p_end_date) OR p_start_date > p_end_date
       OR p_direction IS NULL OR p_direction NOT IN ('increase', 'decrease')
       OR p_adjustment_percent IS NULL OR p_adjustment_percent <= 0
       OR p_adjustment_percent > 999999.99
       OR p_adjustment_percent <> trunc(p_adjustment_percent, 2)
       OR (p_direction = 'decrease' AND p_adjustment_percent > 100) THEN
        RAISE EXCEPTION 'Invalid seasonal pricing rule' USING ERRCODE = '22023';
    END IF;

    -- Hold activity and ownership stable through insertion.
    IF p_service_id IS NOT NULL THEN
        PERFORM 1 FROM public.vendor_services s
        WHERE s.vendor_id = owner_id AND s.service_id = p_service_id AND s.is_active
        FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Service unavailable' USING ERRCODE = 'PT409';
        END IF;
    END IF;

    INSERT INTO public.pricing_rules (
        vendor_id, service_id, pricing_type, rule_name, start_date, end_date, adjustment_percent, enabled
    ) VALUES (
        owner_id, p_service_id, 'seasonal_' || p_direction, clean_name,
        p_start_date, p_end_date, p_adjustment_percent, true
    )
    ON CONFLICT DO NOTHING
    RETURNING pricing_rule_id INTO new_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Seasonal rule already exists' USING ERRCODE = 'PT409';
    END IF;
    RETURN new_id;
END;
$$;

CREATE FUNCTION public.vendor_set_pricing_rule_enabled(p_pricing_rule_id uuid, p_enabled boolean)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_vendor_id();
    target_service uuid;
    saved_enabled boolean;
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.auth_user_id = auth.uid() AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;

    IF p_pricing_rule_id IS NULL OR p_enabled IS NULL THEN
        RAISE EXCEPTION 'Rule ID and enabled state required' USING ERRCODE = '22023';
    END IF;

    SELECT r.service_id INTO target_service FROM public.pricing_rules r
    WHERE r.vendor_id = owner_id AND r.pricing_rule_id = p_pricing_rule_id
      AND r.pricing_type IN ('seasonal_increase', 'seasonal_decrease')
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pricing rule not found' USING ERRCODE = 'PT404';
    END IF;

    -- Pausing is always allowed. Deleting a service cascades its rules under 002.
    IF p_enabled AND target_service IS NOT NULL THEN
        PERFORM 1 FROM public.vendor_services s
        WHERE s.vendor_id = owner_id AND s.service_id = target_service AND s.is_active
        FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Service unavailable' USING ERRCODE = 'PT409';
        END IF;
    END IF;

    UPDATE public.pricing_rules AS r SET enabled = p_enabled
    WHERE r.vendor_id = owner_id AND r.pricing_rule_id = p_pricing_rule_id
    RETURNING r.enabled INTO saved_enabled;
    RETURN saved_enabled;
END;
$$;

REVOKE ALL ON FUNCTION
    public.vendor_pricing_rules(),
    public.vendor_create_pricing_rule(text, uuid, date, date, text, numeric),
    public.vendor_set_pricing_rule_enabled(uuid, boolean)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.vendor_pricing_rules(),
    public.vendor_create_pricing_rule(text, uuid, date, date, text, numeric),
    public.vendor_set_pricing_rule_enabled(uuid, boolean)
TO authenticated;

-- Fail closed if effective permissions or required RLS differ from the expected baseline.
DO $$
DECLARE
    app_role text;
    rpc regprocedure;
    target regclass := 'public.pricing_rules'::regclass;
BEGIN
    IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = target)
       OR (SELECT count(*) FROM pg_catalog.pg_policies
           WHERE schemaname = 'public' AND tablename = 'pricing_rules'
             AND policyname IN ('pricing_rules_select', 'pricing_rules_manage_own')) <> 2 THEN
        RAISE EXCEPTION 'Expected pricing RLS missing. Check migration 009.';
    END IF;
    FOREACH app_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF has_table_privilege(app_role, target, 'TRUNCATE, DELETE')
           OR has_any_column_privilege(app_role, target, 'SELECT, INSERT, UPDATE') THEN
            RAISE EXCEPTION 'Unexpected direct pricing access for %', app_role;
        END IF;
    END LOOP;
    FOREACH rpc IN ARRAY ARRAY[
        'public.vendor_pricing_rules()'::regprocedure,
        'public.vendor_create_pricing_rule(text, uuid, date, date, text, numeric)'::regprocedure,
        'public.vendor_set_pricing_rule_enabled(uuid, boolean)'::regprocedure
    ] LOOP
        IF has_function_privilege('anon', rpc, 'EXECUTE')
           OR has_function_privilege('service_role', rpc, 'EXECUTE')
           OR NOT has_function_privilege('authenticated', rpc, 'EXECUTE')
           OR EXISTS (
               SELECT 1 FROM pg_catalog.pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
               WHERE p.oid = rpc AND a.grantee NOT IN (p.proowner, 'authenticated'::regrole)
           ) THEN
            RAISE EXCEPTION 'Unexpected execution privileges on %', rpc;
        END IF;
    END LOOP;
END;
$$;

COMMIT;

-- 022: Edit or physically delete an owned seasonal rule. Requires 017.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE FUNCTION public.vendor_update_pricing_rule(
    p_pricing_rule_id uuid, p_rule_name text, p_service_id uuid, p_start_date date, p_end_date date,
    p_direction text, p_adjustment_percent numeric
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_vendor_id();
    clean_name text := regexp_replace(p_rule_name, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    saved_id uuid;
    violated_constraint text;
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.auth_user_id = auth.uid() AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;

    IF p_pricing_rule_id IS NULL THEN
        RAISE EXCEPTION 'Rule ID required' USING ERRCODE = '22023';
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

    -- Match Pause/Resume lock order. A waiting edit never writes enabled.
    PERFORM 1 FROM public.pricing_rules r
    WHERE r.vendor_id = owner_id AND r.pricing_rule_id = p_pricing_rule_id
      AND r.pricing_type IN ('seasonal_increase', 'seasonal_decrease')
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pricing rule not found' USING ERRCODE = 'PT404';
    END IF;

    -- Hold activity and ownership stable through the update.
    IF p_service_id IS NOT NULL THEN
        PERFORM 1 FROM public.vendor_services s
        WHERE s.vendor_id = owner_id AND s.service_id = p_service_id AND s.is_active
        FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Service unavailable' USING ERRCODE = 'PT409';
        END IF;
    END IF;

    -- The partial indexes arbitrate concurrent duplicates in either scope.
    BEGIN
        UPDATE public.pricing_rules AS r
        SET rule_name = clean_name,
            service_id = p_service_id,
            start_date = p_start_date,
            end_date = p_end_date,
            pricing_type = 'seasonal_' || p_direction,
            adjustment_percent = p_adjustment_percent
        WHERE r.vendor_id = owner_id AND r.pricing_rule_id = p_pricing_rule_id
          AND r.pricing_type IN ('seasonal_increase', 'seasonal_decrease')
        RETURNING r.pricing_rule_id INTO saved_id;
    EXCEPTION WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS violated_constraint = CONSTRAINT_NAME;
        IF violated_constraint IN ('uq_seasonal_service_rule', 'uq_seasonal_all_services_rule') THEN
            RAISE EXCEPTION 'Seasonal rule already exists' USING ERRCODE = 'PT409';
        END IF;
        RAISE;
    END;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pricing rule not found' USING ERRCODE = 'PT404';
    END IF;

    RETURN saved_id;
END;
$$;

CREATE FUNCTION public.vendor_delete_pricing_rule(p_pricing_rule_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    owner_id uuid := public.current_vendor_id();
    deleted_id uuid;
BEGIN
    IF auth.uid() IS NULL OR owner_id IS NULL OR public.has_role('vendor') IS NOT TRUE
       OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.auth_user_id = auth.uid() AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;

    IF p_pricing_rule_id IS NULL THEN
        RAISE EXCEPTION 'Rule ID required' USING ERRCODE = '22023';
    END IF;

    -- DELETE locks the target itself. Service activity and rule state are irrelevant.
    DELETE FROM public.pricing_rules AS r
    WHERE r.vendor_id = owner_id AND r.pricing_rule_id = p_pricing_rule_id
      AND r.pricing_type IN ('seasonal_increase', 'seasonal_decrease')
    RETURNING r.pricing_rule_id INTO deleted_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pricing rule not found' USING ERRCODE = 'PT404';
    END IF;

    RETURN deleted_id;
END;
$$;

REVOKE ALL ON FUNCTION
    public.vendor_update_pricing_rule(uuid, text, uuid, date, date, text, numeric),
    public.vendor_delete_pricing_rule(uuid)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.vendor_update_pricing_rule(uuid, text, uuid, date, date, text, numeric),
    public.vendor_delete_pricing_rule(uuid)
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
        'public.vendor_update_pricing_rule(uuid, text, uuid, date, date, text, numeric)'::regprocedure,
        'public.vendor_delete_pricing_rule(uuid)'::regprocedure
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

-- 017 verification. Run before and after deployment to compare policies and grants.
-- Catalog reads only. No application RPCs or data changes.
BEGIN READ ONLY;

-- Expect RLS enabled and both original 009 policies unchanged.
SELECT c.relrowsecurity, p.policyname, p.cmd, p.roles, p.qual, p.with_check
FROM pg_catalog.pg_class c
LEFT JOIN pg_catalog.pg_policies p
    ON p.schemaname = 'public' AND p.tablename = c.relname
WHERE c.oid = 'public.pricing_rules'::regclass
ORDER BY p.policyname;

-- Effective privileges include inherited and column grants. Expect no CRUD for
-- any role below. TRUNCATE should remain only for service_role among these roles.
SELECT app_role,
       has_any_column_privilege(app_role, target, 'SELECT') AS any_select,
       has_any_column_privilege(app_role, target, 'INSERT') AS any_insert,
       has_any_column_privilege(app_role, target, 'UPDATE') AS any_update,
       has_table_privilege(app_role, target, 'DELETE') AS can_delete,
       has_table_privilege(app_role, target, 'TRUNCATE') AS can_truncate
FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS roles(app_role)
CROSS JOIN (SELECT 'public.pricing_rules'::regclass AS target) AS pricing;

-- Vendor remains required. Service and numeric(12,2) price become conditionally
-- required. adjustment_percent uses a check to reject excess decimal precision.
SELECT column_name, data_type, is_nullable, character_maximum_length,
       numeric_precision, numeric_scale, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'pricing_rules'
ORDER BY ordinal_position;

-- Expect both original cascade FKs, price >= 0, primary key and validated shape check.
SELECT conname, convalidated, pg_get_constraintdef(oid) AS definition
FROM pg_catalog.pg_constraint
WHERE conrelid = 'public.pricing_rules'::regclass
ORDER BY conname;

-- Both partial indexes must be unique, valid and ready.
SELECT c.relname, i.indisunique, i.indisvalid, i.indisready, pg_get_indexdef(i.indexrelid)
FROM pg_catalog.pg_index i
JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
WHERE i.indrelid = 'public.pricing_rules'::regclass
  AND c.relname IN ('uq_seasonal_service_rule', 'uq_seasonal_all_services_rule');

-- Expect three installed signatures, SECURITY DEFINER, empty search_path,
-- authenticated execution only (apart from the owner), no PUBLIC or extra grants.
SELECT f.signature, p.oid IS NOT NULL AS installed, pg_get_function_result(p.oid) AS result_type,
       p.prosecdef AS security_definer, 'search_path=""' = ANY(p.proconfig) AS empty_path,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute,
       ARRAY(
           SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END
           FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
           WHERE a.grantee NOT IN (p.proowner, 'authenticated'::regrole)
       ) AS unexpected_grantees
FROM (VALUES
    ('public.vendor_pricing_rules()'),
    ('public.vendor_create_pricing_rule(text, uuid, date, date, text, numeric)'),
    ('public.vendor_set_pricing_rule_enabled(uuid, boolean)')
) AS f(signature)
LEFT JOIN pg_catalog.pg_proc p ON p.oid = to_regprocedure(f.signature);

COMMIT;

-- Manual functional checks on isolated test fixtures only:
-- 1. Reject anonymous, inactive and non-Vendor callers. Two active Vendors see only
--    their own seasonal rules. Missing, monetary and foreign rule IDs yield PT404.
-- 2. Create one same-day 12.25% increase for an owned active service and one
--    All Services 100% decrease. Confirm enabled, inclusive dates and NULL price.
-- 3. Reject blank names, reversed/infinite dates, invalid direction, NULL, zero,
--    negative, NaN, infinite, 0.001 or 1000000 percent, and decreases above 100%.
-- 4. Repeat both scopes with different names or paused state, including concurrent
--    creates. Expect PT409 for duplicates. Distinct overlapping periods are allowed.
-- 5. Pause and resume. Reject foreign/inactive services on create and inactive
--    services on resume. Deletion must cascade, never broaden the scope to all.
-- 6. Confirm unchanged service base prices. Monetary fixtures still require a
--    service and nonnegative price and cannot carry seasonal fields.

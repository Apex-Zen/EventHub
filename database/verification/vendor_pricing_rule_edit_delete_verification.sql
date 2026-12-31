-- 022 verification. Run before and after deployment to compare policies and grants.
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

-- Expect five installed signatures (both new functions return uuid), SECURITY DEFINER, empty search_path,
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
    ('public.vendor_update_pricing_rule(uuid, text, uuid, date, date, text, numeric)'),
    ('public.vendor_delete_pricing_rule(uuid)'),
    ('public.vendor_pricing_rules()'),
    ('public.vendor_create_pricing_rule(text, uuid, date, date, text, numeric)'),
    ('public.vendor_set_pricing_rule_enabled(uuid, boolean)')
) AS f(signature)
LEFT JOIN pg_catalog.pg_proc p ON p.oid = to_regprocedure(f.signature);

-- Expect no incoming foreign keys. Review any new dependencies before deployment.
SELECT conrelid::regclass AS referencing_table, conname, pg_get_constraintdef(oid)
FROM pg_catalog.pg_constraint
WHERE contype = 'f' AND confrelid = 'public.pricing_rules'::regclass;

COMMIT;

-- Manual checklist for disposable fixtures in an isolated test database only.
-- 1. Create active and paused fixtures using Create and Pause. Retrieve after each
--    edit. Change name, dates, direction and percent, then save unchanged.
--    Expect the original UUID, one row, trimmed name and unchanged enabled state.
-- 2. Move between two owned active services and NULL (All Services) in both
--    directions. Foreign, missing or inactive selected services must yield PT409.
-- 3. Expect 22023 for NULL IDs, blank or >200-character trimmed names, missing
--    required fields, reversed/infinite dates, unknown direction, zero, negative,
--    NaN, infinity, 0.001, >999999.99 or decreases >100. Allow same-day and 100% off.
-- 4. Edit into an existing key in each scope, even with a different name or
--    paused state. Expect PT409 and unchanged rows. Repeat racing Create vs edit.
-- 5. Check both RPCs deny anonymous, inactive, unlinked and non-Vendor callers
--    (42501). With valid inputs, foreign, monetary and missing IDs all yield PT404.
-- 6. Delete owned active, scheduled, expired, paused and inactive-service fixtures.
--    Verify each returned UUID, absence on Retrieve and PT404 on repeat. Confirm
--    unrelated rules, monetary rows, services and base prices remain unchanged.
-- 7. In two sessions hold an edit open, then edit or Pause/Resume the same row.
--    Confirm blocking until commit and serialized results. Reverse order and
--    verify edits preserve the latest enabled value. Delete first, then confirm
--    a waiting edit gets PT404 without recreating the row.
-- 8. Retest Create, Retrieve, Pause and Resume independently, including PT409
--    on resuming an inactive-service rule and success when pausing it.

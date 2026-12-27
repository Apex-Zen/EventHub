-- 019: Read-only catalog checks. Compare policies and grants before and after deployment.
BEGIN READ ONLY;

-- RLS should remain enabled with notifications_select_own and notifications_update_own
-- using current_user_id(), including the UPDATE check from migration 009.
SELECT c.relrowsecurity, p.policyname, p.cmd, p.roles, p.qual, p.with_check
FROM pg_catalog.pg_class c
LEFT JOIN pg_catalog.pg_policies p ON p.schemaname = 'public' AND p.tablename = c.relname
WHERE c.oid = 'public.notifications'::regclass
ORDER BY p.policyname;

-- Expect no direct CRUD, including inherited and column privileges.
-- Expect no TRUNCATE for anon or authenticated. Compare service_role to its baseline.
SELECT app_role,
       has_any_column_privilege(app_role, target, 'SELECT') AS any_select,
       has_any_column_privilege(app_role, target, 'INSERT') AS any_insert,
       has_any_column_privilege(app_role, target, 'UPDATE') AS any_update,
       has_table_privilege(app_role, target, 'DELETE') AS can_delete,
       has_table_privilege(app_role, target, 'TRUNCATE') AS can_truncate
FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS roles(app_role)
CROSS JOIN (SELECT 'public.notifications'::regclass AS target) AS inbox;

-- Expect all three installed, SECURITY DEFINER with empty search_path.
-- Only authenticated and the function owner should have EXECUTE.
-- Extra grantees (including PUBLIC) should be empty.
SELECT f.signature, p.oid IS NOT NULL AS installed, pg_get_function_result(p.oid) AS result_type,
       p.prosecdef AS security_definer, 'search_path=""' = ANY(p.proconfig) AS empty_path,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute,
       ARRAY(
           SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END
           FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
           WHERE a.grantee NOT IN (p.proowner, 'authenticated'::regrole)
       ) AS extra_grantees
FROM (VALUES
    ('public.vendor_notifications()'),
    ('public.vendor_mark_notification_read(uuid)'),
    ('public.vendor_mark_all_notifications_read()')
) AS f(signature)
LEFT JOIN pg_catalog.pg_proc p ON p.oid = to_regprocedure(f.signature);

COMMIT;

-- Manual checks using isolated fixtures, not production:
-- 1. Deny anonymous, non-Vendor, inactive and unlinked callers for all three RPCs.
-- 2. With two Vendors, check owner isolation, empty results, both read states,
--    six display fields and descending timestamp/UUID order for ties.
-- 3. Mark one twice. Both calls return its ID and true. Missing and foreign UUIDs
--    give identical PT404 errors. No other row or column should change.
-- 4. Mark all with mixed read states. Count only this user's unread rows, then
--    expect zero on repeat. Verify the other user's inbox and all content are intact.

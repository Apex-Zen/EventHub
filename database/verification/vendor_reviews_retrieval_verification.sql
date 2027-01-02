-- Read-only catalog checks. Compare review policies and privileges before and after 018.
BEGIN READ ONLY;

-- Expect RLS enabled and unchanged reviews_select_authenticated and reviews_insert_client.
SELECT c.relrowsecurity, p.policyname, p.cmd, p.roles, p.qual, p.with_check
FROM pg_catalog.pg_class c
LEFT JOIN pg_catalog.pg_policies p ON p.schemaname = 'public' AND p.tablename = c.relname
WHERE c.oid = 'public.reviews'::regclass
ORDER BY p.policyname;

-- Expect no direct CRUD, including inherited and column access.
-- TRUNCATE should be false for anon and authenticated. Compare service_role to baseline.
SELECT app_role,
       has_any_column_privilege(app_role, target, 'SELECT') AS any_select,
       has_any_column_privilege(app_role, target, 'INSERT') AS any_insert,
       has_any_column_privilege(app_role, target, 'UPDATE') AS any_update,
       has_table_privilege(app_role, target, 'DELETE') AS can_delete,
       has_table_privilege(app_role, target, 'TRUNCATE') AS can_truncate
FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS roles(app_role)
CROSS JOIN (SELECT 'public.reviews'::regclass AS target) AS reviews_table;

-- Expect installed, jsonb, STABLE, SECURITY DEFINER and an empty search_path.
-- Only authenticated and the owner should have EXECUTE. Extra grantees must be empty.
SELECT p.oid IS NOT NULL AS installed, pg_get_function_result(p.oid) AS result_type,
       p.provolatile = 's' AS stable, p.prosecdef AS security_definer,
       'search_path=""' = ANY(p.proconfig) AS empty_path,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute,
       ARRAY(
           SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END
           FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
           WHERE a.grantee NOT IN (p.proowner, 'authenticated'::regrole)
       ) AS extra_grantees
FROM (SELECT to_regprocedure('public.vendor_reviews()') AS rpc) f
LEFT JOIN pg_catalog.pg_proc p ON p.oid = f.rpc;

COMMIT;

-- Manual checks using isolated fixtures and authenticated sessions:
-- 1. Anonymous execution is denied. Non-Vendors, inactive accounts and unlinked
--    Vendors cannot retrieve reviews. Verify isolation between two active Vendors.
-- 2. With no eligible reviews expect null average, zero counts and percentage, and [].
-- 3. Exclude mismatched booking clients and all non-completed bookings from both outputs.
-- 4. With 20 five-star and one older one-star review, expect total 21, average 4.81,
--    five-star share 95.24%, counts 1/0/0/0/20 and only 20 recent rows.
-- 5. Check ties by descending review UUID, nullable comments, client and event names,
--    and absence of contact fields and authentication identifiers.

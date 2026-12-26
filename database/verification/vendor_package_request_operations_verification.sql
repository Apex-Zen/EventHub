-- Read-only. Compare policy definitions and table access before and after 016.
BEGIN READ ONLY;

-- Expect RLS enabled and unchanged policies, including package_requests_select
-- and package_requests_update_vendor from migration 009.
SELECT c.relname, c.relrowsecurity, p.policyname, p.cmd, p.roles, p.qual, p.with_check
FROM pg_catalog.pg_class c
LEFT JOIN pg_catalog.pg_policies p ON p.schemaname = 'public' AND p.tablename = c.relname
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relname IN ('package_requests', 'vendor_availability', 'packages', 'package_items',
                    'events', 'bookings', 'vendor_services')
ORDER BY c.relname, p.policyname;

-- Includes inherited and column access. Expect no request TRUNCATE after 016.
-- Investigate any direct request writes before rollout as they could bypass RPC checks.
SELECT app_role, c.relname,
       has_any_column_privilege(app_role, c.oid, 'SELECT') AS any_select,
       has_any_column_privilege(app_role, c.oid, 'INSERT') AS any_insert,
       has_any_column_privilege(app_role, c.oid, 'UPDATE') AS any_update,
       has_table_privilege(app_role, c.oid, 'DELETE') AS can_delete,
       has_table_privilege(app_role, c.oid, 'TRUNCATE') AS can_truncate
FROM pg_catalog.pg_class c
CROSS JOIN (VALUES ('anon'), ('authenticated')) AS roles(app_role)
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relname IN ('package_requests', 'vendor_availability', 'packages', 'package_items',
                    'events', 'bookings')
ORDER BY c.relname, app_role;

-- Both signatures must resolve after 016. Expect definer, empty path and authenticated
-- true, anon and service_role false, and no extra grantees (including PUBLIC).
SELECT f.signature, p.oid IS NOT NULL AS installed, p.prosecdef AS definer,
       'search_path=""' = ANY(p.proconfig) AS empty_path,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute,
       ARRAY(
           SELECT a.grantee FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
           WHERE a.grantee NOT IN (p.proowner, 'authenticated'::regrole)
       ) AS extra_grantees
FROM (VALUES ('public.vendor_package_requests(uuid)'),
             ('public.vendor_respond_package_request(uuid,text)')) AS f(signature)
LEFT JOIN pg_catalog.pg_proc p ON p.oid = to_regprocedure(f.signature);

-- 015: both slot flags must be non-null booleans defaulting to false, reason nullable text.
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'vendor_availability'
  AND column_name IN ('day_blocked', 'night_blocked', 'block_reason');

-- Expect three validated constraints, including UNIQUE (vendor_id, available_date).
SELECT conname, convalidated, pg_get_constraintdef(oid)
FROM pg_catalog.pg_constraint
WHERE conrelid = 'public.vendor_availability'::regclass
  AND conname IN ('uq_vendor_availability_date', 'chk_diary_manual_status', 'chk_diary_block_reason');

SELECT to_regprocedure('public.vendor_block_slots(date,boolean,boolean,text)') AS block_rpc,
       to_regprocedure('public.vendor_unblock_slot(date,text)') AS unblock_rpc;

COMMIT;

-- Manual checklist for isolated test fixtures only. Use two authenticated Vendors.
-- 1. List and fetch one owned mixed-vendor package. Verify own lines and total only,
--    client name without contact data, no budget or auth IDs. Foreign detail returns no rows.
-- 2. Foreign and unknown decisions yield PT404, inactive/non-Vendor calls 42501,
--    invalid actions 22023. Overdue pending displays expired without changing storage.
-- 3. Both decisions on overdue or resolved rows yield PT409. Reject a fresh request:
--    expect rejected with timestamp and unchanged Diary.
-- 4. Accept on an absent or available date: expect accepted with timestamp and one
--    booked date. Ineligible package/event or missing active owned item yields PT409.
-- 5. Repeat with booked, reserved, external unavailable, day-only or night-only blocks:
--    expect PT409 and neither row changed. Race two accepts for the same free date:
--    only one succeeds. Hold a free Diary row locked past the response deadline,
--    then release it and verify the failed acceptance leaves the date free.

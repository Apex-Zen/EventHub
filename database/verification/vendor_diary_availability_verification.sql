-- Vendor Diary verification. Run before 015, retain results, then compare after.
-- Use an authorized inspection role. No RPC calls or personal reasons are returned.
BEGIN TRANSACTION READ ONLY;

-- Before: four original columns. After: also two NOT NULL booleans defaulting
-- to false and nullable block_reason text with no default.
SELECT column_name, data_type, character_maximum_length, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'vendor_availability'
ORDER BY ordinal_position;

-- Preserve PK, cascading vendor FK, four-status CHECK and unique Vendor/date.
-- After: chk_diary_manual_status and chk_diary_block_reason both validated.
SELECT conname, contype, convalidated, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.vendor_availability'::regclass
ORDER BY conname;

SELECT indexname, indexdef FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'vendor_availability';

-- Expect RLS enabled and identical policy expressions before and after.
-- SELECT: own Vendor, vendors.review or events.manage_all. ALL: owner only.
SELECT relrowsecurity, relforcerowsecurity
FROM pg_class WHERE oid = 'public.vendor_availability'::regclass;

SELECT policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'vendor_availability'
ORDER BY policyname;

-- Both roles: no table-wide SELECT or direct writes. TRUNCATE true before,
-- false after. Compare unrelated grants with the pre-migration results.
SELECT r.rolname, p.privilege,
       has_table_privilege(r.oid, 'public.vendor_availability', p.privilege) AS allowed
FROM pg_roles r
CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
                   ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(privilege)
WHERE r.rolname IN ('anon', 'authenticated')
ORDER BY r.rolname, p.privilege;

-- After: only authenticated can SELECT the seven Diary columns.
-- No column INSERT or UPDATE before or after for either role.
SELECT r.rolname, a.attname,
       has_column_privilege(r.oid, a.attrelid, a.attnum, 'SELECT') AS can_select,
       has_column_privilege(r.oid, a.attrelid, a.attnum, 'INSERT') AS can_insert,
       has_column_privilege(r.oid, a.attrelid, a.attnum, 'UPDATE') AS can_update
FROM pg_roles r CROSS JOIN pg_attribute a
WHERE r.rolname IN ('anon', 'authenticated')
  AND a.attrelid = 'public.vendor_availability'::regclass
  AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY r.rolname, a.attnum;

-- Before: no rows. After: exactly two functions, trusted owner, SECURITY
-- DEFINER, empty search_path, no PUBLIC/anon/service_role execution.
-- Review ACL and bodies for session-only ownership and active Vendor checks.
SELECT p.oid::regprocedure AS signature, pg_get_userbyid(p.proowner) AS owner,
       pg_get_function_result(p.oid) AS result_type, p.prosecdef AS security_definer,
       p.proconfig, p.proacl,
       EXISTS (
           SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
           WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
       ) AS public_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute,
       pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN ('vendor_block_slots', 'vendor_unblock_slot')
ORDER BY signature;

COMMIT;

-- Manual integration checklist for an isolated test database only.
-- Use actual authenticated sessions and disposable fixtures, never production.
-- 1. Block Day on an open date; expect only Day, unavailable, trimmed reason.
-- 2. Block Night alone on another date. Add Night to the first date with a
--    blank reason; expect both flags, original reason and unchanged row ID.
-- 3. Block both together on an open date; expect one unavailable record.
-- 4. Unblock Day; Night and the shared reason remain. Unblock Night last;
--    expect available, both flags false and reason NULL on the same row.
-- 5. Reject duplicate requests including both when only Day is already blocked.
--    Reject no slots, invalid dates/slot names and reasons over 500 characters.
-- 6. Reject block and unblock on booked, reserved or unflagged unavailable
--    dates. Verify no status, reason or flag changes.
-- 7. As Vendor B, try unblocking Vendor A's date. Verify A is untouched.
--    Blocking the same date can only create/change B's own record.
-- 8. Reject anonymous, inactive, non-Vendor and unlinked sessions. Check
--    reviewer/event-manager reads and denied direct writes/TRUNCATE.
-- 9. Race two Day blocks: one success, one conflict. Race Day and Night on
--    an open date: both changes survive in one row. Check month boundaries
--    with vendor_id and a half-open date range ending at the next month.

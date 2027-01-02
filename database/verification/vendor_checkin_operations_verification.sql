-- Review after 021 as a trusted database owner. No RPC calls or data changes.
BEGIN TRANSACTION READ ONLY;

-- Two nullable double precision columns, no defaults.
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'events'
  AND column_name IN ('venue_latitude', 'venue_longitude')
ORDER BY column_name;

-- Three validated CHECKs: matched nullability and bounded latitude/longitude.
SELECT c.conname, c.convalidated, pg_catalog.pg_get_constraintdef(c.oid) AS definition
FROM pg_catalog.pg_constraint c
WHERE c.conrelid = 'public.events'::regclass AND c.contype = 'c'
  AND c.conname IN ('chk_events_venue_pair', 'chk_events_venue_latitude', 'chk_events_venue_longitude')
ORDER BY c.conname;

-- Expect exactly two signatures, trusted owners, SECURITY DEFINER, empty search_path.
-- Only authenticated should have EXECUTE among the application roles.
-- Inspect ACLs for additional grants and definitions for session and assignment checks.
SELECT f.oid::regprocedure AS signature, pg_catalog.pg_get_userbyid(f.proowner) AS owner_name,
       f.prosecdef, f.proconfig, f.proacl,
       EXISTS (
           SELECT 1 FROM pg_catalog.aclexplode(
               coalesce(f.proacl, pg_catalog.acldefault('f', f.proowner))
           ) acl WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
       ) AS public_execute,
       pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE') AS anon_execute,
       pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') AS authenticated_execute,
       pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') AS service_execute,
       pg_catalog.pg_get_functiondef(f.oid) AS definition
FROM pg_catalog.pg_proc f
WHERE f.pronamespace = 'public'::regnamespace
  AND f.proname IN ('vendor_checkin_assignments', 'vendor_record_checkin')
ORDER BY signature;

-- RLS enabled on all three tables. Compare existing policies with migration 009.
SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity, p.policyname,
       p.roles, p.cmd, p.qual, p.with_check
FROM pg_catalog.pg_class c
LEFT JOIN pg_catalog.pg_policies p ON p.schemaname = 'public' AND p.tablename = c.relname
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relname IN ('events', 'event_vendor_assignments', 'vendor_check_ins')
ORDER BY c.relname, p.policyname;

-- Nine rows. Expect no direct CRUD, including column grants. TRUNCATE should
-- be false for anon and authenticated. service_role TRUNCATE is unchanged.
SELECT c.relname, a.role_name,
       pg_catalog.has_any_column_privilege(a.role_name, c.oid, 'SELECT') AS can_select,
       pg_catalog.has_any_column_privilege(a.role_name, c.oid, 'INSERT') AS can_insert,
       pg_catalog.has_any_column_privilege(a.role_name, c.oid, 'UPDATE') AS can_update,
       pg_catalog.has_table_privilege(a.role_name, c.oid, 'DELETE') AS can_delete,
       pg_catalog.has_table_privilege(a.role_name, c.oid, 'TRUNCATE') AS can_truncate
FROM pg_catalog.pg_class c
CROSS JOIN (VALUES ('anon'::name), ('authenticated'), ('service_role')) a(role_name)
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relname IN ('events', 'event_vendor_assignments', 'vendor_check_ins')
ORDER BY c.relname, a.role_name;

ROLLBACK;

-- Manual functional checklist for an isolated test environment only
-- [ ] Accept both coordinates absent and valid boundary pairs. Reject partial pairs,
--     out-of-range values, NaN and positive/negative infinity on either axis.
-- [ ] Reject anonymous, inactive, non-Vendor and unlinked accounts for both RPCs.
-- [ ] Empty Vendor gets zero rows. Check multiple services at the same event and
--     multiple events return distinct assignments, correct times, pins and records.
-- [ ] Foreign assignments are absent. Missing and foreign UUIDs return identical 42501.
-- [ ] Test either status cancelled, pending/planning or completed, non-pending arrival,
--     yesterday/tomorrow and Colombo midnight. Only eligible local dates allow writes.
-- [ ] With no venue pin, GPS fails and manual succeeds. Reject any manual GPS values.
--     Confirm session checked_by, server time, null coordinates and checked_in status.
-- [ ] With a configured pin, test GPS inside, outside, exactly 200 m including
--     accuracy, and inside with uncertainty extending outside. Only sums <= 200 pass.
-- [ ] Reject missing, non-finite or out-of-range coordinates, nonpositive accuracy,
--     accuracy > 50 m, future timestamps and readings older than 60 s. Test 50 m.
-- [ ] Repeat and concurrently submit each method in two sessions at READ COMMITTED.
--     Expect the same ID/time for valid retries and no duplicate rows per method.
-- [ ] After manual, allow one valid GPS follow-up. Preserve the original manual row.
--     A later manual request returns the GPS row. No eligibility remains after GPS.
-- [ ] Ensure staff entries, verified, late and rejected rows prevent new reports,
--     including an older decision alongside a newer self-report. No records overwritten.
-- [ ] Confirm assignment arrival_status and payments never change through either RPC.
--     Browser GPS can be spoofed. Neither method is independent manager verification.

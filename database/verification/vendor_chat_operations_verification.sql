-- Run after 020 as a trusted reviewer. Catalog inspection only.
BEGIN TRANSACTION READ ONLY;

-- Expect two non-null UUIDs, a non-null boolean default false, composite PK and two FKs.
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'message_receipts'
ORDER BY ordinal_position;

SELECT conname, convalidated, pg_catalog.pg_get_constraintdef(oid) AS definition
FROM pg_catalog.pg_constraint
WHERE conrelid = 'public.message_receipts'::regclass;

-- Expect RLS on all four tables. Compare existing policies with 009.
-- Receipts have no client policies. Check owners are trusted migration roles.
SELECT c.relname, pg_catalog.pg_get_userbyid(c.relowner) AS owner_name,
       c.relrowsecurity, c.relforcerowsecurity, p.policyname, p.roles, p.cmd,
       p.qual, p.with_check
FROM pg_catalog.pg_class c
LEFT JOIN pg_catalog.pg_policies p ON p.schemaname = 'public' AND p.tablename = c.relname
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relname IN ('conversations', 'conversation_participants', 'messages', 'message_receipts')
ORDER BY c.relname, p.policyname;

-- Expect no CRUD (including column grants). TRUNCATE must be false for anon
-- and authenticated. Existing service_role TRUNCATE on shared tables is unchanged.
SELECT c.relname, a.role_name,
       pg_catalog.has_any_column_privilege(a.role_name, c.oid, 'SELECT') AS can_select,
       pg_catalog.has_any_column_privilege(a.role_name, c.oid, 'INSERT') AS can_insert,
       pg_catalog.has_any_column_privilege(a.role_name, c.oid, 'UPDATE') AS can_update,
       pg_catalog.has_table_privilege(a.role_name, c.oid, 'DELETE') AS can_delete,
       pg_catalog.has_table_privilege(a.role_name, c.oid, 'TRUNCATE') AS can_truncate
FROM pg_catalog.pg_class c
CROSS JOIN (VALUES ('anon'::name), ('authenticated'), ('service_role')) a(role_name)
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relname IN ('conversations', 'conversation_participants', 'messages', 'message_receipts')
ORDER BY c.relname, a.role_name;

-- Expect exactly five definitions, trusted owner, SECURITY DEFINER, empty search_path.
-- Only the four RPCs allow authenticated. Inspect ACLs for unexpected additional grants.
-- Review vendor_chat_user for active auth linkage, role and vendor profile checks.
-- List must filter me.user_id. Other RPCs must lock the actor's participant row.
-- Check sender comes from actor and read updates require the same participant,
-- matching conversation and explicit delivered IDs, with only false -> true allowed.
SELECT f.oid::regprocedure AS signature, pg_catalog.pg_get_userbyid(f.proowner) AS owner_name,
       f.prosecdef, f.proconfig, f.proacl,
       EXISTS (
           SELECT 1 FROM pg_catalog.aclexplode(coalesce(f.proacl,
               pg_catalog.acldefault('f', f.proowner))) acl
           WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
       ) AS public_execute,
       pg_catalog.has_function_privilege('anon', f.oid, 'EXECUTE') AS anon_execute,
       pg_catalog.has_function_privilege('authenticated', f.oid, 'EXECUTE') AS authenticated_execute,
       pg_catalog.has_function_privilege('service_role', f.oid, 'EXECUTE') AS service_execute,
       pg_catalog.pg_get_functiondef(f.oid) AS definition
FROM pg_catalog.pg_proc f
WHERE f.pronamespace = 'public'::regnamespace AND f.proname IN (
    'vendor_chat_user', 'vendor_conversations', 'vendor_conversation_messages',
    'vendor_send_message', 'vendor_mark_conversation_read'
)
ORDER BY signature;

ROLLBACK;

-- Manual checklist for an isolated test environment with existing test memberships
-- [ ] No memberships returns no rows. Empty chat has null preview/time, zero unread,
--     correct other names and role flags, and an empty history page.
-- [ ] Inactive, unlinked and non-vendor sessions fail all four RPCs.
-- [ ] Foreign chat is absent from list. History, send and mark return identical
--     42501 errors for missing and foreign UUIDs, including for other privileged roles.
-- [ ] Send padded text. Check trimmed result, real UUID/time, profile name and
--     is_mine on both sides. Reject null, whitespace and 2001 characters. Accept 2000.
-- [ ] Fetch tied timestamps with limit 1 using the last full timestamp and UUID
--     as the exclusive cursor. Verify descending UUID order without skips or repeats.
-- [ ] Own sends do not increase unread. History alone leaves counts unchanged.
--     Reject mixed batches containing unknown, other-chat or never-fetched IDs.
-- [ ] Mark only displayed IDs. Check skipped pages stay unread and another user's
--     count is unchanged. Retry, refetch and mark again (zero changed). Recheck after login.
-- [ ] In a second session send between fetch and mark, including a late commit with
--     an earlier or equal timestamp. Confirm the new message stays unread on retry.
-- [ ] Concurrent overlapping acknowledgements never undo a previous read.

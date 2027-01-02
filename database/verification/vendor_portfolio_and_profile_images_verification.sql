-- Migration 013: Vendor Portfolio and Profile Image Verification
-- Run the complete read-only script BEFORE application and save the results.
-- Run it again AFTER application and compare. AFTER checks are safe before
-- migration, when the new column, index and grants are expected to be absent.
-- Use an approved inspection role with complete visibility of the tables.
-- No image references or personal profile values are returned.

BEGIN TRANSACTION READ ONLY;

-- BEFORE and AFTER: execution context and row visibility.
SELECT current_user AS execution_role,
       row_security_active('public.vendor_portfolio'::REGCLASS) AS portfolio_rls_applies_to_execution_role,
       row_security_active('public.users'::REGCLASS) AS users_rls_applies_to_execution_role;

-- BEFORE and AFTER: schema. Expect four portfolio columns before, five after.
-- Shared profile_image must remain nullable TEXT with no default.
SELECT table_schema, table_name, ordinal_position, column_name, data_type,
       udt_name, is_nullable, column_default, is_generated
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (table_name = 'vendor_portfolio'
       OR (table_name = 'users'
           AND column_name IN ('user_id', 'auth_user_id', 'full_name', 'profile_image')))
ORDER BY table_name, ordinal_position;

-- BEFORE and AFTER: preserve PK (portfolio_id) and FK to vendors(vendor_id)
-- with both ON UPDATE CASCADE and ON DELETE CASCADE.
SELECT n.nspname AS table_schema, t.relname AS table_name,
       c.conname AS constraint_name, c.contype AS constraint_type,
       c.convalidated AS validated, pg_get_constraintdef(c.oid, true) AS definition
FROM pg_constraint c
JOIN pg_class t ON t.oid = c.conrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname = 'public' AND t.relname = 'vendor_portfolio'
ORDER BY c.contype, c.conname;

-- BEFORE: both booleans must be true. Stop if records exist or RLS hides rows.
SELECT count(*) AS portfolio_records,
       count(*) = 0 AS empty_portfolio_baseline,
       NOT row_security_active('public.vendor_portfolio'::REGCLASS) AS unrestricted_portfolio_visibility
FROM public.vendor_portfolio;

-- BEFORE and AFTER: informational only. Any count is acceptable.
-- If RLS applies, this count covers visible rows only. Review references
-- before future profile image format changes, independently of migration 013.
SELECT count(*) FILTER (WHERE profile_image IS NOT NULL) AS saved_profile_images,
       NOT row_security_active('public.users'::REGCLASS) AS unrestricted_users_visibility
FROM public.users;

-- BEFORE and AFTER: RLS must remain enabled on all four tables.
SELECT n.nspname AS table_schema, c.relname AS table_name,
       c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS force_rls
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE (n.nspname = 'public' AND c.relname IN ('vendor_portfolio', 'users'))
   OR (n.nspname = 'storage' AND c.relname IN ('buckets', 'objects'))
ORDER BY n.nspname, c.relname;

-- BEFORE: mandatory full policy review against migration 009. Names alone
-- cannot establish equivalence. Check roles, commands, permissiveness, all
-- USING and WITH CHECK expressions and additional policies. Stop on drift.
-- Portfolio SELECT: owner, verified Vendor visibility or vendors.review.
-- Portfolio ALL: owner in both USING and WITH CHECK.
-- Users SELECT/UPDATE: own auth identity or users.manage.
-- AFTER: compare complete results with the saved baseline.
SELECT schemaname, tablename, policyname, permissive, roles, cmd,
       qual AS using_expression, with_check AS check_expression
FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('vendor_portfolio', 'users')
ORDER BY tablename, policyname;

-- BEFORE and AFTER: effective table privileges. Compare administrative roles.
-- Application roles may initially have TRUNCATE. Both must lose it after.
-- Table-wide SELECT, INSERT, UPDATE and DELETE must remain false for both.
WITH inspected_roles(role_name) AS (
    VALUES ('anon'::TEXT), ('authenticated'::TEXT), ('postgres'::TEXT), ('service_role'::TEXT)
)
SELECT role_name,
       has_table_privilege(role_name, 'public.vendor_portfolio', 'SELECT') AS table_select,
       has_table_privilege(role_name, 'public.vendor_portfolio', 'INSERT') AS table_insert,
       has_table_privilege(role_name, 'public.vendor_portfolio', 'UPDATE') AS table_update,
       has_table_privilege(role_name, 'public.vendor_portfolio', 'DELETE') AS table_delete,
       has_table_privilege(role_name, 'public.vendor_portfolio', 'TRUNCATE') AS table_truncate,
       has_table_privilege(role_name, 'public.vendor_portfolio', 'REFERENCES') AS table_references,
       has_table_privilege(role_name, 'public.vendor_portfolio', 'TRIGGER') AS table_trigger
FROM inspected_roles
ORDER BY role_name;

-- BEFORE and AFTER: effective portfolio column privileges.
-- BEFORE: neither application role has SELECT, INSERT or UPDATE.
-- AFTER: only authenticated gains SELECT on the five approved columns.
WITH inspected_roles(role_name) AS (
    VALUES ('anon'::TEXT), ('authenticated'::TEXT), ('postgres'::TEXT), ('service_role'::TEXT)
)
SELECT r.role_name, a.attname AS column_name,
       has_column_privilege(r.role_name, 'public.vendor_portfolio', a.attname, 'SELECT') AS can_select,
       has_column_privilege(r.role_name, 'public.vendor_portfolio', a.attname, 'INSERT') AS can_insert,
       has_column_privilege(r.role_name, 'public.vendor_portfolio', a.attname, 'UPDATE') AS can_update,
       has_column_privilege(r.role_name, 'public.vendor_portfolio', a.attname, 'REFERENCES') AS can_reference
FROM inspected_roles r
CROSS JOIN pg_attribute a
WHERE a.attrelid = 'public.vendor_portfolio'::REGCLASS
  AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY r.role_name, a.attnum;

-- BEFORE and AFTER: direct table grants and PUBLIC access.
SELECT n.nspname AS table_schema, c.relname AS table_name,
       CASE WHEN acl.grantee = 0 THEN 'PUBLIC'
            ELSE pg_get_userbyid(acl.grantee) END AS grantee,
       pg_get_userbyid(acl.grantor) AS grantor,
       acl.privilege_type, acl.is_grantable
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) AS acl
WHERE n.nspname = 'public' AND c.relname IN ('vendor_portfolio', 'users')
ORDER BY c.relname, grantee, acl.privilege_type;

-- BEFORE and AFTER: direct column grants.
SELECT n.nspname AS table_schema, c.relname AS table_name, a.attname AS column_name,
       CASE WHEN acl.grantee = 0 THEN 'PUBLIC'
            ELSE pg_get_userbyid(acl.grantee) END AS grantee,
       acl.privilege_type, acl.is_grantable
FROM pg_attribute a
JOIN pg_class c ON c.oid = a.attrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL aclexplode(a.attacl) AS acl
WHERE n.nspname = 'public'
  AND (c.relname = 'vendor_portfolio'
       OR (c.relname = 'users' AND a.attname IN ('profile_image', 'full_name')))
  AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY c.relname, a.attname, grantee, acl.privilege_type;

-- BEFORE and AFTER: check inherited privileges and RLS bypass capabilities.
SELECT application_role.rolname AS application_role,
       application_role.rolsuper AS is_superuser,
       application_role.rolbypassrls AS bypasses_rls,
       inherited_role.rolname AS inherited_role,
       pg_has_role(application_role.oid, inherited_role.oid, 'USAGE') AS privileges_immediately_available
FROM pg_roles application_role
LEFT JOIN pg_roles inherited_role
  ON inherited_role.oid <> application_role.oid
 AND pg_has_role(application_role.oid, inherited_role.oid, 'MEMBER')
WHERE application_role.rolname IN ('anon', 'authenticated')
ORDER BY application_role.rolname, inherited_role.rolname;

-- BEFORE and AFTER: preserve shared user permissions.
-- Authenticated: true, false, true, false. Neither app role can update profile_image.
WITH inspected_roles(role_name) AS (
    VALUES ('anon'::TEXT), ('authenticated'::TEXT), ('postgres'::TEXT), ('service_role'::TEXT)
)
SELECT role_name,
       has_column_privilege(role_name, 'public.users', 'profile_image', 'SELECT') AS profile_image_select,
       has_column_privilege(role_name, 'public.users', 'profile_image', 'UPDATE') AS profile_image_update,
       has_column_privilege(role_name, 'public.users', 'full_name', 'UPDATE') AS full_name_update,
       has_table_privilege(role_name, 'public.users', 'UPDATE') AS unrestricted_users_update
FROM inspected_roles
ORDER BY role_name;

-- AFTER: created_at must be valid (false BEFORE, true AFTER).
SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'vendor_portfolio'
      AND column_name = 'created_at' AND data_type = 'timestamp with time zone'
      AND is_nullable = 'NO' AND column_default = 'now()'
) AS created_at_definition_valid;

-- BEFORE and AFTER: preserve vendor_portfolio_pkey and idx_vendor_portfolio_vendor_id.
-- AFTER: expect the additional valid, ready ordering index.
SELECT index_table.relname AS index_name, i.indisprimary AS is_primary,
       i.indisunique AS is_unique, i.indisvalid AS is_valid, i.indisready AS is_ready,
       pg_get_indexdef(i.indexrelid) AS definition
FROM pg_index i
JOIN pg_class index_table ON index_table.oid = i.indexrelid
WHERE i.indrelid = 'public.vendor_portfolio'::REGCLASS
ORDER BY index_table.relname;

-- AFTER: verify B-tree keys and directions (false BEFORE, true AFTER).
SELECT EXISTS (
    SELECT 1
    FROM pg_index i
    JOIN pg_class index_table ON index_table.oid = i.indexrelid
    JOIN pg_am am ON am.oid = index_table.relam
    WHERE i.indrelid = 'public.vendor_portfolio'::REGCLASS
      AND index_table.relname = 'idx_vendor_portfolio_vendor_created_at_id'
      AND am.amname = 'btree'
      AND i.indisvalid AND i.indisready
      AND i.indnkeyatts = 3 AND i.indnatts = 3
      AND i.indpred IS NULL AND i.indexprs IS NULL
      AND i.indkey[0] = (
          SELECT attnum FROM pg_attribute
          WHERE attrelid = i.indrelid AND attname = 'vendor_id' AND NOT attisdropped
      )
      AND i.indkey[1] = (
          SELECT attnum FROM pg_attribute
          WHERE attrelid = i.indrelid AND attname = 'created_at' AND NOT attisdropped
      )
      AND i.indkey[2] = (
          SELECT attnum FROM pg_attribute
          WHERE attrelid = i.indrelid AND attname = 'portfolio_id' AND NOT attisdropped
      )
      AND (i.indoption[0] & 1) = 0
      AND (i.indoption[1] & 1) = 1
      AND (i.indoption[2] & 1) = 1
) AS portfolio_ordering_index_valid;

-- AFTER: TRUNCATE and direct writes must all be blocked for both roles.
-- BEFORE: truncate_blocked may be either value. Other checks must be true.
WITH application_roles(role_name) AS (
    VALUES ('anon'::TEXT), ('authenticated'::TEXT)
)
SELECT role_name,
       NOT has_table_privilege(role_name, 'public.vendor_portfolio', 'TRUNCATE') AS truncate_blocked,
       NOT has_table_privilege(role_name, 'public.vendor_portfolio', 'DELETE') AS direct_delete_blocked,
       NOT has_any_column_privilege(role_name, 'public.vendor_portfolio', 'INSERT') AS direct_insert_blocked,
       NOT has_any_column_privilege(role_name, 'public.vendor_portfolio', 'UPDATE') AS direct_update_blocked
FROM application_roles
ORDER BY role_name;

-- AFTER: authenticated must have exactly these five readable columns, with
-- no table-wide SELECT and no anonymous column access.
-- BEFORE: false, true, true. AFTER: true, true, true.
SELECT array_agg(a.attname::TEXT ORDER BY a.attnum) FILTER (
           WHERE has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT')
       ) IS NOT DISTINCT FROM ARRAY[
           'portfolio_id', 'vendor_id', 'image_url', 'description', 'created_at'
       ]::TEXT[] AS approved_select_columns,
       NOT has_table_privilege('authenticated', 'public.vendor_portfolio', 'SELECT') AS no_table_select,
       NOT has_any_column_privilege('anon', 'public.vendor_portfolio', 'SELECT') AS anonymous_reads_blocked
FROM pg_attribute a
WHERE a.attrelid = 'public.vendor_portfolio'::REGCLASS
  AND a.attnum > 0 AND NOT a.attisdropped;

-- BEFORE and AFTER: informational Storage baseline. Missing buckets are
-- expected until separate provisioning. Recheck configuration at that time.
WITH expected_buckets(bucket_id) AS (
    VALUES ('vendor-portfolio'::TEXT), ('profile-images'::TEXT)
)
SELECT e.bucket_id, b.id IS NOT NULL AS bucket_exists, b.name AS bucket_name,
       b.public AS is_public, b.file_size_limit, b.allowed_mime_types,
       COALESCE(
           b.id IS NOT NULL AND b.name = e.bucket_id AND b.public IS FALSE
           AND b.file_size_limit = 1000000
           AND cardinality(b.allowed_mime_types) = 1
           AND b.allowed_mime_types @> ARRAY['image/webp']::TEXT[],
           false
       ) AS configuration_valid
FROM expected_buckets e
LEFT JOIN storage.buckets b ON b.id = e.bucket_id
ORDER BY e.bucket_id;

-- BEFORE and AFTER: Storage policies should remain unchanged.
SELECT schemaname, tablename, policyname, permissive, roles, cmd,
       qual AS using_expression, with_check AS check_expression
FROM pg_policies
WHERE schemaname = 'storage' AND tablename IN ('objects', 'buckets')
ORDER BY tablename, policyname;

COMMIT;

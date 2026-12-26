-- Migration 013: Vendor Portfolio and Profile Image Database Alignment
-- Dependencies: 001, 002, 009, 010 and 011.
-- Before application, run vendor_portfolio_and_profile_images_verification.sql
-- with complete portfolio visibility. Compare all deployed RLS roles, commands,
-- USING and WITH CHECK expressions with migration 009. Names alone cannot
-- establish policy equivalence. Stop on unexpected access or schema changes.
-- No changes to users, existing policies or Storage. Profile image counts
-- are informational. Image mutations remain server-mediated.

BEGIN;

SET LOCAL lock_timeout = '5s';
-- Keep the empty-table check valid until the schema changes commit.
LOCK TABLE public.vendor_portfolio IN ACCESS EXCLUSIVE MODE;

-- 1. Verify the schema and security baseline.
DO $$
DECLARE
    app_role TEXT;
    image_column RECORD;
    portfolio_columns TEXT[];
    portfolio_definition TEXT[];
BEGIN
    IF EXISTS (
        SELECT 1
        FROM (VALUES ('anon'), ('authenticated'), ('postgres'), ('service_role'))
            AS required_roles(role_name)
        WHERE NOT EXISTS (
            SELECT 1 FROM pg_roles r WHERE r.rolname = required_roles.role_name
        )
    ) THEN
        RAISE EXCEPTION 'Required database roles are missing. Review the target environment.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_class
        WHERE oid = 'public.vendor_portfolio'::REGCLASS
          AND relkind = 'r' AND relrowsecurity
    ) THEN
        RAISE EXCEPTION 'Unexpected vendor_portfolio table type or disabled RLS.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_class
        WHERE oid = 'public.users'::REGCLASS
          AND relkind = 'r' AND relrowsecurity
    ) THEN
        RAISE EXCEPTION 'Unexpected users table type or disabled RLS.';
    END IF;

    IF row_security_active('public.vendor_portfolio'::REGCLASS) THEN
        RAISE EXCEPTION 'Migration role cannot verify the complete portfolio baseline.';
    END IF;

    SELECT
        array_agg(a.attname::TEXT ORDER BY a.attnum),
        array_agg(
            format('%s:%s:%s', a.attname, format_type(a.atttypid, a.atttypmod),
                CASE WHEN a.attnotnull THEN 'NOT NULL' ELSE 'NULL' END)
            ORDER BY a.attnum
        )
    INTO portfolio_columns, portfolio_definition
    FROM pg_attribute a
    WHERE a.attrelid = 'public.vendor_portfolio'::REGCLASS
      AND a.attnum > 0 AND NOT a.attisdropped;

    IF 'created_at' = ANY(portfolio_columns) THEN
        RAISE EXCEPTION 'vendor_portfolio.created_at already exists. Review schema drift.';
    END IF;

    IF portfolio_definition IS DISTINCT FROM ARRAY[
        'portfolio_id:uuid:NOT NULL',
        'vendor_id:uuid:NOT NULL',
        'image_url:text:NOT NULL',
        'description:text:NULL'
    ]::TEXT[] THEN
        RAISE EXCEPTION 'Unexpected vendor_portfolio column definitions. Stop for review.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_attribute a
        JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attrelid = 'public.vendor_portfolio'::REGCLASS
          AND a.attname = 'portfolio_id'
          AND pg_get_expr(d.adbin, d.adrelid) IN (
              'gen_random_uuid()', 'extensions.gen_random_uuid()', 'pg_catalog.gen_random_uuid()'
          )
    ) THEN
        RAISE EXCEPTION 'Unexpected portfolio_id default. Review UUID generation.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attname = 'portfolio_id'
        WHERE c.conrelid = 'public.vendor_portfolio'::REGCLASS
          AND c.contype = 'p'
          AND c.conname = 'vendor_portfolio_pkey'
          AND c.conkey = ARRAY[a.attnum]::SMALLINT[]
          AND c.convalidated
    ) THEN
        RAISE EXCEPTION 'Expected vendor_portfolio primary key is missing or changed.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_attribute source_column
          ON source_column.attrelid = c.conrelid AND source_column.attname = 'vendor_id'
        JOIN pg_attribute target_column
          ON target_column.attrelid = c.confrelid AND target_column.attname = 'vendor_id'
        WHERE c.conrelid = 'public.vendor_portfolio'::REGCLASS
          AND c.confrelid = 'public.vendors'::REGCLASS
          AND c.contype = 'f'
          AND c.conkey = ARRAY[source_column.attnum]::SMALLINT[]
          AND c.confkey = ARRAY[target_column.attnum]::SMALLINT[]
          AND c.confupdtype = 'c' AND c.confdeltype = 'c'
          AND c.convalidated
    ) THEN
        RAISE EXCEPTION 'Expected Vendor ownership foreign key or cascade behavior changed.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_index i
        JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attname = 'vendor_id'
        WHERE i.indrelid = 'public.vendor_portfolio'::REGCLASS
          AND i.indexrelid = to_regclass('public.idx_vendor_portfolio_vendor_id')
          AND i.indisvalid AND i.indisready
          AND i.indnkeyatts = 1 AND i.indkey[0] = a.attnum
          AND i.indpred IS NULL
    ) THEN
        RAISE EXCEPTION 'Existing portfolio Vendor lookup index is missing or changed.';
    END IF;

    IF to_regclass('public.idx_vendor_portfolio_vendor_created_at_id') IS NOT NULL THEN
        RAISE EXCEPTION 'Proposed portfolio ordering index already exists.';
    END IF;

    -- Inspect the shared column definition only. Do not read user image values.
    SELECT a.atttypid, a.attnotnull, a.atthasdef, a.attgenerated
    INTO image_column
    FROM pg_attribute a
    WHERE a.attrelid = 'public.users'::REGCLASS
      AND a.attname = 'profile_image'
      AND a.attnum > 0 AND NOT a.attisdropped;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Expected users.profile_image column is missing.';
    END IF;

    IF image_column.atttypid <> 'text'::REGTYPE
       OR image_column.attnotnull OR image_column.atthasdef
       OR image_column.attgenerated <> '' THEN
        RAISE EXCEPTION 'Unexpected users.profile_image definition. Stop for review.';
    END IF;

    -- Structural checks only. Full policy expression review is mandatory.
    IF (
        SELECT count(*) FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'vendor_portfolio'
    ) <> 2 THEN
        RAISE EXCEPTION 'Unexpected vendor_portfolio policy count. Review deployed RLS.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'vendor_portfolio'
          AND policyname = 'vendor_portfolio_select' AND cmd = 'SELECT'
          AND permissive = 'PERMISSIVE' AND roles = ARRAY['authenticated']::NAME[]
          AND qual IS NOT NULL
    ) OR NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'vendor_portfolio'
          AND policyname = 'vendor_portfolio_manage_own' AND cmd = 'ALL'
          AND permissive = 'PERMISSIVE' AND roles = ARRAY['authenticated']::NAME[]
          AND qual IS NOT NULL AND with_check IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Expected vendor_portfolio policies are missing or changed.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'users'
          AND policyname = 'users_select_own_or_admin' AND cmd = 'SELECT'
    ) OR NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'users'
          AND policyname = 'users_update_own_or_admin' AND cmd = 'UPDATE'
    ) THEN
        RAISE EXCEPTION 'Expected shared users policies are missing or changed.';
    END IF;

    IF EXISTS (SELECT 1 FROM public.vendor_portfolio) THEN
        RAISE EXCEPTION 'Portfolio records now exist. Review existing data before migration.';
    END IF;

    -- Prior administrative TRUNCATE revocation is allowed.
    FOREACH app_role IN ARRAY ARRAY['anon', 'authenticated']
    LOOP
        IF EXISTS (
            SELECT 1 FROM pg_roles
            WHERE rolname = app_role AND (rolsuper OR rolbypassrls)
        ) THEN
            RAISE EXCEPTION 'Unexpected RLS bypass capability for role %.', app_role;
        END IF;

        IF has_table_privilege(app_role, 'public.vendor_portfolio', 'SELECT, INSERT, UPDATE, DELETE')
           OR has_any_column_privilege(app_role, 'public.vendor_portfolio', 'SELECT, INSERT, UPDATE') THEN
            RAISE EXCEPTION 'Unexpected portfolio read/write privileges for role %.', app_role;
        END IF;

        IF has_column_privilege(app_role, 'public.users', 'profile_image', 'UPDATE') THEN
            RAISE EXCEPTION 'Unexpected profile_image UPDATE access for role %.', app_role;
        END IF;
    END LOOP;

    IF NOT has_column_privilege('authenticated', 'public.users', 'profile_image', 'SELECT') THEN
        RAISE EXCEPTION 'Expected profile_image SELECT permission is missing.';
    END IF;

    IF NOT has_column_privilege('authenticated', 'public.users', 'full_name', 'UPDATE') THEN
        RAISE EXCEPTION 'Expected users.full_name UPDATE permission is missing.';
    END IF;

    IF has_table_privilege('authenticated', 'public.users', 'UPDATE') THEN
        RAISE EXCEPTION 'Unexpected unrestricted authenticated users UPDATE privilege.';
    END IF;
END;
$$;

-- 2. Remove direct TRUNCATE access and check inherited and PUBLIC privileges.
REVOKE TRUNCATE ON TABLE public.vendor_portfolio FROM anon, authenticated;

DO $$
DECLARE
    app_role TEXT;
BEGIN
    FOREACH app_role IN ARRAY ARRAY['anon', 'authenticated']
    LOOP
        IF has_table_privilege(app_role, 'public.vendor_portfolio', 'TRUNCATE') THEN
            RAISE EXCEPTION 'Role % retains effective portfolio TRUNCATE access. Review inherited and PUBLIC grants.', app_role;
        END IF;
    END LOOP;
END;
$$;

-- 3. Support deterministic newest-first retrieval.
ALTER TABLE public.vendor_portfolio
    ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX idx_vendor_portfolio_vendor_created_at_id
    ON public.vendor_portfolio (vendor_id, created_at DESC, portfolio_id DESC);

-- 4. Only approved columns are readable, subject to existing RLS.
GRANT SELECT (portfolio_id, vendor_id, image_url, description, created_at)
    ON TABLE public.vendor_portfolio TO authenticated;

-- 5. Abort the transaction if final effective access differs from the plan.
DO $$
DECLARE
    app_role TEXT;
    portfolio_column TEXT;
BEGIN
    FOREACH app_role IN ARRAY ARRAY['anon', 'authenticated']
    LOOP
        IF has_table_privilege(app_role, 'public.vendor_portfolio', 'TRUNCATE, INSERT, UPDATE, DELETE')
           OR has_any_column_privilege(app_role, 'public.vendor_portfolio', 'INSERT, UPDATE') THEN
            RAISE EXCEPTION 'Unexpected effective portfolio mutation privileges for role %.', app_role;
        END IF;

        IF has_column_privilege(app_role, 'public.users', 'profile_image', 'UPDATE') THEN
            RAISE EXCEPTION 'Unexpected profile_image UPDATE permission for role %.', app_role;
        END IF;
    END LOOP;

    IF has_table_privilege('anon', 'public.vendor_portfolio', 'SELECT')
       OR has_any_column_privilege('anon', 'public.vendor_portfolio', 'SELECT') THEN
        RAISE EXCEPTION 'Anonymous portfolio SELECT access is not permitted.';
    END IF;

    FOREACH portfolio_column IN ARRAY ARRAY[
        'portfolio_id', 'vendor_id', 'image_url', 'description', 'created_at'
    ]
    LOOP
        IF NOT has_column_privilege('authenticated', 'public.vendor_portfolio', portfolio_column, 'SELECT') THEN
            RAISE EXCEPTION 'Authenticated portfolio SELECT missing for column %.', portfolio_column;
        END IF;
    END LOOP;

    IF has_table_privilege('authenticated', 'public.vendor_portfolio', 'SELECT') THEN
        RAISE EXCEPTION 'Unexpected table-wide portfolio SELECT privilege.';
    END IF;

    IF NOT has_column_privilege('authenticated', 'public.users', 'profile_image', 'SELECT')
       OR NOT has_column_privilege('authenticated', 'public.users', 'full_name', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.users', 'UPDATE') THEN
        RAISE EXCEPTION 'Existing shared users permissions changed unexpectedly.';
    END IF;

    IF (
        SELECT count(*) FROM pg_class
        WHERE oid IN ('public.vendor_portfolio'::REGCLASS, 'public.users'::REGCLASS)
          AND relrowsecurity
    ) <> 2 THEN
        RAISE EXCEPTION 'Required RLS protection is unavailable.';
    END IF;
END;
$$;

COMMIT;


-- ============================================
-- EventHub Database Verification
-- ============================================

-- 1. Verify total number of tables

SELECT COUNT(*) AS total_tables
FROM information_schema.tables
WHERE table_schema = 'public'
AND table_type = 'BASE TABLE';


-- 2. Verify RLS enabled tables

SELECT
    COUNT(*) AS total_tables,
    COUNT(*) FILTER (
        WHERE rowsecurity = TRUE
    ) AS rls_enabled_tables
FROM pg_tables
WHERE schemaname = 'public';

-- 3. Verify RLS policy counts per table

SELECT
    tablename,
    COUNT(*) AS policy_count
FROM pg_policies
WHERE schemaname = 'public'
GROUP BY tablename
ORDER BY tablename;

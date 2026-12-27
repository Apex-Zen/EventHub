-- ============================================================================
-- EventHub Migration 010 verification queries
-- Read-only: this file contains SELECT statements only.
-- Run after Migration 010 has been applied by an authorized operator.
-- ============================================================================

-- 1. Added columns and their nullability/defaults.
-- Expected: conversations.event_id UUID NULL, event_channel varchar(20) NULL;
-- notifications.target_path TEXT NULL, action_label varchar(100) NULL.
SELECT
    table_name,
    column_name,
    data_type,
    character_maximum_length,
    is_nullable,
    column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
      (table_name = 'conversations'
       AND column_name IN ('event_id', 'event_channel'))
      OR
      (table_name = 'notifications'
       AND column_name IN ('target_path', 'action_label'))
  )
ORDER BY table_name, ordinal_position;

-- 2. New constraints, including semantically equivalent constraints under a
-- different name. Expected: event FK with RESTRICT delete/CASCADE update;
-- event/channel/event_group check; internal-path check. There is intentionally
-- no action_label check.
SELECT
    c.conrelid::regclass AS table_name,
    c.conname,
    c.contype,
    pg_get_constraintdef(c.oid) AS definition,
    c.convalidated,
    CASE
        WHEN c.contype = 'f'
         AND c.conrelid = 'public.conversations'::regclass
         AND c.confrelid = 'public.events'::regclass
         AND c.conkey = ARRAY[(
             SELECT a.attnum FROM pg_attribute a
              WHERE a.attrelid = 'public.conversations'::regclass
                AND a.attname = 'event_id' AND NOT a.attisdropped
         )]::SMALLINT[]
         AND c.confkey = ARRAY[(
             SELECT a.attnum FROM pg_attribute a
              WHERE a.attrelid = 'public.events'::regclass
                AND a.attname = 'event_id' AND NOT a.attisdropped
         )]::SMALLINT[]
         AND c.confdeltype = 'r' AND c.confupdtype = 'c'
         AND c.convalidated
            THEN 'event_fk_equivalent'
        WHEN c.contype = 'c'
         AND c.conrelid = 'public.conversations'::regclass
         AND c.convalidated
         AND pg_get_constraintdef(c.oid) ILIKE '%event_id IS NULL%'
         AND pg_get_constraintdef(c.oid) ILIKE '%event_channel IS NULL%'
         AND pg_get_constraintdef(c.oid) ILIKE '%event_channel IS NOT NULL%'
         AND pg_get_constraintdef(c.oid) ILIKE '%event_id IS NOT NULL%'
         AND pg_get_constraintdef(c.oid) ILIKE '%conversation_type%event_group%'
         AND pg_get_constraintdef(c.oid) ILIKE '%client%'
         AND pg_get_constraintdef(c.oid) ILIKE '%vendor%'
         AND pg_get_constraintdef(c.oid) ILIKE '%staff%'
            THEN 'event_channel_check_candidate'
        WHEN c.contype = 'c'
         AND c.conrelid = 'public.notifications'::regclass
         AND c.convalidated
         AND pg_get_constraintdef(c.oid) ILIKE '%left(target_path, 1)%'
         AND pg_get_constraintdef(c.oid) ILIKE '%left(target_path, 2)%'
         AND pg_get_constraintdef(c.oid) ILIKE '%chr(92)%'
            THEN 'target_path_check_candidate'
        ELSE 'other'
    END AS migration_010_match
FROM pg_constraint c
WHERE c.conrelid IN (
    'public.conversations'::regclass,
    'public.notifications'::regclass
)
  AND (
      c.conname IN (
          'fk_conversations_event',
          'ck_conversations_event_channel',
          'ck_notifications_target_path_internal'
      )
      OR (
          c.contype = 'f'
          AND c.conrelid = 'public.conversations'::regclass
          AND c.confrelid = 'public.events'::regclass
          AND c.conkey = ARRAY[(
              SELECT a.attnum FROM pg_attribute a
               WHERE a.attrelid = 'public.conversations'::regclass
                 AND a.attname = 'event_id' AND NOT a.attisdropped
          )]::SMALLINT[]
          AND c.confkey = ARRAY[(
              SELECT a.attnum FROM pg_attribute a
               WHERE a.attrelid = 'public.events'::regclass
                 AND a.attname = 'event_id' AND NOT a.attisdropped
          )]::SMALLINT[]
      )
      OR (
          c.contype = 'c'
          AND c.conrelid = 'public.conversations'::regclass
          AND c.conkey @> ARRAY[
              (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.conversations'::regclass AND attname = 'event_id' AND NOT attisdropped),
              (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.conversations'::regclass AND attname = 'event_channel' AND NOT attisdropped),
              (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.conversations'::regclass AND attname = 'conversation_type' AND NOT attisdropped)
          ]::SMALLINT[]
      )
      OR (
          c.contype = 'c'
          AND c.conrelid = 'public.notifications'::regclass
          AND c.conkey @> ARRAY[(
              SELECT attnum FROM pg_attribute
               WHERE attrelid = 'public.notifications'::regclass
                 AND attname = 'target_path' AND NOT attisdropped
          )]::SMALLINT[]
      )
  )
ORDER BY table_name, c.conname;

-- 3. RLS enablement and the conversation insert policy.
-- Expected: all *_valid fields true. The completion comment is checked against
-- the actual normalized WITH CHECK expression, not treated as proof by itself.
SELECT
    c.relname AS table_name,
    c.relrowsecurity AS rls_enabled,
    p.polname AS policy_name,
    p.polcmd AS command,
    ARRAY(
        SELECT r.rolname
        FROM pg_roles r
        WHERE r.oid = ANY (p.polroles)
        ORDER BY r.rolname
    ) AS roles,
    pg_get_expr(p.polqual, p.polrelid) AS using_expression,
    pg_get_expr(p.polwithcheck, p.polrelid) AS with_check_expression,
    obj_description(p.oid, 'pg_policy') AS policy_comment,
    p.polcmd = 'a' AS command_valid,
    p.polpermissive AS permissive_policy,
    cardinality(p.polroles) = 1
      AND p.polroles[1] = (SELECT oid FROM pg_roles WHERE rolname = 'authenticated')
        AS authenticated_role_only,
    position('current_user_id()isnotnull' IN normalized.check_expression) > 0
      AND position('event_idisnull' IN normalized.check_expression) > 0
      AND position('event_idisnotnull' IN normalized.check_expression) > 0
      AND position('conversation_type=''event_group''' IN normalized.check_expression) > 0
      AND position('event_channel=''client''' IN normalized.check_expression) > 0
      AND position('event_channel=''vendor''' IN normalized.check_expression) > 0
      AND position('event_channel=''staff''' IN normalized.check_expression) > 0
      AND position('has_permission(''events.manage_all''' IN normalized.check_expression) > 0
      AND position('current_client_id()' IN normalized.check_expression) > 0
      AND position('current_vendor_id()' IN normalized.check_expression) > 0
      AND position('is_assigned_to_event(' IN normalized.check_expression) > 0
      AND position('assignment_status' IN normalized.check_expression) > 0
      AND position('''pending''' IN normalized.check_expression) > 0
      AND position('''confirmed''' IN normalized.check_expression) > 0
      AND position('''in_progress''' IN normalized.check_expression) > 0
      AND position('''completed''' IN normalized.check_expression) > 0
        AS policy_definition_valid,
    left(obj_description(p.oid, 'pg_policy'),
         length('EventHub Migration 010: authorized event conversation creation; check_md5='))
        = 'EventHub Migration 010: authorized event conversation creation; check_md5='
      AND right(obj_description(p.oid, 'pg_policy'), 32) = md5(normalized.check_expression)
        AS completion_marker_matches_definition
FROM pg_class c
LEFT JOIN pg_policy p
       ON p.polrelid = c.oid
      AND p.polname = 'conversations_insert'
CROSS JOIN LATERAL (
    SELECT replace(
        regexp_replace(
            lower(pg_get_expr(p.polwithcheck, p.polrelid)),
            '[[:space:]()]', '', 'g'
        ),
        'public.', ''
    ) AS check_expression
) AS normalized
WHERE c.oid = 'public.conversations'::regclass;

-- 3b. Participant writes must remain behind the server-side API. Expected:
-- no authenticated INSERT policy on conversation_participants. The API must
-- authorize event membership before inserting participant rows using its
-- server-side Supabase client.
SELECT policyname, roles, cmd, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'conversation_participants'
  AND cmd = 'INSERT';

-- 4. Verify equivalent composite indexes, including indexes under another
-- name. Expected: one row per target if a valid, non-partial B-tree index has
-- the listed leading keys. Existing indexes with different names are valid.
WITH wanted(table_name, key_columns) AS (
    VALUES
        ('conversations', ARRAY['event_id', 'event_channel', 'created_at']::TEXT[]),
        ('messages', ARRAY['conversation_id', 'sent_at']::TEXT[]),
        ('ticket_checkins', ARRAY['gate_id', 'scanned_at']::TEXT[])
), index_keys AS (
    SELECT
        w.table_name,
        w.key_columns,
        index_class.relname AS index_name,
        i.indnkeyatts,
        i.indisvalid,
        i.indpred IS NULL AS is_non_partial,
        am.amname AS access_method,
        ARRAY(
            SELECT a.attname::TEXT
            FROM unnest(i.indkey::SMALLINT[]) WITH ORDINALITY AS k(attnum, ordinality)
            JOIN pg_attribute a
              ON a.attrelid = i.indrelid
             AND a.attnum = k.attnum
            WHERE k.ordinality <= cardinality(w.key_columns)
            ORDER BY k.ordinality
        ) AS leading_columns
    FROM wanted w
    JOIN pg_class table_class
      ON table_class.oid = to_regclass('public.' || w.table_name)
    JOIN pg_index i ON i.indrelid = table_class.oid
    JOIN pg_class index_class ON index_class.oid = i.indexrelid
    JOIN pg_am am ON am.oid = index_class.relam
)
SELECT
    w.table_name,
    w.key_columns AS required_leading_columns,
    COALESCE(
        array_agg(k.index_name) FILTER (
            WHERE k.indisvalid
              AND k.is_non_partial
              AND k.access_method = 'btree'
              AND k.indnkeyatts >= cardinality(w.key_columns)
              AND k.leading_columns = w.key_columns
        ),
        ARRAY[]::NAME[]
    ) AS equivalent_indexes,
    cardinality(
        COALESCE(
            array_agg(k.index_name) FILTER (
                WHERE k.indisvalid
                  AND k.is_non_partial
                  AND k.access_method = 'btree'
                  AND k.indnkeyatts >= cardinality(w.key_columns)
                  AND k.leading_columns = w.key_columns
            ),
            ARRAY[]::NAME[]
        )
    ) > 0 AS equivalent_index_exists
FROM wanted w
LEFT JOIN index_keys k ON k.table_name = w.table_name
GROUP BY w.table_name, w.key_columns
ORDER BY w.table_name;

-- 5. Show indexes on the affected tables for manual review of predicates,
-- ordering and names beyond the equivalence check above.
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('conversations', 'messages', 'ticket_checkins')
ORDER BY tablename, indexname;

-- 6. Confirm existing notification fields remain present and action_label has
-- no CHECK constraint. Expected: no constraint named for action_label.
SELECT
    c.conname,
    c.contype,
    pg_get_constraintdef(c.oid) AS definition
FROM pg_constraint c
WHERE c.conrelid = 'public.notifications'::regclass
  AND pg_get_constraintdef(c.oid) ILIKE '%action_label%';

-- 7. Existing Event Manager source data remains represented by the tables
-- used for finance and ticket check-in reporting. This is metadata-only.
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN (
      'payments', 'payment_milestones', 'payment_release_decisions',
      'payouts', 'tickets', 'ticket_orders', 'ticket_checkins', 'event_gates'
  )
ORDER BY table_name;

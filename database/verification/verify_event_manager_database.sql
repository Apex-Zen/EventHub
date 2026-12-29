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

-- 2. New constraints. Check-constraint markers bind the full PostgreSQL
-- deparse, not selected text fragments. The FK's catalog attributes are checked
-- directly. An equivalent FK under another name is also shown.
SELECT
    c.conrelid::regclass AS table_name,
    c.conname,
    c.contype,
    pg_get_constraintdef(c.oid) AS definition,
    c.convalidated,
    obj_description(c.oid, 'pg_constraint') AS ownership_marker,
    CASE
        WHEN c.conrelid = 'public.conversations'::regclass
         AND c.conname = 'fk_conversations_event'
         AND c.contype = 'f'
            THEN obj_description(c.oid, 'pg_constraint') = 'EventHub Migration 010 managed constraint'
        WHEN c.contype = 'c'
         AND (
             (c.conrelid = 'public.conversations'::regclass AND c.conname = 'ck_conversations_event_channel')
             OR (c.conrelid = 'public.notifications'::regclass AND c.conname = 'ck_notifications_target_path_internal')
         )
            THEN obj_description(c.oid, 'pg_constraint') IS NOT NULL
             AND length(obj_description(c.oid, 'pg_constraint')) =
                 length('EventHub Migration 010 managed constraint; check_md5=') + 32
             AND left(obj_description(c.oid, 'pg_constraint'),
                      length('EventHub Migration 010 managed constraint; check_md5=')) =
                 'EventHub Migration 010 managed constraint; check_md5='
             AND right(obj_description(c.oid, 'pg_constraint'), 32) ~ '^[0-9a-f]{32}$'
             AND right(obj_description(c.oid, 'pg_constraint'), 32) = md5(pg_get_constraintdef(c.oid))
        ELSE FALSE
    END AS ownership_marker_valid,
    CASE
        WHEN c.contype = 'f'
         AND c.conrelid = 'public.conversations'::regclass
         AND c.conname = 'fk_conversations_event'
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
         AND c.confmatchtype = 's'
         AND NOT c.condeferrable AND NOT c.condeferred
         AND c.convalidated
         AND obj_description(c.oid, 'pg_constraint') = 'EventHub Migration 010 managed constraint'
            THEN 'event_fk_valid'
        WHEN c.contype = 'f'
         AND c.conrelid = 'public.conversations'::regclass
         AND c.confrelid = 'public.events'::regclass
         AND c.conkey = ARRAY[(SELECT a.attnum FROM pg_attribute a
             WHERE a.attrelid = 'public.conversations'::regclass AND a.attname = 'event_id' AND NOT a.attisdropped)]::SMALLINT[]
         AND c.confkey = ARRAY[(SELECT a.attnum FROM pg_attribute a
             WHERE a.attrelid = 'public.events'::regclass AND a.attname = 'event_id' AND NOT a.attisdropped)]::SMALLINT[]
         AND c.confdeltype = 'r' AND c.confupdtype = 'c'
         AND c.confmatchtype = 's' AND NOT c.condeferrable AND NOT c.condeferred
         AND c.convalidated
            THEN 'equivalent_event_fk_under_other_name'
        WHEN c.contype = 'c'
         AND c.conrelid = 'public.conversations'::regclass
         AND c.conname = 'ck_conversations_event_channel'
         AND c.convalidated
         AND cardinality(c.conkey) = 3
         AND c.conkey @> ARRAY[
             (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.conversations'::regclass AND attname = 'event_id' AND NOT attisdropped),
             (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.conversations'::regclass AND attname = 'event_channel' AND NOT attisdropped),
             (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.conversations'::regclass AND attname = 'conversation_type' AND NOT attisdropped)
         ]::SMALLINT[]
         AND c.conkey <@ ARRAY[
             (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.conversations'::regclass AND attname = 'event_id' AND NOT attisdropped),
             (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.conversations'::regclass AND attname = 'event_channel' AND NOT attisdropped),
             (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.conversations'::regclass AND attname = 'conversation_type' AND NOT attisdropped)
         ]::SMALLINT[]
         AND obj_description(c.oid, 'pg_constraint') IS NOT NULL
         AND length(obj_description(c.oid, 'pg_constraint')) =
             length('EventHub Migration 010 managed constraint; check_md5=') + 32
         AND left(obj_description(c.oid, 'pg_constraint'),
                  length('EventHub Migration 010 managed constraint; check_md5=')) =
             'EventHub Migration 010 managed constraint; check_md5='
         AND right(obj_description(c.oid, 'pg_constraint'), 32) ~ '^[0-9a-f]{32}$'
         AND right(obj_description(c.oid, 'pg_constraint'), 32) = md5(pg_get_constraintdef(c.oid))
            THEN 'event_channel_check_valid'
        WHEN c.contype = 'c'
         AND c.conrelid = 'public.notifications'::regclass
         AND c.conname = 'ck_notifications_target_path_internal'
         AND c.convalidated
         AND c.conkey = ARRAY[(SELECT attnum FROM pg_attribute
             WHERE attrelid = 'public.notifications'::regclass AND attname = 'target_path' AND NOT attisdropped)]::SMALLINT[]
         AND obj_description(c.oid, 'pg_constraint') IS NOT NULL
         AND length(obj_description(c.oid, 'pg_constraint')) =
             length('EventHub Migration 010 managed constraint; check_md5=') + 32
         AND left(obj_description(c.oid, 'pg_constraint'),
                  length('EventHub Migration 010 managed constraint; check_md5=')) =
             'EventHub Migration 010 managed constraint; check_md5='
         AND right(obj_description(c.oid, 'pg_constraint'), 32) ~ '^[0-9a-f]{32}$'
         AND right(obj_description(c.oid, 'pg_constraint'), 32) = md5(pg_get_constraintdef(c.oid))
            THEN 'target_path_check_valid'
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
  )
ORDER BY table_name, c.conname;

-- 3. RLS enablement and the conversation insert policy.
-- Expected: all *_valid fields true. The exact marker format and checksum bind
-- the complete normalized WITH CHECK deparse; fragment-only checks are avoided.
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
    CASE
        WHEN p.oid IS NULL
          OR obj_description(p.oid, 'pg_policy') IS NULL
          OR deparsed.check_expression IS NULL THEN FALSE
        ELSE length(obj_description(p.oid, 'pg_policy')) =
                 length('EventHub Migration 010: authorized event conversation creation; check_md5=') + 32
         AND left(obj_description(p.oid, 'pg_policy'),
                  length('EventHub Migration 010: authorized event conversation creation; check_md5=')) =
             'EventHub Migration 010: authorized event conversation creation; check_md5='
         AND right(obj_description(p.oid, 'pg_policy'), 32) ~ '^[0-9a-f]{32}$'
         AND right(obj_description(p.oid, 'pg_policy'), 32) = md5(deparsed.check_expression)
    END AS policy_definition_valid,
    CASE
        WHEN p.oid IS NULL OR deparsed.check_expression IS NULL THEN FALSE
        ELSE obj_description(p.oid, 'pg_policy') IS NOT NULL
         AND length(obj_description(p.oid, 'pg_policy')) =
                 length('EventHub Migration 010: authorized event conversation creation; check_md5=') + 32
         AND left(obj_description(p.oid, 'pg_policy'),
                  length('EventHub Migration 010: authorized event conversation creation; check_md5=')) =
             'EventHub Migration 010: authorized event conversation creation; check_md5='
         AND right(obj_description(p.oid, 'pg_policy'), 32) ~ '^[0-9a-f]{32}$'
         AND right(obj_description(p.oid, 'pg_policy'), 32) = md5(deparsed.check_expression)
    END
        AS completion_marker_matches_definition
FROM pg_class c
LEFT JOIN pg_policy p
       ON p.polrelid = c.oid
      AND p.polname = 'conversations_insert'
CROSS JOIN LATERAL (
    SELECT replace(
        replace(
            replace(
                replace(
                    replace(pg_get_expr(p.polwithcheck, p.polrelid),
                            'public.current_user_id(', 'current_user_id('),
                    'public.has_permission(', 'has_permission('),
                'public.current_client_id(', 'current_client_id('),
            'public.current_vendor_id(', 'current_vendor_id('),
        'public.is_assigned_to_event(', 'is_assigned_to_event(') AS check_expression
) AS deparsed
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

-- 4. Verify indexes using the same key layout and catalog properties as the
-- migration: ready/valid, non-unique, non-partial, no expressions or included
-- columns, default opclasses/collations, and accepted sort options.
WITH wanted(table_name, key_columns, descending_options, ascending_options) AS (
    VALUES
        ('conversations', ARRAY['event_id', 'event_channel', 'created_at']::TEXT[], ARRAY[0, 0, 3]::SMALLINT[], ARRAY[0, 0, 0]::SMALLINT[]),
        ('messages', ARRAY['conversation_id', 'sent_at']::TEXT[], ARRAY[0, 3]::SMALLINT[], ARRAY[0, 0]::SMALLINT[]),
        ('ticket_checkins', ARRAY['gate_id', 'scanned_at']::TEXT[], ARRAY[0, 3]::SMALLINT[], ARRAY[0, 0]::SMALLINT[])
), index_keys AS (
    SELECT
        w.table_name,
        w.key_columns,
        index_class.relname AS index_name,
        i.indnkeyatts,
        i.indnatts,
        i.indisvalid,
        i.indisready,
        i.indisunique,
        i.indpred IS NULL AS is_non_partial,
        i.indexprs IS NULL AS has_no_expressions,
        i.indoption::SMALLINT[] AS sort_options,
        am.amname AS access_method,
        NOT EXISTS (
            SELECT 1
              FROM unnest(i.indkey::SMALLINT[]) WITH ORDINALITY AS k(attnum, ordinality)
              JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
              JOIN unnest(i.indclass::OID[]) WITH ORDINALITY AS o(opclass_oid, ordinality)
                ON o.ordinality = k.ordinality
              JOIN pg_opclass opc ON opc.oid = o.opclass_oid
              JOIN unnest(i.indcollation::OID[]) WITH ORDINALITY AS col(collation_oid, ordinality)
                ON col.ordinality = k.ordinality
             WHERE k.ordinality <= i.indnkeyatts
               AND (NOT opc.opcdefault OR opc.opcmethod <> am.oid OR col.collation_oid <> a.attcollation)
        ) AS default_opclasses_and_collations,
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
              AND k.indisready
              AND NOT k.indisunique
              AND k.is_non_partial
              AND k.has_no_expressions
              AND k.access_method = 'btree'
              AND k.indnkeyatts = cardinality(w.key_columns)
              AND k.indnatts = cardinality(w.key_columns)
              AND k.default_opclasses_and_collations
              AND (k.sort_options = w.descending_options OR k.sort_options = w.ascending_options)
              AND k.leading_columns = w.key_columns
        ),
        ARRAY[]::NAME[]
    ) AS equivalent_indexes,
    cardinality(
        COALESCE(
            array_agg(k.index_name) FILTER (
                WHERE k.indisvalid
                  AND k.indisready
                  AND NOT k.indisunique
                  AND k.is_non_partial
                  AND k.has_no_expressions
                  AND k.access_method = 'btree'
                  AND k.indnkeyatts = cardinality(w.key_columns)
                  AND k.indnatts = cardinality(w.key_columns)
                  AND k.default_opclasses_and_collations
                  AND (k.sort_options = w.descending_options OR k.sort_options = w.ascending_options)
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

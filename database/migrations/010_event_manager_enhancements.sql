-- ============================================================================
-- Migration 010: Event Manager conversation and notification enhancements
-- Depends on: 001, 003, 005, 008, 009
-- ============================================================================
-- Adds event/channel context to conversations and UI action references to
-- notifications. Existing non-event conversations and notification rows are
-- retained. This migration intentionally does not alter payment behavior.
-- Event-linked conversations use the existing conversation_type value
-- 'event_group'. Conversation participants are not inserted by this migration:
-- a server-side API must authorize event membership and create participants.
--
-- Index creation checks for valid, non-partial B-tree indexes with equivalent
-- leading key columns before creating any index. An existing target index name
-- with a non-equivalent definition raises an error rather than being replaced.
--
-- Policy replacement is guarded: it requires RLS and the Migration 009
-- conversations_insert baseline, or the marker installed by this migration.
-- Unexpected live policy definitions cause the transaction to fail safely.
-- ============================================================================

BEGIN;

DO $migration$
DECLARE
    v_attnum SMALLINT;
    v_type TEXT;
    v_not_null BOOLEAN;
    v_comment TEXT;
BEGIN
    -- Record ownership of newly-added fields so rollback never drops a
    -- pre-existing equivalent column.
    IF NOT EXISTS (
        SELECT 1 FROM pg_attribute
         WHERE attrelid = 'public.conversations'::regclass
           AND attname = 'event_id' AND NOT attisdropped
    ) THEN
        ALTER TABLE public.conversations ADD COLUMN event_id UUID;
        COMMENT ON COLUMN public.conversations.event_id
            IS 'EventHub Migration 010 managed column';
    ELSE
        SELECT a.attnum, format_type(a.atttypid, a.atttypmod), a.attnotnull,
               col_description(a.attrelid, a.attnum)
          INTO v_attnum, v_type, v_not_null, v_comment
          FROM pg_attribute a
         WHERE a.attrelid = 'public.conversations'::regclass
           AND a.attname = 'event_id' AND NOT a.attisdropped;
        IF v_type <> 'uuid' OR v_not_null
           OR v_comment IS DISTINCT FROM 'EventHub Migration 010 managed column' THEN
            RAISE EXCEPTION 'public.conversations.event_id already exists and is not owned by Migration 010';
        END IF;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_attribute
         WHERE attrelid = 'public.conversations'::regclass
           AND attname = 'event_channel' AND NOT attisdropped
    ) THEN
        ALTER TABLE public.conversations ADD COLUMN event_channel VARCHAR(20);
        COMMENT ON COLUMN public.conversations.event_channel
            IS 'EventHub Migration 010 managed column';
    ELSE
        SELECT a.attnum, format_type(a.atttypid, a.atttypmod), a.attnotnull,
               col_description(a.attrelid, a.attnum)
          INTO v_attnum, v_type, v_not_null, v_comment
          FROM pg_attribute a
         WHERE a.attrelid = 'public.conversations'::regclass
           AND a.attname = 'event_channel' AND NOT a.attisdropped;
        IF v_type <> 'character varying(20)' OR v_not_null
           OR v_comment IS DISTINCT FROM 'EventHub Migration 010 managed column' THEN
            RAISE EXCEPTION 'public.conversations.event_channel already exists and is not owned by Migration 010';
        END IF;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_attribute
         WHERE attrelid = 'public.notifications'::regclass
           AND attname = 'target_path' AND NOT attisdropped
    ) THEN
        ALTER TABLE public.notifications ADD COLUMN target_path TEXT;
        COMMENT ON COLUMN public.notifications.target_path
            IS 'EventHub Migration 010 managed column';
    ELSE
        SELECT a.attnum, format_type(a.atttypid, a.atttypmod), a.attnotnull,
               col_description(a.attrelid, a.attnum)
          INTO v_attnum, v_type, v_not_null, v_comment
          FROM pg_attribute a
         WHERE a.attrelid = 'public.notifications'::regclass
           AND a.attname = 'target_path' AND NOT a.attisdropped;
        IF v_type <> 'text' OR v_not_null
           OR v_comment IS DISTINCT FROM 'EventHub Migration 010 managed column' THEN
            RAISE EXCEPTION 'public.notifications.target_path already exists and is not owned by Migration 010';
        END IF;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_attribute
         WHERE attrelid = 'public.notifications'::regclass
           AND attname = 'action_label' AND NOT attisdropped
    ) THEN
        ALTER TABLE public.notifications ADD COLUMN action_label VARCHAR(100);
        COMMENT ON COLUMN public.notifications.action_label
            IS 'EventHub Migration 010 managed column';
    ELSE
        SELECT a.attnum, format_type(a.atttypid, a.atttypmod), a.attnotnull,
               col_description(a.attrelid, a.attnum)
          INTO v_attnum, v_type, v_not_null, v_comment
          FROM pg_attribute a
         WHERE a.attrelid = 'public.notifications'::regclass
           AND a.attname = 'action_label' AND NOT a.attisdropped;
        IF v_type <> 'character varying(100)' OR v_not_null
           OR v_comment IS DISTINCT FROM 'EventHub Migration 010 managed column' THEN
            RAISE EXCEPTION 'public.notifications.action_label already exists and is not owned by Migration 010';
        END IF;
    END IF;
END
$migration$;

DO $migration$
DECLARE
    v_event_id_attnum SMALLINT;
    v_event_channel_attnum SMALLINT;
    v_conversation_type_attnum SMALLINT;
    v_event_pk_attnum SMALLINT;
    v_constraint pg_catalog.pg_constraint%ROWTYPE;
    v_constraint_definition TEXT;
    v_equivalent_exists BOOLEAN;
BEGIN
    SELECT a.attnum
      INTO v_event_id_attnum
      FROM pg_attribute a
     WHERE a.attrelid = 'public.conversations'::regclass
       AND a.attname = 'event_id'
       AND NOT a.attisdropped;

    SELECT a.attnum
      INTO v_event_pk_attnum
      FROM pg_attribute a
     WHERE a.attrelid = 'public.events'::regclass
       AND a.attname = 'event_id'
       AND NOT a.attisdropped;

    SELECT a.attnum INTO v_event_channel_attnum
      FROM pg_attribute a
     WHERE a.attrelid = 'public.conversations'::regclass
       AND a.attname = 'event_channel' AND NOT a.attisdropped;

    SELECT a.attnum INTO v_conversation_type_attnum
      FROM pg_attribute a
     WHERE a.attrelid = 'public.conversations'::regclass
       AND a.attname = 'conversation_type' AND NOT a.attisdropped;

    SELECT c.*
      INTO v_constraint
      FROM pg_constraint c
     WHERE c.conrelid = 'public.conversations'::regclass
       AND c.conname = 'fk_conversations_event';

    IF FOUND THEN
        IF v_constraint.contype <> 'f'
           OR v_constraint.confrelid <> 'public.events'::regclass
           OR v_constraint.conkey <> ARRAY[v_event_id_attnum]::SMALLINT[]
           OR v_constraint.confkey <> ARRAY[v_event_pk_attnum]::SMALLINT[]
           OR v_constraint.confdeltype <> 'r'
       OR v_constraint.confupdtype <> 'c'
       OR NOT v_constraint.convalidated THEN
            RAISE EXCEPTION 'Constraint fk_conversations_event exists with an unexpected definition';
        END IF;
    ELSE
        SELECT EXISTS (
            SELECT 1
              FROM pg_constraint c
             WHERE c.conrelid = 'public.conversations'::regclass
               AND c.contype = 'f'
               AND c.confrelid = 'public.events'::regclass
               AND c.conkey = ARRAY[v_event_id_attnum]::SMALLINT[]
               AND c.confkey = ARRAY[v_event_pk_attnum]::SMALLINT[]
               AND c.confdeltype = 'r'
               AND c.confupdtype = 'c'
               AND c.convalidated
        ) INTO v_equivalent_exists;

        IF NOT v_equivalent_exists THEN
            IF EXISTS (
                SELECT 1
                  FROM pg_constraint c
                 WHERE c.conrelid = 'public.conversations'::regclass
                   AND c.contype = 'f'
                   AND c.confrelid = 'public.events'::regclass
                   AND c.conkey = ARRAY[v_event_id_attnum]::SMALLINT[]
                   AND c.confkey = ARRAY[v_event_pk_attnum]::SMALLINT[]
                   AND c.confdeltype = 'r'
                   AND c.confupdtype = 'c'
                   AND NOT c.convalidated
            ) THEN
                RAISE EXCEPTION 'An equivalent event foreign key exists but is not validated; inspect it instead of adding a duplicate';
            END IF;

            ALTER TABLE public.conversations
                ADD CONSTRAINT fk_conversations_event
                FOREIGN KEY (event_id)
                REFERENCES public.events(event_id)
                ON DELETE RESTRICT
                ON UPDATE CASCADE;
            COMMENT ON CONSTRAINT fk_conversations_event ON public.conversations
                IS 'EventHub Migration 010 managed constraint';
        END IF;
    END IF;

    SELECT c.*
      INTO v_constraint
      FROM pg_constraint c
     WHERE c.conrelid = 'public.conversations'::regclass
       AND c.conname = 'ck_conversations_event_channel';

    IF FOUND THEN
        v_constraint_definition := pg_get_constraintdef(v_constraint.oid);
        IF v_constraint.contype <> 'c'
           OR NOT v_constraint.convalidated
           OR NOT (v_constraint.conkey @> ARRAY[v_event_id_attnum, v_event_channel_attnum, v_conversation_type_attnum]::SMALLINT[]
                   AND v_constraint.conkey <@ ARRAY[v_event_id_attnum, v_event_channel_attnum, v_conversation_type_attnum]::SMALLINT[])
           OR v_constraint_definition NOT ILIKE '%event_channel IS NOT NULL%'
           OR v_constraint_definition NOT ILIKE '%event_id IS NULL%'
           OR v_constraint_definition NOT ILIKE '%event_id IS NOT NULL%'
           OR v_constraint_definition NOT ILIKE '%conversation_type%event_group%'
           OR v_constraint_definition NOT ILIKE '%client%'
           OR v_constraint_definition NOT ILIKE '%vendor%'
           OR v_constraint_definition NOT ILIKE '%staff%' THEN
            RAISE EXCEPTION 'Constraint ck_conversations_event_channel exists with an unexpected definition';
        END IF;
    ELSE
        SELECT EXISTS (
            SELECT 1
              FROM pg_constraint c
             WHERE c.conrelid = 'public.conversations'::regclass
               AND c.contype = 'c'
               AND c.conkey @> ARRAY[v_event_id_attnum, v_event_channel_attnum, v_conversation_type_attnum]::SMALLINT[]
               AND c.conkey <@ ARRAY[v_event_id_attnum, v_event_channel_attnum, v_conversation_type_attnum]::SMALLINT[]
               AND c.convalidated
               AND pg_get_constraintdef(c.oid) ILIKE '%event_channel IS NOT NULL%'
               AND pg_get_constraintdef(c.oid) ILIKE '%event_id IS NULL%'
               AND pg_get_constraintdef(c.oid) ILIKE '%event_id IS NOT NULL%'
               AND pg_get_constraintdef(c.oid) ILIKE '%conversation_type%event_group%'
               AND pg_get_constraintdef(c.oid) ILIKE '%client%'
               AND pg_get_constraintdef(c.oid) ILIKE '%vendor%'
               AND pg_get_constraintdef(c.oid) ILIKE '%staff%'
        ) INTO v_equivalent_exists;

        IF NOT v_equivalent_exists THEN
            IF EXISTS (
                SELECT 1
                  FROM pg_constraint c
                 WHERE c.conrelid = 'public.conversations'::regclass
                   AND c.contype = 'c'
                   AND c.conkey @> ARRAY[v_event_id_attnum, v_event_channel_attnum, v_conversation_type_attnum]::SMALLINT[]
                   AND c.conkey <@ ARRAY[v_event_id_attnum, v_event_channel_attnum, v_conversation_type_attnum]::SMALLINT[]
                   AND NOT c.convalidated
                   AND pg_get_constraintdef(c.oid) ILIKE '%event_channel IS NOT NULL%'
                   AND pg_get_constraintdef(c.oid) ILIKE '%event_id IS NULL%'
                   AND pg_get_constraintdef(c.oid) ILIKE '%event_id IS NOT NULL%'
                   AND pg_get_constraintdef(c.oid) ILIKE '%conversation_type%event_group%'
                   AND pg_get_constraintdef(c.oid) ILIKE '%client%'
                   AND pg_get_constraintdef(c.oid) ILIKE '%vendor%'
                   AND pg_get_constraintdef(c.oid) ILIKE '%staff%'
            ) THEN
                RAISE EXCEPTION 'An equivalent event/channel check exists but is not validated; inspect it instead of adding a duplicate';
            END IF;

            ALTER TABLE public.conversations
                ADD CONSTRAINT ck_conversations_event_channel
                CHECK (
                    (event_id IS NULL AND event_channel IS NULL)
                    OR (
                        event_id IS NOT NULL
                        AND event_channel IS NOT NULL
                        AND conversation_type = 'event_group'
                        AND event_channel IN ('client', 'vendor', 'staff')
                    )
                );
            COMMENT ON CONSTRAINT ck_conversations_event_channel ON public.conversations
                IS 'EventHub Migration 010 managed constraint';
        END IF;
    END IF;

    SELECT c.*
      INTO v_constraint
      FROM pg_constraint c
     WHERE c.conrelid = 'public.notifications'::regclass
       AND c.conname = 'ck_notifications_target_path_internal';

    IF FOUND THEN
        v_constraint_definition := pg_get_constraintdef(v_constraint.oid);
        IF v_constraint.contype <> 'c'
           OR NOT v_constraint.convalidated
           OR v_constraint.conkey <> ARRAY[(
               SELECT a.attnum FROM pg_attribute a
                WHERE a.attrelid = 'public.notifications'::regclass
                  AND a.attname = 'target_path' AND NOT a.attisdropped
           )]::SMALLINT[]
           OR v_constraint_definition NOT ILIKE '%left(target_path, 1)%'
           OR v_constraint_definition NOT ILIKE '%left(target_path, 2)%'
           OR v_constraint_definition NOT ILIKE '%chr(92)%' THEN
            RAISE EXCEPTION 'Constraint ck_notifications_target_path_internal exists with an unexpected definition';
        END IF;
    ELSE
        SELECT EXISTS (
            SELECT 1
              FROM pg_constraint c
             WHERE c.conrelid = 'public.notifications'::regclass
               AND c.contype = 'c'
               AND c.conkey = ARRAY[(
                   SELECT a.attnum FROM pg_attribute a
                    WHERE a.attrelid = 'public.notifications'::regclass
                      AND a.attname = 'target_path' AND NOT a.attisdropped
               )]::SMALLINT[]
               AND c.convalidated
               AND pg_get_constraintdef(c.oid) ILIKE '%left(target_path, 1)%'
               AND pg_get_constraintdef(c.oid) ILIKE '%left(target_path, 2)%'
               AND pg_get_constraintdef(c.oid) ILIKE '%chr(92)%'
        ) INTO v_equivalent_exists;

        IF NOT v_equivalent_exists THEN
            IF EXISTS (
                SELECT 1
                  FROM pg_constraint c
                 WHERE c.conrelid = 'public.notifications'::regclass
                   AND c.contype = 'c'
                   AND c.conkey = ARRAY[(
                       SELECT a.attnum FROM pg_attribute a
                        WHERE a.attrelid = 'public.notifications'::regclass
                          AND a.attname = 'target_path' AND NOT a.attisdropped
                   )]::SMALLINT[]
                   AND NOT c.convalidated
                   AND pg_get_constraintdef(c.oid) ILIKE '%left(target_path, 1)%'
                   AND pg_get_constraintdef(c.oid) ILIKE '%left(target_path, 2)%'
                   AND pg_get_constraintdef(c.oid) ILIKE '%chr(92)%'
            ) THEN
                RAISE EXCEPTION 'An equivalent target_path check exists but is not validated; inspect it instead of adding a duplicate';
            END IF;

            ALTER TABLE public.notifications
                ADD CONSTRAINT ck_notifications_target_path_internal
                CHECK (
                    target_path IS NULL
                    OR (
                        left(target_path, 1) = '/'
                        AND left(target_path, 2) <> '//'
                        AND position(chr(92) IN target_path) = 0
                    )
                );
            COMMENT ON CONSTRAINT ck_notifications_target_path_internal ON public.notifications
                IS 'EventHub Migration 010 managed constraint';
        END IF;
    END IF;
END
$migration$;

-- Create indexes only when no valid, non-partial B-tree index already has the
-- same leading key columns. B-trees can be scanned in either direction, so the
-- timestamp sort direction does not prevent an index from being equivalent.
DO $migration$
DECLARE
    v_equivalent_exists BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1
          FROM pg_index i
          JOIN pg_class index_class ON index_class.oid = i.indexrelid
          JOIN pg_am am ON am.oid = index_class.relam
         WHERE i.indrelid = 'public.conversations'::regclass
           AND i.indisvalid
           AND i.indpred IS NULL
           AND am.amname = 'btree'
           AND i.indnkeyatts >= 3
           AND (
               SELECT array_agg(a.attname::TEXT ORDER BY k.ordinality)
                 FROM unnest(i.indkey::SMALLINT[]) WITH ORDINALITY AS k(attnum, ordinality)
                 JOIN pg_attribute a
                   ON a.attrelid = i.indrelid
                  AND a.attnum = k.attnum
                WHERE k.ordinality <= 3
           ) = ARRAY['event_id', 'event_channel', 'created_at']::TEXT[]
    ) INTO v_equivalent_exists;

    IF NOT v_equivalent_exists THEN
        IF to_regclass('public.idx_conversations_event_channel_created') IS NOT NULL THEN
            RAISE EXCEPTION 'Index idx_conversations_event_channel_created exists but is not equivalent';
        END IF;
        CREATE INDEX idx_conversations_event_channel_created
            ON public.conversations (event_id, event_channel, created_at DESC);
        COMMENT ON INDEX public.idx_conversations_event_channel_created
            IS 'EventHub Migration 010 managed index';
    END IF;

    SELECT EXISTS (
        SELECT 1
          FROM pg_index i
          JOIN pg_class index_class ON index_class.oid = i.indexrelid
          JOIN pg_am am ON am.oid = index_class.relam
         WHERE i.indrelid = 'public.messages'::regclass
           AND i.indisvalid
           AND i.indpred IS NULL
           AND am.amname = 'btree'
           AND i.indnkeyatts >= 2
           AND (
               SELECT array_agg(a.attname::TEXT ORDER BY k.ordinality)
                 FROM unnest(i.indkey::SMALLINT[]) WITH ORDINALITY AS k(attnum, ordinality)
                 JOIN pg_attribute a
                   ON a.attrelid = i.indrelid
                  AND a.attnum = k.attnum
                WHERE k.ordinality <= 2
           ) = ARRAY['conversation_id', 'sent_at']::TEXT[]
    ) INTO v_equivalent_exists;

    IF NOT v_equivalent_exists THEN
        IF to_regclass('public.idx_messages_conversation_sent_at') IS NOT NULL THEN
            RAISE EXCEPTION 'Index idx_messages_conversation_sent_at exists but is not equivalent';
        END IF;
        CREATE INDEX idx_messages_conversation_sent_at
            ON public.messages (conversation_id, sent_at DESC);
        COMMENT ON INDEX public.idx_messages_conversation_sent_at
            IS 'EventHub Migration 010 managed index';
    END IF;

    SELECT EXISTS (
        SELECT 1
          FROM pg_index i
          JOIN pg_class index_class ON index_class.oid = i.indexrelid
          JOIN pg_am am ON am.oid = index_class.relam
         WHERE i.indrelid = 'public.ticket_checkins'::regclass
           AND i.indisvalid
           AND i.indpred IS NULL
           AND am.amname = 'btree'
           AND i.indnkeyatts >= 2
           AND (
               SELECT array_agg(a.attname::TEXT ORDER BY k.ordinality)
                 FROM unnest(i.indkey::SMALLINT[]) WITH ORDINALITY AS k(attnum, ordinality)
                 JOIN pg_attribute a
                   ON a.attrelid = i.indrelid
                  AND a.attnum = k.attnum
                WHERE k.ordinality <= 2
           ) = ARRAY['gate_id', 'scanned_at']::TEXT[]
    ) INTO v_equivalent_exists;

    IF NOT v_equivalent_exists THEN
        IF to_regclass('public.idx_ticket_checkins_gate_scanned_at') IS NOT NULL THEN
            RAISE EXCEPTION 'Index idx_ticket_checkins_gate_scanned_at exists but is not equivalent';
        END IF;
        CREATE INDEX idx_ticket_checkins_gate_scanned_at
            ON public.ticket_checkins (gate_id, scanned_at DESC);
        COMMENT ON INDEX public.idx_ticket_checkins_gate_scanned_at
            IS 'EventHub Migration 010 managed index';
    END IF;
END
$migration$;

DO $migration$
DECLARE
    v_rls_enabled BOOLEAN;
    v_policy pg_catalog.pg_policy%ROWTYPE;
    v_check_expression TEXT;
    v_policy_marker_prefix CONSTANT TEXT :=
        'EventHub Migration 010: authorized event conversation creation; check_md5=';
    v_authenticated_oid OID;
    v_policy_comment TEXT;
    v_policy_hash TEXT;
    v_policy_is_marked BOOLEAN;
BEGIN
    SELECT c.relrowsecurity
      INTO v_rls_enabled
      FROM pg_class c
     WHERE c.oid = 'public.conversations'::regclass;

    IF NOT v_rls_enabled THEN
        RAISE EXCEPTION 'RLS is not enabled on public.conversations; apply/verify Migration 009 first';
    END IF;

    SELECT r.oid
      INTO v_authenticated_oid
      FROM pg_roles r
     WHERE r.rolname = 'authenticated';

    SELECT p.*
      INTO v_policy
      FROM pg_policy p
     WHERE p.polrelid = 'public.conversations'::regclass
       AND p.polname = 'conversations_insert';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Expected conversations_insert policy from Migration 009 was not found';
    END IF;

    SELECT obj_description(v_policy.oid, 'pg_policy')
      INTO v_policy_comment;

    IF v_policy.polcmd <> 'a'
       OR NOT v_policy.polpermissive
       OR cardinality(v_policy.polroles) <> 1
       OR v_policy.polroles[1] <> v_authenticated_oid THEN
        RAISE EXCEPTION 'conversations_insert must remain a permissive INSERT policy for authenticated';
    END IF;

    v_check_expression := regexp_replace(
        lower(pg_get_expr(v_policy.polwithcheck, v_policy.polrelid)),
        '[[:space:]()]',
        '',
        'g'
    );
    -- pg_get_expr may qualify the helper as public.current_user_id() or leave
    -- it unqualified depending on the live search_path/deparser context.
    v_check_expression := replace(v_check_expression, 'public.', '');

    v_policy_is_marked := COALESCE(
        v_policy_comment = 'EventHub Migration 010: authorized event conversation creation'
        OR left(v_policy_comment, length(v_policy_marker_prefix)) = v_policy_marker_prefix,
        FALSE
    );

    IF v_policy_is_marked THEN
        IF v_check_expression IS NULL
           OR position('current_user_id()isnotnull' IN v_check_expression) = 0
           OR position('event_idisnull' IN v_check_expression) = 0
           OR position('conversation_type=''event_group''' IN v_check_expression) = 0
           OR position('event_channel=''client''' IN v_check_expression) = 0
           OR position('event_channel=''vendor''' IN v_check_expression) = 0
           OR position('event_channel=''staff''' IN v_check_expression) = 0
           OR position('has_permission(''events.manage_all''' IN v_check_expression) = 0
           OR position('current_client_id()' IN v_check_expression) = 0
           OR position('current_vendor_id()' IN v_check_expression) = 0
           OR position('is_assigned_to_event(' IN v_check_expression) = 0
           OR position('assignment_status' IN v_check_expression) = 0
           OR position('''pending''' IN v_check_expression) = 0
           OR position('''confirmed''' IN v_check_expression) = 0
           OR position('''in_progress''' IN v_check_expression) = 0
           OR position('''completed''' IN v_check_expression) = 0 THEN
            RAISE EXCEPTION 'Migration 010 policy marker exists but the actual policy check is incomplete or changed';
        END IF;

        IF left(v_policy_comment, length(v_policy_marker_prefix)) = v_policy_marker_prefix THEN
            v_policy_hash := right(v_policy_comment, 32);
            IF length(v_policy_comment) <> length(v_policy_marker_prefix) + 32
               OR length(v_policy_hash) <> 32
               OR md5(v_check_expression) <> v_policy_hash THEN
                RAISE EXCEPTION 'Migration 010 policy marker does not match the actual policy definition';
            END IF;
        END IF;

        IF v_policy_comment = 'EventHub Migration 010: authorized event conversation creation' THEN
            EXECUTE format(
                'COMMENT ON POLICY conversations_insert ON public.conversations IS %L',
                v_policy_marker_prefix || md5(v_check_expression)
            );
        END IF;
    ELSIF v_check_expression IS NULL
       OR v_check_expression <> 'current_user_id()isnotnull' THEN
        RAISE EXCEPTION 'Existing conversations_insert policy differs from the expected Migration 009 baseline; inspect live policy before applying Migration 010';
    END IF;

    IF NOT v_policy_is_marked THEN
        DROP POLICY conversations_insert ON public.conversations;

        CREATE POLICY conversations_insert ON public.conversations
            FOR INSERT TO authenticated
            WITH CHECK (
            public.current_user_id() IS NOT NULL
            AND (
                -- Preserve the Migration 009 behavior for non-event chats.
                event_id IS NULL
                OR (
                    event_channel IS NOT NULL
                    AND conversation_type = 'event_group'
                    AND (
                        public.has_permission('events.manage_all')
                        OR (
                            event_channel = 'client'
                            AND EXISTS (
                                SELECT 1
                                  FROM public.events e
                                 WHERE e.event_id = conversations.event_id
                                   AND e.client_id = public.current_client_id()
                            )
                        )
                        OR (
                            event_channel = 'vendor'
                            AND public.current_vendor_id() IS NOT NULL
                            AND EXISTS (
                                SELECT 1
                                  FROM public.event_vendor_assignments eva
                                 WHERE eva.event_id = conversations.event_id
                                   AND eva.vendor_id = public.current_vendor_id()
                                   AND eva.assignment_status IN (
                                       'pending',
                                       'confirmed',
                                       'in_progress',
                                       'completed'
                                   )
                            )
                        )
                        OR (
                            event_channel = 'staff'
                            AND public.is_assigned_to_event(conversations.event_id)
                        )
                    )
                )
            )
            );

        SELECT regexp_replace(
                   lower(pg_get_expr(p.polwithcheck, p.polrelid)),
                   '[[:space:]()]', '', 'g'
               )
          INTO v_check_expression
          FROM pg_policy p
         WHERE p.polrelid = 'public.conversations'::regclass
           AND p.polname = 'conversations_insert';
        v_check_expression := replace(v_check_expression, 'public.', '');

        EXECUTE format(
            'COMMENT ON POLICY conversations_insert ON public.conversations IS %L',
            v_policy_marker_prefix || md5(v_check_expression)
        );
    END IF;
END
$migration$;

COMMIT;

-- ============================================================================
-- Rollback (run separately and only after reviewing populated new columns):
--
-- This removes event/channel and notification action data written after this
-- migration. Export or preserve those values before rollback if they matter.
-- It also restores Migration 009's broad conversations_insert policy, which
-- permits any authenticated application user to create a non-event row.
-- ============================================================================
-- BEGIN;
-- DO $rollback$
-- DECLARE
--     v_policy pg_catalog.pg_policy%ROWTYPE;
--     v_policy_comment TEXT;
--     v_check_expression TEXT;
--     v_object RECORD;
-- BEGIN
--     SELECT p.* INTO v_policy
--       FROM pg_policy p
--      WHERE p.polrelid = 'public.conversations'::regclass
--        AND p.polname = 'conversations_insert';
--     SELECT obj_description(v_policy.oid, 'pg_policy') INTO v_policy_comment;
--     v_check_expression := replace(
--         regexp_replace(lower(pg_get_expr(v_policy.polwithcheck, v_policy.polrelid)),
--                        '[[:space:]()]', '', 'g'),
--         'public.', ''
--     );
--     IF v_policy.oid IS NULL
--        OR v_policy.polcmd <> 'a'
--        OR cardinality(v_policy.polroles) <> 1
--        OR v_policy.polroles[1] <> (SELECT oid FROM pg_roles WHERE rolname = 'authenticated')
--        OR left(v_policy_comment,
--                length('EventHub Migration 010: authorized event conversation creation; check_md5='))
--             <> 'EventHub Migration 010: authorized event conversation creation; check_md5='
--        OR right(v_policy_comment, 32) <> md5(v_check_expression) THEN
--         RAISE EXCEPTION 'conversations_insert is not marked as Migration 010; inspect before rollback';
--     END IF;
--     DROP POLICY conversations_insert ON public.conversations;
--     CREATE POLICY conversations_insert ON public.conversations
--         FOR INSERT TO authenticated
--         WITH CHECK (public.current_user_id() IS NOT NULL);
--     COMMENT ON POLICY conversations_insert ON public.conversations IS NULL;
--
--     FOR v_object IN
--         SELECT c.oid, c.conname, c.conrelid::regclass AS table_name
--           FROM pg_constraint c
--          WHERE c.conname IN (
--              'fk_conversations_event',
--              'ck_conversations_event_channel',
--              'ck_notifications_target_path_internal'
--          )
--            AND obj_description(c.oid, 'pg_constraint') =
--                'EventHub Migration 010 managed constraint'
--     LOOP
--         EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',
--                        v_object.table_name, v_object.conname);
--     END LOOP;
--
--     FOR v_object IN
--         SELECT c.oid, c.oid::regclass AS index_name
--           FROM pg_class c
--          WHERE c.oid IN (
--              to_regclass('public.idx_conversations_event_channel_created'),
--              to_regclass('public.idx_messages_conversation_sent_at'),
--              to_regclass('public.idx_ticket_checkins_gate_scanned_at')
--          )
--            AND obj_description(c.oid, 'pg_class') =
--                'EventHub Migration 010 managed index'
--     LOOP
--         EXECUTE format('DROP INDEX %s', v_object.index_name);
--     END LOOP;
--
--     IF col_description('public.notifications'::regclass,
--         (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.notifications'::regclass
--          AND attname = 'target_path' AND NOT attisdropped)) =
--         'EventHub Migration 010 managed column' THEN
--         ALTER TABLE public.notifications DROP COLUMN target_path;
--     END IF;
--     IF col_description('public.notifications'::regclass,
--         (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.notifications'::regclass
--          AND attname = 'action_label' AND NOT attisdropped)) =
--         'EventHub Migration 010 managed column' THEN
--         ALTER TABLE public.notifications DROP COLUMN action_label;
--     END IF;
--     IF col_description('public.conversations'::regclass,
--         (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.conversations'::regclass
--          AND attname = 'event_channel' AND NOT attisdropped)) =
--         'EventHub Migration 010 managed column' THEN
--         ALTER TABLE public.conversations DROP COLUMN event_channel;
--     END IF;
--     IF col_description('public.conversations'::regclass,
--         (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.conversations'::regclass
--          AND attname = 'event_id' AND NOT attisdropped)) =
--         'EventHub Migration 010 managed column' THEN
--         ALTER TABLE public.conversations DROP COLUMN event_id;
--     END IF;
-- END
-- $rollback$;
-- COMMIT;

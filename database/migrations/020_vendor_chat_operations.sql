-- 020: Vendor chat. Apply as a trusted table owner (001, 002, 008, 009).
BEGIN;

REVOKE TRUNCATE ON public.conversations, public.conversation_participants,
    public.messages FROM anon, authenticated;

-- Absence = unseen, false = returned by history, true = acknowledged.
-- A single time watermark would also clear skipped pages and late commits.
CREATE TABLE public.message_receipts (
    participant_id uuid NOT NULL REFERENCES public.conversation_participants(participant_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    message_id uuid NOT NULL REFERENCES public.messages(message_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    is_read boolean NOT NULL DEFAULT false,
    PRIMARY KEY (participant_id, message_id)
);
ALTER TABLE public.message_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.message_receipts FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX idx_messages_chat_history
    ON public.messages (conversation_id, sent_at DESC, message_id DESC);

-- Internal only. The caller is identified by the application user UUID.
CREATE FUNCTION public.vendor_chat_user()
RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    actor uuid := public.current_user_id();
BEGIN
    IF auth.uid() IS NULL OR public.current_vendor_id() IS NULL
       OR public.has_role('vendor') IS NOT TRUE OR NOT EXISTS (
           SELECT 1 FROM public.users u
           WHERE u.user_id = actor AND u.auth_user_id = auth.uid()
             AND u.account_status = 'active'
       ) THEN
        RAISE EXCEPTION 'Active Vendor account required' USING ERRCODE = '42501';
    END IF;
    RETURN actor;
END;
$$;

CREATE FUNCTION public.vendor_conversations()
RETURNS TABLE (
    conversation_id uuid, conversation_type text, participant_names text[],
    has_client boolean, has_team boolean, latest_preview text,
    latest_sent_at timestamptz, unread_count bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    actor uuid := public.vendor_chat_user();
BEGIN
    RETURN QUERY
    SELECT c.conversation_id, c.conversation_type::text,
           ARRAY(
               SELECT u.full_name::text FROM public.conversation_participants cp
               JOIN public.users u ON u.user_id = cp.user_id
               WHERE cp.conversation_id = c.conversation_id AND cp.user_id <> actor
               ORDER BY u.full_name, cp.participant_id
           ),
           coalesce(filters.client, false), coalesce(filters.team, false),
           pg_catalog.left(latest.message_text, 160), latest.sent_at,
           (SELECT count(*) FROM public.messages m
            WHERE m.conversation_id = c.conversation_id AND m.sender_id <> actor
              AND NOT EXISTS (
                  SELECT 1 FROM public.message_receipts r
                  WHERE r.participant_id = me.participant_id
                    AND r.message_id = m.message_id AND r.is_read
              ))
    FROM public.conversation_participants me
    JOIN public.conversations c ON c.conversation_id = me.conversation_id
    CROSS JOIN LATERAL (
        SELECT bool_or(r.role_name = 'client') AS client,
               bool_or(r.role_name IN ('event_manager', 'office_staff', 'gate_staff', 'vendor')) AS team
        FROM public.conversation_participants cp
        JOIN public.user_roles ur ON ur.user_id = cp.user_id
        JOIN public.roles r ON r.role_id = ur.role_id
        WHERE cp.conversation_id = c.conversation_id AND cp.user_id <> actor
    ) filters
    LEFT JOIN LATERAL (
        SELECT m.message_text, m.sent_at FROM public.messages m
        WHERE m.conversation_id = c.conversation_id
        ORDER BY m.sent_at DESC, m.message_id DESC LIMIT 1
    ) latest ON true
    WHERE me.user_id = actor
    ORDER BY latest.sent_at DESC NULLS LAST, c.conversation_id;
END;
$$;

-- POST: record delivery of the returned page without marking it read.
CREATE FUNCTION public.vendor_conversation_messages(
    p_conversation_id uuid, p_limit integer DEFAULT 50,
    p_before_sent_at timestamptz DEFAULT NULL, p_before_message_id uuid DEFAULT NULL
)
RETURNS TABLE (
    message_id uuid, message_text text, sender_name text, is_mine boolean, sent_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    actor uuid := public.vendor_chat_user();
    member_id uuid;
BEGIN
    SELECT cp.participant_id INTO member_id FROM public.conversation_participants cp
    WHERE cp.conversation_id = p_conversation_id AND cp.user_id = actor FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE = '42501';
    END IF;
    IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
       OR (p_before_sent_at IS NULL) <> (p_before_message_id IS NULL) THEN
        RAISE EXCEPTION 'Invalid page size or cursor' USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    WITH page AS (
        SELECT m.message_id, m.message_text, u.full_name::text AS sender_name,
               m.sender_id = actor AS is_mine, m.sent_at
        FROM public.messages m JOIN public.users u ON u.user_id = m.sender_id
        WHERE m.conversation_id = p_conversation_id
          AND (p_before_sent_at IS NULL OR
               (m.sent_at, m.message_id) < (p_before_sent_at, p_before_message_id))
        ORDER BY m.sent_at DESC, m.message_id DESC LIMIT p_limit
    ), delivered AS (
        INSERT INTO public.message_receipts (participant_id, message_id)
        SELECT member_id, p.message_id FROM page p
        ON CONFLICT DO NOTHING
    )
    SELECT p.* FROM page p ORDER BY p.sent_at DESC, p.message_id DESC;
END;
$$;

CREATE FUNCTION public.vendor_send_message(p_conversation_id uuid, p_message_text text)
RETURNS TABLE (
    message_id uuid, message_text text, sender_name text, is_mine boolean, sent_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    actor uuid := public.vendor_chat_user();
    body text;
BEGIN
    PERFORM 1 FROM public.conversation_participants cp
    WHERE cp.conversation_id = p_conversation_id AND cp.user_id = actor FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE = '42501';
    END IF;
    body := pg_catalog.regexp_replace(p_message_text, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    IF body IS NULL OR pg_catalog.char_length(body) NOT BETWEEN 1 AND 2000 THEN
        RAISE EXCEPTION 'Message must contain 1 to 2000 characters' USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    INSERT INTO public.messages AS m (conversation_id, sender_id, message_text)
    VALUES (p_conversation_id, actor, body)
    RETURNING m.message_id, m.message_text,
              (SELECT u.full_name::text FROM public.users u WHERE u.user_id = actor),
              true, m.sent_at;
END;
$$;

-- Pass the exact IDs displayed from a history page. Reject a bad batch atomically.
CREATE FUNCTION public.vendor_mark_conversation_read(p_conversation_id uuid, p_message_ids uuid[])
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    actor uuid := public.vendor_chat_user();
    member_id uuid;
    changed integer;
BEGIN
    SELECT cp.participant_id INTO member_id FROM public.conversation_participants cp
    WHERE cp.conversation_id = p_conversation_id AND cp.user_id = actor FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE = '42501';
    END IF;
    IF p_message_ids IS NULL OR pg_catalog.cardinality(p_message_ids) NOT BETWEEN 1 AND 100
       OR EXISTS (
           SELECT 1 FROM pg_catalog.unnest(p_message_ids) AS requested(id)
           WHERE NOT EXISTS (
               SELECT 1 FROM public.message_receipts r
               JOIN public.messages m ON m.message_id = r.message_id
               WHERE r.participant_id = member_id AND m.conversation_id = p_conversation_id
                 AND r.message_id = requested.id
           )
       ) THEN
        RAISE EXCEPTION 'Invalid message selection' USING ERRCODE = '22023';
    END IF;

    UPDATE public.message_receipts r SET is_read = true
    FROM public.messages m
    WHERE r.participant_id = member_id AND r.message_id = ANY(p_message_ids)
      AND m.message_id = r.message_id AND m.conversation_id = p_conversation_id
      AND m.sender_id <> actor AND NOT r.is_read;
    GET DIAGNOSTICS changed = ROW_COUNT;
    RETURN changed;
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_chat_user() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION
    public.vendor_conversations(),
    public.vendor_conversation_messages(uuid, integer, timestamptz, uuid),
    public.vendor_send_message(uuid, text),
    public.vendor_mark_conversation_read(uuid, uuid[])
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.vendor_conversations(),
    public.vendor_conversation_messages(uuid, integer, timestamptz, uuid),
    public.vendor_send_message(uuid, text),
    public.vendor_mark_conversation_read(uuid, uuid[])
TO authenticated;

COMMIT;

-- ============================================================================
-- Migration 008: Communication & Event Operations (Incidents)
-- Source of Truth: docs/EventHub_ERD.puml & docs/system.txt
-- Depends on: 001, 003
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. conversations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conversations (
    conversation_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_type   VARCHAR(50) NOT NULL DEFAULT 'direct'
                        CHECK (conversation_type IN ('direct', 'event_group', 'support', 'dispute')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. conversation_participants (many-to-many: conversations <-> users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conversation_participants (
    participant_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(conversation_id) ON DELETE CASCADE ON UPDATE CASCADE,
    user_id         UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    joined_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_conversation_participants UNIQUE (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_conv_participants_conv_id ON public.conversation_participants(conversation_id);
CREATE INDEX IF NOT EXISTS idx_conv_participants_user_id ON public.conversation_participants(user_id);

-- ----------------------------------------------------------------------------
-- 3. messages
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messages (
    message_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(conversation_id) ON DELETE CASCADE ON UPDATE CASCADE,
    sender_id       UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    message_text    TEXT NOT NULL,
    sent_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON public.messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_sender_id ON public.messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_messages_sent_at ON public.messages(sent_at DESC);

-- ----------------------------------------------------------------------------
-- 4. incidents
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.incidents (
    incident_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id        UUID NOT NULL REFERENCES public.events(event_id) ON DELETE CASCADE ON UPDATE CASCADE,
    reported_by     UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    assigned_to     UUID REFERENCES public.users(user_id) ON DELETE SET NULL ON UPDATE CASCADE,
    incident_type   VARCHAR(100) NOT NULL,
    description     TEXT NOT NULL,
    incident_status VARCHAR(50) NOT NULL DEFAULT 'open'
                    CHECK (incident_status IN ('open', 'investigating', 'in_progress', 'resolved', 'closed', 'escalated')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incidents_event_id ON public.incidents(event_id);
CREATE INDEX IF NOT EXISTS idx_incidents_reported_by ON public.incidents(reported_by);
CREATE INDEX IF NOT EXISTS idx_incidents_assigned_to ON public.incidents(assigned_to);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON public.incidents(incident_status);

-- ----------------------------------------------------------------------------
-- 5. incident_timeline
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.incident_timeline (
    timeline_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    incident_id     UUID NOT NULL REFERENCES public.incidents(incident_id) ON DELETE CASCADE ON UPDATE CASCADE,
    user_id         UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    action          VARCHAR(150) NOT NULL,
    notes           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incident_timeline_incident_id ON public.incident_timeline(incident_id);
CREATE INDEX IF NOT EXISTS idx_incident_timeline_user_id ON public.incident_timeline(user_id);
CREATE INDEX IF NOT EXISTS idx_incident_timeline_created_at ON public.incident_timeline(created_at DESC);

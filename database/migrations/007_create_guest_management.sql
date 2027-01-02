-- ============================================================================
-- Migration 007: Private Event Guest Management
-- Source of Truth: docs/EventHub_ERD.puml & docs/system.txt
-- Depends on: 001, 003
-- ============================================================================
-- Note: Private Event Guests are modelled separately from Public Ticket
--       Attendees and do NOT require registered user accounts.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. event_guests
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_guests (
    guest_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id        UUID NOT NULL REFERENCES public.events(event_id) ON DELETE CASCADE ON UPDATE CASCADE,
    guest_name      VARCHAR(255) NOT NULL,
    guest_email     VARCHAR(255),
    guest_phone     VARCHAR(50)
);

COMMENT ON TABLE public.event_guests IS 'Private event guest list. Separate from public ticket attendees; no user account required.';

CREATE INDEX IF NOT EXISTS idx_event_guests_event_id ON public.event_guests(event_id);
CREATE INDEX IF NOT EXISTS idx_event_guests_email ON public.event_guests(guest_email);

-- ----------------------------------------------------------------------------
-- 2. invitations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invitations (
    invitation_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id            UUID NOT NULL REFERENCES public.event_guests(guest_id) ON DELETE CASCADE ON UPDATE CASCADE,
    event_id            UUID NOT NULL REFERENCES public.events(event_id) ON DELETE CASCADE ON UPDATE CASCADE,
    invited_by          UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    invitation_status   VARCHAR(50) NOT NULL DEFAULT 'draft'
                        CHECK (invitation_status IN ('draft', 'sent', 'delivered', 'opened', 'responded', 'cancelled')),
    invitation_token    VARCHAR(255) NOT NULL UNIQUE,
    sent_at             TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_invitations_guest_id ON public.invitations(guest_id);
CREATE INDEX IF NOT EXISTS idx_invitations_event_id ON public.invitations(event_id);
CREATE INDEX IF NOT EXISTS idx_invitations_invited_by ON public.invitations(invited_by);
CREATE INDEX IF NOT EXISTS idx_invitations_token ON public.invitations(invitation_token);
CREATE INDEX IF NOT EXISTS idx_invitations_status ON public.invitations(invitation_status);

-- ----------------------------------------------------------------------------
-- 3. rsvp_responses (1:0..1 with invitations)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rsvp_responses (
    rsvp_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invitation_id       UUID NOT NULL UNIQUE REFERENCES public.invitations(invitation_id) ON DELETE CASCADE ON UPDATE CASCADE,
    response            VARCHAR(50) NOT NULL
                        CHECK (response IN ('attending', 'declined', 'maybe')),
    number_of_attendees INTEGER NOT NULL DEFAULT 1 CHECK (number_of_attendees >= 0),
    responded_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rsvp_responses_invitation_id ON public.rsvp_responses(invitation_id);

-- ----------------------------------------------------------------------------
-- 4. event_tables
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_tables (
    table_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id            UUID NOT NULL REFERENCES public.events(event_id) ON DELETE CASCADE ON UPDATE CASCADE,
    table_name          VARCHAR(100) NOT NULL,
    seating_capacity    INTEGER NOT NULL CHECK (seating_capacity > 0),
    CONSTRAINT uq_event_tables_event_name UNIQUE (event_id, table_name)
);

CREATE INDEX IF NOT EXISTS idx_event_tables_event_id ON public.event_tables(event_id);

-- ----------------------------------------------------------------------------
-- 5. guest_table_assignments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.guest_table_assignments (
    guest_table_assignment_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    guest_id                    UUID NOT NULL REFERENCES public.event_guests(guest_id) ON DELETE CASCADE ON UPDATE CASCADE,
    table_id                    UUID NOT NULL REFERENCES public.event_tables(table_id) ON DELETE CASCADE ON UPDATE CASCADE,
    assigned_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_guest_table_assignment UNIQUE (guest_id, table_id)
);

CREATE INDEX IF NOT EXISTS idx_guest_table_assignments_guest_id ON public.guest_table_assignments(guest_id);
CREATE INDEX IF NOT EXISTS idx_guest_table_assignments_table_id ON public.guest_table_assignments(table_id);

-- ============================================================================
-- Migration 005: Public Ticketing Management & Gate Operations
-- Source of Truth: docs/EventHub_ERD.puml & docs/system.txt
-- Depends on: 001, 003
-- ============================================================================
-- Note: Placed before 006_create_payment_management.sql because payment_dues
--       references ticket_orders(ticket_order_id).
--       Public attendees do NOT require registered accounts (ticket_orders.user_id
--       is nullable; buyer_name and buyer_email are captured directly).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ticket_tiers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ticket_tiers (
    tier_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id        UUID NOT NULL REFERENCES public.events(event_id) ON DELETE CASCADE ON UPDATE CASCADE,
    tier_name       VARCHAR(150) NOT NULL,
    description     TEXT,
    price           NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
    capacity        INTEGER NOT NULL CHECK (capacity >= 0),
    sold_count      INTEGER NOT NULL DEFAULT 0 CHECK (sold_count >= 0),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT chk_ticket_tiers_sold_lte_capacity CHECK (sold_count <= capacity),
    CONSTRAINT uq_ticket_tiers_event_name UNIQUE (event_id, tier_name)
);

CREATE INDEX IF NOT EXISTS idx_ticket_tiers_event_id ON public.ticket_tiers(event_id);
CREATE INDEX IF NOT EXISTS idx_ticket_tiers_active ON public.ticket_tiers(is_active);

-- ----------------------------------------------------------------------------
-- 2. ticket_orders (supports both registered users and guest public buyers)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ticket_orders (
    ticket_order_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id        UUID NOT NULL REFERENCES public.events(event_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    user_id         UUID REFERENCES public.users(user_id) ON DELETE SET NULL ON UPDATE CASCADE,
    buyer_name      VARCHAR(255) NOT NULL,
    buyer_email     VARCHAR(255) NOT NULL,
    order_number    VARCHAR(100) NOT NULL UNIQUE,
    total_amount    NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
    order_status    VARCHAR(50) NOT NULL DEFAULT 'pending'
                    CHECK (order_status IN ('pending', 'reserved', 'paid', 'cancelled', 'refunded', 'expired')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON COLUMN public.ticket_orders.user_id IS 'Nullable to support public attendees purchasing tickets without a registered account.';

CREATE INDEX IF NOT EXISTS idx_ticket_orders_event_id ON public.ticket_orders(event_id);
CREATE INDEX IF NOT EXISTS idx_ticket_orders_user_id ON public.ticket_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_ticket_orders_buyer_email ON public.ticket_orders(buyer_email);
CREATE INDEX IF NOT EXISTS idx_ticket_orders_status ON public.ticket_orders(order_status);

-- ----------------------------------------------------------------------------
-- 3. ticket_order_items
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ticket_order_items (
    order_item_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_order_id UUID NOT NULL REFERENCES public.ticket_orders(ticket_order_id) ON DELETE CASCADE ON UPDATE CASCADE,
    tier_id         UUID NOT NULL REFERENCES public.ticket_tiers(tier_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    quantity        INTEGER NOT NULL CHECK (quantity > 0),
    unit_price      NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0)
);

CREATE INDEX IF NOT EXISTS idx_ticket_order_items_order_id ON public.ticket_order_items(ticket_order_id);
CREATE INDEX IF NOT EXISTS idx_ticket_order_items_tier_id ON public.ticket_order_items(tier_id);

-- ----------------------------------------------------------------------------
-- 4. ticket_reservations (temporary hold to prevent overselling)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ticket_reservations (
    reservation_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_order_id     UUID NOT NULL REFERENCES public.ticket_orders(ticket_order_id) ON DELETE CASCADE ON UPDATE CASCADE,
    tier_id             UUID NOT NULL REFERENCES public.ticket_tiers(tier_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    quantity            INTEGER NOT NULL CHECK (quantity > 0),
    reservation_status  VARCHAR(50) NOT NULL DEFAULT 'active'
                        CHECK (reservation_status IN ('active', 'confirmed', 'released', 'expired')),
    expires_at          TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ticket_reservations_order_id ON public.ticket_reservations(ticket_order_id);
CREATE INDEX IF NOT EXISTS idx_ticket_reservations_tier_id ON public.ticket_reservations(tier_id);
CREATE INDEX IF NOT EXISTS idx_ticket_reservations_status_exp ON public.ticket_reservations(reservation_status, expires_at);

-- ----------------------------------------------------------------------------
-- 5. tickets
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tickets (
    ticket_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_item_id   UUID NOT NULL REFERENCES public.ticket_order_items(order_item_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    event_id        UUID NOT NULL REFERENCES public.events(event_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    tier_id         UUID NOT NULL REFERENCES public.ticket_tiers(tier_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    ticket_code     VARCHAR(120) NOT NULL UNIQUE,
    ticket_status   VARCHAR(50) NOT NULL DEFAULT 'valid'
                    CHECK (ticket_status IN ('valid', 'used', 'cancelled', 'refunded')),
    issued_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tickets_order_item_id ON public.tickets(order_item_id);
CREATE INDEX IF NOT EXISTS idx_tickets_event_id ON public.tickets(event_id);
CREATE INDEX IF NOT EXISTS idx_tickets_tier_id ON public.tickets(tier_id);
CREATE INDEX IF NOT EXISTS idx_tickets_code ON public.tickets(ticket_code);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON public.tickets(ticket_status);

-- ----------------------------------------------------------------------------
-- 6. event_gates
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_gates (
    gate_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id        UUID NOT NULL REFERENCES public.events(event_id) ON DELETE CASCADE ON UPDATE CASCADE,
    gate_name       VARCHAR(150) NOT NULL,
    location        TEXT,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_event_gates_event_name UNIQUE (event_id, gate_name)
);

CREATE INDEX IF NOT EXISTS idx_event_gates_event_id ON public.event_gates(event_id);

-- ----------------------------------------------------------------------------
-- 7. gate_assignments (gate staff assigned to event gates)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gate_assignments (
    gate_assignment_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    gate_id             UUID NOT NULL REFERENCES public.event_gates(gate_id) ON DELETE CASCADE ON UPDATE CASCADE,
    staff_id            UUID NOT NULL REFERENCES public.staff_profiles(staff_id) ON DELETE CASCADE ON UPDATE CASCADE,
    assigned_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    assignment_status   VARCHAR(50) NOT NULL DEFAULT 'assigned'
                        CHECK (assignment_status IN ('assigned', 'active', 'completed', 'cancelled')),
    CONSTRAINT uq_gate_assignments_gate_staff UNIQUE (gate_id, staff_id)
);

CREATE INDEX IF NOT EXISTS idx_gate_assignments_gate_id ON public.gate_assignments(gate_id);
CREATE INDEX IF NOT EXISTS idx_gate_assignments_staff_id ON public.gate_assignments(staff_id);

-- ----------------------------------------------------------------------------
-- 8. ticket_checkins
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ticket_checkins (
    checkin_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id           UUID NOT NULL REFERENCES public.tickets(ticket_id) ON DELETE CASCADE ON UPDATE CASCADE,
    gate_id             UUID NOT NULL REFERENCES public.event_gates(gate_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    scanned_by          UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    scan_status         VARCHAR(50) NOT NULL
                        CHECK (scan_status IN ('accepted', 'duplicate', 'invalid', 'rejected')),
    rejection_reason    VARCHAR(255),
    scanned_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_checkins_ticket_id ON public.ticket_checkins(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_checkins_gate_id ON public.ticket_checkins(gate_id);
CREATE INDEX IF NOT EXISTS idx_ticket_checkins_scanned_by ON public.ticket_checkins(scanned_by);
CREATE INDEX IF NOT EXISTS idx_ticket_checkins_scanned_at ON public.ticket_checkins(scanned_at DESC);

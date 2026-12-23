-- ============================================================================
-- Migration 004: Booking and Package Management
-- Source of Truth: docs/EventHub_ERD.puml & docs/system.txt
-- Depends on: 001, 002, 003
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. packages
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.packages (
    package_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id        UUID NOT NULL REFERENCES public.events(event_id) ON DELETE CASCADE ON UPDATE CASCADE,
    created_by      UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    package_name    VARCHAR(255) NOT NULL,
    total_amount    NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    package_status  VARCHAR(50) NOT NULL DEFAULT 'draft'
                    CHECK (package_status IN ('draft', 'pending_review', 'proposed', 'approved', 'rejected', 'booked', 'cancelled')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_packages_event_id ON public.packages(event_id);
CREATE INDEX IF NOT EXISTS idx_packages_created_by ON public.packages(created_by);
CREATE INDEX IF NOT EXISTS idx_packages_status ON public.packages(package_status);

-- ----------------------------------------------------------------------------
-- 2. package_items
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.package_items (
    package_item_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id      UUID NOT NULL REFERENCES public.packages(package_id) ON DELETE CASCADE ON UPDATE CASCADE,
    vendor_id       UUID NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    service_id      UUID NOT NULL REFERENCES public.vendor_services(service_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    quantity        INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    agreed_price    NUMERIC(12, 2) NOT NULL CHECK (agreed_price >= 0)
);

CREATE INDEX IF NOT EXISTS idx_package_items_package_id ON public.package_items(package_id);
CREATE INDEX IF NOT EXISTS idx_package_items_vendor_id ON public.package_items(vendor_id);
CREATE INDEX IF NOT EXISTS idx_package_items_service_id ON public.package_items(service_id);

-- ----------------------------------------------------------------------------
-- 3. package_requests
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.package_requests (
    request_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id          UUID NOT NULL REFERENCES public.packages(package_id) ON DELETE CASCADE ON UPDATE CASCADE,
    vendor_id           UUID NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    request_status      VARCHAR(50) NOT NULL DEFAULT 'pending'
                        CHECK (request_status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled')),
    response_deadline   TIMESTAMPTZ,
    responded_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_package_requests_package_id ON public.package_requests(package_id);
CREATE INDEX IF NOT EXISTS idx_package_requests_vendor_id ON public.package_requests(vendor_id);
CREATE INDEX IF NOT EXISTS idx_package_requests_status ON public.package_requests(request_status);

-- ----------------------------------------------------------------------------
-- 4. package_review_actions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.package_review_actions (
    review_action_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id          UUID NOT NULL REFERENCES public.packages(package_id) ON DELETE CASCADE ON UPDATE CASCADE,
    reviewer_id         UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    action              VARCHAR(100) NOT NULL
                        CHECK (action IN ('submitted', 'approved', 'rejected', 'changes_requested', 'commented')),
    remarks             TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_package_review_actions_package_id ON public.package_review_actions(package_id);
CREATE INDEX IF NOT EXISTS idx_package_review_actions_reviewer_id ON public.package_review_actions(reviewer_id);

-- ----------------------------------------------------------------------------
-- 5. bookings (1:0..1 with packages)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bookings (
    booking_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id      UUID NOT NULL UNIQUE REFERENCES public.packages(package_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    client_id       UUID NOT NULL REFERENCES public.clients(client_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    booking_number  VARCHAR(100) NOT NULL UNIQUE,
    booking_status  VARCHAR(50) NOT NULL DEFAULT 'pending'
                    CHECK (booking_status IN ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'disputed')),
    confirmed_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_bookings_package_id ON public.bookings(package_id);
CREATE INDEX IF NOT EXISTS idx_bookings_client_id ON public.bookings(client_id);
CREATE INDEX IF NOT EXISTS idx_bookings_number ON public.bookings(booking_number);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON public.bookings(booking_status);

-- ----------------------------------------------------------------------------
-- 6. reviews
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reviews (
    review_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id      UUID NOT NULL REFERENCES public.bookings(booking_id) ON DELETE CASCADE ON UPDATE CASCADE,
    vendor_id       UUID NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE CASCADE ON UPDATE CASCADE,
    client_id       UUID NOT NULL REFERENCES public.clients(client_id) ON DELETE CASCADE ON UPDATE CASCADE,
    rating          INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment         TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_reviews_booking_vendor_client UNIQUE (booking_id, vendor_id, client_id)
);

CREATE INDEX IF NOT EXISTS idx_reviews_booking_id ON public.reviews(booking_id);
CREATE INDEX IF NOT EXISTS idx_reviews_vendor_id ON public.reviews(vendor_id);
CREATE INDEX IF NOT EXISTS idx_reviews_client_id ON public.reviews(client_id);

-- ============================================================================
-- Migration 003: Event Management, Staff/Vendor Assignments & Vendor Check-ins
-- Source of Truth: docs/EventHub_ERD.puml & docs/system.txt
-- Depends on: 001_create_user_management.sql, 002_create_vendor_management.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. events
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.events (
    event_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id           UUID NOT NULL REFERENCES public.clients(client_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    event_name          VARCHAR(255) NOT NULL,
    event_type          VARCHAR(100) NOT NULL,
    event_visibility    VARCHAR(30) NOT NULL DEFAULT 'private'
                        CHECK (event_visibility IN ('private', 'public')),
    event_date          DATE NOT NULL,
    start_time          TIME,
    end_time            TIME,
    district            VARCHAR(100),
    venue               TEXT,
    expected_attendees  INTEGER CHECK (expected_attendees IS NULL OR expected_attendees >= 0),
    total_budget        NUMERIC(12, 2) CHECK (total_budget IS NULL OR total_budget >= 0),
    event_status        VARCHAR(50) NOT NULL DEFAULT 'draft'
                        CHECK (event_status IN ('draft', 'submitted', 'planning', 'confirmed', 'in_progress', 'completed', 'cancelled')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_events_time_order CHECK (start_time IS NULL OR end_time IS NULL OR end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_events_client_id ON public.events(client_id);
CREATE INDEX IF NOT EXISTS idx_events_date ON public.events(event_date);
CREATE INDEX IF NOT EXISTS idx_events_district ON public.events(district);
CREATE INDEX IF NOT EXISTS idx_events_visibility ON public.events(event_visibility);
CREATE INDEX IF NOT EXISTS idx_events_status ON public.events(event_status);

-- ----------------------------------------------------------------------------
-- 2. event_staff_assignments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_staff_assignments (
    assignment_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id            UUID NOT NULL REFERENCES public.events(event_id) ON DELETE CASCADE ON UPDATE CASCADE,
    staff_id            UUID NOT NULL REFERENCES public.staff_profiles(staff_id) ON DELETE CASCADE ON UPDATE CASCADE,
    assigned_by         UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    duty                VARCHAR(150) NOT NULL,
    assignment_status   VARCHAR(50) NOT NULL DEFAULT 'assigned'
                        CHECK (assignment_status IN ('assigned', 'confirmed', 'active', 'completed', 'cancelled')),
    CONSTRAINT uq_event_staff_assignment UNIQUE (event_id, staff_id, duty)
);

CREATE INDEX IF NOT EXISTS idx_event_staff_event_id ON public.event_staff_assignments(event_id);
CREATE INDEX IF NOT EXISTS idx_event_staff_staff_id ON public.event_staff_assignments(staff_id);
CREATE INDEX IF NOT EXISTS idx_event_staff_assigned_by ON public.event_staff_assignments(assigned_by);

-- ----------------------------------------------------------------------------
-- 3. event_vendor_assignments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_vendor_assignments (
    event_vendor_assignment_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id                    UUID NOT NULL REFERENCES public.events(event_id) ON DELETE CASCADE ON UPDATE CASCADE,
    vendor_id                   UUID NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    service_id                  UUID NOT NULL REFERENCES public.vendor_services(service_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    agreed_price                NUMERIC(12, 2) NOT NULL CHECK (agreed_price >= 0),
    assignment_status           VARCHAR(50) NOT NULL DEFAULT 'pending'
                                CHECK (assignment_status IN ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled')),
    arrival_status              VARCHAR(50) NOT NULL DEFAULT 'pending'
                                CHECK (arrival_status IN ('pending', 'checked_in', 'late', 'no_show', 'completed')),
    CONSTRAINT uq_event_vendor_service UNIQUE (event_id, vendor_id, service_id)
);

CREATE INDEX IF NOT EXISTS idx_eva_event_id ON public.event_vendor_assignments(event_id);
CREATE INDEX IF NOT EXISTS idx_eva_vendor_id ON public.event_vendor_assignments(vendor_id);
CREATE INDEX IF NOT EXISTS idx_eva_service_id ON public.event_vendor_assignments(service_id);
CREATE INDEX IF NOT EXISTS idx_eva_assignment_status ON public.event_vendor_assignments(assignment_status);

-- ----------------------------------------------------------------------------
-- 4. vendor_check_ins
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vendor_check_ins (
    vendor_checkin_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_vendor_assignment_id  UUID NOT NULL REFERENCES public.event_vendor_assignments(event_vendor_assignment_id) ON DELETE CASCADE ON UPDATE CASCADE,
    checked_by                  UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    checkin_time                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    latitude                    NUMERIC(9, 6) CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
    longitude                   NUMERIC(9, 6) CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
    status                      VARCHAR(50) NOT NULL DEFAULT 'checked_in'
                                CHECK (status IN ('checked_in', 'verified', 'late', 'rejected'))
);

CREATE INDEX IF NOT EXISTS idx_vendor_checkins_eva_id ON public.vendor_check_ins(event_vendor_assignment_id);
CREATE INDEX IF NOT EXISTS idx_vendor_checkins_checked_by ON public.vendor_check_ins(checked_by);
CREATE INDEX IF NOT EXISTS idx_vendor_checkins_time ON public.vendor_check_ins(checkin_time DESC);

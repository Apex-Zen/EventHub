-- ============================================================================
-- EventHub Complete Database Schema (Supabase PostgreSQL)
-- Generated from migrations 001 through 008
-- Source of Truth: docs/EventHub_ERD.puml & docs/system.txt
-- ============================================================================

-- ============================================================================
-- Migration 001: User Management, RBAC, Notifications & Audit Logs
-- Source of Truth: docs/EventHub_ERD.puml & docs/system.txt
-- ============================================================================
-- Note: Supabase Auth manages authentication credentials in auth.users.
--       Application tables reference auth.users(id) and never recreate auth tables.
--       event_staff_assignments is created in Migration 003 (depends on events).
-- ============================================================================

-- Enable UUID generation extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- Reusable trigger function to keep updated_at current
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. users (shared application user table for all registered users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
    user_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id    UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    email           VARCHAR(255) NOT NULL UNIQUE,
    full_name       VARCHAR(255) NOT NULL,
    phone           VARCHAR(50),
    profile_image   TEXT,
    account_status  VARCHAR(50) NOT NULL DEFAULT 'active'
                    CHECK (account_status IN ('pending', 'active', 'suspended', 'deactivated')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.users IS 'Shared application profile table for all registered EventHub users. Linked to Supabase auth.users via auth_user_id.';
COMMENT ON COLUMN public.users.auth_user_id IS 'References auth.users(id). Prevents duplicate auth accounts across roles.';

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON public.users
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email);
CREATE INDEX IF NOT EXISTS idx_users_auth_user_id ON public.users(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_users_account_status ON public.users(account_status);

-- ----------------------------------------------------------------------------
-- 2. roles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles (
    role_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_name       VARCHAR(100) NOT NULL UNIQUE,
    description     TEXT
);

COMMENT ON TABLE public.roles IS 'Application RBAC roles. Per system.txt, Event Manager is the main admin role (no separate Company Admin role).';

-- ----------------------------------------------------------------------------
-- 3. user_roles (many-to-many: users <-> roles)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_roles (
    user_role_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    role_id         UUID NOT NULL REFERENCES public.roles(role_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    assigned_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_user_roles_user_role UNIQUE (user_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role_id ON public.user_roles(role_id);

-- ----------------------------------------------------------------------------
-- 4. permissions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.permissions (
    permission_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permission_name VARCHAR(150) NOT NULL UNIQUE,
    description     TEXT
);

-- ----------------------------------------------------------------------------
-- 5. role_permissions (many-to-many: roles <-> permissions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.role_permissions (
    role_permission_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id             UUID NOT NULL REFERENCES public.roles(role_id) ON DELETE CASCADE ON UPDATE CASCADE,
    permission_id       UUID NOT NULL REFERENCES public.permissions(permission_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT uq_role_permissions_role_perm UNIQUE (role_id, permission_id)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role_id ON public.role_permissions(role_id);
CREATE INDEX IF NOT EXISTS idx_role_permissions_permission_id ON public.role_permissions(permission_id);

-- ----------------------------------------------------------------------------
-- 6. clients (1:0..1 extension profile for client users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clients (
    client_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL UNIQUE REFERENCES public.users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    district        VARCHAR(100),
    address         TEXT
);

CREATE INDEX IF NOT EXISTS idx_clients_user_id ON public.clients(user_id);
CREATE INDEX IF NOT EXISTS idx_clients_district ON public.clients(district);

-- ----------------------------------------------------------------------------
-- 7. staff_profiles (1:0..1 extension profile for internal staff users)
--    Job titles (e.g., Finance Officer, Operations Coordinator) are stored
--    separately from RBAC roles per system.txt.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff_profiles (
    staff_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL UNIQUE REFERENCES public.users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    job_title       VARCHAR(150) NOT NULL,
    department      VARCHAR(150),
    staff_status    VARCHAR(50) NOT NULL DEFAULT 'active'
                    CHECK (staff_status IN ('active', 'on_leave', 'suspended', 'inactive'))
);

COMMENT ON TABLE public.staff_profiles IS 'Stores internal staff metadata such as job_title and department, separate from application roles.';

CREATE INDEX IF NOT EXISTS idx_staff_profiles_user_id ON public.staff_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_staff_profiles_status ON public.staff_profiles(staff_status);

-- ----------------------------------------------------------------------------
-- 8. staff_invitations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff_invitations (
    invitation_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invited_by          UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    email               VARCHAR(255) NOT NULL,
    role_id             UUID NOT NULL REFERENCES public.roles(role_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    invitation_status   VARCHAR(50) NOT NULL DEFAULT 'pending'
                        CHECK (invitation_status IN ('pending', 'accepted', 'expired', 'revoked')),
    expires_at          TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_staff_invitations_email ON public.staff_invitations(email);
CREATE INDEX IF NOT EXISTS idx_staff_invitations_status ON public.staff_invitations(invitation_status);
CREATE INDEX IF NOT EXISTS idx_staff_invitations_invited_by ON public.staff_invitations(invited_by);

-- ----------------------------------------------------------------------------
-- 9. notifications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
    notification_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    title               VARCHAR(255) NOT NULL,
    message             TEXT NOT NULL,
    notification_type   VARCHAR(100) NOT NULL,
    is_read             BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read) WHERE is_read = FALSE;
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON public.notifications(created_at DESC);

-- ----------------------------------------------------------------------------
-- 10. notification_preferences
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_preferences (
    preference_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    notification_type   VARCHAR(100) NOT NULL,
    email_enabled       BOOLEAN NOT NULL DEFAULT TRUE,
    in_app_enabled      BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_notification_prefs_user_type UNIQUE (user_id, notification_type)
);

CREATE INDEX IF NOT EXISTS idx_notification_preferences_user_id ON public.notification_preferences(user_id);

-- ----------------------------------------------------------------------------
-- 11. audit_logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
    audit_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID REFERENCES public.users(user_id) ON DELETE SET NULL ON UPDATE CASCADE,
    action          VARCHAR(150) NOT NULL,
    entity_name     VARCHAR(150) NOT NULL,
    entity_id       UUID,
    details         JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_name, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);


-- ============================================================================
-- Migration 002: Vendor Management
-- Source of Truth: docs/EventHub_ERD.puml & docs/system.txt
-- Depends on: 001_create_user_management.sql
-- ============================================================================
-- Note: vendor_check_ins is created in Migration 003 (depends on
--       event_vendor_assignments).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. service_categories
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_categories (
    category_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_name   VARCHAR(150) NOT NULL UNIQUE,
    description     TEXT
);

-- ----------------------------------------------------------------------------
-- 2. vendors
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vendors (
    vendor_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL UNIQUE REFERENCES public.users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    category_id         UUID NOT NULL REFERENCES public.service_categories(category_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    business_name       VARCHAR(255) NOT NULL,
    description         TEXT,
    district            VARCHAR(100),
    verification_status VARCHAR(50) NOT NULL DEFAULT 'pending'
                        CHECK (verification_status IN ('pending', 'under_review', 'verified', 'rejected', 'blacklisted')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vendors_user_id ON public.vendors(user_id);
CREATE INDEX IF NOT EXISTS idx_vendors_category_id ON public.vendors(category_id);
CREATE INDEX IF NOT EXISTS idx_vendors_district ON public.vendors(district);
CREATE INDEX IF NOT EXISTS idx_vendors_verification_status ON public.vendors(verification_status);

-- ----------------------------------------------------------------------------
-- 3. vendor_services
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vendor_services (
    service_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id       UUID NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE CASCADE ON UPDATE CASCADE,
    service_name    VARCHAR(255) NOT NULL,
    description     TEXT,
    base_price      NUMERIC(12, 2) NOT NULL CHECK (base_price >= 0),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_vendor_services_vendor_id ON public.vendor_services(vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_services_active ON public.vendor_services(is_active);

-- ----------------------------------------------------------------------------
-- 4. pricing_rules
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pricing_rules (
    pricing_rule_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id       UUID NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE CASCADE ON UPDATE CASCADE,
    service_id      UUID NOT NULL REFERENCES public.vendor_services(service_id) ON DELETE CASCADE ON UPDATE CASCADE,
    pricing_type    VARCHAR(100) NOT NULL,
    price           NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
    conditions      TEXT
);

CREATE INDEX IF NOT EXISTS idx_pricing_rules_vendor_id ON public.pricing_rules(vendor_id);
CREATE INDEX IF NOT EXISTS idx_pricing_rules_service_id ON public.pricing_rules(service_id);

-- ----------------------------------------------------------------------------
-- 5. vendor_portfolio
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vendor_portfolio (
    portfolio_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id       UUID NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE CASCADE ON UPDATE CASCADE,
    image_url       TEXT NOT NULL,
    description     TEXT
);

CREATE INDEX IF NOT EXISTS idx_vendor_portfolio_vendor_id ON public.vendor_portfolio(vendor_id);

-- ----------------------------------------------------------------------------
-- 6. vendor_availability
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vendor_availability (
    availability_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id           UUID NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE CASCADE ON UPDATE CASCADE,
    available_date      DATE NOT NULL,
    availability_status VARCHAR(50) NOT NULL DEFAULT 'available'
                        CHECK (availability_status IN ('available', 'reserved', 'booked', 'unavailable')),
    CONSTRAINT uq_vendor_availability_date UNIQUE (vendor_id, available_date)
);

CREATE INDEX IF NOT EXISTS idx_vendor_availability_vendor_date ON public.vendor_availability(vendor_id, available_date);
CREATE INDEX IF NOT EXISTS idx_vendor_availability_status ON public.vendor_availability(availability_status);

-- ----------------------------------------------------------------------------
-- 7. vendor_verification_documents
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vendor_verification_documents (
    document_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id           UUID NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE CASCADE ON UPDATE CASCADE,
    document_type       VARCHAR(100) NOT NULL,
    document_url        TEXT NOT NULL,
    verification_status VARCHAR(50) NOT NULL DEFAULT 'pending'
                        CHECK (verification_status IN ('pending', 'approved', 'rejected'))
);

CREATE INDEX IF NOT EXISTS idx_vendor_docs_vendor_id ON public.vendor_verification_documents(vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_docs_status ON public.vendor_verification_documents(verification_status);

-- ----------------------------------------------------------------------------
-- 8. vendor_blacklist_entries
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vendor_blacklist_entries (
    blacklist_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id       UUID NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE CASCADE ON UPDATE CASCADE,
    created_by      UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    reason          TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vendor_blacklist_vendor_id ON public.vendor_blacklist_entries(vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_blacklist_created_by ON public.vendor_blacklist_entries(created_by);

-- ----------------------------------------------------------------------------
-- 9. vendor_review_actions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vendor_review_actions (
    review_action_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id           UUID NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE CASCADE ON UPDATE CASCADE,
    reviewer_id         UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    action              VARCHAR(100) NOT NULL
                        CHECK (action IN ('submitted', 'approved', 'rejected', 'changes_requested', 'blacklisted', 'reinstated')),
    remarks             TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vendor_review_actions_vendor_id ON public.vendor_review_actions(vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_review_actions_reviewer_id ON public.vendor_review_actions(reviewer_id);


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


-- ============================================================================
-- Migration 006: Payment, Milestone Holding, Payout, Refund & Dispute Management
-- Source of Truth: docs/EventHub_ERD.puml & docs/system.txt
-- Depends on: 001, 002, 003, 004, 005
-- ============================================================================
-- Business Rules Enforced:
--   1. Client payments: 20% deposit and 80% balance (via payment_dues.due_type).
--   2. Vendor payout milestones: 20%, 50%, and 30% (via payment_milestones).
--   3. Company-managed payment holding & release:
--      payment_release_decisions records the approval/hold decision separately
--      from payouts (which tracks the actual bank transfer & bank_reference).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. payment_dues
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_dues (
    due_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    package_id      UUID REFERENCES public.packages(package_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    ticket_order_id UUID REFERENCES public.ticket_orders(ticket_order_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    due_type        VARCHAR(50) NOT NULL
                    CHECK (due_type IN ('deposit_20', 'balance_80', 'ticket_full', 'additional')),
    amount          NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    due_date        TIMESTAMPTZ,
    due_status      VARCHAR(50) NOT NULL DEFAULT 'pending'
                    CHECK (due_status IN ('pending', 'partially_paid', 'paid', 'overdue', 'cancelled', 'waived')),
    -- A due must belong to either a package OR a ticket order (not both, not neither)
    CONSTRAINT chk_payment_dues_source_xor CHECK (
        (package_id IS NOT NULL AND ticket_order_id IS NULL) OR
        (package_id IS NULL AND ticket_order_id IS NOT NULL)
    )
);

COMMENT ON TABLE public.payment_dues IS 'Tracks amounts owed for client packages (20% deposit, 80% balance) or public ticket orders.';

CREATE INDEX IF NOT EXISTS idx_payment_dues_package_id ON public.payment_dues(package_id);
CREATE INDEX IF NOT EXISTS idx_payment_dues_ticket_order_id ON public.payment_dues(ticket_order_id);
CREATE INDEX IF NOT EXISTS idx_payment_dues_status ON public.payment_dues(due_status);
CREATE INDEX IF NOT EXISTS idx_payment_dues_due_date ON public.payment_dues(due_date);

-- ----------------------------------------------------------------------------
-- 2. payments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
    payment_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    due_id              UUID NOT NULL REFERENCES public.payment_dues(due_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    payer_user_id       UUID REFERENCES public.users(user_id) ON DELETE SET NULL ON UPDATE CASCADE,
    provider            VARCHAR(100) NOT NULL,
    provider_payment_id VARCHAR(255),
    amount              NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    currency            VARCHAR(10) NOT NULL DEFAULT 'LKR',
    payment_status      VARCHAR(50) NOT NULL DEFAULT 'pending'
                        CHECK (payment_status IN ('pending', 'processing', 'succeeded', 'held', 'failed', 'cancelled', 'refunded')),
    paid_at             TIMESTAMPTZ
);

COMMENT ON COLUMN public.payments.payer_user_id IS 'Nullable to support payments from unregistered public ticket attendees.';

CREATE INDEX IF NOT EXISTS idx_payments_due_id ON public.payments(due_id);
CREATE INDEX IF NOT EXISTS idx_payments_payer_user_id ON public.payments(payer_user_id);
CREATE INDEX IF NOT EXISTS idx_payments_provider_id ON public.payments(provider, provider_payment_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments(payment_status);

-- ----------------------------------------------------------------------------
-- 3. payment_attempts
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_attempts (
    attempt_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id      UUID NOT NULL REFERENCES public.payments(payment_id) ON DELETE CASCADE ON UPDATE CASCADE,
    attempt_number  INTEGER NOT NULL CHECK (attempt_number > 0),
    attempt_status  VARCHAR(50) NOT NULL
                    CHECK (attempt_status IN ('initiated', 'processing', 'succeeded', 'failed', 'cancelled')),
    failure_reason  TEXT,
    attempted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_payment_attempts_number UNIQUE (payment_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS idx_payment_attempts_payment_id ON public.payment_attempts(payment_id);

-- ----------------------------------------------------------------------------
-- 4. payment_webhook_events (idempotency log for payment gateways)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
    webhook_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider            VARCHAR(100) NOT NULL,
    provider_event_id   VARCHAR(255) NOT NULL UNIQUE,
    event_type          VARCHAR(150) NOT NULL,
    payload             JSONB NOT NULL,
    processed_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_provider ON public.payment_webhook_events(provider);
CREATE INDEX IF NOT EXISTS idx_webhook_events_type ON public.payment_webhook_events(event_type);

-- ----------------------------------------------------------------------------
-- 5. receipts (1:0..1 with payments)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.receipts (
    receipt_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id      UUID NOT NULL UNIQUE REFERENCES public.payments(payment_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    receipt_number  VARCHAR(100) NOT NULL UNIQUE,
    receipt_url     TEXT,
    issued_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_receipts_payment_id ON public.receipts(payment_id);

-- ----------------------------------------------------------------------------
-- 6. payment_allocations (maps incoming payments to vendor assignments)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_allocations (
    allocation_id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id                  UUID NOT NULL REFERENCES public.payments(payment_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    event_vendor_assignment_id  UUID NOT NULL REFERENCES public.event_vendor_assignments(event_vendor_assignment_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    allocated_amount            NUMERIC(12, 2) NOT NULL CHECK (allocated_amount > 0),
    allocated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_allocations_payment_id ON public.payment_allocations(payment_id);
CREATE INDEX IF NOT EXISTS idx_payment_allocations_eva_id ON public.payment_allocations(event_vendor_assignment_id);

-- ----------------------------------------------------------------------------
-- 7. payment_milestones (vendor payout schedule: 20%, 50%, 30%)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_milestones (
    milestone_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_vendor_assignment_id  UUID NOT NULL REFERENCES public.event_vendor_assignments(event_vendor_assignment_id) ON DELETE CASCADE ON UPDATE CASCADE,
    milestone_name              VARCHAR(150) NOT NULL,
    percentage                  NUMERIC(5, 2) NOT NULL CHECK (percentage IN (20.00, 50.00, 30.00)),
    amount                      NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    milestone_status            VARCHAR(50) NOT NULL DEFAULT 'pending'
                                CHECK (milestone_status IN ('pending', 'eligible', 'held', 'approved', 'released', 'cancelled')),
    eligible_at                 TIMESTAMPTZ
);

COMMENT ON TABLE public.payment_milestones IS 'Vendor payout milestones enforcing the 20% / 50% / 30% split.';

CREATE INDEX IF NOT EXISTS idx_payment_milestones_eva_id ON public.payment_milestones(event_vendor_assignment_id);
CREATE INDEX IF NOT EXISTS idx_payment_milestones_status ON public.payment_milestones(milestone_status);

-- ----------------------------------------------------------------------------
-- 8. payment_release_decisions (approval record separate from bank transfer)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_release_decisions (
    decision_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    milestone_id    UUID NOT NULL REFERENCES public.payment_milestones(milestone_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    officer_id      UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    decision        VARCHAR(50) NOT NULL
                    CHECK (decision IN ('approved', 'held', 'rejected', 'escalated')),
    remarks         TEXT,
    decided_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.payment_release_decisions IS 'Records authorization/hold decisions separately from actual bank transfer payouts.';

CREATE INDEX IF NOT EXISTS idx_release_decisions_milestone_id ON public.payment_release_decisions(milestone_id);
CREATE INDEX IF NOT EXISTS idx_release_decisions_officer_id ON public.payment_release_decisions(officer_id);

-- ----------------------------------------------------------------------------
-- 9. payout_accounts (vendor bank details; sensitive reference encrypted)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payout_accounts (
    payout_account_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id                   UUID NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE CASCADE ON UPDATE CASCADE,
    bank_name                   VARCHAR(150) NOT NULL,
    account_holder              VARCHAR(255) NOT NULL,
    encrypted_account_reference TEXT NOT NULL,
    is_active                   BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_payout_accounts_vendor_id ON public.payout_accounts(vendor_id);

-- ----------------------------------------------------------------------------
-- 10. payouts (actual bank transfer execution; 1:0..1 with payment_milestones)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payouts (
    payout_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    milestone_id        UUID NOT NULL UNIQUE REFERENCES public.payment_milestones(milestone_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    payout_account_id   UUID NOT NULL REFERENCES public.payout_accounts(payout_account_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    approved_by         UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    amount              NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    commission_amount   NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (commission_amount >= 0),
    bank_reference      VARCHAR(255),
    payout_status       VARCHAR(50) NOT NULL DEFAULT 'pending'
                        CHECK (payout_status IN ('pending', 'processing', 'transferred', 'failed', 'on_hold', 'cancelled')),
    transferred_at      TIMESTAMPTZ
);

COMMENT ON TABLE public.payouts IS 'Actual bank transfer execution record, separate from payment_release_decisions.';

CREATE INDEX IF NOT EXISTS idx_payouts_milestone_id ON public.payouts(milestone_id);
CREATE INDEX IF NOT EXISTS idx_payouts_account_id ON public.payouts(payout_account_id);
CREATE INDEX IF NOT EXISTS idx_payouts_approved_by ON public.payouts(approved_by);
CREATE INDEX IF NOT EXISTS idx_payouts_status ON public.payouts(payout_status);

-- ----------------------------------------------------------------------------
-- 11. refunds
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.refunds (
    refund_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id      UUID NOT NULL REFERENCES public.payments(payment_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    requested_by    UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    approved_by     UUID REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    amount          NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    reason          TEXT NOT NULL,
    refund_status   VARCHAR(50) NOT NULL DEFAULT 'requested'
                    CHECK (refund_status IN ('requested', 'under_review', 'approved', 'rejected', 'processed', 'failed')),
    processed_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_refunds_payment_id ON public.refunds(payment_id);
CREATE INDEX IF NOT EXISTS idx_refunds_requested_by ON public.refunds(requested_by);
CREATE INDEX IF NOT EXISTS idx_refunds_approved_by ON public.refunds(approved_by);
CREATE INDEX IF NOT EXISTS idx_refunds_status ON public.refunds(refund_status);

-- ----------------------------------------------------------------------------
-- 12. disputes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.disputes (
    dispute_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id        UUID NOT NULL REFERENCES public.events(event_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    booking_id      UUID REFERENCES public.bookings(booking_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    raised_by       UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    assigned_to     UUID REFERENCES public.users(user_id) ON DELETE SET NULL ON UPDATE CASCADE,
    dispute_type    VARCHAR(100) NOT NULL,
    description     TEXT NOT NULL,
    dispute_status  VARCHAR(50) NOT NULL DEFAULT 'open'
                    CHECK (dispute_status IN ('open', 'investigating', 'awaiting_response', 'resolved', 'closed', 'escalated')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_disputes_event_id ON public.disputes(event_id);
CREATE INDEX IF NOT EXISTS idx_disputes_booking_id ON public.disputes(booking_id);
CREATE INDEX IF NOT EXISTS idx_disputes_raised_by ON public.disputes(raised_by);
CREATE INDEX IF NOT EXISTS idx_disputes_assigned_to ON public.disputes(assigned_to);
CREATE INDEX IF NOT EXISTS idx_disputes_status ON public.disputes(dispute_status);

-- ----------------------------------------------------------------------------
-- 13. dispute_evidence
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dispute_evidence (
    evidence_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dispute_id      UUID NOT NULL REFERENCES public.disputes(dispute_id) ON DELETE CASCADE ON UPDATE CASCADE,
    submitted_by    UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    evidence_url    TEXT NOT NULL,
    description     TEXT,
    submitted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dispute_evidence_dispute_id ON public.dispute_evidence(dispute_id);
CREATE INDEX IF NOT EXISTS idx_dispute_evidence_submitted_by ON public.dispute_evidence(submitted_by);

-- ----------------------------------------------------------------------------
-- 14. dispute_activity
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dispute_activity (
    activity_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dispute_id      UUID NOT NULL REFERENCES public.disputes(dispute_id) ON DELETE CASCADE ON UPDATE CASCADE,
    user_id         UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    activity_type   VARCHAR(100) NOT NULL,
    notes           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dispute_activity_dispute_id ON public.dispute_activity(dispute_id);
CREATE INDEX IF NOT EXISTS idx_dispute_activity_user_id ON public.dispute_activity(user_id);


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


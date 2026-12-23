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

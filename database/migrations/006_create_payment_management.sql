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

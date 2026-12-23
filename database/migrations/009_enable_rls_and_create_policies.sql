-- ============================================================================
-- Migration 009: Enable Row Level Security (RLS) & Create Access Policies
-- Source of Truth: docs/EventHub_ERD.puml & docs/system.txt
-- Depends on: 001 through 008, and seeds/001_initial_data.sql (roles/permissions)
-- ============================================================================
-- Security Architecture:
--   - All 62 tables in public schema have RLS enabled.
--   - SECURITY DEFINER helper functions (with fixed search_path = public, auth)
--     prevent recursive RLS policy lookups on users, roles, and permissions.
--   - Private Event Guest RSVP (by token) and unauthenticated Public Ticket
--     Checkout are NOT exposed directly to anon via broad table policies; they
--     must execute via server-side Next.js API routes (service_role) or scoped
--     SECURITY DEFINER RPCs.
--   - Supabase-managed schemas (auth, storage, realtime, etc.) are untouched.
--   - This file has NOT been executed against Supabase yet. Validate all
--     policies in a staging environment before production use.
-- ============================================================================

-- ============================================================================
-- PART 1: NON-RECURSIVE SECURITY DEFINER HELPER FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_user_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT u.user_id
    FROM public.users u
    WHERE u.auth_user_id = auth.uid()
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_client_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT c.client_id
    FROM public.clients c
    WHERE c.user_id = public.current_user_id()
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_vendor_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT v.vendor_id
    FROM public.vendors v
    WHERE v.user_id = public.current_user_id()
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_staff_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT s.staff_id
    FROM public.staff_profiles s
    WHERE s.user_id = public.current_user_id()
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_role(p_role_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_roles ur
        JOIN public.roles r ON r.role_id = ur.role_id
        WHERE ur.user_id = public.current_user_id()
          AND r.role_name = p_role_name
    );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(p_permission_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_roles ur
        JOIN public.role_permissions rp ON rp.role_id = ur.role_id
        JOIN public.permissions p ON p.permission_id = rp.permission_id
        WHERE ur.user_id = public.current_user_id()
          AND p.permission_name = p_permission_name
    );
$$;

CREATE OR REPLACE FUNCTION public.is_assigned_to_event(p_event_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.event_staff_assignments esa
        WHERE esa.event_id = p_event_id
          AND esa.staff_id = public.current_staff_id()
          AND esa.assignment_status IN ('assigned', 'confirmed', 'active')
    );
$$;

CREATE OR REPLACE FUNCTION public.is_assigned_to_gate(p_gate_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.gate_assignments ga
        WHERE ga.gate_id = p_gate_id
          AND ga.staff_id = public.current_staff_id()
          AND ga.assignment_status IN ('assigned', 'active')
    );
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_participant(p_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.conversation_participants cp
        WHERE cp.conversation_id = p_conversation_id
          AND cp.user_id = public.current_user_id()
    );
$$;

-- Restrict execute privileges on helper functions
REVOKE ALL ON FUNCTION public.current_user_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_client_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_vendor_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_staff_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_role(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_permission(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_assigned_to_event(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_assigned_to_gate(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_conversation_participant(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_user_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_client_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_vendor_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_staff_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_assigned_to_event(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_assigned_to_gate(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_conversation_participant(UUID) TO authenticated;

-- ============================================================================
-- PART 2: ENABLE ROW LEVEL SECURITY ON ALL 62 TABLES
-- ============================================================================

-- 001: User Management (11)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 002: Vendor Management (9)
ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_portfolio ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_verification_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_blacklist_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_review_actions ENABLE ROW LEVEL SECURITY;

-- 003: Event Management (4)
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_staff_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_vendor_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_check_ins ENABLE ROW LEVEL SECURITY;

-- 004: Booking & Package Management (6)
ALTER TABLE public.packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.package_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.package_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.package_review_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

-- 005: Ticketing Management (8)
ALTER TABLE public.ticket_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_gates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gate_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_checkins ENABLE ROW LEVEL SECURITY;

-- 006: Payment Management (14)
ALTER TABLE public.payment_dues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_release_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispute_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispute_activity ENABLE ROW LEVEL SECURITY;

-- 007: Guest Management (5)
ALTER TABLE public.event_guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rsvp_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_table_assignments ENABLE ROW LEVEL SECURITY;

-- 008: Communication & Operations (5)
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_timeline ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- PART 3: POLICIES — 001 USER MANAGEMENT, RBAC, NOTIFICATIONS & AUDIT
-- ============================================================================

-- users
CREATE POLICY users_select_own_or_admin ON public.users
    FOR SELECT TO authenticated
    USING (auth_user_id = auth.uid() OR public.has_permission('users.manage'));

CREATE POLICY users_update_own_or_admin ON public.users
    FOR UPDATE TO authenticated
    USING (auth_user_id = auth.uid() OR public.has_permission('users.manage'))
    WITH CHECK (auth_user_id = auth.uid() OR public.has_permission('users.manage'));

-- roles / permissions / role_permissions (read for authenticated, manage for roles.manage)
CREATE POLICY roles_select_authenticated ON public.roles
    FOR SELECT TO authenticated
    USING (public.current_user_id() IS NOT NULL);

CREATE POLICY roles_manage ON public.roles
    FOR ALL TO authenticated
    USING (public.has_permission('roles.manage'))
    WITH CHECK (public.has_permission('roles.manage'));

CREATE POLICY permissions_select_authenticated ON public.permissions
    FOR SELECT TO authenticated
    USING (public.current_user_id() IS NOT NULL);

CREATE POLICY permissions_manage ON public.permissions
    FOR ALL TO authenticated
    USING (public.has_permission('roles.manage'))
    WITH CHECK (public.has_permission('roles.manage'));

CREATE POLICY role_permissions_select_authenticated ON public.role_permissions
    FOR SELECT TO authenticated
    USING (public.current_user_id() IS NOT NULL);

CREATE POLICY role_permissions_manage ON public.role_permissions
    FOR ALL TO authenticated
    USING (public.has_permission('roles.manage'))
    WITH CHECK (public.has_permission('roles.manage'));

-- user_roles
CREATE POLICY user_roles_select_own_or_admin ON public.user_roles
    FOR SELECT TO authenticated
    USING (user_id = public.current_user_id() OR public.has_permission('roles.manage') OR public.has_permission('users.manage'));

CREATE POLICY user_roles_manage ON public.user_roles
    FOR ALL TO authenticated
    USING (public.has_permission('roles.manage'))
    WITH CHECK (public.has_permission('roles.manage'));

-- clients
CREATE POLICY clients_select_own_or_admin ON public.clients
    FOR SELECT TO authenticated
    USING (user_id = public.current_user_id() OR public.has_permission('users.manage') OR public.has_permission('events.manage_all'));

CREATE POLICY clients_update_own_or_admin ON public.clients
    FOR UPDATE TO authenticated
    USING (user_id = public.current_user_id() OR public.has_permission('users.manage'))
    WITH CHECK (user_id = public.current_user_id() OR public.has_permission('users.manage'));

-- staff_profiles
CREATE POLICY staff_profiles_select_own_or_admin ON public.staff_profiles
    FOR SELECT TO authenticated
    USING (user_id = public.current_user_id() OR public.has_permission('users.manage') OR public.has_permission('staff.assign'));

CREATE POLICY staff_profiles_manage ON public.staff_profiles
    FOR ALL TO authenticated
    USING (public.has_permission('users.manage'))
    WITH CHECK (public.has_permission('users.manage'));

-- staff_invitations
CREATE POLICY staff_invitations_manage ON public.staff_invitations
    FOR ALL TO authenticated
    USING (public.has_permission('users.manage'))
    WITH CHECK (public.has_permission('users.manage'));

-- notifications
CREATE POLICY notifications_select_own ON public.notifications
    FOR SELECT TO authenticated
    USING (user_id = public.current_user_id());

CREATE POLICY notifications_update_own ON public.notifications
    FOR UPDATE TO authenticated
    USING (user_id = public.current_user_id())
    WITH CHECK (user_id = public.current_user_id());

-- notification_preferences
CREATE POLICY notification_prefs_own ON public.notification_preferences
    FOR ALL TO authenticated
    USING (user_id = public.current_user_id())
    WITH CHECK (user_id = public.current_user_id());

-- audit_logs (read-only for authorized staff; writes via server-side service_role only)
CREATE POLICY audit_logs_select_authorized ON public.audit_logs
    FOR SELECT TO authenticated
    USING (public.has_permission('audit_logs.view'));

-- ============================================================================
-- PART 4: POLICIES — 002 VENDOR MANAGEMENT
-- ============================================================================

-- service_categories (public reference catalog)
CREATE POLICY service_categories_select_public ON public.service_categories
    FOR SELECT TO anon, authenticated
    USING (TRUE);

CREATE POLICY service_categories_manage ON public.service_categories
    FOR ALL TO authenticated
    USING (public.has_permission('vendors.review'))
    WITH CHECK (public.has_permission('vendors.review'));

-- vendors (verified vendors readable by authenticated; full access for owner/reviewer)
CREATE POLICY vendors_select ON public.vendors
    FOR SELECT TO authenticated
    USING (
        user_id = public.current_user_id()
        OR verification_status = 'verified'
        OR public.has_permission('vendors.review')
        OR public.has_permission('events.manage_all')
    );

CREATE POLICY vendors_insert_self ON public.vendors
    FOR INSERT TO authenticated
    WITH CHECK (user_id = public.current_user_id());

CREATE POLICY vendors_update_self_or_reviewer ON public.vendors
    FOR UPDATE TO authenticated
    USING (user_id = public.current_user_id() OR public.has_permission('vendors.review'))
    WITH CHECK (user_id = public.current_user_id() OR public.has_permission('vendors.review'));

-- vendor_services
CREATE POLICY vendor_services_select ON public.vendor_services
    FOR SELECT TO authenticated
    USING (
        vendor_id = public.current_vendor_id()
        OR is_active = TRUE
        OR public.has_permission('vendors.review')
    );

CREATE POLICY vendor_services_manage_own ON public.vendor_services
    FOR ALL TO authenticated
    USING (vendor_id = public.current_vendor_id() OR public.has_permission('vendors.review'))
    WITH CHECK (vendor_id = public.current_vendor_id() OR public.has_permission('vendors.review'));

-- pricing_rules
CREATE POLICY pricing_rules_select ON public.pricing_rules
    FOR SELECT TO authenticated
    USING (
        vendor_id = public.current_vendor_id()
        OR public.has_permission('vendors.review')
        OR public.has_permission('events.manage_all')
    );

CREATE POLICY pricing_rules_manage_own ON public.pricing_rules
    FOR ALL TO authenticated
    USING (vendor_id = public.current_vendor_id() OR public.has_permission('vendors.review'))
    WITH CHECK (vendor_id = public.current_vendor_id() OR public.has_permission('vendors.review'));

-- vendor_portfolio
CREATE POLICY vendor_portfolio_select ON public.vendor_portfolio
    FOR SELECT TO authenticated
    USING (
        vendor_id = public.current_vendor_id()
        OR EXISTS (
            SELECT 1 FROM public.vendors v
            WHERE v.vendor_id = vendor_portfolio.vendor_id
              AND v.verification_status = 'verified'
        )
        OR public.has_permission('vendors.review')
    );

CREATE POLICY vendor_portfolio_manage_own ON public.vendor_portfolio
    FOR ALL TO authenticated
    USING (vendor_id = public.current_vendor_id())
    WITH CHECK (vendor_id = public.current_vendor_id());

-- vendor_availability
CREATE POLICY vendor_availability_select ON public.vendor_availability
    FOR SELECT TO authenticated
    USING (
        vendor_id = public.current_vendor_id()
        OR public.has_permission('vendors.review')
        OR public.has_permission('events.manage_all')
    );

CREATE POLICY vendor_availability_manage_own ON public.vendor_availability
    FOR ALL TO authenticated
    USING (vendor_id = public.current_vendor_id())
    WITH CHECK (vendor_id = public.current_vendor_id());

-- vendor_verification_documents (private: owner + reviewers only)
CREATE POLICY vendor_docs_select ON public.vendor_verification_documents
    FOR SELECT TO authenticated
    USING (vendor_id = public.current_vendor_id() OR public.has_permission('vendors.review'));

CREATE POLICY vendor_docs_insert_own ON public.vendor_verification_documents
    FOR INSERT TO authenticated
    WITH CHECK (vendor_id = public.current_vendor_id());

CREATE POLICY vendor_docs_update_reviewer ON public.vendor_verification_documents
    FOR UPDATE TO authenticated
    USING (public.has_permission('vendors.review'))
    WITH CHECK (public.has_permission('vendors.review'));

-- vendor_blacklist_entries (reviewers only)
CREATE POLICY vendor_blacklist_manage ON public.vendor_blacklist_entries
    FOR ALL TO authenticated
    USING (public.has_permission('vendors.review'))
    WITH CHECK (public.has_permission('vendors.review'));

-- vendor_review_actions
CREATE POLICY vendor_review_actions_select ON public.vendor_review_actions
    FOR SELECT TO authenticated
    USING (vendor_id = public.current_vendor_id() OR public.has_permission('vendors.review'));

CREATE POLICY vendor_review_actions_insert ON public.vendor_review_actions
    FOR INSERT TO authenticated
    WITH CHECK (public.has_permission('vendors.review') AND reviewer_id = public.current_user_id());

-- ============================================================================
-- PART 5: POLICIES — 003 EVENT MANAGEMENT & ASSIGNMENTS
-- ============================================================================

-- events
CREATE POLICY events_select_public_anon ON public.events
    FOR SELECT TO anon
    USING (event_visibility = 'public' AND event_status IN ('confirmed', 'in_progress'));

CREATE POLICY events_select_authenticated ON public.events
    FOR SELECT TO authenticated
    USING (
        event_visibility = 'public'
        OR client_id = public.current_client_id()
        OR public.has_permission('events.manage_all')
        OR public.is_assigned_to_event(event_id)
        OR EXISTS (
            SELECT 1 FROM public.event_vendor_assignments eva
            WHERE eva.event_id = events.event_id
              AND eva.vendor_id = public.current_vendor_id()
        )
    );

CREATE POLICY events_insert_client_or_manager ON public.events
    FOR INSERT TO authenticated
    WITH CHECK (client_id = public.current_client_id() OR public.has_permission('events.manage_all'));

CREATE POLICY events_update_client_or_manager ON public.events
    FOR UPDATE TO authenticated
    USING (client_id = public.current_client_id() OR public.has_permission('events.manage_all'))
    WITH CHECK (client_id = public.current_client_id() OR public.has_permission('events.manage_all'));

-- event_staff_assignments
CREATE POLICY event_staff_assignments_select ON public.event_staff_assignments
    FOR SELECT TO authenticated
    USING (
        staff_id = public.current_staff_id()
        OR public.has_permission('staff.assign')
        OR public.has_permission('events.manage_all')
    );

CREATE POLICY event_staff_assignments_manage ON public.event_staff_assignments
    FOR ALL TO authenticated
    USING (public.has_permission('staff.assign'))
    WITH CHECK (public.has_permission('staff.assign'));

-- event_vendor_assignments
CREATE POLICY eva_select ON public.event_vendor_assignments
    FOR SELECT TO authenticated
    USING (
        vendor_id = public.current_vendor_id()
        OR public.has_permission('events.manage_all')
        OR public.is_assigned_to_event(event_id)
        OR EXISTS (
            SELECT 1 FROM public.events e
            WHERE e.event_id = event_vendor_assignments.event_id
              AND e.client_id = public.current_client_id()
        )
    );

CREATE POLICY eva_manage ON public.event_vendor_assignments
    FOR ALL TO authenticated
    USING (public.has_permission('events.manage_all'))
    WITH CHECK (public.has_permission('events.manage_all'));

-- vendor_check_ins
CREATE POLICY vendor_check_ins_select ON public.vendor_check_ins
    FOR SELECT TO authenticated
    USING (
        public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.event_vendor_assignments eva
            WHERE eva.event_vendor_assignment_id = vendor_check_ins.event_vendor_assignment_id
              AND (eva.vendor_id = public.current_vendor_id() OR public.is_assigned_to_event(eva.event_id))
        )
    );

CREATE POLICY vendor_check_ins_insert ON public.vendor_check_ins
    FOR INSERT TO authenticated
    WITH CHECK (
        checked_by = public.current_user_id()
        AND (
            public.has_permission('events.manage_all')
            OR EXISTS (
                SELECT 1 FROM public.event_vendor_assignments eva
                WHERE eva.event_vendor_assignment_id = vendor_check_ins.event_vendor_assignment_id
                  AND (eva.vendor_id = public.current_vendor_id() OR public.is_assigned_to_event(eva.event_id))
            )
        )
    );

-- ============================================================================
-- PART 6: POLICIES — 004 BOOKING & PACKAGE MANAGEMENT
-- ============================================================================

-- packages
CREATE POLICY packages_select ON public.packages
    FOR SELECT TO authenticated
    USING (
        created_by = public.current_user_id()
        OR public.has_permission('packages.review')
        OR public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.events e
            WHERE e.event_id = packages.event_id
              AND e.client_id = public.current_client_id()
        )
    );

CREATE POLICY packages_manage ON public.packages
    FOR ALL TO authenticated
    USING (public.has_permission('packages.review') OR public.has_permission('events.manage_all'))
    WITH CHECK (public.has_permission('packages.review') OR public.has_permission('events.manage_all'));

-- package_items
CREATE POLICY package_items_select ON public.package_items
    FOR SELECT TO authenticated
    USING (
        vendor_id = public.current_vendor_id()
        OR public.has_permission('packages.review')
        OR EXISTS (
            SELECT 1 FROM public.packages p
            JOIN public.events e ON e.event_id = p.event_id
            WHERE p.package_id = package_items.package_id
              AND e.client_id = public.current_client_id()
        )
    );

CREATE POLICY package_items_manage ON public.package_items
    FOR ALL TO authenticated
    USING (public.has_permission('packages.review') OR public.has_permission('events.manage_all'))
    WITH CHECK (public.has_permission('packages.review') OR public.has_permission('events.manage_all'));

-- package_requests
CREATE POLICY package_requests_select ON public.package_requests
    FOR SELECT TO authenticated
    USING (vendor_id = public.current_vendor_id() OR public.has_permission('packages.review'));

CREATE POLICY package_requests_update_vendor ON public.package_requests
    FOR UPDATE TO authenticated
    USING (vendor_id = public.current_vendor_id() OR public.has_permission('packages.review'))
    WITH CHECK (vendor_id = public.current_vendor_id() OR public.has_permission('packages.review'));

-- package_review_actions
CREATE POLICY package_review_actions_select ON public.package_review_actions
    FOR SELECT TO authenticated
    USING (public.has_permission('packages.review') OR reviewer_id = public.current_user_id());

CREATE POLICY package_review_actions_insert ON public.package_review_actions
    FOR INSERT TO authenticated
    WITH CHECK (public.has_permission('packages.review') AND reviewer_id = public.current_user_id());

-- bookings
CREATE POLICY bookings_select ON public.bookings
    FOR SELECT TO authenticated
    USING (
        client_id = public.current_client_id()
        OR public.has_permission('bookings.view')
        AND (public.has_permission('events.manage_all') OR public.has_permission('payments.review'))
    );

CREATE POLICY bookings_manage ON public.bookings
    FOR ALL TO authenticated
    USING (public.has_permission('events.manage_all'))
    WITH CHECK (public.has_permission('events.manage_all'));

-- reviews
CREATE POLICY reviews_select_authenticated ON public.reviews
    FOR SELECT TO authenticated
    USING (
        client_id = public.current_client_id()
        OR vendor_id = public.current_vendor_id()
        OR public.has_permission('vendors.review')
        OR public.has_permission('events.manage_all')
    );

CREATE POLICY reviews_insert_client ON public.reviews
    FOR INSERT TO authenticated
    WITH CHECK (client_id = public.current_client_id());

-- ============================================================================
-- PART 7: POLICIES — 005 TICKETING & GATE OPERATIONS
-- ============================================================================

-- ticket_tiers (public read only for active tiers of published public events)
CREATE POLICY ticket_tiers_select_public ON public.ticket_tiers
    FOR SELECT TO anon, authenticated
    USING (
        (
            is_active = TRUE
            AND EXISTS (
                SELECT 1 FROM public.events e
                WHERE e.event_id = ticket_tiers.event_id
                  AND e.event_visibility = 'public'
                  AND e.event_status IN ('confirmed', 'in_progress')
            )
        )
        OR public.has_permission('events.manage_all')
        OR public.is_assigned_to_event(event_id)
    );

CREATE POLICY ticket_tiers_manage ON public.ticket_tiers
    FOR ALL TO authenticated
    USING (public.has_permission('events.manage_all'))
    WITH CHECK (public.has_permission('events.manage_all'));

-- ticket_orders (unauthenticated checkout goes via server-side API route)
CREATE POLICY ticket_orders_select ON public.ticket_orders
    FOR SELECT TO authenticated
    USING (
        user_id = public.current_user_id()
        OR public.has_permission('events.manage_all')
        OR public.has_permission('payments.review')
    );

-- ticket_order_items
CREATE POLICY ticket_order_items_select ON public.ticket_order_items
    FOR SELECT TO authenticated
    USING (
        public.has_permission('events.manage_all')
        OR public.has_permission('payments.review')
        OR EXISTS (
            SELECT 1 FROM public.ticket_orders o
            WHERE o.ticket_order_id = ticket_order_items.ticket_order_id
              AND o.user_id = public.current_user_id()
        )
    );

-- ticket_reservations (managed server-side; readable by owner or managers)
CREATE POLICY ticket_reservations_select ON public.ticket_reservations
    FOR SELECT TO authenticated
    USING (
        public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.ticket_orders o
            WHERE o.ticket_order_id = ticket_reservations.ticket_order_id
              AND o.user_id = public.current_user_id()
        )
    );

-- tickets
CREATE POLICY tickets_select ON public.tickets
    FOR SELECT TO authenticated
    USING (
        public.has_permission('events.manage_all')
        OR public.is_assigned_to_event(event_id)
        OR EXISTS (
            SELECT 1 FROM public.ticket_order_items oi
            JOIN public.ticket_orders o ON o.ticket_order_id = oi.ticket_order_id
            WHERE oi.order_item_id = tickets.order_item_id
              AND o.user_id = public.current_user_id()
        )
    );

-- event_gates
CREATE POLICY event_gates_select ON public.event_gates
    FOR SELECT TO authenticated
    USING (
        public.has_permission('events.manage_all')
        OR public.is_assigned_to_event(event_id)
        OR public.is_assigned_to_gate(gate_id)
    );

CREATE POLICY event_gates_manage ON public.event_gates
    FOR ALL TO authenticated
    USING (public.has_permission('events.manage_all'))
    WITH CHECK (public.has_permission('events.manage_all'));

-- gate_assignments
CREATE POLICY gate_assignments_select ON public.gate_assignments
    FOR SELECT TO authenticated
    USING (
        staff_id = public.current_staff_id()
        OR public.has_permission('staff.assign')
        OR public.has_permission('events.manage_all')
    );

CREATE POLICY gate_assignments_manage ON public.gate_assignments
    FOR ALL TO authenticated
    USING (public.has_permission('staff.assign'))
    WITH CHECK (public.has_permission('staff.assign'));

-- ticket_checkins (gate staff can only scan/insert for assigned gates)
CREATE POLICY ticket_checkins_select ON public.ticket_checkins
    FOR SELECT TO authenticated
    USING (
        public.has_permission('events.manage_all')
        OR public.is_assigned_to_gate(gate_id)
    );

CREATE POLICY ticket_checkins_insert_gate_staff ON public.ticket_checkins
    FOR INSERT TO authenticated
    WITH CHECK (
        scanned_by = public.current_user_id()
        AND (
            public.has_permission('events.manage_all')
            OR (public.has_permission('tickets.scan') AND public.is_assigned_to_gate(gate_id))
        )
    );

-- ============================================================================
-- PART 8: POLICIES — 006 PAYMENT, PAYOUT, REFUND & DISPUTE MANAGEMENT
-- ============================================================================

-- payment_dues
CREATE POLICY payment_dues_select ON public.payment_dues
    FOR SELECT TO authenticated
    USING (
        public.has_permission('payments.review')
        OR public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.packages p
            JOIN public.events e ON e.event_id = p.event_id
            WHERE p.package_id = payment_dues.package_id
              AND e.client_id = public.current_client_id()
        )
        OR EXISTS (
            SELECT 1 FROM public.ticket_orders o
            WHERE o.ticket_order_id = payment_dues.ticket_order_id
              AND o.user_id = public.current_user_id()
        )
    );

-- payments (no direct client UPDATE/DELETE)
CREATE POLICY payments_select ON public.payments
    FOR SELECT TO authenticated
    USING (
        payer_user_id = public.current_user_id()
        OR public.has_permission('payments.review')
        OR public.has_permission('events.manage_all')
    );

-- payment_attempts
CREATE POLICY payment_attempts_select ON public.payment_attempts
    FOR SELECT TO authenticated
    USING (
        public.has_permission('payments.review')
        OR EXISTS (
            SELECT 1 FROM public.payments p
            WHERE p.payment_id = payment_attempts.payment_id
              AND p.payer_user_id = public.current_user_id()
        )
    );

-- payment_webhook_events (internal financial/webhook data: service_role writes, reviewers read)
CREATE POLICY webhook_events_select_authorized ON public.payment_webhook_events
    FOR SELECT TO authenticated
    USING (public.has_permission('payments.review'));

-- receipts
CREATE POLICY receipts_select ON public.receipts
    FOR SELECT TO authenticated
    USING (
        public.has_permission('payments.review')
        OR EXISTS (
            SELECT 1 FROM public.payments p
            WHERE p.payment_id = receipts.payment_id
              AND p.payer_user_id = public.current_user_id()
        )
    );

-- payment_allocations
CREATE POLICY payment_allocations_select ON public.payment_allocations
    FOR SELECT TO authenticated
    USING (
        public.has_permission('payments.review')
        OR EXISTS (
            SELECT 1 FROM public.event_vendor_assignments eva
            WHERE eva.event_vendor_assignment_id = payment_allocations.event_vendor_assignment_id
              AND eva.vendor_id = public.current_vendor_id()
        )
    );

-- payment_milestones
CREATE POLICY payment_milestones_select ON public.payment_milestones
    FOR SELECT TO authenticated
    USING (
        public.has_permission('payments.review')
        OR public.has_permission('payments.authorize_release')
        OR EXISTS (
            SELECT 1 FROM public.event_vendor_assignments eva
            WHERE eva.event_vendor_assignment_id = payment_milestones.event_vendor_assignment_id
              AND eva.vendor_id = public.current_vendor_id()
        )
    );

-- payment_release_decisions (authorized officers only)
CREATE POLICY release_decisions_select ON public.payment_release_decisions
    FOR SELECT TO authenticated
    USING (
        public.has_permission('payments.authorize_release')
        OR public.has_permission('payments.review')
    );

CREATE POLICY release_decisions_insert ON public.payment_release_decisions
    FOR INSERT TO authenticated
    WITH CHECK (
        public.has_permission('payments.authorize_release')
        AND officer_id = public.current_user_id()
    );

-- payout_accounts (sensitive: owning vendor + finance/admin reviewers)
CREATE POLICY payout_accounts_select ON public.payout_accounts
    FOR SELECT TO authenticated
    USING (
        vendor_id = public.current_vendor_id()
        OR public.has_permission('payouts.process')
        OR public.has_permission('payments.authorize_release')
    );

CREATE POLICY payout_accounts_manage_own ON public.payout_accounts
    FOR ALL TO authenticated
    USING (vendor_id = public.current_vendor_id())
    WITH CHECK (vendor_id = public.current_vendor_id());

-- payouts (bank transfer execution: office_staff with payouts.process only)
CREATE POLICY payouts_select ON public.payouts
    FOR SELECT TO authenticated
    USING (
        public.has_permission('payouts.process')
        OR public.has_permission('payments.review')
        OR public.has_permission('payments.authorize_release')
        OR EXISTS (
            SELECT 1 FROM public.payment_milestones pm
            JOIN public.event_vendor_assignments eva
              ON eva.event_vendor_assignment_id = pm.event_vendor_assignment_id
            WHERE pm.milestone_id = payouts.milestone_id
              AND eva.vendor_id = public.current_vendor_id()
        )
    );

CREATE POLICY payouts_insert_processor ON public.payouts
    FOR INSERT TO authenticated
    WITH CHECK (public.has_permission('payouts.process'));

CREATE POLICY payouts_update_processor ON public.payouts
    FOR UPDATE TO authenticated
    USING (public.has_permission('payouts.process'))
    WITH CHECK (public.has_permission('payouts.process'));

-- refunds
CREATE POLICY refunds_select ON public.refunds
    FOR SELECT TO authenticated
    USING (
        requested_by = public.current_user_id()
        OR public.has_permission('refunds.approve')
        OR public.has_permission('payments.review')
    );

CREATE POLICY refunds_insert_request ON public.refunds
    FOR INSERT TO authenticated
    WITH CHECK (
        requested_by = public.current_user_id()
        AND EXISTS (
            SELECT 1 FROM public.payments p
            WHERE p.payment_id = refunds.payment_id
              AND p.payer_user_id = public.current_user_id()
        )
    );

CREATE POLICY refunds_update_approver ON public.refunds
    FOR UPDATE TO authenticated
    USING (public.has_permission('refunds.approve'))
    WITH CHECK (public.has_permission('refunds.approve'));

-- disputes
CREATE POLICY disputes_select ON public.disputes
    FOR SELECT TO authenticated
    USING (
        raised_by = public.current_user_id()
        OR assigned_to = public.current_user_id()
        OR public.has_permission('disputes.manage')
    );

CREATE POLICY disputes_insert ON public.disputes
    FOR INSERT TO authenticated
    WITH CHECK (raised_by = public.current_user_id());

CREATE POLICY disputes_update ON public.disputes
    FOR UPDATE TO authenticated
    USING (public.has_permission('disputes.manage'))
    WITH CHECK (public.has_permission('disputes.manage'));

-- dispute_evidence
CREATE POLICY dispute_evidence_select ON public.dispute_evidence
    FOR SELECT TO authenticated
    USING (
        submitted_by = public.current_user_id()
        OR public.has_permission('disputes.manage')
        OR EXISTS (
            SELECT 1 FROM public.disputes d
            WHERE d.dispute_id = dispute_evidence.dispute_id
              AND (d.raised_by = public.current_user_id() OR d.assigned_to = public.current_user_id())
        )
    );

CREATE POLICY dispute_evidence_insert ON public.dispute_evidence
    FOR INSERT TO authenticated
    WITH CHECK (
        submitted_by = public.current_user_id()
        AND (
            public.has_permission('disputes.manage')
            OR EXISTS (
                SELECT 1 FROM public.disputes d
                WHERE d.dispute_id = dispute_evidence.dispute_id
                  AND d.raised_by = public.current_user_id()
            )
        )
    );

-- dispute_activity
CREATE POLICY dispute_activity_select ON public.dispute_activity
    FOR SELECT TO authenticated
    USING (
        public.has_permission('disputes.manage')
        OR EXISTS (
            SELECT 1 FROM public.disputes d
            WHERE d.dispute_id = dispute_activity.dispute_id
              AND (d.raised_by = public.current_user_id() OR d.assigned_to = public.current_user_id())
        )
    );

CREATE POLICY dispute_activity_insert ON public.dispute_activity
    FOR INSERT TO authenticated
    WITH CHECK (user_id = public.current_user_id() AND public.has_permission('disputes.manage'));

-- ============================================================================
-- PART 9: POLICIES — 007 PRIVATE GUEST MANAGEMENT
-- ============================================================================
-- Note: Guest RSVP via invitation_token (unauthenticated) must be executed via
--       server-side Next.js API routes (service_role) or a dedicated RPC that
--       validates invitation_token. No anon access is granted here.

CREATE POLICY event_guests_manage ON public.event_guests
    FOR ALL TO authenticated
    USING (
        public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.events e
            WHERE e.event_id = event_guests.event_id
              AND e.client_id = public.current_client_id()
        )
    )
    WITH CHECK (
        public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.events e
            WHERE e.event_id = event_guests.event_id
              AND e.client_id = public.current_client_id()
        )
    );

CREATE POLICY invitations_manage ON public.invitations
    FOR ALL TO authenticated
    USING (
        public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.events e
            WHERE e.event_id = invitations.event_id
              AND e.client_id = public.current_client_id()
        )
    )
    WITH CHECK (
        public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.events e
            WHERE e.event_id = invitations.event_id
              AND e.client_id = public.current_client_id()
        )
    );

CREATE POLICY rsvp_responses_select ON public.rsvp_responses
    FOR SELECT TO authenticated
    USING (
        public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.invitations i
            JOIN public.events e ON e.event_id = i.event_id
            WHERE i.invitation_id = rsvp_responses.invitation_id
              AND e.client_id = public.current_client_id()
        )
    );

CREATE POLICY event_tables_manage ON public.event_tables
    FOR ALL TO authenticated
    USING (
        public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.events e
            WHERE e.event_id = event_tables.event_id
              AND e.client_id = public.current_client_id()
        )
    )
    WITH CHECK (
        public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.events e
            WHERE e.event_id = event_tables.event_id
              AND e.client_id = public.current_client_id()
        )
    );

CREATE POLICY guest_table_assignments_manage ON public.guest_table_assignments
    FOR ALL TO authenticated
    USING (
        public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.event_tables t
            JOIN public.events e ON e.event_id = t.event_id
            WHERE t.table_id = guest_table_assignments.table_id
              AND e.client_id = public.current_client_id()
        )
    )
    WITH CHECK (
        public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.event_tables t
            JOIN public.events e ON e.event_id = t.event_id
            WHERE t.table_id = guest_table_assignments.table_id
              AND e.client_id = public.current_client_id()
        )
    );

-- ============================================================================
-- PART 10: POLICIES — 008 COMMUNICATION & OPERATIONS
-- ============================================================================

-- conversations
CREATE POLICY conversations_select ON public.conversations
    FOR SELECT TO authenticated
    USING (public.is_conversation_participant(conversation_id) OR public.has_permission('events.manage_all'));

CREATE POLICY conversations_insert ON public.conversations
    FOR INSERT TO authenticated
    WITH CHECK (public.current_user_id() IS NOT NULL);

-- conversation_participants
CREATE POLICY conv_participants_select ON public.conversation_participants
    FOR SELECT TO authenticated
    USING (public.is_conversation_participant(conversation_id) OR public.has_permission('events.manage_all'));

CREATE POLICY conv_participants_insert ON public.conversation_participants
    FOR INSERT TO authenticated
    WITH CHECK (
        user_id = public.current_user_id()
        OR public.is_conversation_participant(conversation_id)
        OR public.has_permission('events.manage_all')
    );

-- messages
CREATE POLICY messages_select ON public.messages
    FOR SELECT TO authenticated
    USING (public.is_conversation_participant(conversation_id) OR public.has_permission('events.manage_all'));

CREATE POLICY messages_insert ON public.messages
    FOR INSERT TO authenticated
    WITH CHECK (
        sender_id = public.current_user_id()
        AND public.is_conversation_participant(conversation_id)
    );

-- incidents
CREATE POLICY incidents_select ON public.incidents
    FOR SELECT TO authenticated
    USING (
        reported_by = public.current_user_id()
        OR assigned_to = public.current_user_id()
        OR public.has_permission('events.manage_all')
        OR public.is_assigned_to_event(event_id)
    );

CREATE POLICY incidents_insert ON public.incidents
    FOR INSERT TO authenticated
    WITH CHECK (
        reported_by = public.current_user_id()
        AND (
            public.has_permission('incidents.manage')
            OR public.is_assigned_to_event(event_id)
        )
    );

CREATE POLICY incidents_update ON public.incidents
    FOR UPDATE TO authenticated
    USING (public.has_permission('events.manage_all') OR assigned_to = public.current_user_id())
    WITH CHECK (public.has_permission('events.manage_all') OR assigned_to = public.current_user_id());

-- incident_timeline
CREATE POLICY incident_timeline_select ON public.incident_timeline
    FOR SELECT TO authenticated
    USING (
        public.has_permission('events.manage_all')
        OR EXISTS (
            SELECT 1 FROM public.incidents i
            WHERE i.incident_id = incident_timeline.incident_id
              AND (i.reported_by = public.current_user_id() OR i.assigned_to = public.current_user_id())
        )
    );

CREATE POLICY incident_timeline_insert ON public.incident_timeline
    FOR INSERT TO authenticated
    WITH CHECK (
        user_id = public.current_user_id()
        AND (
            public.has_permission('events.manage_all')
            OR EXISTS (
                SELECT 1 FROM public.incidents i
                WHERE i.incident_id = incident_timeline.incident_id
                  AND (i.reported_by = public.current_user_id() OR i.assigned_to = public.current_user_id())
            )
        )
    );

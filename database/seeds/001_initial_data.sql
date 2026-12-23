-- ============================================================================
-- Seed 001: Initial Reference Data (Roles, Permissions, Service Categories)
-- Source of Truth: docs/system.txt & docs/EventHub_ERD.puml
-- ============================================================================
-- Safe to re-run (uses ON CONFLICT DO NOTHING).
-- Note: Does NOT insert auth.users records or hardcode any credentials/secrets.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Roles
--    Per docs/system.txt:
--    - Event Manager is the main administrative role (no separate Company Admin role).
--    - Office Staff handle operational & financial tasks based on assigned permissions.
--    - Gate Staff handle assigned event entry operations.
--    - Private Event Guests & Public Attendees do not require registered accounts.
-- ----------------------------------------------------------------------------
INSERT INTO public.roles (role_name, description) VALUES
    ('client', 'Creates and manages events, reviews packages, makes payments, and manages private guest lists.'),
    ('vendor', 'Manages business profile, services, pricing, availability, bookings, check-ins, and payouts.'),
    ('event_manager', 'Main administrative role managing platform operations, events, vendors, staff, disputes, and payment authorizations.'),
    ('office_staff', 'Handles office operations, payment reviews, authorized payout processing, and administrative documentation.'),
    ('gate_staff', 'Performs assigned event gate ticket scanning, validation, and entry check-ins.'),
    ('public_attendee', 'Optional registered role for public ticket buyers who create an account.')
ON CONFLICT (role_name) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. Permissions
-- ----------------------------------------------------------------------------
INSERT INTO public.permissions (permission_name, description) VALUES
    ('users.manage', 'View, invite, suspend, and manage application users and staff profiles.'),
    ('roles.manage', 'Assign roles and manage role permissions.'),
    ('vendors.review', 'Approve, reject, or blacklist vendors.'),
    ('vendors.manage_self', 'Manage own vendor profile, services, pricing, portfolio, and availability.'),
    ('events.create', 'Create and manage own event requests.'),
    ('events.manage_all', 'Supervise and manage all events across the platform.'),
    ('staff.assign', 'Assign staff to events and gates.'),
    ('packages.review', 'Review, propose, approve, or reject event packages.'),
    ('bookings.view', 'View booking details and status.'),
    ('payments.make', 'Initiate client package or ticket payments.'),
    ('payments.review', 'Review incoming payments, receipts, and payment dues.'),
    ('payments.authorize_release', 'Authorize or hold vendor milestone payment releases.'),
    ('payouts.process', 'Execute approved bank transfer payouts and record bank references.'),
    ('refunds.approve', 'Approve or reject refund requests.'),
    ('disputes.manage', 'Investigate and resolve disputes and review evidence.'),
    ('incidents.manage', 'Report, assign, and update event operational incidents.'),
    ('tickets.scan', 'Scan and validate public event tickets at assigned gates.'),
    ('guests.manage', 'Manage private event guest lists, invitations, and seating tables.'),
    ('audit_logs.view', 'Read system audit logs and operational reports.')
ON CONFLICT (permission_name) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. Role-Permission Mappings
-- ----------------------------------------------------------------------------
-- Event Manager (Admin): full platform & authorization permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.role_name = 'event_manager'
  AND p.permission_name IN (
      'users.manage', 'roles.manage', 'vendors.review', 'events.manage_all',
      'staff.assign', 'packages.review', 'bookings.view', 'payments.review',
      'payments.authorize_release', 'refunds.approve', 'disputes.manage',
      'incidents.manage', 'audit_logs.view'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Office Staff: financial/operational processing permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.role_name = 'office_staff'
  AND p.permission_name IN (
      'bookings.view', 'payments.review', 'payouts.process', 'audit_logs.view'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Gate Staff: ticket scanning & incident reporting
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.role_name = 'gate_staff'
  AND p.permission_name IN (
      'tickets.scan', 'incidents.manage'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Client permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.role_name = 'client'
  AND p.permission_name IN (
      'events.create', 'bookings.view', 'payments.make', 'guests.manage'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Vendor permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.role_name = 'vendor'
  AND p.permission_name IN (
      'vendors.manage_self', 'bookings.view', 'incidents.manage'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Public Attendee permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.role_name = 'public_attendee'
  AND p.permission_name IN (
      'payments.make'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. Service Categories (per docs/system.txt section 5)
-- ----------------------------------------------------------------------------
INSERT INTO public.service_categories (category_name, description) VALUES
    ('Catering', 'Food, beverage, banquet, and hospitality catering services.'),
    ('Photography & Videography', 'Event photography, cinematography, and editing services.'),
    ('Decoration & Floral', 'Stage design, lighting, floral arrangements, and venue styling.'),
    ('Entertainment', 'Live bands, DJs, MCs, performers, and sound systems.'),
    ('Venues', 'Indoor halls, outdoor grounds, hotels, and convention spaces.'),
    ('Logistics & Rentals', 'Tents, seating, power generators, transport, and event equipment.')
ON CONFLICT (category_name) DO NOTHING;

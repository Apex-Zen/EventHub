# EventHub Database (Supabase PostgreSQL)

This folder contains the PostgreSQL database schema, ordered migrations, and initial seed data for **EventHub**, derived strictly from:

- [`docs/EventHub_ERD.puml`](../docs/EventHub_ERD.puml) (62 tables across 6 domain packages)
- [`docs/system.txt`](../docs/system.txt) (system requirements, user types, and business rules)

> **Important:** Generating these SQL files does **not** automatically create tables in Supabase. Nothing has been executed against Supabase yet.

---

## Architecture Overview

- **Authentication:** Managed by Supabase Auth (`auth.users`). The application table `public.users` links to `auth.users(id)` via `auth_user_id` (unique foreign key). Supabase-managed auth tables are never recreated.
- **Role-Based Access Control (RBAC):** One shared `public.users` table with `roles`, `user_roles`, `permissions`, and `role_permissions` prevents duplicate auth accounts across roles.
- **User Types Alignment (`docs/system.txt`):**
  - `client` — Client profile extension in `clients`.
  - `vendor` — Vendor profile extension in `vendors`.
  - `event_manager` — Main administrative role (per `system.txt`, there is **no** separate `Company Admin` role).
  - `office_staff` — Handles operational and financial tasks per assigned permissions. Job titles (such as `Finance Officer`) are stored separately in `staff_profiles.job_title`.
  - `gate_staff` — Assigned to events/gates via `event_staff_assignments` and `gate_assignments`.
  - **Private Event Guests** — Stored separately in `event_guests` (no registered user account required).
  - **Public Attendees** — Handled via `ticket_orders` where `user_id` is nullable (buyers can purchase tickets without an account; `buyer_name` and `buyer_email` are captured on the order).
- **Payment & Milestone Business Rules:**
  - Client payments support `deposit_20` (20%) and `balance_80` (80%) in `payment_dues.due_type`.
  - Vendor payout milestones enforce `20%`, `50%`, and `30%` splits via `CHECK (percentage IN (20.00, 50.00, 30.00))`.
  - Payment approval/hold (`payment_release_decisions`) is modelled separately from actual bank transfer execution (`payouts` with `bank_reference` and `transferred_at`).

---

## Folder Structure

```text
database/
├── README.md
├── schema/
│   └── 01_complete_schema.sql
├── migrations/
│   ├── 001_create_user_management.sql
│   ├── 002_create_vendor_management.sql
│   ├── 003_create_event_management.sql
│   ├── 004_create_booking_and_package_management.sql
│   ├── 005_create_ticketing_management.sql
│   ├── 006_create_payment_management.sql
│   ├── 007_create_guest_management.sql
│   ├── 008_create_communication_and_operations.sql
│   ├── 023_manager_vendor_approval.sql
│   └── 024_package_approval_booking_flow.sql
└── seeds/
    └── 001_initial_data.sql
```

---

## Migration Execution Order

Run migrations in **strict numerical order**:

| Order | File | Tables | Notes |
| ----- | ---- | ------ | ----- |
| 1 | `001_create_user_management.sql` | 11 | `users`, `roles`, `user_roles`, `permissions`, `role_permissions`, `clients`, `staff_profiles`, `staff_invitations`, `notifications`, `notification_preferences`, `audit_logs` |
| 2 | `002_create_vendor_management.sql` | 9 | `service_categories`, `vendors`, `vendor_services`, `pricing_rules`, `vendor_portfolio`, `vendor_availability`, `vendor_verification_documents`, `vendor_blacklist_entries`, `vendor_review_actions` |
| 3 | `003_create_event_management.sql` | 4 | `events`, `event_staff_assignments`, `event_vendor_assignments`, `vendor_check_ins` |
| 4 | `004_create_booking_and_package_management.sql` | 6 | `packages`, `package_items`, `package_requests`, `package_review_actions`, `bookings`, `reviews` |
| 5 | `005_create_ticketing_management.sql` | 8 | Placed before payments because `payment_dues` references `ticket_orders` |
| 6 | `006_create_payment_management.sql` | 14 | `payment_dues`, `payments`, `payment_attempts`, `payment_webhook_events`, `receipts`, `payment_allocations`, `payment_milestones`, `payment_release_decisions`, `payout_accounts`, `payouts`, `refunds`, `disputes`, `dispute_evidence`, `dispute_activity` |
| 7 | `007_create_guest_management.sql` | 5 | `event_guests`, `invitations`, `rsvp_responses`, `event_tables`, `guest_table_assignments` |
| 8 | `008_create_communication_and_operations.sql` | 5 | `conversations`, `conversation_participants`, `messages`, `incidents`, `incident_timeline` |
| 9 | `009_enable_rls_and_create_policies.sql` | 0 | Enables RLS and creates helper functions/policies; requires seeded roles and permissions |
| 10 | `010_event_manager_enhancements.sql` | 0 | Adds conversation event/channel and notification action fields; adds no tables |
| **Base table total** | | **62** | Migrations 001–008 match the 62 entities in `docs/EventHub_ERD.puml` |

---

## How to Run in Supabase SQL Editor

### Option A: Single Complete Schema (fresh database)
1. Open your Supabase project → **SQL Editor** → **New Query**.
2. Paste the contents of `database/schema/01_complete_schema.sql` and click **Run**.
3. Run `database/seeds/001_initial_data.sql` to populate roles, permissions, and service categories.
4. Run `database/migrations/009_enable_rls_and_create_policies.sql` to enable RLS and install policies.
5. Run `database/migrations/010_event_manager_enhancements.sql`.

### Option B: Step-by-Step Migrations
1. Execute migrations `001` through `008` in numerical order.
2. Execute `database/seeds/001_initial_data.sql`.
3. Execute migrations `009` and `010` in numerical order.

---

## Verification Queries

After running the SQL in Supabase, verify all 62 tables exist:

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;
```

Count tables:

```sql
SELECT COUNT(*) AS table_count
FROM information_schema.tables
WHERE table_schema = 'public';
-- Expected: 62
```

Verify seeded roles and categories:

```sql
SELECT role_name FROM public.roles ORDER BY role_name;
SELECT category_name FROM public.service_categories ORDER BY category_name;
```

Run [`verification/verify_event_manager_database.sql`](verification/verify_event_manager_database.sql)
after migration 010 to verify its columns, constraints, policies, and equivalent indexes.

### Manager approvals

Migrations `023_manager_vendor_approval.sql` and
`024_package_approval_booking_flow.sql` add Manager-only vendor and package
review operations. They use the existing review-action, notification, audit,
booking, and RLS schema. Migration 024 also replaces vendor package-request
RPCs so vendors can respond only after Manager approval and the booking is
created only after every selected vendor accepts. Clients see scoped package,
review-history, vendor-response, and booking status through the
`client_package_status` RPC; the vendor response window starts when the
Manager approves the package. Deposit payment is offered only after booking
confirmation. Expired packages are closed when client status, Manager queue,
or vendor request operations next access them; no database scheduler is
configured by this migration.

These files are source changes only; they have not been executed as part of
this implementation. Review and test them against a backed-up staging database
before any production deployment.

#### Approved staging procedure

Do not run these migrations against production. Before applying them:

1. Confirm the Supabase project reference and dashboard environment are the
   intended **staging** project. Do not rely on the local CLI link alone.
2. Take a database backup and verify that it can be restored. Record the
   backup identifier and obtain approval for the specific staging target.
3. Confirm the staging migration history and schema match the prerequisites:
   migrations `001`–`008`, initial seed data, migration `009`, account
   onboarding (`010_account_onboarding.sql`), document grants
   (`010_document_shared_select_grants.sql`), and migrations
   `010_event_manager_enhancements.sql`, `010_payment_operations.sql`,
   `010_staff_operations.sql`, `011_account_dashboards.sql`,
   `011_align_vendor_profile_and_services.sql`, `011_guest_access.sql`,
   `012_gate_scanner.sql`,
   `013_align_vendor_portfolio_and_profile_images.sql`,
   `014_vendor_image_operations.sql`,
   `015_align_vendor_diary_availability.sql`,
   `016_vendor_package_request_operations.sql`,
   `017_align_vendor_seasonal_pricing.sql`,
   `018_vendor_reviews_retrieval.sql`,
   `019_vendor_notification_operations.sql`,
   `020_module_service_access.sql`, `020_vendor_chat_operations.sql`,
   `021_vendor_checkin_operations.sql`, and
   `022_vendor_pricing_rule_edit_delete.sql`. Resolve naming/order differences
   against the actual migration ledger instead of replaying already-applied
   files. Confirm the seeded `event_manager` role has `vendors.review` and
   `packages.review`.
4. Use the approved staging database connection in the project's migration
   process or SQL Editor. Apply `023_manager_vendor_approval.sql` first, verify
   it commits, then apply `024_package_approval_booking_flow.sql`. Each file
   has its own transaction; stop on any error and inspect transaction state
   before retrying.
5. Run the read-only schema/privilege checks below and the package/vendor
   approval tests using staging-only test records. Verify unauthorized roles
   cannot execute review RPCs, expiry cleanup, or view another user's package
   data. Confirm notifications, audit rows, booking creation, and date holds
   behave as expected before considering production rollout.

Risks to check in staging: migration 024 replaces existing package request
functions; vendor responses now require an approved package, and a declined or
expired vendor request closes the package and releases eligible date holds.
Expiry is performed lazily by package/status/queue/vendor-request calls, not
by a scheduled job. The cleanup RPC is intentionally not directly executable
by `anon`, `authenticated`, or `service_role`; only the guarded
security-definer operations invoke it. Existing custom function definitions,
constraints, grants, or schema drift must be resolved before applying.

#### Read-only post-migration checks

Run in the confirmed staging SQL Editor after both transactions commit:

```sql
SELECT p.proname,
       p.prosecdef AS security_definer,
       p.proconfig AS function_settings,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
      'manager_review_vendor',
      'manager_review_package',
      'manager_package_queue',
      'client_submit_package_request',
      'client_add_package_request',
      'client_package_status',
      'vendor_package_requests',
      'vendor_respond_package_request',
      'expire_approved_package_requests'
  )
ORDER BY p.proname;
```

Expected: review and guarded workflow RPCs are security-definer functions;
`anon_can_execute` is false for every listed function; intended application
RPCs are executable by `authenticated`; and `expire_approved_package_requests`
is executable by neither `anon` nor `authenticated`.

```sql
SELECT r.role_name, p.permission_name
FROM public.roles r
JOIN public.role_permissions rp ON rp.role_id = r.role_id
JOIN public.permissions p ON p.permission_id = rp.permission_id
WHERE r.role_name = 'event_manager'
  AND p.permission_name IN ('vendors.review', 'packages.review')
ORDER BY p.permission_name;

SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
      'users', 'user_roles', 'vendors', 'vendor_review_actions',
      'packages', 'package_items', 'package_requests',
      'package_review_actions', 'bookings', 'vendor_availability'
  )
ORDER BY c.relname;
```

Expected: both Manager permissions are assigned and RLS is enabled on every
listed table. Any mismatch is a stop condition; do not test with production
records or proceed to production deployment.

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
│   └── 008_create_communication_and_operations.sql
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

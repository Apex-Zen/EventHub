# EventHub API Conventions & Integration Guide

This document defines the naming, security, response format, and business-rule conventions for EventHub Next.js App Router backend APIs (`app/api/**`).

---

## 1. Route Naming Conventions

All routes are grouped by domain under `/api/`:

- `/api/auth/*` — Signup, login, logout, current user, email verification.
- `/api/client/*` — Client profile, events, packages, bookings, guest lists, dashboard.
- `/api/vendor/*` — Vendor profile, services, pricing rules, availability, package requests, check-ins, payouts.
- `/api/events/*` — Shared/public event discovery and event details.
- `/api/tickets/*` — Ticket tiers, reservations, orders, and ticket issuance.
- `/api/gates/*` — Gate staff ticket scanning and entry check-ins.
- `/api/payments/*` — Payment dues, payment intents, webhooks, receipts.
- `/api/admin/*` — Event Manager (admin) operations: vendor review, staff assignments, disputes, payout release authorization, audit logs.
- `/api/conversations/*` — Authorized conversation and message operations.

Use lowercase kebab-case for multi-word segments and REST verbs (`GET`, `POST`, `PATCH`, `DELETE`).

---

## 2. Authentication & Roles

- **Session transport:** Supabase Auth cookies managed by `@supabase/ssr` via `createServerSupabaseClient()` (`lib/supabase/server.ts`).
- **Identity mapping:** `auth.uid()` maps to `public.users.auth_user_id`. Never trust a browser-supplied `user_id` to determine identity.
- **Role model (`public.roles` / `public.user_roles`):**
  - `event_manager` — Main administrative role (there is **no** separate Company Admin role).
  - `office_staff` — Operational and financial tasks per assigned permissions. Specific titles such as **Finance Officer** are stored in `staff_profiles.job_title`, separate from RBAC roles.
  - `gate_staff` — Event gate ticket validation for assigned events/gates.
  - `client` — Event creation, package review, payments, private guest lists.
  - `vendor` — Services, availability, booking requests, vendor check-ins, payouts.
  - `public_attendee` — Optional registered role for public ticket buyers.
- **No auth required:** Private event guests (token-based RSVP) and unauthenticated public ticket buyers do **not** require a registered account; handle these flows through scoped server-side API routes or RPCs.

---

## 3. Standard Response Format

All API routes use `lib/server/response.ts`:

### Success
```json
{ "success": true, "data": { ... } }
```

### Error
```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Human-readable message." } }
```

### Standard Error Codes
| Code | HTTP Status | Meaning |
| ---- | ----------- | ------- |
| `BAD_REQUEST` | 400 | Generic invalid request |
| `VALIDATION_ERROR` | 400 | Missing/invalid field |
| `INVALID_JSON` | 400 | Malformed JSON body |
| `UNAUTHENTICATED` | 401 | Missing or expired session |
| `ACCOUNT_INACTIVE` | 403 | Suspended or deactivated account |
| `FORBIDDEN` | 403 | Insufficient role, permission, or ownership |
| `NOT_FOUND` | 404 | Resource does not exist |
| `CONFLICT` | 409 | Duplicate resource or state conflict |
| `INTERNAL_ERROR` | 500 | Unexpected server error (never leak raw DB errors) |

---

## 4. Pagination, Filtering & Idempotency

- **Pagination:** Use `?page=1&limit=20` parsed via `parsePagination()` in `lib/server/validation.ts` (`limit` capped at `100`).
- **Filtering:** Pass explicit query params (e.g., `?status=confirmed&district=Colombo`) and apply filters in SQL/Supabase queries — never fetch all rows and filter in JS.
- **Idempotency:** Payment webhooks must deduplicate using `payment_webhook_events.provider_event_id` (`UNIQUE`). Order/booking creation endpoints should guard against duplicate submissions.

---

## 5. Core Business Rules

1. **Client Payments (20% / 80%):** `payment_dues.due_type` enforces `deposit_20` (20% deposit) and `balance_80` (80% balance).
2. **Vendor Payout Milestones (20% / 50% / 30%):** `payment_milestones.percentage` enforces `20.00`, `50.00`, or `30.00`.
3. **Separate Approval vs. Bank Transfer:** Payment release authorization (`payment_release_decisions`) is strictly separate from actual bank transfer execution (`payouts` with `bank_reference` and `transferred_at`).
4. **Ticket Reservation Hold:** Temporary holds in `ticket_reservations` use a **10-minute** expiration window (`expires_at`) to prevent overselling.
5. **Vendor Package Response Window:** `package_requests.response_deadline` defaults to a **48-hour** window for vendors to accept or reject.
6. **Separate Check-Ins:** Vendor check-ins (`vendor_check_ins`) and public attendee ticket check-ins (`ticket_checkins`) are tracked separately.
7. **Conversations & Participants:** Because the `conv_participants_insert` RLS policy was intentionally removed, creating conversations and adding participants **must** run through an authorized server-side API route or `SECURITY DEFINER` RPC using `createAdminSupabaseClient()` (`lib/supabase/admin.ts`) after verifying caller authorization. Never re-enable `conv_participants_insert` for direct client inserts.

---

## 6. Security Rules

- Never import `lib/supabase/admin.ts` into Client Components.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY` with a `NEXT_PUBLIC_` prefix.
- Keep `app/api/auth/email-verification/route.ts` intact unless explicitly replaced.
- Enforce RLS via `createServerSupabaseClient()` for all ordinary authenticated user CRUD.

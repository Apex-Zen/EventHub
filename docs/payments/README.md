# EventHub payments sandbox

Next.js API handlers use existing Supabase cookie authentication, permission checks and PostgreSQL. No standalone server or new database is required.

## Start in development

1. Use Node 24. From the repository root run `npm ci` in a clean development checkout to install locked dependencies. No payment runtime packages were added.
2. Supply the keys in [payment.env.example](payment.env.example) through your local environment or ignored root .env.local. Use your team's development Supabase project. Keep the service role, encryption key and PayHere credentials server-only. The existing helper also accepts NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SECRET_KEY. Generate an independent 32-byte random key encoded as base64 for PAYOUT_KEY_BASE64. Store it securely for account recovery.
3. Have the database maintainer review [010](../../database/migrations/010_payment_operations.sql) after 001–009 and the existing permission seed. Run it once in the authorized development environment. Review the new restrictive policies first. Direct authenticated refund inserts can only request a refund. Account submissions start inactive, active accounts cannot be edited by vendors, and only the service can originate payouts. Existing bank processors can update transfer status but cannot change financial terms. No rows are deleted. Do not apply this migration to production.
4. Configure a [PayHere Sandbox checkout](https://support.payhere.lk/api-&-mobile-sdk/checkout-api) merchant and secret for the development domain. Set PAYMENT_ORIGIN to the public HTTPS origin without trailing slash. Expose the notify path to PayHere. Configure a sandbox business app with [retrieval](https://support.payhere.lk/api-&-mobile-sdk/retrieval-api) and [refund](https://support.payhere.lk/api-&-mobile-sdk/refund-api) permissions for PAYHERE_APP_ID and PAYHERE_APP_SECRET. Only sandbox URLs are used.
5. Run `npm run dev`. Import [Postman collection](EventHub.postman_collection.json), set baseUrl, use an authenticated development session cookie for that host, and populate the UUID variables. Use a fresh idempotencyKey per checkout and reuse it for transport retries. Use a separate customer, vendor and manager session for each scope. Never export cookies. The notification template intentionally has blank fields. The gateway supplies signed callbacks.
6. Verify an approved or booked package with a matching event and customer booking. Test deposit, callback, PDF, balance and milestone release. A payout requires one active account per vendor. Account activation requires independent verification by a trusted operator. This module queues transfers only. It never sends money to a bank.

## Isolated tests

Run in PowerShell from the repository root. Tests use a temporary in-memory PostgreSQL runtime, stub Supabase identities and a test-only callback generator. No provider or shared database is contacted.

```powershell
npm.cmd install --prefix "$env:TEMP\eh-payment-tests" --ignore-scripts @electric-sql/pglite@0.6.4
$env:NODE_PATH = "$env:TEMP\eh-payment-tests\node_modules"
node --test tests/payments/*.mjs
```

The suite loads migrations 001–010 with Supabase roles and auth.uid stubbed. It skips extension installation because UUID generation is built in. It does not simulate multiple live PostgreSQL connections, real cookie issuance, or external settlement.

## API reference

| Method | Path | Operation |
|---|---|---|
| GET | `/api/payments/events` | events |
| GET | `/api/payments/events/[eventId]/summary` | summary |
| POST | `/api/payments/deposit` | deposit |
| POST | `/api/payments/balance` | balance |
| GET | `/api/payments/history` | history |
| GET | `/api/payments/[paymentId]` | detail |
| GET | `/api/payments/[paymentId]/status` | status |
| GET | `/api/payments/[paymentId]/receipt` | receipt |
| POST | `/api/payments/[paymentId]/retry` | retry |
| POST | `/api/payments/payhere/notify` | notify |
| GET | `/api/vendor/payments` | vendorHistory |
| GET | `/api/vendor/payments/summary` | totals |
| GET | `/api/vendor/payments/milestones` | milestones |
| GET | `/api/vendor/payouts` | payouts |
| GET | `/api/vendor/payouts/history` | payoutHistory |
| GET | `/api/vendor/payouts/accounts` | accounts |
| POST | `/api/vendor/payouts/accounts` | account |
| GET | `/api/admin/payments` | all |
| GET | `/api/admin/payments/statistics` | statistics |
| GET | `/api/admin/payments/[paymentId]` | inspect |
| GET | `/api/admin/payouts` | allPayouts |
| POST | `/api/admin/vendor-assignments/[assignmentId]/schedule` | schedule |
| POST | `/api/admin/milestones/[milestoneId]/approve` | approve |
| POST | `/api/admin/milestones/[milestoneId]/release` | release |
| POST | `/api/admin/payments/[paymentId]/refund` | refund |
| POST | `/api/admin/payments/[paymentId]/reconcile` | reconcile |
| GET | `/api/admin/milestones` | allStages |

All IDs are UUIDs. All routes except notify require an active user. Clients and vendors are filtered by their authenticated user ID. Admin endpoints require event_manager or active office_staff plus payments.review, payments.authorize_release for scheduling and decisions, or refunds.approve for refunds. Grant permissions through team RBAC. No role grants are added here.

Paginated lists accept page (1–10000), limit (1–100), q (event name), status, direction (asc or desc) and sort. Use event_name across lists, event_date or total_amount for bookings, initiated_at or amount for payments, transferred_at or amount for milestones. Responses contain data.items, page, limit and total. Statistics group count and amount by payment status. Single-account summaries and statistics return arrays. Vendor payment history lists stages, payout history lists queued transfers and their states.

Send JSON for deposit and balance with a UUID Idempotency-Key header. Retry uses the same body without bookingId and a new key. No card fields or amounts are accepted.

```json
{"bookingId":"82cf043a-36ad-4b8c-a00a-cf2004f6a815","phone":"0770000000","address":"Example Road","city":"Colombo"}
```

Checkout returns data.url and data.fields for form POST. Status example

```json
{"success":true,"data":{"paymentId":"da72f520-0664-45c6-bc18-3ac698543563","status":"processing","paidAt":null}}
```

Refund takes `{"reason":"Sandbox cancellation"}` and requests the full captured amount only. Account submission takes `{"bank":"Example","holder":"Vendor","reference":"test-only"}`. It stores an AES-GCM encrypted reference and returns metadata only. Schedule, approval, release and reconciliation use path IDs with no body. Receipts return application/pdf for a successful payment with an issued snapshot. The built-in PDF font currently substitutes non-ASCII characters.

Notify accepts form-urlencoded data. Only signed merchant, order, LKR amount, currency and status are used for settlement. The provider payment ID is checked against retrieval before refund. Duplicates are acknowledged. Admin reconciliation looks for a single RECEIVED transaction and reuses the same settlement function. Inspect audit_logs for review_late_capture and review_chargeback. Never issue another refund after a timeout until the provider result is known. Ambiguous refunds remain approved and reserve funds for manual reconciliation. Refunded dues are closed. The outstanding figure is arithmetic total minus retained receipts, not authorization to recharge a closed due.

Errors use HTTP 400, 401, 403, 404, 409, 429 or 5xx with e.g. `{"success":false,"error":{"code":"FORBIDDEN","message":"Access denied."}}`. Per-process limits are 120 reads and 20 writes per user per minute and 600 callbacks per minute. Use shared rate limiting at the ingress for multi-instance deployments.

## Accounting decisions

Package totals include VAT and fees. Amounts are PostgreSQL NUMERIC in LKR. Deposit rounds once to two decimals, balance uses the exact remainder. Existing due dates take precedence. New deposits are due immediately and new balances use midnight on the event date in Colombo. Included VAT defaults to 18%, fee and commission to zero. Rates are basis points. PAYMENT_STAGES accepts three percentages from 20, 30 and 50 totaling 100 per migration 006. Default order is 20/50/30. Payout failures appear in payout_status and display_status. Release reserves gross funds at the event level and records net plus commission. No automatic bank execution or escrow is provided.

## Database relationships

```mermaid
erDiagram
  CLIENTS ||--o{ BOOKINGS : owns
  EVENTS ||--o{ PACKAGES : includes
  PACKAGES ||--o| BOOKINGS : confirms
  PACKAGES ||--o{ PAYMENT_DUES : bills
  PAYMENT_DUES ||--o{ PAYMENTS : attempts
  PAYMENTS ||--o{ PAYMENT_ATTEMPTS : logs
  PAYMENTS ||--o| RECEIPTS : issues
  PAYMENTS ||--o{ REFUNDS : reverses
  EVENTS ||--o{ EVENT_VENDOR_ASSIGNMENTS : assigns
  VENDORS ||--o{ EVENT_VENDOR_ASSIGNMENTS : serves
  EVENT_VENDOR_ASSIGNMENTS ||--o{ PAYMENT_MILESTONES : schedules
  PAYMENT_MILESTONES ||--o{ PAYMENT_RELEASE_DECISIONS : records
  PAYMENT_MILESTONES ||--o| PAYOUTS : queues
  VENDORS ||--o{ PAYOUT_ACCOUNTS : owns
  PAYOUT_ACCOUNTS ||--o{ PAYOUTS : receives
```

Migration 010 adds columns, indexes, five reporting views, four service RPCs and a payout protection trigger. Transactions use payments plus payment_attempts. Existing audit_logs and payment_webhook_events store decisions and notification metadata. No new tables are needed. See [future frontend integration](frontend-integration.md).

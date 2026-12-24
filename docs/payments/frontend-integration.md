# Future frontend integration

No frontend changes are included. Use the existing Supabase session and same-origin API requests.

1. Load /api/payments/events and select an event and booking UUID. For each booking use total_amount, deposit, balance, outstanding and dues from the server. Replace hardcoded wedding and party IDs only when frontend work is authorized.
2. Submit the [checkout body](README.md) to /api/payments/deposit or /api/payments/balance. Keep a UUID Idempotency-Key stable across retries of one request. Save fields.order_id as the payment ID before navigating away.
3. Submit the returned fields unchanged via a form POST to the returned sandbox URL. Card collection must occur on PayHere. Do not send card number, expiry or CVV to EventHub.
4. On return or cancellation, query /api/payments/[paymentId]/status. Treat pending and processing as waiting. Back off between polls. A redirect cannot confirm a payment. Show success only for succeeded. For failed or cancelled payments use /retry with a fresh key and billing details. Refer refunded or review cases to support.
5. Use /api/payments/history for the history list and download /api/payments/[paymentId]/receipt as a PDF blob for successful payments. Use /api/client/bookings/[bookingId]/payments for the existing booking view.
6. Vendor stages use milestone_name, percentage, amount and display_status. Use net, commission_amount and payout_status for payouts. A released stage with pending payout still awaits transfer. Managers schedule by assignment ID and approve and release by milestone ID.
7. Handle 401 by requesting sign-in, 403 by hiding restricted actions, 409 by refreshing payment state and 429 by backing off. Do not automatically retry a refund.

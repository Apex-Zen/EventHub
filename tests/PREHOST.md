# EventHub pre-hosting checks

Use Node 24 from the repository root. No payment, email or Supabase credentials are needed for the offline checks. Install the locked application dependencies first. On Windows use PowerShell.

```powershell
$env:NODE_PATH="$env:TEMP\ehpayverify\node_modules"
if (!(Test-Path "$env:NODE_PATH\@electric-sql\pglite")) {
  npm.cmd install --prefix "$env:TEMP\ehpayverify" --ignore-scripts @electric-sql/pglite@0.6.4
}
node scripts/check-eventhub-modules.mjs
```

For Postman use two terminals with the same NODE_PATH. Run `node tests/payments/local/server.mjs` on port 47831 and `node tests/scanner/local.mjs` on port 47832. Run the requests in collection order. Restart each test server to reset. Never expose these local fixtures. They simulate identities and use in-memory records.

- [Payment](../docs/payments/Offline.postman_collection.json)
- [Public gate](../docs/scanner/Offline.postman_collection.json)
- [Guest invitation through private gate](guests/Offline.postman_collection.json)

## Database maintainer

The offline harness explicitly selects migrations 001–009, 010_payment_operations.sql, 011_guest_access.sql, 012_gate_scanner.sql, and 020_module_service_access.sql. Other teams' migrations with matching prefixes are outside this test. Do not blindly run a numeric migration glob. Check the development project with [read-only checks](../database/verification/module_readiness.sql). Review privileges and any existing direct writers before applying changes. Migration 012 now depends on 011_guest_access. For already-installed versions of 010 or 012, prepare a reviewed forward migration for the changed views/functions rather than rerunning creation scripts. Never reset the shared database.

## Browser checks after development database access

- Use a real authenticated development session on the Next.js origin. The standalone Postman servers do not supply the web pages. Remove any obsolete NEXT_PUBLIC_EVENTHUB_API_URL override for same-origin scanning.
- Open /payment-progress as the client. Select a booking and verify its dues, history and milestones. /receipts downloads server PDFs and /refund-status shows recorded refunds. Without PayHere settings, checkout fails before creating a payment. The sandbox return URL carries a payment ID only. The server determines status.
- For vendor bank submissions configure a private 32-byte PAYOUT_KEY_BASE64 server key via the project secret manager. Never rotate it without a recovery plan. Use synthetic bank details. Accounts require independent verification. Review milestones on /admin/finance with payments.authorize_release permission. Release only queues a payout.
- Create an invitation with the authenticated guests endpoint. Share its returned /r/{code} path privately on the app origin. Real invitations now use Supabase. For legacy local SQLite links only, set EVENTHUB_GUEST_STORE=sqlite during development. The development /guest preview uses a separate demo store.
- Open /scan?event={event UUID or scanner code} with an assigned account or use a private scanner link. Test admission, repeat scans and /gates?event={event UUID or scanner code}. Links expire within 12 hours. Do not share actual tokens or log URL queries.
- The staff demo workspace and manager war-room demo belong to separate modules. Their local sample data does not authorize payments or admissions. Do not use those screens to verify settlement.

The external PayHere callback still requires a registered domain, public HTTPS endpoint and sandbox merchant credentials. No SMTP or external messaging service runs in these offline tests.

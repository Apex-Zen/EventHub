# EventHub gate staff backend

## Test locally without Supabase

From the project root in PowerShell with Node 24 and the repository dependencies installed, run these commands. The install is only needed if the temporary PGlite package is missing.

```powershell
$env:NODE_PATH="$env:TEMP\ehpayverify\node_modules"
if (!(Test-Path "$env:NODE_PATH\@electric-sql\pglite")) {
  npm.cmd install --prefix "$env:TEMP\ehpayverify" --ignore-scripts @electric-sql/pglite@0.6.4
}
node --test tests/scanner/scanner.test.mjs
node tests/scanner/local.mjs
```

Import [the offline Postman collection](Offline.postman_collection.json) into Postman Desktop. Send requests in order. The first creates a test link and saves the token. Expect VALID to admit once and the second submission to return already_used. PENDING, REFUND, WRONG and UNKNOWN must all be rejected. The report should show one admission and five refusals. Stop with Ctrl+C. Restart to reset all data.

This loopback fixture runs only on 127.0.0.1:47832. It uses in-memory PostgreSQL, the real scanner handlers, synthetic orders and a simulated manager identity. It auto-selects the test assignment for an empty link request. Never expose it publicly. Automated tests exercise overlapping requests on one database instance. Verify concurrency with independent connections and real Supabase sessions before deployment.

## Development database

Have the team review [migration 012](../../database/migrations/012_gate_scanner.sql) on a development environment after 001–009 and the role seed. It is independent of the guest and payment branches. It adds an optional unique uppercase events.scanner_code, scanner_links, scanner_refusals, reporting views and a service-only RPC. A restrictive policy blocks direct ticket_checkins inserts from authenticated clients, so review any other writers before rollout. The existing server Supabase client needs service-role access to the underlying tables. Keep the service key server-only. No payment provider connection is required.

Use an existing public event, active gate, gate assignment and active gate_staff user with tickets.scan. Use the event UUID or a configured alias such as GFJN. There is no automatic mapping from display names. For local HTTP, run the existing app with `npm run dev -- -p 5000` and visit it on the same port, or configure NEXT_PUBLIC_EVENTHUB_API_URL to match the app origin before startup. HTTPS defaults to same origin. Use /scan?event=GFJN for a signed-in staff member assigned to exactly one gate. For multiple gates use a separate scanner link per assignment.

## API

All paths below start with /api/scanner. Send JSON. Session authentication uses existing Supabase cookies. Assignment links use Authorization: Bearer <scanner-token> for snapshot, scan and incident requests. The stream accepts ?token= as required by the existing EventSource client. Keep these links private, redact query strings from access logs and avoid logging request bodies. Never put a Supabase token in a scanner link.

| Method | Path | Behavior |
|---|---|---|
| GET | /events/{event}/links | Staff coordinators with staff.assign list existing eligible assignments |
| POST | /events/{event}/links | Send {"assignmentId":"UUID"} to rotate the link. Use the returned path on the app origin |
| DELETE | /events/{event}/links | Same body, revoke access |
| GET | /events/{event} | Event name, date, gate and event-wide counts |
| GET | /events/{event}/stream | Server-sent stats events immediately and every five seconds, with renewed assignment checks |
| POST | /scan | Send {"eventId":"GFJN","code":"ticket code"} |
| POST | /events/{event}/incidents | Send {"description":"Queue at entrance"} to open an incident and timeline entry |
| GET | /events/{event}/report | Manager with events.manage_all gets gate counts, hourly admissions and refusal reasons. Append ?format=csv for download |

Links last up to 12 hours, capped at midnight after the Colombo event date. Issue near the shift. Reports count currently opened assignment links, not physical phones. Ticket sales count issued valid or used tickets on paid orders. The scanner reads plain codes, QR URLs or JSON. Each code admits one person, including group orders. It locks the ticket and checks the order before consuming it. Only confirmed or in-progress public events on their Colombo calendar date are eligible. Multi-day and overnight events need a separate admission-window policy.

HTTP 200 can mean a refusal. Admit only for outcome allowed and reason valid. Failed requests return an error string and must never result in entry. The scanner rejects cancelled, unpaid, refunded, duplicate, unrelated and unknown tickets. It withholds ticket and buyer details for other events. Known tickets log to ticket_checkins. Wrong-event and unknown attempts log separately without raw codes.

## Remaining frontend and operational work

The scanner already calls the snapshot, stream and scan paths. The existing manual form simulates DEMO-VALID locally and can display an admission without a backend request. Disable demo shortcuts before using the interface at a real gate. The /gates dashboard still renders sample data. No frontend changes were made. Private guest passes use the separate guest backend, not public tickets. The process-local request limit is 180 per minute per scanner token or session user. Configure ingress limits for shared deployments and ensure streaming responses are not buffered.

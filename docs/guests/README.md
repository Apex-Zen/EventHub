# Private guest API

The new Next.js endpoints use Supabase and the team's existing accounts, private events, gates and RSVP tables. The current /guest preview and /r/[code] page still use SQLite. Keep these stores separate until the page is wired to the API. No invitation messages are sent automatically.

## Local checks

From the repository root with Node 24 and installed project dependencies, run in PowerShell. The first command installs the isolated PostgreSQL test runtime. Skip it if already installed in that location.

```powershell
npm.cmd install --prefix "$env:TEMP\ehpayverify" --ignore-scripts @electric-sql/pglite@0.6.4
$env:NODE_PATH="$env:TEMP\ehpayverify\node_modules"
node --test tests/guest.test.mjs tests/guests/*.mjs
```

The tests use temporary SQLite, in-memory PostgreSQL and simulated Supabase transports. They do not contact the shared database.

## Postman in development

Use an authorized Supabase development environment with migrations 001–009, existing role data and reviewed migration 011_guest_access.sql. Migration 010 is independent. The service role needs schema access, underlying table privileges and execution rights for the three new functions. Keep its key on the server. Start Next.js with `npm run dev`. Use the app's session cookies for organizer and gate requests. Send JSON for POST. Responses follow the success/data convention.

1. As the event owner or an event manager, POST /api/client/events/{eventId}/guests for a private event with a start time. Replace gateId with an active event gate UUID. Choose a future deadline at or before the start and an expiry after the start. Event times use Asia/Colombo.

```json
{"guest":"Example Guest","gateId":"11111111-1111-4111-8111-111111111111","closesAt":"2030-05-01T12:00:00+05:30","expiresAt":"2030-05-04T23:00:00+05:30"}
```

Optional email and phone fields are supported. Save data.code privately from the creation response. Only its digest is stored. The invitation is usable immediately even while its delivery status is draft.

2. POST /api/guests/invitation with `{"code":"<code>"}`. No login required. The code grants access to the invitation. Keep it out of logs.
3. POST /api/guests/rsvp with `{"code":"<code>","answer":"yes"}`. Use data.pass for the QR. Replying no revokes the pass. A frozen RSVP returns its unchanged state. Unknown, expired or revoked codes return 404.
4. GET /api/client/events/{eventId}/guests?page=1&limit=20 to see responses. DELETE /api/client/events/{eventId}/guests/{invitationId} revokes an unused invitation.
5. As assigned active gate staff, POST /api/guests/events/{eventId}/check-in with `{"gateId":"<uuid>","pass":"<pass>"}`. Admit only when data.accepted is true. Admission opens on the Colombo event date for confirmed or in-progress events and ends at expiry or event closure. The same pass cannot be used twice.

Before public rollout, verify live permissions and apply request limits at the ingress. Use the same code and pass lengths as the existing guest UI. The server page will need an asynchronous lookup and reply adapter for Supabase invitations before sharing guest links.

# Staff operations API

Apply database/migrations/010_staff_operations.sql after migrations 001–009 in Supabase. Use the existing server cookie configuration and server-only SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY. Never expose the service key to browsers. Assign the office_staff role, an active staff_profiles row and an event_staff_assignments row through manager provisioning. Gate scanning, account provisioning and finance approvals are separate domains.

All paths below start with /api/staff. Responses follow docs/api-conventions.md. Use page and limit for lists (default 20, maximum 100). Event IDs and record IDs are UUIDs. Write JSON with Content-Type application/json. The server derives identity from the session.

| Method and path | Input or result |
|---|---|
| GET /events | Assignments with event details, excluding cancelled duties |
| GET /profile | Account and employment details |
| PATCH /profile | Any of full_name, phone, profile_image (uploaded object path or null) |
| POST /uploads | purpose (incident or profile) and extension (jpg, jpeg, png, incident-only mp4). Upload to returned signedUrl and persist path |
| GET /notifications | Personal inbox |
| PATCH /notifications/{id} or /notifications/all | Mark read |

Append these paths to /api/staff/events/{eventId}.

| Method and path | Input or result |
|---|---|
| GET /dashboard | Status and counts |
| GET /vendors | Assigned vendors, contact details and arrival status |
| GET /activity | Event operations in reverse chronological order |
| GET or POST /tasks | Create with task, who, time (24-hour HH:mm) |
| PATCH /tasks/{id} | done (boolean) |
| GET or POST /incidents | Report with title, detail and optional attachment path. Notifies assigning users |
| GET or POST /guests | Private event only. Send guests array of 1–100 objects with name, phone or whatsapp, optional email. Reads include invitation and RSVP status |
| GET or POST /invitations | Private event only. Send guest_ids (1–100), channel (sms or whatsapp), template. Creates drafts atomically. Duplicate active invitations return 409 |
| GET or POST /messages | Pass channel (staff, client or vendor) and vendor_id for vendor in GET query or POST body. POST also requires body (text). Client and vendor recipients get in-app notifications. History is staff-side only |
| POST /completion | No body. Requires an active duty, in_progress event and all tasks done. Completes event and non-cancelled assignments without triggering payments |

Completed duties retain read access. Cancelled duties confer no access. Event writes lock the event and record audit entries in the same transaction. Assignment and resource mismatches return 404.

## Deployment dependencies

Create a private Supabase Storage bucket named staff-media with a size limit appropriate for your deployment and allow only image/jpeg, image/png and video/mp4. Keep direct public reads disabled. The API stores object references and issues signed uploads. It does not scan files or serve downloads.

Invitation creation alone sends nothing. To enable real delivery, configure STAFF_DELIVERY_URL and STAFF_DELIVERY_SECRET on a trusted worker and schedule `node scripts/deliver-staff-invitations.mjs`. Only enable this after validating the provider and recipient consent. Each run processes up to 100 eligible drafts. The HTTPS gateway must accept bearer authentication, deduplicate by Idempotency-Key (invitation UUID), and handle channel, to, template, invitation_token and event_id. A 2xx response records sent, not delivered. Failed drafts remain eligible for retry. Monitor worker errors and investigate repeated failures. The gateway must supply the RSVP link and integration with Supabase. The existing local guest demo uses a separate store.

## Verification

Run `npm test` for the existing suite. Run the isolated database test separately from the repository root in PowerShell. It uses in-memory PostgreSQL with stub Supabase roles and requires no credentials.

```powershell
npm.cmd install --prefix "$env:TEMP\eventhub-staff-test" @electric-sql/pglite@0.6.4 --ignore-scripts
$env:NODE_PATH="$env:TEMP\eventhub-staff-test\node_modules"
node --test tests/integration/staff-db.test.mjs
```

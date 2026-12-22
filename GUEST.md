# Guest invitations

Run EventHub on Node 24 with a single persistent server. Use npm run dev -- --webpack for development and npm run build -- --webpack followed by npm start for deployment. This uses the Webpack CSS rule in next.config.ts. The existing Google font setup needs network access during build.

## Try the flow

Open /guest in development and follow the sample message to /r/7KQ2M. Both demo routes are disabled in production. The demo reply persists separately in .guest-data/demo. The message is a preview only.

## Issue a real invitation

Set EVENTHUB_GUEST_DIR in the environment of both the server and CLI to the same private, writable absolute directory outside the web root. The default is .guest-data under the current working directory. Keep the database and guest files out of source control, restrict access and back up the directory. An ephemeral filesystem or independent replicas will lose or split replies.

Save a JSON file outside the repository for each guest. Use unique event IDs and ISO timestamps with offsets. The UI displays Sri Lanka time.

~~~json
{
  "eventId": "reception-2027",
  "title": "Nadeesha & Tharindu",
  "guest": "Lahiru Bandara",
  "venue": "Waters Edge",
  "town": "Battaramulla",
  "gate": "Main gate",
  "closesAt": "2027-12-11T00:00:00+05:30",
  "startsAt": "2027-12-11T18:30:00+05:30",
  "expiresAt": "2027-12-12T03:00:00+05:30"
}
~~~

Run these commands from the project root on the trusted server.

~~~sh
node scripts/guests.mjs issue /private/guest.json
node scripts/guests.mjs report reception-2027
~~~

Each issue command creates a new invitation. Save the returned path, prefix it with your public HTTPS origin and share it privately via WhatsApp. Anyone with that link can see the invitation and reply. Redact invitation paths from access logs. Only a hash of the invitation token is stored.

## Admission

The pass contains a case-sensitive code. To consume it once from a trusted terminal, run the following with the event ID and actual code. Avoid recording codes in shell history.

~~~sh
node scripts/guests.mjs admit reception-2027 PASS_CODE
~~~

Admission is an atomic database update. It checks event ID, active acceptance, expiration and previous use. Gate staff should run it only at entry. A declined pass cannot be reused, even after accepting again. A saved PNG works offline for display. Validation requires the live store.

The separate gate scanner service is not connected to this store. Integrate its authenticated staff workflow with the same admission operation before relying on camera-based check-in. Never expose the CLI or an unauthenticated admission endpoint to guests.

## Verification

Run npm test, npm run typecheck and the production build. In development, open a personal link in two browsers, answer in one, then reload the other. Check the downloaded image, full-screen pass, decline and reacceptance. Test with a disposable invitation before consuming a pass.

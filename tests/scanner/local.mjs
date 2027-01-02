// Standalone loopback-only Postman fixture. No Next.js or real credentials.
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { setup } from "./fixture.mjs";
const { scannerEndpoint, assignment, db } = await setup();
const { guestEndpoint } = await import("../../lib/server/guest-api.ts");
const privateId = "11111111-1111-4111-8111-111111111111";
const gateId = "22222222-2222-4222-8222-222222222222";
const assignmentId = "33333333-3333-4333-8333-333333333333";
await db.exec(`reset role;
insert into events(event_id,client_id,event_name,event_type,event_status,event_date,start_time,scanner_code)
 select '${privateId}',client_id,'Reception','Wedding','confirmed',current_date+2,'16:00','PRIV' from events where scanner_code='GFJN';
insert into event_gates(gate_id,event_id,gate_name)values('${gateId}','${privateId}','Main gate');
insert into gate_assignments(gate_assignment_id,gate_id,staff_id)select '${assignmentId}','${gateId}',staff_id from staff_profiles;
set role service_role;`);
const list = "/api/client/events/" + privateId + "/guests";
const guestRoutes = new Map([
  ["POST " + list, "issue"],
  ["GET " + list, "list"],
  ["POST /api/guests/invitation", "read"],
  ["POST /api/guests/rsvp", "respond"],
]);
const host = "127.0.0.1:47832";
const base = "/api/scanner/events/GFJN";
const routes = new Map([
  ["GET " + base, "snapshot"],
  ["GET " + base + "/stream", "stream"],
  ["POST /api/scanner/scan", "scan"],
  ["GET " + base + "/report", "report"],
  ["GET " + base + "/links", "assignments"],
  ["POST " + base + "/links", "issue"],
  ["DELETE " + base + "/links", "revoke"],
  ["POST " + base + "/incidents", "incident"],
]);
createServer(async (req, res) => {
  try {
    if (req.headers.host !== host || req.headers.origin)
      return res.writeHead(403).end();
    const url = new URL(req.url, "http://" + host);
    const route = req.method + " " + url.pathname;
    const guest = guestRoutes.get(route);
    const privateLink = route === "POST /api/scanner/events/PRIV/links";
    if (route === "POST /local/event-day") {
      await db.exec(
        "reset role; update events set event_date=(now() at time zone 'Asia/Colombo')::date where scanner_code='PRIV'; set role service_role",
      );
      return res
        .writeHead(200, { "Content-Type": "application/json" })
        .end('{"ready":true}');
    }
    const action = guest ?? (privateLink ? "issue" : routes.get(route));
    if (!action) return res.writeHead(404).end();
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 8192) return res.writeHead(413).end();
    }
    if (guest === "issue" && !raw)
      raw = JSON.stringify({
        guest: "Test Guest",
        gateId,
        closesAt: new Date(Date.now() + 3600000),
        expiresAt: new Date(Date.now() + 4 * 86400000),
      });
    if (privateLink && !raw) raw = JSON.stringify({ assignmentId });
    if (["issue", "revoke"].includes(action) && !raw)
      raw = JSON.stringify({ assignmentId: assignment });
    const ctrl = new AbortController();
    res.on("close", () => ctrl.abort());
    const request = new Request(url, {
      method: req.method,
      body: raw || undefined,
      headers: req.headers,
      signal: ctrl.signal,
    });
    const result = guest
      ? await guestEndpoint(guest)(request, {
          params: Promise.resolve({ eventId: privateId }),
        })
      : await scannerEndpoint(action)(request, {
          params: Promise.resolve(
            action === "scan" ? {} : { eventId: privateLink ? "PRIV" : "GFJN" },
          ),
        });
    res.writeHead(result.status, Object.fromEntries(result.headers));
    Readable.fromWeb(result.body).pipe(res);
  } catch {
    res.writeHead(400).end();
  }
}).listen(47832, "127.0.0.1", () =>
  console.log("Offline scanner ready on http://" + host + base + "/links"),
);

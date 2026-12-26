// Standalone loopback-only Postman fixture. No Next.js or real credentials.
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { setup } from "./fixture.mjs";
const { scannerEndpoint, assignment } = await setup();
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
    const action = routes.get(req.method + " " + url.pathname);
    if (!action) return res.writeHead(404).end();
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 8192) return res.writeHead(413).end();
    }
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
    const result = await scannerEndpoint(action)(request, {
      params: Promise.resolve(action === "scan" ? {} : { eventId: "GFJN" }),
    });
    res.writeHead(result.status, Object.fromEntries(result.headers));
    Readable.fromWeb(result.body).pipe(res);
  } catch {
    res.writeHead(400).end();
  }
}).listen(47832, "127.0.0.1", () =>
  console.log("Offline scanner ready on http://" + host + base + "/links"),
);

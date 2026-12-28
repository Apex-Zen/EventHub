import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./fixture.mjs";
test("scanner HTTP handlers and database", async (t) => {
  const { db, manager, staff, event, assignment, scannerEndpoint } =
    await setup();
  t.after(() => db.close());
  const call = (op, body, token, key = "GFJN", query = "") =>
    scannerEndpoint(op)(
      new Request("http://localhost/" + query, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      { params: Promise.resolve(op === "scan" ? {} : { eventId: key }) },
    );
  const link = await call("issue", { assignmentId: assignment });
  assert.equal(link.status, 200);
  const { path } = await link.json(),
    token = new URL(path, "http://localhost").searchParams.get("token");
  const scan = async (code) =>
    (await call("scan", { eventId: "GFJN", code }, token)).json();
  await t.test("assigned access, UUID and token boundaries", async () => {
    assert.equal((await call("snapshot")).status, 403);
    assert.equal((await call("snapshot", null, token, "OTHER")).status, 403);
    assert.equal((await call("snapshot", null, "invalid")).status, 401);
    globalThis.scannerUser = staff;
    assert.equal((await call("report")).status, 403);
    assert.equal(
      (await call("snapshot", null, null, event.toUpperCase())).status,
      200,
    );
    globalThis.scannerUser = manager;
    assert.equal(
      (
        await db.query(
          "select has_function_privilege('authenticated','scanner_run(text,text,uuid,text,jsonb)','execute') ok",
        )
      ).rows[0].ok,
      false,
    );
  });
  await t.test("live stats stream", async () => {
    const res = await call("stream", null, null, "GFJN", "?token=" + token);
    const r = res.body.getReader();
    const data = new TextDecoder().decode((await r.read()).value);
    await r.cancel();
    assert.match(data, /event: stats/);
    assert.match(data, /"ticketsSold":2/);
  });
  await t.test("QR, manual duplicate and privacy", async () => {
    const result = await scan("https://example.test/?ticket=VALID");
    assert.equal(result.outcome, "allowed");
    assert.equal(result.ticket.buyer, "Buyer");
    const second = await scan("VALID");
    assert.equal(second.reason, "already_used");
    assert.equal(second.ticket.checkedInBy, "Main gate");
    assert.equal(second.ticket.checkedInAt, result.ticket.checkedInAt);
  });
  await t.test(
    "unpaid, wrong event, cancelled, refunded and unknown",
    async () => {
      for (const [code, reason] of Object.entries({
        PENDING: "payment_pending",
        WRONG: "wrong_event",
        REFUND: "refunded",
        CANCEL: "not_recognized",
        "DEMO-VALID": "not_recognized",
      })) {
        const result = await scan(code);
        assert.equal(result.reason, reason);
        assert.equal(result.outcome, "rejected");
        assert(!JSON.stringify(result).includes("Buyer"));
      }
    },
  );
  await t.test("overlapping requests admit once", async () => {
    const results = await Promise.all([scan("RACE"), scan("RACE")]);
    assert.deepEqual(results.map((x) => x.outcome).sort(), [
      "allowed",
      "rejected",
    ]);
  });
  await t.test("incident and gate reports", async () => {
    assert.ok(
      (
        await (
          await call("incident", { description: "Queue at entrance" }, token)
        ).json()
      ).incidentId,
    );
    const report = await (await call("report")).json();
    assert.equal(report.gateRows[0].scanned, 2);
    assert.equal(report.gateRows[0].refused, 7);
    assert.equal(report.refusals.already_used, 2);
    assert.match(
      await (await call("report", null, null, "GFJN", "?format=csv")).text(),
      /Main gate/,
    );
  });
  await t.test("closed gate, revoked link", async () => {
    const links = await (await call("assignments")).json();
    assert.equal(links[0].assignmentId, assignment);
    assert(!JSON.stringify(links).includes(token));
    await db.exec(
      "update scanner_links set expires_at=now()-interval '1 hour'",
    );
    assert.equal((await call("snapshot", null, token)).status, 403);
    await db.exec(
      "update scanner_links set expires_at=now()+interval '1 hour'",
    );
    await db.exec("update events set event_date=current_date+2");
    assert.equal(
      (await call("scan", { eventId: "GFJN", code: "VALID" }, token)).status,
      409,
    );
    await db.exec("update event_gates set is_active=false");
    assert.equal((await call("snapshot", null, token)).status, 403);
    await db.exec("update event_gates set is_active=true");
    await call("revoke", { assignmentId: assignment });
    assert.equal((await call("snapshot", null, token)).status, 403);
  });
});

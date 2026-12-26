import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

function load(file, dependencies = {}) {
  const source = readFileSync(new URL(`../${file}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, URL, require: (name) => dependencies[name] });
  return exports;
}

const errors = load("lib/server/errors");
const validation = load("lib/server/validation", { "@/lib/server/errors": errors });
const response = load("lib/server/response", {
  "@/lib/server/errors": errors,
  "next/server": { NextResponse: Response },
});
const { requireRole } = load("lib/server/auth", { "@/lib/server/errors": errors });
const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const session = { roles: ["vendor"], vendor_id: "11111111-1111-4111-8111-111111111111", account_status: "active" };
const base = "app/api/vendor/package-requests";
const origin = "https://eventhub.test";
const row = {
  request_id: id, request_status: "pending", event_name: "Wedding", event_date: "2027-02-03",
  expected_attendees: 0, response_deadline: "2027-02-01T20:00:00Z", vendor_total: 2000.5,
  items: [{ service_name: "Albums", quantity: 2, agreed_price: 1000.25 }],
};

async function call({ user = session, result = { data: [row] }, requestId = id, list = false,
  body, headers, query = "" } = {}) {
  const calls = [];
  const shared = load(base + "/shared", {
    "@/lib/server/errors": errors, "@/lib/server/validation": validation, "@/lib/server/response": response,
    "@/lib/server/auth": { requireRole, requireAuth: async () => {
      if (!user) throw new errors.AppError("Login required", 401, "UNAUTHENTICATED");
      return user;
    } },
    "@/lib/supabase/server": { createServerSupabaseClient: async () => ({
      rpc(name, args) {
        calls.push([name, { ...args }]);
        return result;
      },
    }) },
  });
  const route = list ? load(base + "/route", { "./shared": shared })
    : load(base + "/[requestId]/route", { "../shared": shared });
  const method = body === undefined ? "GET" : "PATCH";
  const request = new Request(origin + "/api/vendor/package-requests" + query, {
    method, body: JSON.stringify(body),
    headers: { origin, "Content-Type": "application/json", "X-Expected-Vendor-Id": session.vendor_id, ...headers },
  });
  const res = await route[method](request, { params: Promise.resolve({ requestId }) });
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  return { status: res.status, json: await res.json(), calls };
}

test("requires authentication, vendor role, active account and linked profile", async () => {
  for (const [user, status] of [[null, 401], [{ ...session, roles: ["client"] }, 403],
    [{ ...session, account_status: "pending" }, 403], [{ ...session, vendor_id: null }, 404]]) {
    const res = await call({ user });
    assert.equal(res.status, status);
    assert.equal(res.calls.length, 0);
  }
});

test("owned list, empty list and detail pass only the request filter", async () => {
  const list = await call({ list: true });
  assert.deepEqual(list.calls, [["vendor_package_requests", { p_request_id: null }]]);
  assert.deepEqual(list.json.data.requests, [row]);
  assert.deepEqual((await call({ list: true, result: { data: [] } })).json.data.requests, []);
  const detail = await call();
  assert.deepEqual(detail.calls, [["vendor_package_requests", { p_request_id: id }]]);
  assert.deepEqual(detail.json.data.request, row);
  assert.equal((await call({ result: { data: [] } })).status, 404);
});

test("accept and reject return only the confirmed decision", async () => {
  for (const action of ["accept", "reject"]) {
    const decision = { request_id: id, request_status: action + "ed", responded_at: "2027-01-01T00:00:00Z" };
    const res = await call({ body: { action }, result: { data: [decision] } });
    assert.deepEqual(res.calls, [["vendor_respond_package_request", { p_request_id: id, p_action: action }]]);
    assert.deepEqual(res.json.data.request, decision);
  }
});

test("rejects invalid UUIDs, overrides, invalid actions, changed owners and cross-origin writes", async () => {
  const body = { action: "accept" };
  for (const [options, status] of [[{ requestId: "pr-001" }, 400], [{ query: "?vendor_id=x" }, 400],
    [{ body: { action: "cancel" } }, 400], [{ body: { ...body, user_id: id } }, 400],
    [{ body: { ...body, status: "accepted" } }, 400], [{ body: null }, 400],
    [{ body, headers: { origin: "https://other.test" } }, 403],
    [{ body, headers: { "X-Expected-Vendor-Id": id } }, 409],
    [{ headers: { "X-Expected-Vendor-Id": id } }, 409]]) {
    const res = await call(options);
    assert.equal(res.status, status);
    assert.equal(res.calls.length, 0);
  }
});

test("foreign, expired, diary conflict and unexpected RPC errors are sanitized", async () => {
  for (const [code, status, reason] of [["PT404", 404, "foreign"], ["PT409", 409, "expired"],
    ["PT409", 409, "blocked"], ["42501", 403], ["22023", 400], ["XX000", 500]]) {
    const result = { error: { code, message: "private detail " + reason } };
    const res = await call({ body: { action: "accept" }, result });
    assert.equal(res.status, status);
    assert.doesNotMatch(JSON.stringify(res.json), /private detail/);
  }
});

test("real statuses, quantities, LKR and Colombo deadline without demo fields", () => {
  const { mapRequest } = load("app/vendor/package-requests/client");
  for (const status of ["pending", "accepted", "rejected", "expired", "cancelled"]) {
    const mapped = mapRequest({ ...row, request_status: status });
    assert.equal(mapped.status, status);
    assert.equal(mapped.service, "Albums × 2");
    assert.equal(mapped.price, "LKR 2,000.5");
    assert.equal(mapped.guests, "0");
    assert.match(mapped.deadline, /2 Feb 2027.*01:30/);
    assert.equal(mapped.slot, undefined);
    assert.equal(mapped.chatId, undefined);
  }
});

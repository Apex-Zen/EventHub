import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

function load(file, dependencies = {}) {
  const source = readFileSync(new URL(`../${file}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    URL,
    Request,
    Response,
    require(name) {
      if (Object.hasOwn(dependencies, name)) return dependencies[name];
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return exports;
}

const errors = load("lib/server/errors");
const validation = load("lib/server/validation", {
  "@/lib/server/errors": errors,
});
const response = load("lib/server/response", {
  "@/lib/server/errors": errors,
  "next/server": { NextResponse: Response },
});
const eventId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const vendorId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const serviceId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const client = {
  user_id: "client-user",
  client_id: "client-id",
  roles: ["client"],
  account_status: "active",
};
const requestResult = {
  package: { package_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", package_status: "pending_review" },
  packageRequests: [{ vendor_id: vendorId, request_status: "pending" }],
  responseDeadline: "2027-01-03T00:00:00Z",
};

async function submit({
  user = client,
  body = { eventId, items: [{ vendorId, serviceId, quantity: 2, agreedPrice: 1500 }] },
  rpcResult = { data: requestResult, error: null },
  eventResult = { data: { event_id: eventId, client_id: client.client_id, event_name: "Test Event" }, error: null },
  serviceResult = { data: { service_id: serviceId }, error: null },
} = {}) {
  const calls = [];
  const db = {
    from(table) {
      let filterVendor;
      return {
        select(fields) { calls.push(["select", table, fields]); return this; },
        eq(column, value) { calls.push(["eq", table, column, value]); filterVendor = value; return this; },
        is_active() { return this; },
        limit() { return this; },
        async maybeSingle() {
          return table === "events" ? eventResult : filterVendor ? serviceResult : { data: null, error: null };
        },
      };
    },
    async rpc(name, args) {
      calls.push(["rpc", name, args]);
      return rpcResult;
    },
  };
  const route = load("app/api/client/package-requests/route", {
    "@/lib/server/auth": {
      async requireAuth() {
        if (!user) throw new errors.AppError("Authentication required.", 401, "UNAUTHENTICATED");
        return user;
      },
      requireAnyRole(account, roles) {
        if (!roles.some((role) => account.roles.includes(role))) {
          throw new errors.AppError("Denied.", 403, "FORBIDDEN");
        }
      },
    },
    "@/lib/server/errors": errors,
    "@/lib/server/response": response,
    "@/lib/server/validation": validation,
    "@/lib/supabase/server": { createServerSupabaseClient: async () => db },
  });
  const request = new Request("http://localhost:3000/api/client/package-requests", {
    method: "POST",
    headers: { origin: "http://localhost:3000", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const res = await route.POST(request);
  return { status: res.status, body: await res.json(), calls };
}

test("client package submission uses one transactional database operation", async () => {
  const result = await submit({
    body: { eventId, items: [{ vendorId, quantity: 2, agreedPrice: 1500 }] },
  });
  assert.equal(result.status, 201);
  const rpcCall = result.calls.find(([kind]) => kind === "rpc");
  assert.deepEqual(JSON.parse(JSON.stringify(rpcCall)), [
    "rpc",
    "client_submit_package_request",
    {
      p_event_id: eventId,
      p_vendor_ids: [vendorId],
      p_service_ids: [serviceId],
      p_quantities: [2],
      p_prices: [1500],
    },
  ]);
  assert.equal(result.body.data.package.package_status, "pending_review");
  assert.deepEqual(result.body.data.packageRequests, requestResult.packageRequests);
});

test("selected vendor services are passed to the transactional submission unchanged", async () => {
  const result = await submit({
    body: {
      eventId,
      items: [{ vendorId, serviceId, quantity: 1, agreedPrice: 2500 }],
    },
  });

  assert.equal(result.status, 201);
  assert.equal(
    result.calls.some(([, table]) => table === "vendor_services"),
    false,
  );
  const rpcCall = result.calls.find(([kind]) => kind === "rpc");
  assert.deepEqual(JSON.parse(JSON.stringify(rpcCall[2])), {
    p_event_id: eventId,
    p_vendor_ids: [vendorId],
    p_service_ids: [serviceId],
    p_quantities: [1],
    p_prices: [2500],
  });
});

test("inactive users, foreign events, malformed items, and database failures are rejected", async () => {
  for (const [options, status] of [
    [{ user: { ...client, account_status: "pending" } }, 403],
    [{ eventResult: { data: { event_id: eventId, client_id: "other", event_name: "Other" }, error: null } }, 403],
    [{ body: { eventId, items: [null] } }, 400],
    [{ rpcResult: { data: null, error: { code: "PT409" } } }, 409],
  ]) {
    const result = await submit(options);
    assert.equal(result.status, status);
    assert.equal(result.calls.some(([kind]) => kind === "rpc"), status === 409);
  }
});

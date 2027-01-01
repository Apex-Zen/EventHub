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
const statusData = {
  event: { event_id: eventId, event_name: "Test Event", event_date: "2027-01-03" },
  package: { package_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", package_status: "approved" },
  requests: [{ request_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", request_status: "pending" }],
  review_history: [{ action: "approved", remarks: null }],
  booking: null,
  response_deadline: "2027-01-03T00:00:00Z",
};

async function getStatus({
  user = { roles: ["client"], account_status: "active" },
  rpcResult = { data: statusData, error: null },
} = {}) {
  const calls = [];
  const route = load("app/api/client/events/[eventId]/waiting/route", {
    "@/lib/server/auth": {
      async requireAuth() { return user; },
      requireAnyRole(account, roles) {
        if (!roles.some((role) => account.roles.includes(role))) {
          throw new errors.AppError("Denied.", 403, "FORBIDDEN");
        }
      },
    },
    "@/lib/server/errors": errors,
    "@/lib/server/response": response,
    "@/lib/server/validation": validation,
    "@/lib/supabase/server": {
      async createServerSupabaseClient() {
        return {
          async rpc(name, args) {
            calls.push([name, args]);
            return rpcResult;
          },
        };
      },
    },
  });
  const result = await route.GET(new Request("http://localhost:3000"), {
    params: Promise.resolve({ eventId }),
  });
  return { result, calls };
}

test("client package status uses the scoped database function and disables caching", async () => {
  const { result, calls } = await getStatus();
  const body = await result.json();

  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["client_package_status", { p_event_id: eventId }],
  ]);
  assert.equal(body.data.package.package_status, "approved");
  assert.equal(body.data.requests[0].request_status, "pending");
});

test("inactive accounts and packages outside the user's access are rejected", async () => {
  const inactive = await getStatus({
    user: { roles: ["client"], account_status: "pending" },
  });
  assert.equal(inactive.result.status, 403);
  assert.equal(inactive.calls.length, 0);

  const denied = await getStatus({
    rpcResult: { data: null, error: { code: "42501" } },
  });
  assert.equal(denied.result.status, 403);
});

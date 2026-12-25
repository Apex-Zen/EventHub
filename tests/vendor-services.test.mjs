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
  vm.runInNewContext(outputText, { exports, require: (name) => dependencies[name] });
  return exports;
}

const errors = load("lib/server/errors");
const response = load("lib/server/response", {
  "@/lib/server/errors": errors,
  "next/server": { NextResponse: Response },
});
const { requireRole } = load("lib/server/auth", { "@/lib/server/errors": errors });
const session = { roles: ["vendor"], vendor_id: "owner", account_status: "active" };
const service = {
  service_id: "a",
  service_name: "Album",
  duration: null,
  base_price: 1250.75,
  is_active: true,
};

async function request(user, ...pages) {
  const calls = [];
  const client = {
    from(table) {
      calls.push(["from", table]);
      return this;
    },
    select(fields, options) {
      calls.push(["select", fields, options.count]);
      return this;
    },
    eq(field, value) {
      calls.push(["eq", field, value]);
      return this;
    },
    order(field, options) {
      calls.push(["order", field, options.ascending]);
      return this;
    },
    range(start, end) {
      calls.push(["range", start, end]);
      return pages.shift();
    },
  };
  const { GET } = load("app/api/vendor/services/route", {
    "@/lib/server/errors": errors,
    "@/lib/server/response": response,
    "@/lib/server/auth": {
      requireRole,
      async requireAuth() {
        if (!user) {
          throw new errors.AppError("Authentication required.", 401, "UNAUTHENTICATED");
        }
        return user;
      },
    },
    "@/lib/supabase/server": { createServerSupabaseClient: async () => client },
  });
  const url = "https://example.com/api/vendor/services?vendor_id=other&is_active=false";
  const res = await GET(new Request(url));
  return { status: res.status, body: await res.json(), calls };
}

for (const [name, user, status, code] of [
  ["missing session", null, 401, "UNAUTHENTICATED"],
  ["wrong role", { ...session, roles: ["client"] }, 403, "FORBIDDEN"],
  ["inactive account", { ...session, account_status: "pending" }, 403, "ACCOUNT_INACTIVE"],
  ["missing vendor identity", { ...session, vendor_id: null }, 404, "NOT_FOUND"],
]) {
  test(`GET services rejects ${name} without querying services`, async () => {
    const res = await request(user);
    assert.equal(res.status, status);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, code);
    assert.deepEqual(res.calls, []);
  });
}

function expectedPage(offset) {
  return [
    ["from", "vendor_services"],
    ["select", "service_id, service_name, duration, base_price, is_active", "exact"],
    ["eq", "vendor_id", session.vendor_id],
    ["eq", "is_active", true],
    ["order", "service_name", true],
    ["order", "service_id", true],
    ["range", offset, offset + 99],
  ];
}

test("GET services ignores ownership overrides and preserves null duration and raw price", async () => {
  const data = [{ ...service, vendor_id: "owner", description: "private" }];
  const res = await request(session, { data, count: 1 });
  assert.equal(res.status, 200);
  assert.deepEqual(res.calls, expectedPage(0));
  assert.deepEqual(res.body, { success: true, data: { services: [service] } });
});

test("GET services returns an empty array when no active services exist", async () => {
  const res = await request(session, { data: [], count: 0 });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { success: true, data: { services: [] } });
});

test("GET services advances by received rows with the same filters and order on every page", async () => {
  const second = { ...service, service_id: "b", service_name: "Portrait", duration: "2 hours" };
  const res = await request(session, { data: [service], count: 2 }, { data: [second], count: 2 });
  assert.deepEqual(res.calls, [...expectedPage(0), ...expectedPage(1)]);
  assert.deepEqual(res.body, { success: true, data: { services: [service, second] } });
});

const firstPage = { data: [service], count: 2 };
for (const [name, pages] of [
  ["missing count", [{ data: [service], count: null }]],
  ["missing later count", [firstPage, { data: [], count: null }]],
  ["stalled page", [firstPage, { data: [], count: 2 }]],
  ["repeated page", [firstPage, firstPage]],
  ["changed count", [firstPage, { data: [], count: 1 }]],
  ["database failure", [firstPage, { error: { message: "private detail" } }]],
]) {
  test(`GET services rejects ${name} without leaking partial results`, async () => {
    const res = await request(session, ...pages);
    assert.equal(res.status, 500);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, "INTERNAL_ERROR");
    assert.equal(res.body.data, undefined);
    assert.doesNotMatch(JSON.stringify(res.body), /private detail/);
    assert.equal(res.calls.filter(([action]) => action === "range").length, pages.length);
  });
}

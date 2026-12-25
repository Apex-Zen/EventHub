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
const session = { roles: ["vendor"], vendor_id: "owner", account_status: "active" };
const service = {
  service_id: "a",
  service_name: "Album",
  duration: null,
  base_price: 1250.75,
  is_active: true,
};

function harness(user, pages) {
  const calls = [];
  const client = {
    from(table) {
      calls.push(["from", table]);
      return this;
    },
    insert(values) {
      calls.push(["insert", { ...values }]);
      return this;
    },
    single() {
      calls.push(["single"]);
      return pages.shift();
    },
    select(fields, options) {
      calls.push(["select", fields, options?.count]);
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
  const { GET, POST } = load("app/api/vendor/services/route", {
    "@/lib/server/validation": validation,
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
  return { GET, POST, calls };
}

async function request(user, ...pages) {
  const { GET, calls } = harness(user, pages);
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

const input = { service_name: service.service_name, base_price: service.base_price };

async function post(body, {
  user = session, origin = "https://example.com", query = "",
  type = "application/json; charset=utf-8", result = { data: service },
} = {}) {
  const { POST, calls } = harness(user, [result]);
  const headers = { "content-type": type };
  if (origin !== null) headers.origin = origin;
  const res = await POST(new Request("https://example.com/api/vendor/services" + query, {
    method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body),
  }));
  return { status: res.status, body: await res.json(), calls };
}

async function rejectBeforeInsert(body, options = {}, status = 400, code = "VALIDATION_ERROR") {
  const res = await post(body, options);
  assert.equal(res.status, status);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.deepEqual(res.calls, []);
}

for (const [name, options, status, code] of [
  ["missing session", { user: null }, 401, "UNAUTHENTICATED"],
  ["wrong role", { user: { ...session, roles: ["client"] } }, 403, "FORBIDDEN"],
  ["pending account", { user: { ...session, account_status: "pending" } }, 403, "ACCOUNT_INACTIVE"],
  ["missing vendor", { user: { ...session, vendor_id: null } }, 404, "NOT_FOUND"],
  ["missing origin", { origin: null }, 403, "FORBIDDEN"],
  ["foreign origin", { origin: "https://other.example" }, 403, "FORBIDDEN"],
  ["non-JSON content", { type: "text/plain" }, 415, "BAD_REQUEST"],
]) {
  test(`POST services rejects ${name} before inserting`, () =>
    rejectBeforeInsert(input, options, status, code));
}

test("POST services rejects malformed, empty and non-object JSON", async () => {
  for (const raw of ["", "{", "null", "true", "[]", '"text"']) {
    await rejectBeforeInsert(raw, {}, 400, "INVALID_JSON");
  }
  await rejectBeforeInsert({});
});

test("POST services rejects protected fields and query ownership overrides", async () => {
  for (const field of ["service_id", "is_active", "description", "unknown", "vendor_id", "user_id", "auth_user_id"]) {
    await rejectBeforeInsert({ ...input, [field]: "other" });
  }
  for (const key of ["vendor_id", "user_id", "auth_user_id"]) {
    await rejectBeforeInsert(input, { query: `?${key}=other` });
  }
});

test("POST services validates name and duration before inserting", async () => {
  for (const service_name of [undefined, null, 5, "", "  ", "x".repeat(121), "x".repeat(256)]) {
    await rejectBeforeInsert({ ...input, service_name });
  }
  for (const duration of ["", " \t ", 0, false, [], {}, "x".repeat(81)]) {
    await rejectBeforeInsert({ ...input, duration });
  }
});

test("POST services rejects invalid price types, range and fractional cents", async () => {
  for (const base_price of [undefined, null, false, "50", [], {}, -1, 0.001, 1.234, 1e10]) {
    await rejectBeforeInsert({ ...input, base_price });
  }
  for (const price of ["1e400", "1e-400", "9999999999.9900001"]) {
    await rejectBeforeInsert(`{"service_name":"Album","base_price":${price}}`);
  }
});

test("POST services trims inputs, binds ownership and returns only approved fields", async () => {
  const expected = { ...service, duration: "8 hours" };
  const res = await post({ ...input, service_name: " Album ", duration: " 8 hours " }, {
    result: { data: { ...expected, vendor_id: session.vendor_id, description: "private" } },
  });
  assert.equal(res.status, 201);
  assert.deepEqual(res.body, { success: true, data: { service: expected } });
  assert.deepEqual(res.calls, [
    ["from", "vendor_services"],
    ["insert", { vendor_id: session.vendor_id, ...input, duration: "8 hours" }],
    ["select", "service_id, service_name, duration, base_price, is_active", undefined],
    ["single"],
  ]);
});

test("POST services preserves valid prices and defaults omitted duration to null", async () => {
  for (const [base_price, duration] of [[0, undefined], [0.29, null], [9999999999.99, "x".repeat(80)]]) {
    const body = { service_name: "x".repeat(120), base_price, duration };
    const expected = { ...body, duration: duration ?? null };
    const res = await post(body, { result: { data: { ...service, ...expected } } });
    assert.equal(res.status, 201);
    assert.deepEqual(res.calls[1], ["insert", { vendor_id: session.vendor_id, ...expected }]);
    assert.equal(res.body.data.service.base_price, base_price);
  }
});

for (const [dbCode, status, code] of [
  ["23505", 409, "CONFLICT"],
  ["42501", 403, "FORBIDDEN"],
  ["23503", 404, "NOT_FOUND"],
  ["23514", 400, "VALIDATION_ERROR"],
  ["XX000", 500, "INTERNAL_ERROR"],
]) {
  test(`POST services sanitizes database error ${dbCode}`, async () => {
    const res = await post(input, { result: { error: { code: dbCode, message: "private detail" } } });
    assert.equal(res.status, status);
    assert.equal(res.body.error.code, code);
    assert.doesNotMatch(JSON.stringify(res.body), /private detail/);
    assert.equal(res.calls.filter(([action]) => action === "insert").length, 1);
  });
}

test("POST services requires confirmation of the expected active record", async () => {
  for (const data of [null, {}, { ...service, is_active: false }, { ...service, base_price: 1 }]) {
    const res = await post(input, { result: { data } });
    assert.equal(res.status, 500);
    assert.equal(res.body.error.code, "INTERNAL_ERROR");
  }
});

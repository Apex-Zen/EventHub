import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { vendorRequire } from "./vendor-dependencies.mjs";

function load(file, dependencies = {}) {
  const source = readFileSync(new URL(`../${file}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, URL, require: vendorRequire(dependencies) });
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
    update(values) {
      calls.push(["update", { ...values }]);
      return this;
    },
    maybeSingle() {
      calls.push(["maybeSingle"]);
      return pages.shift();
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
  const dependencies = {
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
  };
  const shared = load("app/api/vendor/services/validation", dependencies);
  const { GET, POST } = load("app/api/vendor/services/route", {
    ...dependencies, "./validation": shared,
  });
  const { PATCH, DELETE } = load("app/api/vendor/services/[serviceId]/route", {
    ...dependencies, "../validation": shared,
  });
  return { GET, POST, PATCH, DELETE, calls };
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

const serviceId = "abcdef01-1234-4567-8901-123456789abc";
const existing = { ...service, service_id: serviceId, duration: "2 hours" };

async function patch(body, {
  user = session, id = serviceId, query = "", origin = "https://example.com",
  type = "application/json; charset=utf-8", result = { data: existing },
} = {}) {
  const { PATCH, calls } = harness(user, [result]);
  const headers = { "content-type": type };
  if (origin !== null) headers.origin = origin;
  const req = new Request(`https://example.com/api/vendor/services/${id}${query}`, {
    method: "PATCH",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const res = await PATCH(req, { params: Promise.resolve({ serviceId: id }) });
  return { status: res.status, body: await res.json(), calls };
}

async function rejectBeforeUpdate(body, options = {}, status = 400, code = "VALIDATION_ERROR") {
  const res = await patch(body, options);
  assert.equal(res.status, status);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.deepEqual(res.calls, []);
}

for (const [name, options, status, code] of [
  ["missing session", { user: null }, 401, "UNAUTHENTICATED"],
  ["wrong role", { user: { ...session, roles: ["client"] } }, 403, "FORBIDDEN"],
  ["inactive account", { user: { ...session, account_status: "pending" } }, 403, "ACCOUNT_INACTIVE"],
  ["missing vendor", { user: { ...session, vendor_id: null } }, 404, "NOT_FOUND"],
  ["invalid service ID", { id: "invalid" }, 400, "VALIDATION_ERROR"],
  ["missing origin", { origin: null }, 403, "FORBIDDEN"],
  ["foreign origin", { origin: "https://other.example" }, 403, "FORBIDDEN"],
  ["non-JSON content", { type: "text/plain" }, 415, "BAD_REQUEST"],
]) {
  test(`PATCH services rejects ${name} before updating`, () =>
    rejectBeforeUpdate({ base_price: 1 }, options, status, code));
}

test("PATCH services rejects missing, malformed, non-object and empty bodies", async () => {
  for (const raw of ["", "{", "null", "[]", "false"]) {
    await rejectBeforeUpdate(raw, {}, 400, "INVALID_JSON");
  }
  await rejectBeforeUpdate({});
});

test("PATCH services rejects protected fields and identity overrides", async () => {
  for (const field of ["unknown", "description", "service_id", "vendor_id", "user_id", "auth_user_id", "is_active"]) {
    await rejectBeforeUpdate({ base_price: 2, [field]: true });
  }
  for (const key of ["user_id", "auth_user_id", "vendor_id", "service_id", "serviceId"]) {
    await rejectBeforeUpdate({ base_price: 2 }, { query: `?${key}=other` });
  }
});

test("PATCH services validates all supplied fields before writing", async () => {
  for (const service_name of [null, false, 1, " ", "x".repeat(121)]) {
    await rejectBeforeUpdate({ service_name });
  }
  for (const duration of ["", "  ", 1, false, [], "x".repeat(81)]) {
    await rejectBeforeUpdate({ service_name: "Valid", duration });
  }
  for (const base_price of ["12", true, null, {}, [], -1, 1e10, 0.001]) {
    await rejectBeforeUpdate({ duration: null, base_price });
  }
  for (const price of ["1e400", "1e-400", "9999999999.9900001"]) {
    await rejectBeforeUpdate(`{"base_price":${price}}`);
  }
});

for (const [name, body, changes] of [
  ["name", { service_name: " New " }, { service_name: "New" }],
  ["duration", { duration: " 3 hours " }, { duration: "3 hours" }],
  ["cleared duration", { duration: null }, { duration: null }],
  ["zero price", { base_price: 0 }, { base_price: 0 }],
  ["maximum price", { base_price: 9999999999.99 }, { base_price: 9999999999.99 }],
  ["multiple fields", { ...input, duration: "Day", base_price: 0.29 },
    { ...input, duration: "Day", base_price: 0.29 }],
]) {
  test(`PATCH services scopes one update for ${name} and returns the saved row`, async () => {
    const saved = { ...existing, ...changes };
    const res = await patch(body, {
      result: { data: { ...saved, vendor_id: "private", description: "private" } },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.calls, [
      ["from", "vendor_services"],
      ["update", changes],
      ["eq", "service_id", serviceId],
      ["eq", "vendor_id", session.vendor_id],
      ["eq", "is_active", true],
      ["select", "service_id, service_name, duration, base_price, is_active", undefined],
      ["maybeSingle"],
    ]);
    assert.deepEqual(res.body, { success: true, data: { service: saved } });
  });
}

test("PATCH services returns one generic 404 for missing, foreign or inactive rows", async () => {
  const res = await patch(input, { result: { data: null } });
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, {
    success: false, error: { code: "NOT_FOUND", message: "Service not found." },
  });
});

for (const [dbCode, status, code] of [
  ["23505", 409, "CONFLICT"],
  ["42501", 403, "FORBIDDEN"],
  ["23514", 400, "VALIDATION_ERROR"],
  ["XX000", 500, "INTERNAL_ERROR"],
]) {
  test(`PATCH services sanitizes database error ${dbCode}`, async () => {
    const res = await patch(input, { result: { error: { code: dbCode, message: "private detail" } } });
    assert.equal(res.status, status);
    assert.equal(res.body.error.code, code);
    assert.doesNotMatch(JSON.stringify(res.body), /private detail/);
  });
}

test("PATCH services rejects a mismatched or inactive returned row", async () => {
  for (const data of [service, { ...existing, is_active: false }]) {
    const res = await patch(input, { result: { data } });
    assert.equal(res.status, 500);
    assert.equal(res.body.error.code, "INTERNAL_ERROR");
  }
});

const inactive = { ...existing, is_active: false };

async function deactivate({
  user = session, id = serviceId, origin = "https://example.com", query = "",
  body, result = { data: inactive },
} = {}) {
  const { DELETE, calls } = harness(user, [result]);
  const req = new Request(`https://example.com/api/vendor/services/${id}${query}`, {
    method: "DELETE",
    headers: origin === null ? {} : { origin },
    body,
  });
  const res = await DELETE(req, { params: Promise.resolve({ serviceId: id }) });
  return { status: res.status, body: await res.json(), calls };
}

for (const [name, options, status, code] of [
  ["missing session", { user: null }, 401, "UNAUTHENTICATED"],
  ["wrong role", { user: { ...session, roles: ["client"] } }, 403, "FORBIDDEN"],
  ["inactive account", { user: { ...session, account_status: "pending" } }, 403, "ACCOUNT_INACTIVE"],
  ["missing vendor", { user: { ...session, vendor_id: null } }, 404, "NOT_FOUND"],
  ["invalid service UUID", { id: "invalid" }, 400, "VALIDATION_ERROR"],
  ["missing origin", { origin: null }, 403, "FORBIDDEN"],
  ["foreign origin", { origin: "https://other.example" }, 403, "FORBIDDEN"],
]) {
  test(`DELETE services rejects ${name} before querying`, async () => {
    const res = await deactivate(options);
    assert.equal(res.status, status);
    assert.equal(res.body.error.code, code);
    assert.deepEqual(res.calls, []);
  });
}

test("DELETE services rejects all non-empty bodies including whitespace", async () => {
  for (const body of ["{}", " ", '{"vendor_id":"other"}']) {
    const res = await deactivate({ body });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "BAD_REQUEST");
    assert.deepEqual(res.calls, []);
  }
});

test("DELETE services rejects ownership and service ID overrides", async () => {
  for (const key of ["vendor_id", "user_id", "auth_user_id", "vendorId", "userId", "authUserId", "service_id", "serviceId"]) {
    const res = await deactivate({ query: `?${key}=other` });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
    assert.deepEqual(res.calls, []);
  }
});

test("bodyless DELETE deactivates only the owned active service without a content type", async () => {
  const res = await deactivate({
    result: { data: { ...inactive, vendor_id: session.vendor_id, description: "private" } },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.calls, [
    ["from", "vendor_services"],
    ["update", { is_active: false }],
    ["eq", "service_id", serviceId],
    ["eq", "vendor_id", session.vendor_id],
    ["eq", "is_active", true],
    ["select", "service_id, service_name, duration, base_price, is_active", undefined],
    ["maybeSingle"],
  ]);
  assert.deepEqual(res.body, { success: true, data: { service: inactive } });
});

test("DELETE services returns the same 404 for missing, foreign or already inactive rows", async () => {
  const res = await deactivate({ result: { data: null } });
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, {
    success: false, error: { code: "NOT_FOUND", message: "Service not found." },
  });
});

for (const [dbCode, status, code] of [
  ["42501", 403, "FORBIDDEN"],
  ["XX000", 500, "INTERNAL_ERROR"],
]) {
  test(`DELETE services sanitizes database error ${dbCode}`, async () => {
    const error = { code: dbCode, message: "private detail" };
    const res = await deactivate({ result: { error } });
    assert.equal(res.status, status);
    assert.equal(res.body.error.code, code);
    assert.doesNotMatch(JSON.stringify(res.body), /private detail/);
  });
}

test("DELETE services requires the requested ID and explicit inactive status", async () => {
  for (const data of [{ ...inactive, service_id: "other" }, existing, { ...existing, is_active: null }]) {
    const res = await deactivate({ result: { data } });
    assert.equal(res.status, 500);
    assert.equal(res.body.error.code, "INTERNAL_ERROR");
    assert.equal(res.body.data, undefined);
  }
});

for (const [method, data, status] of [
  ["GET", [existing], 200],
  ["POST", service, 201],
  ["PATCH", existing, 200],
  ["DELETE", inactive, 200],
]) {
  test(`${method} services checks the optional Vendor precondition before database access`, async () => {
    for (const expected of ["previous-owner", "", session.vendor_id]) {
      const routes = harness(session, [{ data, count: 1 }]);
      const headers = { origin: "https://example.com", "X-Expected-Vendor-Id": expected };
      const json = method === "POST" || method === "PATCH";
      if (json) headers["Content-Type"] = "application/json";
      const req = new Request("https://example.com/api/vendor/services", {
        method, headers, body: json ? JSON.stringify(input) : undefined,
      });
      const res = await routes[method](req, { params: Promise.resolve({ serviceId }) });
      if (expected !== session.vendor_id) {
        assert.equal(res.status, 409);
        assert.equal((await res.json()).error.code, "CONFLICT");
        assert.deepEqual(routes.calls, []);
      } else {
        assert.equal(res.status, status);
        assert.ok(routes.calls.some(([op, key, value]) => op === "insert"
          ? key.vendor_id === session.vendor_id
          : op === "eq" && key === "vendor_id" && value === session.vendor_id));
      }
    }
  });
}

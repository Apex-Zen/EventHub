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
const session = {
  auth_user_id: "auth-owner",
  user_id: "owner",
  vendor_id: "own-vendor",
  roles: ["vendor"],
  account_status: "active",
  full_name: "Test Owner",
  profile_image: null,
  email: "private@example.com",
};
const vendor = {
  vendor_id: session.vendor_id,
  business_name: "Test Studio",
  category_id: "category",
  district: "Colombo",
  description: null,
  verification_status: "pending",
};

async function request(user, result, patchRequest, category) {
  const calls = [];
  const query = {
    from(table) { this.table = table; calls.push(["from", table]); return this; },
    update(values) { calls.push(["update", { ...values }]); return this; },
    select(fields) { calls.push(["select", fields.split(/,\s*/)]); return this; },
    eq(column, value) { calls.push(["eq", column, value]); return this; },
    async maybeSingle() { return this.table === "service_categories" ? category : result; },
  };
  const dependencies = {
    "@/lib/server/validation": validation,
    "@/lib/server/errors": errors,
    "@/lib/server/response": response,
    "@/lib/supabase/server": { createServerSupabaseClient: async () => query },
  };
  const { requireRole } = load("lib/server/auth", dependencies);
  const { GET, PATCH } = load("app/api/vendor/profile/route", {
    ...dependencies,
    "@/lib/server/auth": {
      requireRole,
      async requireAuth() {
        if (!user) throw new errors.AppError("Authentication required.", 401, "UNAUTHENTICATED");
        return user;
      },
    },
  });
  const url = "https://example.com/api/vendor/profile?vendor_id=other&user_id=other";
  const res = patchRequest ? await PATCH(patchRequest) : await GET(new Request(url));
  return { status: res.status, body: await res.json(), calls };
}

for (const [name, user, status, code] of [
  ["missing session", null, 401, "UNAUTHENTICATED"],
  ["wrong role", { ...session, roles: ["client"] }, 403, "FORBIDDEN"],
  ["pending account", { ...session, account_status: "pending" }, 403, "ACCOUNT_INACTIVE"],
  ["missing vendor ID", { ...session, vendor_id: null }, 404, "NOT_FOUND"],
]) {
  test(`GET vendor profile rejects ${name} before querying vendors`, async () => {
    const res = await request(user);
    assert.equal(res.status, status);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, code);
    assert.deepEqual(res.calls, []);
  });
}

test("GET vendor profile uses both session IDs and returns only approved fields", async () => {
  const res = await request(session, {
    data: { ...vendor, user_id: session.user_id },
    error: null,
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.calls, [
    ["from", "vendors"],
    ["select", Object.keys(vendor)],
    ["eq", "vendor_id", session.vendor_id],
    ["eq", "user_id", session.user_id],
  ]);
  assert.deepEqual(res.body, {
    success: true,
    data: { ...vendor, full_name: session.full_name, profile_image: null },
  });
});

test("GET vendor profile returns 404 when no owned row is visible", async () => {
  const res = await request(session, { data: null, error: null });
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, "NOT_FOUND");
});

test("GET vendor profile hides database failure details", async () => {
  const res = await request(session, { data: null, error: { message: "private detail" } });
  assert.equal(res.status, 500);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, "INTERNAL_ERROR");
  assert.doesNotMatch(JSON.stringify(res.body), /private detail/);
});

const categoryId = "01234567-89ab-4def-8123-456789abcdef";
const contact = { full_name: "New Owner" };

function patch(body, {
  user = session, result, category, origin = "https://example.com",
  query = "", type = "application/json", expectedVendor,
} = {}) {
  const req = new Request("https://example.com/api/vendor/profile" + query, {
    method: "PATCH",
    headers: { origin, "content-type": type,
      ...(expectedVendor !== undefined && { "X-Expected-Vendor-Id": expectedVendor }) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return request(user, result, req, category);
}

async function rejectBeforeWrite(body, options, status, code) {
  const res = await patch(body, options);
  assert.equal(res.status, status);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, code);
  assert.equal(res.calls.some(([action]) => action === "update"), false);
}

test("PATCH rejects stale and empty Vendor preconditions before querying either table", async () => {
  for (const expectedVendor of ["previous-vendor", ""]) {
    for (const body of [contact, { category_id: categoryId }]) {
      const res = await patch(body, { expectedVendor });
      assert.equal(res.status, 409);
      assert.deepEqual(res.body, {
        success: false, error: { code: "CONFLICT", message: "Vendor session changed. Reload the profile." },
      });
      assert.deepEqual(res.calls, []);
    }
  }
});

test("PATCH matching Vendor precondition preserves session-derived ownership filters", async () => {
  for (const data of [contact, { district: "Kandy" }]) {
    const res = await patch(data, { expectedVendor: session.vendor_id, result: { data } });
    assert.equal(res.status, 200);
    const filters = res.calls.filter(([action]) => action === "eq");
    assert.deepEqual(filters, data.full_name
      ? [["eq", "user_id", session.user_id], ["eq", "auth_user_id", session.auth_user_id]]
      : [["eq", "vendor_id", session.vendor_id], ["eq", "user_id", session.user_id]]);
  }
});

for (const [name, options, status, code] of [
  ["missing session", { user: null }, 401, "UNAUTHENTICATED"],
  ["wrong role", { user: { ...session, roles: ["client"] } }, 403, "FORBIDDEN"],
  ["inactive account", { user: { ...session, account_status: "pending" } }, 403, "ACCOUNT_INACTIVE"],
  ["missing vendor", { user: { ...session, vendor_id: null } }, 404, "NOT_FOUND"],
  ["foreign origin", { origin: "https://other.example" }, 403, "FORBIDDEN"],
  ["non-JSON content", { type: "text/plain" }, 415, "BAD_REQUEST"],
  ["ownership query", { query: "?user_id=other" }, 400, "VALIDATION_ERROR"],
]) {
  test(`PATCH rejects ${name} without writing`, () =>
    rejectBeforeWrite(contact, options, status, code));
}

test("PATCH rejects malformed or missing JSON", async () => {
  for (const body of ["{", "", []]) {
    await rejectBeforeWrite(body, {}, 400, "INVALID_JSON");
  }
});

test("PATCH rejects unknown and protected fields even alongside valid changes", async () => {
  for (const field of [
    "extra", "user_id", "vendor_id", "auth_user_id", "account_status",
    "verification_status", "roles", "email", "phone", "profile_image", "age",
  ]) {
    await rejectBeforeWrite({ district: "Kandy", [field]: "other" }, {}, 400, "VALIDATION_ERROR");
  }
});

test("PATCH validates the complete update and rejects mixed table groups", async () => {
  for (const body of [
    {}, { ...contact, district: "Kandy" }, { full_name: " " }, { full_name: null },
    { full_name: "a".repeat(121) }, { business_name: "x" }, { business_name: 1 },
    { business_name: "x".repeat(121) }, { district: false }, { district: "x".repeat(81) },
    { description: [] }, { description: " " }, { description: "x".repeat(601) },
    { category_id: null }, { category_id: "invalid" },
  ]) {
    await rejectBeforeWrite(body, {}, 400, "VALIDATION_ERROR");
  }
});

test("PATCH requires a visible category before updating", async () => {
  const body = { category_id: categoryId };
  await rejectBeforeWrite(body, { category: { data: null } }, 400, "VALIDATION_ERROR");
  await rejectBeforeWrite(body, { category: { error: { code: "XX000" } } }, 500, "INTERNAL_ERROR");
});

test("PATCH updates only the authenticated contact name", async () => {
  const res = await patch({ full_name: " New Owner " }, {
    result: { data: { ...contact, email: session.email } },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.calls, [
    ["from", "users"], ["update", contact],
    ["eq", "user_id", session.user_id], ["eq", "auth_user_id", session.auth_user_id],
    ["select", ["full_name"]],
  ]);
  assert.deepEqual(res.body, { success: true, data: contact });
});

test("PATCH checks category and scopes one vendor update to both session IDs", async () => {
  const data = {
    business_name: "Studio", category_id: categoryId, district: "Kandy", description: "Events",
  };
  const res = await patch({ ...data, district: " Kandy " }, {
    category: { data: { category_id: categoryId } }, result: { data },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.calls, [
    ["from", "service_categories"], ["select", ["category_id"]], ["eq", "category_id", categoryId],
    ["from", "vendors"], ["update", data],
    ["eq", "vendor_id", session.vendor_id], ["eq", "user_id", session.user_id],
    ["select", Object.keys(data)],
  ]);
  assert.deepEqual(res.body, { success: true, data });
});

test("PATCH clears explicit nullable fields and preserves omitted fields", async () => {
  for (const data of [{ description: null }, { district: null }]) {
    const res = await patch(data, { result: { data } });
    assert.deepEqual(res.calls[1], ["update", data]);
    assert.deepEqual(res.body, { success: true, data });
  }
});

for (const [result, status, code] of [
  [{ data: null }, 404, "NOT_FOUND"],
  [{ error: { code: "42501" } }, 403, "FORBIDDEN"],
  [{ error: { code: "XX000", message: "private detail" } }, 500, "INTERNAL_ERROR"],
]) {
  test(`PATCH handles ${code} without exposing database details`, async () => {
    const res = await patch(contact, { result });
    assert.equal(res.status, status);
    assert.equal(res.body.error.code, code);
    assert.doesNotMatch(JSON.stringify(res.body), /private detail/);
  });
}

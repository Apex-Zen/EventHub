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
const session = {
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

async function request(user, result) {
  const calls = [];
  const query = {
    from(table) { calls.push(["from", table]); return this; },
    select(fields) { calls.push(["select", fields.split(/,\s*/)]); return this; },
    eq(column, value) { calls.push(["eq", column, value]); return this; },
    async maybeSingle() { return result; },
  };
  const dependencies = {
    "@/lib/server/errors": errors,
    "@/lib/server/response": response,
    "@/lib/supabase/server": { createServerSupabaseClient: async () => query },
  };
  const { requireRole } = load("lib/server/auth", dependencies);
  const { GET } = load("app/api/vendor/profile/route", {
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
  const res = await GET(new Request(url));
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

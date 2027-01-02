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
    order(field, options) {
      calls.push(["order", field, options.ascending]);
      return {
        ...pages.shift(),
        range(start, end) {
          calls.push(["range", start, end]);
          return this;
        },
      };
    },
  };
  const { GET } = load("app/api/vendor/categories/route", {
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
  const res = await GET();
  return { status: res.status, body: await res.json(), calls };
}

for (const [name, user, status, code] of [
  ["missing session", null, 401, "UNAUTHENTICATED"],
  ["wrong role", { ...session, roles: ["client"] }, 403, "FORBIDDEN"],
  ["inactive account", { ...session, account_status: "pending" }, 403, "ACCOUNT_INACTIVE"],
  ["missing vendor profile", { ...session, vendor_id: null }, 404, "NOT_FOUND"],
]) {
  test(`GET categories rejects ${name} before querying the catalog`, async () => {
    const res = await request(user);
    assert.equal(res.status, status);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, code);
    assert.deepEqual(res.calls, []);
  });
}

const categories = [
  { category_id: "a", category_name: "Audio" },
  { category_id: "b", category_name: "Lighting" },
];

test("GET categories requests alphabetical order and returns only approved fields", async () => {
  const data = categories.map((row) => ({ ...row, description: "extra" }));
  const res = await request(session, { data, count: data.length });
  assert.equal(res.status, 200);
  assert.deepEqual(res.calls, [
    ["from", "service_categories"],
    ["select", "category_id, category_name", "exact"],
    ["order", "category_name", true],
  ]);
  assert.deepEqual(res.body, { success: true, data: { categories } });
});

test("GET categories continues when Supabase caps the first result", async () => {
  const res = await request(session, ...categories.map((row) => ({ data: [row], count: 2 })));
  assert.deepEqual(res.calls.at(-1), ["range", 1, 1]);
  assert.deepEqual(res.body, { success: true, data: { categories } });
});

test("GET categories returns an empty array for an empty catalog", async () => {
  const res = await request(session, { data: [], count: 0 });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { success: true, data: { categories: [] } });
});

test("GET categories sanitizes database failures", async () => {
  const res = await request(session, { data: null, error: { message: "private detail" } });
  assert.equal(res.status, 500);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, "INTERNAL_ERROR");
  assert.doesNotMatch(JSON.stringify(res.body), /private detail/);
});

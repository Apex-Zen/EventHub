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
const manager = { user_id: "manager-user", roles: ["event_manager"], account_status: "active" };
const packageId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const origin = "https://eventhub.test";

function auth(user = manager) {
  const serverAuth = load("lib/server/auth", {
    "@/lib/server/errors": errors,
    "@/lib/supabase/server": {},
  });
  return {
    requireActiveRole: serverAuth.requireActiveRole,
    async requireAuth() {
      if (!user) throw new errors.AppError("Authentication required.", 401, "UNAUTHENTICATED");
      return user;
    },
  };
}

async function queue({ user = manager, result = { data: [], error: null } } = {}) {
  const calls = [];
  const route = load("app/api/manager/packages/route", {
    "@/lib/server/auth": auth(user),
    "@/lib/server/errors": errors,
    "@/lib/server/response": response,
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => ({
        async rpc(name) {
          calls.push(name);
          return result;
        },
      }),
    },
  });
  const res = await route.GET();
  return { status: res.status, body: await res.json(), calls };
}

async function decide({ action = "approve", remarks = null, user = manager, originHeader = origin, result = {
  data: [{
    package_id: packageId,
    package_status: action === "approve" ? "approved" : "rejected",
    review_action_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    reviewed_at: "2027-01-01T00:00:00Z",
  }],
  error: null,
} } = {}) {
  const calls = [];
  const route = load("app/api/manager/packages/[packageId]/review/route", {
    "@/lib/server/auth": auth(user),
    "@/lib/server/errors": errors,
    "@/lib/server/response": response,
    "@/lib/server/validation": validation,
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => ({
        async rpc(name, args) {
          calls.push([name, args]);
          return result;
        },
      }),
    },
  });
  const request = new Request(`${origin}/api/manager/packages/${packageId}/review`, {
    method: "POST",
    headers: { origin: originHeader, "content-type": "application/json" },
    body: JSON.stringify({ action, remarks }),
  });
  const res = await route.POST(request, { params: Promise.resolve({ packageId }) });
  return { status: res.status, body: await res.json(), calls };
}

test("package queue requires an active Manager and uses the database-backed queue", async () => {
  for (const [user, status] of [
    [null, 401],
    [{ ...manager, roles: ["client"] }, 403],
    [{ ...manager, account_status: "pending" }, 403],
  ]) {
    const result = await queue({ user });
    assert.equal(result.status, status);
    assert.deepEqual(result.calls, []);
  }

  const result = await queue({ result: { data: [{ package_id: packageId }], error: null } });
  assert.equal(result.status, 200);
  assert.deepEqual(result.calls, ["manager_package_queue"]);
  assert.deepEqual(result.body.data.packages, [{ package_id: packageId }]);
});

test("Manager approve and reject decisions go through the transactional database operation", async () => {
  for (const [action, remarks] of [
    ["approve", null],
    ["reject", "Missing event budget."],
  ]) {
    const result = await decide({ action, remarks });
    assert.equal(result.status, 200);
    assert.deepEqual(JSON.parse(JSON.stringify(result.calls)), [[
      "manager_review_package",
      { p_package_id: packageId, p_action: action, p_remarks: remarks },
    ]]);
  }
});

test("package review requires authorization, same-origin requests, and a rejection reason", async () => {
  for (const [options, status] of [
    [{ user: null }, 401],
    [{ user: { ...manager, roles: ["vendor"] } }, 403],
    [{ user: { ...manager, account_status: "pending" } }, 403],
    [{ originHeader: "https://attacker.test" }, 403],
    [{ action: "reject" }, 400],
  ]) {
    const result = await decide(options);
    assert.equal(result.status, status);
    assert.deepEqual(result.calls, []);
  }
});

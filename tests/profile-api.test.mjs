import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

function load(file, dependencies = {}) {
  const source = readFileSync(new URL("../" + file + ".ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    Response,
    require(name) {
      if (!(name in dependencies)) throw new Error(`Unexpected import: ${name}`);
      return dependencies[name];
    },
  });
  return exports;
}

const errors = load("lib/server/errors");
const response = load("lib/server/response", {
  "@/lib/server/errors": errors,
  "next/server": { NextResponse: Response },
});
const validation = load("lib/server/validation", {
  "@/lib/server/errors": errors,
});

function harness(options = {}) {
  const calls = [];
  let adminCalls = 0;
  const user = options.user ?? {
    user_id: "manager-user",
    roles: ["event_manager"],
    client_id: null,
  };
  const client = {
    from(table) {
      const query = {
        update(values) {
          calls.push(["update", table, values]);
          return query;
        },
        eq(column, value) {
          calls.push(["eq", table, column, value]);
          return query;
        },
        select(columns) {
          calls.push(["select", table, columns]);
          return query;
        },
        maybeSingle() {
          return Promise.resolve(
            options.userUpdate ?? { data: { user_id: user.user_id }, error: null },
          );
        },
        then(resolve, reject) {
          return Promise.resolve(options.clientUpdate ?? { error: null }).then(
            resolve,
            reject,
          );
        },
      };
      return query;
    },
  };
  const dependencies = {
    "@/lib/server/auth": {
      requireAuth: async () => user,
      requireAnyRole(actor, roles) {
        assert.equal(actor, user);
        if (!roles.some((role) => user.roles.includes(role))) {
          throw new errors.AppError("Forbidden.", 403, "FORBIDDEN");
        }
      },
    },
    "@/lib/server/errors": errors,
    "@/lib/server/response": response,
    "@/lib/server/validation": validation,
    "@/lib/supabase/admin": {
      createAdminSupabaseClient() {
        adminCalls += 1;
        throw new Error("Profile updates must not use the service-role client.");
      },
    },
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => client,
    },
  };
  const route = load("app/api/client/profile/route", dependencies);
  return {
    calls,
    get adminCalls() {
      return adminCalls;
    },
    async patch(body) {
      return route.PATCH(
        new Request("http://localhost:3000/api/client/profile", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
    },
  };
}

test("Manager profile update uses the authenticated RLS client and updates only their name and phone", async () => {
  const h = harness();
  const result = await h.patch({
    full_name: "Updated Manager",
    phone: "+94770000000",
  });

  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).data, { updated: true });
  assert.equal(
    JSON.stringify(h.calls),
    JSON.stringify([
      ["update", "users", { full_name: "Updated Manager", phone: "+94770000000" }],
      ["eq", "users", "user_id", "manager-user"],
      ["select", "users", "user_id"],
    ]),
  );
  assert.equal(h.adminCalls, 0);
});

test("Manager profile update reports when RLS applies to no profile row", async () => {
  const h = harness({ userUpdate: { data: null, error: null } });
  const result = await h.patch({ full_name: "Updated Manager" });

  assert.equal(result.status, 403);
  assert.equal((await result.json()).error.code, "FORBIDDEN");
  assert.equal(h.adminCalls, 0);
});

test("client-specific profile fields still update through the authenticated RLS client", async () => {
  const h = harness({
    user: {
      user_id: "client-user",
      roles: ["client"],
      client_id: "client-profile",
    },
  });
  const result = await h.patch({ district: "Colombo" });

  assert.equal(result.status, 200);
  assert.equal(
    JSON.stringify(h.calls),
    JSON.stringify([
      ["update", "clients", { district: "Colombo" }],
      ["eq", "clients", "client_id", "client-profile"],
      ["eq", "clients", "user_id", "client-user"],
    ]),
  );
  assert.equal(h.adminCalls, 0);
});

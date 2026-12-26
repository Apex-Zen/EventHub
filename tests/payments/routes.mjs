import { test } from "node:test";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";
// Replace only the two Supabase transports. Use actual validators and role guards.
const modules = {
  "@/lib/supabase/admin":
    "export const createAdminSupabaseClient=()=>globalThis.store",
  "@/lib/supabase/server":
    "export const createServerSupabaseClient=async()=>globalThis.session",
};
registerHooks({
  resolve(s, ctx, next) {
    if (Object.hasOwn(modules, s))
      return {
        shortCircuit: true,
        url: "data:text/javascript," + encodeURIComponent(modules[s]),
      };
    if (s.startsWith("@/"))
      return {
        shortCircuit: true,
        url: pathToFileURL(resolve(s.slice(2) + ".ts")).href,
      };
    if (s === "next/server") return next("next/server.js", ctx);
    if (["./gateway", "./receipt"].includes(s)) return next(s + ".ts", ctx);
    return next(s, ctx);
  },
});
const { endpoint } = await import("../../lib/server/payments/controller.ts");
const uid = crypto.randomUUID();
let role = "client",
  loggedIn = true;
globalThis.session = {
  auth: {
    getUser: async () => ({ data: { user: loggedIn ? { id: uid } : null } }),
  },
  rpc: async () => ({ data: false }),
  from(table) {
    const rows = {
      users: {
        user_id: uid,
        auth_user_id: uid,
        account_status: "active",
        full_name: "A B",
        email: "a@example.test",
      },
      clients: { client_id: uid },
      vendors: { vendor_id: uid },
      user_roles: [{ roles: { role_name: role } }],
    };
    return {
      select() {
        return this;
      },
      eq() {
        return this;
      },
      maybeSingle() {
        return { data: rows[table] };
      },
      then(cb) {
        cb({ data: rows[table] });
      },
    };
  },
};
const seen = [];
globalThis.store = {
  from(table) {
    return {
      select() {
        return this;
      },
      eq(k, v) {
        seen.push([table, k, v]);
        return this;
      },
      maybeSingle() {
        return { data: null };
      },
    };
  },
};
function request(op, scope, post) {
  const req = new Request("https://example.test/api", {
    method: post ? "POST" : "GET",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(post),
  });
  return endpoint(op, scope)(req, {
    params: Promise.resolve({ paymentId: uid, milestoneId: uid }),
  });
}
test("no session", async () => {
  loggedIn = false;
  assert.equal((await request("history", "payments")).status, 401);
  loggedIn = true;
});
test("client cannot use finance routes", async () =>
  assert.equal((await request("release", "admin", {})).status, 403));
test("owner filter on receipt", async () => {
  assert.equal((await request("receipt", "payments")).status, 404);
  assert.deepEqual(seen.at(-1), ["pay_history", "user_id", uid]);
});
test("reject submitted amount", async () =>
  assert.equal(
    (await request("deposit", "payments", { amount: 1 })).status,
    400,
  ));
test("manager requires specific permission", async () => {
  role = "event_manager";
  assert.equal((await request("release", "admin", {})).status, 403);
});
test("route inventory matches Postman collection", () => {
  const { item } = JSON.parse(
    readFileSync("docs/payments/EventHub.postman_collection.json", "utf8"),
  );
  for (const { request } of item) {
    const file =
      "app/" +
      request.url
        .replace("{{baseUrl}}/", "")
        .replace(/\{\{(\w+)\}\}/g, "[$1]") +
      "/route.ts";
    assert(
      readFileSync(file, "utf8").includes("export const " + request.method),
    );
  }
});

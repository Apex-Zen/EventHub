import { test } from "node:test";
import { registerHooks } from "node:module";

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
const { guestEndpoint } = await import("../../lib/server/guest-api.ts");

import { createHash } from "node:crypto";
const uid = crypto.randomUUID();
let loggedIn = false;
globalThis.session = {
  auth: {
    getUser: async () => ({ data: { user: loggedIn ? { id: uid } : null } }),
  },
  from(table) {
    const rows = {
      users: { user_id: uid, auth_user_id: uid, account_status: "active" },
      clients: { client_id: uid },
      user_roles: [{ roles: { role_name: "client" } }],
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
let last;
globalThis.store = {
  rpc: async (name, args) => {
    last = { name, args };
    return { data: {} };
  },
};
function request(op, data) {
  const req = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  return guestEndpoint(op)(req, { params: Promise.resolve({ eventId: uid }) });
}
test("guest API permissions and tokens", async () => {
  assert.equal((await request("issue", {})).status, 401);
  assert.equal((await request("read", { code: "bad" })).status, 400);
  loggedIn = true;
  assert.equal((await request("admit", {})).status, 403);
  const res = await request("issue", {
    gateId: uid,
    guest: "Example",
    closesAt: "2030-01-01T00:00:00Z",
    expiresAt: "2030-01-03T00:00:00Z",
  });
  assert.equal(res.status, 201);
  assert.match(res.headers.get("cache-control"), /no-store/);
  const {
    data: { code },
  } = await res.json();
  assert.equal(code.length, 32);
  const hash = createHash("sha256").update(code).digest("hex");
  assert.equal(last.args.args.digest, hash);
  assert(!JSON.stringify(last).includes(code));
  loggedIn = false;
  assert.equal(
    (await request("respond", { code, answer: "maybe" })).status,
    400,
  );
  assert.equal((await request("respond", { code, answer: "yes" })).status, 200);
  assert.equal(last.args.digest, hash);
  assert.equal(last.args.new_pass.length, 16);
});

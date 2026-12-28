import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const code = ts.transpileModule(fs.readFileSync(new URL("../lib/server/bootstrap-user.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText.replace('require("server-only");', "");
const bootstrapModule = { exports: {} };
vm.runInNewContext(code, {
  exports: bootstrapModule.exports,
  require(name) {
    if (name === "@/lib/supabase/admin") return { createAdminSupabaseClient: () => { throw new Error("Pass a test admin client"); } };
    throw new Error(`Unexpected import ${name}`);
  },
});
const { bootstrapAuthenticatedUser } = bootstrapModule.exports;

class AdminMock {
  constructor({ users = [], roles = ["client", "vendor", "event_manager"], userRoles = [], clients = [] } = {}) {
    this.users = structuredClone(users);
    this.roles = roles.map((role) => ({ role_id: role, role_name: role }));
    this.userRoles = structuredClone(userRoles);
    this.clients = structuredClone(clients);
    this.nextId = 1;
  }
  from(table) { return new Query(this, table); }
}

class Query {
  constructor(db, table) { this.db = db; this.table = table; this.action = "select"; this.filters = []; }
  select() { this.returning = true; return this; }
  eq(key, value) { this.filters.push((row) => row[key] === value); return this; }
  is(key, value) { this.filters.push((row) => row[key] === value); return this; }
  insert(row) { this.action = "insert"; this.payload = row; return this; }
  update(row) { this.action = "update"; this.payload = row; return this; }
  upsert(row, options = {}) { this.action = "upsert"; this.payload = row; this.options = options; return this; }
  single() { return this.run(true); }
  maybeSingle() { return this.run(false); }
  then(resolve, reject) { return this.run(false).then(resolve, reject); }
  async run(requireRow) {
    const rows = this.table === "user_roles" ? this.db.userRoles : this.db[this.table];
    if (this.action === "insert") {
      const row = { ...this.payload };
      if (this.table === "users") row.user_id = `user-${this.db.nextId++}`;
      rows.push(row);
      return { data: this.returning ? row : null, error: null };
    }
    const matches = rows.filter((row) => this.filters.every((filter) => filter(row)));
    if (this.action === "update") {
      for (const row of matches) Object.assign(row, this.payload);
      const data = matches[0] ?? null;
      return { data: requireRow ? data : data, error: null };
    }
    if (this.action === "upsert") {
      const keys = (this.options.onConflict ?? "").split(",");
      const duplicate = rows.some((row) => keys.length && keys.every((key) => row[key] === this.payload[key]));
      if (!duplicate) rows.push({ ...this.payload });
      return { data: null, error: null };
    }
    let data = matches;
    if (this.table === "user_roles") data = matches.map((link) => ({ roles: this.db.roles.find((role) => role.role_id === link.role_id) }));
    if (this.table === "users" && this.returning && data.length === 1) data = data[0];
    if (requireRow) return { data: Array.isArray(data) ? data[0] ?? null : data, error: null };
    if (this.table === "users" && this.returning) return { data: Array.isArray(data) ? data[0] ?? null : data, error: null };
    return { data, error: null };
  }
}

test("unconfirmed email cannot claim an unassociated provisioned Event Manager", async () => {
  const admin = new AdminMock({ users: [{ user_id: "manager-1", email: "manager@example.com", auth_user_id: null }] });
  await assert.rejects(
    bootstrapAuthenticatedUser({ id: "auth-1", email: "manager@example.com", user_metadata: { app_role: "client" } }, {}, admin),
    /Confirm your Supabase email/,
  );
  assert.equal(admin.users[0].auth_user_id, null);
  assert.equal(admin.userRoles.length, 0);
});

test("new users cannot request a privileged role", async () => {
  const admin = new AdminMock();
  await assert.rejects(
    bootstrapAuthenticatedUser({ id: "auth-2", email: "new@example.com" }, { role: "event_manager", fullName: "New User" }, admin),
    /No supported signup role/,
  );
  assert.equal(admin.users.length, 0);
  assert.equal(admin.userRoles.length, 0);
});

test("new users receive only the requested public Client role", async () => {
  const admin = new AdminMock();
  const result = await bootstrapAuthenticatedUser(
    { id: "auth-new-client", email: "new@example.com" },
    { role: "Client", fullName: "New User", phone: "+94712345678" },
    admin,
  );
  assert.equal(result.role, "client");
  assert.equal(admin.users.length, 1);
  assert.equal(admin.userRoles.length, 1);
  assert.equal(admin.userRoles[0].role_id, "client");
  assert.equal(admin.clients.length, 1);
});

test("verified provisioned manager links once and keeps the stored manager role", async () => {
  const admin = new AdminMock({
    users: [{ user_id: "manager-2", email: "manager@example.com", auth_user_id: null, full_name: "Existing Manager", account_status: "active" }],
    userRoles: [{ user_id: "manager-2", role_id: "event_manager" }],
  });
  const result = await bootstrapAuthenticatedUser({ id: "auth-3", email: "manager@example.com", email_confirmed_at: "verified", user_metadata: { app_role: "client" } }, {}, admin);
  assert.equal(result.role, "event_manager");
  assert.equal(admin.users[0].auth_user_id, "auth-3");
  assert.equal(admin.userRoles.length, 1);
  assert.equal(admin.clients.length, 0);
});

test("retry repairs a partial client bootstrap without duplicating records", async () => {
  const admin = new AdminMock({
    users: [{ user_id: "user-1", email: "client@example.com", auth_user_id: "auth-4", full_name: "Client User", account_status: "active" }],
  });
  const user = { id: "auth-4", email: "client@example.com", user_metadata: { app_role: "client" } };
  assert.equal((await bootstrapAuthenticatedUser(user, {}, admin)).role, "client");
  assert.equal((await bootstrapAuthenticatedUser(user, {}, admin)).role, "client");
  assert.equal(admin.users.length, 1);
  assert.equal(admin.userRoles.length, 1);
  assert.equal(admin.clients.length, 1);
});

test("email confirmation callback exchanges its code and routes a stored Event Manager", async () => {
  const routeSource = ts.transpileModule(fs.readFileSync(new URL("../app/auth/callback/route.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const calls = [];
  const routeModule = { exports: {} };
  vm.runInNewContext(routeSource, {
    exports: routeModule.exports,
    URL,
    require(name) {
      if (name === "next/server") return { NextResponse: { redirect: (url) => ({ redirectedTo: url.toString() }) } };
      if (name === "@/lib/server/bootstrap-user") return { bootstrapAuthenticatedUser: async () => ({ role: "event_manager" }) };
      if (name === "@/lib/supabase/server") return { createServerSupabaseClient: async () => ({ auth: {
        exchangeCodeForSession: async (code) => { calls.push(["exchange", code]); return { error: null }; },
        getUser: async () => ({ data: { user: { id: "manager-auth" } } }),
      } }) };
      throw new Error(`Unexpected callback import: ${name}`);
    },
  });
  const result = await routeModule.exports.GET(new Request("https://eventhub.test/auth/callback?code=confirmed-code"));
  assert.deepEqual(calls, [["exchange", "confirmed-code"]]);
  assert.equal(result.redirectedTo, "https://eventhub.test/admin/dashboard");
});

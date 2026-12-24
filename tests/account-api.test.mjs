import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
function harness() {
  const calls = [];
  const user = { id: "verified-id", email_confirmed_at: "2026-01-01" };
  const session = {
    user_id: "owner",
    roles: ["client"],
    client_id: "client-id",
    account_status: "active",
  };
  const auth = {
    getUser: async () => ({ data: { user } }),
    signUp: async (args) => {
      calls.push(args);
      return { data: { session: null }, error: null };
    },
    signInWithPassword: async () => ({ error: null }),
    signOut: async (args) => {
      calls.push(args);
      return { error: null };
    },
    verifyOtp: async (args) => {
      calls.push(args);
      return { data: { user }, error: null };
    },
    updateUser: async (args) => {
      calls.push(args);
      return { error: null };
    },
    signInWithOAuth: async (args) => {
      calls.push(args);
      return { data: { url: "https://accounts.example/auth" }, error: null };
    },
    exchangeCodeForSession: async (code) => {
      calls.push(code);
      return { error: null };
    },
  };
  const rpc = async (fn, args) => {
    calls.push({ fn, args });
    return { data: { events: [] }, error: null };
  };
  const mocks = {
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => ({ auth, rpc }),
    },
    "@/lib/supabase/admin": { createAdminSupabaseClient: () => ({ rpc }) },
    "./auth": {
      getSessionUser: async () => session,
      requireAuth: async () => session,
      requireRole: (s, r) => {
        if (!s.roles.includes(r))
          throw new (load("./errors").AppError)("Denied", 403, "FORBIDDEN");
      },
    },
  };
  function load(name) {
    if (mocks[name]) return mocks[name];
    if (!name.startsWith("./") && !name.startsWith("@/lib/server/"))
      return require(name);
    const file = name.split("/").at(-1);
    const source = fs.readFileSync(
      new URL("../lib/server/" + file + ".ts", import.meta.url),
      "utf8",
    );
    const js = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    const out = {};
    mocks["./" + file] = mocks["@/lib/server/" + file] = out;
    new Function("require", "exports", "process", js)(load, out, {
      env: { VENDOR_EVIDENCE_KEY: "ab".repeat(32) },
    });
    return out;
  }
  return {
    api: load("./account"),
    dashboard: load("./dashboard").dashboard,
    session,
    calls,
    auth,
  };
}
const post = (body, origin = "http://localhost:3000") =>
  new Request(origin, {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const get = new Request("http://localhost:3000");
const credentials = { email: "User@Example.org", password: "SafePass123" };
const vendor = {
  role: "Vendor",
  acceptedVendorTerms: true,
  firstName: "A",
  lastName: "B",
  phoneNumber: "+94771234567",
  serviceCategory: "Photography",
  businessRegistrationNumber: "private-brn",
  nicNumber: "private-nic",
};

test("auth rejects cross-origin requests and weak passwords before calling Supabase", async () => {
  const { api, calls } = harness();
  assert.equal(
    (await api.login(post(credentials, "https://elsewhere.example"))).status,
    403,
  );
  assert.equal(
    (await api.signup(post({ ...credentials, password: "short" }))).status,
    400,
  );
  assert.equal(calls.length, 0);
  assert.equal(
    (await api.signup(post({ ...credentials, role: "event_manager" }))).status,
    202,
  );
  assert.deepEqual(calls, [{ ...credentials, email: "user@example.org" }]);
});

test("verified principal owns encrypted vendor evidence; privileged roles and malformed documents fail", async () => {
  const { api, calls } = harness();
  assert.equal(
    (await api.onboard(post({ ...vendor, role: "office_staff" }))).status,
    400,
  );
  assert.equal(
    (
      await api.onboard(
        post({ ...vendor, identityDocument: { dataBase64: "YQ==" } }),
      )
    ).status,
    400,
  );
  assert.equal(
    (await api.onboard(post({ ...vendor, p_uid: "other" }))).status,
    200,
  );
  assert.equal(calls[0].args.p_uid, "verified-id");
  assert.equal(calls[0].args.p_category, "Photography & Videography");
  assert.ok(!JSON.stringify(calls).includes("private-"));
});

test("Google uses a fixed callback and role redirect even with an external next URL", async () => {
  const { api, session, calls } = harness();
  assert.equal((await api.google(get)).status, 303);
  assert.equal(calls[0].provider, "google");
  assert.equal(
    calls[0].options.redirectTo,
    "http://localhost:3000/api/auth/callback",
  );
  const req = new Request(
    "https://untrusted.example/?code=ok&next=https://elsewhere.example",
  );
  assert.equal(
    (await api.callback(req)).headers.get("location"),
    "http://localhost:3000/client/dashboard",
  );
  session.roles = ["vendor"];
  session.vendor_id = "vendor-id";
  assert.equal(
    (await api.callback(req)).headers.get("location"),
    "http://localhost:3000/vendor/dashboard",
  );
  session.account_status = "suspended";
  assert.equal(
    (await api.callback(req)).headers.get("location"),
    "http://localhost:3000/login?error=account",
  );
  assert.deepEqual(calls.at(-1), { scope: "local" });
});

test("dashboard access comes from session and role, never caller-supplied ids", async () => {
  const { dashboard, calls } = harness();
  assert.equal((await dashboard("vendor")(get)).status, 403);
  assert.equal(
    (
      await dashboard("client")(
        new Request("http://localhost/?client_id=other"),
      )
    ).status,
    200,
  );
  assert.deepEqual(calls, [
    { fn: "account_dashboard", args: { p_role: "client" } },
  ]);
});

test("password recovery verifies OTP before changing password and signs out globally", async () => {
  const { api, calls, auth } = harness();
  const body = post({ ...credentials, code: "123456" });
  assert.equal((await api.reset(body)).status, 200);
  assert.equal(calls[0].type, "recovery");
  assert.deepEqual(calls[1], { password: credentials.password });
  assert.deepEqual(calls[2], { scope: "global" });
  auth.verifyOtp = async () => ({ error: { status: 400 } });
  assert.equal(
    (await api.reset(post({ ...credentials, code: "000000" }))).status,
    400,
  );
  assert.equal(calls.length, 3);
});

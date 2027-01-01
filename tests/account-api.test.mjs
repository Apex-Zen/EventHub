import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
function harness(sms = false) {
  const calls = [];
  let authStateListener;
  const user = {
    email: "test@example.org",
    id: "verified-id",
    email_confirmed_at: "2026-01-01",
  };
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
      return { data: { user, session: {} }, error: null };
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
      if (auth.passwordRecovery)
        authStateListener?.("PASSWORD_RECOVERY", { user });
      return { error: null };
    },
    onAuthStateChange: (listener) => {
      authStateListener = listener;
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              authStateListener = null;
            },
          },
        },
      };
    },
    passwordRecovery: false,
  };
  const rpc = async (fn, args) => {
    calls.push({ fn, args });
    return { data: { events: [] }, error: null };
  };
  const serverClient = { auth, rpc };
  let lastSessionClient;
  const jar = new Map();
  const mocks = {
    "next/headers": {
      cookies: async () => ({
        get: (key) => jar.get(key),
        set: (key, value) => jar.set(key, { value }),
      }),
    },
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => serverClient,
      createRecoveryClient: async () => ({ auth }),
    },
    "@/lib/supabase/admin": { createAdminSupabaseClient: () => ({ rpc }) },
    "./auth": {
      getSessionUser: async (client) => {
        lastSessionClient = client;
        return session.unenrolled ? null : session;
      },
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
      env: {
        SMS_RECOVERY_ENABLED: String(sms),
        VENDOR_EVIDENCE_KEY: "ab".repeat(32),
      },
    });
    return out;
  }
  return {
    jar,
    api: load("./account"),
    dashboard: load("./dashboard").dashboard,
    session,
    calls,
    auth,
    serverClient,
    getLastSessionClient: () => lastSessionClient,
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
  assert.deepEqual(calls, [
    {
      ...credentials,
      email: "user@example.org",
      options: { emailRedirectTo: "http://localhost:3000/api/auth/callback" },
    },
  ]);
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

test("active Event Manager login reuses its authenticated client for profile resolution", async () => {
  const { api, session, calls, serverClient, getLastSessionClient } = harness();
  session.roles = ["event_manager"];
  session.client_id = null;

  const login = await api.login(post(credentials));
  assert.equal(login.status, 200);
  assert.equal((await login.json()).data.redirectTo, "/admin/dashboard");
  assert.equal(calls.some((call) => call?.scope === "local"), false);
  assert.equal(getLastSessionClient(), serverClient);

  assert.equal(
    (await api.callback(new Request("http://localhost:3000/api/auth/callback?code=ok")))
      .headers.get("location"),
    "http://localhost:3000/admin/dashboard",
  );
  assert.equal(calls.some((call) => call?.scope === "local"), false);

  const me = await api.me(get);
  assert.equal(me.status, 200);
  assert.equal((await me.json()).data.redirectTo, "/admin/dashboard");
});

test("inactive Event Manager login is rejected and the local session is cleared", async () => {
  const { api, session, calls } = harness();
  session.roles = ["event_manager"];
  session.client_id = null;
  session.account_status = "pending";

  const login = await api.login(post(credentials));
  assert.equal(login.status, 403);
  assert.deepEqual(calls.at(-1), { scope: "local" });
  assert.equal(
    (await api.callback(new Request("http://localhost:3000/api/auth/callback?code=ok")))
      .headers.get("location"),
    "http://localhost:3000/login?error=account",
  );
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

test("Google first login, rejected session changes, cancelled consent and logout", async () => {
  const { api, session, calls, auth } = harness();
  session.unenrolled = true;
  const callback = new Request(
    "http://localhost:3000/api/auth/callback?code=test",
  );
  assert.equal(
    (await api.callback(callback)).headers.get("location"),
    "http://localhost:3000/signup?onboarding=1",
  );
  assert.equal(
    (await api.onboard(post({ ...vendor, expectedEmail: "other@example.org" })))
      .status,
    409,
  );
  assert.equal(calls.length, 1);
  auth.exchangeCodeForSession = async () => ({ error: { status: 400 } });
  assert.equal(
    (await api.callback(callback)).headers.get("location"),
    "http://localhost:3000/login?error=google",
  );
  assert.equal((await api.logout(post({}))).status, 200);
  assert.deepEqual(calls.at(-1), { scope: "local" });
});

test("password recovery callback opens the reset form instead of signing in", async () => {
  const { api, auth } = harness();
  auth.passwordRecovery = true;
  const response = await api.callback(
    new Request("http://localhost:3000/api/auth/callback?code=recovery"),
  );
  assert.equal(
    response.headers.get("location"),
    "http://localhost:3000/reset-password?link=1",
  );
});

test("recovery hides account existence and reports rate limits", async () => {
  const { auth, api } = harness();
  const body = { email: "test@example.org" };
  auth.resetPasswordForEmail = async () => ({ error: { status: 400 } });
  const unknown = await api.forgot(post(body));
  auth.resetPasswordForEmail = async () => ({ error: null });
  const known = await api.forgot(post(body));
  assert.equal(known.status, 202);
  assert.equal(unknown.status, known.status);
  assert.deepEqual(await unknown.json(), await known.json());
  auth.resetPasswordForEmail = async () => ({ error: { status: 429 } });
  assert.equal((await api.forgot(post(body))).status, 429);
});

test("weak or mismatched passwords never consume a code and missing sessions cannot reset", async () => {
  const { auth, api, calls } = harness();
  const body = { ...credentials, code: "123456" };
  for (const bad of [
    { password: "short" },
    { confirmPassword: "different" },
    { code: "invalid" },
  ]) {
    assert.equal((await api.reset(post({ ...body, ...bad }))).status, 400);
  }
  auth.verifyOtp = async () => ({
    data: { user: {}, session: null },
    error: null,
  });
  assert.equal((await api.reset(post(body))).status, 401);
  assert.deepEqual(calls, []);
});

test("SMS is opt-in, cannot register users and requires a matching confirmed phone", async () => {
  const target = { method: "sms", phone: "+94 77 123 4567" };
  assert.equal((await harness().api.forgot(post(target))).status, 400);
  const { api, auth, calls } = harness(true);
  auth.signInWithOtp = async (args) => {
    assert.deepEqual(args, {
      phone: "+94771234567",
      options: { shouldCreateUser: false },
    });
    return { error: null };
  };
  assert.equal((await api.forgot(post(target))).status, 202);
  const reset = () =>
    api.reset(
      post({ ...target, code: "123456", password: credentials.password }),
    );
  assert.equal((await reset()).status, 403);
  assert.ok(!calls.some((c) => c.password));
  auth.verifyOtp = async (args) => {
    assert.equal(args.type, "sms");
    return {
      data: {
        session: {},
        user: { phone: "94771234567", phone_confirmed_at: "2026-01-01" },
      },
      error: null,
    };
  };
  assert.equal((await reset()).status, 200);
  assert.deepEqual(calls.at(-2), { password: credentials.password });
});

test("a refused password change still revokes the recovery session", async () => {
  const { auth, api, calls } = harness();
  auth.updateUser = async () => ({ error: { status: 422 } });
  assert.equal(
    (await api.reset(post({ ...credentials, code: "123456" }))).status,
    400,
  );
  assert.deepEqual(calls.at(-1), { scope: "global" });
});

test("default recovery link clears the URL and can only be submitted once", async () => {
  const { api, auth, jar, calls } = harness();
  auth.resetPasswordForEmail = async (email, options) => {
    assert.equal(options.redirectTo, "http://localhost:3000/api/auth/recovery");
    return { error: null };
  };
  assert.equal(
    (await api.forgot(post({ email: credentials.email }))).status,
    202,
  );
  const response = api.recovery(
    new Request(
      "http://localhost:3000/api/auth/recovery?code=sample&sb_flow_id=12345678",
    ),
  );
  assert.equal(
    response.headers.get("location"),
    "http://localhost:3000/reset-password?link=1",
  );
  const cookie = response.cookies.get("eventhub_reset");
  assert.ok(cookie.httpOnly);
  assert.equal(cookie.path, "/api/auth/reset");
  jar.set("eventhub_reset", cookie);
  auth.exchangeCodeForSession = async (code, opts) => {
    assert.equal(code, "sample");
    assert.equal(opts.flowId, "12345678");
    return { data: { session: {}, user: {} }, error: null };
  };
  const submit = () =>
    api.reset(post({ fromLink: true, password: credentials.password }));
  assert.equal((await submit()).status, 200);
  assert.equal((await submit()).status, 401);
  assert.deepEqual(calls, [
    { password: credentials.password },
    { scope: "global" },
  ]);
});

test("recovery callback marks its verified session before allowing password change", async () => {
  const { api, calls, auth, jar } = harness();
  auth.passwordRecovery = true;
  const callback = await api.callback(
    new Request(
      "http://localhost:3000/api/auth/callback?code=recovery&type=recovery",
    ),
  );
  const resetCookie = callback.cookies.get("eventhub_reset");
  assert.equal(resetCookie.value, "session");
  assert.equal(resetCookie.path, "/api/auth/reset");
  jar.set("eventhub_reset", resetCookie);
  assert.equal(
    (await api.reset(post({ fromLink: true, password: credentials.password })))
      .status,
    200,
  );
  assert.deepEqual(calls, [
    "recovery",
    { password: credentials.password },
    { scope: "global" },
  ]);
});

test("an ordinary signed-in session cannot authorize a recovery password reset", async () => {
  const { api, calls } = harness();
  const response = await api.reset(
    post({ fromLink: true, password: credentials.password }),
  );
  assert.equal(response.status, 401);
  assert.deepEqual(calls, []);
});

test("expired links cannot update passwords", async () => {
  const { api, auth, jar, calls } = harness();
  const response = api.recovery(
    new Request("http://localhost:3000/api/auth/recovery?error=expired"),
  );
  assert.match(
    response.headers.get("location"),
    /forgot-password\?error=expired/,
  );
  jar.set("eventhub_reset", { value: "expired." });
  auth.exchangeCodeForSession = async () => ({ error: { status: 400 } });
  assert.equal(
    (await api.reset(post({ fromLink: true, password: credentials.password })))
      .status,
    400,
  );
  assert.equal(calls.length, 0);
});
test("unconfirmed email can request another confirmation at a fixed callback", async () => {
  const { api, auth } = harness();
  auth.signInWithPassword = async () => ({
    error: { status: 400, code: "email_not_confirmed" },
  });
  assert.equal((await api.login(post(credentials))).status, 202);
  auth.resend = async (args) => {
    assert.deepEqual(args, {
      email: "user@example.org",
      type: "signup",
      options: { emailRedirectTo: "http://localhost:3000/api/auth/callback" },
    });
    return { error: null };
  };
  assert.equal(
    (await api.resend(post({ email: credentials.email }))).status,
    202,
  );
});
test("recovery stores PKCE between requests but never writes a session cookie", async () => {
  const jar = new Map();
  const source = fs.readFileSync(
    new URL("../lib/supabase/server.ts", import.meta.url),
    "utf8",
  );
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const out = {};
  const sdk = require("@supabase/supabase-js");
  let challenge;
  const mocks = {
    "next/headers": {
      cookies: async () => ({
        get: (key) => jar.get(key),
        set: (key, value, options) => {
          if (value) jar.set(key, { value, options });
          else jar.delete(key);
        },
      }),
    },
    "@/lib/supabase/env": {
      getSupabaseUrl: () => "https://project.example",
      getSupabasePublishableKey: () => "test",
    },
    "@supabase/supabase-js": {
      createClient: (url, key, options) =>
        sdk.createClient(url, key, {
          ...options,
          global: {
            fetch: async (url, init) => {
              const body = JSON.parse(init.body);
              if (String(url).includes("/recover")) {
                challenge = body.code_challenge;
                return Response.json({});
              }
              assert.match(String(url), /token/);
              assert.ok(body.code_verifier);
              return Response.json({
                access_token: "transient",
                refresh_token: "temporary",
                expires_in: 3600,
                token_type: "bearer",
                user: { id: "example" },
              });
            },
          },
        }),
    },
  };
  new Function("require", "exports", js)(
    (name) => mocks[name] ?? require(name),
    out,
  );
  const a = await out.createRecoveryClient();
  assert.equal(
    (
      await a.auth.resetPasswordForEmail(credentials.email, {
        redirectTo: "https://app.example/api/auth/recovery",
      })
    ).error,
    null,
  );
  assert.ok(challenge);
  for (const item of jar.values()) assert.ok(item.options.httpOnly);
  const b = await out.createRecoveryClient();
  const result = await b.auth.exchangeCodeForSession("sample");
  assert.equal(result.error, null);
  assert.ok(result.data.session);
  for (const key of jar.keys()) assert.match(key, /-code-verifier$/);
  const c = await out.createRecoveryClient();
  assert.equal((await c.auth.getSession()).data.session, null);
});

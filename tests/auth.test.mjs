import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";
import { webcrypto } from "node:crypto";

const root = fileURLToPath(new URL("../", import.meta.url));
const event = { preventDefault() {} };
const storedAccount = {
  role: "Client", fullName: "Test User", email: "one@example.com",
  passwordSalt: "ab".repeat(16), passwordHash: "cd".repeat(32), isVerified: true,
};

function compile(file) {
  return ts.transpileModule(fs.readFileSync(root + file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
}

function authHarness({ role = "client", session = true, loginError = null, signupError = null } = {}) {
  const calls = [];
  const supabase = {
    auth: {
      async getUser() { return { data: { user: null } }; },
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
      async signInWithPassword(input) { calls.push(["login", input]); return { error: loginError }; },
      async signUp(input) {
        calls.push(["signup", input]);
        return { data: { session: session ? {} : null, user: { id: "auth-user", email: input.email } }, error: signupError };
      },
      async resetPasswordForEmail(email, options) { calls.push(["reset-request", email, options]); return { error: null }; },
      async updateUser(input) { calls.push(["password-update", input]); return { error: null }; },
      async signOut() { calls.push(["logout"]); return { error: null }; },
    },
  };
  const slots = [];
  let cursor = 0;
  const React = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], (next) => { slots[index] = typeof next === "function" ? next(slots[index]) : next; }];
    },
    useEffect() {},
  };
  const hook = {};
  vm.runInNewContext(compile("hooks/useAuthFlow.ts"), {
    exports: hook,
    require(name) {
      if (name === "react") return React;
      if (name === "@/lib/supabase/client") return { createBrowserSupabaseClient: () => supabase };
      if (name === "@/lib/auth") return { validateIdentityDocument: (file) => ["jpg", "jpeg", "png", "pdf"].includes(file.name.split(".").pop()?.toLowerCase()) && file.size <= 5 * 1024 * 1024 ? null : "Upload a valid ID document." };
      throw new Error(`Unexpected hook import: ${name}`);
    },
    fetch: async (_url, request) => {
      calls.push(["bootstrap", JSON.parse(request.body)]);
      return { ok: true, json: async () => ({ user: { role, full_name: "Test User", email: "test@example.com" } }) };
    },
    window: { location: { origin: "https://eventhub.test", search: "" } },
    URLSearchParams,
    Error,
  });
  const render = (options = { initialMode: "login", initialShowLanding: false }) => { cursor = 0; return hook.useAuthFlow(options); };
  return { calls, render };
}

function legacyAccountStore(initial = []) {
  const values = new Map([["eventhub.demo.accounts", JSON.stringify(initial)]]);
  const localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  let tail = Promise.resolve();
  const navigator = { locks: { request: (_key, callback) => { const result = tail.then(callback); tail = result.catch(() => {}); return result; } } };
  const service = {};
  vm.runInNewContext(compile("lib/auth.ts"), {
    exports: service, window: { localStorage, crypto: webcrypto }, navigator,
    TextEncoder, Uint8Array, Uint32Array, Date, Set,
  });
  return { service, values };
}

test("legacy account data validators still reject malformed saved records", () => {
  const store = legacyAccountStore();
  for (const raw of ["", "{", "{}", "[null]", "[{}]"]) {
    store.values.set("eventhub.demo.accounts", raw);
    assert.throws(() => store.service.readAccounts(), /Saved accounts could not be read/);
  }
});

test("concurrent legacy account-store writes remain serialized", async () => {
  const store = legacyAccountStore();
  await Promise.all([
    store.service.updateAccounts((records) => [...records, storedAccount]),
    store.service.updateAccounts((records) => [...records, { ...storedAccount, email: "two@example.com" }]),
  ]);
  assert.equal(store.service.readAccounts().length, 2);
});

test("login uses Supabase Auth and routes an existing Event Manager to its dashboard", async () => {
  const h = authHarness({ role: "event_manager" });
  let flow = h.render();
  flow.accountForm.actions.setEmail("manager@example.com");
  flow.accountForm.actions.setPassword("Strong123");
  flow = h.render();
  await flow.accountForm.actions.handleSubmit(event);
  flow = h.render();
  assert.equal(JSON.stringify(h.calls[0]), JSON.stringify(["login", { email: "manager@example.com", password: "Strong123" }]));
  assert.equal(flow.dashboardPath, "/admin/dashboard");
  assert.equal(flow.activeAccount.fullName, "Test User");
});

test("unconfirmed login failures are reported without creating an app session", async () => {
  const h = authHarness({ loginError: new Error("Email not confirmed") });
  let flow = h.render();
  flow.accountForm.actions.setEmail("manager@example.com");
  flow.accountForm.actions.setPassword("Strong123");
  flow = h.render();
  await flow.accountForm.actions.handleSubmit(event);
  flow = h.render();
  assert.match(flow.accountForm.values.error, /Email not confirmed/);
  assert.equal(flow.activeAccount, null);
  assert.equal(h.calls.filter(([name]) => name === "bootstrap").length, 0);
});

test("vendor login uses the authenticated account role without a role picker", async () => {
  const h = authHarness({ role: "vendor" });
  let flow = h.render();
  flow.accountForm.actions.setEmail("vendor@example.com");
  flow.accountForm.actions.setPassword("Strong123");
  flow = h.render();
  await flow.accountForm.actions.handleSubmit(event);
  flow = h.render();
  assert.equal(flow.dashboardPath, "/vendor/dashboard");
  assert.equal(flow.role, "Vendor");
});

test("signup sends the confirmation callback and bootstraps only after Supabase returns a session", async () => {
  const h = authHarness({ role: "client", session: true });
  let flow = h.render({ initialMode: "signup", initialShowLanding: false });
  flow.accountForm.actions.setFirstName("New");
  flow.accountForm.actions.setLastName("Person");
  flow.accountForm.actions.setEmail("new@example.com");
  flow.accountForm.actions.setPhoneNumber("+94712345678");
  flow.accountForm.actions.setAcceptedClientTerms(true);
  flow.accountForm.actions.setPassword("Strong123");
  flow.accountForm.actions.setConfirmPassword("Strong123");
  flow = h.render({ initialMode: "signup", initialShowLanding: false });
  await flow.accountForm.actions.handleSubmit(event);
  assert.equal(h.calls[0][0], "signup");
  assert.equal(h.calls[0][1].options.emailRedirectTo, "https://eventhub.test/auth/callback");
  assert.equal(h.calls[0][1].options.data.app_role, "client");
  assert.equal(h.calls[0][1].options.data.phone, "+94712345678");
  assert.equal(h.calls[1][0], "bootstrap");
  assert.equal(h.calls[1][1].fullName, "New Person");
  assert.equal(h.calls[1][1].phone, "+94712345678");
});

test("confirmed-email signup shows a confirmation notice until Supabase creates a session", async () => {
  const h = authHarness({ session: false });
  let flow = h.render({ initialMode: "signup", initialShowLanding: false });
  flow.accountForm.actions.setFirstName("New");
  flow.accountForm.actions.setLastName("Person");
  flow.accountForm.actions.setEmail("new@example.com");
  flow.accountForm.actions.setPhoneNumber("+94712345678");
  flow.accountForm.actions.setAcceptedClientTerms(true);
  flow.accountForm.actions.setPassword("Strong123");
  flow.accountForm.actions.setConfirmPassword("Strong123");
  flow = h.render({ initialMode: "signup", initialShowLanding: false });
  await flow.accountForm.actions.handleSubmit(event);
  assert.equal(h.calls.filter(([name]) => name === "bootstrap").length, 0);
  assert.match(h.render({ initialMode: "signup", initialShowLanding: false }).accountForm.values.notice, /Check your email/);
});

test("signup validates client name, phone, and terms before calling Supabase", async () => {
  const h = authHarness();
  let flow = h.render({ initialMode: "signup", initialShowLanding: false });
  flow.accountForm.actions.setFirstName("   ");
  flow.accountForm.actions.setLastName(" ");
  flow.accountForm.actions.setEmail("new@example.com");
  flow.accountForm.actions.setPhoneNumber("+94712345678");
  flow = h.render({ initialMode: "signup", initialShowLanding: false });
  await flow.accountForm.actions.handleSubmit(event);
  assert.match(h.render({ initialMode: "signup", initialShowLanding: false }).accountForm.values.error, /full name/);
  assert.equal(h.calls.length, 0);
});

test("client signup requires a phone number and accepted terms", async () => {
  const h = authHarness();
  let flow = h.render({ initialMode: "signup", initialShowLanding: false });
  flow.accountForm.actions.setFirstName("New");
  flow.accountForm.actions.setLastName("Person");
  flow.accountForm.actions.setEmail("new@example.com");
  flow.accountForm.actions.setPassword("Strong123");
  flow.accountForm.actions.setConfirmPassword("Strong123");
  flow = h.render({ initialMode: "signup", initialShowLanding: false });
  await flow.accountForm.actions.handleSubmit(event);
  assert.match(h.render({ initialMode: "signup", initialShowLanding: false }).accountForm.values.error, /phone number/);
  assert.equal(h.calls.length, 0);
});

test("signup rejects duplicate addresses returned by Supabase Auth", async () => {
  const h = authHarness({ signupError: new Error("User already registered") });
  let flow = h.render({ initialMode: "signup", initialShowLanding: false });
  flow.accountForm.actions.setFirstName("New");
  flow.accountForm.actions.setLastName("Person");
  flow.accountForm.actions.setEmail("existing@example.com");
  flow.accountForm.actions.setPhoneNumber("+94712345678");
  flow.accountForm.actions.setAcceptedClientTerms(true);
  flow.accountForm.actions.setPassword("Strong123");
  flow.accountForm.actions.setConfirmPassword("Strong123");
  flow = h.render({ initialMode: "signup", initialShowLanding: false });
  await flow.accountForm.actions.handleSubmit(event);
  assert.match(h.render({ initialMode: "signup", initialShowLanding: false }).accountForm.values.error, /already registered/);
  assert.equal(h.calls.filter(([name]) => name === "bootstrap").length, 0);
});

test("vendor signup rejects an invalid identity document", async () => {
  const h = authHarness();
  let flow = h.render({ initialMode: "signup", initialRole: "Vendor", initialShowLanding: false });
  flow.vendorFields.actions.setFirstName("New");
  flow.vendorFields.actions.setLastName("Vendor");
  flow.vendorFields.actions.setEmail("vendor@example.com");
  flow.vendorFields.actions.setPhoneNumber("+94712345678");
  flow.vendorFields.actions.setServiceCategory("Photography");
  flow.vendorFields.actions.setBusinessRegistrationNumber("BRN-1");
  flow.vendorFields.actions.setIdentityDocument({ name: "identity.exe", size: 4 });
  flow.accountForm.actions.setAcceptedVendorTerms(true);
  flow.accountForm.actions.setPassword("Strong123");
  flow.accountForm.actions.setConfirmPassword("Strong123");
  flow = h.render({ initialMode: "signup", initialRole: "Vendor", initialShowLanding: false });
  await flow.accountForm.actions.handleSubmit(event);
  assert.match(h.render({ initialMode: "signup", initialRole: "Vendor", initialShowLanding: false }).accountForm.values.error, /valid ID document/);
  assert.equal(h.calls.length, 0);
});

test("vendor signup requires an NIC number or identity document", async () => {
  const h = authHarness();
  let flow = h.render({ initialMode: "signup", initialRole: "Vendor", initialShowLanding: false });
  flow.vendorFields.actions.setFirstName("New");
  flow.vendorFields.actions.setLastName("Vendor");
  flow.vendorFields.actions.setEmail("vendor@example.com");
  flow.vendorFields.actions.setPhoneNumber("+94712345678");
  flow.vendorFields.actions.setServiceCategory("Photography");
  flow.vendorFields.actions.setBusinessRegistrationNumber("BRN-1");
  flow.accountForm.actions.setAcceptedVendorTerms(true);
  flow.accountForm.actions.setPassword("Strong123");
  flow.accountForm.actions.setConfirmPassword("Strong123");
  flow = h.render({ initialMode: "signup", initialRole: "Vendor", initialShowLanding: false });
  await flow.accountForm.actions.handleSubmit(event);
  assert.match(h.render({ initialMode: "signup", initialRole: "Vendor", initialShowLanding: false }).accountForm.values.error, /vendor details/);
  assert.equal(h.calls.length, 0);
});

test("password recovery requests a Supabase link and updates the password through Auth", async () => {
  const h = authHarness();
  let flow = h.render();
  flow.forgotPasswordForm.actions.setResetIdentifier("person@example.com");
  flow = h.render();
  await flow.forgotPasswordForm.actions.handleForgotPassword(event);
  assert.equal(h.calls[0][0], "reset-request");
  assert.equal(h.calls[0][2].redirectTo, "https://eventhub.test/login?type=recovery");
  flow = h.render();
  flow.resetPasswordForm.actions.setResetPassword("NewStrong123");
  flow.resetPasswordForm.actions.setConfirmResetPassword("NewStrong123");
  flow = h.render();
  await flow.resetPasswordForm.actions.handleResetPassword(event);
  assert.equal(JSON.stringify(h.calls.find(([name]) => name === "password-update")), JSON.stringify(["password-update", { password: "NewStrong123" }]));
  flow = h.render();
  assert.equal(flow.resetPasswordForm.values.resetPassword, "");
  assert.equal(flow.resetPasswordForm.values.confirmResetPassword, "");
});

test("changing password recovery method clears the prior identifier", () => {
  const h = authHarness();
  let flow = h.render();
  flow.forgotPasswordForm.actions.setResetIdentifier("person@example.com");
  flow = h.render();
  flow.forgotPasswordForm.actions.changeResetMethod("sms");
  assert.equal(h.render().forgotPasswordForm.values.resetIdentifier, "");
});

test("logout calls Supabase signOut", async () => {
  const h = authHarness();
  await h.render().handleLogout();
  assert.deepEqual(h.calls.at(-1), ["logout"]);
});

test("recovery tabs retain keyboard navigation and linked panels", async () => {
  const runtime = await import("react/jsx-runtime");
  const formModule = {};
  const focused = [];
  vm.runInNewContext(compile("components/auth-landing/auth/ForgotPasswordForm.tsx"), {
    exports: formModule,
    require(name) {
      if (name === "react/jsx-runtime") return runtime;
      if (name === "react") return { useRef: (value) => ({ current: value }) };
      if (name === "@/components/auth-landing/TextField") return { default: () => null };
      if (name === "@/components/auth-landing/FormAlert") return { default: () => null };
      throw new Error(`Unexpected form import: ${name}`);
    },
  });
  const selected = [];
  const tree = formModule.default({
    values: { resetMethod: "email", resetIdentifier: "", error: "" },
    actions: { changeResetMethod: (method) => selected.push(method), setResetIdentifier() {}, returnToLogin() {}, handleForgotPassword() {} },
  });
  const nodes = [];
  function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node?.props) return;
    nodes.push(node);
    walk(node.props.children);
  }
  walk(tree);
  const tabs = nodes.filter((node) => node.props.role === "tab");
  const panels = nodes.filter((node) => node.props.role === "tabpanel");
  assert.equal(tabs.length, 2);
  assert.equal(panels.length, 2);
  assert.equal(tabs[0].props.tabIndex, 0);
  assert.equal(tabs[1].props.tabIndex, -1);
  assert.equal(tabs[0].props["aria-controls"], panels[0].props.id);
  assert.equal(panels[1].props.hidden, true);
  tabs.forEach((tab) => tab.props.ref({ focus: () => focused.push(tab.props.id) }));
  let prevented = 0;
  for (const key of ["ArrowRight", "End", "Home", "ArrowLeft"]) {
    tabs[0].props.onKeyDown({ key, preventDefault() { prevented += 1; } });
  }
  assert.equal(prevented, 4);
  assert.deepEqual(selected, ["sms", "sms", "email", "sms"]);
  assert.deepEqual(focused, ["reset-sms-tab", "reset-sms-tab", "reset-email-tab", "reset-sms-tab"]);
});

test("login form exposes email-only input while preserving the account form UI", async () => {
  const runtime = await import("react/jsx-runtime");
  const h = authHarness();
  const accountForm = {};
  const mockComponent = { default: () => null };
  vm.runInNewContext(compile("components/auth-landing/auth/AccountForm.tsx"), {
    exports: accountForm,
    require(name) {
      if (name === "react/jsx-runtime") return runtime;
      if (name === "@/lib/auth") return { roles: [{ id: "Client", title: "Client", description: "Plan events", icon: "*" }, { id: "Vendor", title: "Vendor", description: "Sell services", icon: "◇" }] };
      if (name === "@/components/auth-landing/TextField" || name === "@/components/auth-landing/PasswordField" || name === "@/components/auth-landing/PasswordFields" || name === "@/components/auth-landing/FormAlert") return mockComponent;
      throw new Error(`Unexpected AccountForm import: ${name}`);
    },
  });
  const flow = h.render();
  const tree = accountForm.default({ ...flow.accountForm, vendorFields: null });
  const nodes = [];
  function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node?.props) return;
    nodes.push(node);
    walk(node.props.children);
  }
  walk(tree);
  const emailField = nodes.find((node) => node.props.id === "email");
  assert.equal(emailField.props.label, "Email");
  assert.equal(emailField.props.type, "email");
  assert.equal(emailField.props.autoComplete, "email");
});

import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";
const root = fileURLToPath(new URL("../", import.meta.url));
const event = { preventDefault() {} };
function compile(file) {
  return ts.transpileModule(fs.readFileSync(root + file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
}
function resolveSourceImport(file, specifier) {
  const base = specifier.startsWith("@/")
    ? new URL(specifier.slice(2), new URL("../", import.meta.url))
    : new URL(specifier, new URL(file, new URL("../", import.meta.url)));
  if (!/\.(?:[cm]?[jt]sx?)$/.test(base.pathname)) base.pathname += ".tsx";
  return fileURLToPath(base).slice(root.length);
}
function harness(verificationOptions = {}) {
  const storage = new Map();
  const localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  const service = {};
  vm.runInNewContext(compile("lib/auth.ts"), { exports: service });
  const slots = [];
  let cursor = 0;
  let cleanup;
  const effectCleanups = [];
  const React = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [
        slots[index],
        (value) => {
          slots[index] =
            typeof value === "function" ? value(slots[index]) : value;
        },
      ];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
    useEffect(effect) {
      if (verificationOptions.runEffects) {
        const dispose = effect();
        if (typeof dispose === "function") effectCleanups.push(dispose);
      } else if (!cleanup) cleanup = effect();
    },
  };
  const hook = {};
  vm.runInNewContext(compile("hooks/useAuthFlow.ts"), {
    exports: hook,
    require: (name) =>
      name === "react"
        ? React
        : name === "@/lib/supabase/client"
          ? {
              createBrowserSupabaseClient: () => verificationOptions.supabase,
            }
          : service,
    fetch: verificationOptions.fetch,
    window: {
      location: verificationOptions.location,
      localStorage,
      btoa: (value) => Buffer.from(value, "binary").toString("base64"),
    },
    Date,
    Error,
  });
  const render = () => {
    cursor = 0;
    const flow = hook.useAuthFlow(verificationOptions.flow);
    return {
      ...flow,
      openAuth(mode, role) {
        flow.switchMode(mode);
        if (role) flow.accountForm.actions.changeRole(role);
      },
    };
  };
  return {
    render,
    service,
    storage,
    unmount: () => {
      cleanup?.();
      for (const dispose of effectCleanups) dispose();
    },
  };
}
function signup(h, email = "new@example.com") {
  h.render().openAuth("signup", "Client");
  const actions = h.render().accountForm.actions;
  actions.setFirstName("New");
  actions.setLastName("User");
  actions.setEmail(email);
  actions.setPhoneNumber("+94712345678");
  actions.setAcceptedClientTerms(true);
  actions.setPassword("Strong123");
  actions.setConfirmPassword("Strong123");
  return h.render().accountForm.actions.handleSubmit(event);
}
function prepareVendorSignup(h, email = "vendor@example.com") {
  h.render().openAuth("signup", "Vendor");
  const flow = h.render();
  flow.vendorFields.actions.setFirstName("Test");
  flow.vendorFields.actions.setLastName("Vendor");
  flow.vendorFields.actions.setEmail(email);
  flow.vendorFields.actions.setPhoneNumber("+94712345678");
  flow.vendorFields.actions.setServiceCategory("Photography");
  flow.vendorFields.actions.setBusinessRegistrationNumber("PV 00123456");
  flow.vendorFields.actions.setNicNumber("199012345678");
  flow.accountForm.actions.setPassword("Strong123");
  flow.accountForm.actions.setConfirmPassword("Strong123");
  flow.accountForm.actions.setAcceptedVendorTerms(true);
  return flow;
}
test("changing recovery method clears the identifier both ways", () => {
  const h = harness();
  h.render().forgotPasswordForm.actions.setResetIdentifier("email@example.com");
  h.render().forgotPasswordForm.actions.changeResetMethod("sms");
  assert.equal(h.render().forgotPasswordForm.values.resetIdentifier, "");
  h.render().forgotPasswordForm.actions.setResetIdentifier("+94712345678");
  h.render().forgotPasswordForm.actions.changeResetMethod("email");
  assert.equal(h.render().forgotPasswordForm.values.resetIdentifier, "");
});
test("client signup rejects whitespace-only names", async () => {
  const h = harness();
  h.render().openAuth("signup");
  const actions = h.render().accountForm.actions;
  actions.setFullName("   ");
  actions.setEmail("name@example.com");
  actions.setPassword("Strong123");
  actions.setConfirmPassword("Strong123");
  await h.render().accountForm.actions.handleSubmit(event);
  assert.match(h.render().accountForm.values.error, /full name/);
  assert.equal(h.storage.size, 0);
});
test("recovery tabs support keyboard navigation, roving focus, and linked panels", async () => {
  const runtime = await import("react/jsx-runtime");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    vm.runInNewContext(compile(file), {
      exports,
      require(name) {
        if (name === "react/jsx-runtime") return runtime;
        if (name === "react")
          return { useRef: (value) => ({ current: value }) };
        return load(resolveSourceImport(file, name));
      },
    });
    return exports;
  }
  const Form = load(
    "components/auth-landing/auth/ForgotPasswordForm.tsx",
  ).default;
  const selected = [];
  const focused = [];
  const tree = Form({
    values: { resetMethod: "email", resetIdentifier: "", error: "" },
    actions: {
      changeResetMethod: (value) => selected.push(value),
      setResetIdentifier() {},
      returnToLogin() {},
      handleForgotPassword() {},
    },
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
  tabs.forEach((tab) =>
    tab.props.ref({ focus: () => focused.push(tab.props.id) }),
  );
  assert.equal(tabs[0].props.tabIndex, 0);
  assert.equal(tabs[1].props.tabIndex, -1);
  assert.equal(tabs[0].props["aria-controls"], panels[0].props.id);
  assert.equal(panels[1].props.hidden, true);
  let prevented = 0;
  for (const key of ["ArrowRight", "End", "Home", "ArrowLeft"]) {
    tabs[0].props.onKeyDown({
      key,
      preventDefault() {
        prevented += 1;
      },
    });
  }
  assert.equal(prevented, 4);
  assert.deepEqual(selected, ["sms", "sms", "email", "sms"]);
  assert.deepEqual(focused, [
    "reset-sms-tab",
    "reset-sms-tab",
    "reset-email-tab",
    "reset-sms-tab",
  ]);
  assert.match(renderToStaticMarkup(tree), /role="tabpanel"/);
});

test("authentication components render login, both signups, recovery, reset, verification, and provider status", async () => {
  const React = await import("react");
  const runtime = await import("react/jsx-runtime");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    vm.runInNewContext(compile(file), {
      exports,
      require(name) {
        if (name === "react/jsx-runtime") return runtime;
        if (name === "react") return React;
        if (name.endsWith("/lib/auth")) return harness().service;
        return load(resolveSourceImport(file, name));
      },
    });
    return exports;
  }
  const h = harness();
  for (const [mode, role] of [
    ["login", "Client"],
    ["signup", "Client"],
    ["signup", "Vendor"],
  ]) {
    h.render().openAuth(mode, role);
    const flow = h.render();
    const vendorFields = React.createElement(
      load("components/auth-landing/auth/VendorFields.tsx").default,
      flow.vendorFields,
    );
    const html = renderToStaticMarkup(
      React.createElement(
        load("components/auth-landing/auth/AccountForm.tsx").default,
        { ...flow.accountForm, vendorFields },
      ),
    );
    assert.match(html, /<form/);
    if (mode === "signup") {
      const verified = renderToStaticMarkup(
        React.createElement(
          load("components/auth-landing/auth/AccountForm.tsx").default,
          {
            ...flow.accountForm,
            googleEmail: "verified@example.org",
            vendorFields: React.createElement(
              load("components/auth-landing/auth/VendorFields.tsx").default,
              { ...flow.vendorFields, hideEmail: true },
            ),
          },
        ),
      );
      assert.match(verified, /Finish your profile/);
      assert.match(verified, /Continue to dashboard/);
      assert.doesNotMatch(
        verified,
        /type="password"|id="email"|Continue with Google|6-digit code/,
      );
    }
    if (mode === "signup" && role === "Vendor") {
      assert.doesNotMatch(html, /Username/);
      assert.match(html, /Continue with Google/);
    }
    if (mode === "signup" && role === "Client")
      assert.doesNotMatch(html, /Username/);
    if (mode === "signup" && role === "Client")
      assert.match(html, /Phone number/);
    if (mode === "signup" && role === "Client") {
      assert.match(html, /Continue with Google/);
      assert.doesNotMatch(
        html,
        /Account details are saved only in this browser/,
      );
      assert.doesNotMatch(html, /Create account[\s\S]*→/);
    }
    if (mode === "login") {
      assert.doesNotMatch(html, /Sign in as/);
      assert.doesNotMatch(html, /Choose your account role/);
      assert.match(html, /Email or username/);
    }
    if (role === "Vendor") {
      assert.match(html, /Business Registration/);
      assert.match(html, /Upload NIC or passport/);
      assert.doesNotMatch(html, /Identity verification is not connected/);
      assert.doesNotMatch(
        html,
        /Photography, catering, decoration, sound and lighting/,
      );
      assert.match(
        html,
        /I accept the Vendor Terms and 5–10% payout commission/,
      );
    }
  }
  for (const [name, group] of [
    ["ForgotPasswordForm", "forgotPasswordForm"],
    ["ResetPasswordForm", "resetPasswordForm"],
  ]) {
    const html = renderToStaticMarkup(
      React.createElement(
        load("components/auth-landing/auth/" + name + ".tsx").default,
        h.render()[group],
      ),
    );
    assert.match(html, /<form/);
  }
  const verificationHtml = renderToStaticMarkup(
    React.createElement(
      load("components/auth-landing/auth/VerifyEmailForm.tsx").default,
      h.render().verifyEmailForm,
    ),
  );
  assert.match(verificationHtml, /Check your email/);
  assert.match(verificationHtml, /Open the link/);
  assert.equal(
    (verificationHtml.match(/Verification digit \d/g) ?? []).length,
    6,
  );
  assert.equal((verificationHtml.match(/<input/g) ?? []).length, 6);
  assert.match(verificationHtml, /Verify email/);
  assert.doesNotMatch(
    verificationHtml,
    /No code has been sent|verification isn&#x27;t connected/,
  );
  const html = renderToStaticMarkup(
    React.createElement(
      load("components/auth-landing/auth/GoogleStatus.tsx").default,
      { email: "verified@example.org" },
    ),
  );
  assert.match(html, /Verified · verified@example.org/);
});

test("verification form submits its six digits to the verification action", async () => {
  const runtime = await import("react/jsx-runtime");
  const formModule = {};
  vm.runInNewContext(
    compile("components/auth-landing/auth/VerifyEmailForm.tsx"),
    {
      exports: formModule,
      require(name) {
        if (name === "react/jsx-runtime") return runtime;
        if (name === "react")
          return {
            useState: () => ["123456".split(""), () => {}],
            useRef: (value) => ({ current: value }),
          };
        if (name === "@/components/auth-landing/FormAlert")
          return { default: () => null };
        throw new Error("Unexpected import: " + name);
      },
    },
  );
  let received = "";
  const tree = formModule.default({
    values: {
      email: "new@example.com",
      role: "Client",
      error: "",
      busy: false,
    },
    actions: {
      returnToLogin() {},
      verifyEmail: async (code) => {
        received = code;
      },
    },
  });
  const form = tree.props.children.find((child) => child?.type === "form");
  form.props.onSubmit(event);
  assert.equal(received, "123456");
});

for (const role of ["Client", "Vendor"]) {
  test(
    "Google " +
      role +
      " signup starts OAuth and submits profile without passwords",
    async () => {
      const routes = [];
      const calls = [];
      const location = {
        assign: (url) => routes.push(url),
        replace: (url) => routes.push(url),
      };
      const start = harness({ location, flow: { initialRole: role } });
      start.render().accountForm.actions.openGoogle();
      assert.equal(
        routes[0],
        role === "Vendor" ? "/api/auth/google?role=Vendor" : "/api/auth/google",
      );

      const googleProfile = { email: "test@example.org", name: "Test Person" };
      const target = "/" + role.toLowerCase() + "/dashboard";
      const h = harness({
        location,
        flow: { initialRole: role, googleProfile },
        fetch: async (url, options) => {
          calls.push({ url, body: JSON.parse(options.body) });
          return {
            ok: true,
            status: 200,
            json: async () => ({ data: { redirectTo: target } }),
          };
        },
      });
      const { accountForm, vendorFields } = h.render();
      accountForm.actions.setPhoneNumber("0771234567");
      if (role === "Vendor") {
        vendorFields.actions.setServiceCategory("Photography");
        vendorFields.actions.setBusinessRegistrationNumber("DEMO");
        vendorFields.actions.setNicNumber("TEST");
        accountForm.actions.setAcceptedVendorTerms(true);
      } else accountForm.actions.setAcceptedClientTerms(true);
      await h.render().accountForm.actions.handleSubmit(event);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, "/api/auth/onboard");
      assert.equal(calls[0].body.role, role);
      assert.equal(calls[0].body.expectedEmail, googleProfile.email);
      assert.equal(calls[0].body.firstName, "Test");
      assert.equal(calls[0].body.password, undefined);
      assert.equal(routes[1], target);
    },
  );
}

for (const role of ["Client", "Vendor"]) {
  test(
    role + " email signup, OTP, enrollment and login use server sessions",
    async () => {
      const calls = [];
      const target = "/" + role.toLowerCase() + "/dashboard";
      const routes = [];
      const h = harness({
        flow: {},
        location: { replace: (url) => routes.push(url) },
        fetch: async (url, opts) => {
          calls.push([url, JSON.parse(opts.body)]);
          return {
            ok: true,
            json: async () => ({
              data: {
                needsVerification: url.endsWith("/signup"),
                needsProfile: url.endsWith("/verify"),
                redirectTo: target,
              },
            }),
          };
        },
      });
      if (role === "Vendor") {
        prepareVendorSignup(h);
        await h.render().accountForm.actions.handleSubmit(event);
      } else await signup(h);
      assert.equal(h.render().step, "verify");
      await h.render().verifyEmailForm.actions.verifyEmail("123456");
      assert.deepEqual(
        calls.map((c) => c[0]),
        ["/api/auth/signup", "/api/auth/verify", "/api/auth/onboard"],
      );
      assert.equal(calls[2][1].role, role);
      assert.equal(calls[2][1].password, undefined);
      assert.equal(routes[0], target);
      h.render().openAuth("login");
      h.render().accountForm.actions.setEmail("test@example.org");
      h.render().accountForm.actions.setPassword("Strong123");
      await h.render().accountForm.actions.handleSubmit(event);
      assert.equal(calls.at(-1)[0], "/api/auth/login");
      assert.equal(routes[1], target);
    },
  );
}

test("successful Event Manager login follows the server-approved dashboard redirect", async () => {
  const routes = [];
  const h = harness({
    flow: { initialMode: "login" },
    location: { replace: (url) => routes.push(url) },
    fetch: async (url, options) => {
      assert.equal(url, "/api/auth/login");
      assert.equal(JSON.parse(options.body).identifier, "manager@example.org");
      return {
        ok: true,
        json: async () => ({
          data: { needsVerification: false, redirectTo: "/admin/dashboard" },
        }),
      };
    },
  });
  const actions = h.render().accountForm.actions;
  actions.setEmail("manager@example.org");
  actions.setPassword("Strong123");
  await h.render().accountForm.actions.handleSubmit(event);

  assert.deepEqual(routes, ["/admin/dashboard"]);
  assert.equal(h.render().accountForm.values.error, "");
});

test("server recovery sends only email and uses the received code", async () => {
  const calls = [];
  const h = harness({
    flow: {},
    fetch: async (url, opts) => {
      calls.push([url, JSON.parse(opts.body)]);
      return { ok: true, json: async () => ({ data: {} }) };
    },
  });
  h.render().accountForm.actions.openForgotPassword();
  h.render().forgotPasswordForm.actions.setResetIdentifier("test@example.org");
  await h.render().forgotPasswordForm.actions.handleForgotPassword(event);
  assert.equal(h.render().step, "reset");
  const actions = h.render().resetPasswordForm.actions;
  actions.setResetCodeInput("123456");
  actions.setResetPassword("Strong123");
  actions.setConfirmResetPassword("Strong123");
  await h.render().resetPasswordForm.actions.handleResetPassword(event);
  assert.deepEqual(calls[0], [
    "/api/auth/forgot",
    { email: "test@example.org" },
  ]);
  assert.equal(calls[1][0], "/api/auth/reset");
  assert.equal(calls[1][1].code, "123456");
  assert.equal(h.render().mode, "login");
});

test("retry preserves the recovery address and clears the rejected code", async () => {
  const h = harness({
    flow: { initialMode: "login", initialStep: "forgot" },
    fetch: async (url) =>
      url.endsWith("/forgot")
        ? { ok: true, json: async () => ({ data: {} }) }
        : {
            ok: false,
            json: async () => ({ error: { message: "Expired code" } }),
          },
  });
  h.render().forgotPasswordForm.actions.setResetIdentifier("test@example.org");
  await h.render().forgotPasswordForm.actions.handleForgotPassword(event);
  const a = h.render().resetPasswordForm.actions;
  a.setResetCodeInput("111111");
  a.setResetPassword("TestPass123");
  a.setConfirmResetPassword("TestPass123");
  await h.render().resetPasswordForm.actions.handleResetPassword(event);
  assert.equal(h.render().resetPasswordForm.values.error, "Expired code");
  h.render().resetPasswordForm.actions.requestAnotherCode();
  assert.equal(
    h.render().forgotPasswordForm.values.resetIdentifier,
    "test@example.org",
  );
  assert.equal(h.render().resetPasswordForm.values.resetCodeInput, "");
});

test("link reset never submits a client-provided identity or code", async () => {
  let payload;
  const h = harness({
    flow: { initialStep: "reset", initialMode: "login", fromLink: true },
    fetch: async (url, opts) => {
      payload = JSON.parse(opts.body);
      return { ok: true, json: async () => ({ data: {} }) };
    },
  });
  const a = h.render().resetPasswordForm.actions;
  a.setResetPassword("Strong123");
  a.setConfirmResetPassword("Strong123");
  await h.render().resetPasswordForm.actions.handleResetPassword(event);
  assert.deepEqual(payload, {
    password: "Strong123",
    confirmPassword: "Strong123",
    fromLink: true,
  });
  assert.match(h.render().accountForm.values.notice, /Password updated/);
});

test("PASSWORD_RECOVERY event unlocks the link-based password form", () => {
  let onAuthStateChange;
  const h = harness({
    flow: { initialStep: "reset", initialMode: "login" },
    runEffects: true,
    supabase: {
      auth: {
        onAuthStateChange(callback) {
          onAuthStateChange = callback;
          return { data: { subscription: { unsubscribe() {} } } };
        },
      },
    },
  });
  assert.equal(h.render().resetPasswordForm.values.linkActive, false);
  onAuthStateChange("PASSWORD_RECOVERY", {
    user: { email: "recovery@example.org" },
  });
  assert.equal(h.render().resetPasswordForm.values.linkActive, true);
});

test("changing screens ignores a late signup response and clears credentials", async () => {
  let finish;
  const h = harness({
    fetch: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const pending = signup(h);
  h.render().switchMode("login");
  finish({
    ok: true,
    json: async () => ({ data: { needsVerification: true } }),
  });
  await pending;
  assert.equal(h.render().step, "form");
  assert.equal(h.render().accountForm.values.password, "");
  assert.equal(h.storage.size, 0);
});
test("vendor evidence stays out of signup and resend is throttled", async () => {
  const calls = [];
  const h = harness({
    fetch: async (url, opts) => {
      calls.push(JSON.parse(opts.body));
      return {
        ok: true,
        json: async () => ({ data: { needsVerification: true } }),
      };
    },
  });
  prepareVendorSignup(h);
  await h.render().accountForm.actions.handleSubmit(event);
  await h.render().verifyEmailForm.actions.resend();
  assert.equal(calls.length, 1);
  assert.deepEqual(Object.keys(calls[0]).sort(), [
    "confirmPassword",
    "email",
    "password",
    "role",
  ]);
  assert.equal(h.storage.size, 0);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { vendorRequire } from "./vendor-dependencies.mjs";

const source = readFileSync(new URL("../app/vendor/profile/client.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const vendor = {
  vendor_id: "12345678-1234-4321-8123-123456789abc",
  category_id: "abcdef00-1234-4321-8123-123456789abc",
  business_name: "Studio", full_name: "Owner", verification_status: "pending",
  district: null, description: null, profile_image: null,
};
const other = "98765432-1234-4321-8123-123456789abc";
const categories = [
  { category_id: other, category_name: "Sound" },
  { category_id: vendor.category_id, category_name: "Lighting" },
];
const ok = (data) => Response.json({ success: true, data });
const fail = (status) => Response.json({ error: { message: "private" } }, { status });

function harness() {
  const api = {};
  const patches = [];
  const calls = [];
  const handlers = {
    profile: () => ok(vendor),
    categories: () => ok({ categories }),
    patch: (body) => ok(body),
  };
  async function fetch(url, options) {
    calls.push({ url, options });
    if (options.method === "PATCH") {
      const body = JSON.parse(options.body);
      patches.push(body);
      return handlers.patch(body);
    }
    return url === "/api/vendor/profile" ? handlers.profile() : handlers.categories();
  }
  vm.runInNewContext(outputText, { exports: api, fetch, AbortController,
    require: vendorRequire() });
  const store = api.createProfileStore();
  const draft = (changes = {}) => ({ ...store.snapshot().profile.form, ...changes });
  const save = (form) => store.save(vendor.vendor_id, form);
  return { store, handlers, calls, api, patches, draft, save };
}

test("profile initializes from same-origin APIs, maps nullable values and resolves category by UUID", async () => {
  const { store, api, calls, draft } = harness();
  assert.equal(store.snapshot().profile, null);
  await store.load();
  assert.deepEqual(calls.map((call) => call.url), ["/api/vendor/profile", "/api/vendor/categories"]);
  assert.ok(calls.every(({ options }) => options.credentials === "same-origin" && options.cache === "no-store"));
  assert.deepEqual(draft(), {
    businessName: "Studio", contactName: "Owner", category: vendor.category_id, district: "", description: "",
  });
  assert.equal(store.snapshot().profile.photoUrl, null);
  assert.equal(api.categoryName(store.snapshot().categories, draft().category), "Lighting");
});

for (const [status, message] of [[401, /Sign in/], [403, /cannot access/], [404, /not found/], [500, /Could not load/]]) {
  test(`profile clears previous identity on HTTP ${status} without exposing errors`, async () => {
    const { store, handlers } = harness();
    await store.load();
    handlers.profile = () => fail(status);
    await store.load();
    assert.equal(store.snapshot().profile, null);
    assert.match(store.snapshot().error, message);
    assert.doesNotMatch(store.snapshot().error, /private/);
  });
}

test("network failure or malformed profile never substitutes demo values", async () => {
  const { store, handlers } = harness();
  for (const read of [() => Promise.reject(new Error("offline")), () => ok({})]) {
    handlers.profile = read;
    await store.load();
    assert.equal(store.snapshot().profile, null);
    assert.ok(store.snapshot().error);
  }
});

test("empty or unavailable catalogs cannot replace the current category", async () => {
  const { store, handlers, save, draft, patches } = harness();
  for (const read of [() => ok({ categories: [] }), () => fail(500)]) {
    handlers.categories = read;
    await store.load();
    assert.ok(store.snapshot().categoryError);
    assert.equal(draft().category, vendor.category_id);
    await save(draft({ category: other }));
    assert.equal(patches.length, 0);
  }
});

test("no changes and invalid fields do not issue mutations", async () => {
  const { store, draft, calls, save } = harness();
  await store.load();
  assert.equal(await save(draft({ contactName: " Owner " })), "unchanged");
  for (const fields of [{ businessName: "x" }, { contactName: " " }, { district: "x".repeat(81) },
    { description: "x".repeat(601) }, { category: "not-a-category" }]) {
    await save(draft(fields));
  }
  assert.equal(calls.length, 2);
});

test("save sends only changed fields in separate groups and publishes confirmed edits", async () => {
  const { store, draft, save, patches, calls } = harness();
  await store.load();
  const result = await save(draft({ contactName: " New ", category: other, description: " Show " }));
  assert.equal(result, "saved");
  assert.deepEqual(patches, [{ full_name: "New" }, { category_id: other, description: "Show" }]);
  assert.ok(calls.filter(({ options }) => options.method === "PATCH").every(({ url }) => url === "/api/vendor/profile"));
  assert.equal(draft().contactName, "New");
  assert.equal(draft().description, "Show");
  assert.equal(await save(draft()), "unchanged");
});

test("partial failure retains draft and retry sends only unconfirmed business changes", async () => {
  const { store, draft, save, patches, handlers, calls } = harness();
  await store.load();
  const form = Object.freeze(draft({ contactName: "New", businessName: "New Studio" }));
  handlers.patch = (body) => body.full_name ? ok(body) : fail(500);
  assert.equal(await save(form), "partial");
  assert.equal(calls.at(-1).url, "/api/vendor/profile");
  assert.equal(calls.at(-1).options.method, undefined);
  assert.equal(draft().contactName, "New");
  assert.equal(draft().businessName, "Studio");
  handlers.profile = () => ok({ ...vendor, full_name: "New" });
  handlers.patch = ok;
  assert.equal(await save(form), "saved");
  assert.equal(draft().contactName, "New");
  assert.deepEqual(patches, [{ full_name: "New" }, { business_name: "New Studio" }, { business_name: "New Studio" }]);
});

test("failed first update stops the second write and preserves edits for retry", async () => {
  const { store, draft, save, patches, handlers } = harness();
  await store.load();
  const form = Object.freeze(draft({ contactName: "New", district: "Kandy" }));
  handlers.patch = () => Promise.reject(new Error("offline"));
  assert.equal(await save(form), "failed");
  assert.equal(draft().contactName, "Owner");
  assert.equal(patches.length, 1);
  handlers.patch = ok;
  assert.equal(await save(form), "saved");
  assert.equal(draft().district, "Kandy");
});

test("concurrent saves produce one PATCH", async () => {
  const { store, draft, save, patches } = harness();
  await store.load();
  const form = draft({ district: "Kandy" });
  await Promise.all([save(form), save(form)]);
  assert.deepEqual(patches, [{ district: "Kandy" }]);
});

test("account switch before saving clears the previous profile without sending the draft", async () => {
  const { store, draft, save, handlers, patches } = harness();
  await store.load();
  handlers.profile = () => ok({ ...vendor, vendor_id: other });
  await save(draft({ contactName: "New" }));
  assert.equal(store.snapshot().profile, null);
  assert.equal(patches.length, 0);
});

test("late requests cannot replace a newer Vendor session", async () => {
  const { store, handlers } = harness();
  let finish;
  handlers.profile = () => new Promise((resolve) => { finish = resolve; });
  const first = store.load();
  handlers.profile = () => ok({ ...vendor, vendor_id: other, full_name: "Second" });
  await store.load();
  finish(ok(vendor));
  await first;
  assert.equal(store.snapshot().profile.form.contactName, "Second");
  store.clear();
  assert.equal(store.snapshot().profile, null);
});

const districtModule = {};
const districtFile = new URL("../components/client/events/create/types.ts", import.meta.url);
vm.runInNewContext(ts.transpileModule(readFileSync(districtFile, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, { exports: districtModule });

// Exercise the actual edit form with the same hook-slot approach as auth.test.mjs.
function editForm({ api, store }) {
  const slots = [];
  let cursor = 0;
  const react = {
    useEffect() {},
    useRef(initial) { return { current: initial }; },
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], (next) => {
        slots[index] = typeof next === "function" ? next(slots[index]) : next;
      }];
    },
  };
  const element = (type, props) => ({ type, props });
  const modules = {
    react,
    "react/jsx-runtime": { jsx: element, jsxs: element },
    "next/link": { default: "a" },
    "@/components/client/events/create/types": districtModule,
    "../client": api,
    "../store": { profileStore: store, useVendorProfile: store.snapshot },
  };
  const page = {};
  const file = new URL("../app/vendor/profile/edit/page.tsx", import.meta.url);
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  });
  vm.runInNewContext(compiled.outputText, {
    exports: page, require: vendorRequire(modules), document: { getElementById: () => null },
  });
  return () => {
    cursor = 0;
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) node.forEach(visit);
      else if (node?.props) {
        nodes.push(node.props);
        visit(node.props.children);
      }
    }
    visit(page.default());
    return (key) => nodes.find((props) => props.id === key || props.children === key);
  };
}

test("district selector lists all 25 districts in order and preserves legacy saved values", async () => {
  const app = harness();
  const render = editForm(app);
  const expected = [
    "Ampara", "Anuradhapura", "Badulla", "Batticaloa", "Colombo", "Galle", "Gampaha",
    "Hambantota", "Jaffna", "Kalutara", "Kandy", "Kegalle", "Kilinochchi", "Kurunegala",
    "Mannar", "Matale", "Matara", "Monaragala", "Mullaitivu", "Nuwara Eliya", "Polonnaruwa",
    "Puttalam", "Ratnapura", "Trincomalee", "Vavuniya",
  ];
  for (const district of ["Jaffna", "Moneragala"]) {
    app.handlers.profile = () => ok({ ...vendor, district });
    await app.store.load();
    const select = render()("profile-district");
    assert.equal(select.value, district);
    const options = Array.from(select.children.flat()).filter(Boolean).map(option => option.props.children);
    assert.deepEqual(options, ["Select district", ...(district === "Jaffna" ? [] : [district]), ...expected]);
  }
  render()("profile-district").onChange({ target: { value: "Nuwara Eliya" } });
  assert.equal(render()("profile-district").value, "Nuwara Eliya");
  await render()("Save changes").onClick();
  assert.deepEqual(app.patches, [{ district: "Nuwara Eliya" }]);
});

test("edit form enables photo selection and keeps unsaved fields only for the same Vendor", async () => {
  const app = harness();
  const render = editForm(app);
  await app.store.load();
  const form = render();
  assert.equal(form("profile-category").value, vendor.category_id);
  assert.equal(form("Lighting").value, vendor.category_id);
  assert.equal(form("profile-age"), undefined);
  assert.equal(form("Change photo").disabled, false);
  assert.equal(typeof form("Change photo").onClick, "function");
  assert.match(form(form("Change photo")["aria-describedby"]).children, /JPG or PNG/);
  form("profile-business-name").onChange({ target: { value: "Unsaved studio" } });
  app.handlers.profile = () => ok({ ...vendor, full_name: "Refreshed" });
  await app.store.load();
  assert.equal(render()("profile-contact-name").value, "Refreshed");
  assert.equal(render()("profile-business-name").value, "Unsaved studio");
  app.handlers.patch = () => fail(500);
  await render()("Save changes").onClick();
  assert.equal(render()("profile-business-name").value, "Unsaved studio");
  app.handlers.profile = () => ok({ ...vendor, vendor_id: other, business_name: "Other studio" });
  await app.store.load();
  assert.equal(render()("profile-business-name").value, "Other studio");
});

test("profile subscriptions notify mounted consumers and detach on cleanup", async () => {
  const { store } = harness();
  const seen = [];
  let otherCalls = 0;
  const unsubscribe = store.subscribe(() => seen.push(store.snapshot().profile?.vendorId));
  const removeOther = store.subscribe(() => otherCalls++);
  await store.load();
  assert.equal(seen.at(-1), vendor.vendor_id);
  assert.equal(otherCalls, seen.length);
  unsubscribe();
  const before = seen.length;
  store.clear();
  assert.equal(seen.length, before);
  assert.equal(otherCalls, before + 1);
  removeOther();
  await store.load();
  assert.equal(otherCalls, before + 1);
});

test("last consumer cleanup cancels pending work and removes browser listeners", async () => {
  const { store, handlers } = harness();
  let resolve;
  handlers.profile = () => new Promise((done) => { resolve = done; });
  const events = new EventTarget();
  let timerActive = false;
  events.setInterval = () => { timerActive = true; return 1; };
  events.clearInterval = id => { assert.equal(id, 1); timerActive = false; };
  const hooks = {};
  const file = new URL("../app/vendor/profile/store.ts", import.meta.url);
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  vm.runInNewContext(compiled.outputText, {
    exports: hooks, window: events, document: events,
    require: vendorRequire({
      react: { useSyncExternalStore: (subscribe) => subscribe },
      "./client": { createProfileStore: () => store },
    }),
  });
  let calls = 0;
  const unmount = hooks.useVendorProfile()(() => calls++);
  assert.equal(timerActive, true);
  unmount();
  assert.equal(timerActive, false);
  const before = calls;
  events.dispatchEvent(new Event("visibilitychange"));
  resolve(ok(vendor));
  await new Promise((done) => setImmediate(done));
  assert.equal(calls, before);
  assert.equal(store.snapshot().profile, null);
});

for (const group of [1, 2]) {
  test(`session conflict before PATCH group ${group} invalidates the draft`, async () => {
    const { store, draft, save, calls, handlers, patches } = harness();
    await store.load();
    const form = draft({ contactName: "Updated", district: "Kandy" });
    const session = store.snapshot().session;
    handlers.patch = (body) => patches.length === group ? fail(409) : ok(body);
    await save(form);
    assert.equal(patches.length, group);
    for (const { options } of calls.filter(({ options }) => options.method === "PATCH")) {
      assert.equal(options.headers["X-Expected-Vendor-Id"], vendor.vendor_id);
    }
    assert.equal(store.snapshot().profile, null);
    assert.match(store.snapshot().error, /session changed/);
    if (group === 2) assert.match(store.snapshot().error, /Contact name saved/);
    await store.load();
    await store.save(vendor.vendor_id, form, session);
    assert.equal(patches.length, group);
  });
}

test("a pending PATCH cannot publish or continue saving after account replacement", async () => {
  const { store, handlers, save, draft, patches } = harness();
  await store.load();
  const started = Promise.withResolvers();
  const pending = Promise.withResolvers();
  handlers.patch = () => { started.resolve(); return pending.promise; };
  const saving = save(draft({ contactName: "New", district: "Kandy" }));
  await started.promise;
  handlers.profile = () => ok({ ...vendor, vendor_id: other, full_name: "Other" });
  await store.load();
  pending.resolve(ok({ full_name: "New" }));
  await saving;
  assert.equal(patches.length, 1);
  assert.equal(draft().contactName, "Other");
});

test("post-save GET refreshes untouched fields without rolling back acknowledged changes", async () => {
  const { store, handlers, save, draft, calls } = harness();
  await store.load();
  handlers.profile = () => ok({ ...vendor, district: "Kandy" });
  assert.equal(await save(draft({ contactName: "New" })), "saved");
  assert.equal(calls.at(-1).url, "/api/vendor/profile");
  assert.equal(calls.at(-1).options.method, undefined);
  assert.equal(draft().contactName, "New");
  assert.equal(draft().district, "Kandy");
});

test("refresh failure reports a saved update and skips resubmission", async () => {
  const { store, handlers, patches, save, draft } = harness();
  await store.load();
  handlers.profile = () => patches.length ? fail(500) : ok(vendor);
  const form = draft({ businessName: "Saved Studio" });
  assert.equal(await save(form), "saved-refresh-failed");
  assert.equal(draft().businessName, "Saved Studio");
  assert.equal(await save(form), "unchanged");
  assert.equal(patches.length, 1);
});

test("post-save GET never publishes another Vendor's profile", async () => {
  const { store, handlers, patches, save, draft } = harness();
  await store.load();
  handlers.profile = () => ok(patches.length ? { ...vendor, vendor_id: other } : vendor);
  await save(draft({ contactName: "New" }));
  assert.equal(store.snapshot().profile, null);
  assert.match(store.snapshot().error, /Profile saved.*session changed/);
});

test("an account change during partial-save refresh discards the invalid session", async () => {
  const { store, handlers, patches, save, draft } = harness();
  await store.load();
  handlers.patch = (body) => body.full_name ? ok(body) : fail(500);
  handlers.profile = () => ok(patches.length ? { ...vendor, vendor_id: other } : vendor);
  await save(draft({ contactName: "New", businessName: "Draft" }));
  assert.equal(store.snapshot().profile, null);
  assert.match(store.snapshot().error, /Contact name saved.*session changed/);
  assert.equal(patches.length, 2);
});

test("account switch after partial success prevents retrying the previous Vendor's draft", async () => {
  const app = harness();
  const render = editForm(app);
  await app.store.load();
  app.handlers.patch = (body) => body.full_name ? ok(body) : fail(500);
  render()("profile-contact-name").onChange({ target: { value: "New" } });
  render()("profile-business-name").onChange({ target: { value: "Unsaved" } });
  await render()("Save changes").onClick();
  assert.ok(render()("Contact name saved"));
  assert.equal(render()("profile-business-name").value, "Unsaved");
  app.handlers.profile = () => ok({ ...vendor, vendor_id: other });
  await app.store.load();
  assert.equal(render()("Contact name saved"), undefined);
  assert.equal(render()("profile-business-name").value, vendor.business_name);
  await render()("Save changes").onClick();
  assert.equal(app.patches.length, 2);
});

test("validation errors, drafts and success messages cannot return across account switches", async () => {
  const app = harness();
  const render = editForm(app);
  await app.store.load();
  render()("profile-contact-name").onChange({ target: { value: "" } });
  await render()("Save changes").onClick();
  assert.ok(render()("profile-contact-name-error"));
  app.handlers.profile = () => ok({ ...vendor, vendor_id: other });
  await app.store.load();
  assert.equal(render()("profile-contact-name-error"), undefined);
  render()("profile-contact-name").onChange({ target: { value: "Other" } });
  await render()("Save changes").onClick();
  assert.ok(render()("Profile saved"));
  app.handlers.profile = () => ok(vendor);
  await app.store.load();
  assert.equal(render()("Profile saved"), undefined);
  assert.equal(render()("profile-contact-name").value, vendor.full_name);
  assert.equal(render()("profile-contact-name-error"), undefined);
});

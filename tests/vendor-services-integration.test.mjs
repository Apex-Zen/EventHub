import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { vendorRequire } from "./vendor-dependencies.mjs";

function load(path, modules = {}, globals = {}) {
  const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, require: vendorRequire(modules), AbortController, ...globals,
  });
  return exports;
}

const vendorId = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const row = {
  service_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  service_name: "Studio", duration: null, base_price: 50000.25, is_active: true,
};
const ok = (data) => Response.json({ success: true, data });
const failure = (status, message = "private detail") =>
  Response.json({ success: false, error: { message } }, { status });
const flush = () => new Promise((resolve) => setImmediate(resolve));

async function harness(read = () => ok({ services: [row] })) {
  let identity = { session: 1, profile: { vendorId }, error: "" };
  const listeners = new Set();
  function change(id, session = identity.session + 1) {
    identity = { session, profile: id ? { vendorId: id } : null, error: "" };
    listeners.forEach((notify) => notify());
  }
  const profiles = {
    snapshot: () => identity,
    clear: () => change(null),
    load: async () => {
      const { session, profile } = identity;
      change(null, session);
      change(profile?.vendorId ?? vendorId, profile ? session : session + 1);
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const calls = [];
  const handlers = { GET: read, PATCH: () => ok({ service: row }), DELETE: () => ok({ service: { ...row, is_active: false } }) };
  const client = load("app/vendor/services/client.ts", {}, {
    async fetch(url, options) {
      calls.push({ url, ...options });
      return handlers[options.method](options);
    },
  });
  const store = client.createServicesStore(profiles);
  const unsubscribe = store.subscribe(() => {});
  await flush();
  return { store, client, calls, handlers, change, profiles, unsubscribe, listeners, state: store.snapshot };
}

test("services load once for shared consumers, map UUID, nullable duration and LKR, then detach", async () => {
  const { calls, state, store, unsubscribe, listeners, change } = await harness();
  let notified = 0;
  const detach = store.subscribe(() => notified++);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/vendor/services");
  assert.equal(calls[0].credentials, "same-origin");
  assert.equal(calls[0].headers["X-Expected-Vendor-Id"], vendorId);
  assert.deepEqual({ ...state().services[0] }, {
    id: row.service_id, name: "Studio", duration: "", price: "50,000.25",
  });
  await store.refresh();
  assert.ok(notified > 0);
  detach();
  const before = notified;
  await store.refresh();
  assert.equal(notified, before);
  unsubscribe();
  assert.equal(listeners.size, 0);
  change(other);
  assert.equal(state().services.length, 0);
  assert.equal(calls.length, 3);
});

test("empty services are distinct from malformed responses and network failures", async () => {
  const { state, handlers, store } = await harness(() => ok({ services: [] }));
  assert.equal(state().services.length, 0);
  assert.equal(state().error, "");
  for (const read of [
    () => ok({}), () => ok({ services: [{ ...row, is_active: false }] }),
    () => ok({ services: [{ ...row, service_id: "s-1" }] }), () => new Response("broken"),
    () => { throw new Error("private detail"); },
  ]) {
    handlers.GET = read;
    await store.refresh();
    assert.ok(state().error);
    assert.doesNotMatch(state().error, /private/);
    assert.equal(state().services.length, 0);
  }
});

for (const status of [401, 403, 409, 500]) {
  test(`services HTTP ${status} returns safe feedback without a demo fallback and supports retry`, async () => {
    const { state, calls, handlers, store } = await harness(() => failure(status));
    assert.equal(calls.length, 1);
    assert.equal(state().services.length, 0);
    assert.ok(state().error);
    assert.doesNotMatch(state().error, /private/);
    handlers.GET = () => ok({ services: [row] });
    await store.refresh();
    assert.equal(state().services.length, 1);
  });
}

test("edit validates text, grouped decimal prices, name uniqueness and nullable duration", async () => {
  const { state, client, store, calls } = await harness();
  const original = state().services[0];
  const validate = (fields) => client.validateEdit(original, { ...original, ...fields }, [
    original, { ...original, id: other, name: "Existing" },
  ]);
  for (const fields of [
    { name: " " }, { name: "x".repeat(121) }, { name: " EXISTING " }, { duration: "x".repeat(81) },
    ...["", "-1", "1.001", "1,00", "1e5", "NaN", "10000000000", "9999999999.990001"].map((price) => ({ price })),
  ]) assert.ok(Object.keys(validate(fields).errors).length);
  assert.equal(validate({ price: "9,999,999,999.99" }).changes.base_price, 9999999999.99);
  assert.deepEqual({ ...validate({ price: "0", duration: " Day " }).changes }, { base_price: 0, duration: "Day" });
  assert.equal(client.validateEdit({ ...original, duration: "Day" }, original, []).changes.duration, null);
  const { changes } = validate({ price: "50000.25", name: " Studio " });
  assert.equal(await store.update(1, original.id, changes), "unchanged");
  assert.equal(calls.length, 1);
});

test("PATCH sends only changed fields and blocks duplicate submissions until refresh", async () => {
  const { store, calls, state, handlers } = await harness();
  const saved = { ...row, service_name: "Updated" };
  handlers.PATCH = () => ok({ service: saved });
  handlers.GET = () => ok({ services: [saved] });
  const update = () => store.update(1, row.service_id, { service_name: "Updated" });
  await Promise.all([update(), update()]);
  assert.deepEqual(calls.map((c) => c.method), ["GET", "PATCH", "GET"]);
  assert.equal(calls[1].url, "/api/vendor/services/" + row.service_id);
  assert.equal(calls[1].headers["X-Expected-Vendor-Id"], vendorId);
  assert.deepEqual(JSON.parse(calls[1].body), { service_name: "Updated" });
  assert.equal(state().services[0].name, "Updated");
});

test("DELETE stays pending until confirmation, sends no body, and refreshes once", async () => {
  const { handlers, store, state, calls } = await harness();
  const pending = Promise.withResolvers();
  handlers.DELETE = () => pending.promise;
  handlers.GET = () => ok({ services: [] });
  const deleting = store.deactivate(1, row.service_id);
  await store.deactivate(1, row.service_id);
  assert.equal(state().services.length, 1);
  assert.equal(calls[1].url, "/api/vendor/services/" + row.service_id);
  assert.equal(calls[1].headers["X-Expected-Vendor-Id"], vendorId);
  assert.equal(calls[1].headers["Content-Type"], undefined);
  assert.equal(calls[1].body, undefined);
  pending.resolve(ok({ service: { ...row, is_active: false } }));
  assert.equal(await deleting, "confirmed");
  assert.deepEqual(calls.map((c) => c.method), ["GET", "DELETE", "GET"]);
  assert.equal(state().services.length, 0);
});

test("failed, mismatched or still-active DELETE responses never remove the row", async () => {
  const { handlers, store, state } = await harness();
  for (const reply of [
    () => failure(403), () => failure(404), () => failure(500), () => Promise.reject(new Error()),
    () => ok({ service: row }), () => ok({ service: { ...row, is_active: false, service_id: other } }),
  ]) {
    handlers.DELETE = reply;
    assert.equal(await store.deactivate(1, row.service_id), "failed");
    await flush();
    assert.equal(state().services.length, 1);
    assert.ok(state().error);
  }
});

for (const method of ["PATCH", "DELETE"]) {
  test(`${method} confirmation survives refresh failure and retry only reloads`, async () => {
    const { handlers, store, state, calls } = await harness();
    const updated = { ...row, base_price: 20 };
    handlers.GET = () => failure(500);
    handlers.PATCH = () => ok({ service: updated });
    const result = method === "PATCH" ? await store.update(1, row.service_id, { base_price: 20 })
      : await store.deactivate(1, row.service_id);
    assert.equal(result, "refresh-failed");
    assert.match(state().error, /refresh/);
    assert.equal(state().services[0]?.price, method === "PATCH" ? "20" : undefined);
    handlers.GET = () => ok({ services: method === "PATCH" ? [updated] : [] });
    await store.refresh();
    assert.deepEqual(calls.map((c) => c.method), ["GET", method, "GET", "GET"]);
  });
}

test("session conflict invalidates state, unlike a duplicate name", async () => {
  const { handlers, store, state, profiles } = await harness();
  handlers.PATCH = () => failure(409, "An active service with this name already exists.");
  await store.update(1, row.service_id, { service_name: "Updated" });
  assert.match(state().error, /already exists/);
  assert.equal(profiles.snapshot().session, 1);
  handlers.PATCH = () => failure(409, "Vendor session changed. Reload your services.");
  await store.update(1, row.service_id, { service_name: "Updated" });
  assert.equal(state().services.length, 0);
  assert.match(state().error, /session changed/);
  assert.notEqual(profiles.snapshot().session, 1);
});

for (const method of ["GET", "PATCH", "DELETE"]) {
  test(`old ${method} completion and stale dialog actions cannot affect the next Vendor`, async () => {
    const { handlers, store, state, change, calls } = await harness();
    const pending = Promise.withResolvers();
    handlers[method] = () => pending.promise;
    const work = method === "GET" ? store.refresh() : method === "PATCH"
      ? store.update(1, row.service_id, { service_name: "Old" }) : store.deactivate(1, row.service_id);
    handlers.GET = () => ok({ services: [{ ...row, service_name: "Second" }] });
    change(other);
    assert.equal(state().services.length, 0);
    await flush();
    pending.resolve(ok({ services: [row], service: { ...row, is_active: method !== "DELETE" } }));
    await work;
    await store.update(1, row.service_id, { service_name: "Old" });
    await store.deactivate(1, row.service_id);
    assert.equal(state().services[0].name, "Second");
    assert.equal(calls.length, 3);
    assert.equal(calls.at(-1).headers["X-Expected-Vendor-Id"], other);
  });
}

// Render the tracked components with hook slots and the actual API client above.
function components(app) {
  const slots = [];
  let cursor = 0;
  const react = {
    useState(value) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = value;
      return [slots[index], (next) => {
        slots[index] = typeof next === "function" ? next(slots[index]) : next;
      }];
    },
    useEffect() {},
    useRef() { return { current: null }; },
  };
  let mountedKey;
  const jsx = (type, props, key) => ({ type, props, key });
  const services = {
    servicesStore: app.store,
    useVendorServices: () => ({ ...app.state(), session: app.profiles.snapshot().session }),
  };
  const modules = {
    react, "react/jsx-runtime": { jsx, jsxs: jsx }, "next/link": { default: "a" },
    "./store": services, "./client": app.client,
    "@/app/vendor/services/store": services, "../services/store": services,
  };
  function render(Page) {
    cursor = 0;
    const nodes = [];
    const text = [];
    function visit(node) {
      if (Array.isArray(node)) node.forEach(visit);
      else if (typeof node === "string") text.push(node);
      else if (typeof node?.type === "function") visit(node.type(node.props));
      else if (node?.props) {
        nodes.push(node.props);
        visit(node.props.children);
      }
    }
    const root = Page();
    if (mountedKey !== root.key) slots.length = 0;
    mountedKey = root.key;
    visit(root);
    const find = (key) => nodes.find((p) => p.id === key || p["aria-label"] === key || p.children === key);
    return { find, text };
  }
  return { render, modules };
}

for (const status of [403, 404]) {
  for (const method of ["PATCH", "DELETE"]) {
    test(`${method} ${status} hides private data until identity and services recover without replay`, async () => {
      const app = await harness();
      const { render, modules } = components(app);
      const Page = load("app/vendor/services/page.tsx", modules).default;
      const gate = Promise.withResolvers();
      app.profiles.load = async () => {
        app.change(null, 1);
        await gate.promise;
        app.change(vendorId, 1);
      };
      app.handlers[method] = () => failure(status);
      render(Page).find("Edit Studio").onClick();
      render(Page).find("service-name").onChange({ target: { value: "Draft" } });
      if (method === "DELETE") render(Page).find("Delete Studio").onClick();
      const work = render(Page).find(method === "DELETE" ? "Confirm Delete" : "Save").onClick();
      await flush();
      const suspended = render(Page);
      assert.equal(suspended.find("service-name").value, "");
      assert.equal(suspended.find("Save").disabled, true);
      assert.equal(suspended.find("Confirm Delete"), undefined);
      assert.doesNotMatch(suspended.text.join(" "), /Studio|Draft/);
      assert.equal(app.state().services.length, 0);
      gate.resolve();
      await work;
      await flush();
      assert.equal(render(Page).find("service-name").value, "Draft");
      assert.match(app.state().error, status === 403 ? /denied/ : /unavailable/);
      assert.deepEqual(app.calls.map((c) => c.method), ["GET", method, "GET"]);
    });
  }
}

test("denial followed by another Vendor discards the draft, row error and stale confirmation", async () => {
  const app = await harness();
  const { render, modules } = components(app);
  const Page = load("app/vendor/services/page.tsx", modules).default;
  render(Page).find("Edit Studio").onClick();
  render(Page).find("Delete Studio").onClick();
  const confirm = render(Page).find("Confirm Delete").onClick;
  app.handlers.DELETE = () => failure(403);
  app.profiles.load = async () => app.change(null, 1);
  await confirm();
  assert.equal(render(Page).find("service-name").value, "");
  await confirm();
  app.handlers.GET = () => ok({ services: [{ ...row, service_name: "Second" }] });
  app.change(other);
  await flush();
  await confirm();
  const recovered = render(Page);
  assert.ok(recovered.find("Edit Second"));
  assert.equal(recovered.find("service-name").value, "");
  assert.equal(recovered.find("Confirm Delete"), undefined);
  assert.equal(app.state().error, "");
  assert.deepEqual(app.calls.map((c) => c.method), ["GET", "DELETE", "GET"]);
});

test("temporary suspension hides notifications and a new session discards them", async () => {
  const app = await harness();
  const { render, modules } = components(app);
  const Page = load("app/vendor/services/page.tsx", modules).default;
  render(Page).find("Edit Studio").onClick();
  await render(Page).find("Save").onClick();
  assert.ok(render(Page).find("Close message"));
  app.change(null, 1);
  assert.equal(render(Page).find("Close message"), undefined);
  app.change(other);
  await flush();
  assert.equal(render(Page).find("Close message"), undefined);
});

test("PATCH must confirm every changed field including a cleared duration and zero price", async () => {
  const app = await harness();
  const changes = { service_name: "New", duration: null, base_price: 0 };
  for (const mismatch of [{ service_name: "Studio" }, { duration: "1 hour" }, { base_price: 1 }]) {
    app.handlers.PATCH = () => ok({ service: { ...row, ...changes, ...mismatch } });
    assert.equal(await app.store.update(1, row.service_id, changes), "failed");
    assert.match(app.state().error, /not confirmed/);
    assert.equal(app.state().services[0].name, "Studio");
  }
  assert.equal(app.calls.length, 4);
});

async function emptyEditor() {
  const app = await harness(() => ok({ services: [] }));
  const { render, modules } = components(app);
  const Page = load("app/vendor/services/page.tsx", modules).default;
  const view = () => render(Page);
  const type = (field, value) => view().find("service-" + field).onChange({ target: { value } });
  return { ...app, view, type };
}

test("empty Services form creates once, refreshes, shows confirmation and accepts another service", async () => {
  const { view, type, handlers, calls } = await emptyEditor();
  for (const field of ["name", "duration", "price"]) {
    assert.equal(view().find("service-" + field).disabled, false);
  }
  type("name", " Studio ");
  type("duration", " 4 hours ");
  type("price", "50,000.25");
  const saved = { ...row, duration: "4 hours" };
  const gate = Promise.withResolvers();
  handlers.POST = () => gate.promise;
  handlers.GET = () => ok({ services: [saved] });
  const save = view().find("Save").onClick;
  const pending = save();
  assert.equal(view().find("Save").disabled, true);
  await save();
  gate.resolve(ok({ service: saved }));
  await pending;
  assert.deepEqual(calls.map(c => c.method), ["GET", "POST", "GET"]);
  assert.equal(calls[1].url, "/api/vendor/services");
  assert.equal(calls[1].headers["X-Expected-Vendor-Id"], vendorId);
  assert.deepEqual(JSON.parse(calls[1].body), { service_name: "Studio", duration: "4 hours", base_price: 50000.25 });
  assert.ok(view().find("Edit Studio"));
  assert.ok(view().text.includes("Service created"));
  for (const field of ["name", "duration", "price"]) assert.equal(view().find("service-" + field).value, "");
  type("name", "studio");
  type("price", "0");
  await view().find("Save").onClick();
  assert.ok(view().find("service-name-error"));
  assert.equal(calls.length, 3);
  type("name", "Another");
  assert.equal(view().find("service-name").value, "Another");
});

test("creation validates details, preserves failed drafts and rejects mismatched confirmations", async () => {
  const { view, type, handlers, calls, state } = await emptyEditor();
  type("duration", "x".repeat(81));
  type("price", "1.001");
  await view().find("Save").onClick();
  for (const field of ["name", "duration", "price"]) assert.ok(view().find("service-" + field + "-error"));
  assert.equal(calls.length, 1);
  type("name", "Studio");
  type("duration", "");
  type("price", "0");
  for (const response of [failure(400), ok({ service: row })]) {
    handlers.POST = () => response;
    await view().find("Save").onClick();
    assert.deepEqual(JSON.parse(calls.at(-1).body), { service_name: "Studio", duration: null, base_price: 0 });
    assert.equal(state().services.length, 0);
    assert.ok(state().error);
    assert.equal(view().find("service-name").value, "Studio");
    assert.equal(view().find("Save").disabled, false);
    assert.ok(!view().text.includes("Service created"));
  }
});

test("a stale creation and its Save handler cannot affect the next Vendor", async () => {
  const { view, type, handlers, calls, change, state } = await emptyEditor();
  const gate = Promise.withResolvers();
  handlers.POST = () => gate.promise;
  type("name", "Studio");
  type("price", "50000.25");
  const save = view().find("Save").onClick;
  const pending = save();
  change(other);
  await flush();
  assert.equal(calls[1].signal.aborted, true);
  gate.resolve(ok({ service: row }));
  await pending;
  await save();
  assert.deepEqual(calls.map(c => c.method), ["GET", "POST", "GET"]);
  assert.equal(state().services.length, 0);
  assert.equal(view().find("service-name").value, "");
  assert.ok(!view().text.includes("Service created"));
});

test("Services card switches from creation to editing and retains failed edits", async () => {
  const app = await harness();
  const { render, modules } = components(app);
  const Page = load("app/vendor/services/page.tsx", modules).default;
  const initial = render(Page);
  assert.equal(initial.find("Save").disabled, false);
  assert.equal(initial.find("service-name").disabled, false);
  assert.doesNotMatch(initial.text.join(" "), /\bAdd\b/i);
  initial.find("Edit Studio").onClick();
  const edit = render(Page);
  assert.equal(edit.find("service-name").value, "Studio");
  assert.equal(edit.find("service-duration").value, "");
  assert.equal(edit.find("service-price").value, "50,000.25");
  edit.find("service-name").onChange({ target: { value: " New name " } });
  app.handlers.PATCH = () => failure(400);
  await render(Page).find("Save").onClick();
  assert.equal(render(Page).find("service-name").value, " New name ");
  assert.deepEqual(JSON.parse(app.calls.at(-1).body), { service_name: "New name" });
  const updated = { ...row, service_name: "New name" };
  app.handlers.PATCH = () => ok({ service: updated });
  app.handlers.GET = () => ok({ services: [updated] });
  await render(Page).find("Save").onClick();
  assert.deepEqual(app.calls.map(c => c.method), ["GET", "PATCH", "PATCH", "GET"]);
  assert.ok(render(Page).find("Edit New name"));
  assert.equal(render(Page).find("service-name").value, "");
  assert.equal(render(Page).find("Save").disabled, false);
});

test("selecting Delete alone does not write and Cancel leaves the service intact", async () => {
  const app = await harness();
  const { render, modules } = components(app);
  const Page = load("app/vendor/services/page.tsx", modules).default;
  render(Page).find("Delete Studio").onClick();
  render(Page).find("Cancel").onClick();
  assert.equal(app.calls.length, 1);
  render(Page).find("Delete Studio").onClick();
  assert.equal(app.calls.length, 1);
  app.handlers.GET = () => ok({ services: [] });
  await render(Page).find("Confirm Delete").onClick();
  assert.deepEqual(app.calls.map((c) => c.method), ["GET", "DELETE", "GET"]);
});

test("Dashboard and Profile previews consume the same confirmed names, prices and null duration", async () => {
  const app = await harness();
  const { render, modules } = components(app);
  const DashboardCard = load("components/vendor/VendorServicesCard.tsx", modules).default;
  const Profile = load("app/vendor/profile/page.tsx", {
    "../portfolio/store": { useVendorPortfolio: () => ({ photos: [] }) },
    ...modules, "./client": { categoryName: () => "Photo" },
    "./store": { useVendorProfile: () => ({ profile: { form: { businessName: "Business" } } }) },
  }).default;
  for (const page of [DashboardCard, Profile]) {
    const { text } = render(page);
    assert.ok(text.includes("Studio"));
    assert.ok(text.includes("50,000.25"));
    assert.ok(text.includes("—"));
  }
  assert.equal(app.calls.length, 1);
});

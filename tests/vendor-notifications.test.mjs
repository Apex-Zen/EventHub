import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { vendorRequire } from "./vendor-dependencies.mjs";

function load(file, dependencies = {}, globals = {}) {
  const source = readFileSync(new URL(`../${file}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, URL, ...globals, require: vendorRequire(dependencies) });
  return exports;
}

const errors = load("lib/server/errors");
const validation = load("lib/server/validation", { "@/lib/server/errors": errors });
const response = load("lib/server/response", {
  "@/lib/server/errors": errors,
  "next/server": { NextResponse: Response },
});
const { requireRole } = load("lib/server/auth", { "@/lib/server/errors": errors });
const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const owner = { roles: ["vendor"], account_status: "active", vendor_id: "owner" };
const base = "app/api/vendor/notifications";
const origin = "https://eventhub.test";
const row = {
  notification_id: id, title: "New request", message: "Please review", notification_type: "package_request",
  is_read: false, created_at: "2027-01-01T20:00:00Z",
};

function harness(user = owner) {
  const calls = [];
  const results = [];
  const client = {
    rpc(name, args, options) {
      calls.push([name, args && { ...args }]);
      if (name !== "vendor_notifications") return results.shift();
      assert.equal(options.count, "exact");
      return {
        order(field, { ascending }) { calls.push([field, ascending]); return this; },
        range(from, to) { calls.push([from, to]); return results.shift(); },
      };
    },
  };
  const deps = {
    "@/lib/server/errors": errors, "@/lib/server/validation": validation, "@/lib/server/response": response,
    "@/lib/server/auth": { requireRole, requireAuth: async () => {
      if (!user) throw new errors.AppError("Sign in", 401, "UNAUTHENTICATED");
      return user;
    } },
    "@/lib/supabase/server": { createServerSupabaseClient: async () => client },
  };
  const shared = load(base + "/shared", deps);
  const routes = {
    list: load(base + "/route", { ...deps, "./shared": shared }).GET,
    single: load(base + "/[notificationId]/read/route", { ...deps, "../../shared": shared }).PATCH,
    all: load(base + "/read-all/route", { ...deps, "../shared": shared }).PATCH,
  };
  async function call(action, options = {}) {
    const headers = { origin, "X-Expected-Vendor-Id": owner.vendor_id, ...options.headers };
    if (options.omit) delete headers["X-Expected-Vendor-Id"];
    const request = new Request(origin + "/api/vendor/notifications" + (options.query ?? ""), {
      headers, method: action === "list" ? "GET" : "PATCH", body: options.body,
    });
    const res = await routes[action](request, { params: Promise.resolve({ notificationId: options.id ?? id }) });
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    return { status: res.status, ...(await res.json()) };
  }
  return { calls, results, call };
}

test("notifications require active linked Vendor authorization on every route", async () => {
  for (const [user, status] of [[null, 401], [{ ...owner, roles: ["client"] }, 403],
    [{ ...owner, account_status: "pending" }, 403], [{ ...owner, vendor_id: null }, 404]]) {
    const h = harness(user);
    for (const action of ["list", "single", "all"]) assert.equal((await h.call(action)).status, status);
    assert.equal(h.calls.length, 0);
  }
});

test("notifications reject overrides, stale identity, foreign origin, mutation bodies and invalid IDs", async () => {
  const h = harness();
  for (const [action, options, status] of [
    ["list", { query: "?user_id=other" }, 400],
    ["list", { headers: { "X-Expected-Vendor-Id": "other" } }, 409],
    ["all", { omit: true }, 409], ["all", { headers: { origin: "https://other.test" } }, 403],
    ["single", { body: '{"is_read":false}' }, 400], ["single", { id: "invalid" }, 400],
  ]) assert.equal((await h.call(action, options)).status, status);
  assert.equal(h.calls.length, 0);
});

test("notifications retrieve all capped pages in order and return accurate empty lists", async () => {
  const h = harness();
  const older = { ...row, notification_id: other, is_read: true, created_at: "2026-12-30T00:00:00Z" };
  h.results.push({ data: [{ ...row, user_id: "secret" }], count: 2 }, { data: [older], count: 2 });
  assert.deepEqual((await h.call("list")).data, { notifications: [row, older], unread_count: 1 });
  assert.deepEqual(h.calls.slice(0, 4), [
    ["vendor_notifications", {}], ["created_at", false], ["notification_id", false], [0, 99],
  ]);
  assert.deepEqual(h.calls.at(-1), [1, 100]);
  h.results.push({ data: [], count: 0 });
  assert.deepEqual((await h.call("list")).data, { notifications: [], unread_count: 0 });
});

test("notifications reject stalled, repeated, malformed and inconsistent pages", async () => {
  for (const page of [{ data: [], count: 2 }, { data: [row], count: 2 },
    { data: [{ ...row, is_read: null }], count: 2 }, { data: [], count: 1 }]) {
    const h = harness();
    h.results.push({ data: [row], count: 2 }, page);
    assert.equal((await h.call("list")).status, 500);
  }
});

test("single read confirms the owned UUID and read state, including retries", async () => {
  const h = harness();
  const saved = { notification_id: id, is_read: true };
  h.results.push({ data: [saved] }, { data: [saved] }, { data: [{ ...saved, notification_id: other }] });
  for (let i = 0; i < 2; i++) {
    assert.deepEqual((await h.call("single")).data, saved);
    assert.deepEqual(h.calls[i], ["vendor_mark_notification_read", { p_notification_id: id }]);
  }
  assert.equal((await h.call("single")).status, 500);
});

test("mark all sends no filters or IDs and confirms actual updates including zero", async () => {
  const h = harness();
  for (const data of [4, 0, -1]) {
    h.results.push({ data });
    const res = await h.call("all");
    if (data < 0) assert.equal(res.status, 500);
    else assert.deepEqual(res.data, { updated_count: data });
    assert.deepEqual(h.calls.at(-1), ["vendor_mark_all_notifications_read", undefined]);
  }
});

test("foreign and missing notifications are indistinguishable and RPC errors sanitized", async () => {
  const h = harness();
  for (const [code, status] of [["PT404",404],["42501",403],["22023",400],["XX000",500]]) {
    h.results.push({ error: { code, message: "private database detail" } });
    const res = await h.call("single");
    assert.equal(res.status, status);
    assert.doesNotMatch(JSON.stringify(res), /private database detail/);
  }
});

const flush = () => new Promise(resolve => setImmediate(resolve));
const ok = data => Response.json({ success: true, data });
function inbox(fetch) {
  const { createInbox, inboxView } = load("app/vendor/notifications/client", {}, { fetch, AbortController });
  const store = createInbox(owner.vendor_id);
  const detach = store.subscribe(() => {});
  return { store, detach, view: tab => inboxView(store.snapshot().items, tab) };
}

test("notification filters, safe routes, Colombo times and global unread count survive tab changes", async () => {
  const notifications = ["package_request","payout_released","chat_message","https://other.test"].map(
    (notification_type, i) => ({ ...row, notification_type, is_read: i === 2 }));
  const { view, detach } = inbox(() => ok({ notifications }));
  await flush();
  assert.equal(view("all").filteredNotifications.length, 4);
  assert.equal(view("all").filteredNotifications[3].trailing.href, undefined);
  for (const [tab, path] of [["requests","package-requests"],["payouts","payouts"],["chat","chat"]]) {
    const { unreadCount, filteredNotifications } = view(tab);
    assert.equal(unreadCount, 3);
    assert.equal(filteredNotifications.length, 1);
    assert.equal(filteredNotifications[0].trailing.href, "/vendor/" + path);
    assert.match(filteredNotifications[0].timestamp, /2 Jan 2027.*01:30/);
  }
  detach();
});

test("mark all blocks duplicate submission and refreshes the entire inbox", async () => {
  let patches = 0;
  const { store, view, detach } = inbox((url, options) => {
    assert.equal(options.headers["X-Expected-Vendor-Id"], owner.vendor_id);
    if (options.method === "PATCH") {
      assert.equal(url, "/api/vendor/notifications/read-all");
      patches++;
      return ok({ updated_count: 2 });
    }
    const item = { ...row, is_read: patches > 0 };
    return ok({ notifications: [item, { ...item, notification_id: other, notification_type: "payout" }] });
  });
  await flush();
  assert.equal(view("requests").unreadCount, 2);
  const saving = store.markAll();
  assert.equal(await store.markAll(), undefined);
  assert.equal(await saving, 2);
  assert.equal(patches, 1);
  assert.equal(view("all").unreadCount, 0);
  detach();
});

test("notifications clear on session end and ignore late reads", async () => {
  let finish, signal;
  const { store, detach } = inbox((_, options) => {
    signal = options.signal;
    return new Promise(resolve => { finish = resolve; });
  });
  detach();
  assert.ok(signal.aborted);
  finish(ok({ notifications: [row] }));
  await flush();
  assert.equal(store.snapshot().items.length, 0);
  assert.equal(store.snapshot().loading, true);
});

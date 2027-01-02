import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { vendorRequire } from "./vendor-dependencies.mjs";

function load(file, dependencies = {}, ext = "ts", globals = {}) {
  const source = readFileSync(new URL(`../${file}.${ext}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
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
const owner = { roles: ["vendor"], vendor_id: "owner", account_status: "active" };
const path = "app/api/vendor/chat";
const deps = { "@/lib/server/errors": errors, "@/lib/server/validation": validation };
const parser = load(path + "/validation", deps);
const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const time = "2026-01-01T12:00:00.123456+00:00";
const msg = { message_id: id, message_text: "hello", sender_name: "Sam", is_mine: false, sent_at: time };
const row = { conversation_id: id, conversation_type: "direct", participant_names: ["Sam"],
  has_client: true, has_team: false, latest_sent_at: time, latest_preview: "hello", unread_count: 2 };

async function call(action, body, result, { user = owner, origin = "https://test.local",
  expected = "owner", conversationId = id, query = "" } = {}) {
  const calls = [];
  const shared = load(path + "/shared", {
    ...deps, "./validation": parser, "@/lib/server/response": response,
    "@/lib/server/auth": { requireRole, requireAuth: async () => {
      if (!user) throw new errors.AppError("Sign in", 401, "UNAUTHENTICATED");
      return user;
    } },
    "@/lib/supabase/server": { createServerSupabaseClient: async () => ({
      rpc(...args) {
        calls.push(args);
        const value = typeof result === "function" ? result(calls.length) : result;
        return { ...value, order() { return this; }, range(start) { this.offset = start; return this; } };
      },
    }) },
  });
  const method = !action ? "GET" : action === "read" ? "PATCH" : "POST";
  const route = load(path + (action ? "/[conversationId]/" + action : "") + "/route",
    { "./shared": shared, "../../shared": shared });
  const res = await route[method](new Request("https://test.local/api/vendor/chat" + query, {
    method, headers: { origin, "content-type": "application/json", "X-Expected-Vendor-Id": expected },
    body: JSON.stringify(body),
  }), { params: Promise.resolve({ conversationId }) });
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  return { status: res.status, json: await res.json(), calls };
}

test("only active linked Vendors with matching session and origin can write", async () => {
  for (const [opts, status] of [
    [{ user: null }, 401], [{ user: { ...owner, roles: ["client"] } }, 403],
    [{ user: { ...owner, account_status: "suspended" } }, 403], [{ user: { ...owner, vendor_id: null } }, 403],
    [{ expected: "another" }, 409], [{ origin: "https://other.local" }, 403],
    [{ conversationId: "bad" }, 400], [{ query: "?sender_id=x" }, 400],
  ]) {
    const res = await call("send", { message_text: "hi" }, null, opts);
    assert.equal(res.status, status);
    assert.equal(res.calls.length, 0);
  }
});

test("exact list counts, capped pages, persistent unread values and empty state", async () => {
  const empty = await call("", undefined, { data: [], count: 0 });
  assert.deepEqual(empty.json.data.conversations, []);
  const res = await call("", undefined, n => ({ data: [n === 1 ? row : { ...row, conversation_id: other }], count: 2 }));
  assert.equal(res.calls.length, 2);
  assert.equal(res.calls[0][2].count, "exact");
  assert.equal(res.json.data.conversations[0].unread_count, 2);
  for (const data of [[], [{ ...row, unread_count: -1 }], [row, row]]) {
    assert.equal((await call("", undefined, { data, count: 2 })).status, 500);
  }
});

test("history uses a paired microsecond cursor and bounded page sizes", async () => {
  const db = { data: [msg], count: 1 };
  const first = await call("messages", {}, db);
  assert.equal(first.calls[0][1].p_limit, 50);
  const res = await call("messages", { limit: 100, before_sent_at: time, before_message_id: other }, db);
  assert.equal(res.calls[0][0], "vendor_conversation_messages");
  assert.equal(res.calls[0][1].p_before_sent_at, time);
  assert.equal(res.calls[0][1].p_before_message_id, other);
  assert.deepEqual(res.json.data.messages, [msg]);
  for (const bad of [{ limit: 101 }, { limit: 0 }, { limit: 1.2 }, { before_sent_at: time },
    { before_message_id: id }, { before_message_id: id, before_sent_at: "invalid" }, { after: id }]) {
    assert.equal((await call("messages", bad, db)).status, 400);
  }
});

test("foreign and missing chats are indistinguishable, RPC errors sanitized", async () => {
  for (const [action, body] of [["send", { message_text: "hello" }], ["messages", {}], ["read", { message_ids: [id] }]]) {
    for (const [code, status] of [["42501", 403], ["22023", 400], ["XXXXX", 500]]) {
      const result = await call(action, body, { error: { code, message: "secret" } });
      assert.equal(result.status, status);
      assert.equal(result.calls.length, 1);
      assert.doesNotMatch(JSON.stringify(result.json), /secret/);
      if (status === 403) assert.deepEqual(result.json,
        (await call(action, body, { error: { code, message: "missing" } }, { conversationId: other })).json);
    }
  }
});

test("send trims text, rejects forged fields and requires a confirmed message", async () => {
  const sent = { ...msg, is_mine: true };
  const res = await call("send", { message_text: " hello " }, { data: [sent] });
  assert.equal(res.status, 201);
  assert.deepEqual(res.json.data.message, sent);
  assert.equal(res.calls[0][0], "vendor_send_message");
  assert.equal(res.calls[0][1].p_message_text, "hello");
  for (const body of [{ message_text: " " }, { message_text: "a".repeat(2001) }, { message_text: "ok", sender_id: id }]) {
    assert.equal((await call("send", body)).status, 400);
  }
  assert.equal((await call("send", { message_text: "hello" }, { data: [msg] })).status, 500);
});

test("read passes exact IDs, safely repeats and enforces the batch bound", async () => {
  for (const changed of [1, 0]) {
    const res = await call("read", { message_ids: [other] }, { data: changed });
    assert.equal(res.calls[0][0], "vendor_mark_conversation_read");
    assert.equal(res.calls[0][1].p_message_ids.join(), other);
    assert.equal(res.json.data.changed, changed);
  }
  for (const ids of [[], ["bad"], Array(101).fill(id), id]) {
    assert.equal((await call("read", { message_ids: ids })).status, 400);
  }
});

const client = globals => load("app/vendor/chat/client", {}, "ts", { AbortController, ...globals });

test("filters, search, Colombo time and stable merge across refreshes", () => {
  const { chatView, filterChats, mergeMessages, formatTime } = client();
  const chats = [chatView(row), chatView({ ...row, has_client: false, has_team: true, unread_count: 0 })];
  for (const tab of ["clients", "team", "unread"]) assert.equal(filterChats(chats, tab, "SAM").length, 1);
  assert.match(formatTime(time), /17:30/);
  const merged = mergeMessages([msg], [msg, { ...msg, message_id: other, sent_at: time.replace("456", "455") }]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].message_id, other);
});

test("only intersecting incoming bubbles in the active visible chat are eligible", () => {
  const document = { hidden: false, hasFocus: () => true };
  const { displayedIds } = client({ document, location: { hash: "#" + id } });
  const entry = { isIntersecting: true, intersectionRatio: 1, target: { isConnected: true, dataset: { incoming: id } } };
  const entries = [entry, { ...entry, isIntersecting: false }, { ...entry, target: { isConnected: true, dataset: {} } }];
  assert.equal(displayedIds(entries, new Set(), id).join(), id);
  assert.equal(displayedIds(entries, new Set([id]), id).length, 0);
  assert.equal(displayedIds(entries, new Set(), other).length, 0);
  document.hidden = true;
  assert.equal(displayedIds(entries, new Set(), id).length, 0);
});

test("failed sends release the submission lock without retry or duplicate submission", async () => {
  const { sendOnce } = client();
  const lock = { current: false };
  let attempts = 0;
  const send = async () => { attempts++; throw new Error("offline"); };
  const first = sendOnce(lock, send);
  await sendOnce(lock, send);
  await assert.rejects(first);
  assert.equal(attempts, 1);
  assert.equal(lock.current, false);
});

test("polling skips overlap and hidden tabs, cleans up and discards stale session responses", async () => {
  const events = new EventTarget();
  let tick, cleared, calls = 0, expired = false;
  events.setInterval = fn => { tick = fn; return 1; };
  events.clearInterval = () => { cleared = true; };
  const { poll, chatApi } = client({ document: events, window: events, fetch: async () => ({ status: 409 }) });
  const api = chatApi("owner", () => { expired = true; });
  const task = poll(async () => { calls++; });
  tick();
  assert.equal(calls, 1);
  await Promise.resolve();
  events.hidden = true;
  tick();
  assert.equal(calls, 1);
  events.hidden = false;
  const pending = api(task.signal);
  task.stop();
  await assert.rejects(pending);
  assert.equal(expired, false);
  assert.ok(cleared && task.signal.aborted);
  events.dispatchEvent(new Event("focus"));
  assert.equal(calls, 1);
  await assert.rejects(api(new AbortController().signal));
  assert.equal(expired, true);
});

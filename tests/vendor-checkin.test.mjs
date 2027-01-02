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

const path = "app/api/vendor/check-in";
const deps = { "@/lib/server/errors": errors, "@/lib/server/validation": validation };
const parser = load(path + "/validation", deps);
const client = load("app/vendor/check-in/client");
const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const event = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const record = {
  assignment_id: id, vendor_checkin_id: other, checkin_time: "2026-10-01T20:00:00.123456+00:00",
  checkin_status: "checked_in", checkin_method: "manual",
};
const row = {
  assignment_id: id, event_id: event, event_name: "Conference", event_date: "2026-10-02",
  start_time: "09:30:00", venue: null, district: null, venue_latitude: 7, venue_longitude: 80,
  event_status: "confirmed", assignment_status: "in_progress", arrival_status: "pending",
  vendor_checkin_id: null, checkin_time: null, checkin_status: null, checkin_method: null,
  can_check_in: true,
};
const manual = { assignment_id: id, method: "manual" };
const gps = () => ({ assignment_id: id, method: "gps", latitude: 7, longitude: 80,
  accuracy_meters: 20, measured_at: new Date().toISOString() });

async function request(body, result, { user = owner, expected = "owner", origin = "https://test.local",
  query = "", content = "application/json" } = {}) {
  const calls = [];
  const route = load(path + "/route", {
    ...deps, "./validation": parser, "@/lib/server/response": response,
    "@/lib/server/auth": { requireRole, requireAuth: async () => {
      if (!user) throw new errors.AppError("Sign in", 401, "UNAUTHENTICATED");
      return user;
    } },
    "@/lib/supabase/server": { createServerSupabaseClient: async () => ({
      rpc(name, args, options) {
        const call = { name, args, options, order: [] };
        calls.push(call);
        return {
          ...(typeof result === "function" ? result(calls.length) : result),
          order(field) { call.order.push(field); return this; },
          range(start, end) { call.range = [start, end]; return this; },
        };
      },
    }) },
  });
  const method = body ? "POST" : "GET";
  const res = await route[method](new Request("https://test.local/api/vendor/check-in" + query, {
    method, headers: { "X-Expected-Vendor-Id": expected, origin, "content-type": content },
    body: body ? JSON.stringify(body) : undefined,
  }));
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  return { status: res.status, json: await res.json(), calls };
}

test("active linked Vendor required, session, origin and JSON checks run before RPC", async () => {
  for (const [opts, status] of [
    [{ user: null }, 401], [{ user: { ...owner, roles: ["client"] } }, 403],
    [{ user: { ...owner, account_status: "suspended" } }, 403], [{ user: { ...owner, vendor_id: null } }, 403],
    [{ expected: "changed" }, 409], [{ query: "?vendor_id=x" }, 400],
    [{ origin: "https://foreign.test" }, 403], [{ content: "text/plain" }, 415],
  ]) {
    const res = await request(manual, null, opts);
    assert.equal(res.status, status);
    assert.equal(res.calls.length, 0);
  }
  assert.equal((await request(null, null, { expected: "changed" })).status, 409);
});

test("empty and capped assignment pages preserve separate services and expose only requested fields", async () => {
  assert.deepEqual((await request(null, { data: [], count: 0 })).json.data.assignments, []);
  const next = { ...row, assignment_id: other, venue_latitude: null, venue_longitude: null, start_time: null };
  const res = await request(null, n => ({ data: [n === 1 ? { ...row, email: "secret" } : next], count: 2 }));
  assert.deepEqual(res.json.data.assignments, [row, next]);
  assert.equal(res.calls[0].name, "vendor_checkin_assignments");
  assert.equal(res.calls[0].options.count, "exact");
  assert.deepEqual(res.calls[0].order, ["event_date", "start_time", "assignment_id"]);
  assert.deepEqual(res.calls[1].range, [1, 100]);
  assert.equal(client.optionsFor(next).gps, null);
  assert.equal(client.optionsFor(next).manual, true);
  assert.match(client.eventTime(row), /09:30/);
  assert.doesNotMatch(client.eventTime(next), /Start time/);
});

test("incomplete lists, invalid pins and partial arrival records fail closed", async () => {
  for (const result of [{ data: [], count: 1 }, { data: [row, row], count: 2 },
    ...[{ venue_latitude: null }, { venue_longitude: Infinity }, { event_date: "2026-02-30" },
      { checkin_method: "manual" }, { vendor_checkin_id: id }, { can_check_in: 1 },
      { ...record, checkin_status: "verified" }].map(fields => ({ data: [{ ...row, ...fields }], count: 1 }))]) {
    assert.equal((await request(null, result)).status, 500);
  }
});

test("manual rejects GPS fields, ownership overrides, invalid IDs and unsupported methods", async () => {
  for (const fields of [{ latitude: null }, { longitude: 1 }, { accuracy_meters: 10 }, { measured_at: "x" },
    { vendor_id: id }, { checked_by: id }, { user_id: id }, { status: "verified" },
    { checkin_time: record.checkin_time }, { assignment_id: "bad" }, { method: "qr" }]) {
    const res = await request({ ...manual, ...fields });
    assert.equal(res.status, 400);
    assert.equal(res.calls.length, 0);
  }
});

test("GPS rejects missing, invalid, stale, future and inaccurate measurements", async () => {
  for (const fields of [{ latitude: 91 }, { longitude: -181 }, { latitude: null }, { longitude: "80" },
    { accuracy_meters: 0 }, { accuracy_meters: 50.01 }, { accuracy_meters: -1 }, { measured_at: undefined },
    { measured_at: "invalid" }, { measured_at: new Date(Date.now() - 61000).toISOString() },
    { measured_at: new Date(Date.now() + 60000).toISOString() }]) {
    const res = await request({ ...gps(), ...fields });
    assert.equal(res.status, 400);
    assert.equal(res.calls.length, 0);
  }
  assert.throws(() => parser.parseCheckin({ ...gps(), latitude: Infinity }));
});

test("manual confirmation, persistent list state, GPS follow-up and idempotent manual retry", async () => {
  const first = await request(manual, { data: [record] });
  assert.equal(first.calls[0].name, "vendor_record_checkin");
  assert.deepEqual({ ...first.calls[0].args }, { p_assignment_id: id, p_method: "manual",
    p_latitude: null, p_longitude: null, p_accuracy_meters: null, p_measured_at: null });
  assert.deepEqual(first.json.data.checkin, record);
  const loaded = await request(null, { data: [{ ...row, ...record }], count: 1 });
  const saved = loaded.json.data.assignments[0];
  assert.match(client.arrivalLabel(saved), /Vendor-reported manual/);
  assert.match(client.arrivalTime(saved.checkin_time), /01:30/);
  assert.equal(client.optionsFor(saved).manual, false);
  assert.ok(client.optionsFor(saved).gps);
  const follow = { ...record, vendor_checkin_id: event, checkin_method: "gps" };
  const body = gps();
  for (const payload of [body, body, manual]) {
    const res = await request(payload, { data: [follow] });
    assert.deepEqual(res.json.data.checkin, follow);
    if (payload === body) {
      assert.equal(res.calls[0].args.p_measured_at, body.measured_at);
      assert.equal(res.calls[0].args.p_accuracy_meters, 20);
    }
  }
  assert.match(client.arrivalLabel(follow), /Vendor-reported GPS/);
  assert.equal(client.optionsFor({ ...row, ...follow }).gps, null);
  assert.equal((await request(body, { data: [record] })).status, 500);
  assert.equal((await request(manual, { data: [{ ...record, assignment_id: other }] })).status, 500);
});

test("foreign, missing, outside-zone and ineligible RPC errors are sanitized", async () => {
  for (const [code, message, status] of [["42501", "foreign", 403], ["42501", "missing", 403],
    ["22023", "outside zone", 400], ["22023", "missing pin", 400], ["22023", "cancelled", 400],
    ["22023", "manager decision", 400], ["XX000", "private detail", 500]]) {
    const res = await request(gps(), { error: { code, message } });
    assert.equal(res.status, status);
    assert.ok(!JSON.stringify(res.json).includes(message));
  }
});

test("manager decisions and ineligible assignments disable both methods", async () => {
  for (const fields of [{ event_status: "cancelled" }, { assignment_status: "pending" },
    { can_check_in: false }, { arrival_status: "no_show" },
    ...["verified", "rejected", "late", "checked_in"].map(checkin_status =>
      ({ ...record, checkin_method: null, checkin_status, can_check_in: false }))]) {
    const res = await request(null, { data: [{ ...row, ...fields }], count: 1 });
    const current = res.json.data.assignments[0];
    assert.equal(client.optionsFor(current).gps, null);
    assert.equal(client.optionsFor(current).manual, false);
    if (fields.checkin_status === "verified") assert.match(client.arrivalLabel(current), /Independently verified/);
  }
});

test("location preview uses the selected pin, freshness and distance plus accuracy", () => {
  const pin = client.optionsFor(row).gps;
  const start = Date.now();
  const evaluate = (latitude, accuracy, timestamp = start) =>
    client.evaluateLocation({ coords: { latitude, longitude: 80, accuracy }, timestamp }, start, pin).status;
  assert.equal(evaluate(7, 50), "within");
  assert.equal(evaluate(7.0016, 40), "unreliable");
  assert.equal(evaluate(7.1, 10), "outside");
  assert.equal(evaluate(7, 0), "unreliable");
  assert.equal(evaluate(7, 10, start - 1), "unreliable");
});

test("aborted Vendor requests discard stale responses and session conflicts require revalidation", async () => {
  const pending = Promise.withResolvers();
  const api = load("app/vendor/check-in/client", {}, "ts", {
    fetch: async (url, options) => {
      assert.equal(url, "/api/vendor/check-in");
      assert.equal(options.headers["X-Expected-Vendor-Id"], "owner");
      return pending.promise;
    },
  });
  const controller = new AbortController();
  const work = api.checkinRequest("owner", controller.signal);
  controller.abort();
  pending.resolve(new Response(null, { status: 409 }));
  await assert.rejects(work, { name: "AbortError" });
  await assert.rejects(api.checkinRequest("owner", new AbortController().signal), api.SessionError);
});

test("page takes a second GPS reading, blocks duplicate clicks and drops callbacks after unmount", async () => {
  const jsx = (type, props) => ({ type, props });
  const slots = [];
  let cursor = 0;
  let cleanup;
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = value; }];
    },
    useRef(initial) {
      const i = cursor++;
      return slots[i] ??= { current: initial };
    },
    useEffect() {},
    useLayoutEffect(fn) { cleanup = fn(); },
  };
  const readings = [];
  const posts = [];
  const saved = [];
  const page = load("app/vendor/check-in/page", {
    react, "react/jsx-runtime": { jsx, jsxs: jsx }, "next/link": { default: "a" },
    "../profile/store": { useVendorProfile: () => ({ session: 1, profile: { vendorId: "owner" } }) },
    "./client": {
      ...client,
      readLocation(pin) {
        assert.equal(pin.latitude, row.venue_latitude);
        const gate = Promise.withResolvers();
        readings.push(gate);
        return gate.promise;
      },
      async checkinRequest(vendor, signal, body) {
        posts.push({ vendor, body });
        return { checkin: { ...record, checkin_method: "gps" } };
      },
    },
  }, "tsx", { AbortController });
  const list = page.default().props.children[1];
  // Seed the assignment list in the hook harness, then render its actual arrival controls.
  slots[0] = [row];
  const panel = list.type(list.props).props.children.at(-1);
  slots.length = 0;
  function render() {
    cursor = 0;
    const buttons = [];
    function visit(node) {
      if (Array.isArray(node)) node.forEach(visit);
      else if (node?.type === "button") buttons.push(node.props);
      else if (node?.props) visit(node.props.children);
    }
    visit(panel.type({ ...panel.props, setBusy() {}, confirmed: value => saved.push(value) }));
    return text => buttons.find(button => button.children === text);
  }
  const reading = latitude => ({ status: "within", measurement: {
    latitude, longitude: 80, accuracy: 10, measuredAt: Date.now(), distance: 1,
  } });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const preview = render()("Check my location");
  preview.onClick();
  readings[0].resolve(reading(7));
  await flush();
  assert.equal(posts.length, 0);
  const confirm = render()("Confirm my arrival");
  assert.equal(confirm.disabled, false);
  confirm.onClick();
  confirm.onClick();
  assert.equal(readings.length, 2);
  readings[1].resolve(reading(7.0001));
  await flush();
  assert.equal(posts.length, 1);
  assert.equal(posts[0].body.latitude, 7.0001);
  assert.equal(posts[0].body.assignment_id, id);
  assert.equal(saved[0].checkin_method, "gps");
  render()("Confirm my arrival").onClick();
  cleanup();
  readings[2].resolve(reading(7));
  await flush();
  assert.equal(posts.length, 1);
});

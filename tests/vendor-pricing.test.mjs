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
  vm.runInNewContext(outputText, { exports, URL, AbortController, ...globals, require: vendorRequire(dependencies) });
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
const vendor = { roles: ["vendor"], account_status: "active", vendor_id: "owner" };
const input = { rule_name: "Holiday", service_id: null, start_date: "2028-02-29", end_date: "2028-02-29",
  direction: "increase", adjustment_percent: 10.25 };
const rule = { ...input, pricing_rule_id: id, enabled: false, service_id: id, service_active: false, service_name: "Portraits" };
const origin = "https://eventhub.test";
const route = "app/api/vendor/pricing";

function api(user = vendor, result = { data: id }) {
  const calls = [];
  const client = {
    rpc(name, args) {
      calls.push([name, { ...args }]);
      if (name !== "vendor_pricing_rules") return result;
      return {
        order() { return this; },
        range(offset) { return Array.isArray(result) ? result[offset] : result; },
      };
    },
  };
  const dependencies = {
    "@/lib/server/errors": errors, "@/lib/server/response": response, "@/lib/server/validation": validation,
    "@/lib/server/auth": { requireRole, async requireAuth() {
      if (!user) throw new errors.AppError("Sign in", 401, "UNAUTHENTICATED");
      return user;
    } },
    "@/lib/supabase/server": { createServerSupabaseClient: async () => client },
  };
  const shared = load(route + "/shared", dependencies);
  const handlers = {
    ...load(route + "/route", { ...dependencies, "./shared": shared }),
    ...load(route + "/[ruleId]/route", { ...dependencies, "../shared": shared }),
  };
  async function send(method, body, options = {}) {
    const headers = { origin, "content-type": "application/json", "X-Expected-Vendor-Id": vendor.vendor_id, ...options.headers };
    if (options.omitOwner) delete headers["X-Expected-Vendor-Id"];
    const request = new Request(origin + "/api/vendor/pricing" + (options.query ?? ""), {
      headers, method, body: typeof body === "string" ? body : JSON.stringify(body),
    });
    const res = await handlers[method](request, { params: Promise.resolve({ ruleId: options.id ?? id }) });
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    return { status: res.status, ...(await res.json()) };
  }
  return { send, calls };
}

test("pricing requires an active linked Vendor session", async () => {
  for (const [user, status] of [[null, 401], [{ ...vendor, roles: ["client"] }, 403],
    [{ ...vendor, account_status: "pending" }, 403], [{ ...vendor, vendor_id: null }, 404]]) {
    const h = api(user);
    assert.equal((await h.send("GET")).status, status);
    assert.equal(h.calls.length, 0);
  }
});

test("pricing enforces origin, expected identity, JSON and strict fields", async () => {
  const h = api();
  for (const [method, body, options, status] of [
    ["GET", undefined, { headers: { "X-Expected-Vendor-Id": "other" } }, 409],
    ["GET", undefined, { query: "?vendor_id=other" }, 400],
    ["PATCH", { enabled: true }, { omitOwner: true }, 409],
    ["POST", input, { headers: { origin: "https://other.test" } }, 403],
    ["POST", input, { headers: { "content-type": "text/plain" } }, 415],
    ["POST", "{", {}, 400], ["POST", { ...input, vendor_id: id }, {}, 400],
    ["PATCH", { enabled: true }, { id: "invalid" }, 400],
    ["PATCH", { enabled: "false" }, {}, 400], ["PATCH", { enabled: false, user_id: id }, {}, 400],
  ]) assert.equal((await h.send(method, body, options)).status, status);
  assert.equal(h.calls.length, 0);
});

test("pricing GET preserves paused inactive rules, handles capped pages and real empty lists", async () => {
  const second = { ...rule, pricing_rule_id: "second", service_id: null };
  const h = api(vendor, [{ data: [rule], count: 2 }, { data: [second], count: 2 }]);
  assert.deepEqual((await h.send("GET")).data.rules, [rule, second]);
  assert.deepEqual(h.calls[0], ["vendor_pricing_rules", {}]);
  assert.deepEqual((await api(vendor, { data: [], count: 0 }).send("GET")).data.rules, []);
  assert.equal((await api(vendor, { data: [], count: 1 }).send("GET")).status, 500);
});

test("pricing creates all-service and individual rules at inclusive limits", async () => {
  for (const [service_id, direction, adjustment_percent] of [
    [null, "increase", 999999.99], [id, "decrease", 100], [id, "increase", 0.01],
  ]) {
    const h = api();
    const result = await h.send("POST", { ...input, service_id, direction, adjustment_percent });
    assert.equal(result.status, 201);
    assert.equal(result.data.pricing_rule_id, id);
    assert.deepEqual(h.calls, [["vendor_create_pricing_rule", {
      p_service_id: service_id, p_rule_name: input.rule_name, p_direction: direction,
      p_adjustment_percent: adjustment_percent, p_start_date: input.start_date, p_end_date: input.end_date,
    }]]);
  }
});

test("pricing rejects malformed dates, name, service, direction and excess precision before RPC", async () => {
  const h = api();
  for (const change of [{ rule_name: " " }, { rule_name: "a".repeat(201) }, { service_id: "demo" },
    { start_date: "2027-02-29" }, { end_date: "2028-02-28" }, { direction: "flat" },
    { direction: "decrease", adjustment_percent: 100.01 },
    ...[0, -1, 1.001, 1000000, "10", null].map(adjustment_percent => ({ adjustment_percent }))]) {
    assert.equal((await h.send("POST", { ...input, ...change })).status, 400);
  }
  assert.equal((await h.send("POST", JSON.stringify(input).replace("10.25", "10.25000000000000001"))).status, 400);
  assert.equal(h.calls.length, 0);
});

test("pricing PATCH confirms both false and true and rejects mismatched confirmations", async () => {
  for (const enabled of [false, true]) {
    const h = api(vendor, { data: enabled });
    assert.deepEqual((await h.send("PATCH", { enabled })).data, { pricing_rule_id: id, enabled });
    assert.deepEqual(h.calls, [["vendor_set_pricing_rule_enabled", { p_pricing_rule_id: id, p_enabled: enabled }]]);
  }
  assert.equal((await api(vendor, { data: true }).send("PATCH", { enabled: false })).status, 500);
});

test("pricing sanitizes authorization, duplicate, unavailable service and foreign rule errors", async () => {
  for (const [code, status] of [["42501",403],["22023",400],["PT404",404],["PT409",409],["XX000",500]]) {
    const h = api(vendor, { error: { code, message: "private SQL" } });
    for (const res of [await h.send("POST", input), await h.send("PATCH", { enabled: true })]) {
      assert.equal(res.status, status);
      assert.doesNotMatch(JSON.stringify(res), /private SQL/);
    }
  }
});

const storePath = "app/vendor/pricing/store";
test("Colombo dates and inclusive pricing states, numeric preview", () => {
  const { ruleStatus, pricingDay, adjustedPrice } = load(storePath);
  const today = pricingDay.format(new Date("2028-02-28T19:00:00Z"));
  assert.equal(today, "2028-02-29");
  assert.equal(ruleStatus(rule, today), "Paused");
  const active = { ...rule, enabled: true, service_active: true };
  assert.equal(ruleStatus(active, today), "Active");
  assert.equal(ruleStatus(active, "2028-02-28"), "Scheduled");
  assert.equal(ruleStatus(active, "2028-03-01"), "Expired");
  assert.equal(adjustedPrice(2500.5, "decrease", 100), 0);
  assert.equal(adjustedPrice(1000, "increase", 25), 1250);
});

const flush = () => new Promise(resolve => setImmediate(resolve));
test("pricing store uses active numeric services, refreshes confirmed records and blocks duplicate submits", async () => {
  const calls = [];
  let saved = false;
  const { createPricingStore } = load(storePath, {}, { fetch: async (url, options) => {
    assert.equal(options.headers["X-Expected-Vendor-Id"], vendor.vendor_id);
    calls.push(options.method);
    let data;
    if (options.method === "POST") {
      saved = true;
      data = { pricing_rule_id: id };
    } else if (url.endsWith("/services")) {
      data = { services: [{ is_active: true, base_price: 5000.25 }, { is_active: false }] };
    } else data = { rules: saved ? [rule] : [] };
    return Response.json({ success: true, data });
  } });
  const store = createPricingStore(vendor.vendor_id);
  const detach = store.subscribe(() => {});
  await flush();
  assert.equal(store.snapshot().services.length, 1);
  assert.equal(store.snapshot().services[0].base_price, 5000.25);
  const saving = store.save(input);
  assert.equal(await store.save(input), false);
  assert.equal(await saving, true);
  assert.deepEqual(calls, ["GET","GET","POST","GET","GET"]);
  assert.equal(store.snapshot().rules[0].pricing_rule_id, id);
  detach();
  assert.equal(store.snapshot().rules.length, 0);
});

test("pricing store aborts stale reads and distinguishes failures from empty results", async () => {
  const signals = [];
  const { createPricingStore } = load(storePath, {}, { fetch: async (_, options) => {
    signals.push(options.signal);
    return new Response(null, { status: 403 });
  } });
  const store = createPricingStore(vendor.vendor_id);
  store.subscribe(() => {})();
  assert.ok(signals.every(signal => signal.aborted));
  const detach = store.subscribe(() => {});
  await flush();
  assert.equal(store.snapshot().ready, false);
  assert.ok(store.snapshot().error);
  detach();
});

test("pricing dates reject calendar rollover and preserve written leap days", () => {
  const { parseDate } = load("app/vendor/pricing/validation");
  assert.equal(parseDate("29 Feb 2024"), "2024-02-29");
  assert.equal(parseDate("2025-02-29"), null);
});

test("pricing preview and submission honor percentage and name boundaries", () => {
  const { validateAdjustment, validateRule } = load("app/vendor/pricing/validation");
  const draft = { direction: "decrease", amount: "100", name: "a".repeat(200), serviceId: null };
  assert.equal(validateAdjustment(draft).amountError, undefined);
  assert.ok(validateAdjustment({ ...draft, amount: "100.01" }).amountError);
  const increase = { ...draft, direction: "increase", amount: "999999.99" };
  assert.equal(validateAdjustment(increase).amountError, undefined);
  assert.ok(validateAdjustment({ ...increase, amount: "1000000" }).amountError);
  const check = rule => validateRule(rule, "2026-02-01", "2026-01-01", false).nextErrors;
  assert.equal(check(draft).name, undefined);
  assert.ok(check(draft).to);
  assert.ok(check({ ...draft, name: draft.name + "b" }).name);
});

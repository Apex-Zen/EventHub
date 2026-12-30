import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { vendorRequire } from "./vendor-dependencies.mjs";

function load(file, dependencies = {}, globals = {}) {
  const source = readFileSync(new URL("../" + file + ".ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, URL, ...globals, require: vendorRequire(dependencies) });
  return exports;
}

const errors = load("lib/server/errors");
const deps = { "@/lib/server/errors": errors, "next/server": { NextResponse: Response } };
deps["@/lib/server/validation"] = load("lib/server/validation", deps);
deps["@/lib/server/response"] = load("lib/server/response", deps);
const { requireRole } = load("lib/server/auth", deps);
const vendor = crypto.randomUUID();
const session = { vendor_id: vendor, roles: ["vendor"], account_status: "active" };
const date = "2028-02-29";
const record = {
  availability_id: crypto.randomUUID(), available_date: date, availability_status: "unavailable",
  day_blocked: true, night_blocked: true, block_reason: "Family",
};
const origin = "https://eventhub.test";
const valid = { date, slots: ["Day", "Night"], reason: "  Family  " };
const calls = [];
let user, result;
const client = {
  from(name) { calls.push(name); return this; },
  select(fields) { calls.push(fields); return this; },
  eq(...args) { calls.push(args); return this; },
  gte(...args) { calls.push(args); return this; },
  lt(...args) { calls.push(args); return this; },
  order() { return result; },
  rpc(name, args) { calls.push([name, { ...args }]); return this; },
  single() { return result; },
};
deps["@/lib/server/auth"] = { requireRole, requireAuth() {
  if (!user) throw new errors.AppError("Sign in", 401, "UNAUTHENTICATED");
  return user;
} };
deps["@/lib/supabase/server"] = { createServerSupabaseClient: async () => client };
const shared = load("app/api/vendor/diary/shared", deps);
const { GET } = load("app/api/vendor/diary/route", { ...deps, "./shared": shared });
const { POST } = load("app/api/vendor/diary/blocks/route", { ...deps, "../shared": shared });
const { DELETE } = load("app/api/vendor/diary/blocks/[date]/route", { ...deps, "../../shared": shared });

function request(method, query, body, headers = {}) {
  return new Request(origin + "/api/vendor/diary" + query, {
    method, headers: { origin, "Content-Type": "application/json", "X-Expected-Vendor-Id": vendor, ...headers },
    body: JSON.stringify(body),
  });
}
const post = (body = valid, headers) => POST(request("POST", "/blocks", body, headers));
const remove = (value = date, query = "?slot=Day") => DELETE(request("DELETE", "/blocks/" + value + query),
  { params: Promise.resolve({ date: value }) });

test.beforeEach(() => {
  user = session;
  result = { data: { ...record, vendor_id: vendor } };
  calls.length = 0;
});

test("all diary routes require an active Vendor with a linked identity", async () => {
  for (const [identity, status] of [[null, 401], [{ ...session, roles: ["client"] }, 403],
    [{ ...session, account_status: "pending" }, 403], [{ ...session, vendor_id: null }, 404],
    [{ ...session, vendor_id: crypto.randomUUID() }, 409]]) {
    user = identity;
    for (const response of await Promise.all([GET(request("GET", "?month=2028-02")), post(), remove()])) {
      assert.equal(response.status, status);
    }
  }
  assert.deepEqual(calls, []);
});

test("month query selects only diary fields and filters owner and exclusive year boundary", async () => {
  result = { data: [] };
  const response = await GET(request("GET", "?month=2027-12"));
  assert.deepEqual(await response.json(), { success: true, data: { availability: [] } });
  assert.deepEqual(calls, ["vendor_availability",
    "availability_id, available_date, availability_status, day_blocked, night_blocked, block_reason",
    ["vendor_id", vendor], ["available_date", "2027-12-01"], ["available_date", "2028-01-01"]]);
  result = { data: [record] };
  assert.deepEqual((await (await GET(request("GET", "?month=2028-02"))).json()).data.availability, [record]);
  assert.deepEqual(calls.at(-1), ["available_date", "2028-03-01"]);
});

test("invalid months, impossible dates, duplicate slots and ownership inputs never reach Supabase", async () => {
  for (const month of ["", "2027-00", "2027-13", "2027-1", "2027-01-15", "2027-01&vendor_id=x"]) {
    assert.equal((await GET(request("GET", "?month=" + month))).status, 400);
  }
  for (const change of [{ date: "2027-02-29" }, { date: "2028-04-31" }, { date: "2028-2-1" },
    { slots: [] }, { slots: ["Day", "Day"] }, { slots: ["day"] }, { slots: "Night" },
    { vendor_id: vendor }, { user_id: "x" }, { reason: 2 }, { reason: "a".repeat(501) }]) {
    assert.equal((await post({ ...valid, ...change })).status, 400);
  }
  assert.equal((await remove("2028-02-30")).status, 400);
  for (const query of ["", "?slot=day", "?slot=Day&slot=Night", "?slot=Day&auth_user_id=x"]) {
    assert.equal((await remove(date, query)).status, 400);
  }
  assert.equal((await post(valid, { origin: "https://other.test" })).status, 403);
  assert.equal((await post(valid, { "Content-Type": "text/plain" })).status, 415);
  assert.deepEqual(calls, []);
});

test("block uses session RPC and returns the confirmed row without ownership fields", async () => {
  assert.deepEqual((await (await post()).json()).data.availability, record);
  await post({ date, slots: ["Night"], reason: " " });
  assert.deepEqual(calls, [
    ["vendor_block_slots", { p_date: date, p_day: true, p_night: true, p_reason: "Family" }],
    ["vendor_block_slots", { p_date: date, p_day: false, p_night: true, p_reason: null }],
  ]);
});

test("unblock sends only date and slot and retains the remaining slot and reason", async () => {
  result.data.day_blocked = false;
  assert.deepEqual((await (await remove()).json()).data.availability, { ...record, day_blocked: false });
  assert.deepEqual(calls, [["vendor_unblock_slot", { p_date: date, p_slot: "Day" }]]);
});

test("sanitize protected or duplicate conflicts, authorization, validation and database errors", async () => {
  for (const [code, status] of [["PT409", 409], ["42501", 403], ["22023", 400], ["XX000", 500]]) {
    result = { error: { code, message: "private SQL details" } };
    for (const response of [await post(), await remove()]) {
      assert.equal(response.status, status);
      assert.doesNotMatch(await response.text(), /private SQL/);
    }
  }
  result = { data: { ...record, vendor_id: crypto.randomUUID() } };
  assert.equal((await post()).status, 500);
});

test("calendar distinguishes protected dates from manually removable slots", () => {
  const { mapAvailability } = load("app/vendor/diary/client");
  const timestamp = Date.parse(date);
  assert.equal(mapAvailability([]).baseSlots[timestamp], undefined);
  for (const [status, badge] of [["booked", "booked"], ["reserved", "held"], ["unavailable", "blocked"], ["available", undefined]]) {
    const mapped = mapAvailability([{ ...record, availability_status: status, day_blocked: false, night_blocked: false }]);
    assert.equal(mapped.blocked.length, 0);
    assert.equal(mapped.baseSlots[timestamp]?.Day, badge);
    assert.equal(mapped.baseSlots[timestamp]?.Night, badge);
  }
  const { blocked } = mapAvailability([{ ...record, day_blocked: false }]);
  assert.deepEqual([...blocked[0].slots], ["Night"]);
  assert.equal(blocked[0].reason, "Family");
  assert.deepEqual([...mapAvailability([record]).blocked[0].slots], ["Day", "Night"]);
});

import { renderToStaticMarkup } from "react-dom/server";
import * as jsxRuntime from "react/jsx-runtime";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

function load(file, dependencies = {}, ext = "ts", globals = {}) {
  const source = readFileSync(new URL(`../${file}.${ext}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, URL, ...globals, require: (name) => dependencies[name] });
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
const path = "app/api/vendor/reviews";
const deps = { "@/lib/server/errors": errors, "@/lib/server/validation": validation };
const parser = load(path + "/validation", deps);
const empty = {
  summary: { total_reviews: 0, average_rating: null, five_star_count: 0, five_star_percentage: 0,
    rating_counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } },
  recent_reviews: [],
};
const data = {
  summary: { total_reviews: 21, average_rating: 4.81, five_star_count: 20, five_star_percentage: 95.24,
    rating_counts: { 1: 1, 2: 0, 3: 0, 4: 0, 5: 20 } },
  recent_reviews: Array.from({ length: 20 }, (_, i) => ({
    review_id: "aaaaaaaa-aaaa-4aaa-8aaa-" + String(20 - i).padStart(12, "0"),
    rating: 5, client_name: "Client " + i, event_name: i ? "Concert" : null,
    comment: i ? "Excellent sound" : null, created_at: new Date(Date.UTC(2026, 1, 20 - i)).toISOString(),
  })),
};

async function get({ user = owner, result = { data }, expected = "owner", query = "" } = {}) {
  const calls = [];
  const { GET } = load(path + "/route", {
    ...deps, "./validation": parser, "@/lib/server/response": response,
    "@/lib/server/auth": { requireRole, requireAuth: async () => {
      if (!user) throw new errors.AppError("Sign in", 401, "UNAUTHENTICATED");
      return user;
    } },
    "@/lib/supabase/server": { createServerSupabaseClient: async () => ({
      rpc(...args) { calls.push(args); return result; },
    }) },
  });
  const res = await GET(new Request("https://test.local/api/vendor/reviews" + query, {
    headers: { "X-Expected-Vendor-Id": expected },
  }));
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  return { status: res.status, json: await res.json(), calls };
}

test("reviews require active linked Vendors and reject stale identities or ownership overrides", async () => {
  for (const [options, status] of [
    [{ user: null }, 401], [{ user: { ...owner, roles: ["client"] } }, 403],
    [{ user: { ...owner, account_status: "pending" } }, 403], [{ user: { ...owner, vendor_id: null } }, 404],
    [{ expected: "other" }, 409], [{ query: "?vendor_id=other" }, 400],
  ]) {
    const res = await get(options);
    assert.equal(res.status, status);
    assert.deepEqual(res.calls, []);
  }
});

test("reviews use the no-argument RPC, preserve full aggregates and strip unrelated fields", async () => {
  const extra = structuredClone(data);
  extra.recent_reviews[0].email = "private";
  extra.summary.auth_user_id = "private";
  const res = await get({ result: { data: extra } });
  assert.deepEqual(res.calls, [["vendor_reviews"]]);
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.data, data);
  assert.deepEqual((await get({ result: { data: empty } })).json.data, empty);
});

test("reviews sanitize RPC failures and reject malformed aggregates and lists", async () => {
  for (const [code, status] of [["42501",403],["XX000",500]]) {
    const res = await get({ result: { error: { code, message: "private SQL" } } });
    assert.equal(res.status, status);
    assert.doesNotMatch(JSON.stringify(res.json), /private SQL/);
  }
  for (const bad of [null, {}, { ...empty, summary: { ...empty.summary, average_rating: 0 } },
    { ...data, summary: { ...data.summary, five_star_percentage: 100 } },
    { ...data, recent_reviews: [] }, { ...data, recent_reviews: [...data.recent_reviews].reverse() },
    ...[{ rating: 6 }, { created_at: "bad" }, { review_id: "invalid" }, { comment: 10 }].map(change => ({
      ...data, recent_reviews: [{ ...data.recent_reviews[0], ...change }, ...data.recent_reviews.slice(1)],
    }))]) {
    assert.equal((await get({ result: { data: bad } })).status, 500);
  }
});

const Cards = load("app/vendor/reviews/review-cards", { "react/jsx-runtime": jsxRuntime }, "tsx").default;
test("reviews render actual counts, proportional bars, nullable fields and newest-first names", () => {
  const html = renderToStaticMarkup(Cards({ data }));
  for (const value of ["4.81", "95.24%", "20 of 21", "★★★★★", "No comment provided.", "Concert", "Excellent sound"]) {
    assert.ok(html.includes(value), value);
  }
  assert.ok(html.indexOf("Client 0") < html.indexOf("Client 19"));
  assert.match(html, /width:95\.23/);
  assert.doesNotMatch(html, /null|undefined|Ishara/);
});

test("zero reviews render no score and five empty bars", () => {
  const html = renderToStaticMarkup(Cards({ data: empty }));
  assert.match(html, /No reviews yet/);
  assert.match(html, />—</);
  assert.equal(html.match(/width:0%/g).length, 5);
  assert.doesNotMatch(html, /NaN|Infinity|4\.8/);
});

test("reviews cancel late responses when a Vendor session ends", async () => {
  let finish, cleanup, options;
  const updates = [];
  const profile = { session: 1, profile: { vendorId: "owner" } };
  const Page = load("app/vendor/reviews/page", {
    "react/jsx-runtime": jsxRuntime,
    react: { useState: value => [value, next => updates.push(next)], useEffect: run => { cleanup = run(); } },
    "../profile/store": { useVendorProfile: () => profile },
    "./review-cards": { default: Cards },
  }, "tsx", { AbortController, fetch: (url, init) => {
    assert.equal(url, "/api/vendor/reviews");
    options = init;
    return new Promise(resolve => { finish = resolve; });
  } }).default;
  const view = Page().props.children.at(-1);
  view.type(view.props);
  assert.equal(options.headers["X-Expected-Vendor-Id"], "owner");
  profile.session++;
  assert.notEqual(Page().props.children.at(-1).key, view.key);
  cleanup();
  assert.ok(options.signal.aborted);
  finish(Response.json({ success: true, data }));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(updates, []);
});

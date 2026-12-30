import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import sharp from "sharp";
import { vendorRequire } from "./vendor-dependencies.mjs";

function load(file, dependencies = {}, globals = {}) {
  const source = readFileSync(new URL("../" + file + ".ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, URL, Blob, Buffer, crypto, ...globals,
    require: vendorRequire(dependencies) });
  return exports;
}

const errors = load("lib/server/errors");
const deps = { "@/lib/server/errors": errors, "next/server": { NextResponse: Response } };
deps["@/lib/server/response"] = load("lib/server/response", deps);
deps["@/lib/server/validation"] = load("lib/server/validation", deps);
const { requireRole } = load("lib/server/auth", deps);
const vendor = crypto.randomUUID(), uid = crypto.randomUUID(), id = crypto.randomUUID();
const key = vendor + "/" + id + ".webp", old = uid + "/" + id + ".webp";
const owner = { vendor_id: vendor, auth_user_id: crypto.randomUUID(), user_id: uid,
  account_status: "active", roles: ["vendor"], profile_image: old };
const row = { portfolio_id: id, vendor_id: vendor, image_url: key, description: "Garden" };
const url = "https://example.invalid/display";
const origin = "https://eventhub.test";
const image = await sharp({ create: { width: 4, height: 4, channels: 3, background: "blue" } }).webp().toBuffer();

function harness(options = {}) {
  const calls = [];
  const client = {
    from(table) { calls.push(["table", table]); return this; },
    select() { return this; },
    eq(...args) { calls.push(args); return this; },
    order(name, { ascending }) { calls.push([name, ascending]); return this; },
    range(...args) { calls.push(args); return options.page ?? { count: 1, data: [row] }; },
    maybeSingle() { return { data: options.missing ? null : options.row ?? row }; },
  };
  const admin = {
    storage: { from(bucket) {
      return {
        upload(path) { calls.push(["upload", bucket, path]); return options.upload ?? { data: { path } }; },
        createSignedUrl(path) { calls.push(["sign", bucket, path]); return options.sign ?? { data: { signedUrl: url } }; },
        remove([path]) { calls.push(["remove", bucket, path]); return options.remove ?? { data: [{ name: path }] }; },
      };
    } },
    rpc(name, args) {
      calls.push(["rpc", name, args]);
      if (options.timeout) throw new Error("private detail");
      return options.rpc ?? { data: true };
    },
  };
  const d = { ...deps, sharp: { default: sharp }, "node:crypto": { randomUUID },
    "@/lib/server/auth": { requireRole, requireAuth() {
      if (options.anonymous) throw new errors.AppError("Sign in", 401, "UNAUTHENTICATED");
      return { ...owner, ...options.user };
    } },
    "@/lib/supabase/server": { createServerSupabaseClient: () => client },
    "@/lib/supabase/admin": { createAdminSupabaseClient: () => admin },
  };
  d["@/lib/server/vendor-images"] = load("lib/server/vendor-images", d);
  d["../services/validation"] = load("app/api/vendor/services/validation", d);
  d["../image-mutations"] = d["../../image-mutations"] = load("app/api/vendor/image-mutations", d);
  const routes = { ...load("app/api/vendor/portfolio/route", d),
    ...load("app/api/vendor/portfolio/[portfolioId]/route", d),
    ...load("app/api/vendor/profile/image/route", d) };
  const profile = load("app/api/vendor/profile/route", d);
  return { calls, profile, async run(method, body = image, headers = {}, query = "") {
    const request = new Request(origin + "/api/vendor/portfolio" + query, {
      method, headers: { origin, "content-type": "image/webp", "X-Expected-Vendor-Id": vendor, ...headers },
      body: ["POST", "PUT"].includes(method) ? body : undefined,
    });
    return routes[method](request, { params: Promise.resolve({ portfolioId: id }) });
  } };
}

test("portfolio GET filters owner, orders both keys and only exposes signed display fields", async () => {
  const h = harness();
  const res = await h.run("GET");
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.deepEqual((await res.json()).data, {
    portfolio: [{ portfolio_id: id, image_url: url, description: "Garden" }], next_offset: null,
  });
  assert.deepEqual(h.calls, [["table", "vendor_portfolio"], ["vendor_id", vendor], ["created_at", false],
    ["portfolio_id", false], [0, 23], ["sign", "vendor-portfolio", key]]);
  const empty = harness({ page: { data: [], count: 0 } });
  assert.deepEqual((await (await empty.run("GET")).json()).data.portfolio, []);
});

test("reject unauthorized, wrong role, inactive and stale sessions before any access", async () => {
  for (const [options, status] of [[{ anonymous: true }, 401], [{ user: { roles: ["client"] } }, 403],
    [{ user: { account_status: "pending" } }, 403], [{ user: { vendor_id: crypto.randomUUID() } }, 409]]) {
    const h = harness(options);
    for (const method of ["GET", "POST", "DELETE", "PUT"]) assert.equal((await h.run(method)).status, status);
    assert.deepEqual(h.calls, []);
  }
});

test("foreign rows, database errors and signing failures cannot leak references", async () => {
  for (const options of [{ page: { data: [{ ...row, vendor_id: uid }], count: 1 } },
    { page: { error: key } }, { sign: { error: key } }]) {
    const result = await harness(options).run("GET");
    assert.equal(result.status, 500);
    assert.ok(!(await result.text()).includes(key));
  }
});

test("image mutations reject wrong origin, client keys and invalid image bytes", async () => {
  const h = harness();
  assert.equal((await h.run("POST", image, { origin: "https://invalid.test" })).status, 403);
  assert.equal((await h.run("PUT", image, {}, "?key=unsafe")).status, 400);
  assert.equal((await h.run("POST", "invalid")).status, 400);
  assert.equal((await h.run("POST", Buffer.alloc(1000001))).status, 413);
  assert.deepEqual(h.calls, []);
});

test("portfolio POST persists only the generated stable key", async () => {
  const h = harness();
  const result = await h.run("POST");
  assert.equal(result.status, 201);
  const { photo } = (await result.json()).data;
  const [upload, sign, rpc] = h.calls;
  assert.equal(upload[1], "vendor-portfolio");
  assert.ok(upload[2].startsWith(vendor + "/"));
  assert.equal(sign[2], upload[2]);
  assert.equal(rpc[1], "vendor_add_photo");
  assert.equal(rpc[2].p_id, photo.portfolio_id);
  assert.equal(rpc[2].p_key, upload[2]);
  assert.equal(rpc[2].p_auth, owner.auth_user_id);
  assert.equal(photo.image_url, url);
});

test("cleanup only after confirmed rejection, never after ambiguous commit", async () => {
  for (const [options, expected, status] of [
    [{ upload: { error: key } }, ["upload"], 500],
    [{ sign: { error: key } }, ["upload", "sign", "remove"], 500],
    [{ rpc: { error: { code: "42501" } } }, ["upload", "sign", "rpc", "remove"], 500],
    [{ rpc: { error: { code: "23505" } } }, ["upload", "sign", "rpc", "remove"], 500],
    [{ timeout: true }, ["upload", "sign", "rpc"], 503],
    [{ rpc: { data: null } }, ["upload", "sign", "rpc"], 503],
  ]) {
    const h = harness(options);
    assert.equal((await h.run("POST")).status, status);
    assert.deepEqual(h.calls.map(call => call[0]), expected);
  }
});

test("uncertain RPC outcomes preserve uploaded photos and both avatar versions", async () => {
  for (const code of ["08006", "08007", "40003", "ECONNRESET", "ZZ999", undefined]) {
    for (const method of ["POST", "PUT"]) {
      const h = harness({ rpc: { error: { code } } });
      const response = await h.run(method);
      assert.equal(response.status, 503, method + " " + code);
      assert.deepEqual(h.calls.map(call => call[0]), ["upload", "sign", "rpc"]);
    }
  }
});

test("delete scopes both identifiers and reports partial cleanup failure", async () => {
  for (const options of [{ missing: true }, { row: { image_url: old } }]) {
    const h = harness(options);
    assert.equal((await h.run("DELETE")).status, 404);
    assert.deepEqual(h.calls, [["table", "vendor_portfolio"], ["vendor_id", vendor], ["portfolio_id", id]]);
  }
  const h = harness({ remove: { error: key } });
  assert.equal((await (await h.run("DELETE")).json()).data.cleanup_failed, true);
  assert.equal(h.calls[3][1], "vendor_delete_photo");
  assert.deepEqual(h.calls[4], ["remove", "vendor-portfolio", key]);
});

test("a rejected or unconfirmed delete never removes the stored object", async () => {
  for (const [options, status] of [
    [{ rpc: { data: false } }, 404],
    [{ rpc: { error: { code: "42501" } } }, 500],
    [{ timeout: true }, 503],
  ]) {
    const h = harness(options);
    assert.equal((await h.run("DELETE")).status, status);
    const [, name, args] = h.calls.at(-1);
    assert.equal(name, "vendor_delete_photo");
    assert.equal(args.p_auth, owner.auth_user_id);
    assert.equal(args.p_vendor, vendor);
    assert.equal(args.p_id, id);
    assert.equal(args.p_key, key);
    assert.ok(!h.calls.some(call => call[0] === "remove"));
  }
});

test("first avatar upload compares NULL and replacement reports old-file cleanup failure", async () => {
  const first = harness({ user: { profile_image: null } });
  const created = await first.run("PUT");
  assert.equal(created.status, 200);
  assert.equal(first.calls.at(-1)[2].p_previous, null);
  assert.ok(!first.calls.some(call => call[0] === "remove"));
  const replacement = harness({ remove: { error: old } });
  const result = await replacement.run("PUT");
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).data, { profile_image: url, cleanup_failed: true });
  assert.deepEqual(replacement.calls.at(-1), ["remove", "profile-images", old]);
});

test("avatar is signed for display and replaced conditionally before old object deletion", async () => {
  const h = harness();
  assert.equal((await (await h.profile.GET()).json()).data.profile_image, url);
  assert.deepEqual(h.calls.at(-1), ["sign", "profile-images", old]);
  assert.equal((await (await h.run("PUT")).json()).data.profile_image, url);
  const [upload, sign, rpc, remove] = h.calls.slice(-4);
  assert.ok(upload[2].startsWith(uid + "/"));
  assert.equal(sign[2], upload[2]);
  assert.equal(rpc[1], "vendor_replace_avatar");
  assert.equal(rpc[2].p_previous, old);
  assert.equal(rpc[2].p_key, upload[2]);
  assert.deepEqual(remove, ["remove", "profile-images", old]);
  const stale = harness({ rpc: { data: false } });
  assert.equal((await stale.run("PUT")).status, 409);
  assert.deepEqual(stale.calls.at(-1), ["remove", "profile-images", stale.calls[0][2]]);
});

test("unavailable avatars allow editing and foreign references are never signed or removed", async () => {
  const h = harness({ user: { profile_image: key } });
  assert.equal((await (await h.profile.GET()).json()).data.profile_image, null);
  assert.equal((await (await h.run("PUT")).json()).data.cleanup_failed, true);
  assert.ok(!h.calls.some(call => call[0] === "remove" || (call[0] === "sign" && call[2] === key)));
  const broken = harness({ sign: { error: key } });
  assert.equal((await (await broken.profile.GET()).json()).data.profile_image, null);
});

test("gallery follows pagination, previews stop early and stale account responses fail closed", async () => {
  const requests = [];
  const { loadPortfolio } = load("app/vendor/portfolio/store", {}, { fetch: async (path, init) => {
    requests.push([path, init.headers["X-Expected-Vendor-Id"]]);
    if (init.headers["X-Expected-Vendor-Id"] !== vendor) return new Response("", { status: 409 });
    const offset = Number(new URL(path, origin).searchParams.get("offset"));
    return Response.json({ success: true, data: { next_offset: offset ? null : 1,
      portfolio: [{ portfolio_id: String(offset), image_url: url, description: null }] } });
  } });
  const signal = new AbortController().signal;
  assert.equal((await loadPortfolio(vendor, signal)).length, 2);
  assert.equal((await loadPortfolio(vendor, signal, 4)).length, 1);
  assert.equal(requests.length, 3);
  await assert.rejects(loadPortfolio(uid, signal));
});

test("photo actions send prepared binary data and stop after an account change", async () => {
  const sent = [];
  let current = vendor;
  const { changeImage } = load("app/vendor/image-client", {
    "./prepare-photo": { preparePhoto: async (_, side) => new Blob([String(side)], { type: "image/webp" }) },
    "./profile/store": { profileStore: { snapshot: () => ({ profile: { vendorId: current } }) } },
  }, { fetch: async (path, init) => {
    sent.push([path, init.method, await init.body?.text(), init.headers["X-Expected-Vendor-Id"]]);
    return Response.json({ success: true, data: {
      photo: row, profile_image: url, portfolio_id: id, deleted: true, cleanup_failed: true,
    } });
  } });
  const signal = new AbortController().signal;
  await changeImage(vendor, signal, { method: "POST", file: image });
  await changeImage(vendor, signal, { method: "PUT", file: image });
  assert.equal((await changeImage(vendor, signal, { method: "DELETE", id })).cleanupFailed, true);
  current = uid;
  await assert.rejects(changeImage(vendor, signal, { method: "POST", file: image }));
  assert.deepEqual(sent, [
    ["/api/vendor/portfolio", "POST", "1280", vendor],
    ["/api/vendor/profile/image", "PUT", "512", vendor],
    ["/api/vendor/portfolio/" + id, "DELETE", undefined, vendor],
  ]);
});

test("portfolio previews respect pending capacity and register only accepted URLs", () => {
  const { preparePreviews } = load("app/vendor/portfolio/pending-photos", {}, {
    URL: { createObjectURL: file => "blob:" + file.name },
  });
  const photo = { name: "one.jpg", type: "image/jpeg", size: 10 * 1024 * 1024 };
  const urls = new Set();
  const result = preparePreviews([
    { ...photo, size: photo.size + 1 }, photo, photo, photo,
  ], 11, urls);
  assert.equal(result.addedPhotos.length, 1);
  assert.deepEqual([...urls], ["blob:one.jpg"]);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0], /10 MB/);
  assert.match(result.errors[1], /12 photos/);
});

import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import sharp from "sharp";
import ts from "typescript";
import { vendorRequire } from "./vendor-dependencies.mjs";

function load(file, dependencies = {}) {
  const source = readFileSync(new URL(`../lib/server/${file}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, URL, Buffer, require: vendorRequire(dependencies) });
  return exports;
}

const errors = load("errors");
const { requireRole } = load("auth", { "@/lib/server/errors": errors });
const owner = crypto.randomUUID();
const key = owner + "/" + crypto.randomUUID() + ".webp";
const session = { vendor_id: owner, account_status: "active", roles: ["vendor"] };
const signed = "https://example.invalid/image?token=private-test-value";
const webp = (width = 4) => sharp({
  create: { width, height: 4, channels: 3, background: "blue" },
}).webp().toBuffer();
const file = (bytes, type = "image/webp") => new Blob([bytes], { type });

function harness(overrides = {}, user = session) {
  const calls = [];
  const bucket = {
    upload(path, bytes, options) {
      calls.push({ path, bytes, options });
      return { data: { path } };
    },
    createSignedUrl(path, ttl) {
      calls.push({ path, ttl });
      return { data: { signedUrl: signed } };
    },
    remove(paths) {
      calls.push([...paths]);
      return { data: [{ name: paths[0] }] };
    },
    ...overrides,
  };
  const images = load("vendor-images", {
    "server-only": {},
    "node:crypto": crypto,
    sharp: { default: sharp },
    "@/lib/server/errors": errors,
    "@/lib/server/auth": { requireRole, requireAuth: async () => user },
    "@/lib/supabase/admin": {
      createAdminSupabaseClient: () => ({
        storage: { from(name) { calls.push(name); return bucket; } },
      }),
    },
  });
  return { ...images, calls, authorize: () => images.authorizePortfolioStorage(owner) };
}

test("approved buckets and image constraints", () => {
  const h = harness();
  assert.equal(h.PORTFOLIO_BUCKET, "vendor-portfolio");
  assert.equal(h.PROFILE_IMAGE_BUCKET, "profile-images");
  assert.equal(h.IMAGE_MAX_BYTES, 1_000_000);
  assert.equal(h.IMAGE_MIME, "image/webp");
});

test("reject wrong role, inactive, missing and changed Vendor before Storage", async () => {
  for (const [change, status] of [
    [{ roles: ["client"] }, 403], [{ account_status: "pending" }, 403],
    [{ vendor_id: null }, 404], [{ vendor_id: crypto.randomUUID() }, 409],
  ]) {
    const h = harness({}, { ...session, ...change });
    await assert.rejects(h.authorize(), { status });
    assert.deepEqual(h.calls, []);
  }
});

test("accept exactly 1000000 bytes, strip extra chunks, reject an extra byte", async () => {
  const h = harness();
  const storage = await h.authorize();
  const original = await webp();
  const padded = Buffer.alloc(1_000_000);
  original.copy(padded);
  padded.writeUInt32LE(padded.length - 8, 4);
  padded.write("JUNK", original.length);
  padded.writeUInt32LE(padded.length - original.length - 8, original.length + 4);
  const prepared = await storage.prepareUpload(file(padded));
  await prepared.upload();
  assert.ok(h.calls[1].bytes.length < original.length + 100);
  await assert.rejects(storage.prepareUpload(file(Buffer.alloc(1_000_001))), { status: 413 });
  assert.equal(h.calls.length, 2);
});

test("reject spoofed MIME, corrupt pixels, oversized dimensions and empty input", async () => {
  const h = harness();
  const storage = await h.authorize();
  const bytes = await webp();
  const broken = bytes.subarray(0, bytes.length - 12);
  broken.writeUInt32LE(broken.length - 8, 4);
  broken.writeUInt32LE(broken.length - 20, 16);
  for (const input of [
    file(Buffer.alloc(0)), file(await webp(), "image/png"), file(await sharp(await webp()).png().toBuffer()),
    file(broken), file(await webp(1281)), file(Buffer.from("RIFFxxxxWEBP")),
  ]) {
    await assert.rejects(storage.prepareUpload(input), { status: 400, code: "VALIDATION_ERROR" });
  }
  assert.deepEqual(h.calls, []);
});

test("preparation exposes an immutable owner key before any Storage call", async () => {
  const h = harness();
  const storage = await h.authorize();
  const prepared = await storage.prepareUpload(file(await webp()));
  assert.ok(prepared.key.startsWith(owner + "/"));
  assert.match(prepared.key.split("/")[1], /^[a-f0-9-]{36}\.webp$/);
  assert.throws(() => { prepared.key = key; }, TypeError);
  assert.deepEqual(h.calls, []);
  assert.equal(await prepared.upload(), prepared.key);
  assert.equal(h.calls[1].path, prepared.key);
  assert.equal(h.calls[1].options.upsert, false);
});

test("lost upload response preserves the attempted key without retries or sensitive errors", async () => {
  const attempted = [];
  const h = harness({
    async upload(path) {
      attempted.push(path);
      throw new Error("Response lost: " + signed + " " + path);
    },
  });
  const storage = await h.authorize();
  const prepared = await storage.prepareUpload(file(await webp()));
  const expected = prepared.key;
  await assert.rejects(prepared.upload(), (error) => {
    assert.ok(error instanceof errors.AppError);
    assert.equal(error.message, "Portfolio storage operation failed.");
    assert.equal(error.code, "INTERNAL_ERROR");
    assert.equal(error.status, 500);
    assert.ok(!error.stack.includes(signed) && !error.stack.includes(expected));
    return true;
  });
  assert.equal(prepared.key, expected);
  assert.deepEqual(attempted, [expected]);
  assert.deepEqual(h.calls, ["vendor-portfolio"]);
});

test("unique owner keys, no overwrite, scoped signing and single-object removal", async () => {
  const h = harness();
  const storage = await h.authorize();
  const input = file(await webp(1280));
  const first = await (await storage.prepareUpload(input)).upload();
  assert.notEqual(await (await storage.prepareUpload(input)).upload(), first);
  assert.ok(first.startsWith(owner + "/"));
  assert.match(first.split("/")[1], /^[a-f0-9-]{36}\.webp$/);
  assert.equal(h.calls[1].path, first);
  assert.equal(h.calls[1].options.contentType, "image/webp");
  assert.equal(h.calls[1].options.upsert, false);
  assert.equal((await sharp(h.calls[1].bytes).metadata()).format, "webp");
  assert.equal(await storage.sign(first), signed);
  await storage.remove(first);
  assert.deepEqual(h.calls[5], { path: first, ttl: 900 });
  assert.deepEqual(h.calls[7], [first]);
  for (const i of [0, 2, 4, 6]) assert.equal(h.calls[i], "vendor-portfolio");
});

test("reject foreign and noncanonical keys before signing or removal", async () => {
  const h = harness();
  const storage = await h.authorize();
  for (const path of [
    null, signed, key.replace(owner, crypto.randomUUID()), key + "?a", key + "\n",
    owner + "/../" + key, owner + "/x.webp", key.replace("/", "%2F"), key.toUpperCase(),
  ]) {
    await assert.rejects(storage.sign(path), { status: 404 });
    await assert.rejects(storage.remove(path), { status: 404 });
  }
  assert.deepEqual(h.calls, []);
});

for (const [method, operation] of [
  ["upload", async (storage) => (await storage.prepareUpload(file(await webp()))).upload()],
  ["createSignedUrl", (storage) => storage.sign(key)],
  ["remove", (storage) => storage.remove(key)],
]) {
  test(method + " sanitizes thrown, returned and unconfirmed failures", async () => {
    for (const fail of [
      () => { throw new Error(signed); },
      () => ({ error: { message: signed } }),
      () => ({ data: [] }),
    ]) {
      const storage = await harness({ [method]: fail }).authorize();
      await assert.rejects(operation(storage), (error) => {
        assert.ok(error instanceof errors.AppError);
        assert.equal(error.status, 500);
        assert.equal(error.code, "INTERNAL_ERROR");
        assert.equal(error.message, "Portfolio storage operation failed.");
        assert.ok(!error.stack.includes(signed));
        return true;
      });
    }
  });
}

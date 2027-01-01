import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

function load(file, dependencies = {}, env = {}) {
  const source = readFileSync(new URL(`../${file}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    Buffer,
    console,
    URL,
    Request,
    Response,
    process: { env },
    require(name) {
      if (Object.hasOwn(dependencies, name)) return dependencies[name];
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return exports;
}

const errors = load("lib/server/errors");
const validation = load("lib/server/validation", {
  "@/lib/server/errors": errors,
});
const response = load("lib/server/response", {
  "@/lib/server/errors": errors,
  "next/server": { NextResponse: Response },
});
const manager = {
  user_id: "manager-user",
  roles: ["event_manager"],
  account_status: "active",
};
const vendorId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const origin = "https://eventhub.test";

function managerAuth(user = manager) {
  const auth = load("lib/server/auth", {
    "@/lib/server/errors": errors,
    "@/lib/supabase/server": {},
  });
  return {
    requireActiveRole: auth.requireActiveRole,
    async requireAuth() {
      if (!user) throw new errors.AppError("Authentication required.", 401, "UNAUTHENTICATED");
      return user;
    },
  };
}

async function listVendors(user = manager, result = { data: [], error: null }) {
  const calls = [];
  const query = {
    from(table) { calls.push(["from", table]); return this; },
    select(fields) { calls.push(["select", fields]); return this; },
    in(column, values) { calls.push(["in", column, values]); return this; },
    order(column, options) { calls.push(["order", column, options]); return this; },
    limit(value) { calls.push(["limit", value]); return this; },
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
  };
  const auth = managerAuth(user);
  const route = load("app/api/manager/vendors/route", {
    "@/lib/server/auth": auth,
    "@/lib/server/errors": errors,
    "@/lib/server/response": response,
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => ({
        from(table) { calls.push(["from", table]); return query; },
      }),
    },
  });
  const res = await route.GET();
  return { status: res.status, body: await res.json(), calls };
}

test("vendor queue is restricted to active Managers and reads through RLS", async () => {
  for (const [user, status] of [
    [null, 401],
    [{ ...manager, roles: ["client"] }, 403],
    [{ ...manager, account_status: "pending" }, 403],
  ]) {
    const result = await listVendors(user);
    assert.equal(result.status, status, JSON.stringify(result.body));
    assert.deepEqual(result.calls, []);
  }

  const result = await listVendors();
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.ok(result.calls.some(([method, table]) => method === "from" && table === "vendors"));
  assert.ok(result.calls.some(([method, column]) => method === "in" && column === "verification_status"));
});

async function reviewVendor({ action = "approve", remarks = null, user = manager, originHeader = origin, result = {
  data: [{
    vendor_id: vendorId,
    verification_status: action === "approve" ? "verified" : action === "reject" ? "rejected" : "under_review",
    review_action_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    reviewed_at: "2027-01-01T00:00:00Z",
  }],
  error: null,
}, extra = {} } = {}) {
  const calls = [];
  const route = load("app/api/manager/vendors/[vendorId]/review/route", {
    "@/lib/server/auth": managerAuth(user),
    "@/lib/server/errors": errors,
    "@/lib/server/response": response,
    "@/lib/server/validation": validation,
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => ({
        async rpc(name, args) {
          calls.push([name, args]);
          return result;
        },
      }),
    },
  });
  const request = new Request(`${origin}/api/manager/vendors/${vendorId}/review`, {
    method: "POST",
    headers: { origin: originHeader, "content-type": "application/json" },
    body: JSON.stringify({ action, remarks, ...extra }),
  });
  const res = await route.POST(request, { params: Promise.resolve({ vendorId }) });
  return { status: res.status, body: await res.json(), calls };
}

test("vendor review decisions call the transactional database operation", async () => {
  for (const [action, remarks] of [
    ["approve", null],
    ["reject", "Documents do not match."],
    ["request_changes", "Upload a current registration certificate."],
  ]) {
    const result = await reviewVendor({ action, remarks });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.deepEqual(JSON.parse(JSON.stringify(result.calls)), [[
      "manager_review_vendor",
      { p_vendor_id: vendorId, p_action: action, p_remarks: remarks },
    ]]);
  }
});

test("vendor review rejects unauthorized, cross-origin, and incomplete decisions before writing", async () => {
  for (const [options, status] of [
    [{ user: null }, 401],
    [{ user: { ...manager, account_status: "pending" } }, 403],
    [{ user: { ...manager, roles: ["client"] } }, 403],
    [{ originHeader: "https://attacker.test" }, 403],
    [{ action: "reject" }, 400],
    [{ action: "request_changes" }, 400],
    [{ action: "approve", extra: { vendor_id: vendorId } }, 400],
  ]) {
    const result = await reviewVendor(options);
    assert.equal(result.status, status, JSON.stringify(result.body));
    assert.deepEqual(result.calls, []);
  }
});

function encryptEvidence(evidence, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
  const data = Buffer.concat([
    cipher.update(JSON.stringify(evidence)),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), data]
    .map((part) => part.toString("base64"))
    .join(".");
}

test("vendor identity evidence stays encrypted at rest and is masked for Manager display", () => {
  const key = "ab".repeat(32);
  const document = Buffer.from("%PDF-1.7 manager evidence");
  const encrypted = encryptEvidence({
    businessRegistrationNumber: "PV 123456",
    nicNumber: "199012345678",
    document: { type: "application/pdf", dataBase64: document.toString("base64") },
  }, key);
  const evidence = load(
    "lib/server/vendor-evidence",
    { "@/lib/server/errors": errors, "node:crypto": { createDecipheriv } },
    { VENDOR_EVIDENCE_KEY: key },
  ).decryptVendorEvidence(encrypted);

  assert.equal(evidence.businessRegistrationNumber, "PV 123456");
  assert.equal(evidence.maskedNicNumber, "****5678");
  assert.equal(evidence.document.contentType, "application/pdf");
  assert.deepEqual(evidence.document.bytes, document);
  assert.doesNotMatch(JSON.stringify(evidence), /199012345678|ab{32}/);
});

test("invalid vendor evidence is rejected without returning cryptographic details", () => {
  const helper = load(
    "lib/server/vendor-evidence",
    { "@/lib/server/errors": errors, "node:crypto": { createDecipheriv } },
    { VENDOR_EVIDENCE_KEY: "ab".repeat(32) },
  );
  assert.throws(
    () => helper.decryptVendorEvidence("not.an.envelope"),
    /could not be decrypted/,
  );
});

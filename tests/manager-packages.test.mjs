import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));

function loadModule(relativePath, dependencies = {}) {
  const source = fs.readFileSync(`${root}${relativePath}`, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require: (name) => {
      if (name in dependencies) return dependencies[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
    Date,
    URLSearchParams,
  });
  return exports;
}

class AppError extends Error {
  constructor(message, status = 500, code = "INTERNAL_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const accessCalls = { role: undefined, rpc: undefined };
const packageServer = loadModule("lib/server/manager-packages.ts", {
  "@/lib/server/errors": { AppError },
  "@/lib/server/auth": {
    requireAuth: async () => ({ roles: ["event_manager"] }),
    requireRole: (user, role) => {
      accessCalls.role = role;
      if (!user.roles.includes(role)) throw new AppError("Forbidden", 403, "FORBIDDEN");
    },
  },
  "@/lib/supabase/server": {
    createServerSupabaseClient: async () => ({ rpc: async (name, args) => {
      accessCalls.rpc = [name, args];
      return { data: args.p_permission_name === "packages.review", error: null };
    } }),
  },
});

test("package list query validates filters and computes bounded pagination", () => {
  const parsed = packageServer.parsePackageListQuery(new URLSearchParams(
    "page=3&limit=25&status=pending_review&eventId=11111111-1111-4111-8111-111111111111&search=Gala",
  ));
  assert.deepEqual(JSON.parse(JSON.stringify(parsed)), {
    page: 3,
    limit: 25,
    offset: 50,
    status: "pending_review",
    eventId: "11111111-1111-4111-8111-111111111111",
    search: "Gala",
  });
});

test("package list query rejects invalid status, UUID, pagination, and oversized search", () => {
  for (const query of [
    "status=unknown",
    "eventId=not-a-uuid",
    "page=0",
    "page=1.5",
    "limit=101",
    `search=${"x".repeat(101)}`,
  ]) {
    assert.throws(() => packageServer.parsePackageListQuery(new URLSearchParams(query)), /./);
  }
});

test("package detail ID requires a UUID", () => {
  assert.equal(packageServer.requirePackageId("11111111-1111-4111-8111-111111111111"), "11111111-1111-4111-8111-111111111111");
  assert.throws(() => packageServer.requirePackageId("pkg-1"), /valid UUID/);
});

test("package detail mapping uses event, vendor, request, and review relationships", () => {
  const record = {
    package_id: "11111111-1111-4111-8111-111111111111",
    package_name: "Package alpha",
    total_amount: "1500.00",
    package_status: "rejected",
    created_at: "2026-12-29T04:00:00.000Z",
    events: {
      event_name: "Sample gala",
      event_date: "2027-01-15",
      start_time: "18:30:00",
      venue: "Colombo Hall",
      expected_attendees: 120,
      clients: { users: { full_name: "Apex Client" } },
    },
    package_items: [
      { quantity: 2, agreed_price: "400.00", vendors: { business_name: "Vendor One" }, vendor_services: { service_name: "Catering" } },
      { quantity: 1, agreed_price: 700, vendors: [{ business_name: "Vendor Two" }], vendor_services: [{ service_name: "Music" }] },
    ],
    package_requests: [{ request_status: "accepted" }, { request_status: "pending" }],
    package_review_actions: [{ action: "rejected", remarks: "Missing permit", created_at: "2026-12-29T04:30:00.000Z" }],
  };
  const listItem = packageServer.mapPackageListItem(record);
  const detail = packageServer.mapPackageDetail(record);

  assert.equal(listItem.name, "Sample gala");
  assert.match(listItem.clientSubtitle, /Apex Client/);
  assert.equal(listItem.status, "rejected");
  assert.equal(listItem.total, "1,500");
  assert.equal(detail.vendors.length, 2);
  assert.equal(detail.vendors[0].name, "Vendor One · Catering");
  assert.equal(detail.vendors[0].amount, "800");
  assert.equal(detail.stage1Paid, "Not available");
  assert.equal(detail.checks[0].subtitle, "1 of 2 accepted");
  assert.equal(detail.rejectionReason, "Missing permit");
  assert.match(detail.fullDateVenueSubtitle, /Colombo Hall/);
});

test("package manager access requires both Event Manager role and package review permission", async () => {
  await packageServer.getPackageManagerClient();
  assert.equal(accessCalls.role, "event_manager");
  assert.deepEqual(JSON.parse(JSON.stringify(accessCalls.rpc)), [
    "has_permission",
    { p_permission_name: "packages.review" },
  ]);
});

test("package manager access fails closed when the permission is absent or the role is wrong", async () => {
  const noPermission = loadModule("lib/server/manager-packages.ts", {
    "@/lib/server/errors": { AppError },
    "@/lib/server/auth": {
      requireAuth: async () => ({ roles: ["event_manager"] }),
      requireRole: () => {},
    },
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => ({ rpc: async () => ({ data: false, error: null }) }),
    },
  });
  await assert.rejects(noPermission.getPackageManagerClient(), (error) => error.status === 403);

  let rpcCalled = false;
  const wrongRole = loadModule("lib/server/manager-packages.ts", {
    "@/lib/server/errors": { AppError },
    "@/lib/server/auth": {
      requireAuth: async () => ({ roles: ["vendor"] }),
      requireRole: () => { throw new AppError("Forbidden", 403, "FORBIDDEN"); },
    },
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => ({ rpc: async () => { rpcCalled = true; return { data: true, error: null }; } }),
    },
  });
  await assert.rejects(wrongRole.getPackageManagerClient(), (error) => error.status === 403);
  assert.equal(rpcCalled, false);
});

test("package manager access rejects unauthenticated sessions before checking permissions", async () => {
  let rpcCalled = false;
  const unauthenticated = loadModule("lib/server/manager-packages.ts", {
    "@/lib/server/errors": { AppError },
    "@/lib/server/auth": {
      requireAuth: async () => { throw new AppError("Authentication required", 401, "UNAUTHENTICATED"); },
      requireRole: () => {},
    },
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => ({ rpc: async () => { rpcCalled = true; return { data: true, error: null }; } }),
    },
  });
  await assert.rejects(unauthenticated.getPackageManagerClient(), (error) => error.status === 401);
  assert.equal(rpcCalled, false);
});

import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));

function loadModule(relativePath, dependencies = {}, globals = {}) {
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
    URL,
    ...globals,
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

const packageRows = [{
  package_id: "11111111-1111-4111-8111-111111111111",
  package_name: "Package alpha",
  total_amount: "1500",
  package_status: "pending_review",
  created_at: "2026-12-29T04:00:00.000Z",
  events: { event_name: "Sample gala", event_date: "2027-01-15" },
  package_items: [{ quantity: 1, agreed_price: 1500, vendors: { business_name: "Vendor One" }, vendor_services: { service_name: "Music" } }],
  package_requests: [],
  package_review_actions: [],
}];

function routeDependencies({ deny = false } = {}) {
  const calls = [];
  class Query {
    constructor(table) { this.table = table; this.filters = {}; }
    select(value, options) { this.selection = value; this.options = options; return this; }
    order(...args) { this.orderBy = args; return this; }
    range(start, end) { this.rangeValues = [start, end]; return this; }
    eq(key, value) { this.filters[key] = value; return this; }
    ilike(key, value) { this.filters[key] = value; return this; }
    maybeSingle() { return Promise.resolve({ data: packageRows[0], error: null }); }
    then(resolve, reject) {
      calls.push(this);
      return Promise.resolve({ data: packageRows, count: 41, error: null }).then(resolve, reject);
    }
  }
  const client = { from: (table) => new Query(table) };
  const dependencies = {
    "@/lib/server/manager-packages": {
      getPackageManagerClient: async () => {
        if (deny) throw new AppError("Forbidden", 403, "FORBIDDEN");
        return client;
      },
      mapPackageListItem: loadModule("lib/server/manager-packages.ts", {
        "@/lib/server/errors": { AppError },
        "@/lib/server/auth": { requireAuth: async () => ({}), requireRole: () => {} },
        "@/lib/supabase/server": { createServerSupabaseClient: async () => client },
      }).mapPackageListItem,
      mapPackageDetail: loadModule("lib/server/manager-packages.ts", {
        "@/lib/server/errors": { AppError },
        "@/lib/server/auth": { requireAuth: async () => ({}), requireRole: () => {} },
        "@/lib/supabase/server": { createServerSupabaseClient: async () => client },
      }).mapPackageDetail,
      PACKAGE_MANAGER_SELECT: "confirmed-package-columns-and-relations",
      parsePackageListQuery: loadModule("lib/server/manager-packages.ts", {
        "@/lib/server/errors": { AppError },
        "@/lib/server/auth": { requireAuth: async () => ({}), requireRole: () => {} },
        "@/lib/supabase/server": { createServerSupabaseClient: async () => client },
      }).parsePackageListQuery,
      requirePackageId: loadModule("lib/server/manager-packages.ts", {
        "@/lib/server/errors": { AppError },
        "@/lib/server/auth": { requireAuth: async () => ({}), requireRole: () => {} },
        "@/lib/supabase/server": { createServerSupabaseClient: async () => client },
      }).requirePackageId,
    },
    "@/lib/server/errors": { AppError },
    "@/lib/server/response": {
      apiOk: (data) => Response.json({ success: true, data }),
      handleApiError: (error) => Response.json({ success: false, error: { code: error.code, message: error.message } }, { status: error.status ?? 500 }),
    },
  };
  return { dependencies, calls };
}

test("package list API applies status, event, search, and pagination to authenticated query", async () => {
  const { dependencies, calls } = routeDependencies();
  const route = loadModule("app/api/manager/packages/route.ts", dependencies);
  const response = await route.GET(new Request(
    "https://eventhub.test/api/manager/packages?page=2&limit=20&status=pending_review&eventId=11111111-1111-4111-8111-111111111111&search=Gala",
  ));
  const body = await response.json();

  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.data.packages[0].id, packageRows[0].package_id);
  assert.deepEqual(body.data.pagination, { page: 2, limit: 20, total: 41, totalPages: 3 });
  assert.equal(calls[0].filters.package_status, "pending_review");
  assert.equal(calls[0].filters.event_id, "11111111-1111-4111-8111-111111111111");
  assert.equal(calls[0].filters.package_name, "%Gala%");
  assert.deepEqual(calls[0].rangeValues, [20, 39]);
});

test("package list API rejects invalid query values", async () => {
  const route = loadModule("app/api/manager/packages/route.ts", routeDependencies().dependencies);
  const response = await route.GET(new Request("https://eventhub.test/api/manager/packages?page=0"));
  const body = await response.json();
  assert.equal(response.status, 400, JSON.stringify(body));
  assert.equal(body.success, false);
});

test("package detail API returns mapped detail and rejects malformed IDs", async () => {
  const route = loadModule("app/api/manager/packages/[packageId]/route.ts", routeDependencies().dependencies);
  const response = await route.GET(new Request("https://eventhub.test/api/manager/packages/id"), {
    params: Promise.resolve({ packageId: packageRows[0].package_id }),
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.data.package.name, "Sample gala");

  const badResponse = await route.GET(new Request("https://eventhub.test/api/manager/packages/id"), {
    params: Promise.resolve({ packageId: "pkg-1" }),
  });
  assert.equal(badResponse.status, 400);
});

test("package API rejects requests when package review access is denied", async () => {
  const route = loadModule("app/api/manager/packages/route.ts", routeDependencies({ deny: true }).dependencies);
  const response = await route.GET(new Request("https://eventhub.test/api/manager/packages"));
  assert.equal(response.status, 403);
});

test("package client validates list and detail response shapes and encodes detail IDs", async () => {
  const urls = [];
  const item = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Sample gala",
    clientSubtitle: "Apex Client · 1 vendor",
    date: "Fri, Jan 15",
    total: "1,500",
    waitingTime: "2 h",
    status: "waiting",
  };
  const detail = {
    ...item,
    fullDateVenueSubtitle: "Fri, Jan 15 · Colombo Hall",
    vendors: [{ name: "Vendor One · Music", amount: "1,500" }],
    stage1Paid: "Not available",
    checks: [{ title: "Vendor requests", subtitle: "No vendor request records", status: "Watch" }],
  };
  const fetch = async (url) => {
    urls.push(String(url));
    return Response.json({ success: true, data: urls.length === 1
      ? { packages: [item], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } }
      : { package: detail } });
  };
  const api = loadModule("services/packagesApi.ts", {}, { fetch, URLSearchParams });
  const result = await api.getManagerPackages({ page: 1, limit: 20, status: "pending_review", search: "Gala" });
  const selected = await api.getManagerPackage(item.id);

  assert.equal(result.packages[0].id, item.id);
  assert.equal(selected.vendors[0].name, "Vendor One · Music");
  assert.match(urls[0], /status=pending_review/);
  assert.equal(urls[1], `/api/manager/packages/${item.id}`);
});

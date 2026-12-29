import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));

function compileModule(relativePath, dependencies = {}, globals = {}) {
  const source = fs.readFileSync(`${root}${relativePath}`, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require: (name) => {
      if (name in dependencies) return dependencies[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
    ...globals,
  });
  return exports;
}

const routeError = class AppError extends Error {
  constructor(message, status = 500, code = "INTERNAL_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
};

test("dashboard API requires the Event Manager role and returns database-backed dashboard data", async () => {
  const queue = [{
    package_id: "package-1",
    package_name: "Client package",
    package_status: "pending_review",
    events: { event_name: "Sample wedding", event_date: "2026-12-30" },
    package_items: [{ vendor_id: "vendor-1" }],
  }];
  const todayEvents = [{
    event_id: "event-1",
    event_name: "Sample wedding",
    venue: "Colombo",
    event_status: "in_progress",
    event_visibility: "private",
  }];
  const queries = [];
  class Query {
    constructor(table) {
      this.table = table;
      this.filters = {};
      this.head = false;
    }
    select(columns, options = {}) { this.columns = columns; this.head = options.head ?? false; return this; }
    eq(column, value) { this.filters[column] = value; return this; }
    in(column, value) { this.filters[column] = value; return this; }
    order() { return this; }
    limit() { return this; }
    gte(column, value) { this.filters[`${column}_gte`] = value; return this; }
    lt(column, value) { this.filters[`${column}_lt`] = value; return this; }
    neq(column, value) { this.filters[`${column}_neq`] = value; return this; }
    then(resolve, reject) {
      queries.push(this);
      let result = { data: null, count: null, error: null };
      if (this.table === "events" && this.filters.event_date && !this.head) {
        result = { ...result, data: todayEvents };
      } else if (this.table === "events" && this.filters.event_date_gte) {
        result = { ...result, count: 6 };
      } else if (this.table === "events") {
        result = { ...result, count: 2 };
      } else if (this.table === "packages" && this.head) {
        result = { ...result, count: 3 };
      } else if (this.table === "packages") {
        result = { ...result, data: queue };
      } else if (this.table === "vendors") {
        result = { ...result, count: 1 };
      } else if (this.table === "disputes") {
        result = { ...result, count: 4 };
      }
      return Promise.resolve(result).then(resolve, reject);
    }
  }
  const user = { full_name: "Apex Manager" };
  let requiredRole;
  const deps = {
    "@/lib/server/auth": {
      requireAuth: async () => user,
      requireRole: (_user, role) => { requiredRole = role; },
    },
    "@/lib/server/errors": { AppError: routeError },
    "@/lib/server/event-manager-dashboard": compileModule("lib/server/event-manager-dashboard.ts"),
    "@/lib/server/response": {
      apiOk: (data) => Response.json({ success: true, data }),
      handleApiError: (error) => Response.json({ success: false, error: error.message }, { status: error.status ?? 500 }),
    },
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => ({ from: (table) => new Query(table) }),
    },
  };
  const route = compileModule("app/api/manager/dashboard/route.ts", deps);
  const response = await route.GET();
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(requiredRole, "event_manager");
  assert.equal(body.data.managerName, "Apex Manager");
  assert.equal(body.data.metrics.liveEvents.count, 2);
  assert.equal(body.data.metrics.packagesToApprove.count, 3);
  assert.equal(body.data.metrics.vendorsToVerify.count, 1);
  assert.equal(body.data.metrics.openDisputes.count, 4);
  assert.equal(body.data.eventsThisWeek, 6);
  assert.equal(body.data.packages[0].id, "package-1");
  assert.equal(body.data.todayEvents[0].id, "event-1");
  assert.equal(body.data.commissionStats.commission, "Not available");
  assert.equal(queries.some((query) => query.table === "packages" && query.filters.package_status === "pending_review"), true);
  assert.equal(queries.some((query) => query.table === "events" && Boolean(query.filters.event_date)), true);
});

test("dashboard API stops before database access when the current role is unauthorized", async () => {
  const deps = {
    "@/lib/server/auth": {
      requireAuth: async () => ({ full_name: "Vendor" }),
      requireRole: () => { throw new routeError("Forbidden", 403, "FORBIDDEN"); },
    },
    "@/lib/server/errors": { AppError: routeError },
    "@/lib/server/event-manager-dashboard": compileModule("lib/server/event-manager-dashboard.ts"),
    "@/lib/server/response": {
      apiOk: (data) => Response.json({ success: true, data }),
      handleApiError: (error) => Response.json({ success: false }, { status: error.status ?? 500 }),
    },
    "@/lib/supabase/server": {
      createServerSupabaseClient: async () => { throw new Error("Database must not be queried"); },
    },
  };
  const route = compileModule("app/api/manager/dashboard/route.ts", deps);
  const response = await route.GET();

  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { success: false });
});

test("dashboard client rejects a successful envelope with an invalid payload shape", async () => {
  const fetch = async () => Response.json({ success: true, data: { metrics: {} } });
  const api = compileModule("services/eventManagerDashboardApi.ts", {}, { fetch });

  await assert.rejects(
    api.getEventManagerDashboard(),
    /invalid response/,
  );
});

test("dashboard client accepts a validated dashboard response", async () => {
  const data = {
    managerName: "Apex Manager",
    dateLabel: "Wednesday, December 30, 2026",
    eventsThisWeek: 6,
    metrics: {
      liveEvents: { count: 2, subtext: "in progress" },
      packagesToApprove: { count: 1, subtext: "pending review" },
      vendorsToVerify: { count: 1, subtext: "awaiting verification" },
      openDisputes: { count: 0, subtext: "awaiting resolution" },
    },
    packages: [{ id: "package-1", name: "Reception", dateStr: "Wed, Dec 30, 2026", vendorsCount: 2, stageNote: "", status: "pending" }],
    todayEvents: [{ id: "event-1", name: "Reception", location: "Colombo", statusNote: "Colombo", badge: "Live", category: "private" }],
    commissionStats: {
      grossBookings: "Not available",
      commission: "Not available",
      paidOutVendors: "Not available",
      heldInEscrow: "Not available",
      commissionRateText: "Commission (not available)",
    },
  };
  const fetch = async () => Response.json({ success: true, data });
  const api = compileModule("services/eventManagerDashboardApi.ts", {}, { fetch });

  assert.equal((await api.getEventManagerDashboard()).packages[0].id, "package-1");
});

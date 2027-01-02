import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));

function loadTypeScriptModule(relativePath, dependencies = {}) {
  const source = fs.readFileSync(`${root}${relativePath}`, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, Date, require: name => dependencies[name] });
  return exports;
}

const dashboard = loadTypeScriptModule("lib/server/event-manager-dashboard.ts");

function loadRoutes(db, user, documents) {
  const dependencies = {
    "@/lib/server/auth": {
      requireAuth: async () => user,
      requireRole: (u, role) => assert.ok(u.roles.includes(role), "role denied"),
    },
    "@/lib/server/errors": { AppError: Error },
    "@/lib/server/response": { apiOk: data => data, handleApiError: error => { throw error; } },
    "@/lib/server/event-manager-dashboard": dashboard,
    "@/lib/supabase/admin": { createAdminSupabaseClient: () => db },
    "@/lib/supabase/server": { createServerSupabaseClient: () => documents },
  };
  dependencies["@/lib/server/manager-dashboard-access"] =
    loadTypeScriptModule("lib/server/manager-dashboard-access.ts", dependencies);
  return ["dashboard", "alerts"].map(name =>
    loadTypeScriptModule(`app/api/manager/${name}/route.ts`, dependencies).GET);
}

const manager = { account_status: "active", roles: ["event_manager"] };
const permissions = ["events.manage_all", "disputes.manage", "vendors.review"];
function fixture(grants = permissions) {
  return {
    from(table) {
      return {
        select() { return this; }, eq() { return this; }, in() { return this; },
        order() { return this; }, limit() { return this; },
        count: 2,
        data: table === "role_permissions"
          ? grants.map(permission_name => ({ permissions: { permission_name } }))
          : table === "vendors" ? [{ vendor_id: "v", business_name: "Flowers" }] : [],
      };
    },
  };
}

test("dashboard denies non-managers, inactive accounts and incomplete permissions", async () => {
  for (const [user, db, error] of [
    [{...manager, roles: ["client"]}, null, /role denied/],
    [{...manager, account_status: "pending"}, null, /inactive/],
    [manager, fixture(permissions.slice(1)), /restricted/],
  ]) {
    for (const get of loadRoutes(db, user)) await assert.rejects(get(), error);
  }
});

test("document permission denial uses real vendor reviews and other failures surface", async () => {
  const documents = fixture();
  const result = documents.from();
  documents.from = () => result;
  result.error = { code: "42501" };
  const [metrics, alerts] = loadRoutes(fixture(), manager, documents);
  assert.equal((await metrics()).metrics.liveEvents.count, 2);
  assert.equal((await alerts()).alerts[0].id, "vendor-review:v");
  result.error = { code: "network" };
  await assert.rejects(alerts(), /operational alerts/);
});

test("dashboard alert status sets match the database workflow values", () => {
  assert.equal(dashboard.LIVE_EVENT_STATUS, "in_progress");
  assert.equal(dashboard.PACKAGE_REVIEW_STATUS, "pending_review");
  assert.deepEqual(Array.from(dashboard.PENDING_VENDOR_VERIFICATION_STATUSES), [
    "pending",
    "under_review",
  ]);
  assert.deepEqual(Array.from(dashboard.ACTIVE_INCIDENT_STATUSES), [
    "open",
    "investigating",
    "in_progress",
    "escalated",
  ]);
  assert.deepEqual(Array.from(dashboard.ACTIVE_DISPUTE_STATUSES), [
    "open",
    "investigating",
    "awaiting_response",
    "escalated",
  ]);
});

test("operational alerts map source records without changing source state", () => {
  const alerts = dashboard.buildOperationalAlerts({
    incidents: [{
      incident_id: "incident-1",
      incident_type: "vendor_delay",
      description: "Vendor is late",
      created_at: "2026-01-02T03:04:05.000Z",
      events: { event_name: "Sample event" },
    }],
    vendorDocuments: [{
      document_id: "document-1",
      document_type: "Business registration",
      vendors: { business_name: "Sample vendor" },
    }],
    disputes: [{
      dispute_id: "dispute-1",
      dispute_type: "refund_request",
      description: "Refund requested",
      created_at: "2026-01-02T04:04:05.000Z",
      events: [{ event_name: "Reception" }],
    }],
  });

  assert.equal(alerts.length, 3);
  assert.equal(alerts[0].id, "dispute:dispute-1");
  assert.equal(alerts[0].badgeType, "open");
  assert.equal(alerts[1].id, "incident:incident-1");
  assert.equal(alerts[1].subtitle, "Sample event · vendor_delay");
  assert.equal(alerts[2].id, "vendor-document:document-1");
  assert.equal(alerts[2].subtitle, "Sample vendor · Business registration");
  assert.equal(alerts[2].time, "");
  assert.equal(alerts.some((alert) => "resolved" in alert), false);
});

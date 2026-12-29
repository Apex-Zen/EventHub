import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));

function loadTypeScriptModule(relativePath) {
  const source = fs.readFileSync(`${root}${relativePath}`, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, Date });
  return exports;
}

const dashboard = loadTypeScriptModule("lib/server/event-manager-dashboard.ts");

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

test("dashboard date bounds use Colombo today and a Monday-to-Monday week", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(dashboard.getDashboardDateBounds(new Date("2026-12-30T14:30:00.000Z")))), {
    today: "2026-12-30",
    weekStart: "2026-12-28",
    weekEnd: "2027-01-04",
    dateLabel: "Wednesday, December 30, 2026",
  });
});

test("package review rows map to event names and unique vendor counts", () => {
  const packages = dashboard.mapPackageReviewQueue([{
    package_id: "package-1",
    package_name: "Client package",
    events: [{ event_name: "Sample wedding", event_date: "2026-12-30" }],
    package_items: [{ vendor_id: "vendor-1" }, { vendor_id: "vendor-1" }, { vendor_id: "vendor-2" }],
  }]);

  assert.equal(packages.length, 1);
  assert.equal(packages[0].id, "package-1");
  assert.equal(packages[0].name, "Sample wedding");
  assert.equal(packages[0].vendorsCount, 2);
  assert.equal(packages[0].status, "pending");
  assert.equal(packages[0].dateStr, "Wed, Dec 30, 2026");
  assert.equal("amountLkr" in packages[0], false);
});

test("today events use repository fields and do not invent payout-stage badges", () => {
  const events = dashboard.mapTodayEvents([
    {
      event_id: "event-live",
      event_name: "Live reception",
      venue: "Colombo",
      event_status: "in_progress",
      event_visibility: "private",
    },
    {
      event_id: "event-confirmed",
      event_name: "Confirmed concert",
      venue: null,
      event_status: "confirmed",
      event_visibility: "public",
    },
  ]);

  assert.equal(events[0].badge, "Live");
  assert.equal(events[0].statusNote, "Colombo Â· in progress");
  assert.equal("badge" in events[1], false);
  assert.equal(events[1].location, "Venue not provided");
  assert.equal(events[1].category, "public");
});

test("commission fields are marked unavailable instead of using demo values", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(dashboard.unavailableCommissionStats())), {
    grossBookings: "Not available",
    commission: "Not available",
    paidOutVendors: "Not available",
    heldInEscrow: "Not available",
    commissionRateText: "Commission (not available)",
  });
});

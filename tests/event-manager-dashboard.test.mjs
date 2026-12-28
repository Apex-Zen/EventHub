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
